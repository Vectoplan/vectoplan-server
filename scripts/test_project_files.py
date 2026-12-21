"""Isolated HTTP test. Run with the Filecloud, Core, CAD and LV test dependencies."""
from pathlib import Path
import os
import subprocess
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
SERVICES = ROOT / "services"
PROJECT = "prj_archive_test"
PRODUCERS = {
    "lv": """
from extensions import db
with app.app_context():
    db.create_all()
lv = client.post('/v1/lvs', json={'name':'Rohbau'}, headers=headers)
assert lv.status_code == 201 and lv.headers.get('X-Vectoplan-Filecloud') == 'saved', (lv.json,lv.headers)
base = '/v1/lvs/' + lv.json['public_id']
item = client.post(base + '/items', headers=headers, json={'item_type':'position', 'short_text':'Beton', 'quantity':'10', 'unit':'m³', 'unit_price':'42'})
assert item.status_code == 201 and item.headers.get('X-Vectoplan-Filecloud') == 'saved', (item.json,item.headers)
bill = client.post('/v1/items/' + item.json['public_id'] + '/billings', headers=headers, json={'invoice_number':'AR1','billed_quantity':'5'})
assert bill.status_code == 201 and bill.headers.get('X-Vectoplan-Filecloud') == 'saved'
for kind in ['lv','estimate','offer']:
    pdf = client.post(base + '/exports/pdf', headers=headers, json={'document':kind, 'with_prices':True})
    assert pdf.status_code == 200 and pdf.headers.get('X-Vectoplan-Filecloud') == 'saved', (pdf.json,pdf.headers)
""",
    "core": """
from extensions import db
from hashlib import sha256
from models import CoreProject, CadDocument
from project_files import credentials
import subprocess, sys, threading
from werkzeug.serving import make_server
app.config.update(REQUIRE_INTERNAL_AUTH=True, INTERNAL_API_KEY="test-core")
with app.test_request_context(headers={"Authorization":"Bearer test-core"}):
    assert not credentials()
with app.app_context():
    project = CoreProject(project_id="core-test", app_project_id=headers["X-Vectoplan-Project-Id"])
    db.session.add(project)
    db.session.add(CadDocument.create(project, filename="Quelle.cadbridge", source_format="cadbridge",
                   sha256=sha256(b"test-bridge").hexdigest(), transform_json={}))
    db.session.commit()
core = make_server("127.0.0.1", 0, app)
thread = threading.Thread(target=core.serve_forever, daemon=True)
thread.start()
try:
    subprocess.run([sys.executable, "-B", "-c", sys.argv[1], str(core.server_port)],
                   cwd="../vectoplan-cad", check=True, timeout=60)
finally:
    core.shutdown()
    thread.join(timeout=3)
    core.server_close()
""",
}

CAD = """
from io import BytesIO
for idx in (1,2):
    data = {'plan':(BytesIO(b'0\\r\\nEOF\\r\\n'),'plan.dxf'), 'model':(BytesIO(str(idx).encode()),'model.json'),
            'storey':'floor-1','label':'EG','mesh':(BytesIO(b'v 0 0 0\\n'),'floor.obj')}
    result=client.post(app.config['ROUTE_PREFIX'].rstrip('/')+'/project-files',headers=headers,data=data)
    assert result.status_code==200 and result.json['results'][1]['version']==idx, result.json
import hmac, time, sys
secret = "test-core"
app.config["CORE_SERVICE_API_KEY"] = secret
app.config["CORE_INTERNAL_URL"] = "http://127.0.0.1:" + sys.argv[1]
expires = int(time.time()) + 60
signature = hmac.digest(secret.encode(), f"cad-model-v1:core-test:rw:{expires}".encode(), "sha256").hex()
headers["X-CAD-Access"] = f"rw.{expires}.{signature}"
url = app.config['ROUTE_PREFIX'].rstrip('/') + '/core/projects/core-test/cad-model'
for revision, status in [(1,"created"), (2,"updated")]:
    body = {"revision":revision-1, "model":{"format":"vectoplan-cad-model/1","changeId":str(revision),"bodies":[]}}
    result = client.put(url,headers=headers,json=body)
    assert result.status_code == 200 and result.json["filecloud"] == status, result.json
bridge_url = app.config['ROUTE_PREFIX'].rstrip('/') + '/core/projects/core-test/imports/bridge'
result = client.post(bridge_url, headers=headers, data={"file": (BytesIO(b"test-bridge"), "Quelle.cadbridge")})
assert result.status_code == 200 and result.json.get("filecloud") == "created", result.json
"""


def main():
    sys.path.insert(0, str(SERVICES / "vectoplan-filecloud"))
    from app import create_app
    from extensions import db
    from models import FileNode, FileVersion, Publication
    from werkzeug.serving import make_server
    app = create_app("testing", {"SQLALCHEMY_DATABASE_URI":"sqlite:///:memory:", "AUTO_CREATE_SCHEMA":True})
    from flask import request
    @app.before_request
    def require_test_user():
        assert not request.headers.get("Authorization") and not request.headers.get("X-Service-API-Key")
        assert request.cookies.get("publication_test_session") == "test"
    server = make_server("127.0.0.1", 0, app)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        for name, scenario in PRODUCERS.items():
            setup = f"""
from app import create_app
app = create_app('testing')
app.config['VECTOPLAN_FILECLOUD_INTERNAL_URL'] = 'http://127.0.0.1:{server.server_port}'
client = app.test_client()
client.set_cookie('publication_test_session', 'test')
headers = {{'X-Vectoplan-Project-Id': '{PROJECT}'}}
"""
            extra = [setup + CAD] if name == "core" else []
            subprocess.run([sys.executable, "-B", "-c", setup + scenario, *extra], cwd=SERVICES / ("vectoplan-" + name),
                           check=True, env={**os.environ, "VECTOPLAN_AUTH_SESSION_COOKIE_NAME":"publication_test_session",
                                            "DATABASE_URL":"sqlite:///:memory:"}, timeout=90)
        with app.app_context():
            saved = {p.kind: db.session.get(FileNode, p.node_id) for p in db.session.scalars(db.select(Publication))}
            assert all(node.project.external_id == PROJECT for node in saved.values())
            assert saved["estimate"].parent.name == "03_Kalkulation"
            assert saved["billing"].parent.name == "05_Abrechnung"
            assert "Aufmaßblatt" in saved["measurement"].parent.name
            assert saved["measurement"].parent.parent.parent.parent.parent.name == "01_Aufmaße"
            assert saved["gaeb"].parent.name == "01_Ausschreibungsunterlagen"
            assert saved["offer"].content.startswith(b"%PDF")
            assert saved["plan"].parent.name == "04_Pläne"
            assert saved["design"].parent.name == "04_Pläne" and saved["design"].version == 2
            assert saved["bridge"].content == b"test-bridge" and saved["bridge"].parent.name == "04_Pläne"
            assert saved["model"].version == 2 and saved["mesh"].version == 1
            assert db.session.get(FileVersion, (saved["model"].id, 1)).content == b"1"
            print("Passed:", ", ".join(sorted(saved)))
    finally:
        server.shutdown()
        thread.join(timeout=3)
        server.server_close()


if __name__ == "__main__":
    main()
