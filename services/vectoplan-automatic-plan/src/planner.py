"""Generate and validate one physical floor. All quantities derive from that floor."""
import math
import time
from functools import lru_cache

import networkx as nx
import numpy as np
from ortools.sat.python import cp_model
from shapely import LineString, Point, Polygon, unary_union, line_merge, difference, set_precision
from shapely.errors import GEOSException
from shapely.ops import substring

from .schema import parse, PlanError
from .geometry import (masonry_opening, spine, cores, pieces, lines, pair, ring, shape, common,
                       split_units, trim_ends, point, direction)
from .preferences import fit
from .residential import residential

@lru_cache(maxsize=256)
def allocate(area, mix, delta):
    average=sum(w*n for w,n in mix)/100
    count=max(1,min(100,round(area/average)+delta))
    if len(mix)==1:
        return [average]*count
    model=cp_model.CpModel()
    ns=[model.new_int_var(0,count,f"n{i}") for i in range(len(mix))]
    model.add(sum(ns)==count)
    errors=[]
    for (_,portion),n in zip(mix,ns):
        err=model.new_int_var(0,100*count,"share")
        model.add_abs_equality(err,n*100-round(portion*count))
        errors.append(err)
    gap=model.new_int_var(0,10000000,"area")
    model.add_abs_equality(gap,sum(n*round(w*10) for n,(w,_) in zip(ns,mix))-area*10)
    model.minimize(gap+2*sum(errors))
    solver=cp_model.CpSolver()
    solver.parameters.max_time_in_seconds=.045
    solver.parameters.num_search_workers=1
    if solver.solve(model) not in (cp_model.OPTIMAL,cp_model.FEASIBLE):
        return [average]*count
    return [w for n,(w,_) in zip(ns,mix) for _ in range(solver.value(n))]

def centered(edge, width):
    center=edge.length/2
    return substring(edge,center-width/2,center+width/2)

def straight(edges):
    for line in edges:
        coords=list(line.simplify(.0002).coords)
        for a,b in zip(coords,coords[1:]):
            if math.dist(a,b)>.003:
                yield LineString([a,b])

def widest(edges,minimum):
    span=max(straight(edges),key=lambda l:l.length,default=None)
    if span is None or span.length<minimum:
        raise PlanError("Keine geeignete Wand für den Zugang. Flur oder Kerne verschieben.")
    return span

def entrance(poly,hall,path,stairs,mode):
    """Choose an exterior door connected to the stair landings along the hall."""
    spans=[s for s in straight(common(poly,hall))
           if s.length>=1.12 and poly.exterior.distance(s.centroid)<.0002]
    if not spans:
        raise PlanError("Keine Eingangskante am Flur.")
    if mode!="auto":
        end=path.interpolate(path.length if mode=="end" else 0)
        edge=min(spans,key=lambda s:s.centroid.distance(end))
        return centered(edge,min(edge.length-.1,1.45))
    targets=[(p,path.project(p)) for p in stairs] or [(path.centroid,path.length/2)]
    best=None
    for span in spans:
        half=min((span.length-.1)/2,.725)
        for location in dict.fromkeys([span.length/2,*[span.project(p) for p,_ in targets]]):
            mid=min(span.length-half-.05,max(half+.05,location))
            at=span.interpolate(mid)
            station=path.project(at)
            # Measure along the corridor so the route never cuts across a wing.
            distances=[abs(s-station) for _,s in targets]
            cost=at.distance(path.interpolate(station))+min(distances)+.15*sum(distances)/len(distances)
            if best is None or cost<best[0]:
                best=(cost,span,mid,half)
    _,span,mid,half=best
    return substring(span,max(0,mid-half),mid+half)

def living_balcony(poly, openings, p, occupied, entries):
    """Select a main facade bay with clear outside space on the upper floors."""
    if p["count"]<2 or not p["balcony"]:
        return
    depth=(p["balcony"]+p["wall"]/2)/1000
    for op,span,margin in sorted(openings,key=lambda item:-item[2]):
        a,b=op["a"],op["b"]
        size=math.dist(a,b)
        width=min(p["balconyWidth"],math.floor(margin*2000-240))
        if width+1<size and p["style"]=="band": width=math.ceil(size)
        if width+1<size or width<1200 or width>6000: continue
        mid=[(x+y)/2000 for x,y in zip(a,b)]
        direction=[(y-x)/size for x,y in zip(a,b)]
        def corner(sign,d):
            return [x+sign*u*width/2000+v*d for x,u,v in zip(mid,direction,op["normal"])]
        footprint=Polygon([corner(-1,.005),corner(1,.005),corner(1,depth),corner(-1,depth)])
        if footprint.intersects(poly) or any(footprint.distance(q)<.15 for q in occupied+entries):
            continue
        op.update(use="living" if p["kind"] in ("housing","house","mixed") else "primary",balcony=p["balcony"],balconyWidth=width,sill=0,height=p["sill"]+p["height"])
        occupied.append(footprint)
        return


def generate(poly,axis,p,mode,n,shift,delta,preference,requested=0):
    if mode=="landing":
        path,halls,units,blocks,owners=residential(poly,axis,p,n,shift,delta,requested)
        hall=unary_union(halls)
        full_hall=path.length*p["hall"]/1000
        mix=((p["target"],100),)
    else:
        path,hall=spine(poly,axis,p,mode)
        blocks=cores(poly,path,hall,p,n,shift)
        # Node coincident core/landing edges before splitting. A microscopic
        # sliver would collapse to a self-intersection at wire precision.
        occupied=unary_union([hall,*[c["area"] for c in blocks]],grid_size=.000001)
        free=pieces(difference(poly,occupied,grid_size=.000001))
        # Short blind strips beside a core become a widened landing.
        tiny=[g for g in free if g.area<min(10,p["min"]*.42) or g.buffer(-.85).is_empty]
        if tiny:
            hall=unary_union([hall,*tiny])
            free=[g for g in free if g not in tiny]
        if not free or hall.geom_type!="Polygon" or hall.area>.52*poly.area:
            raise PlanError("Zu wenig nutzbare Fläche. Anderen Zugang oder größere Tiefe wählen.")
        mix=tuple(tuple(r) for r in p["mix"]) or ((p["target"],100),)
        goals=allocate(round(sum(g.area for g in free)*.92),mix,delta)
        units=[]
        remaining=sum(h.area for h in free)
        for i,g in enumerate(sorted(free,key=lambda a:-a.area)):
            num=max(1,round(len(goals)*g.area/remaining))
            remaining-=g.area
            actual=goals[:num] or [p["target"]]
            goals=goals[num:]
            if i==len(free)-1:
                actual+=goals
            units+=split_units(poly,hall,g,actual,p)
        full_hall=hall.area
        hall,units=trim_ends(poly,path,hall,units,blocks,p)
        halls=[hall]
        owners=None
    units=[set_precision(u,.000001) for u in units]
    if any(u.is_empty or u.geom_type!="Polygon" for u in units):
        raise PlanError("Einheit fällt an einer schmalen Kante auseinander.")
    if len(units)>120:
        raise PlanError("Zu viele Einheiten für eine Vorlage.")
    zones=[*units,hall,*[c["area"] for c in blocks]]
    if any(not a.is_valid for a in zones) or abs(sum(a.area for a in zones)-poly.area)>.001:
        raise PlanError("Die Flächenbilanz ist nicht geschlossen.")
    graph=nx.Graph()
    doors=[]
    windows=[]
    def opening(line,entity,kind,container):
        a,b=line.coords[0],line.coords[-1]
        container.append({"a":pair(a),"b":pair(b),"owner":entity,"kind":kind})
    positions={}
    core_data=[]
    for i,c in enumerate(blocks):
        tag=f"K{i+1}"
        row={"id":tag,"points":ring(c["area"]),"stairs":ring(c["stairs"]),
             "shafts":[ring(s) for s in c["shafts"]],"position":round(c["s"]/path.length*100,5)}
        # Stair starts next to the landing, each shaft has an independent door.
        for j,g in enumerate([c["stairs"],*c["shafts"]]):
            edge=widest(common(g,hall),1.1)
            door=centered(edge,1.05)
            if not j:
                door=LineString([point(c["origin"],c["angle"],-c["width"]/2+x,c["side"]*p["hall"]/2000) for x in (.12,1.22)])
                positions[tag]=door.centroid
                row["corners"]=[pair(point(c["origin"],c["angle"],-c["width"]/2+x,c["side"]*(p["hall"]/2000+y))) for x,y in [(0,0),(4.6,0),(4.6,2.35),(0,2.35)]]
            opening(door,tag,"lift" if j else "stair",doors)
        core_data.append(row)
    entries=[]
    for i,landing in enumerate(halls):
        targets=([positions[f"K{i+1}"]] if blocks else [landing.centroid]) if owners else positions.values()
        entry=entrance(poly,landing,path,targets,p["entry"])
        entries.append(entry)
        opening(entry,"hall"+str(i) if owners else "hall","entry",doors)
        positions["entry"+str(i) if owners else "entry"]=entry.centroid
    result=[]
    light=[]
    balconies=[]
    for i,g in enumerate(units):
        tag=f"E{i+1}"
        door=centered(widest(common(g,halls[owners[i]] if owners else hall),1.14),.98)
        opening(door,tag,"unit",doors)
        a,b=door.coords[0],door.coords[-1]
        normal=direction(door,door.length/2)
        doors[-1]["swing"]=1 if g.covers(Point(point(door.centroid,normal,0,.03))) else -1
        positions[tag]=door.centroid
        facade=list(straight(common(g,poly)))
        if not facade:
            raise PlanError("Eine Einheit hat keinen Außenwandkontakt.")
        # Unit and facade polygons both terminate on wall axes.
        net=g.buffer(-p["inner"]/2000,join_style=2).difference(poly.boundary.buffer(p["wall"]/2000))
        if net.is_empty or net.area<6 or net.geom_type!="Polygon":
            raise PlanError("Zu schmale oder geteilte Einheit. Andere Tiefen oder Größen versuchen.")
        before=len(windows)
        candidates=[]
        for span in facade:
            width=masonry_opening(p["window"],p)/1000
            if span.length<width+.36 or p["style"]=="solid":
                continue
            num=max(1,int((span.length-.18)/max(p["spacing"]/1000,width+.38)))
            for j in range(num):
                pitch=span.length/num
                w=masonry_opening(1000*(pitch-.24),p)/1000 if p["style"]=="band" else width
                mid=pitch*(j+.5)
                line=substring(span,mid-w/2,mid+w/2)
                if any(line.distance(entry)<.23 for entry in entries):
                    continue
                opening(line,tag,"window",windows)
                t=direction(line,line.length/2)
                offset=point(line.centroid,t,0,.03)
                sign=-1 if poly.covers(Point(offset)) else 1
                normal=[-math.sin(t)*sign,math.cos(t)*sign]
                windows[-1]["normal"]=[round(x,6) for x in normal]
                candidates.append((windows[-1],span,min(mid,span.length-mid)))
        if len(windows)==before and p["style"]!="solid":
            raise PlanError("Keine passende Fensterachse. Fensterbreite verringern.")
        # Seed the primary facade bays before the room subdivision pass
        # to living/sleeping space, reserving secondary openings for ancillary uses.
        bays=windows[before:]
        housing=p["kind"] in ("housing","house","mixed")
        for j,w in enumerate(bays):
            main=housing and j%3!=2
            w["use"]=("living" if j%3==0 else "sleeping") if main else "secondary"
            w["sill"]=0 if main or p["style"]=="full" or w.get("balcony") else p["sill"]
            w["height"]=p["height"]+p["sill"]-w["sill"]
        if p["balcony"]:
            living_balcony(poly,candidates,p,balconies,entries)
        glass=sum(math.dist(w["a"],w["b"])*w["height"]/1e6 for w in bays)
        light.append(glass/net.area)
        result.append(dict(id=tag,label=pair(net.representative_point().coords[0]),**shape(g),area=round(net.area,2),gross=round(g.area,2),
                           glass=round(glass,2),windows=len(windows)-before))
    if owners:
        # Assign only within a landing. Never route through another dwelling.
        for i,u in enumerate(result):
            k=owners[i]
            key=f"K{k+1}" if blocks else "entry"+str(k)
            u.update(via=key,distance=round(positions[u["id"]].distance(positions[key]),2))
    else:
        # Door projections onto the actual bent spine, plus lateral distances.
        projected=sorted((path.project(pt),key,pt) for key,pt in positions.items())
        for i,(s,key,pt) in enumerate(projected):
            graph.add_edge(key,i,weight=pt.distance(path.interpolate(s)))
            if i:
                graph.add_edge(i-1,i,weight=s-projected[i-1][0])
        if not nx.is_connected(graph):
            raise PlanError("Mindestens eine Einheit ist nicht erreichbar.")
        access=[c["id"] for c in core_data] or ["entry"]
        lengths,paths=nx.multi_source_dijkstra(graph,access)
        for u in result:
            u.update(via=paths[u["id"]][0],distance=round(lengths[u["id"]],2))
    # Node all shared boundaries once, then cut openings into their host walls.
    borders=[a.boundary for a in zones]+[s.boundary for c in blocks for s in c["shafts"]]
    walls=[]
    for edge in straight(lines(line_merge(unary_union(borders,grid_size=.00001)))):
        outside=poly.boundary.distance(edge.centroid)<.0002
        gallery=mode=="gallery" and outside and hall.boundary.distance(edge.centroid)<.0002
        # Record the construction while the source zones are still available.
        # Subsequent CAD edits need not remain on the generating polygon.
        wall=dict(a=pair(edge.coords[0]),b=pair(edge.coords[-1]),outside=outside,rail=gallery)
        if not outside:
            mid=edge.centroid
            touching=sum(u.boundary.distance(mid)<.0002 for u in units)
            if any(s.boundary.distance(mid)<.0002 for c in blocks for s in c["shafts"]):
                wall.update(wallKind="shaft",manualWidth=200)
            elif touching>=2:
                wall.update(wallKind="party",manualWidth=240)
            elif touching and any(g.boundary.distance(mid)<.0002 for g in zones[len(units):]):
                wall.update(wallKind="stair",manualWidth=175)
        walls.append(wall)
    if len(walls)>720 or len(windows)>650:
        raise PlanError("Zu viele Fassadensegmente. Abschnitt aufteilen.")
    for op in [*doors,*windows]:
        a,b=op["a"],op["b"]
        for idx,w in enumerate(walls):
            u,v=w["a"],w["b"]
            length=math.dist(u,v)
            if all(abs(math.dist(u,x)+math.dist(v,x)-length)<.05 for x in (a,b)):
                op["wall"]=idx
                break
        else:
            raise PlanError("Öffnung liegt auf einem Wandanschluss.")
    # A private stair opens onto the entrance landing. Remove only the
    # actual shared edge. Keep the enclosure around the back of the stair.
    if p["kind"]=="house" and len(units)==1 and len(blocks)==1 and not blocks[0]["shafts"]:
        stair=next((d for d in doors if d["kind"]=="stair"),None)
        if stair:
            i=stair["wall"]
            wall=walls[i]
            shared=LineString([(x/1000,y/1000) for x,y in (wall["a"],wall["b"])])
            if not wall["outside"] and hall.boundary.buffer(.001).covers(shared):
                walls.pop(i)
                doors.remove(stair)
                for op in [*windows,*doors]:
                    if op["wall"]>i:op["wall"]-=1
                core_data[0]["openLanding"]=True
    if (len(walls)+5*(len(windows)+len(doors))+len(blocks)*30)*p["count"]>32000:
        raise PlanError("Zu viele Bauteile. Bitte in kleinere Gebäudeabschnitte aufteilen.")
    area=sum(u["area"] for u in result)
    count=p["count"]
    target=sum(w*r for w,r in mix)/100
    error=np.mean([min(abs(u["area"]-a)/a for a,_ in mix) for u in result])
    maxwalk=max(u["distance"] for u in result)
    wc=sum(math.dist(w["a"],w["b"]) for w in walls)/1000
    outside=sum(math.dist(w["a"],w["b"]) for w in walls if w["outside"])/1000
    gl=sum(u["glass"] for u in result)
    height=p["rise"]/1000
    lifts=sum(len(c["shafts"]) for c in blocks)
    cost=round((poly.area*p["unitCost"]+wc*height*85+gl*310+lifts*6500)*count)
    # Comparative envelope scenario for the repeated floor, not a heat-load calculation.
    glazing={key:0. for key in ("N","O","S","W")}
    for w in windows:
        dx,dz=w["normal"]
        k=round((math.atan2(dx,-dz)+math.radians(p["sun"]))/(math.pi/2))%4
        glazing["NOSW"[k]]+=math.dist(w["a"],w["b"])*w["height"]/1e6
    warnings=[]
    off=sum(not p["min"]<=u["area"]<=p["max"] for u in result)
    if off:
        warnings.append(f"{off} {'Einheit' if off==1 else 'Einheiten'} außerhalb des Flächenziels")
    if p["kind"]=="mixed":
        warnings.append("Gemischte Nutzung je Ebene gesondert festlegen")
    metrics=dict(gross=round(poly.area,2),net=round(area,2),hall=round(hall.area,2),
        reclaimed=round(max(0,full_hall-hall.area),2),
        efficiency=round(100*area/poly.area,1),longest=maxwalk,units=len(units),lifts=lifts,
        cores=len(blocks),windows=len(windows),doors=len(doors),glass=round(gl,2),
        light=round(100*min(light),1),wallLength=round(wc,2),envelope=round(outside*height,2),
        facadeLoss=round(max(0,outside*height-gl)*p["wallU"]+gl*p["windowU"],2),
        glazing={key:round(v,2) for key,v in glazing.items()},
        cost=cost,average=round(area/len(units),1),deviation=round(float(error)*100,1))
    score=area/poly.area-1.6*error-.85*off/len(result)-maxwalk/140-1.4*hall.area/poly.area
    # Exact returns can make an additional rear dwelling feasible. For the
    # balanced layout also compare the mean net area with the requested size,
    # so adding undersized units does not dilute the penalty for missed targets.
    if mode=="landing" and p["objective"]=="balance":
        score-=abs(area/len(result)-target)/target
    # Normalized perimeter equals one for a square. Deprioritize long
    # slivers even if their area happens to match the requested mix.
    ratios=[u.length**2/(16*u.area) for u in units]
    score-=1.5*sum(max(0,r-1.5) for r in ratios)/len(ratios)
    if max(ratios)>2.6:
        warnings.append("Sehr tiefe Einheiten · Zuschnitt prüfen")
    if len(mix)>1:
        actual=[min(range(len(mix)),key=lambda i:abs(u["area"]-mix[i][0])) for u in result]
        score-=.3*sum(abs(actual.count(i)/len(result)-r/100) for i,(_,r) in enumerate(mix))
    score+=dict(balance=0,area=area/poly.area*3,distance=-maxwalk/14,
        light=min(light)*4,count=len(units)*target/poly.area,cost=-cost/max(1,count*area*1000))[p["objective"]]
    features=[poly.area/1000,p["target"]/100,p["count"]/10,float(mode=="center"),len(blocks),
              metrics["efficiency"]/100,maxwalk/50,float(error),min(light),lifts]
    return dict(schema="vp-floor/1",mode=mode,score=round(float(score+preference(features)),5),features=features,
                options=p,outline=shape(poly),hall=shape(halls[0]),halls=[shape(h) for h in halls],units=result,cores=core_data,
                walls=walls,doors=doors,windows=windows,metrics=metrics,warnings=warnings)

@lru_cache(maxsize=128)
def site_floor(width,depth,count,rise,house=False,buildup=170):
    """Single repeatable apartment arrangement for site search and creation.
    Work on the exact local axes so that rounding a rotated façade to a
    millimetre cannot change its room or apartment count.
    """
    settings=dict(depth=depth,count=count,rise=rise,buildup=buildup)
    if house:settings.update(kind="house",min=40,target=115,max=180,lifts=0)
    poly,axis,p=parse(dict(schema="vp-plan/1",ring=[[0,0],[width,0],[width,depth],[0,depth]],
                          path=[[0,depth/2],[width,depth/2]],options=settings))
    def merit(pair):
        n,size=pair
        net=(poly.area/n-(4 if count==1 else 26))*.89/size
        return abs(net-p["target"])+.7*n
    sizes=(2,) if count==1 else (2,3,4)
    attempts=[(1,1)] if house else sorted(((n,size) for n in range(1, min(12,width//7000)+1)
                                          for size in sizes),key=merit)
    for n,size in attempts[:8]:
        try:
            row=generate(poly,axis,p,"landing",n,0,1,fit([]),size)
        except (PlanError,GEOSException):
            continue
        row["perCore"]=max((sum(u["via"]==core["id"] for u in row["units"]) for core in row["cores"]),default=0)
        return row
    raise PlanError("Keine kompakte Erschließung für diese Gebäudelänge möglich.")

def placed_floor(data):
    from copy import deepcopy
    from .rooms import subdivide
    poly,axis,p=parse(data)
    if axis is None or len(data["ring"])!=4 or p["kind"] not in ("housing","house"):
        raise PlanError("Gebäudelinie des Quartiers prüfen.")
    width=round(axis.length*10)*100
    depth=p["depth"]
    if not (7000<=width<=98000 and 8000<=depth<=14000):
        raise PlanError("Gebäudemaße des Quartiers prüfen.")
    end,far,top,origin=data["ring"]
    u=[(x-y)/width for x,y in zip(end,origin)]
    v=[(x-y)/depth for x,y in zip(top,origin)]
    def turn(pt):
        return [pt[0]*x+pt[1]*y for x,y in zip(u,v)]
    def point(pt):
        return [round(x+t,4) for x,t in zip(origin,turn(pt))]
    if (abs(math.hypot(*u)-1)*width>3 or abs(math.hypot(*v)-1)*depth>3 or
            abs(u[0]*v[0]+u[1]*v[1])>.0006 or math.dist(point([width,depth]),far)>3 or poly.interiors):
        raise PlanError("Rechteckige Quartiersvorlage erwartet.")
    f=deepcopy(site_floor(width,depth,p["count"],p["rise"],p["kind"]=="house",p["buildup"]))
    f["options"]["color"]=p["color"]
    subdivide([f])
    for level in [f,*(r["value"] for r in f.get("overrides",[]))]:
        for item in [level["outline"],level["hall"],*level["halls"],*level["units"],*level["cores"],*level["rooms"]]:
            for k in ("points","stairs","corners"):
                if k in item:item[k]=[point(q) for q in item[k]]
            for k in ("holes","shafts"):
                if k in item:item[k]=[[point(q) for q in ring] for ring in item[k]]
            if "label" in item:item["label"]=point(item["label"])
        for item in [*level["walls"],*level["doors"],*level["windows"],*level["roomDoors"],*level["roomWalls"]]:
            item["a"],item["b"]=point(item["a"]),point(item["b"])
            if "normal" in item:
                normal=turn(item["normal"])
                item["normal"]=[round(x/math.hypot(*normal),7) for x in normal]
        glazing={k:0 for k in ("N","O","S","W")}
        for w in level["windows"]:
            dx,dz=w["normal"]
            k=round(math.atan2(dx,-dz)/(math.pi/2))%4
            glazing["NOSW"[k]]+=math.dist(w["a"],w["b"])*w["height"]/1e6
        level["metrics"]["glazing"]={k:round(v,2) for k,v in glazing.items()}
        level["outline"]["points"]=data["ring"]
    return f

def plan(data):
    if isinstance(data,dict) and data.get("siteTemplate") is True:return [placed_floor(data)]
    from .rooms import subdivide
    return subdivide(_variants(data))


def _variants(data):
    poly,axis,p=parse(data)
    preference=fit(data.get('examples',[]))
    modes=[p["access"]] if p["access"]!="auto" else ["center","left","right"]
    demand_size=sum(a*b/100 for a,b in p["mix"]) or p["target"]
    default=max(1,min(8,max(math.ceil(poly.area/1300),math.ceil(poly.area*.8/demand_size/16),
                            math.ceil((axis.length if axis else poly.length/2)/65))))
    fixed=len(p["pins"]) or p["cores"]
    if p["count"]==1 and p["lifts"]<=0 and not fixed:
        default=0
    configs=[(m,fixed or default,0,0) for m in modes]
    for shift,delta in [(-.22,1),(.22,-1),(0,0)]:
        for mode in modes:
            configs.append((mode,fixed or (default if shift or not default else min(8,default+1)),shift,delta))
    results={}
    failures=[]
    start=time.monotonic()
    local=p["kind"] in ("housing","mixed","house") and p["access"]=="auto" and not fixed and not p["mix"] and (p["count"]>1 or p["lifts"]<=0)
    if local:
        depth=p["depth"]/1000 or (poly.area/axis.length if axis else 10)
        sizes=(1,) if p["kind"]=="house" else (2,3,4) if depth>=6.8 and p["count"]>1 else (2,)
        attempts=[]
        for change,shift,side in [(0,0,1),(0,0,-1),(1,0,1),(-1,0,1),(0,.85,1),(0,-.85,-1),(2,0,-1)]:
            for size in sizes:
                n=max(1,min(32,round(poly.area/(size*demand_size/.88+(4 if p["count"]==1 else 28)))))
                attempts.append((1 if size==1 else n+change,shift,side,size))
        # A bend may prevent the split at the preferred bay count. Reuse
        # feasible cut positions as soon as one layout succeeds on this wing.
        queue=list(dict.fromkeys(attempts))
        tried=set()
        found=set()
        while queue:
            if len(results)>=8 or time.monotonic()-start>2: break
            n,shift,side,size=queue.pop(0)
            if (n,shift,side,size) in tried: continue
            tried.add((n,shift,side,size))
            if not 1<=n<=32: continue
            try:
                row=generate(poly,axis,p,"landing",n,shift,side,preference,size)
                row["perCore"]=max((sum(u["via"]==core["id"] for u in row["units"]) for core in row["cores"]),default=0)
                results[repr((row["units"],row["halls"]))]=row
                if row["perCore"] not in found:
                    found.add(row["perCore"])
                    if len(sizes)>1 and not found.issuperset(sizes):
                        queue[3:3]=[(n,shift,side,other) for other in sizes if other not in found]
            except (PlanError,GEOSException):
                pass
    if results:
        ranked=sorted(results.values(),key=lambda d:-d["score"])
        chosen=[]
        for row in ranked:
            if all(other["perCore"]!=row["perCore"] for other in chosen):
                chosen.append(row)
        return (chosen+[row for row in ranked if row not in chosen])[:3]
    for mode,n,shift,delta in dict.fromkeys(configs):
        if time.monotonic()-start>3 and results:
            break
        if time.monotonic()-start>6:
            raise PlanError("Berechnungslimit erreicht. Einen kleineren Abschnitt wählen.")
        try:
            candidate=generate(poly,axis,p,mode,n,shift,delta,preference)
            if local and (len(candidate["cores"])>1 or len(candidate["units"])>4):
                raise PlanError("Keine kompakte Erschließung möglich. Bitte den Gebäudeflügel teilen.")
            key=repr((candidate["cores"],candidate["units"]))
            results[key]=candidate
        except PlanError as exc:
            failures.append(str(exc))
        except GEOSException:
            failures.append("Kontur vereinfachen oder Flurbreite ändern.")
    if not results:
        raise PlanError(" ".join(list(dict.fromkeys(failures))[:2]))
    return sorted(results.values(),key=lambda d:-d["score"])[:3]
