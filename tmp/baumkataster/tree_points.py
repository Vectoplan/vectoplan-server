"""Persisted spatial tree index derived only from approved GeoPackage uploads."""
from __future__ import annotations

from hashlib import sha256
from functools import lru_cache
import json
import math
from pathlib import Path
import sqlite3
import subprocess
import tempfile
from threading import RLock, Thread
import time

DATASET_ID = "baumkataster"
SCHEMA_VERSION = "vectoplan-tree-points.v1"
INDEX_VERSION = "vectoplan-tree-index.v2"
_GLOBAL_ID_FIELDS = ("baumid", "baum_id", "gml_id", "gisid", "uuid", "globalid", "objectid")
_LOCK = RLock()
_JOBS = set()
_FAILED = {}


def _number(properties, names, default, maximum):
    for name in names:
        try:
            value = float(str(properties.get(name, "")).replace(",", "."))
            if math.isfinite(value) and 0 < value <= maximum:
                return value
        except (TypeError, ValueError):
            pass
    return default


def normalize_feature(feature, *, file_name, layer, identity_field=None, include_legacy_identity=False):
    geometry = feature.get("geometry") or {}
    if geometry.get("type") not in {"Point", "MultiPoint"}:
        return []
    coordinates = geometry.get("coordinates") or []
    points = [coordinates] if geometry["type"] == "Point" else coordinates
    properties = {str(key).casefold(): value for key, value in (feature.get("properties") or {}).items()}
    candidates = _GLOBAL_ID_FIELDS if identity_field is None else (() if identity_field == "fid" else (identity_field,))
    native = next((str(properties[name]) for name in candidates
                   if properties.get(name) is not None and str(properties[name]).strip()), None)
    # Official IDs survive renamed source uploads; FID is scoped to its layer/file.
    namespace = layer
    if native is None:
        fid = feature.get("id")
        if fid is None:
            fid = properties.get("fid")
        native = "" if fid is None else str(fid)
        namespace = file_name + ":" + layer
    if not native:
        raise ValueError("Tree feature has neither official identity nor a persistent GeoPackage FID")
    circumference = _number(properties, ("stammumfg", "stammumfang", "st_umfang", "umfang"), 0, 3000)
    trunk = _number(properties, ("trunkdiameterm", "stammdurchmesser_m"), circumference / (100 * math.pi) if circumference else .3, 10)
    height = _number(properties, ("heightm", "baumhoehe", "baumhöhe", "hoehe", "height"), 8, 100)
    crown = _number(properties, ("crowndiameterm", "kronedurch", "kronendurchmesser", "kron_durch", "kronenbreite"), 5, 60)
    species = next((str(properties[name]) for name in ("species", "art_dtsch", "gattung_deutsch", "gattung_de", "art_bot", "gattung") if properties.get(name)), "")
    result = []
    legacy_native = next((str(properties[name]) for name in ("baumid", "baum_id", "gml_id", "uuid", "kennzeich", "ident")
                          if properties.get(name) is not None), None)
    legacy_namespace = layer
    if legacy_native is None:
        legacy_native = str(feature.get("id") if feature.get("id") is not None else properties.get("fid", ""))
        legacy_namespace = file_name + ":" + layer
    for index, point in enumerate(points):
        if not isinstance(point, (list, tuple)) or len(point) < 2:
            continue
        lon, lat = float(point[0]), float(point[1])
        if not math.isfinite(lon) or not math.isfinite(lat) or not -180 <= lon <= 180 or not -90 < lat < 90:
            raise ValueError("Tree point was not transformed into valid WGS84 longitude/latitude")
        identity = f"{DATASET_ID}:{namespace}:{native}:{index}"
        row = {"id": sha256(identity.encode("utf-8")).hexdigest(), "longitude": lon, "latitude": lat,
                       "heightM": height, "crownDiameterM": crown, "trunkDiameterM": trunk, "species": species,
                       "source": {"file": file_name, "layer": layer, "featureId": native,
                                  "identityField": identity_field or ("fid" if namespace != layer else "source-id")}}
        if include_legacy_identity:
            row["_legacyId"] = sha256(f"{DATASET_ID}:{legacy_namespace}:{legacy_native}:{index}".encode()).hexdigest()
        result.append(row)
    return result


def _insert_rows(connection, rows):
    for row in rows:
        cursor = connection.execute("INSERT OR IGNORE INTO trees(tree_id,longitude,latitude,payload) VALUES(?,?,?,?)",
                                    (row["id"], row["longitude"], row["latitude"], json.dumps(row, ensure_ascii=False)))
        if cursor.rowcount:
            connection.execute("INSERT INTO tree_bounds VALUES(?,?,?,?,?)",
                               (cursor.lastrowid, row["longitude"], row["longitude"], row["latitude"], row["latitude"]))
        else:
            existing = connection.execute("SELECT longitude,latitude FROM trees WHERE tree_id=?", (row["id"],)).fetchone()
            if existing != (row["longitude"], row["latitude"]):
                raise ValueError("Tree source identity is reused for different locations")


def _unique_identity_field(source, layer):
    """Local tree numbers are not global IDs; prove uniqueness in the GPKG."""
    quote = lambda value: '"' + str(value).replace('"', '""') + '"'
    with sqlite3.connect(Path(source).resolve().as_uri() + "?mode=ro", uri=True) as connection:
        fields = {row[1].casefold(): row[1] for row in connection.execute("PRAGMA table_info(" + quote(layer.name) + ")")}
        for candidate in _GLOBAL_ID_FIELDS:
            if candidate not in fields:
                continue
            column = quote(fields[candidate])
            present, unique = connection.execute("SELECT count(" + column + "),count(DISTINCT " + column + ") FROM " + quote(layer.name)).fetchone()
            if present == unique == layer.feature_count:
                return candidate
    return "fid"


@lru_cache(maxsize=128)
def _index_version(path, modified, size):
    try:
        with sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True) as connection:
            row = connection.execute("SELECT value FROM tree_index_metadata WHERE key='schema'").fetchone()
            return row[0] if row else None
    except sqlite3.DatabaseError:
        return None


def index_is_current(path):
    path = Path(path)
    try:
        stat = path.stat()
    except FileNotFoundError:
        return False
    return _index_version(str(path), stat.st_mtime_ns, stat.st_size) == INDEX_VERSION


def _source_path(service, record, item, directory):
    if item.get("local_path") or item.get("stored_path"):
        path = service._stored_path(record, item)
        if item.get("size_bytes") is not None and path.stat().st_size != int(item["size_bytes"]):
            raise ValueError("Local tree source differs from the approved byte count")
        if item.get("sha256"):
            digest = sha256()
            with path.open("rb") as handle:
                for data in iter(lambda: handle.read(1024 * 1024), b""):
                    digest.update(data)
            if digest.hexdigest() != str(item["sha256"]).lower():
                raise ValueError("Local tree source differs from the approved SHA256")
        return path
    # Uploaded artifacts remain canonical in the dashboard object store. Use
    # its existing internal reference route (not an expiring signed URL), with
    # the same scoped service token as the other publication readers.
    _, url, _ = service.download_target(DATASET_ID, str(item["name"]), release_key=record["release_key"])
    if not url:
        raise ValueError("Tree GeoPackage has no readable publication reference")
    maximum = int(getattr(service.config_cls, "TREE_REGISTER_MAX_SOURCE_BYTES", 2 * 1024**3))
    declared = item.get("size_bytes")
    if declared is not None and (int(declared) < 0 or int(declared) > maximum):
        raise ValueError("Tree GeoPackage exceeds the bounded source size")
    path = Path(directory) / (sha256(str(item["name"]).encode()).hexdigest() + ".gpkg")
    digest, total = sha256(), 0
    with service.http.get(url, stream=True, allow_redirects=False,
        headers={"Accept-Encoding": "identity", "X-Vectoplan-Service-Token":
                 str(getattr(service.config_cls, "PRODUCTION_PUBLICATION_SERVICE_TOKEN", ""))},
        timeout=(int(getattr(service.config_cls, "INGESTION_DOWNLOAD_CONNECT_TIMEOUT_SECONDS", 10)),
                 int(getattr(service.config_cls, "INGESTION_DOWNLOAD_READ_TIMEOUT_SECONDS", 120)))) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError("Tree source must return a complete response without redirection")
        with path.open("wb") as output:
            for data in response.iter_content(chunk_size=1024 * 1024):
                if not data:
                    continue
                total += len(data)
                if total > maximum or (declared is not None and total > int(declared)):
                    raise ValueError("Tree GeoPackage exceeds its published byte count")
                digest.update(data)
                output.write(data)
    if (declared is not None and total != int(declared)) or (item.get("sha256") and digest.hexdigest() != str(item["sha256"]).lower()):
        raise ValueError("Tree GeoPackage byte count or SHA256 differs from the approved artifact")
    return path


def build_index(service, record, destination):
    """Stream GDAL output into SQLite. Source files and release receipts stay intact."""
    from src.ingestion.geodata_inspector import GeodataInspector
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    files = [item for item in record.get("files", []) if Path(str(item.get("name", ""))).suffix.lower() == ".gpkg"]
    if not files:
        raise ValueError("Baumkataster requires an uploaded GeoPackage with point layers")
    # Preserve the public IDs already used by whole-tree removal tombstones.
    # The legacy index identifies the first visible tree for each reused local
    # tree number by both its old ID and its real coordinate. Overrides are
    # durable across later releases, including renamed files with a GIS ID.
    legacy = {}
    if destination.is_file() and not index_is_current(destination):
        with sqlite3.connect(destination.resolve().as_uri() + "?mode=ro", uri=True) as previous:
            legacy = {row[0]: (row[1], row[2]) for row in previous.execute("SELECT tree_id,longitude,latitude FROM trees")}
    identity_path = destination.parent / "tree-identity-overrides.sqlite3"
    with sqlite3.connect(identity_path, timeout=600) as identities, tempfile.TemporaryDirectory(prefix="tree-index-", dir=destination.parent) as work:
        identities.execute("CREATE TABLE IF NOT EXISTS identities(canonical_id TEXT PRIMARY KEY, tree_id TEXT UNIQUE NOT NULL)")
        identities.execute("BEGIN IMMEDIATE")
        overrides = dict(identities.execute("SELECT canonical_id,tree_id FROM identities"))
        owners = {public_id: canonical for canonical, public_id in overrides.items()}
        preserved = set()
        staged = Path(work) / "trees.sqlite3"
        with sqlite3.connect(staged) as connection:
            connection.executescript("CREATE TABLE trees(id INTEGER PRIMARY KEY,tree_id TEXT UNIQUE NOT NULL,longitude REAL,latitude REAL,payload TEXT);"
                                     "CREATE VIRTUAL TABLE tree_bounds USING rtree(id,min_lon,max_lon,min_lat,max_lat);"
                                     "CREATE TABLE tree_index_metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);")
            eligible = 0
            feature_count = 0
            layer_counts = []
            for item in files:
                source = _source_path(service, record, item, work)
                layers = GeodataInspector(service.config_cls).inspect(source)
                for layer in layers:
                    if layer.geometry_type not in {"POINT", "MULTIPOINT"}:
                        continue
                    if layer.srid is None or layer.srid <= 0:
                        raise ValueError(f"Tree layer {layer.name} has no declared coordinate reference system")
                    identity_field = _unique_identity_field(source, layer)
                    eligible += 1
                    ndjson = Path(work) / f"points-{eligible}.geojsonl"
                    command = [str(getattr(service.config_cls, "OGR2OGR_BINARY", None) or "ogr2ogr"),
                               "-f", "GeoJSONSeq", str(ndjson), str(source), layer.name, "-t_srs", "EPSG:4326",
                               "-lco", "RS=NO", "-preserve_fid"]
                    completed = subprocess.run(command, capture_output=True, text=True, check=False,
                                               timeout=int(getattr(service.config_cls, "OGR2OGR_COMMAND_TIMEOUT_SECONDS", 600)))
                    if completed.returncode:
                        raise ValueError("GeoPackage tree transformation failed: " + completed.stderr[-1000:])
                    seen = 0
                    with ndjson.open(encoding="utf-8") as handle:
                        for line in handle:
                            if line.strip():
                                seen += 1
                                rows = normalize_feature(json.loads(line.lstrip("\x1e")), file_name=str(item["name"]),
                                    layer=layer.name, identity_field=identity_field, include_legacy_identity=bool(legacy))
                                for row in rows:
                                    canonical = row["id"]
                                    old_id = row.pop("_legacyId", None)
                                    previous_point = legacy.get(old_id)
                                    same_point = previous_point is not None and all(math.isclose(first, second, rel_tol=0, abs_tol=1e-7)
                                        for first, second in zip(previous_point, (row["longitude"], row["latitude"])))
                                    if canonical in overrides:
                                        row["id"] = overrides[canonical]
                                    elif same_point and old_id not in owners:
                                        row["id"] = old_id
                                        if canonical != old_id:
                                            identities.execute("INSERT INTO identities VALUES(?,?)", (canonical, old_id))
                                            overrides[canonical] = old_id
                                            owners[old_id] = canonical
                                    if row["id"] in legacy:
                                        preserved.add(row["id"])
                                _insert_rows(connection, rows)
                    if seen != layer.feature_count:
                        raise ValueError(f"GeoPackage layer {layer.name}: expected {layer.feature_count} features, GDAL emitted {seen}")
                    feature_count += seen
                    layer_counts.append({"layer": layer.name, "features": seen, "identityField": identity_field})
                    ndjson.unlink()
            if not eligible:
                raise ValueError("GeoPackage contains no Point or MultiPoint layer")
            if legacy and preserved != set(legacy):
                raise ValueError(f"Tree index repair would lose {len(set(legacy) - preserved)} existing public tree identities")
            count = connection.execute("SELECT count(*) FROM trees").fetchone()[0]
            connection.executemany("INSERT INTO tree_index_metadata VALUES(?,?)", [
                ("schema", INDEX_VERSION), ("release_key", str(record["release_key"])),
                ("source_feature_count", str(feature_count)), ("point_count", str(count)),
                ("preserved_legacy_ids", str(len(preserved))), ("layers", json.dumps(layer_counts)),
            ])
            connection.commit()
        # Commit compatibility receipts before atomic publication. A failed
        # replace keeps the old serving file and can safely retry with receipts.
        identities.commit()
        staged.replace(destination)


def _approved_record(service, release_key=""):
    from src.publications.service import ProductionPublicationError
    approved = service.get_approved_file_collection(DATASET_ID)
    release = str(approved["release_key"])
    if release_key and release_key != release:
        raise ProductionPublicationError("Tree release is not approved", status_code=409, code="tree_release_not_approved")
    record = service.get_non_spatial(DATASET_ID, release_key=release)
    # Use a digest in the filesystem even for records imported by older code.
    path = service.non_spatial_root / DATASET_ID / "tree-serving" / (sha256(release.encode()).hexdigest() + ".sqlite3")
    return record, path


def prepare_tree_points(service, *, release_key="", background=True):
    record, path = _approved_record(service, release_key)
    key = str(path)
    if index_is_current(path):
        return {"status": "ready", "release_key": record["release_key"]}
    with _LOCK:
        if key in _JOBS:
            return {"status": "preparing", "release_key": record["release_key"]}
        failure = _FAILED.get(key)
        if failure and time.monotonic() - failure[0] < 60:
            return {"status": "failed", "release_key": record["release_key"], "message": failure[1]}
        _JOBS.add(key)
    def run():
        try:
            build_index(service, record, path)
            with _LOCK:
                _FAILED.pop(key, None)
        except Exception as exc:
            with _LOCK:
                _FAILED[key] = (time.monotonic(), str(exc)[:1000])
        finally:
            with _LOCK:
                _JOBS.discard(key)
    if background:
        Thread(target=run, name="baumkataster-normalize", daemon=True).start()
    else:
        run()
    return {"status": "ready" if index_is_current(path) else "preparing", "release_key": record["release_key"]}


def query_index(path, bbox, *, limit=1000, offset=0):
    with sqlite3.connect(f"file:{Path(path).as_posix()}?mode=ro", uri=True) as connection:
        clause = (" FROM trees t JOIN tree_bounds b ON b.id=t.id WHERE b.max_lon>=? AND b.min_lon<=?"
                  " AND b.max_lat>=? AND b.min_lat<=? AND t.longitude>=? AND t.longitude<=? AND t.latitude>=? AND t.latitude<=?")
        min_lon, min_lat, max_lon, max_lat = bbox
        values = (min_lon, max_lon, min_lat, max_lat) * 2
        count = connection.execute("SELECT count(*)" + clause, values).fetchone()[0]
        rows = connection.execute("SELECT t.payload" + clause + " ORDER BY t.tree_id LIMIT ? OFFSET ?", (*values, limit, offset))
        return [json.loads(row[0]) for row in rows], count


def query_tree_points(service, *, bbox, release_key="", limit=1000, offset=0):
    from src.publications.service import ProductionPublicationError
    bounds = tuple(float(value) for value in str(bbox or "").split(","))
    if len(bounds) != 4 or not all(math.isfinite(value) for value in bounds):
        raise ValueError("bbox must contain four finite WGS84 coordinates")
    a, b, c, d = bounds
    if not -180 <= a < c <= 180 or not -90 < b < d < 90 or c - a > .05 or d - b > .05:
        raise ValueError("Tree bbox must be a bounded local WGS84 window (at most .05 degrees)")
    limit, offset = int(limit), int(offset)
    if not 1 <= limit <= 1000 or not 0 <= offset <= 1_000_000:
        raise ValueError("Tree pagination limit or offset is invalid")
    record, path = _approved_record(service, release_key)
    if not index_is_current(path):
        state = prepare_tree_points(service, release_key=release_key)
        raise ProductionPublicationError("Tree normalization " + state["status"], status_code=503, code="tree_points_preparing")
    items, count = query_index(path, bounds, limit=limit, offset=offset)
    return {"schemaVersion": SCHEMA_VERSION, "dataset_id": DATASET_ID, "release_key": record["release_key"],
            "source_partial": bool(record.get("source_partial")), "items": items,
            "counts": {"matched": count, "returned": len(items)},
            "nextOffset": offset + len(items) if offset + len(items) < count else None}
