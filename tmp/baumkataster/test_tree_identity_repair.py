"""Regression: Berlin's local kennzeich is not a unique tree identity."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
from types import SimpleNamespace

import pytest

from src.publications.tree_points import (
    INDEX_VERSION, _insert_rows, _unique_identity_field, build_index, index_is_current,
    normalize_feature, query_index,
)


def feature(fid, gisid, kennzeich, lon):
    return {"type": "Feature", "id": fid, "properties": {"gisid": gisid, "kennzeich": kennzeich},
            "geometry": {"type": "Point", "coordinates": [lon, 52.52]}}


def gpkg(tmp_path, features, name="source"):
    if shutil.which("ogr2ogr") is None:
        pytest.skip("requires the service image's GDAL binary")
    geojson = tmp_path / (name + ".geojson")
    geojson.write_text(json.dumps({"type": "FeatureCollection", "features": features}), encoding="utf-8")
    path = tmp_path / (name + ".gpkg")
    subprocess.run(["ogr2ogr", "-f", "GPKG", str(path), str(geojson), "-nln", "baeume",
                    "-t_srs", "EPSG:25833", "-preserve_fid"], check=True, capture_output=True)
    return path


def test_reused_local_tree_numbers_use_global_gisid_and_survive_file_rename():
    first = normalize_feature(feature(10, "global-a", "1", 13.405), file_name="old.gpkg", layer="baeume")[0]
    second = normalize_feature(feature(11, "global-b", "1", 13.406), file_name="old.gpkg", layer="baeume")[0]
    renamed = normalize_feature(feature(10, "global-a", "1", 13.405), file_name="renamed.gpkg", layer="baeume")[0]
    assert first["id"] != second["id"]
    assert first["id"] == renamed["id"]


def test_unqualified_local_number_falls_back_to_persistent_fid():
    values = [feature(10, None, "1", 13.405), feature(11, None, "1", 13.406)]
    rows = [normalize_feature(value, file_name="berlin.gpkg", layer="baeume")[0] for value in values]
    assert rows[0]["id"] != rows[1]["id"]


def test_conflicting_source_identity_cannot_silently_drop_a_tree(tmp_path):
    with sqlite3.connect(tmp_path / "test.sqlite3") as connection:
        connection.executescript("CREATE TABLE trees(id INTEGER PRIMARY KEY,tree_id TEXT UNIQUE,longitude REAL,latitude REAL,payload TEXT); CREATE VIRTUAL TABLE tree_bounds USING rtree(id,min_lon,max_lon,min_lat,max_lat);")
        _insert_rows(connection, [{"id": "same-id", "longitude": 13, "latitude": 52}])
        with pytest.raises(ValueError, match="different locations"):
            _insert_rows(connection, [{"id": "same-id", "longitude": 14, "latitude": 52}])


def test_gpkg_identity_selection_requires_uniqueness_not_only_field_name(tmp_path):
    features = [feature(10, "duplicated", "1", 13.405), feature(11, "duplicated", "1", 13.406)]
    source = gpkg(tmp_path, features)
    assert _unique_identity_field(source, SimpleNamespace(name="baeume", feature_count=2)) == "fid"


def test_real_gpkg_repair_recovers_collisions_and_preserves_tombstone_ids_across_releases(tmp_path):
    values = [feature(10, "global-a", "1", 13.405), feature(11, "global-b", "1", 13.406),
              feature(12, "global-c", "2", 13.407), feature(13, "global-d", None, 13.408)]
    source = gpkg(tmp_path, values)
    destination = tmp_path / "serving" / "same-approved-release.sqlite3"
    destination.parent.mkdir()
    # Reproduce the old index: two local-number winners plus the null-number FID fallback.
    old_rows = []
    for value in (values[0], values[2], values[3]):
        old_rows.extend(normalize_feature(value, file_name="berlin.gpkg", layer="baeume", identity_field="kennzeich"))
    with sqlite3.connect(destination) as connection:
        connection.executescript("CREATE TABLE trees(id INTEGER PRIMARY KEY,tree_id TEXT UNIQUE,longitude REAL,latitude REAL,payload TEXT); CREATE VIRTUAL TABLE tree_bounds USING rtree(id,min_lon,max_lon,min_lat,max_lat);")
        _insert_rows(connection, old_rows)
    assert not index_is_current(destination)
    original_sha = sha256(source.read_bytes()).hexdigest()
    record = {"release_key": "same-approved-release", "files": [{"name": "berlin.gpkg", "local_path": str(source)}]}
    service = SimpleNamespace(config_cls=SimpleNamespace(), _stored_path=lambda record, item: Path(item["local_path"]))
    build_index(service, record, destination)
    assert index_is_current(destination)
    rows, count = query_index(destination, (13.4, 52.51, 13.41, 52.53))
    assert count == 4  # Both independent trees numbered "1" survive.
    new_ids = {row["source"]["featureId"]: row["id"] for row in rows}
    assert new_ids["global-a"] == old_rows[0]["id"]
    assert new_ids["global-c"] == old_rows[1]["id"]
    assert new_ids["global-d"] == old_rows[2]["id"]
    assert len(set(new_ids.values())) == 4
    assert all("_legacyId" not in row for row in rows)
    with sqlite3.connect(destination) as connection:
        metadata = dict(connection.execute("SELECT key,value FROM tree_index_metadata"))
    assert metadata["schema"] == INDEX_VERSION
    assert metadata["source_feature_count"] == metadata["point_count"] == "4"
    assert metadata["preserved_legacy_ids"] == "3"
    assert json.loads(metadata["layers"])[0]["identityField"] == "gisid"
    assert sha256(source.read_bytes()).hexdigest() == original_sha
    # A later release may rename the upload and correct a coordinate. Persisted
    # GIS identity receipts preserve all original RemoveObject tombstone IDs.
    values[0]["geometry"]["coordinates"][0] += .00001
    updated = gpkg(tmp_path, values, "renamed")
    next_record = {"release_key": "next-release", "files": [{"name": "renamed.gpkg", "local_path": str(updated)}]}
    next_destination = destination.with_name("next-release.sqlite3")
    build_index(service, next_record, next_destination)
    next_rows, count = query_index(next_destination, (13.4, 52.51, 13.41, 52.53))
    assert count == 4
    assert {row["source"]["featureId"]: row["id"] for row in next_rows} == new_ids
