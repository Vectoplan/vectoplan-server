"""Geometry of a CAD revision. Local millimetres, independent of visibility and camera."""
from collections import defaultdict
from functools import lru_cache
from hashlib import sha256
import json
from math import hypot
from pathlib import Path
import subprocess

from shapely import LineString, Polygon, box, union_all, contains_xy, STRtree

from .positions import floor_plan
from .illustration import cutaway, deck_views

EXTRACT = Path(__file__).with_name("extract.cjs")
TOL = 3.0  # mm, for matching a finished room face to its hosting wall
MIN_EDGE = 25.0


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def polygon(row):
    p = Polygon(row["points"], row.get("holes", []))
    if p.is_empty or not p.is_valid or p.area < 1:
        raise ValueError("Raum- oder Deckenkontur ungültig.")
    return p


def vector(a, b):
    length = hypot(b[0]-a[0], b[1]-a[1])
    if length <= 0:
        raise ValueError("Wand ohne Länge.")
    return (b[0]-a[0])/length, (b[1]-a[1])/length, length


def along(w, p):
    dx, dy = p[0]-w["a"][0], p[1]-w["a"][1]
    u, v, _ = w["axis"]
    return u*dx + v*dy, u*dy - v*dx


def point(w, distance, offset=0):
    u, v, _ = w["axis"]
    return [w["a"][0]+distance*u-offset*v, w["a"][1]+distance*v+offset*u]


def faces(w, rooms):
    """Match both signed sides. Corner contact or a remote parallel face is insufficient."""
    side = {-1: [], 1: []}
    half = w["width"]/2
    for i, room in enumerate(rooms):
        poly = room["poly"]
        intervals = defaultdict(list)
        for ring in [poly.exterior, *poly.interiors]:
            pts = [along(w, p) for p in ring.coords]
            for (s, a), (e, b) in zip(pts, pts[1:]):
                lo, hi = max(0, min(s, e)), min(w["axis"][2], max(s, e))
                if hi-lo < MIN_EDGE or abs(a-b) > TOL:
                    continue
                sign = 1 if a > 0 else -1
                if max(abs(a-sign*half), abs(b-sign*half)) > TOL:
                    # Common hall contours can follow wall axes instead of the finished faces.
                    if room.get("type") not in {"Flur", "Einheit", "Treppenraum"} or max(abs(a), abs(b)) > TOL:
                        continue
                    sign = 1 if contains_xy(poly, *point(w,(lo+hi)/2,half+TOL+1)) else -1
                # A hole or an inward-facing edge must have room interior beyond the wall.
                if contains_xy(poly, *point(w, (lo+hi)/2, sign*(half+TOL+1))):
                    intervals[sign].append((lo, hi))
        for sign, sections in intervals.items():
            merged = []
            for lo, hi in sorted(sections):
                if merged and lo <= merged[-1][1]+TOL:
                    merged[-1][1] = max(hi, merged[-1][1])
                else:
                    merged.append([lo, hi])
            side[sign].extend((lo, hi, i) for lo, hi in merged)
    return side


def end_wall(w, s, sign, walls):
    # Match the wall face near the intersection on the selected room side.
    p = point(w, s, sign*(w["width"]/2+40))
    matches = []
    for j, other in enumerate(walls):
        if other is w:
            continue
        d, n = along(other, p)
        if -TOL <= d <= other["axis"][2]+TOL and abs(abs(n)-other["width"]/2) <= TOL:
            matches.append(j)
    return matches[0] if len(matches) == 1 else None


def opening_area(w, lo, hi, bottom, top, matched=None):
    cuts, kinds = [], set()
    for op in w["openings"]:
        start, end = sorted([along(w, op["a"])[0], along(w, op["b"])[0]])
        a, b = max(lo, start), min(hi, end)
        c, d = max(bottom, op["bottom"]), min(top, op["top"])
        if b > a and d > c:
            cuts.append(box(a, c, b, d))
            kinds.add(op["type"])
            if matched is not None:
                matched.append(dict(kind=op.get("kind"),type=op["type"],system=op.get("system"),
                                    area=(b-a)*(d-c)/1e6))
    return round(union_all(cuts).area/1e6, 6), sorted(kinds)


def floor_cases(f, issues):
    rooms, walls = f["rooms"], f["walls"]
    for w,contact in zip(walls,f.get("contacts",[])):
        errors=[r for c in contact["checks"] for r in c["reasons"]]
        if errors:
            w["openingIssues"]=list(dict.fromkeys(errors))
    valid = []
    for room in rooms:
        try:
            room["poly"] = polygon(room)
        except ValueError:
            issues.append("Gebäude %s · %s · %s · Kontur prüfen." % (f["building"],f["name"],room["name"]))
            continue
        poly = room["poly"]
        room["area"] = round(poly.area/1e6, 6)
        center = poly.centroid
        if not poly.contains(center):
            center = poly.representative_point()
        room["center"] = [round(center.x, 3), round(center.y, 3)]
        height = (f["rise"]-f["finish"])/1000
        bounds = list(poly.minimum_rotated_rectangle.exterior.coords)
        room.update(volume=round(height*room["area"],4), height=height, wallArea=poly.length*height/1000,
                    dimensions=[vector(bounds[j],bounds[j+1])[2]/1000 for j in (0,1)]+[height],
                    uid=digest(room["id"])[:24], exterior=[],openingArea=0)
        room["stamp"] = digest([room["id"],room["name"],room["unit"],room["points"],room["holes"],height])
        valid.append(room)
    rooms = f["rooms"] = valid
    for w in walls:
        w["axis"] = vector(w["a"], w["b"])
        parts = [w.get(k) for k in ("kind","hatch","width","material","layers")]
        if "bearing" in w:
            parts.append(w["bearing"])
        if "library" in w:
            parts.append(w["library"])
        w["assembly"] = digest(parts)[:24]
    plates = []
    for key in ("slab", "upper"):
        try:
            plates.append(polygon(f[key]).buffer(TOL))
        except ValueError:
            plates.append(None)
    bywall = [faces(w, rooms) for w in walls]
    for r in rooms:
        r["boundaries"]=[]
    for j,sides in enumerate(bywall):
        for sign,intervals in sides.items():
            for lo,hi,i in intervals:
                offset=sign*walls[j]["width"]/2
                w=walls[j]
                holes=opening_area(w,lo,hi,max(f["finish"] or 0,w["offset"]),min(w["top"],f["rise"]))[0] if w["openings"] else 0
                rooms[i]["boundaries"].append(dict(wall=j,start=point(walls[j],lo,offset),end=point(walls[j],hi,offset),
                                                   length=(hi-lo)/1000,opening=holes))
    cases = []
    sequence = defaultdict(int)
    for j, w in enumerate(walls):
        # A room face is counted once even when the opposite side touches several rooms.
        if w["openings"] or w["kind"] == "exterior":
            bottom,top = max(f["finish"] or 0,w["offset"]),min(w["top"],f["rise"])
            if top>bottom:
                for intervals in bywall[j].values():
                    for lo,hi,i in intervals:
                        openings=[]
                        holes,_ = opening_area(w,lo,hi,bottom,top,openings)
                        rooms[i]["openingArea"]+=holes
                        if w["kind"] == "exterior":
                            rooms[i]["exterior"].append(dict(wall=j,area=(hi-lo)*(top-bottom)/1e6,
                                opening=holes,openings=openings,start=point(w,lo),end=point(w,hi)))
        if w["kind"] == "exterior":
            continue
        sides = bywall[j]
        for x, y, a in sides[-1]:
            for u, v, b in sides[1]:
                lo, hi = max(x, u), min(y, v)
                if a == b or hi-lo < MIN_EDGE:
                    continue
                left, right = rooms[a], rooms[b]
                bottom = max(w["offset"], f["finish"] or 0)
                top = min(w["top"], f["rise"])
                if top <= bottom:
                    continue
                height = (top-bottom)/1000
                length = (hi-lo)/1000
                openings=[]
                holes, types = opening_area(w, lo, hi, bottom, top,openings)
                missing = []
                if w.get("openingIssues"):
                    missing.append("Öffnungsgeometrie widersprüchlich")
                if f["finish"] is None:
                    missing.append("Bodenaufbau fehlt")
                if w["offset"] > (f["finish"] or 0)+TOL or top < f["rise"]-TOL:
                    missing.append("Wand nicht raumhoch")
                if types:
                    missing.append("Öffnung in der Trennfläche · " + ", ".join(types))
                access = next((r.get("access") for r in (left,right) if r.get("access")), None)
                if access:
                    missing.append("Trennung zur gemeinsamen Erschließung · Wand und Zugang prüfen")
                if any(not r.get("access") and (r["type"] != "Raum" or not r["unit"]) for r in (left,right)):
                    missing.append("Raum oder Nutzungseinheit offen")
                offset=max(abs(x-u),abs(y-v)) > TOL
                if hi-lo < 50:
                    missing.append("Kurzer Wandrest unter 50 mm · Anschluss prüfen")
                if any(max(lo, m)+TOL < min(hi,n) and k != expected
                       for sign,expected in [(-1,a),(1,b)] for m,n,k in sides[sign]):
                    missing.append("Mehrdeutige Zuordnung")
                ends = [[end_wall(w,s,sign,walls) for sign in (-1,1)] for s in (lo,hi)]
                # The actual ends matter, not the shape of the room away from the contact.
                for side, (start,stop) in enumerate(((x,y),(u,v))):
                    if start < lo-TOL:
                        ends[0][side] = j
                    if stop > hi+TOL:
                        ends[1][side] = j
                for label, pair in zip(("Anfang", "Ende"), ends):
                    if None in pair:
                        missing.append("Flanke am "+label+" offen")
                    elif j in pair:
                        missing.append("Wandfortsetzung am "+label+" · Sonderstoß")
                trace = LineString([point(w,lo),point(w,hi)])
                for label, plate in zip(("Boden","Decke"), plates):
                    if plate is None or not plate.covers(trace):
                        missing.append(label+" durchbrochen oder Zuordnung offen")
                # Keep the room identity and the precise shape separate from the transient CAD index.
                pair = (j,a,b)
                identity = [f["ref"],f["id"],w["part"],left["part"],right["part"],sequence[pair]]
                sequence[pair] += 1
                relation = digest([identity,left["unit"],left["name"],right["unit"],right["name"],
                                   w["hatch"],w["kind"],ends])
                stamp = digest([identity,lo,hi,[walls[idx] for pair in ends for idx in pair if idx is not None],w["a"],w["b"],w["width"],w["hatch"],w["openings"],
                                f["rise"],f["finish"],ends,[(r["name"],r["unit"],r["points"],r["holes"]) for r in (left,right)]])
                cases.append(dict(effective=height*length,id=digest(identity)[:24],stamp=stamp,relation=relation,wall=j,a=a,b=b,ends=ends,
                                  start=point(w,lo),end=point(w,hi),height=height,length=length,
                                  gross=round(height*length,6),opening=holes,net=round(height*length-holes,6),
                                  openings=openings,offset=offset,missing=missing,access=access,
                                  between=bool(left["unit"] and right["unit"] and left["unit"]!=right["unit"])))
    groups = defaultdict(list)
    for c in cases:
        groups[tuple(sorted((c["a"],c["b"])))].append(c)
    for (a,b),parts in groups.items():
        pid = digest([rooms[a]["id"],rooms[b]["id"]])[:24]
        for c in parts:
            c.update(pair=pid,segments=len(parts))
            if len(parts)>1:
                c["missing"].append("Mehrere Wandabschnitte · wirksame Fläche prüfen")
    connected = {c[k] for c in cases for k in ("a","b")}
    f["unassigned"] = [i for i in range(len(rooms)) if i not in connected]
    for room in rooms:
        room["openingArea"]=round(room["openingArea"],6)
        room["stamp"]=digest([room["stamp"],room["openingArea"]])
        room.pop("poly")
    for wall in walls:
        wall.pop("axis")
    f["cases"] = cases
    if not cases:
        issues.append("Gebäude %s · %s · Keine eindeutige Trennfläche." % (f["building"],f["name"]))


def contact_shapes(part):
    """Preserve every disconnected contact and cutout for the CAD overlay."""
    if part.is_empty:
        return []
    if part.geom_type == "Polygon":
        def ring(coords):
            return [[round(x,3),round(y,3)] for x,y in list(coords)[:-1]]
        p=part.centroid
        if not part.contains(p):
            p=part.representative_point()
        return [dict(points=ring(part.exterior.coords),holes=[ring(h.coords) for h in part.interiors],
                     point=[round(p.x,3),round(p.y,3)],area=part.area/1e6)]
    return [shape for poly in getattr(part,"geoms",()) for shape in contact_shapes(poly)]


def spatial(data):
    """Candidates are local to one CAD body. Use the actual plate and its holes exactly once."""
    levels = {(f["ref"],f["level"]): f for f in data["floors"]}
    data["vertical"], data["diagonal"] = [], []
    for f in data["floors"]:
        for key in ("plate","cap"):
            if f.get(key):
                f[key]["assembly"] = digest(f[key])[:24]
    for f in data["floors"]:
        polygons = [polygon(r) for r in f["rooms"]]
        tree = STRtree(polygons)
        # Intersections of room interiors beyond the CAD matching tolerance are
        # contradictory even when each closed polygon is individually valid.
        for i,p in enumerate(polygons):
            for j in map(int,tree.query(p,predicate="intersects")):
                if j<=i:
                    continue
                common=p.intersection(polygons[j])
                if common.area>0 and not common.buffer(-TOL/2).is_empty:
                    for current,other in ((i,j),(j,i)):
                        f["rooms"][current].setdefault("overlap",[]).append(other)
        contacts = {tuple(sorted((c["a"],c["b"]))) for c in f["cases"]}
        for i,p in enumerate(polygons):
            for j in sorted(map(int,tree.query(p.buffer(600)))):
                if j<=i or (i,j) in contacts or not p.disjoint(polygons[j]) or p.distance(polygons[j])>600:
                    continue
                a,b = f["rooms"][i],f["rooms"][j]
                if not a["unit"] or not b["unit"] or a["unit"]==b["unit"]:
                    continue
                data["diagonal"].append(dict(id=digest(["diagonal",a["id"],b["id"]])[:24],
                    a=a["uid"],b=b["uid"],gap=round(p.distance(polygons[j])/1000,3)))
        above = levels.get((f["ref"], f["level"]+1))
        if not above:
            continue
        try:
            plate = polygon(above["slab"])
        except ValueError:
            data["issues"].append(f["name"]+" · Deckenfläche für vertikale Prüfung fehlt")
            continue
        for upper in above["rooms"]:
            # An open flight is not a storey-separated room above another flight.
            if upper.get("access")=="stair":
                continue
            up = polygon(upper)
            for i in sorted(map(int,tree.query(up))):
                low,lower = polygons[i],f["rooms"][i]
                if lower.get("access")=="stair":
                    continue
                shared = up.intersection(low)
                if shared.area < 1:
                    continue
                part = shared.intersection(plate)
                area = part.area/1e6
                gaps = max(0,shared.area/1e6-area)
                edges = []
                if part.geom_type=="Polygon" and not part.is_empty:
                    pts=list(part.simplify(1,preserve_topology=True).exterior.coords)
                    edges=[round(hypot(a[0]-b[0],a[1]-b[1])/1000,5) for a,b in zip(pts,pts[1:])]
                data["vertical"].append(dict(id=digest(["vertical",upper["id"],lower["id"]])[:24],
                    a=upper["uid"],b=lower["uid"],area=area,holes=gaps,edges=edges,
                    surfaces=contact_shapes(part),lowerPlate=f["plate"]["assembly"],
                    offset=abs(up.area-shared.area)>1000 or abs(low.area-shared.area)>1000,
                    between=bool(upper["unit"] and lower["unit"]),plate=above["plate"]["assembly"]))
                if len(data["vertical"])+len(data["diagonal"])>12000:
                    raise ValueError("Zu viele Raumbeziehungen.")
    for f in data["floors"]:
        f.pop("upper", None)
        f.pop("slab", None)


@lru_cache(maxsize=3)
def extract(raw):
    try:
        job = subprocess.run(["node","--max-old-space-size=320",str(EXTRACT)], input=raw,
                             capture_output=True, timeout=14, check=True)
    except (subprocess.SubprocessError, OSError) as exc:
        raise ValueError("CAD-Auszug fehlgeschlagen. Geschosse und Konturen prüfen.") from exc
    data = json.loads(job.stdout)
    for f in data["floors"]:
        floor_cases(f, data["issues"])
    spatial(data)
    data["hash"] = digest(data)
    for f in data["floors"]:
        f["plan"] = floor_plan(f)
        f["cutaway"] = cutaway(f)
    data["deckViews"] = deck_views(data)
    return data


def geometry(model):
    if not model:
        model = {"bodies":[]}
    return extract(json.dumps(model,allow_nan=False,sort_keys=True,separators=(",",":")).encode())
