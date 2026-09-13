"""Probe live stored Berlin chunks through HTTP; never generate/materialize.

Run inside the Chunk container; uses its /opt/vectoplan service source path.
Reads only Config and HTTP with the Python standard library;
no WSGI import, app factory, database connection or command endpoints.
"""
import argparse
from collections import Counter
import gzip
import json
import math
import os
from pathlib import Path
import time
import sys
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

service_source = Path("/opt/vectoplan/services/vectoplan-chunk")
if service_source.is_dir():
    sys.path.insert(0, str(service_source))
from config import Config


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def coordinate(value):
    return tuple(int(value[axis]) for axis in ("chunkX", "chunkY", "chunkZ"))


def key(value):
    return ":".join(str(part) for part in value)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:" + os.environ.get("PORT", "5000"))
    parser.add_argument("--output", type=Path, default=Path("/tmp/berlin-chunk-readonly-audit.json"))
    parser.add_argument("--maximum-chunks", type=int, default=48)
    args = parser.parse_args()
    maximum = min(96, max(1, args.maximum_chunks))
    project = "chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657"
    world = "world_spawn"
    route = f"/projects/{project}/worlds/{world}/chunks"
    opener = build_opener(ProxyHandler({}), NoRedirect())
    headers = {
        str(Config.VECTOPLAN_CHUNK_SERVICE_ID_HEADER): "vectoplan-editor",
        str(Config.VECTOPLAN_CHUNK_SERVICE_API_KEY_HEADER): str(Config.VECTOPLAN_CHUNK_SERVICE_API_KEY),
        "User-Agent": "vectoplan-editor/readonly-berlin-chunk-audit",
        "Accept": "application/json", "Accept-Encoding": "gzip",
        "X-Vectoplan-Chunk-Content-Profile": "surface-shell.v1",
    }
    requests_report = []
    report = {"projectId": project, "worldId": world, "readOnly": True,
              "allowGenerated": False, "materializeGenerated": False,
              "requests": requests_report, "chunks": [], "hintEdges": [], "unresolvedHints": []}

    def request(method, suffix, *, params=None, body=None, label):
        started = time.perf_counter()
        url = args.base_url.rstrip("/") + route + suffix
        if params:
            url += "?" + urlencode(params)
        data = json.dumps(body, separators=(",", ":")).encode("utf-8") if body is not None else None
        request_headers = {**headers, **({"Content-Type": "application/json"} if data is not None else {})}
        try:
            response = opener.open(Request(url, data=data, headers=request_headers, method=method), timeout=120)
        except HTTPError as error:
            response = error
        with response:
            status = response.status
            response_headers = response.headers
            raw = response.read(128 * 1024 * 1024 + 1)
        if len(raw) > 128 * 1024 * 1024:
            raise RuntimeError(f"{label} exceeded the diagnostic response limit")
        decoded = gzip.decompress(raw) if response_headers.get("Content-Encoding", "").lower() == "gzip" else raw
        received = time.perf_counter()
        # Do not log request headers, response cookies, tokens or error bodies.
        item = {"label": label, "method": method, "status": status,
                "elapsedMs": round((received - started) * 1000, 2), "decodedResponseBytes": len(decoded),
                "wireResponseBytes": len(raw), "contentLength": response_headers.get("Content-Length"),
                "contentEncoding": response_headers.get("Content-Encoding", "identity")}
        requests_report.append(item)
        if status != 200:
            raise RuntimeError(f"{label} returned HTTP {status}")
        payload = json.loads(decoded)
        item["jsonParseMs"] = round((time.perf_counter() - received) * 1000, 2)
        item["compactJsonBytes"] = len(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode())
        if payload.get("ok") is not True:
            raise RuntimeError(f"{label} did not return ok=true")
        return payload

    try:
        stored = {}
        index = None
        for page in range(8):
            index = request("GET", "/index", params={"nonAirOnly": "false", "limit": 512, "offset": page * 512}, label=f"stored-index-page-{page}")
            for item in index.get("chunks", []):
                stored[coordinate(item)] = item
            if not index.get("hasMore"):
                break
        assert index is not None and stored, "No active stored chunks found"
        fingerprint = index["fingerprint"]
        report["storedChunkCount"] = index["total"]
        report["indexedChunkCount"] = len(stored)
        report["indexTruncated"] = bool(index.get("hasMore"))
        report["initialFingerprint"] = fingerprint
        snapshot_flags = {"preferSnapshot": "true", "allowGenerated": "false", "materializeGenerated": "false",
                          "includeSnapshot": "false", "includeRouteHints": "false", "contentProfile": "surface-shell.v1"}
        loaded = {}

        def inspect(entry):
            chunk = entry["chunk"]
            address = coordinate(chunk)
            assert entry["source"] == "snapshot", (key(address), entry.get("source"))
            flags = entry.get("flags") or {}
            assert not flags.get("providerGenerated") and not flags.get("createdSnapshot")
            size = int(chunk.get("chunkSize", 16))
            refs = chunk.get("objectRefs") or []
            local_count, nonlocal_count, malformed = 0, 0, 0
            construction_refs = []
            for ref in refs:
                metadata = ref.get("metadata") or {}
                if metadata.get("renderProfile") != "construction-grid":
                    continue
                cells = metadata.get("constructionCells") or []
                for cell in cells:
                    raw = [cell.get(axis, cell.get("world" + axis.upper())) for axis in ("x", "y", "z")]
                    if not all(isinstance(value, (int, float)) and math.isfinite(value) and int(value) == value for value in raw):
                        malformed += 1
                    elif tuple(int(value) // size for value in raw) == address:
                        local_count += 1
                    else:
                        nonlocal_count += 1
                construction_refs.append({"objectInstanceId": ref.get("objectInstanceId"), "cellCount": len(cells)})
            hint = (chunk.get("metadata") or {}).get("structureStreaming") or {}
            hints = sorted({coordinate(item) for item in hint.get("chunkCoordinates", [])})
            for destination in hints:
                report["hintEdges"].append({"from": key(address), "to": key(destination), "stored": destination in stored})
                if destination not in stored:
                    report["unresolvedHints"].append({"from": key(address), "to": key(destination)})
            overlays = (chunk.get("metadata") or {}).get("geodataOverlays") or {}
            tree_count = sum(len((item.get("geometry") or {}).get("features") or []) for item in overlays.get("items", [])
                             if item.get("renderMode") == "tree-instances")
            surface = (chunk.get("metadata") or {}).get("terrainSurface") or {}
            corners = surface.get("cornerHeights") or []
            record = {"chunkKey": key(address), "source": entry["source"],
                "compactChunkBytes": len(json.dumps(chunk, separators=(",", ":"), ensure_ascii=False).encode()),
                "objectRefCount": len(refs), "objectTypes": dict(Counter(ref.get("objectTypeId") for ref in refs)),
                "constructionCellCount": local_count, "nonlocalConstructionCells": nonlocal_count,
                "malformedConstructionCells": malformed, "constructionRefs": construction_refs,
                "structureHints": [key(item) for item in hints],
                "upperStructureHints": [key(item) for item in hints if item[1] > address[1]],
                "treeCount": tree_count, "terrainCornerCount": len(corners), "sampleStepM": surface.get("sampleStepM"),
                "terrainRange": [min(corners), max(corners)] if corners else None,
                "cellEncoding": chunk.get("cells", {}).get("encoding") if isinstance(chunk.get("cells"), dict) else "dense"}
            report["chunks"].append(record)
            loaded[address] = hints
            assert nonlocal_count == malformed == 0, record
            return hints

        target = (-3, 0, -3)
        report["requestedBenchmark"] = key(target)
        assert target in stored, "The benchmark -3:0:-3 is no longer a stored chunk; no generation attempted"
        baseline = request("GET", "", params={**snapshot_flags, "chunkX": -3, "chunkY": 0, "chunkZ": -3}, label="benchmark-single-get")
        pending = set(inspect(baseline))
        # Start with the benchmark's own full building chain, then nearby stored
        # ground chunks. Never request a coordinate absent from the stored index.
        nearby = sorted((item for item in stored if item[1] == 0 and item != target),
                        key=lambda item: abs(item[0] + 3) + abs(item[2] + 3))[:4]
        pending.update(nearby)
        while len(loaded) < maximum:
            selected = sorted((pending & stored.keys()) - loaded.keys(), key=lambda item: (item[1], item[0], item[2]))[:min(6, maximum - len(loaded))]
            if not selected:
                break
            payload = request("POST", "/batch", params=snapshot_flags,
                body={"chunks": [{"chunkX": x, "chunkY": y, "chunkZ": z} for x, y, z in selected]},
                label="stored-batch-" + str(len(loaded)))
            assert payload["counts"]["generated"] == payload["counts"]["createdSnapshots"] == 0
            assert payload["counts"]["errors"] == 0
            for entry in payload["chunks"]:
                pending.update(inspect(entry))
        report["loadedChunkCount"] = len(loaded)
        report["upperChunksLoaded"] = [key(item) for item in sorted(loaded) if item[1] > 0]
        report["remainingStoredHints"] = [key(item) for item in sorted((pending & stored.keys()) - loaded.keys())]
        after = request("GET", "/index", params={"nonAirOnly": "false", "limit": 1}, label="stored-index-after")
        report["snapshotFingerprintUnchanged"] = after["fingerprint"] == fingerprint
        assert report["snapshotFingerprintUnchanged"], "Stored snapshot content/revisions changed during the read-only audit"
        report["ok"] = True
    except Exception as error:
        report["ok"] = False
        report["error"] = str(error)[:500]
        raise
    finally:
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(report, ensure_ascii=False, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    main()
