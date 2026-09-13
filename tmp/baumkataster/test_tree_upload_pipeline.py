"""Real HTTP upload, persistent ingestion, approval and GDAL tree serving.

All bytes and database rows live under pytest's temporary directory. Only the
external project catalog is supplied as a local fixture; no production app or
database is started and no user dataset is changed.
"""
from pathlib import Path
import json
import shutil
import subprocess
import time

import pytest
from flask import Flask
from sqlalchemy import event

from models import IngestionArtifact, IngestionJob, IngestionJobStatus, UploadSession, db
from routes.admin import admin_blueprint
from src.ingestion.service import IngestionService
from src.projects.service import ProjectCatalogClient
from src.publications.service import ProductionPublicationService
from test_project_catalog_and_local_publications import LocalConfig


def test_uploaded_tree_gpkg_requires_approval_then_serves_real_points(tmp_path: Path):
    if shutil.which("ogr2ogr") is None:
        pytest.skip("requires the service image's GDAL binary")
    source = tmp_path / "fixture.geojson"
    source.write_text(json.dumps({"type": "FeatureCollection", "features": [{
        "type": "Feature", "id": 11,
        "geometry": {"type": "Point", "coordinates": [13.405, 52.52]},
        "properties": {"baumid": "pipeline-fixture-11", "baumhoehe": 9},
    }]}), encoding="utf-8")
    gpkg = tmp_path / "fixture.gpkg"
    subprocess.run(["ogr2ogr", "-f", "GPKG", str(gpkg), str(source), "-nln", "baeume",
                    "-t_srs", "EPSG:25833"], check=True, capture_output=True)
    raw = gpkg.read_bytes()

    class Config(LocalConfig):
        UPLOAD_ROOT_DIR = tmp_path / "uploads"
        INGESTION_ALLOWED_UPLOAD_EXTENSIONS = (".gpkg", ".zip", ".meta4")
        UPLOAD_CHUNK_SIZE_BYTES = 1024 * 1024
        UPLOAD_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024
        UPLOAD_MIN_FREE_SPACE_BYTES = 0
        UPLOAD_FSYNC_EACH_CHUNK = False
        INGESTION_MAX_ATTEMPTS = 5

    class CatalogFixture(ProjectCatalogClient):
        def list_projects(self):
            return [{"id": "fixture-tree-project", "dataset_id": "baumkataster",
                     "name": "Baumkataster", "system_project": True}]

    app = Flask(__name__)
    app.config.update(TESTING=True, SQLALCHEMY_DATABASE_URI=f"sqlite:///{tmp_path / 'main.sqlite'}",
                      SQLALCHEMY_TRACK_MODIFICATIONS=False, SERVICE_CONFIG_CLASS=Config)
    db.init_app(app)
    app.register_blueprint(admin_blueprint)
    # Neither a WFS scaffold nor a GeoServer sync may run for this upload.
    ingestion = IngestionService(Config, scaffolder=object(), sync_service=object())
    publications = ProductionPublicationService(Config, ingestion_service=ingestion)
    app.extensions.update(geodata_ingestion_service=ingestion,
                          geodata_production_publication_service=publications,
                          geodata_project_catalog_client=CatalogFixture(Config))
    with app.app_context():
        engine = db.engine
        meta_path = (tmp_path / "meta.sqlite").as_posix()

        @event.listens_for(engine, "connect")
        def attach_meta(connection, _record):
            connection.execute("ATTACH DATABASE ? AS meta", (meta_path,))

        for model in (UploadSession, IngestionJob, IngestionArtifact):
            model.__table__.create(engine, checkfirst=True)
        try:
            client = app.test_client()
            headers = {"X-Requested-With": "fetch"}
            start = client.post("/admin/api/upload-sessions", headers=headers, json={
                "project_id": "fixture-tree-project", "filename": "berlin.gpkg",
                "total_bytes": len(raw), "last_modified": 1234,
            })
            assert start.status_code == 201, start.get_json()
            upload_uuid = start.get_json()["upload"]["uuid"]
            # Two requests exercise actual persisted offsets and final enqueue.
            split = len(raw) // 2
            for offset, chunk in ((0, raw[:split]), (split, raw[split:])):
                uploaded = client.put(f"/admin/api/upload-sessions/{upload_uuid}/chunks", data=chunk,
                                      content_type="application/octet-stream",
                                      headers={**headers, "X-Upload-Offset": str(offset)})
                assert uploaded.status_code == 200, uploaded.get_json()
            assert uploaded.get_json()["completed"] is True
            job = IngestionJob.query.one()
            assert job.topic == "baumkataster" and job.source_kind == "gpkg"
            completed = ingestion._process_job_locked(job, app=app)
            assert completed.status == IngestionJobStatus.COMPLETED, completed.last_error
            assert completed.result_payload["storage_mode"] == "local-reference"
            publication = completed.result_payload["publication"]
            assert publication["kind"] == "file_collection"
            assert (Config.UPLOAD_ROOT_DIR / "baumkataster" / "berlin.gpkg").read_bytes() == raw
            release = publication["release_key"]
            query_url = "/admin/api/production-publications/baumkataster/tree-points?bbox=13.4049,52.5199,13.4051,52.5201"
            unavailable = client.get(query_url)
            assert unavailable.status_code == 404
            assert unavailable.get_json()["code"] == "approved_file_collection_not_found"
            stale = client.post("/admin/api/production-publications/baumkataster/approve", headers=headers,
                                json={"release_key": "wrong-release"})
            assert stale.status_code == 409
            approved = client.post("/admin/api/production-publications/baumkataster/approve", headers=headers,
                                   json={"release_key": release})
            assert approved.status_code == 200, approved.get_json()
            assert approved.get_json()["publication"]["tree_serving"]["status"] in {"ready", "preparing"}
            deadline = time.monotonic() + 20
            while True:
                response = client.get(query_url + "&release_key=" + release)
                if response.status_code != 503 or time.monotonic() >= deadline:
                    break
                time.sleep(.05)
            assert response.status_code == 200, response.get_json()
            payload = response.get_json()
            assert payload["counts"] == {"matched": 1, "returned": 1}
            point = payload["items"][0]
            assert point["longitude"] == pytest.approx(13.405, abs=1e-7)
            assert point["latitude"] == pytest.approx(52.52, abs=1e-7)
            assert point["heightM"] == 9
            assert client.get(query_url).get_json()["items"][0]["id"] == point["id"]
        finally:
            db.session.remove()
            engine.dispose()
