"""Solid union for the CAD modeler. Input and output use Y-up millimetres."""
from collections import defaultdict
import numpy as np
from manifold3d import Manifold, Mesh64, OpType
from .schema import PlanError


def _solid(item):
    if not isinstance(item, dict):
        raise PlanError("Ungültiger Körper.")
    try:
        v = np.asarray(item.get("vertices"), dtype=np.float64)
        t = np.asarray(item.get("triangles"))
    except (ValueError, TypeError, OverflowError) as exc:
        raise PlanError("Ungültige Koordinaten.") from exc
    if (v.ndim != 2 or v.shape[1] != 3 or not 4 <= len(v) <= 8192
            or t.ndim != 2 or t.shape[1] != 3 or not 4 <= len(t) <= 16384
            or t.dtype.kind not in "iu" or t.min() < 0 or t.max() >= len(v)
            or not np.isfinite(v).all() or np.abs(v).max() > 1e9):
        raise PlanError("Geschlossene Körper mit gültigen Flächen auswählen.")
    # A mirrored model has reversed winding. Check signed volume locally to
    # avoid subtracting large world coordinates in the scalar triple product.
    a, b, c = (v[t] - v[0]).transpose(1, 0, 2)
    if np.sum(a * np.cross(b, c)) < 0:
        t = t[:, ::-1]
    result = Manifold(Mesh64(v, np.ascontiguousarray(t, dtype=np.uint64)))
    if result.is_empty() or result.volume() <= .001:
        raise PlanError("Offener oder fehlerhafter Körper. Zuerst die Randflächen schließen.")
    return result


def _panels(vertices, triangles):
    """Join coplanar neighbours, keeping steps, concavities and shared edge vertices."""
    a, b, c = vertices[triangles].transpose(1, 0, 2)
    normals = np.cross(b - a, c - a)
    normals /= np.maximum(1e-14, np.linalg.norm(normals, axis=1))[:, None]
    adj = defaultdict(list)
    edges = {}
    for i, t in enumerate(triangles.tolist()):
        for u, v in zip(t, t[1:] + t[:1]):
            j = edges.get((v, u))
            if j is not None and np.dot(normals[i], normals[j]) > 1 - 1e-12:
                adj[i].append(j)
                adj[j].append(i)
            edges[u, v] = i
    seen = set()
    for i in range(len(triangles)):
        if i in seen:
            continue
        group = [i]
        seen.add(i)
        for j in group:
            for n in adj[j]:
                if n not in seen:
                    seen.add(n)
                    group.append(n)
        rim = {}
        for j in group:
            t = triangles[j].tolist()
            for u, v in zip(t, t[1:] + t[:1]):
                if (v, u) in rim:
                    del rim[v, u]
                else:
                    rim[u, v] = True
        nxt = dict(rim.keys())
        face = []
        u = next(iter(nxt), None)
        while u in nxt:
            face.append(u)
            u = nxt.pop(u)
        # A face with an internal courtyard has multiple loops. A simple CAD
        # polygon cannot encode a hole, so retain its exact triangulation.
        if 3 <= len(face) == len(rim) and len(face) <= 512 and u == face[0]:
            yield face
        else:
            yield from triangles[group].tolist()


def union(payload):
    items = payload.get("parts")
    if not isinstance(items, list) or not 2 <= len(items) <= 64:
        raise PlanError("Zwei bis 64 Körper auswählen.")
    solids = [_solid(item) for item in items]
    if sum(s.num_tri() for s in solids) > 24000:
        raise PlanError("Zu viele Flächen. In Abschnitten vereinigen.")
    result = Manifold.batch_boolean(solids, OpType.Add)
    if result.is_empty() or result.num_vert() > 8192 or result.num_tri() > 16384:
        raise PlanError("Vereinigung zu komplex oder leer.")
    m = result.to_mesh64()
    vertices = m.vert_properties[:, :3]
    faces = list(_panels(vertices, m.tri_verts))
    if len(faces) > 8192 or sum(map(len, faces)) > 40000:
        raise PlanError("Zu viele Flächen nach der Vereinigung.")
    return {"vertices": vertices.tolist(), "faces": faces}
