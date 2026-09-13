"""Read GeoPackage row/identity counts and compare the persisted serving index."""
import json
import sqlite3
from pathlib import Path
from types import SimpleNamespace
from config import Config
from src.publications.service import ProductionPublicationService
from src.publications.tree_points import _approved_record

service = ProductionPublicationService(Config, ingestion_service=SimpleNamespace())
record, index = _approved_record(service)
result = {"release_key": record["release_key"], "layers": []}
quote = lambda name: '"' + name.replace('"', '""') + '"'
for item in record.get("files", []):
    source = Path(str(item.get("local_path") or item.get("stored_path") or ""))
    if source.suffix.lower() != ".gpkg" or not source.is_file():
        continue
    with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as connection:
        layers = connection.execute("SELECT table_name,geometry_type_name,srs_id FROM gpkg_geometry_columns").fetchall()
        for layer, geometry, srid in layers:
            names = [row[1] for row in connection.execute("PRAGMA table_info(" + quote(layer) + ")")]
            identifiers = [name for name in names if name.casefold() in ("baumid", "baum_id", "gml_id", "uuid", "kennzeich", "ident", "fid", "gisid", "pitid", "objectid", "globalid", "standortnr")]
            columns = {}
            for name in identifiers:
                columns[name] = connection.execute("SELECT count(" + quote(name) + "),count(DISTINCT " + quote(name) + ") FROM " + quote(layer)).fetchone()
            result["layers"].append({"layer": layer, "geometry": geometry, "srid": srid,
                "row_count": connection.execute("SELECT count(*) FROM " + quote(layer)).fetchone()[0],
                "columns": names, "identity_nonnull_distinct": columns})
if index.is_file():
    with sqlite3.connect(index.resolve().as_uri() + "?mode=ro", uri=True) as connection:
        result["index_count"] = connection.execute("SELECT count(*) FROM trees").fetchone()[0]
        result["index_counts_by_layer"] = connection.execute("SELECT json_extract(payload,'$.source.layer'),count(*) FROM trees GROUP BY 1").fetchall()
print(json.dumps(result, ensure_ascii=False, indent=2))
