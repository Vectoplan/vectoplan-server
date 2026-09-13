"""Repair only the user's approved tree index; source and approval stay intact."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sqlite3
from types import SimpleNamespace
import time

from config import Config
from src.publications.service import ProductionPublicationService
from src.publications.tree_points import _approved_record, build_index, index_is_current

expected_release = "dff1d0d11f04c27c4f6584f71daad938cda5004d93665c26435efa3baabf6941"
service = ProductionPublicationService(Config, ingestion_service=SimpleNamespace())
record, index = _approved_record(service, expected_release)
assert record["release_key"] == expected_release
approval_path = service._approval_path(service.non_spatial_root / "baumkataster")
approval_before = approval_path.read_bytes()
source_checks = []
for item in record["files"]:
    source = service._stored_path(record, item)
    source_checks.append((source, source.stat().st_size, source.stat().st_mtime_ns))
assert sum(size for _, size, _ in source_checks) == 129458176
with sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True) as connection:
    before = dict(connection.execute("SELECT tree_id,printf('%.10f,%.10f',longitude,latitude) FROM trees"))
if not index_is_current(index):
    assert len(before) == 9453, f"Unexpected previous point count: {len(before)}"
    backup = index.with_suffix(".legacy-v1.sqlite3.bak")
    if not backup.exists():
        shutil.copyfile(index, backup)
    print(json.dumps({"status": "repairing", "source_features": 434765, "previous_points": len(before), "release_key": expected_release}), flush=True)
    started = time.monotonic()
    build_index(service, record, index)
    elapsed = time.monotonic() - started
else:
    elapsed = 0
with sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True) as connection:
    after_count = connection.execute("SELECT count(*) FROM trees").fetchone()[0]
    preserved = sum(connection.execute("SELECT 1 FROM trees WHERE tree_id=?", (tree_id,)).fetchone() is not None for tree_id in before)
    metadata = dict(connection.execute("SELECT key,value FROM tree_index_metadata"))
assert after_count == 434765, (after_count, metadata)
assert preserved == len(before)
assert approval_path.read_bytes() == approval_before
assert service.get_approved_file_collection("baumkataster")["release_key"] == expected_release
assert all(source.stat().st_size == size and source.stat().st_mtime_ns == modified for source, size, modified in source_checks)
print(json.dumps({"status": "ready", "point_count": after_count, "preserved_previous_ids": preserved,
    "approval_unchanged": True, "source_unchanged": True, "elapsed_seconds": round(elapsed, 2), "metadata": metadata}, ensure_ascii=False), flush=True)
