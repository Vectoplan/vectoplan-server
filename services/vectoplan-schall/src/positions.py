"""One metric floor plan for the interactive sheet and its PDF. CAD stays in model space."""
from collections import defaultdict
from math import hypot

from reportlab.pdfbase.pdfmetrics import stringWidth
from shapely import Polygon, box
from shapely.ops import polylabel


def frame(walls, points):
    # Align to a facade, not the global drawing axes. Use the horizontal format of
    # the sheet even if CAD split the longer facade into multiple short pieces.
    edges = [w for w in walls if w["kind"] == "exterior"] or walls
    u, v = 1., 0.
    if edges:
        w = max(edges, key=lambda w: hypot(w["b"][0]-w["a"][0], w["b"][1]-w["a"][1]))
        dx, dy = w["b"][0]-w["a"][0], w["b"][1]-w["a"][1]
        length = hypot(dx, dy)
        if length:
            u, v = dx/length, dy/length

    def bounds():
        xs, ys = zip(*[(u*x+v*y, u*y-v*x) for x,y in points])
        return min(xs), min(ys), max(xs)-min(xs), max(ys)-min(ys)

    _, _, width, height = bounds()
    if height > width + 1:
        u, v = -v, u
    if u < -1e-8 or (abs(u)<1e-8 and v<0):
        u, v = -u, -v
    x, y, width, height = bounds()
    scale = 840/max(width, height, 1)
    return dict(matrix=[u*scale, v*scale, 54-x*scale, 54-y*scale], scale=scale,
                width=width*scale+84, height=height*scale+84, axes=[width/1000, height/1000])


def project(matrix, p):
    u,v,tx,ty = matrix
    return (u*p[0]+v*p[1]+tx, u*p[1]-v*p[0]+ty)


def room_label(room, matrix):
    def ring(points):
        return [project(matrix, p) for p in points]
    poly = Polygon(ring(room["points"]), [ring(h) for h in room["holes"]])
    # Concave rooms may have a centroid in another apartment or in a shaft.
    centers = [poly.centroid, poly.representative_point()]
    if min(poly.bounds[2]-poly.bounds[0],poly.bounds[3]-poly.bounds[1]) > 4:
        centers.insert(1, polylabel(poly, tolerance=2.5))
    name = room["name"]
    lines = [name]
    if " / " in name:
        lines = name.split(" / ",1)
    elif name.count("/")==1:
        left,right=name.split("/")
        lines=[left+"/",right]
    elif name.startswith("Treppenraum "):
        lines = name.split(" ",1)
    options = [[name]] if len(lines)==1 else [[name],lines]
    unit = str(room["unit"] or "")
    for size in (16,14,12,10):
        for words in options:
            labels = ([unit] if unit else [])+words
            width = max(stringWidth(t,"Helvetica-Bold",size) for t in labels)+5
            height = len(labels)*(size+1)+2
            for center in centers:
                x,y = center.coords[0]
                if poly.covers(box(x-width/2,y-height/2,x+width/2,y+height/2)):
                    return dict(x=x,y=y,lines=labels,size=size,width=width,height=height)
    # A tiny footprint gets a short reference and a full name in the key.
    p = centers[1]
    return dict(x=p.x,y=p.y,lines=[],size=11,width=25,height=14)


def floor_plan(f):
    walls = f["walls"]
    pts = [w[k] for w in walls for k in ("a","b")] + [p for r in f["rooms"] for p in r["points"]]
    if not pts:
        return None
    plan = frame(walls,pts)
    matrix = plan["matrix"]
    labels, tags, used = [], [], []
    for i,room in enumerate(f["rooms"]):
        label = room_label(room,matrix)
        if not label["lines"]:
            label.update(lines=[f"R{i+1}"],key=True)
        labels.append(label)
        used.append((label["x"],label["y"],label["width"],label["height"]))

    groups = defaultdict(list)
    for c in f["cases"]:
        groups[c["wall"]].append(c)
    # Short contacts have the least freedom. Place them first, then slide labels
    # along the longer walls before considering a short leader line.
    for index,parts in sorted(groups.items(),key=lambda entry:max(c["length"] for c in entry[1])):
        wall = walls[index]
        name = f"W{int(wall['part'][4:])+1}"
        for i,c in enumerate(parts,1):
            c["position"] = name if len(parts)==1 else f"{name}.{i}"
        main = max(parts,key=lambda c:c["length"])
        a,b = project(matrix,main["start"]),project(matrix,main["end"])
        tx,ty = (a[0]+b[0])/2,(a[1]+b[1])/2
        width = max(34,stringWidth(name,"Helvetica-Bold",14)+10)
        def free(x,y):
            return (32+width/2<x<plan["width"]-width/2-2 and 42<y<plan["height"]-12 and
                    all(abs(x-i)>(width+w)/2+4 or abs(y-j)>(22+h)/2+4 for i,j,w,h in used))
        candidates = [(tx+(b[0]-a[0])*k,ty+(b[1]-a[1])*k) for k in (0,-.2,.2,-.35,.35,-.44,.44)]
        if hypot(a[0]-b[0],a[1]-b[1]) < 22:
            # Keep even a very short segment visible next to its marker.
            used.append((tx,ty,13,13))
        slot = next((p for p in candidates if free(*p)),None)
        leader = not slot
        if not slot:
            for d in range(1,9):
                slot=next(((tx+dx*d,ty+dy*d) for dx,dy in ((0,-14),(0,14),(20,0),(-20,0),
                            (16,12),(-16,12),(16,-12),(-16,-12)) if free(tx+dx*d,ty+dy*d)),None)
                if slot:
                    break
        if not slot:
            # The position remains selectable via its wall and the floor index.
            continue
        x,y = slot
        used.append((x,y,width,22))
        tags.append(dict(x=x,y=y,width=width,wall=index,name=name,leader=[tx,ty] if leader else None))
    plan.update(rooms=labels,tags=sorted(tags,key=lambda t:t["wall"]))
    return plan
