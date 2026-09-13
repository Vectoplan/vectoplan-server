"""Fix approved collection shadowing without changing uploads or releases."""
from pathlib import Path
import shutil

staging = Path(__file__).resolve().parent
root = staging.parents[2] / "vectoplan-bigdata/services/vectoplan-geoserver-orchestrator"
path = root / "src/admin/dashboard_service.py"
source = path.read_text(encoding="utf-8")


def replace_once(before, after, marker):
    global source
    if marker in source:
        return
    assert source.count(before) == 1, source.count(before)
    source = source.replace(before, after)


replace_once('''      if dataset_id in dataset_positions:
        # Ein echter, gemanagter PostGIS-/WFS-Datensatz hat immer Vorrang vor
        # einer gleichnamigen Datei-Download-Sammlung.
        continue
      else:''', '''      if dataset_id in dataset_positions:
        position = dataset_positions[dataset_id]
        if self._is_managed_catalog_entry(datasets[position]):
          continue
        # A raw upload directory is discovered as an invalid vector dataset.
        # Its approved file collection is the actual dataset shown to users.
        datasets[position] = entry
      else:''', 'self._is_managed_catalog_entry(datasets[position])')

replace_once('''        definition = self.definitions.get_or_seed(
          dataset_id,
          default_openlayers_visible=default_visible,
        )
        dataset["definition"] = definition.to_dict(include_payloads=False)
        dataset["openlayers_visible"] = bool(definition.openlayers_visible)
        stored_sources = [''', '''        if dataset.get("file_collection"):
          # Reading a file release must not create a phantom vector definition
          # or replace its file count with an older PostGIS manifest's sources.
          definition = self.definitions.get(dataset_id)
          dataset["definition"] = definition.to_dict(include_payloads=False) if definition else None
          dataset["openlayers_visible"] = bool(
            dataset.get("openlayers_supported") and definition and definition.openlayers_visible
          )
          continue
        definition = self.definitions.get_or_seed(
          dataset_id,
          default_openlayers_visible=default_visible,
        )
        dataset["definition"] = definition.to_dict(include_payloads=False)
        dataset["openlayers_visible"] = bool(definition.openlayers_visible)
        stored_sources = [''', 'Reading a file release must not create a phantom vector definition')

replace_once('''  @staticmethod
  def _approved_file_collection_entry(publication: Dict[str, Any]) -> Dict[str, Any]:''', '''  @staticmethod
  def _is_managed_catalog_entry(dataset: Dict[str, Any]) -> bool:
    """Retain real vector datasets, including invalid manifests needing repair."""
    return bool(
      dataset.get("overall_valid")
      or dataset.get("manifest_exists")
      or dataset.get("manifest_loaded")
      or dataset.get("manifest_valid")
      or dataset.get("published_known")
      or dataset.get("manifest_source_count")
      or dataset.get("source_file_count")
      or dataset.get("source_files")
      or (dataset.get("discovery_summary") or {}).get("source_file_count")
    )

  @staticmethod
  def _approved_file_collection_entry(publication: Dict[str, Any]) -> Dict[str, Any]:''', 'def _is_managed_catalog_entry(')
path.write_text(source, encoding="utf-8")
shutil.copyfile(staging / "test_admin_file_collection_priority.py", root / "tests/test_admin_file_collection_priority.py")
print("Installed approved-collection catalog priority fix and summary regression tests.")
