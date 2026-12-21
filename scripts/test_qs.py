"""Isolated QA integration test. Runs only on loopback with empty, in-memory databases."""
import os
from pathlib import Path
import secrets
import sys
import multiprocessing as mp
from contextlib import ExitStack, contextmanager

from werkzeug.serving import make_server

SERVICES = Path(__file__).resolve().parents[1] / "services"
PROJECT = "prj_qa_integration"


def serve(name, pipe):
    sys.path.insert(0, str(SERVICES / ("vectoplan-" + name)))
    if name == "filecloud":
        from app import create_app
        app = create_app("testing", {"SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "AUTO_CREATE_SCHEMA": True, "VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET":
            os.environ["VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET"]})
    elif name == "lv":
        from app import create_app
        from extensions import db
        from src.lvs.service import create_lv_document
        from src.items.service import create_item, update_item
        app = create_app("testing")
        with app.app_context():
            assert db.engine.url.get_backend_name() == "sqlite"
            db.create_all()
            lv = create_lv_document(PROJECT, {"name":"Musterbrücke"}).public_id
            t = create_item(PROJECT,lv,dict(short_text="Betonarbeiten",item_type="title"))
            p = create_item(PROJECT,lv,dict(parent_public_id=t.public_id, quantity="25",
                short_text="Ausgleichsschicht",unit="m²"))
            update_item(PROJECT,p.public_id,dict(cost_components=[dict(component_type="material",
                description="PCC",quantity_per_unit="3.1000",unit="kg",unit_cost="33.77",
                material_details={"manufacturer":"Werk 1","product":"PCC-Test","sku":"TEST"})]))
    else:
        from app import app
    server = make_server("127.0.0.1",0,app)
    pipe.send("http://127.0.0.1:" + str(server.server_port))
    pipe.close()
    server.serve_forever()


@contextmanager
def servers():
    for key in ("VECTOPLAN_QS_GATEWAY","VECTOPLAN_QS_SECRET","VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET"):
        os.environ[key] = secrets.token_hex(32)
    os.environ["VECTOPLAN_MODEL_POLL_SECONDS"]="0"
    os.environ["VECTOPLAN_MODEL_KEY"]=secrets.token_hex(32)
    ctx = mp.get_context("spawn")
    with ExitStack() as stack:
        for name in ("filecloud","lv","qs"):
            read, write = ctx.Pipe(False)
            child = ctx.Process(target=serve,args=(name,write),daemon=True)
            child.start()
            stack.callback(child.join, 4)
            stack.callback(child.terminate)
            write.close()
            assert read.poll(50), name
            os.environ["VECTOPLAN_"+name.upper()+"_INTERNAL_URL"]=read.recv()
            read.close()
        sys.path.insert(0, str(SERVICES/"vectoplan-app"))
        from services import qs_client
        from services.filecloud_access_ticket import mint_filecloud_access_ticket
        from types import SimpleNamespace
        def relay(data=None, *, project=PROJECT, edit=True, manage=True):
            import json
            grant = mint_filecloud_access_ticket(dict(project_id=project,project_name="Test",
                auth_user_id="test",authenticated=True,role="owner" if manage else "editor",
                can_view=True,can_edit=edit,can_manage=manage,account_id="qa-office"))
            return qs_client.call(SimpleNamespace(public_id=project,name="Test"),actor="test",edit=edit,
                manage=manage,grant=grant if data is not None else None,
                body=json.dumps(data).encode() if data is not None else b"")
        yield relay


def main():
    with servers() as relay:
        assert relay().status_code==200
        lv=relay({"action":"demand"}).json["documents"][0]["id"]
        data=relay(dict(action="demand",lv=lv)).json
        assert "unit_cost" not in str(data)
        g=data["groups"][0]
        assert float(g["total"])==77.5 and g["manufacturer"]=="Werk 1"
        body=dict(action="create",lv=lv,group=g["key"],fingerprint=g["fingerprint"],
                  category="material",scope="Kappe")
        assert relay(body,edit=False).status_code==403
        assert relay({**body,"fingerprint":"stale"}).status_code==409
        saved=relay(body)
        assert saved.status_code==200 and saved.json["archived"], saved.data
        key=saved.json["key"]
        assert relay(body).status_code==409
        assert relay(dict(action="records"),project="prj_other").json["records"]==[]
        assert relay(dict(action="history",key=key),project="prj_other").json["events"]==[]
        assert relay(dict(action="demand",lv=lv),project="prj_other").status_code==404
        assert relay({**body,"scope":"Fahrbahnplatte"}).json["key"]!=key
        submit=dict(action="status",key=key,sequence=1,status="Eingereicht")
        assert relay(submit).json["archived"]
        assert relay(submit).status_code==409
        approve=dict(action="status",key=key,sequence=2,status="Freigegeben",note="Nachweis A")
        assert relay(approve,manage=False).status_code==403
        assert relay(approve).json["archived"]
        assert relay(dict(action="revise",key=key,sequence=3,text="Plan B")).json["archived"]
        events=relay(dict(action="history",key=key)).json["events"]
        assert [x["status"] for x in events]==["Entwurf","Freigegeben","Eingereicht","Entwurf"]
        assert events[0]["revision"]==2 and events[1]["note"]=="Nachweis A"
        assert len(relay(dict(action="records")).json["records"])==2
        print("OK: LV → QS → Filecloud, scope, project access, history, retries")


if __name__=="__main__":
    main()
