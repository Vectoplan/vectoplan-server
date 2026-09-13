"""Read approved release/index and call its scoped live tree API; no WSGI."""
import json
import sqlite3
import os
from types import SimpleNamespace
from pathlib import Path
from urllib.parse import urlsplit

import requests
from config import Config
from src.publications.service import ProductionPublicationService
from src.publications.tree_points import _approved_record

service = ProductionPublicationService(Config, ingestion_service=SimpleNamespace())
record, index = _approved_record(service)
result = {"release_key": record["release_key"], "index_exists": index.is_file()}
if index.is_file():
    with sqlite3.connect(f"file:{index.as_posix()}?mode=ro", uri=True) as connection:
        count, a, b, c, d = connection.execute("SELECT count(*),min(longitude),min(latitude),max(longitude),max(latitude) FROM trees").fetchone()
        result["index"] = {"count": count, "bbox": [a,b,c,d]}
        result["near_origin"] = connection.execute("SELECT count(*) FROM trees WHERE longitude BETWEEN 13.400 AND 13.410 AND latitude BETWEEN 52.515 AND 52.525").fetchone()[0]
else:
    result["index_files"] = [{"name": p.name, "bytes": p.stat().st_size} for p in index.parent.iterdir() if p.is_file()] if index.parent.is_dir() else []
# Use the existing scoped service token; never print credentials.
headers = {"X-Vectoplan-Service-Token": str(getattr(Config, "PRODUCTION_PUBLICATION_SERVICE_TOKEN", "") or "")}
response = requests.get(f"http://127.0.0.1:{int(os.environ.get('PORT', '8010'))}/admin/api/production-publications/baumkataster/tree-points",
    params={"bbox": "13.400,52.515,13.410,52.525", "limit": 2, "release_key": record["release_key"]}, headers=headers, timeout=30)
result["http_status"] = response.status_code
try:
    result["http_payload"] = response.json()
except ValueError:
    result["http_body"] = response.text[:500]
print(json.dumps(result, ensure_ascii=False, default=str, indent=2))
