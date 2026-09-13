"""Bounded live snapshot -> production serializer audit, with DB-enforced RO.

This does not verify HTTP authorization: the separate service-header HTTP audit
received 403. No access settings are changed and no ticket is fabricated.
No WSGI/app factory/startup hooks, chunk generation routes, or commands run.
"""
import argparse
from collections import Counter
from copy import deepcopy
import gzip
import json
import math
from pathlib import Path
import sys
import time

source = Path("/opt/vectoplan/services/vectoplan-chunk")
if source.is_dir():
    sys.path.insert(0, str(source))
from flask import Flask
from sqlalchemy import text
from config import Config
from extensions import db
from models.chunk import ChunkSnapshot
from routes.chunks import (_resolve_project_world_context, _find_chunk_snapshots,
    _runtime_content_from_snapshot, _serialize_chunk_load_result)
from src.geodata.structure_streaming import structure_streaming_hints


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), default=str).encode("utf-8")


def coord(value):
    return tuple(int(value[axis]) for axis in ("chunkX", "chunkY", "chunkZ"))


def label(address):
    return ":".join(str(value) for value in address)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("/tmp/berlin-snapshot-serializer-readonly.json"))
    parser.add_argument("--maximum-chunks", type=int, default=24)
    args = parser.parse_args()
    maximum = min(96, max(1, args.maximum_chunks))
    app = Flask("berlin-snapshot-serializer-readonly")
    app.config.from_object(Config)
    app.config["SERVICE_CONFIG_CLASS"] = Config
    options = deepcopy(app.config.get("SQLALCHEMY_ENGINE_OPTIONS") or {})
    connect_args = dict(options.get("connect_args") or {})
    # Enforce read-only on every connection/transaction, even if a read helper
    # rolls its session back. Preserve the deployment's existing search_path.
    connect_args["options"] = (str(connect_args.get("options") or "")
                               + " -c default_transaction_read_only=on -c statement_timeout=60000")
    options["connect_args"] = connect_args
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = options
    db.init_app(app)
    report = {"httpAccessVerified": False, "httpProbeStatus": 403,
        "scope": "existing snapshot -> current production serializer (no HTTP handler)",
        "noWsgiStartup": True, "chunks": [], "batches": [], "hintEdges": [], "unresolvedHints": []}
    with app.app_context(), app.test_request_context("/?contentProfile=surface-shell.v1",
            headers={"User-Agent": "vectoplan-editor/readonly-serializer-audit"}):
        try:
            assert db.engine.dialect.name == "postgresql", "This audit requires PostgreSQL read-only transactions"
            db.session.autoflush = False
            assert db.session.execute(text("SHOW transaction_read_only")).scalar_one() == "on"
            report["databaseTransactionReadOnly"] = True
            started = time.perf_counter()
            project, universe, world = _resolve_project_world_context(
                "chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657", "world_spawn")
            report["projectResolutionMs"] = round((time.perf_counter() - started) * 1000, 2)
            report.update(projectId=project.project_id, worldId=world.world_id)
            rows = db.session.query(ChunkSnapshot.chunk_x, ChunkSnapshot.chunk_y, ChunkSnapshot.chunk_z).filter(
                ChunkSnapshot.world_db_id == world.id, ChunkSnapshot.deleted_at.is_(None),
                ChunkSnapshot.status == "active").all()
            stored = {(int(x), int(y), int(z)) for x, y, z in rows}
            report["storedChunkCount"] = len(stored)
            target = (-3, 0, -3)
            assert target in stored, "Benchmark snapshot -3:0:-3 missing; no generation attempted"
            pending, loaded = {target}, set()
            # Inspect the benchmark alone first so its byte/latency comparison
            # is meaningful, then follow the actual upper-building hint chain.
            while len(loaded) < maximum:
                selected = sorted((pending & stored) - loaded, key=lambda item: (item[1], item[0], item[2]))[:min(6 if loaded else 1, maximum - len(loaded))]
                if not selected:
                    break
                items = [{"chunkX": x, "chunkY": y, "chunkZ": z, "chunkKey": label((x, y, z))} for x, y, z in selected]
                began = time.perf_counter()
                snapshots = _find_chunk_snapshots(world=world, chunk_items=items, include_deleted=False)
                fetched = time.perf_counter()
                hints = structure_streaming_hints(world, items)
                hinted = time.perf_counter()
                batch = {"chunks": [label(item) for item in selected], "snapshotFetchMs": round((fetched - began) * 1000, 2),
                         "structureHintMs": round((hinted - fetched) * 1000, 2)}
                report["batches"].append(batch)
                for address in selected:
                    snapshot = snapshots[label(address)]
                    began = time.perf_counter()
                    runtime = _runtime_content_from_snapshot(snapshot=snapshot, project=project, universe=universe, world=world)
                    adapted = time.perf_counter()
                    result = {"source": "snapshot", "chunkKey": label(address), "chunk": runtime,
                              "snapshot": snapshot, "materialized": True, "generated": False, "createdSnapshot": False}
                    body = _serialize_chunk_load_result(project=project, universe=universe, world=world, result=result,
                        include_context=False, include_snapshot_metadata=False, include_route_hints=False,
                        compact_cells=True, structure_hints=hints)
                    serialized = time.perf_counter()
                    raw = compact(body)
                    encoded = time.perf_counter()
                    chunk = body["chunk"]
                    size = int(chunk["chunkSize"])
                    refs = chunk.get("objectRefs") or []
                    construction, nonlocal_cells, malformed = 0, 0, 0
                    per_ref = []
                    for ref in refs:
                        metadata = ref.get("metadata") or {}
                        if metadata.get("renderProfile") != "construction-grid":
                            continue
                        cells = metadata.get("constructionCells") or []
                        construction += len(cells)
                        for cell in cells:
                            values = [cell.get(axis, cell.get("world" + axis.upper())) for axis in ("x", "y", "z")]
                            if not all(isinstance(value, (int, float)) and math.isfinite(value) and int(value) == value for value in values):
                                malformed += 1
                            elif tuple(int(value) // size for value in values) != address:
                                nonlocal_cells += 1
                        per_ref.append({"objectInstanceId": ref.get("objectInstanceId"), "constructionCellCount": len(cells)})
                    destinations = {coord(item) for item in (chunk.get("metadata") or {}).get("structureStreaming", {}).get("chunkCoordinates", [])}
                    for destination in sorted(destinations):
                        report["hintEdges"].append({"from": label(address), "to": label(destination), "stored": destination in stored})
                        if destination not in stored:
                            report["unresolvedHints"].append({"from": label(address), "to": label(destination)})
                    pending.update(destinations)
                    loaded.add(address)
                    overlays = (chunk.get("metadata") or {}).get("geodataOverlays") or {}
                    trees = sum(len((item.get("geometry") or {}).get("features") or []) for item in overlays.get("items", [])
                                if item.get("renderMode") == "tree-instances")
                    roof_ids = [ref.get("objectInstanceId") for ref in refs if ref.get("objectTypeId") == "building_roof"]
                    surface = (chunk.get("metadata") or {}).get("terrainSurface") or {}
                    corners = surface.get("cornerHeights") or []
                    record = {"chunkKey": label(address), "source": "snapshot", "revision": snapshot.chunk_revision,
                        "runtimeAdapterMs": round((adapted - began) * 1000, 2),
                        "serializerMs": round((serialized - adapted) * 1000, 2), "jsonEncodeMs": round((encoded - serialized) * 1000, 2),
                        "compactBodyBytes": len(raw), "gzipEstimateBytes": len(gzip.compress(raw, compresslevel=6)),
                        "storedObjectRefsBytes": len(compact(snapshot.object_refs_json or [])),
                        "projectedObjectRefsBytes": len(compact(refs)), "objectRefCount": len(refs),
                        "objectTypes": dict(Counter(ref.get("objectTypeId") for ref in refs)),
                        "constructionCellCount": construction, "nonlocalConstructionCells": nonlocal_cells,
                        "malformedConstructionCells": malformed, "constructionRefs": per_ref,
                        "roofObjectIds": roof_ids, "structureHints": [label(item) for item in sorted(destinations)],
                        "upperStructureHints": [label(item) for item in sorted(destinations) if item[1] > address[1]],
                        "treeCount": trees, "terrainCornerCount": len(corners), "sampleStepM": surface.get("sampleStepM"),
                        "terrainRange": [min(corners), max(corners)] if corners else None}
                    report["chunks"].append(record)
                    assert nonlocal_cells == malformed == 0, "Invalid construction-cell projection in " + label(address)
                print(json.dumps({"progress": "serialized", "chunks": batch["chunks"], "loaded": len(loaded)}), flush=True)
            report["loadedChunkCount"] = len(loaded)
            report["upperChunksLoaded"] = [label(item) for item in sorted(loaded) if item[1] > 0]
            report["remainingStoredHints"] = [label(item) for item in sorted((pending & stored) - loaded)]
            report["ormPendingWrites"] = len(db.session.new) + len(db.session.dirty) + len(db.session.deleted)
            assert report["ormPendingWrites"] == 0
            assert db.session.execute(text("SHOW transaction_read_only")).scalar_one() == "on"
            report["ok"] = True
        except Exception as error:
            report["ok"] = False
            report["error"] = type(error).__name__ + ": " + str(error)[:500]
            raise
        finally:
            db.session.rollback()
            db.session.remove()
            db.engine.dispose()
            args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            print(json.dumps(report, ensure_ascii=False, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    main()
