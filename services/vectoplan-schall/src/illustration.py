"""Vector cutaway shared by the paper viewer and the frozen report."""
from math import hypot
from .positions import project


def projection(plan):
    scale = plan["scale"]
    # Dimetric camera in the building's own coordinate system. Heights stay
    # proportional to the floor plan, independently of the CAD drawing angle.
    def point(p, h=0):
        u, v = p
        return [round(.86*u-.64*v, 2), round(.36*u+.48*v-h*scale*.86, 2)]

    def xy(p):
        return project(plan["matrix"], p)

    def panel(a, b, lo, hi):
        return [point(a, lo), point(b, lo), point(b, hi), point(a, hi)]

    def face(r, h):
        return [[point(xy(p), h) for p in ring] for ring in [r["points"], *r["holes"]]]

    def solid(room, lo, hi, anchor):
        sides = []
        for ring in [room["points"], *room["holes"]]:
            for a,b in zip(ring, ring[1:]+ring[:1]):
                sides.append(panel(xy(a),xy(b),lo,hi))
        return dict(base=face(room,lo),lid=face(room,hi),sides=sides,anchor=point(anchor,lo+(hi-lo)*.56))

    return point,xy,panel,face,solid


def scene(base,walls,rooms,contacts):
    coords = [p for _,wall,rim,_ in walls for p in wall+rim]+[p for wall in base for p in wall]
    coords.extend(p for r in rooms for rings in (r["base"],r["lid"]) for path in rings for p in path)
    xs,ys = zip(*coords)
    return dict(view=[min(xs)-18,min(ys)-18,max(xs)-min(xs)+36,max(ys)-min(ys)+36],
                base=base,walls=walls,rooms=rooms,contacts=contacts)


def deck_views(g):
    views={}
    by_id={r["uid"]:(f,r) for f in g["floors"] for r in f["rooms"]}
    for link in g["vertical"]:
        if not link["surfaces"]:
            continue
        pair=[by_id[link[k]] for k in ("a","b")]
        upper=pair[0][0]
        point,xy,_,face,solid=projection(upper["plan"])
        at=xy(max(link["surfaces"],key=lambda s:s["area"])["point"])
        rooms=[]
        for f,r in pair:
            lo=f["base"]+f["finish"]-upper["base"]
            rooms.append(solid(r,lo,lo+r["height"]*1000,at))
        plane=[ring for surface in link["surfaces"] for ring in face(surface,0)]
        cut=scene([],[],rooms,{link["id"]:dict(plane=plane,center=point(at))})
        cut["labels"]=[" · ".join(filter(None,[f"G{f['building']}",f["name"],r["unit"],r["name"]])) for f,r in pair]
        views[link["id"]]=cut
    return views


def cutaway(f):
    plan = f.get("plan")
    if not plan or not f["cases"]:
        return None
    scale = plan["scale"]
    top = max(0, f["rise"]-f["finish"])
    thickness = f["plate"].get("width") or 0
    point,xy,panel,_,solid=projection(plan)
    # Each context face is sent once per floor. Only the two room solids and
    # the cut plane of the selected position need to change on selection.
    base, walls, rooms, contacts = [], [], [], {}
    for w in f["walls"]:
        a, b = xy(w["a"]), xy(w["b"])
        out = w["kind"] == "exterior"
        lo = max(0, (w.get("offset") or 0)-f["finish"])
        hi = min(top, (w.get("top") or f["rise"])-f["finish"])
        if out and thickness:
            base.append(panel(a, b, -thickness, 0))
        dx, dy = b[0]-a[0], b[1]-a[1]
        radius = w["width"]*scale/(2*max(hypot(dx, dy), .001))
        def rim(p, sign):
            return point((p[0]-sign*dy*radius, p[1]+sign*dx*radius), hi)
        panes = []
        for op in w["openings"]:
            sill, head = max(lo, op["bottom"]-f["finish"]), min(hi, op["top"]-f["finish"])
            if head > sill:
                panes.append([op["type"]=="Fenster", panel(xy(op["a"]), xy(op["b"]), sill, head)])
        walls.append([out, panel(a,b,lo,hi), [rim(a,1),rim(b,1),rim(b,-1),rim(a,-1)], panes])
    walls.sort(key=lambda w: w[1][0][1]+w[1][1][1])
    for r, label in zip(f["rooms"], plan["rooms"]):
        rooms.append(solid(r,0,top,(label["x"],label["y"])))
    for c in f["cases"]:
        a,b = xy(c["start"]),xy(c["end"])
        wall = f["walls"][c["wall"]]
        lo = max(0, (wall.get("offset") or 0)-f["finish"])
        h = c["height"]*1000
        center = point(((a[0]+b[0])/2,(a[1]+b[1])/2), lo+h*.56)
        contacts[c["id"]] = dict(plane=[panel(a,b,lo,lo+h)], center=center)
    return scene(base,walls,rooms,contacts)
