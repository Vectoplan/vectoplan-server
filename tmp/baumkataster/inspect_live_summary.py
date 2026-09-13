"""Read-only Baumkataster catalog/publication diagnosis; never imports WSGI."""
import json
from pathlib import Path
from types import SimpleNamespace
from config import Config
from src.catalog.catalog_service import CatalogService
from src.publications.service import ProductionPublicationService

result = {"catalog": [], "publications": {}}
for entry in CatalogService(config_cls=Config).list_catalog_entries(
        include_invalid=True, include_source_files=True, include_validation_reports=False,
        include_state_payloads=False, enrich_with_db=False):
    if entry.dataset_id == "baumkataster":
        result["catalog"].append(entry.to_dict(include_discovery_summary=True,
            include_manifest_summary=True, include_style_summary=True, include_source_files=True,
            include_db_summary=False, include_urls=True, include_state_summaries=True))
service = ProductionPublicationService(Config, ingestion_service=SimpleNamespace())
for name, method in (("latest", service.list_non_spatial), ("approved", service.list_approved_file_collections)):
    result["publications"][name] = [item for item in method() if item.get("dataset_id") == "baumkataster"]
directory = Path(Config.UPLOAD_ROOT_DIR) / "baumkataster"
result["source_files"] = [{"name": p.name, "size": p.stat().st_size} for p in directory.iterdir() if p.is_file()]
print(json.dumps(result, ensure_ascii=False, default=str, indent=2))
