"""Run in the API container with its configured database. Uses a new, empty schema."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import tempfile
from uuid import uuid4

from sqlalchemy import create_engine, text
from sqlalchemy.schema import CreateSchema, DropSchema

from app import create_app
from extensions import db
from models import Job, Scene
from config import Config


def test_postgresql():
    name = "test_render_" + uuid4().hex
    engine = create_engine(Config.SQLALCHEMY_DATABASE_URI)
    assert engine.dialect.name == "postgresql"
    with engine.begin() as conn:
        conn.execute(CreateSchema(name))
    try:
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dict(STORAGE=Path(tmp), TESTING=True, WORKER_SECRET="w"*32,
                                  SQLALCHEMY_ENGINE_OPTIONS={"connect_args":{"options":f"-c search_path={name}"}}))
            with app.app_context():
                assert db.session.scalar(text("select current_schema()")) == name
                db.session.add(Scene(id="example",project="example"))
                db.session.commit()
                for _ in range(5):
                    db.session.add(Job(scene="example",project="example",spec={"mode":"photo","size":[20,20],"shot":"test"}))
                db.session.commit()

            def claim(worker):
                c=app.test_client()
                h={"X-Render-Key":"w"*32}
                res=c.post("/api/v1/worker/claim",json={"worker":"gpu-"+str(worker)},headers=h)
                if res.status_code==204:
                    return None
                assert res.status_code==200
                h["X-Render-Lease"]=res.json["lease"]
                jid=res.json["id"]
                assert c.post(f"/api/v1/worker/{jid}/heartbeat",json={"progress":30},headers=h).status_code==204
                return jid
            with ThreadPoolExecutor(8) as pool:
                ids=list(filter(None,pool.map(claim,range(8))))
            assert len(ids)==len(set(ids))==5,ids
            with app.app_context():
                assert Job.query.filter_by(progress=30).count()==5
                db.engine.dispose()
            print("PostgreSQL: 8 concurrent claims, 5 unique jobs, all heartbeats confirmed")
    finally:
        with engine.begin() as conn:
            conn.execute(DropSchema(name,cascade=True))
        engine.dispose()


if __name__ == "__main__":
    test_postgresql()
