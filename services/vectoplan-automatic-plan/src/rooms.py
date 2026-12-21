"""Subdivide accepted dwelling polygons only. Terrain, envelope and landings stay fixed."""
import math
from shapely import Polygon, LineString, box, affinity, line_merge, intersection, set_precision, maximum_inscribed_circle
from shapely.errors import GEOSException
from .geometry import axes, lines, shape, pair, masonry_opening

def spans(a,b):
    for line in lines(line_merge(intersection(a.boundary,b.boundary,grid_size=.0001))):
        ps=list(line.simplify(.0002).coords)
        for x,y in zip(ps,ps[1:]):
            if math.dist(x,y)>.01: yield LineString([x,y])

def entrance_zone(living,door,protected):
    # Separate the circulation area at the apartment door from the living
    # area. Their common edge is an open passage, not a new partition.
    a,b=door.coords
    theta=math.degrees(math.atan2(b[1]-a[1],b[0]-a[0]))
    x,y=door.centroid.coords[0]
    inside=affinity.rotate(living,-theta,origin=door.centroid)
    sign=1 if inside.intersection(box(x-.35,y,x+.35,y+.3)).area>.1 else -1
    for width,depth in [(2.1,3.8),(1.85,3.1),(1.6,2.4),(1.4,1.9),(1.45,1.42),(2.15,1.2),(1.3,1.25),(1.2,1.75),(1.65,1.1),(1.14,1.55)]:
        mask=box(x-width/2,y-.01*sign,x+width/2,y+depth*sign)
        mask=affinity.rotate(mask,theta,origin=door.centroid)
        hall=living.intersection(mask)
        if hall.geom_type!="Polygon" or not 1.5<hall.area<min(10,living.area*.3):continue
        if any(hall.distance(g)<.1 for g in protected):continue
        if hall.distance(door.centroid)>.002 or hall.area/hall.length<.28:continue
        rest=living.difference(mask)
        if rest.geom_type!="Polygon" or rest.area<9:continue
        inner=rest.buffer(-.4,join_style=2)
        if inner.is_empty:continue
        if any(z.length>=.95 for z in spans(hall,rest)):return rest,hall
    return living,None

def facade_band(whole,entry,exterior,protected,child):
    """Fit the private rooms side by side along an uninterrupted outside wall."""
    best=None
    for j in range(4):
        turn=j*math.pi/2
        def rot(g,angle):return affinity.rotate(g,angle,origin=(0,0),use_radians=True)
        p=set_precision(rot(whole,turn),.0001)
        a,b,c,d=p.bounds
        width=c-a
        if not (6.6<=width<=14) or d-b<6.9:continue
        side=LineString([(a,d),(c,d)])
        if side.intersection(rot(exterior,turn).buffer(.003)).length<width-.02:continue
        door=rot(entry,turn)
        if door.centroid.y>d-4.1:continue
        # Single-aspect flat with a central balcony. Preserve a clear
        # opening for the living area between the private rooms.
        if child and width>=10.3 and p.buffer(.0001).covers(box(a,d-5.45,c,d)):
            band=[("Schlafen",box(a,d-4.1,a+2.9,d)),("Bad/WC",box(a+2.9,d-3.5,a+4.5,d)),
                  ("Kind 1",box(c-2.85,d-3.75,c,d))]
            if all(rot(g,turn).distance(q)>.15 for _,q in band for g in protected):
                rest=p
                for _,q in band:rest=rest.difference(q)
                if rest.geom_type=="Polygon" and rest.buffer(-.5,join_style=2).geom_type=="Polygon":
                    return [(n,rot(q,-turn)) for n,q in band],rot(rest,-turn)
        for depth in (3.5,3.2,3.0):
            y=d-depth
            if not p.buffer(.0001).covers(box(a,y-1.18,c,d)):continue
            if any(rot(g,turn).distance(box(a,y,c,d))<.17 for g in [entry,*protected]):continue
            rest=p.difference(box(a,y,c,d))
            if rest.boundary.intersection(rot(exterior,turn).buffer(.002)).length<1.6:continue
            if rest.geom_type!="Polygon" or rest.area<19 or rest.buffer(-.5,join_style=2).geom_type!="Polygon":continue
            bath=max(1.6,min(2.15,5.8/depth))
            bed=(width-bath)*.54
            cuts=[a,a+bed,a+bed+bath,c]
            parts=[(name,rot(p.intersection(box(cuts[i],y,cuts[i+1],d)),-turn))
                   for i,name in enumerate(("Schlafen","Bad/WC","Kind 1" if child else "Küche"))]
            score=abs(depth*bed-13)+abs(depth*(width-bath-bed)-(10.5 if child else 9))+.08*side.distance(door)
            if not best or score<best[0]:best=score,parts,rot(rest,-turn)
    return best[1:] if best else ([],whole)


def bedroom_band(whole,entry):
    # Use the uninterrupted garden side opposite the stair recess. The
    # bedroom doors face a common landing, including on compact house plans.
    best=None
    for j in range(4):
        turn=j*math.pi/2
        def rot(g,angle):return affinity.rotate(g,angle,origin=(0,0),use_radians=True)
        p=set_precision(rot(whole,turn),.0001)
        a,b,c,d=p.bounds
        if c-a<7.45 or rot(entry,turn).centroid.y>b+.45*(d-b):continue
        for depth in (3.85,3.55,3.25,3.0,2.85,2.65):
            y=d-depth
            strip=box(a,y,c,d)
            if not p.buffer(.0001).covers(box(a,y-1.10,c,d)):continue
            rest=p.difference(strip)
            if rest.geom_type!="Polygon" or rest.area<10 or rest.distance(rot(entry,turn))>.002:continue
            # The wing away from the apartment entrance is free for a bath.
            left=rot(entry,turn).centroid.x>(a+c)/2
            bounds=[a,a+.34*(c-a),a+.67*(c-a),c]
            rooms=[("Schlafen" if i==0 else "Kind "+str(i),rot(p.intersection(
                box(bounds[i],y,bounds[i+1],d)), -turn)) for i in range(3)]
            if not left:
                rooms=[(rooms[2-i][0],r) for i,(_,r) in enumerate(rooms)]
            score=abs(depth*(c-a)/3-12)
            if best is None or score<best[0]:best=score,rooms,rot(rest,-turn)
    return best[1:] if best else ([],whole)


def hall_route(living,entry,doors,protected):
    # Route a continuous hall from the front door to the private rooms.
    # Work in the inset polygon so a route never cuts through a wall.
    from shapely.ops import nearest_points, unary_union
    import heapq
    # For a bedroom band the hall spans every bedroom and bathroom door.
    # This avoids drawing circulation through the middle of the lounge.
    if len(doors)>=2:
        for vertical in (False,True):
            axis=0 if vertical else 1
            coords=[g.centroid.coords[0] for g in doors]
            if max(p[axis] for p in coords)-min(p[axis] for p in coords)>.05:continue
            u=min(p[1-axis] for p in coords)-.87
            v=max(p[1-axis] for p in coords)+.87
            for sign in (-1,1):
                y=coords[0][axis]
                mask=box(y-sign*.01,u,y+sign*1.45,v) if vertical else box(u,y-sign*.01,v,y+sign*1.45)
                hall=living.intersection(mask)
                rest=living.difference(mask)
                if (hall.geom_type==rest.geom_type=="Polygon" and not rest.interiors and rest.area>10
                        and hall.area>(v-u)*1.13 and all(hall.distance(g)>.1 for g in protected)
                        and all(hall.distance(g.centroid)<.01 for g in doors)):
                    return rest,hall
    inner=living.buffer(-.51,join_style=2)
    if inner.geom_type!="Polygon" or inner.is_empty or not doors:return None
    locate=lambda g:nearest_points(inner,g.centroid)[0].coords[0]
    points=[locate(g) for g in [entry,*doors]]+list(inner.simplify(.02).exterior.coords)[:-1]
    if len(points)>48:return None
    allowed=inner.buffer(.005)
    graph=[[] for _ in points]
    for i,(x,y) in enumerate(points):
        for j,(u,v) in enumerate(points[:i]):
            if not allowed.covers(LineString([(x,y),(u,v)])):continue
            w=math.hypot(u-x,v-y)
            graph[i].append((w,j))
            graph[j].append((w,i))
    dist={0:0}
    prev={}
    queue=[(0,0)]
    while queue:
        cost,i=heapq.heappop(queue)
        if cost>dist[i]:continue
        for w,j in graph[i]:
            if cost+w<dist.get(j,math.inf):
                dist[j]=cost+w
                prev[j]=i
                heapq.heappush(queue,(cost+w,j))
    # Square off the small branches at the doors. Keep a single contiguous
    # living area with a direct route to the balcony.
    masks=[]
    for i in sorted((i for i in prev if i<=len(doors)),key=dist.get):
        route=[doors[i-1].centroid.coords[0]]
        while i:
            route.append(points[i])
            i=prev[i]
        route.extend([points[0],entry.centroid.coords[0]])
        cells=[]
        for (x,y),(u,v) in zip(route,route[1:]):
            if abs(u-x)<.05 or abs(v-y)<.05:
                cells.append(box(min(x,u)-.65,min(y,v)-.65,max(x,u)+.65,max(y,v)+.65))
            else:
                elbow=(u,y) if allowed.covers(LineString([(x,y),(u,y),(u,v)])) else (x,v)
                line=LineString([(x,y),elbow,(u,v)])
                if not allowed.covers(line):line=LineString([(x,y),(u,v)])
                cells.append(line.buffer(.65,cap_style=3,join_style=2,mitre_limit=1.5))
        mask=unary_union(masks+cells)
        hall=living.intersection(mask)
        rest=living.difference(mask)
        if (hall.geom_type==rest.geom_type=="Polygon" and not rest.interiors and rest.area>=11
                and hall.area<min(18,living.area*.47) and all(hall.distance(g)>.1 for g in protected)
                and rest.buffer(-.43,join_style=2).geom_type=="Polygon"):
            masks=[mask]
    if masks:return living.difference(masks[0]),living.intersection(masks[0])


def room_axis(original, facade):
    """Align near-parallel unit grids with a rectangular building envelope."""
    theta = axes(original)
    if facade.geom_type != "LineString":
        return theta
    points = list(facade.coords)
    edges = [(math.dist(a, b), math.atan2(b[1]-a[1], b[0]-a[0]))
             for a, b in zip(points, points[1:]) if math.dist(a, b) > .01]
    if not edges:
        return theta
    _, ref = max(edges)
    # Tiny deviations can come from rounded survey vertices. Preserve
    # intentionally oblique wings and stair cores on nonrectangular sites.
    if any(abs(math.remainder(t-ref, math.pi/2)) > math.radians(.15)
           for _, t in edges):
        return theta
    delta = math.remainder(theta-ref, math.pi/2)
    return theta-delta if abs(delta) < math.radians(3) else theta


def partition(u,windows,entry,facade,bath_first=False,upper=False,children=0,house=False):
    def metric(r):return [(x/1000,y/1000) for x,y in r]
    original=Polygon(metric(u["points"]),[metric(p) for p in u["holes"]])
    theta=room_axis(original,facade)
    def rotate(g,sign=-1):
        return affinity.rotate(g,sign*theta,origin=(0,0),use_radians=True)
    whole=set_precision(rotate(original),.0001)
    if whole.geom_type!="Polygon" or whole.area<20:return [],[],[]
    gaps=[rotate(LineString(metric((op["a"],op["b"])))) for op in [entry,*windows]]
    reserved=[gaps[0]]+[g for g,w in zip(gaps[1:],windows) if w.get("balcony")]
    exterior=rotate(facade)
    room=whole
    taken=[]
    # Prefer exterior corners. Keep the entrance, balcony and circulation together.
    tasks=[("Schlafen",min(17,max(10,room.area*.23)),2.35),("Bad/WC",5.5,1.52),("Küche",9,2)]
    if upper or children==2:
        taken,room=bedroom_band(whole,gaps[0])
        if taken:
            tasks=[("Bad/WC",6,1.52)]
            if not upper:tasks.append(("Küche",8,1.9))
            reserved=[gaps[0]]
            gaps=[gaps[0]]+[g for g in gaps[1:] if g.distance(room)<.001]
        else:
            tasks=[("Schlafen",12,2.4),("Bad/WC",5,1.5),("Kind 1",10,2.25),("Kind 2",10,2.25)]
    elif room.area<34:tasks=tasks[1:2]
    else:
        if children:
            tasks[0]=("Schlafen",13,2.5)
            tasks[2:2]=[("Kind "+str(i+1),10.5,2.35) for i in range(children)]
        if bath_first:tasks[:2]=tasks[1::-1]
        if not house and not bath_first:
            taken,room=facade_band(whole,gaps[0],exterior,reserved[1:],children)
            if taken:
                tasks=[("Küche",8,1.85)] if children else []
                gaps=[gaps[0]]+[g for g in gaps[1:] if g.distance(room)<.001]
    for name,target,width in tasks:
        if room.area<target+(5 if upper else 11):continue
        a,b,c,d=room.bounds
        def stops(axis):
            lo,hi=(a,c) if axis==0 else (b,d)
            result=[]
            for start,s in ((lo,1),(hi,-1)):
                for value in (target**.5,target/width,width,target/(d-b if axis==0 else c-a)):
                    z=start+s*max(value,width)
                    if lo+.9<z<hi-.9:result.append((start,z))
                # Align to a nearby corner of the core or an existing partition.
                for xy in room.exterior.coords:
                    z=xy[axis]
                    if width-.02<=s*(z-start)<=min(5,target/width+1):result.append((start,z))
                result.append((start,hi if s==1 else lo))
            return result
        candidates={}
        for x,X in stops(0):
            for y,Y in stops(1):
                area=abs((x-X)*(y-Y))
                if area<target*.55 or area>target*2.7:continue
                key=(min(x,X),min(y,Y),max(x,X),max(y,Y))
                candidates[key]=abs(area-target)+.4*abs(abs(x-X)-abs(y-Y))
        if name in ("Bad/WC","Küche") or name.startswith("Kind"):
            # Try several depths centred on existing facade openings, even
            # when the adjacent bedroom has already claimed the corner.
            for line in gaps[1:]:
                x,y=line.centroid.coords[0]
                dx,dy=line.coords[-1][0]-line.coords[0][0],line.coords[-1][1]-line.coords[0][1]
                for wide in ((2,2.3,2.7) if name=="Bad/WC" else (2.65,3,3.4)):
                    deep=target/wide
                    for sign in (-1,1):
                        rect=(x-wide/2,y-.01*sign,x+wide/2,y+deep*sign) if abs(dx)>abs(dy) else (x-.01*sign,y-wide/2,x+deep*sign,y+wide/2)
                        X,Y,U,V=rect
                        if min(X,U)>=a-.02 and max(X,U)<=c+.02 and min(Y,V)>=b-.02 and max(Y,V)<=d+.02:
                            candidates[(min(X,U),min(Y,V),max(X,U),max(Y,V))]=.25
            if bath_first and name=="Bad/WC":
                # Reserve a bathroom on the free strip between living and
                # bedroom windows before the bedroom takes the whole corner.
                for side in lines(room.boundary.intersection(exterior.buffer(.002))):
                    length=side.length
                    if length<1.6:continue
                    for opening in gaps[1:]:
                        side=side.difference(opening.buffer(.2))
                    for free in lines(side):
                        if free.length<1.6:continue
                        x,y=free.interpolate(.5,normalized=True).coords[0]
                        dx,dy=free.coords[-1][0]-free.coords[0][0],free.coords[-1][1]-free.coords[0][1]
                        for w in (1.58,1.8,2.1):
                            if w>free.length:continue
                            for s in (-1,1):
                                h=target/w
                                coords=(x-w/2,y-.01*s,x+w/2,y+h*s) if abs(dx)>abs(dy) else (x-.01*s,y-w/2,x+h*s,y+w/2)
                                candidates[box(*coords).bounds]=.1
            # Keep an internal fallback for irregular plans without free frontage.
            for x,y in list(room.simplify(.01).exterior.coords)[:16]:
                for sx,sy in ((1,1),(-1,1),(1,-1),(-1,-1)):
                    for w,h in ((2,2.7),(2.7,2)):
                        X,Y=x+sx*w,y+sy*h
                        if a<=X<=c and b<=Y<=d:
                            candidates.setdefault((min(x,X),min(y,Y),max(x,X),max(y,Y)),1.65)
        best=None
        # Reuse an existing wall line instead of leaving a narrow sliver
        # separating two rooms. Score the actual aligned room below.
        corners=list(room.simplify(.001).exterior.coords)
        tracks=[sorted({pt[k] for pt in corners}) for k in (0,1)]
        def align(value,k):
            station=min(tracks[k],key=lambda t:abs(t-value))
            return station if abs(station-value)<.18 else value
        for rect in sorted(candidates,key=candidates.get)[:110 if name=="Bad/WC" else 72]:
            mask=box(*(align(v,k%2) for k,v in enumerate(rect)))
            if any(mask.intersects(g) for g in reserved):continue
            chunk=room.intersection(mask)
            if chunk.geom_type!="Polygon" or chunk.interiors or not target*.60<chunk.area<target*1.65:continue
            if min(chunk.bounds[2]-chunk.bounds[0],chunk.bounds[3]-chunk.bounds[1])<width-.01:continue
            if chunk.area<chunk.envelope.area*.76:continue
            lit=any(g.distance(chunk)<.001 for g in gaps[1:])
            if not lit and name!="Bad/WC" and chunk.boundary.intersection(exterior.buffer(.002)).length<1.46:continue
            rest=room.difference(mask)
            if rest.geom_type!="Polygon" or rest.area<(5 if upper else 10) or rest.is_empty:continue
            if not upper and name=="Küche":
                # Keep a continuous facade bay for living. Two narrow slits
                # on either side of an enclosed kitchen cannot take a window.
                front=rest.boundary.intersection(exterior.buffer(.002))
                if not any(seg.length>1.55 for seg in lines(front)):continue
            if not upper and rest.boundary.intersection(exterior.buffer(.002)).length<1.45:continue
            inner=rest.buffer(-.49,join_style=2)
            if inner.is_empty or inner.geom_type!="Polygon":continue
            if any(inner.distance(g.centroid)>.62 for g in reserved):continue
            if rest.difference(inner.buffer(.50,join_style=2)).area>.45:continue
            links=list(spans(chunk,rest))
            if not any(z.length>=1.35 for z in links):continue
            if any(g.distance(z)<.18 for g in reserved for z in links):continue
            if any(not any(z.length>=1.35 for z in spans(old,rest)) for _,old in taken):continue
            score=abs(chunk.area-target)/target+.08*len(links)+.1*(chunk.length**2/(16*chunk.area)-1)
            if name in ("Schlafen","Bad/WC"):
                neighbour=next((old for label,old in taken if label in ("Bad/WC","Schlafen")),None)
                if neighbour is not None and not any(link.length>1.15 for link in spans(neighbour,chunk)):score+=1.35
                score+=.05*min(z.distance(gaps[0]) for z in links)
            if not lit and name!="Bad/WC":score+=.25
            if any(g.distance(z)<.18 for g in gaps[1:] for z in links):score+=.16
            if name=="Bad/WC" and not lit:
                score+=.6 if chunk.intersection(exterior.buffer(.001)).length>2.6 else 3
            if bath_first and name=="Bad/WC" and not any(g.distance(rest)<.001 for g in gaps[1:] if g not in reserved):
                score+=4  # leave at least one bedroom window
            if best is None or score<best[0]:best=score,chunk,rest
            if score<.21:break
        if best:
            _,chunk,room=best
            taken.append((name,chunk))
    if not taken:return [],[],[]
    living="Wohnen" if any(n=="Küche" for n,_ in taken) else "Wohnen / Küche"
    if upper:living="Familienraum"
    parts=taken+[(living,room)]
    private=[]
    wall,doors,rooms=[],[],[]
    for i,(name,poly) in enumerate(parts):
        world=rotate(poly,1)
        rooms.append(dict(owner=u["id"],name=name,**shape(world),area=round(world.area,2),
                          label=pair(world.representative_point().coords[0])))
        for j,(_,other) in enumerate(parts[i+1:],i+1):
            links=list(spans(poly,other))
            if not links:continue
            portal=min((q for q in links if q.length>=1.35),key=lambda q:q.distance(gaps[0])-.05*q.length,default=None) if j==len(taken) else None
            for line in links:
                edge=rotate(line,1)
                if line is portal:
                    centre=min(edge.length-.72,max(.72,edge.project(rotate(gaps[0].centroid,1))))
                    a,b=[edge.interpolate(centre+z).coords[0] for z in (-.475,.475)]
                    if name!="Küche" or len(taken)==3:private.append(rotate(LineString([a,b])))
                    doors.append(dict(a=pair(a),b=pair(b),kind="interior",owner=u["id"],name=name,
                                      partition=len(wall),room=i))
                wall.append(dict(a=pair(edge.coords[0]),b=pair(edge.coords[-1]),outside=False))
    rest,hall=hall_route(room,gaps[0],private,reserved[1:]) or entrance_zone(room,gaps[0],reserved[1:])
    if upper and hall is None:
        rooms[-1]["name"]="Flur"
    if not upper and not bath_first and whole.area>=34:
        bath=next((part for name,part in taken if name=="Bad/WC"),None)
        if bath is None or (not any(g.distance(bath)<.001 for g in gaps[1:]) and
                            bath.intersection(exterior.buffer(.001)).length<2.6):
            alternate=partition(u,windows,entry,facade,True,children=children,house=house)
            names={stamp["name"] for stamp in alternate[0]}
            if "Bad/WC" in names and ("Schlafen" in names or not any(name=="Schlafen" for name,_ in taken)):
                other=next(a for a in alternate[0] if a["name"]=="Bad/WC")
                if Polygon(metric(other["points"])).intersection(facade.buffer(.001)).length>2.6:
                    return alternate
    if hall is not None:
        rooms.pop()
        for name,part in ((living,rest),("Flur",hall)):
            world=rotate(part,1)
            rooms.append(dict(owner=u["id"],name=name,**shape(world),area=round(world.area,2),
                              label=pair(world.representative_point().coords[0])))
        parts[-1:]=[(living,rest),("Flur",hall)]
    # Reserve the door swing before centring the room stamp in the largest
    # free area. A centroid can sit inside the staircase of a U-shaped flat.
    for i,stamp in enumerate(rooms):
        area=rotate(parts[i][1],1)
        for door in doors:
            if door["room"]==i:
                area=area.difference(LineString(metric((door["a"],door["b"]))).buffer(.88,cap_style=2))
        if not area.is_empty and area.area>1 and area.geom_type in ("Polygon","MultiPolygon"):
            centre,rim=maximum_inscribed_circle(area,tolerance=.06).coords
            stamp.update(label=pair(centre),font=round(max(165,min(320,math.dist(centre,rim)*1500/(len(stamp["name"])*.57+1)))))
    return rooms,wall,doors

def facade_light(f,room):
    # Fit a short opening in a free interval of the bathroom's own exterior
    # wall. All coordinates here are in mm, like the opening host indices.
    poly=Polygon(room["points"])
    envelope=Polygon(f["outline"]["points"],f["outline"].get("holes",[]))
    for idx,wall in enumerate(f["walls"]):
        if not wall["outside"] or wall.get("rail"):continue
        edge=LineString([wall["a"],wall["b"]])
        span=edge.intersection(poly.buffer(1))
        if span.length<1150:continue
        for op in f["windows"]+f["doors"]:
            if op["wall"]==idx:
                span=span.difference(LineString([op["a"],op["b"]]).buffer(160))
        segment=max(lines(span),key=lambda l:l.length,default=None)
        if not segment or segment.length<1150:continue
        width=masonry_opening(750,f["options"])
        a,b=[segment.interpolate(segment.length/2+i).coords[0] for i in (-width/2,width/2)]
        nx,ny=(a[1]-b[1])/width,(b[0]-a[0])/width
        mid=segment.centroid
        if envelope.contains(affinity.translate(mid,xoff=nx*30,yoff=ny*30)):nx,ny=-nx,-ny
        return dict(owner=room["owner"],kind="window",a=list(a),b=list(b),wall=idx,
                    normal=[round(nx,6),round(ny,6)],use="bath")

def make_kitchen_front(windows,entry,walls):
    # A centred balcony leaf can block both possible kitchen walls. Move
    # it towards the entry within the same facade segment, retaining a pier.
    for w in windows:
        if not w.get("balcony"):continue
        edge=LineString([walls[w["wall"]][k] for k in ("a","b")])
        if not 3600<=edge.length<=5700:continue
        if sum(o["wall"]==w["wall"] for o in windows)>1:continue
        width=math.dist(w["a"],w["b"])
        centre=width/2+260
        if centre+width/2+2100>edge.length:continue
        if edge.project(LineString([entry["a"],entry["b"]]).centroid)>edge.length/2:
            centre=edge.length-centre
        w["a"],w["b"]=[list(edge.interpolate(centre+i).coords[0]) for i in (-width/2,width/2)]
        w["balconyWidth"]=min(w["balconyWidth"],round(width+500))


def subdivide(results,upper=False):
    for f in results:
        p=f["options"]
        if p["kind"] not in ("housing","house","mixed"):continue
        if not upper and p["kind"]=="house" and p["count"]>1:
            from copy import deepcopy
            level=deepcopy(f)
            subdivide([level],True)
            f["overrides"]=[dict(levels=list(range(1,p["count"])),value=level,generated="family")]
        rooms=[]; walls=[]; doors=[]
        exterior=LineString([(x/1000,y/1000) for x,y in f["outline"]["points"]+[f["outline"]["points"][0]]])
        for u in f["units"]:
            entry=next((d for d in f["doors"] if d["kind"]=="unit" and d["owner"]==u["id"]),None)
            if not entry:continue
            windows=[w for w in f["windows"] if w["owner"]==u["id"]]
            try:
                children=(2 if p["count"]==1 else 0) if p["kind"]=="house" else int(u["area"]>=75)
                if children and p["kind"]!="house":make_kitchen_front(windows,entry,f["walls"])
                layout,edges,passages=partition(u,windows,entry,exterior,upper=upper,children=children,house=p["kind"]=="house")
            except GEOSException:
                continue
            if len(walls)+len(edges)>720 or len(doors)+len(passages)>450:break
            for op in passages:
                op["wall"]=len(f["walls"])+len(walls)+op.pop("partition")
                op["room"]+=len(rooms)
            if edges:
                # A different bedroom grid may require a new window rhythm.
                conflicts=[w for w in windows if (upper or children==2 or not w.get("balcony")) and any(LineString([e["a"],e["b"]]).distance(
                    LineString([w["a"],w["b"]]))<140 for e in edges)]
                for w in conflicts:
                    windows.remove(w)
                    f["windows"].remove(w)
            for space in layout:
                if space["name"]=="Flur" or p["style"]=="solid":continue
                polygon=Polygon(space["points"])
                if any(polygon.distance(LineString([w["a"],w["b"]]).centroid)<1 for w in windows):continue
                light=facade_light(f,space)
                if light and len(f["windows"])<650:
                    f["windows"].append(light)
                    windows.append(light)
                else:f["warnings"].append(u["id"]+" · "+space["name"]+" ohne Außenfenster")
            u["windows"]=len(windows)
            for w in windows:
                center=LineString([w["a"],w["b"]]).centroid
                dest=next((q for q in layout if Polygon(q["points"]).distance(center)<1),None)
                if not dest:continue
                w["use"]={"Kind 1":"sleeping","Kind 2":"sleeping","Schlafen":"sleeping","Bad/WC":"bath","Küche":"kitchen","Flur":"hall"}.get(dest["name"],"living")
                w["sill"]=0 if w["use"] in ("sleeping","living") or w.get("balcony") or p["style"]=="full" else p["sill"]
                w["height"]=p["height"]+p["sill"]-w["sill"]
            rooms.extend(layout);walls.extend(edges);doors.extend(passages)
        f.update(rooms=rooms,roomWalls=walls,roomDoors=doors)
        m=f["metrics"]
        m.update(windows=len(f["windows"]),corridor=sum(q["area"] for q in rooms if q["name"]=="Flur"),rooms=len(rooms),interiorDoors=len(doors),partitionLength=round(sum(math.dist(w["a"],w["b"]) for w in walls)/1000,2))
        glazing={k:0 for k in ("N","O","S","W")}
        for w in f["windows"]:
            dx,dz=w["normal"]
            k=round((math.atan2(dx,-dz)+math.radians(p["sun"]))/(math.pi/2))%4
            glazing["NOSW"[k]]+=math.dist(w["a"],w["b"])*w["height"]/1e6
        m.update(glass=round(sum(glazing.values()),2),glazing={k:round(v,2) for k,v in glazing.items()})
        for u in f["units"]:
            u["glass"]=round(sum(math.dist(w["a"],w["b"])*w["height"]/1e6 for w in f["windows"] if w["owner"]==u["id"]),2)
        if len(rooms)<4*len(f["units"]):f["warnings"].append("Kompakte oder unregelmäßige Einheit mit offener Raumnutzung.")
    return results
