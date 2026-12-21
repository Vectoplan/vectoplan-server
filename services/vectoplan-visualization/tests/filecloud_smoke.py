"""Exercise the real visualization → Filecloud HTTP contract in isolated test databases."""
import os
from pathlib import Path
import subprocess
import sys
import threading

from werkzeug.serving import make_server

SERVICE = Path(__file__).resolve().parents[1]
PROJECT = "prj_visualization_test"
PUBLISH = """
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from app import create_app
from extensions import db
from models import Job, Scene

with TemporaryDirectory() as tmp:
    app = create_app(dict(TESTING=True, SQLALCHEMY_DATABASE_URI="sqlite:///:memory:",
                          STORAGE=tmp, CAD_SECRET="c"*32, VECTOPLAN_FILECLOUD_INTERNAL_URL=sys.argv[1]))
    client = app.test_client()
    client.set_cookie("publication_test_session", "test")
    headers = {"X-Render-Key":"c"*32, "X-Core-Project":"core-test", "X-Vectoplan-Project-Id":sys.argv[2]}
    with app.app_context():
        db.session.add(Scene(id="example", project="core-test"))
        db.session.commit()
        for mode in ("photo", "pano", "film"):
            for revision in (1, 2):
                job = Job(scene="example", project="core-test", status="done",
                          spec={"shot":"camera-one", "mode":mode, "size":[10,10]})
                db.session.add(job)
                db.session.commit()
                content = f"{mode}-{revision}".encode()
                Path(tmp, job.id+"."+job.extension).write_bytes(content)
                response = client.post("/api/v1/renders/"+job.id+"/publish", json={}, headers=headers)
                assert response.status_code == 200 and response.json["version"] == revision, response.json
"""


def main():
    sys.path.insert(0, str(SERVICE.parent/"vectoplan-filecloud"))
    from app import create_app
    from extensions import db
    from models import FileNode, Publication
    from flask import request
    app = create_app("testing", {"SQLALCHEMY_DATABASE_URI":"sqlite:///:memory:", "AUTO_CREATE_SCHEMA":True})

    @app.before_request
    def check_headers():
        assert not request.headers.get("X-Render-Key") and not request.headers.get("X-CAD-Access")
        assert request.cookies.get("publication_test_session") == "test"

    server = make_server("127.0.0.1", 0, app)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        subprocess.run([sys.executable, "-B", "-c", PUBLISH, f"http://127.0.0.1:{server.server_port}", PROJECT],
                       cwd=SERVICE, check=True, timeout=60,
                       env={**os.environ, "VECTOPLAN_AUTH_SESSION_COOKIE_NAME":"publication_test_session"})
        with app.app_context():
            saved = {p.kind:db.session.get(FileNode, p.node_id) for p in db.session.scalars(db.select(Publication))}
            assert set(saved) == {"photo","pano","film"}
            for kind, node in saved.items():
                assert node.version == 2 and node.content == f"{kind}-2".encode()
                assert node.project.external_id == PROJECT
            print("Filecloud OK – two versions each for photo, pano and film")
    finally:
        server.shutdown()
        thread.join(timeout=3)
        server.server_close()


if __name__ == "__main__":
    main()
