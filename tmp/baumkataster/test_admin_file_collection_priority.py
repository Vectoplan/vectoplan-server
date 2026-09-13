"""Summary consolidation must not mistake a raw upload folder for a WFS layer."""
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from src.admin import dashboard_service as module
from src.admin.dashboard_service import AdminDashboardService


def build_summary(monkeypatch, catalog_data, publications, *, definition=None):
    upload_model = MagicMock()
    upload_model.query.filter.return_value.order_by.return_value.limit.return_value.all.return_value = []
    monkeypatch.setattr(module, "UploadSession", upload_model)
    monkeypatch.setattr(module, "ProductionPublicationService", lambda **_: SimpleNamespace(
        list_non_spatial=lambda: deepcopy(publications),
        list_approved_file_collections=lambda: deepcopy(publications),
    ))
    definitions = SimpleNamespace(get=MagicMock(return_value=definition), get_or_seed=MagicMock(return_value=SimpleNamespace(
        to_dict=lambda **_: {}, openlayers_visible=False, manifest_payload={},
    )))
    catalog = SimpleNamespace(list_catalog_entries=lambda **_: [
        SimpleNamespace(to_dict=lambda **_: deepcopy(catalog_data))
    ] if catalog_data else [])
    ingestion = SimpleNamespace(list_jobs=lambda **_: [], is_reserved_control_file_name=lambda _: False)
    service = AdminDashboardService(SimpleNamespace(), catalog_service=catalog,
                                    ingestion_service=ingestion, definition_service=definitions)
    return service.build_summary(probe_wfs=False), definitions


@pytest.fixture
def approved_tree_release():
    return {
        "dataset_id": "baumkataster", "project_name": "Baumkataster",
        "kind": "file_collection", "publication_profile": "vector", "status": "published",
        "release_key": "fixture-approved-release", "file_count": 1,
        "files": [{"name": "Berlin_-_Baumkataster.gpkg", "size_bytes": 129458176}],
        "approval": {"current_release_approved": True}, "delivery_services": ["DOWNLOAD"],
    }


def test_approved_collection_replaces_empty_upload_folder_in_actual_summary(monkeypatch, approved_tree_release):
    empty = {"dataset_id": "baumkataster", "overall_valid": False, "manifest_exists": False,
             "style_exists": False, "published_known": False, "source_file_count": 0,
             "source_files": [], "discovery_summary": {"source_file_count": 0}}
    summary, definitions = build_summary(monkeypatch, empty, [approved_tree_release])
    assert len(summary["datasets"]) == 1
    row = summary["datasets"][0]
    assert row["file_collection"] is True
    assert row["publication_status"] == "published" and row["published_known"] is True
    assert row["source_file_count"] == row["discovery_summary"]["source_file_count"] == 1
    assert row["source_files"][0]["size_bytes"] == 129458176
    assert row["release_key"] == approved_tree_release["release_key"]
    assert summary["counts"]["datasets"] == summary["counts"]["published"] == 1
    assert summary["counts"]["active_wfs"] == 0
    assert summary["non_spatial_datasets"][0]["approval"]["current_release_approved"] is True
    definitions.get_or_seed.assert_not_called()


@pytest.mark.parametrize("managed_evidence", [
    {"overall_valid": True},
    {"manifest_exists": True, "overall_valid": False},
    {"manifest_loaded": True},
    {"source_file_count": 1},
    {"published_known": True},
])
def test_managed_vector_dataset_keeps_priority_including_invalid_manifest(monkeypatch, approved_tree_release, managed_evidence):
    managed = {"dataset_id": "baumkataster", "qualified_layer_name": "test:trees", **managed_evidence}
    summary, definitions = build_summary(monkeypatch, managed, [approved_tree_release])
    assert len(summary["datasets"]) == 1
    assert summary["datasets"][0]["qualified_layer_name"] == "test:trees"
    assert not summary["datasets"][0].get("file_collection")
    definitions.get_or_seed.assert_called_once()


def test_file_collection_read_preserves_release_count_despite_legacy_definition(monkeypatch, approved_tree_release):
    definition = SimpleNamespace(to_dict=lambda **_: {"dataset_id": "baumkataster"},
        openlayers_visible=True, manifest_payload={"sources": [{"storage_mode": "postgis"}] * 3})
    summary, definitions = build_summary(monkeypatch, None, [approved_tree_release], definition=definition)
    row = summary["datasets"][0]
    assert row["discovery_summary"]["source_file_count"] == 1
    assert row["openlayers_visible"] is False  # No WFS/WMS advertised by this release.
    definitions.get_or_seed.assert_not_called()
    definitions.get.assert_called_once_with("baumkataster")
