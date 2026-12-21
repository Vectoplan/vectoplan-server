"""Run with Filecloud and Mail dependencies, using only loopback and in-memory databases."""
from pathlib import Path
import os
import secrets
import subprocess
import sys
import threading

SERVICES = Path(__file__).resolve().parents[1] / "services"

SCENARIO = r"""
from app import create_app
import os, json, base64, threading, sys
from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace
from extensions import db
from werkzeug.serving import make_server

sys.path.insert(0,str(Path("../vectoplan-app/services").resolve()))
from filecloud_access_ticket import mint_filecloud_access_ticket
from mail_client import call

app = create_app(dict(TESTING=True, SQLALCHEMY_DATABASE_URI="sqlite://"))
with app.app_context():
    db.create_all()
server = make_server("127.0.0.1",0,app)
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    os.environ["VECTOPLAN_MAIL_INTERNAL_URL"] = f"http://127.0.0.1:{server.server_port}"
    p = SimpleNamespace(public_id="prj_mail_test", name="Schillerbrücke", auth_account_id="office")
    data = b"From: kunde@example.test\r\nSubject: Sitzung\r\n\r\nOriginal"
    grant = mint_filecloud_access_ticket(dict(project_id=p.public_id, project_name=p.name,
        auth_user_id="test",account_id="office", authenticated=True,role="owner",
        storage_company=sha256(b"office").hexdigest(),project_number="26AN-001",
        can_view=True,can_edit=True,can_manage=True,read_only=False,public_viewer=False))
    def request(**values):
        result = call(p, "action", grant=grant, edit=True, manage=True, actor="test",
                      body=json.dumps(values).encode())
        assert result.status_code==200, result.json
        return result.json
    item = request(action="import", file=base64.b64encode(data).decode())
    assert request(action="read", id=item["id"])["archived"], request(action="list")
    assert request(action="read", id=item["id"])["category"] == "allgemein"
    request(action="senderCategory", id=item["id"], category="planer")
    assert request(action="read", id=item["id"])["category"] == "planer"
    request(action="category", id=item["id"], category="bauherr")
    assert request(action="read", id=item["id"])["archived"]
    assert call(p,"download",id=item["id"]).data==data
finally:
    server.shutdown()
    server.server_close()
"""


def main():
    sys.path.insert(0, str(SERVICES / "vectoplan-filecloud"))
    from app import create_app
    from extensions import db
    from models import FileNode, Publication
    from werkzeug.serving import make_server

    key = secrets.token_hex(32)
    app = create_app("testing", {"SQLALCHEMY_DATABASE_URI":"sqlite://", "AUTO_CREATE_SCHEMA":True,
                                 "VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET":key,
                                 "AUTH_REQUIRED":True, "PROJECT_ACCESS_REQUIRED":True})
    server = make_server("127.0.0.1", 0, app)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        env = {**os.environ, "VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET":key,
               "VECTOPLAN_MAIL_SECRET":secrets.token_hex(32), "VECTOPLAN_MAIL_ENCRYPTION_KEY":secrets.token_hex(32),
               "VECTOPLAN_FILECLOUD_INTERNAL_URL":f"http://127.0.0.1:{server.server_port}"}
        subprocess.run([sys.executable,"-B","-c",SCENARIO], cwd=SERVICES/"vectoplan-mail",
                       env=env, timeout=30, check=True)
        with app.app_context():
            saved = db.session.execute(db.select(Publication)).scalar_one()
            node = db.session.get(FileNode, saved.node_id)
            assert saved.producer == "vectoplan-mail" and saved.sequence == 3
            assert node.project.external_id == "prj_mail_test" and node.version == 1
            assert node.parent.name == "01_Bauherr" and node.content.endswith(b"Original")
            print("Passed: App -> Mail -> Filecloud, one original after recategorization")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
