"""Post-deploy live HTTP/index checks. Read-only; no WSGI, DB writes or approval."""
import json
import os
from pathlib import Path
import sqlite3
from types import SimpleNamespace

import requests
from config import Config
from src.admin.dashboard_service import AdminDashboardService
from src.catalog.catalog_service import CatalogService
from src.publications.service import ProductionPublicationService
from src.publications.tree_points import _approved_record, index_is_current

release = "dff1d0d11f04c27c4f6584f71daad938cda5004d93665c26435efa3baabf6941"
base = f"http://127.0.0.1:{int(os.environ.get('PORT', '8010'))}/admin/api/production-publications/baumkataster"
headers = {"X-Vectoplan-Service-Token": str(getattr(Config, "PRODUCTION_PUBLICATION_SERVICE_TOKEN", "") or "")}
publication_response = requests.get(base, params={"release_key": release}, headers=headers, timeout=30)
assert publication_response.status_code == 200, (publication_response.status_code, publication_response.text[:500])
publication = publication_response.json()["publication"]
assert publication["release_key"] == release and publication["status"] == "published"
assert publication["file_count"] == 1
assert publication["approval"]["current_release_approved"] is True

service = ProductionPublicationService(Config, ingestion_service=SimpleNamespace())
record, index = _approved_record(service, release)
assert index_is_current(index)
with sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True) as connection:
    metadata = dict(connection.execute("SELECT key,value FROM tree_index_metadata"))
    point_count = connection.execute("SELECT count(*) FROM trees").fetchone()[0]
    near_count = connection.execute("SELECT count(*) FROM trees WHERE longitude BETWEEN 13.400 AND 13.410 AND latitude BETWEEN 52.515 AND 52.525").fetchone()[0]
assert point_count == 434765
assert int(metadata["preserved_legacy_ids"]) == 9453
tree_response = requests.get(base + "/tree-points", params={"bbox": "13.400,52.515,13.410,52.525",
    "limit": 2, "release_key": release}, headers=headers, timeout=30)
assert tree_response.status_code == 200, (tree_response.status_code, tree_response.text[:500])
trees = tree_response.json()
assert trees["counts"]["matched"] == near_count
assert trees["counts"]["returned"] == min(2, near_count)

# Check the exact summary priority decision against live catalog evidence.
# The admin summary itself requires the user's browser session; do not bypass
# authentication or start its definition-seeding database path in diagnostics.
catalog_candidates = []
for entry in CatalogService(config_cls=Config).list_catalog_entries(include_invalid=True,
        include_source_files=True, include_validation_reports=False, include_state_payloads=False, enrich_with_db=False):
    if entry.dataset_id == "baumkataster":
        candidate = entry.to_dict(include_db_summary=False)
        catalog_candidates.append({"dataset_id": candidate["dataset_id"],
            "managed_vector": AdminDashboardService._is_managed_catalog_entry(candidate),
            "source_file_count": candidate["source_file_count"]})
assert not any(item["managed_vector"] for item in catalog_candidates)
summary_entry = AdminDashboardService._approved_file_collection_entry(publication)
assert summary_entry["publication_status"] == "published"
assert summary_entry["discovery_summary"]["source_file_count"] == 1
print(json.dumps({
    "publication_http_status": publication_response.status_code,
    "publication": {"status": publication["status"], "file_count": publication["file_count"],
                    "release_key": release, "approved": True},
    "summary_priority": {"catalog_candidates": catalog_candidates,
                         "selected": "approved-file-collection", "display_status": "Freigegeben", "display_file_count": 1},
    "tree_http_status": tree_response.status_code, "index_point_count": point_count,
    "preserved_legacy_ids": int(metadata["preserved_legacy_ids"]),
    "bbox": "13.400,52.515,13.410,52.525", "tree_api_counts": trees["counts"],
    "sample_ids": [item["id"] for item in trees["items"]], "index_metadata": metadata,
}, ensure_ascii=False, indent=2))
