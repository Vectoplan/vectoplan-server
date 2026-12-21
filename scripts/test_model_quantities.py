"""Cross-service regression with in-memory databases, local HTTP and a synthetic CAD command."""

import os
import subprocess
import sys
from contextlib import ExitStack, contextmanager
from pathlib import Path

SERVICES = Path(__file__).resolve().parents[1] / "services"

SERVE = """
from werkzeug.serving import make_server
http=make_server("127.0.0.1",0,app)
print("LOCAL_PORT",http.server_port,flush=True)
http.serve_forever()
"""

CORE = '''
import json,sys,runpy,subprocess
from app import create_app
from extensions import db
from routes import construction
from src.conversion.cad_to_chunk import build_cad_chunk_command
from src.construction.quantities import measure
from src.construction import build_construction_model
w=runpy.run_path('tests/test_cad_commands.py')['_wall_command']()
w["geometry"].update(start_mm=[0,0],end_mm=[10000,0])
w["library_context"].update(vplib_uid="e9a2596c-f6c5-5541-978b-3b2365284c1d",revision_hash="v1")
wall=build_cad_chunk_command(w,cell_size_mm=1000)
opening=build_cad_chunk_command(dict(command="create_opening",client_command_id="opening-1",geometry=dict(start_mm=[2000,0],end_mm=[4000,0]),parameters=dict(height_mm=1500,thickness_mm=240,opening_kind="window",sill_height_mm=900,host_wall_ref=wall['objectInstanceId'],storey_id='upper_floor_2')),cell_size_mm=1000)
code="""
from routes.chunks import _compact_placement_semantics
import sys,json
out=[]
for i,c in enumerate(json.load(sys.stdin)):
 out.append(dict(eventId=str(i),position=dict(x=i,y=1,z=1),blockTypeId='m',semanticGeometry=dict(objectInstanceId=c['objectInstanceId'],footprint=c['footprint'],objectTypeId=c['objectTypeId']),semantics=_compact_placement_semantics(c)))
print(json.dumps(out))
"""
p=subprocess.run([sys.executable,'-B','-X','utf8','-c',code],cwd='../vectoplan-chunk',input=json.dumps([wall,opening]),text=True,encoding="utf-8",capture_output=True)
if p.returncode: print(p.stderr[-500:]);sys.exit(p.returncode)
placements=json.loads(p.stdout.splitlines()[-1])
rows,issues=measure({},placements)
r=next(o for o in rows if o['role']=='wall')
print('native',r['id'],r['library'],r['area'],r['volume'],issues)
assert r['volume']==6.48 and r['area']==27
view,_=build_construction_model({"placements":placements},project_ref="p")
legacy=next(el["elementId"] for el in view["elements"] if el["provenance"]["objectInstanceId"]==wall["objectInstanceId"])
placements[1]['semantics']['variables']['opening.host_wall_ref']=legacy
rows,issues=measure({},placements)
print("legacy",legacy,issues)
assert next(o for o in rows if o['role']=='wall')["area"]==27
app=create_app("testing")
with app.app_context():
    assert db.engine.url.get_backend_name()=="sqlite"
    db.create_all()
with app.test_client() as client:
    r=client.put("/api/v1/projects/by-app/prj_model",json={
        "name":"Messwand","chunkProjectId":"chunk-1","chunkUniverseId":"universe-1","chunkWorldId":"world-1"})
    assert r.status_code==201,r.data
app.config.update(REQUIRE_INTERNAL_AUTH=True,INTERNAL_API_KEY="test-model")
summary=dict(fingerprint="one",total=len(placements),coordinateFrame={})
construction.fetch_user_placements_summary=lambda **kw:dict(summary)
construction.fetch_user_placements=lambda **kw:dict(summary,placements=placements)
'''

LIBRARY = """
from flask import Flask
from extensions import db
from routes.work_catalog import WorkCatalogRevision,work_catalog
app=Flask(__name__)
app.config.update(SQLALCHEMY_DATABASE_URI="sqlite://",TESTING=True)
db.init_app(app)
app.register_blueprint(work_catalog)
with app.app_context():
    WorkCatalogRevision.__table__.create(db.engine)
"""

GRANT = """
from services.workspace_embed_service import WORKSPACE_LV,build_workspace_embed_result
from urllib.parse import urlsplit,parse_qs
result=build_workspace_embed_result(WORKSPACE_LV,project_payload={
    "public_id":"prj_model","auth_account_id":"example","access":{"role":"owner","can_view":True}},
    current_user={"authenticated":True})
print(parse_qs(urlsplit(result.url).fragment)["model_access"][0])
"""

LV = """
import os
from app import create_app
from extensions import db
from io import BytesIO
from pypdf import PdfReader
from xml.etree import ElementTree
from decimal import Decimal
app=create_app("testing")
with app.app_context():
    assert db.engine.url.get_backend_name()=="sqlite"
    db.create_all()
c=app.test_client()
def call(path,method="GET",data=None):
    response=c.open(path,method=method,headers={"X-Vectoplan-Project-Id":"prj_model","X-Model-Access":os.environ["TEST_MODEL_GRANT"]},json=data)
    assert 200<=response.status_code<300,(path,response.status_code,response.data[:200])
    return response.json if response.is_json else response.data
base="/v1/lvs/"+call("/v1/lvs","POST",{"name":"Messwand"})["public_id"]
m=base+"/model/"
catalog=call(m+"catalog")
assert catalog["manage"]
w=next(w for w in catalog["works"] if w["variant"]=="240_mm")
w["lines"][0].update(quantity_per_unit="0.5",unit_cost="50")
w["lines"][1].update(unit_cost="100",waste="5")
w["lines"].append(dict(id="device",description="Kleingerät",component_type="equipment",
    basis="unit",quantity_per_unit="0.1",unit_cost="28",unit="h"))
call(m+"catalog","PUT",dict(work=w,revision=0))
settings={"settings":{"initial":True,"auto":True}}
before=call(m+"preview","POST",settings)
assert not call(base+"/items")["items"]
g=next(iter(before["groups"].values()))
assert g["quantity"]=="27.000" and Decimal(g["ep"])==53,g
call(m+"apply","POST",dict(settings,token=before["token"]))
g=next(iter(call(m+"preview","POST",settings)["groups"].values()))
call("/v1/items/"+g["item"],"PATCH",{"unit_price":"60"})
call(base+"/overheads","PATCH",dict(changes=[dict(description="Polier",category="personnel",quantity="1",
    unit="Stunde",unit_cost="162",recurrence="monthly",start_month="2026-01",end_month="2026-01")],
    revisions={},settings=dict(revision=call(base+"/cost-settings")["revision"],agk_percent="0",risk_percent="3",profit_percent="7")))
after=call(m+"preview","POST",settings)
assert after["after"]["total"]=="1960.20",after["after"]
xml=ElementTree.fromstring(call(base+"/exports/gaeb?phase=84"))
assert Decimal(xml.find(".//{*}UP").text)==Decimal("72.60")
assert b"<UP>" not in call(base+"/exports/gaeb?phase=83")
for kind in ("lv","offer","estimate"):
    for priced in (True,False):
        pdf=call(base+"/exports/pdf","POST",dict(document=kind,with_prices=priced))
        text=" ".join(p.extract_text() for p in PdfReader(BytesIO(pdf)).pages)
        assert ("1.960,20" in text)==priced,(kind,priced,text[-220:])
        assert ("Kleingerät" in text)==(kind=="estimate")
        if not priced:
            assert "EUR" not in text and "72,60" not in text
print("OK: 27 m², 53 EUR direct, 60 EUR base, 72.60 EUR offer, 1960.20 EUR net, X83 / X84, six PDFs")
"""


def run(service, code, **kw):
    return subprocess.Popen(
        [sys.executable, "-B", "-X", "utf8", "-c", code],
        cwd=SERVICES / ("vectoplan-" + service),
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        **kw,
    )


@contextmanager
def serve(service, code, env):
    with run(service, code + SERVE, env=env) as proc:
        try:
            for line in proc.stdout:
                if line.startswith("LOCAL_PORT "):
                    yield "http://127.0.0.1:" + line.split()[1]
                    return
            raise RuntimeError(service + " failed to start")
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    env = dict(
        os.environ,
        VECTOPLAN_MODEL_KEY="test-model",
        VECTOPLAN_APP_CORE_SERVICE_API_KEY="test-model",
        VECTOPLAN_MODEL_POLL_SECONDS="0",
        PYTHONDONTWRITEBYTECODE="1",
        NO_PROXY="127.0.0.1,localhost",
    )
    with ExitStack() as stack:
        with run("app", GRANT, env=env) as p:
            out, _ = p.communicate(timeout=60)
            assert p.returncode == 0
            env["TEST_MODEL_GRANT"] = out.strip().splitlines()[-1]
        env["VECTOPLAN_CORE_INTERNAL_URL"] = stack.enter_context(serve("core", CORE, env))
        env["VECTOPLAN_LIBRARY_INTERNAL_URL"] = stack.enter_context(serve("library", LIBRARY, env))
        with run("lv", LV, env=env) as p:
            out, _ = p.communicate(timeout=120)
            print(out)
            assert p.returncode == 0
