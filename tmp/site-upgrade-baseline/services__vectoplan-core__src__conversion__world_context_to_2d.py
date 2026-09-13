"""Project the same compact world geometry used by 3D into CAD millimetres.

Context is independent of a building's cutting plane: terrain elevation or a
roof's anchor must never hide a neighbouring building or a parcel boundary.
"""
from collections.abc import Mapping
import math

from src.conversion.construction_to_2d import _bounds

WORLD_CONTEXT_VERSION = "core-world-context-to-2d.v1"


def _finite_number(value, fallback):
    try:
        result = float(value)
    except (ValueError, TypeError):
        return fallback
    return result if math.isfinite(result) else fallback


def _ring(values, scale):
    points = []
    for value in values if isinstance(values, list) else []:
        if not isinstance(value, (list, tuple)) or len(value) < 2:
            continue
        try:
            point = [float(value[0]) * scale, float(value[1]) * scale]
        except (ValueError, TypeError):
            continue
        if all(math.isfinite(v) for v in point):
            points.append(point)
    return points


def append_world_context(projection, context, *, parcel_selection=None):
    """Append bounded paths/polygons, retaining authoritative object identity."""
    context = context if isinstance(context, Mapping) else {}
    frame = context.get("coordinateFrame") or projection.get("coordinate_frame")
    cell_size = _finite_number(context.get("cellSizeMeters"), 1)
    scale = (cell_size if cell_size > 0 else 1) * 1000
    sheet = projection["sheets"][0]
    viewport = sheet["viewports"][0]
    result = []
    seen = set()

    def emit(key, layer, geometry, *, source=None, label=""):
        if key in seen:
            return
        seen.add(key)
        result.append({"element_ref": "world_context_" + key, "kind": "structure",
                       "form": geometry["form"], "geometry": geometry,
                       "layer": layer, "view_refs": [viewport["viewport_ref"]],
                       "context_only": True, "label": label or layer,
                       "source": {"kind": "core_world_context", **(source or {})}})

    def polygons(key, values, layer, *, source=None, label=""):
        for i, polygon in enumerate(values if isinstance(values, list) else []):
            rings = [_ring(r, scale) for r in polygon if isinstance(r, list)] if isinstance(polygon, list) else []
            rings = [r for r in rings if len(r) >= 3]
            if rings:
                emit(f"{key}_{i}", layer, {"form": "region", "outer_ring_mm": rings[0],
                     "holes_mm": rings[1:]}, source=source, label=label)

    for item in context.get("objects") or []:
        if not isinstance(item, Mapping):
            continue
        metadata = item.get("metadata") if isinstance(item.get("metadata"), Mapping) else {}
        object_id = str(item.get("objectInstanceId") or "")
        footprint = item.get("footprint") if isinstance(item.get("footprint"), Mapping) else {}
        coordinates = footprint.get("coordinates") or []
        values = [coordinates] if footprint.get("type") == "Polygon" else coordinates
        source = {"object_instance_id": object_id, "object_type_id": item.get("objectTypeId"),
                  "revision": item.get("revision")}
        building_id = metadata.get("lod2BuildingId")
        ground = item.get("groundFootprints")
        if building_id and ground:
            polygons("building_" + str(building_id), ground, "context_buildings", source=source, label="LoD2-Gebäude")
        elif item.get("objectTypeId") == "planning_build_area":
            polygons(object_id, values, "context_planning", source=source, label=metadata.get("label") or "Gebäude")
        if item.get("objectTypeId") == "building_roof":
            polygons("roof_" + object_id, values, "context_roofs", source=source, label="Dachkontur")

    for i, item in enumerate(context.get("overlays") or []):
        if not isinstance(item, Mapping):
            continue
        geometry = item.get("geometry") if isinstance(item.get("geometry"), Mapping) else {}
        dataset = str(item.get("datasetId") or item.get("id") or i)
        if geometry.get("type") == "MultiLineString":
            segments = []
            for line in geometry.get("coordinates") or []:
                points = _ring(line, scale)
                segments.extend([[points[j - 1], points[j]] for j in range(1, len(points))])
            if segments:
                parcel = "flurst" in dataset.lower() or "parcel" in dataset.lower()
                emit(f"overlay_{dataset}_{i}", "context_parcels" if parcel else "context_streets",
                     {"form": "network", "segments_mm": segments, "thickness_mm": 1},
                     source={"dataset_id": dataset}, label=item.get("label") or dataset)
        elif geometry.get("type") == "TreeInstances":
            # One renderer path per source tile, not one DOM subtree per leaf,
            # trunk, cell or repeated reference in a vertical chunk.
            paths = []
            for tree in geometry.get("features") or []:
                if not isinstance(tree, Mapping):
                    continue
                position = tree.get("position") or {}
                if isinstance(position, list) and len(position) >= 3:
                    x, z = position[0], position[2]
                elif isinstance(position, Mapping):
                    x, z = position.get("x"), position.get("z")
                else:
                    continue
                x, z = _finite_number(x, None), _finite_number(z, None)
                if x is None or z is None:
                    continue
                radius_mm = max(.5, min(30, _finite_number(tree.get("crownDiameterM"), 5) / 2)) * 1000
                # Centres are world-cell coordinates; crown dimensions are
                # metres and must not be multiplied by the world's cell size.
                points = [[x * scale + math.cos(a * math.pi / 4) * radius_mm,
                           z * scale + math.sin(a * math.pi / 4) * radius_mm] for a in range(9)]
                paths.extend([[points[j - 1], points[j]] for j in range(1, 9)])
            if paths:
                emit(f"trees_{i}", "context_trees", {"form": "network", "segments_mm": paths,
                     "thickness_mm": 1}, source={"dataset_id": dataset}, label="Bäume")

    # Selected parcels are available even while optional geodata services are
    # unavailable. The coordinate transform is shared with the Chunk earth grid.
    selection = parcel_selection if isinstance(parcel_selection, Mapping) else {}
    if isinstance(frame, Mapping) and frame.get("worldWidthCells") and frame.get("worldHeightCells"):
        origin = frame.get("storageOrigin") or {}
        width, height = float(frame["worldWidthCells"]), float(frame["worldHeightCells"])
        meridian = float(frame.get("centralMeridianDegrees") or 0)
        for index, parcel in enumerate([*(selection.get("parcels") or []), *(selection.get("adjacentParcels") or [])]):
            geometry = parcel.get("geometry") or {}
            values = geometry.get("coordinates") or []
            values = [values] if geometry.get("type") == "Polygon" else values
            local = []
            for polygon in values:
                rings = []
                for ring in polygon:
                    projected = []
                    for lon, lat in _ring(ring, 1):
                        x = ((lon - meridian) / 360 * width - float(origin.get("x") or 0) + width / 2) % width - width / 2
                        z = lat / 180 * height - float(origin.get("z") or 0)
                        projected.append([x, z])
                    rings.append(projected)
                local.append(rings)
            polygons("selected_parcel_" + str(index), local, "context_parcels", label="Flurstück")

    sheet["elements"] = [*result, *sheet["elements"]]
    focus_elements = [element for element in sheet["elements"] if element.get("layer") not in {
        "context_streets", "context_parcels", "context_trees"}]
    viewport["model_view_box_mm"] = _bounds(focus_elements or sheet["elements"], 1000)
    if frame:
        projection["coordinate_frame"] = {**frame, "modelCellSizeMm": scale}
    projection["world_context"] = {"converter_version": WORLD_CONTEXT_VERSION,
                                   "element_count": len(result), "revision": context.get("revision"),
                                   "errors": context.get("errors") or []}
    return {"worldContextElementCount": len(result), "worldContextVersion": WORLD_CONTEXT_VERSION,
            "worldContextErrors": context.get("errors") or []}
