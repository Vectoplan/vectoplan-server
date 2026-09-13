"""Apply the bounded Baumkataster changes to the sibling repository. Run on host."""
from pathlib import Path
import json
import shutil

staging = Path(__file__).resolve().parent
root = staging.parents[2] / "vectoplan-bigdata"
dashboard = root / "services/vectoplan-data-dashboard"
orchestrator = root / "services/vectoplan-geoserver-orchestrator"
catalog_path = dashboard / "projects/catalog.json"
catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
if not any(item["dataset_id"] == "baumkataster" for item in catalog["projects"]):
    catalog["projects"].append({
        "dataset_id": "baumkataster", "name": "Baumkataster", "project_key": "trees",
        "category": "Natur und Umwelt", "data_class": "TREE_REGISTER",
        "description": "Baumstandorte aus dem Berliner GeoPackage mit Baumart, Abmessungen und dauerhaft bearbeitbaren 3D-Bäumen.",
        "acquisition_mode": "manual_upload", "manual_upload_available": True,
        "expected_formats": ["GPKG"], "normalized_storage": ["SQLite RTree", "WGS84 tree points"],
    })
    # Keep the original formatting and all unrelated entries untouched.
    source = catalog_path.read_text(encoding="utf-8")
    insertion = json.dumps(catalog["projects"][-1], ensure_ascii=False, indent=2)
    insertion = "\n".join("    " + line for line in insertion.splitlines())
    last = source.rfind("\n  ]")
    assert last >= 0
    catalog_path.write_text(source[:last].rstrip() + ",\n" + insertion + source[last:], encoding="utf-8")

def replace_once(path, before, after, marker):
    source = path.read_text(encoding="utf-8")
    if marker in source:
        return
    assert source.count(before) == 1, (path, source.count(before))
    path.write_text(source.replace(before, after), encoding="utf-8")

shutil.copyfile(staging / "tree_points.py", orchestrator / "src/publications/tree_points.py")
shutil.copyfile(staging / "test_tree_points.py", orchestrator / "tests/test_tree_points.py")
replace_once(orchestrator / "src/publications/service.py",
    "    return result\n\n  def reject_file_collection(",
    "    if normalized == 'baumkataster':\n      from src.publications.tree_points import prepare_tree_points\n      result['tree_serving'] = prepare_tree_points(self, release_key=requested_release)\n    return result\n\n  def reject_file_collection(",
    "result['tree_serving']")
route = '''@admin_blueprint.get('/api/production-publications/baumkataster/tree-points')
def query_production_tree_points():
  from src.publications.tree_points import query_tree_points
  try:
    result = query_tree_points(_production_publication_service(),
      bbox=request.args.get('bbox'), release_key=str(request.args.get('release_key') or ''),
      limit=request.args.get('limit', 1000), offset=request.args.get('offset', 0))
  except ProductionPublicationError as exc:
    return jsonify({'ok': False, 'code': exc.code, 'message': str(exc)}), exc.status_code
  except (OSError, ValueError, TypeError) as exc:
    return jsonify({'ok': False, 'code': 'tree_points_query_failed', 'message': str(exc)}), 422
  return jsonify({'ok': True, **result}), 200


'''
replace_once(orchestrator / "routes/admin.py",
    "@admin_blueprint.post('/api/production-publications/<string:dataset_id>/terrain-grid')",
    route + "@admin_blueprint.post('/api/production-publications/<string:dataset_id>/terrain-grid')",
    "def query_production_tree_points():")
replace_once(orchestrator / "src/auth/admin_guard.py",
    "or (len(parts) == 2 and parts[1] == 'query')",
    "or (len(parts) == 2 and parts[1] == 'query')\n        or parts == ['baumkataster', 'tree-points']",
    "parts == ['baumkataster', 'tree-points']")
print("Baumkataster catalog, approved GPKG normalization, service-token route and tests installed.")
