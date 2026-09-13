from pathlib import Path
from types import SimpleNamespace
import json
import math
import shutil
import sqlite3
import subprocess

import pytest

from src.publications.tree_points import normalize_feature, query_index, _insert_rows, build_index, query_tree_points, _source_path


def test_berlin_attributes_and_source_identity_survive_renamed_releases():
    feature = {"id": 7, "geometry": {"type": "Point", "coordinates": [13.4, 52.5, 999]},
               "properties": {"baumid": "official-7", "baumhoehe": "12,5", "kronedurch": 7,
                              "stammumfg": 94.2478, "art_dtsch": "Linde"}}
    row = normalize_feature(feature, file_name="berlin.gpkg", layer="baeume")[0]
    assert row["heightM"] == 12.5  # Geometry Z is an elevation, never tree height.
    assert row["crownDiameterM"] == 7
    assert row["trunkDiameterM"] == pytest.approx(.3)
    assert row["species"] == "Linde"
    assert row["id"] == normalize_feature(feature, file_name="new-release.gpkg", layer="baeume")[0]["id"]


def test_defaults_need_actual_points_and_multipoints_have_distinct_ids():
    assert normalize_feature({"geometry": {"type": "Polygon", "coordinates": []}}, file_name="a", layer="b") == []
    rows = normalize_feature({"id": 9, "geometry": {"type": "MultiPoint", "coordinates": [[13, 52], [13.1, 52.1]]}}, file_name="a", layer="b")
    assert len(rows) == 2 and rows[0]["id"] != rows[1]["id"]
    assert rows[0]["heightM"] == 8
    with pytest.raises(ValueError, match="identity"):
        normalize_feature({"geometry": {"type": "Point", "coordinates": [13, 52]}}, file_name="a", layer="b")


def test_spatial_index_exact_bounds_deduplication_and_pagination(tmp_path):
    path = tmp_path / "trees.sqlite3"
    with sqlite3.connect(path) as connection:
        connection.executescript("CREATE TABLE trees(id INTEGER PRIMARY KEY,tree_id TEXT UNIQUE,longitude REAL,latitude REAL,payload TEXT); CREATE VIRTUAL TABLE tree_bounds USING rtree(id,min_lon,max_lon,min_lat,max_lat);")
        rows = [{"id": str(i), "longitude": 13 + i * .001, "latitude": 52} for i in range(4)]
        _insert_rows(connection, rows + rows)
    result, count = query_index(path, (13, 51.99, 13.002, 52.01), limit=1, offset=1)
    assert count == 3 and result[0]["id"] == "1"


@pytest.mark.parametrize("bbox", ["", "1,2,3", "0,0,nan,1", "13,52,14,53", "13,52,12,53"])
def test_unbounded_or_invalid_queries_are_rejected_before_source_access(bbox):
    with pytest.raises(ValueError):
        query_tree_points(None, bbox=bbox)


def test_real_gpkg_utm33_roundtrip_and_approved_query(tmp_path):
    if shutil.which("ogr2ogr") is None:
        pytest.skip("requires the service image's GDAL binary")
    source = tmp_path / "trees.geojson"
    source.write_text(json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "id": 11,
        "geometry": {"type": "Point", "coordinates": [13.405, 52.52]}, "properties": {"baumid": "real-fixture-11", "baumhoehe": 9}}]}))
    gpkg = tmp_path / "berlin.gpkg"
    subprocess.run(["ogr2ogr", "-f", "GPKG", str(gpkg), str(source), "-nln", "baeume", "-t_srs", "EPSG:25833"], check=True, capture_output=True)
    record = {"dataset_id": "baumkataster", "release_key": "approved", "files": [{"name": "berlin.gpkg", "local_path": str(gpkg)}]}
    service = SimpleNamespace(config_cls=SimpleNamespace(), non_spatial_root=tmp_path,
                              _stored_path=lambda *_: gpkg, get_approved_file_collection=lambda _: record,
                              get_non_spatial=lambda *_, **__: record)
    from src.publications.tree_points import _approved_record
    _, destination = _approved_record(service)
    build_index(service, record, destination)
    payload = query_tree_points(service, bbox="13.4049,52.5199,13.4051,52.5201")
    assert payload["counts"] == {"matched": 1, "returned": 1}
    assert payload["items"][0]["longitude"] == pytest.approx(13.405, abs=1e-7)
    assert payload["items"][0]["latitude"] == pytest.approx(52.52, abs=1e-7)
    assert payload["items"][0]["heightM"] == 9
    assert payload["nextOffset"] is None
    with pytest.raises(Exception, match="not approved"):
        query_tree_points(service, bbox="13.4049,52.5199,13.4051,52.5201", release_key="not-approved")


def test_tree_route_is_available_only_to_the_existing_scoped_service_token():
    from flask import Flask
    from src.auth.admin_guard import _is_production_publication_service_request
    app = Flask("tree-service-auth-test")
    config = SimpleNamespace(PRODUCTION_PUBLICATION_SERVICE_TOKEN="test-tree-token")
    for path, method, token, expected in [
        ("/admin/api/production-publications/baumkataster/tree-points", "GET", "test-tree-token", True),
        ("/admin/api/production-publications/baumkataster/tree-points", "GET", "wrong", False),
        ("/admin/api/production-publications/baumkataster/tree-points", "POST", "test-tree-token", False),
        ("/admin/api/production-publications/other/tree-points", "GET", "test-tree-token", False),
    ]:
        with app.test_request_context(path, method=method, headers={"X-Vectoplan-Service-Token": token}):
            assert _is_production_publication_service_request(config) is expected


def test_dashboard_object_store_reference_is_streamed_and_verified(tmp_path):
    from hashlib import sha256
    raw = b"GeoPackage fixture bytes"
    calls = []
    class Response:
        status_code = 200
        def __enter__(self): return self
        def __exit__(self, *_): pass
        def raise_for_status(self): pass
        def iter_content(self, **_): yield raw[:5]; yield raw[5:]
    def get(url, **kwargs):
        calls.append((url, kwargs))
        return Response()
    service = SimpleNamespace(config_cls=SimpleNamespace(PRODUCTION_PUBLICATION_SERVICE_TOKEN="fixture-token"),
                              http=SimpleNamespace(get=get), download_target=lambda *_, **__: (None, "http://dashboard/internal/artifact", None))
    record = {"release_key": "approved"}
    item = {"name": "berlin.gpkg", "size_bytes": len(raw), "sha256": sha256(raw).hexdigest()}
    assert _source_path(service, record, item, tmp_path).read_bytes() == raw
    assert calls[0][1]["headers"]["X-Vectoplan-Service-Token"] == "fixture-token"
    assert calls[0][1]["allow_redirects"] is False and calls[0][1]["stream"] is True
    with pytest.raises(ValueError, match="SHA256"):
        _source_path(service, record, {**item, "sha256": "0" * 64}, tmp_path)
    with pytest.raises(ValueError, match="byte count"):
        _source_path(service, record, {**item, "size_bytes": 1}, tmp_path)
