"""Parametric neighbourhood studies. Inputs and outputs are local millimetres."""
import math
from functools import lru_cache
from shapely import Point, Polygon, LineString, affinity, box
from shapely.errors import GEOSException
from .schema import number, choice, points, PlanError, OUTER_WALL
from .geometry import axes, pieces
from .site_rules import rules, dimension
from .site_zones import allocate, street_reference, connected, footprint

LIMIT = 80

def wire(shape):
    return [[round(x*1000), round(y*1000)] for x,y in list(shape.exterior.coords)[:-1]]

@lru_cache(maxsize=180)
def packed_rows(zone, pitch, height):
    """Fit whole buffered footprints in horizontal strips, including concave sites.

    Project the *outside* of each strip on X. Its complement gives the safe
    intervals for the complete building depth, including narrow notches. A
    weighted interval schedule then chooses non-overlapping rows.
    """
    from bisect import bisect_right
    a,b,c,d=zone.bounds
    nx,ny=int((c-a+1e-6)/pitch),int((d-b+1e-6)/height)
    if not nx or not ny:
        return []
    if nx*ny>420:
        raise PlanError("Bitte einen kleineren Bereich oder größere Grundstücke wählen.")
    outside=box(a,b,c,d).difference(zone)
    if outside.area<1e-6:
        return [(b+(j+.5)*(d-b)/ny,[a+(i+.5)*(c-a)/nx for i in range(nx)]) for j in range(ny)]
    travel=max(0,d-b-height)
    steps=min(48,max(1,math.ceil(travel/1.25)))
    starts={b+j*travel/steps for j in range(steps+1)}
    for j in range(ny):
        starts.update((b+j*height,d-(j+1)*height,b+(j+.5)*(d-b)/ny-height/2))
    starts.update(q for _,y in zone.exterior.coords for q in (y,y-height) if b<=q<=d-height)
    ends,solutions=[],[(0,[])]
    for y in sorted(starts):
        cut=outside.intersection(box(a,y+.00001,c,y+height-.00001))
        intervals=sorted((p.bounds[0],p.bounds[2]) for p in pieces(cut) if p.area>1e-9)
        x=a
        centres=[]
        for left,right in [*intervals,(c,c)]:
            number=int((left-x+1e-6)/pitch)
            if number>0:
                centres.extend(x+(i+.5)*(left-x)/number for i in range(number))
            x=max(x,right)
        if not centres:
            continue
        score,prev=solutions[bisect_right(ends,y+1e-6)]
        # For equal yields prefer even spacing at the ends and between rows.
        mid=y+height/2
        score+=len(centres)-.001*abs((mid-b)*ny/(d-b)%1-.5)
        ends.append(y+height)
        solutions.append((score,prev+[(mid,centres)]) if score>solutions[-1][0] else solutions[-1])
    return solutions[-1][1]


def distribute(rows,target,pitch,height,zone):
    """Redistribute a requested number across the usable width of each band."""
    total=sum(len(xs) for y,xs in rows)
    if not target or target==total:return rows
    if target>total:return []
    # Spread the reduction over all bands, then recut cadastral midlines.
    chosen=[]
    seen=0
    for j,(y,xs) in enumerate(rows):
        quota=math.floor((seen+len(xs))*target/total+.5)-math.floor(seen*target/total+.5)
        seen+=len(xs)
        if not quota:continue
        if quota==len(xs):
            chosen.append((y,xs))
            continue
        step=(xs[-1]-xs[0])/(len(xs)-1)
        shift=(step*len(xs)/quota-step)/2
        trial=[xs[0]+shift+i*(step*len(xs)/quota) for i in range(quota)]
        if not all(zone.buffer(.00001).covers(box(x-pitch/2,y-height/2,x+pitch/2,y+height/2)) for x in trial):
            trial=[xs[int((i+.5)*len(xs)/quota)] for i in range(quota)]
        chosen.append((y,trial))
    return chosen


def proposal(zone, road, angle, dims, opt, incumbent=0):
    length, depth, gap = dims
    pitch = length+gap
    step = depth+gap+opt["aisle"]
    out, occupied = [], []
    def add(cx,cy,t,lot):
        def place(shape):
            return affinity.translate(affinity.rotate(shape,t,origin=(0,0),use_radians=True),cx,cy)
        footprint = place(box(-length/2,-depth/2,length/2,depth/2))
        if not lot.buffer(.001).covers(footprint.buffer(gap/2-.003,join_style=2)):
            return
        if road is not None:
            if road.distance(lot)<opt["aisle"]/2-.002 or any(lot.intersection(old).area>.002 for old in occupied):
                return
            occupied.append(lot)
        centerline = place(LineString([(-length/2,0),(length/2,0)]))
        # Translate a single millimetre-accurate template per orientation.
        # This lets all identical buildings share one floor calculation.
        def local(coords):
            return [[round(cx*1000)+round((x-cx)*1000),round(cy*1000)+round((y-cy)*1000)] for x,y in coords]
        out.append(dict(path=local(centerline.coords),
                        depth=round(depth*1000), ring=local(list(footprint.exterior.coords)[:-1]),
                        cell=lot,lot=wire(lot) if opt["divide"] else []))
    if zone is not None:
        rotated=affinity.rotate(zone,-angle,origin=(0,0),use_radians=True)
        a,b,c,d=rotated.bounds
        rows=packed_rows(rotated,pitch,depth+gap)
        rows=distribute(rows,opt.get("target"),pitch,depth+gap,rotated)
        if sum(len(xs) for _,xs in rows)<=incumbent: return []
        if sum(len(xs) for _,xs in rows)>LIMIT:
            raise PlanError("Maximal 80 Gebäude. Bitte einen Teilbereich markieren.")
        divisions=[[(x+y)/2 for x,y in zip(xs,xs[1:])] for _,xs in rows]
        for j,(y,xs) in enumerate(rows):
            lo=(rows[j-1][0]+y)/2 if j else b
            hi=(rows[j+1][0]+y)/2 if j+1<len(rows) else d
            for i,x in enumerate(xs):
                left=(xs[i-1]+x)/2 if i else a
                right=(xs[i+1]+x)/2 if i+1<len(xs) else c
                cell=rotated.intersection(box(left,lo,right,hi))
                part=next((p for p in pieces(cell) if p.contains(Point(x,y))),None)
                if part is None or part.interiors: continue
                # Node both sides of every shared lot edge before rounding
                # to project mm, including T-junctions between staggered rows.
                if opt["divide"]:
                    vertices=[]
                    ring=list(part.exterior.coords)
                    for (u,v),(U,V) in zip(ring,ring[1:]):
                        vertices.append((u,v))
                        if abs(V-v)>1e-7: continue
                        k=j-1 if abs(v-lo)<1e-7 else j+1 if abs(v-hi)<1e-7 else -1
                        if 0<=k<len(rows):
                            cuts=[(z,v) for z in divisions[k] if min(u,U)+.001<z<max(u,U)-.001]
                            vertices.extend(cuts if u<U else reversed(cuts))
                    part=Polygon(vertices)
                add(math.cos(angle)*x-math.sin(angle)*y,math.sin(angle)*x+math.cos(angle)*y,
                    angle,affinity.rotate(part,angle,origin=(0,0),use_radians=True))
    else:
        n=int(road.length/pitch)
        if opt.get("target"):n=min(n,math.ceil(opt["target"]/(2 if opt["side"]=="both" else 1)))
        if not n: return []
        pitch=road.length/n
        if n*(2 if opt["side"]=="both" else 1)>2*LIMIT:
            raise PlanError("Bitte einen kürzeren Straßenabschnitt markieren.")
        for i in range(n):
            start,end=i*pitch,(i+1)*pitch
            a,b=road.interpolate(start),road.interpolate(end)
            t=math.atan2(b.y-a.y,b.x-a.x)
            for sign in ([1,-1] if opt["side"]=="both" else [1] if opt["side"]=="left" else [-1]):
                # Project Z points south in the modelling workspace.
                offset=sign*(step/2)
                x=(a.x+b.x)/2+math.sin(t)*offset
                y=(a.y+b.y)/2-math.cos(t)*offset
                lot=affinity.translate(affinity.rotate(box(-pitch/2,-(depth+gap)/2,pitch/2,(depth+gap)/2),
                    t,origin=(0,0),use_radians=True),x,y)
                # Aim the entrance side of each local template at the street.
                add(x,y,t+math.pi if sign==1 else t,lot)
    if road is not None and opt.get("target"):out=out[:opt["target"]]
    if len(out)>LIMIT: raise PlanError("Maximal 80 Gebäude. Bitte einen Teilbereich markieren.")
    return out

def homes_per_level(b,config):
    from .planner import site_floor
    length=round(math.dist(*b["path"])/100)*100
    return len(site_floor(length,b["depth"],config["count"],round(config["rise"]*1000))["units"])

def floor_limit(rows,area,l,d,r,gap,split):
    # For a fixed arrangement, all height, density and setback constraints
    # get tighter as floors are added. Check only one common floor template.
    if not rows:return None
    footprints=[footprint(b) for b in rows]
    if split:
        budget=min(b["cell"].area for b in rows)
    else:
        budget=area.area/len(rows)
    # Cells also form the half-distance buffer between neighbouring buildings.
    setback=min(p.distance(b["cell"].boundary) for p,b in zip(footprints,rows))
    maximum=min(30,int(120/(r["rise"]+.2)),r["maxFloors"] or 30)
    for count in (range(maximum,0,-1) if r["automatic"] else [r["count"]]):
        config={**r,"count":count}
        m=dimension(config,l,d,gap)
        if r["maxHeight"] and m["ridge"]>r["maxHeight"]:continue
        if m["required"]>budget+.001 or m["clearance"]>setback+.001:continue
        return config,m
    return None

@lru_cache(maxsize=96)
def band_length(poly,depth,cap):
    # Intersect a strip with the usable envelope instead of spanning the
    # bounding rectangle across courtyards or a notch in the street edge.
    a,b,c,d=poly.bounds
    if d-b<depth:return 0
    outside=box(a,b,c,d).difference(poly)
    best=0
    for j in range(17):
        bottom=b+(d-b-depth)*j/16
        cut=outside.intersection(box(a,bottom+.0001,c,bottom+depth-.0001))
        x=a
        for left,right in sorted((p.bounds[0],p.bounds[2]) for p in pieces(cut))+[(c,c)]:
            best=max(best,left-x)
            x=max(x,right)
        if best>=cap:break
    return min(best,cap)

def layouts(shape,road,angles,length,d,r,gap,opts,payload,reference,source):
    house=payload["kind"]=="house"
    joined=not house and not road and not opts["divide"]
    candidates={}
    # A second packing with deeper lots can yield more storeys. Cheap height
    # checks below cover all 1..30 levels, including fractional site limits.
    trials=[r["count"]]
    if r["automatic"]:
        trials.extend([3] if house else [4,6])
    for n in trials:
        test={**r,"count":n}
        if r["maxFloors"] and n>r["maxFloors"]:continue
        metrics=dimension(test,length,d,gap)
        if r["maxHeight"] and metrics["ridge"]>r["maxHeight"]:continue
        spacing=metrics["gap"]
        if house and r["parking"]>0:
            spacing=max(spacing,metrics["clearance"]+r["bayDepth"]+1.02)
        for t in angles:
            options=[(length,spacing)]
            if house and metrics["gap"]+.1<spacing:options.append((length,metrics["gap"]))
            if not house and not road:
                # Compare shorter blocks as well as elongated ones. Narrow
                # or tapered sites can fit a second block without a tower.
                local=affinity.rotate(shape,-t,origin=(0,0),use_radians=True)
                margin=max(gap,2*metrics["clearance"])+OUTER_WALL+.01
                a,b,c,h=local.bounds
                target=opts.get("target")
                ncols=max(1,math.ceil(target/max(1,int((h-b)/(d+margin))))) if target else max(1,round((c-a)/(length+margin)))
                stretch=min(49.5,math.floor(((c-a)/ncols-margin)*2)/2)
                for span in (round(length*.78),stretch):
                    if 15<=span<=49.6 and abs(span-length)>1 and (target or span>length or length<=24):
                        other=dimension(test,span,d,gap)
                        options.append((span,other["gap"]))
            if joined:
                # A continuous building gets a single roof, stair layout and
                # brush line. Preserve the external setback in both modes.
                margin=max(gap,2*metrics["clearance"])+OUTER_WALL+.01
                cap=49.6 if r["form"]=="open" else 98
                local=affinity.rotate(shape,-t,origin=(0,0),use_radians=True)
                span=band_length(local,d+margin,cap+margin)-margin
                area_limit=shape.area*metrics["footprint"]/metrics["required"]/(d+OUTER_WALL)-OUTER_WALL-.01
                span=math.floor(min(span,area_limit)*2)/2
                if span>length+.5:options.append((span,margin))
            for l,w in options:
                result=proposal(None if road else shape,shape if road else None,t,(l,d,w),opts)
                if not result:continue
                key=(l,tuple(tuple(b["path"][0]) for b in result))
                if key in candidates:continue
                candidates[key]=(result,l,metrics)
    ranked=[]
    for result,l,metrics in candidates.values():
        result=connected(result,shape,reference,source,r,metrics,payload)
        if opts.get("target") and len(result)!=opts["target"]:continue
        if result:result[0]["linked"]=l>length+.5
        fits=floor_limit(result,shape,l,d,r,gap,opts["divide"] or road)
        if not fits:continue
        config,m=fits
        m["perLevel"]=max(1,round(m["footprint"]*.74/75))
        yield_area=len(result)*m["footprint"]*config["count"]
        score=(len(result),config["count"]) if house else (yield_area,l)
        if joined and r["form"]=="joined":score=(l>length+.5,yield_area,l)
        ranked.append((score,result,config,m))
    ranked.sort(key=lambda v:v[0],reverse=True)
    return ranked

def solve(ranked,shape,reference,source,payload):
    # Compare complete arrangements, including drives and the actual number
    # of front doors. A high tower without space for parking is not a maximum.
    best=None
    residential=payload["kind"]=="complex"
    prefer_link=not payload.get("divide",True) and residential and source!="drawn"
    query={**payload,"unitCounts":None}
    todo=ranked[:5] if residential else ranked[:6]
    if residential and ranked:
        # Keep a broad, low-rise alternative even when a tall narrow tower
        # dominates the initial floor-area ranking.
        spread=max(ranked,key=lambda opt:len(opt[1])*opt[3]["footprint"])
        if not any(opt is spread for opt in todo):todo.append(spread)
    if prefer_link:
        # Keep a continuous alternative even if the area estimates favour
        # several isolated wings. Never merge across a parcel boundary.
        joined=max(ranked,key=lambda opt:math.dist(*opt[1][0]["path"]),default=None)
        if joined and not any(opt is joined for opt in todo):todo.append(joined)
    for score,rows,config,m in todo:
        b=rows[0]
        if residential:
            try:m["perLevel"]=homes_per_level(b,config)
            except (PlanError,GEOSException):continue
            m["approximate"]=False
            if best and best[0][0] and config["form"]!="joined" and m["perLevel"]*config["count"]*len(rows)<best[0][2]:continue
        data=allocate(rows,shape,reference,source,config,m,query)
        if not data:continue
        if residential and config["automatic"] and data["metrics"]["missing"]:
            split=payload.get("divide",True) or source=="drawn"
            per_floor=m["perLevel"]*config["parking"]
            feasible=(min(row["served"] for row in rows) if split else b["served"]/len(rows))
            count=max(1,min(config["count"],math.floor((feasible+1e-8)/per_floor)))
            if count!=config["count"]:
                config={**config,"count":count}
                m=dimension(config,math.dist(*b["path"])/1000,b["depth"]/1000,payload.get("gap",6))
                try:m.update(perLevel=homes_per_level(b,config),approximate=False)
                except (PlanError,GEOSException):continue
                data=allocate(rows,shape,reference,source,config,m,query)
                if not data:continue
        measures=data["metrics"]
        complete=not measures["missing"]
        linked=prefer_link and b.get("linked",False)
        rank=(complete,linked if config["form"]=="joined" else False,
              measures["units"]-measures["missing"]/max(.01,config["parking"]),
              measures["base"],linked,config["count"],score)
        if not best or rank>best[0]:best=rank,rows,config,m,data
        if not residential and complete:break
    if not best:return None
    _,rows,config,m,data=best
    if payload.get("unitCounts") is not None:
        data=allocate(rows,shape,reference,source,config,m,payload)
        if not data:return None
    for row in rows:
        row["setback"]=wire(footprint(row).buffer(m["clearance"],join_style=2))
        row.pop("cell",None)
        row.pop("served",None)
        row.pop("linked",None)
    return dict(buildings=rows,**data)

def sites(payload):
    kind=choice(payload.get("kind"),("house","complex"))
    street=choice(payload.get("mode"),("road","area"))=="road"
    divide=payload.get("divide",True)
    if type(divide) is not bool: raise PlanError("Teilung prüfen.")
    opts=dict(divide=divide,side=choice(payload.get("side","both"),("left","right","both")),
              aisle=number(payload.get("aisle",7),2,40,"Straßenbreite"))
    gap=number(payload.get("gap",6),2,50,"Gebäudeabstand")
    coords=points(payload.get("points"),2 if street else 3)
    shape=LineString(coords) if street else Polygon(coords)
    if not shape.is_valid or not shape.is_simple or shape.length>2800 or shape.length<8:
        raise PlanError("Einfache Fläche oder Straßenlinie ohne Kreuzungen wählen.")
    r=rules(payload)
    opts["target"]=r["buildingCount"]
    reference,source=street_reference(payload,shape,street)
    angle=0 if street else axes(shape)
    dims=[(11,9),(9,8),(13,10)] if kind=="house" else [(32,12),(24,11),(42,14)]
    angles=[angle]
    if not street:
        # Long street edges often differ from the bounding rectangle axes.
        edges=sorted(zip(coords,coords[1:]+coords[:1]),key=lambda e:-math.dist(*e))
        for (x,y),(X,Y) in edges:
            t=math.atan2(Y-y,X-x)
            if all(abs(math.sin(2*(t-other)))>.065 for other in angles):
                angles.append(t)
            if len(angles)>=3: break
        angles=[t+delta for t in angles for delta in (0,math.pi/2)]
    variants=[]
    try:
        for i,(l,d) in enumerate(dims):
            label=["Standard","Kompakt","Großzügig"][i]
            if payload.get("variant") and label!=payload["variant"]:continue
            if payload.get("unitCounts") is not None and not opts.get("target"):
                counts=payload["unitCounts"]
                if not isinstance(counts,list) or not 1<=len(counts)<=LIMIT:raise PlanError("Wohnungszahl erneut berechnen.")
                opts["target"]=len(counts)
            ranked=layouts(shape,street,angles,l,d,r,gap,opts,payload,reference,source)
            result=solve(ranked,shape,reference,source,payload)
            # When a tower wins on floor area, also evaluate two balanced
            # parcels. Standard favours more occupied frontage if the loss
            # in served homes is small. Keep the high-yield large variant.
            if (i==0 and kind=="complex" and not street and not opts["target"] and
                    r["form"]!="joined" and result and len(result["buildings"])==1 and
                    shape.area>3*result["metrics"]["base"] and not payload.get("unitCounts")):
                pair=layouts(shape,street,angles,l,d,r,gap,{**opts,"target":2},payload,reference,source)
                spread=solve(pair,shape,reference,source,payload)
                if spread:
                    first,second=result["metrics"],spread["metrics"]
                    if (not second["missing"] and second["base"]>first["base"]*1.25
                            and (first["missing"] or second["units"]>=first["units"]*.88)):
                        result=spread
            if result:variants.append(dict(label=label,**result))
    except GEOSException as exc:
        raise PlanError("Gebietskontur vereinfachen.") from exc
    if not variants and opts["target"]:raise PlanError("Gewünschte Gebäudezahl passt nicht. Anzahl, Parken oder Geschosse ändern.")
    if not variants and r["garageMode"]=="prefer":raise PlanError("Keine passende Tiefgarage mit Zufahrt. Fläche oder Teilung ändern.")
    if not variants: raise PlanError("Kein Gebäude passt. Fläche, Höhen, Dichte und Abstände prüfen.")
    return variants
