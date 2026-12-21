"""Street-facing site allocation for the preliminary design, in local metres."""
import json
import math
import os
import time
from functools import lru_cache
from urllib.request import urlopen
from urllib.parse import urlencode
from shapely import Polygon, LineString, Point, box, affinity, unary_union, make_valid
from shapely.geometry.polygon import orient
from shapely.ops import nearest_points
from .geometry import pieces
from .schema import number, PlanError, OUTER_WALL

@lru_cache(maxsize=64)
def streets(bounds,minute):
    # Fixed service URL only. No project names or parcel vertices go to WFS.
    base=os.getenv("VECTOPLAN_STREETS_WFS")
    if not base:
        # Docker Compose exposes the same dashboard internally on 5109.
        # Avoid a loop through the Windows host for a production worker.
        base=("http://bigdata-vectoplan-dashboard:5109" if os.path.exists("/.dockerenv")
              else "http://localhost:8109")+"/geoserver/public/wfs"
    params=dict(service="WFS",version="2.0.0",request="GetFeature",typeNames="public:strassendaten",
                outputFormat="application/json",srsName="CRS:84",count=300,bbox=",".join(map(str,bounds))+",CRS:84")
    with urlopen(base+"?"+urlencode(params),timeout=2.2) as response:
        features=json.loads(response.read(2000000))["features"]
    paths=[]
    for f in features:
        geom=f.get("geometry") or {}
        coords=geom.get("coordinates",[])
        if geom.get("type")=="LineString": paths.append(coords)
        elif geom.get("type")=="MultiLineString": paths.extend(coords)
    return paths

def street_reference(payload,shape,road):
    if road: return shape,"drawn"
    loc=payload.get("location")
    if not loc:return None,"boundary"
    try:
        lon,lat=loc
        lon=number(lon,-180,180,"Längengrad")
        lat=number(lat,-85,85,"Breitengrad")
        sx,sy=111320*math.cos(math.radians(lat)),111132
        # A project may use the editor's periodic earth grid. Match its
        # exact scale instead of applying the latitude correction twice.
        if payload.get("metresPerDegree"):
            east,north=payload["metresPerDegree"]
            sx=number(east,9000,200000,"Projektraster Ost")
            sy=number(north,9000,200000,"Projektraster Nord")
        a,b,c,d=shape.bounds
        bbox=tuple(round(t,6) for t in (lon+(a-45)/sx,lat+(b-45)/sy,lon+(c+45)/sx,lat+(d+45)/sy))
        paths=streets(bbox,int(time.monotonic()/90))
        near=[]
        for path in paths:
            if len(path)<2:continue
            line=LineString([((p[0]-lon)*sx,(p[1]-lat)*sy) for p in path])
            if line.is_valid and line.distance(shape.boundary)<40:near.append(line)
        if near:return unary_union(near),"wfs"
    except (OSError,ValueError,TypeError,KeyError,IndexError,ArithmeticError,AttributeError):
        pass
    return None,"boundary"

def ring(p):
    return [[round(x*1000),round(y*1000)] for x,y in list(p.exterior.coords)[:-1]]

def frontage(parcel,roads,boundary):
    """Only edges shared with the public outline or facing a drawn road.
    The local outer ring is CCW. Its left normal points into the parcel.
    """
    coords=list(orient(parcel).exterior.coords)
    candidates=[]
    for a,b in zip(coords,coords[1:]):
        if math.dist(a,b)<2.5:continue
        edge=LineString([a,b])
        if boundary is not None and not boundary.covers(edge):continue
        distance=0 if roads is None else sum(edge.interpolate(i,normalized=True).distance(roads)
                                             for i in (.15,.5,.85))/3
        if roads is not None:
            if distance>35:continue
            # A road beyond the back of this lot cannot serve its front
            # through another home. Require an outward connection.
            centre=edge.centroid
            near=nearest_points(centre,roads)[1]
            inward=((b[0]-a[0])*(near.y-centre.y)-(b[1]-a[1])*(near.x-centre.x))/edge.length
            if inward>1-.25*centre.distance(near):continue
        candidates.append((distance,edge))
    if not candidates:return []
    limit=min(d for d,_ in candidates)+5
    return [edge for d,edge in sorted(candidates,key=lambda v:v[0]-.12*min(v[1].length,35)) if d<=limit]

def frames(edges,axis,width):
    """The driveway adapts to a skew boundary. Bays stay on the building grid."""
    for edge in edges:
        a,b=edge.coords
        direction=math.atan2(b[1]-a[1],b[0]-a[0])
        angle=axis+round((direction-axis)/(math.pi/2))*(math.pi/2)
        c,s=math.cos(angle),math.sin(angle)
        length=(b[0]-a[0])*c+(b[1]-a[1])*s
        if length<width:continue
        gradient=((b[1]-a[1])*c-(b[0]-a[0])*s)/length
        def point(u,v):
            return a[0]+u*c-v*s,a[1]+u*s+v*c
        def module(x,y,w,d):
            return Polygon([point(x,y),point(x+w,y),point(x+w,y+d),point(x,y+d)])
        def link(x,w,run):
            h=max(x*gradient,(x+w)*gradient)+run
            # Keep the wedge between a long parking aisle and an oblique
            # frontage green. Only one end needs a full-width connection.
            if w>2*run and run>=6 and abs(gradient)*w>.15:
                start=x if gradient<0 else x+w-run
                end=start+run
                apron=[point(start,start*gradient),point(end,end*gradient)]
                if gradient>0:apron=[point(x,h-run),point(start,h-run)]+apron
                else:apron.extend([point(end,h-run),point(x+w,h-run)])
            else:apron=[point(x,x*gradient),point(x+w,(x+w)*gradient)]
            approach=Polygon([*apron,point(x+w,h),point(x,h)])
            return approach,h
        yield length,module,link

def offsets(length,w,spacing=1.):
    # Interleave both corners before moving toward the middle.
    span=length-w
    if span<0:return
    steps=min(25,math.ceil(span/(2*spacing)))
    for i in range(steps):
        yield i*spacing
        yield span-i*spacing
    yield span/2

def house_access(parcel,blocks,edges,axis,r,needed,limit):
    """Direct bays with a common street apron, also for individual homes."""
    if not needed:return []
    w,d=r["bayWidth"],r["bayDepth"]
    allowed=parcel.buffer(.001)
    single=None
    for count in range(min(needed,6),0,-1):
        for length,module,link in frames(edges,axis,count*w):
            for x in offsets(length,count*w,.6):
                approach,h=link(x,count*w,.55)
                full=module(x,h,count*w,d)
                if approach.area+full.area>limit or blocks.intersects(full) or blocks.intersects(approach):continue
                if not allowed.covers(approach) or not allowed.covers(full):continue
                if needed==2 and count==1:
                    if single is None:single=(approach,full)
                    elif not any(a.intersects(b) for a in single for b in (approach,full)):
                        if sum(p.area for p in single)+approach.area+full.area<=limit:
                            n=math.floor(2*r["garages"]+.5)
                            return [("drive",single[0]),("garage" if n else "parking",single[1]),
                                    ("drive",approach),("garage" if n==2 else "parking",full)]
                    continue
                n=math.floor(count*r["garages"]+.5)
                return [("drive",approach)]+[("garage" if j<n else "parking",module(x+j*w,h,w,d)) for j in range(count)]
    return [("drive",single[0]),("parking",single[1])] if single else []

def access(site,blocks,edges,axis,r,needed,limit):
    """Compare corner ramps and continuous rows with a street connection."""
    allowed=site.buffer(.002)
    def fits(foot):
        return allowed.covers(foot) and not blocks.intersects(foot)
    def ramp_at_corner():
        w=r["rampWidth"]
        run=r["drop"]*100/r["slope"]
        best=None
        for length,module,link in frames(edges[:6],axis,w):
            for x in offsets(length,w,.8):
                edge_gap=min(x,length-x-w)
                if best and edge_gap>best[0]:break
                drive,h=link(x,w,r["apron"])
                if not fits(drive):continue
                for direction in (0,1,-1):
                    if direction==0:
                        lead=drive
                        incline=module(x,h,w,run)
                    else:
                        lead=drive.union(module(x,h,w,w))
                        piece=module(x+w if direction>0 else x-run,h,run,w)
                        order=[3,0,1,2] if direction>0 else [1,2,3,0]
                        incline=Polygon([piece.exterior.coords[i] for i in order])
                    if lead.area+incline.area>limit or not fits(lead) or not fits(incline):continue
                    cost=edge_gap+.07*lead.area+.6*abs(direction)
                    if best is None or cost<best[0]:best=cost,lead,incline
                    break
        return [("drive",best[1]),("ramp",best[2])] if best else []
    def single_row():
        w,d=r["bayWidth"],r["bayDepth"]
        lane=r["lane"]
        best=None
        for length,module,link in frames(edges[:6],axis,w):
            if best and (length<(best[0]+1)*w-.001 or best[0]>=needed):continue
            # Grow the parking row inward from a corner and keep all front
            # edges collinear, even for an oblique street boundary.
            for x in offsets(length,w,w):
                if best and best[0]>=needed:break
                for step in (1,-1):
                    for n in range(1+best[0] if best else 1,min(needed,120)+1):
                        start=x if step==1 else x-(n-1)*w
                        if start<-.001 or start+n*w>length+.001:break
                        drive,h=link(start,n*w,lane)
                        if drive.area+n*w*d>limit:break
                        strip=module(start,h,n*w,d)
                        if not fits(drive) or not fits(strip):break
                        best=n,drive,strip
        if not best:return []
        n=math.floor(best[0]*r["garages"]+.5)
        a,b,c,d=list(best[2].exterior.coords)[:4]
        def bay(i):
            offset=[(b[k]-a[k])/best[0] for k in (0,1)]
            def at(p,j):return (p[0]+j*offset[0],p[1]+j*offset[1])
            return Polygon([at(a,i),at(a,i+1),at(d,i+1),at(d,i)])
        return [("drive",best[1])]+[("garage" if i<n else "parking",bay(i)) for i in range(best[0])]
    def courtyard():
        # Cars face a single aisle perpendicular to the street. Test a whole
        # module before subdividing it into bays, including the street apron.
        w,d,lane=r["bayWidth"],r["bayDepth"],r["lane"]
        span=lane+2*d
        best=None
        for length,module,link in frames(edges[:6],axis,span):
            for x in offsets(length,span,1.5):
                if best and best[0]==needed:break
                _,h=link(x,span,.15)
                _,base=link(x+d,lane,0)
                lo,hi=0,min(60,math.ceil(needed/2))
                while lo<hi:
                    rows=(lo+hi+1)//2
                    drive,_=link(x+d,lane,h-base+rows*w)
                    if (drive.area+min(needed,2*rows)*d*w<=limit and fits(drive)
                            and fits(module(x,h,span,rows*w))):
                        lo=rows
                    else:
                        hi=rows-1
                n=min(needed,2*lo)
                if n and (not best or n>best[0]):
                    drive,_=link(x+d,lane,h-base+lo*w)
                    bays=[module(x+(d+lane)*(i%2),h+(i//2)*w,d,w) for i in range(n)]
                    best=n,drive,bays
        if not best:return single_row()
        n,drive,bays=best
        garages=math.floor(n*r["garages"]+.5)
        return [("drive",drive)]+[("garage" if i>=n-garages else "parking",bay) for i,bay in enumerate(bays)]
    scan=courtyard if r["parkingLayout"]=="court" else single_row
    if not needed:return [],0
    prefer=r["garageMode"]=="prefer"
    ground=[] if prefer else scan()
    if r["garageMode"]=="off" or len(ground)-1>=needed:return ground,0
    scan_without=ground
    ramp=ramp_at_corner()
    if not ramp:return ([],0) if prefer else (ground,0)
    footprint=unary_union([p for _,p in ramp])
    # Reserve the sloping deck and approach before allocating surface parking.
    keep=blocks
    blocks=unary_union([blocks,footprint])
    limit-=footprint.area
    ground=[] if prefer else scan()
    remaining=needed-max(0,len(ground)-1)
    # A schematic underground footprint continuous with the ramp toe. Count
    # only additional sealed ground, never the portion under a building twice.
    solids=unary_union([keep,footprint]+[p for _,p in ground])
    target=remaining*r["grossSpace"]/r["basements"]
    coords=list(ramp[-1][1].exterior.coords)
    toe=LineString(coords[2:4]).centroid
    # Try a compact garage near the entrance and a long deck under the
    # buildings. Underbuilding an already occupied footprint costs no extra
    # sealed land. Retain the smaller viable envelope for the same capacity.
    local=affinity.rotate(keep,-axis,origin=toe,use_radians=True)
    a,b,c,d=local.bounds
    tx,ty=toe.coords[0]
    bounds=(min(a,tx-2),min(b,ty-2),max(c,tx+2),max(d,ty+2))
    diagonal=math.hypot(site.bounds[2]-site.bounds[0],site.bounds[3]-site.bounds[1])
    plate=None
    capacity=0
    for elongated in (False,True):
        lo,hi=0,diagonal
        for _ in range(16):
            t=(lo+hi)/2
            if elongated:
                x,y,X,Y=bounds
                extent=max(X-x,Y-y)/2
                k=min(1,t/extent)
                margin=max(0,t-extent)
                rect=box(tx+(x-tx)*k-margin,ty+(y-ty)*k-margin,
                         tx+(X-tx)*k+margin,ty+(Y-ty)*k+margin)
            else:rect=box(tx-t,ty-t,tx+t,ty+t)
            trial=affinity.rotate(rect,axis,origin=toe,use_radians=True)
            q=next((v for v in pieces(site.intersection(trial)) if v.covers(toe)),None)
            if q is None or solids.union(q).area>keep.area+limit+footprint.area-.005:hi=t;continue
            usable=q.area-footprint.intersection(q).area
            count=min(remaining,int(usable*r["basements"]/r["grossSpace"]))
            if count>capacity or (count==capacity and plate is not None and q.area<plate.area):
                plate,capacity=q,count
            if usable<target:lo=t
            else:hi=t
        if capacity==remaining:break
    if capacity<1 or capacity+len(ground)<=len(scan_without):return scan_without,0
    return ground+ramp+[("underground",plate)],capacity

def axis_of(row):
    a,b=row["path"]
    return math.atan2(b[1]-a[1],b[0]-a[0])

def footprint(row):
    return Polygon([(x/1000,y/1000) for x,y in row["ring"]]).buffer(OUTER_WALL/2,join_style=2)

def orient_house(row,face,blocks,r,gap):
    """Leave a forecourt when the street side is too shallow for a bay."""
    axis=axis_of(row)
    shell=row["cell"]
    for edge in face:
        a,b=edge.coords
        direction=math.atan2(b[1]-a[1],b[0]-a[0])
        angle=axis+round((direction-axis)/(math.pi/2))*(math.pi/2)
        dx,dy=-math.sin(angle),math.cos(angle)
        depth=min((x-a[0])*dx+(y-a[1])*dy for x,y in blocks.exterior.coords)
        shift=r["bayDepth"]+.65-depth
        if shift<=0 or shift>5:continue
        for delta in (shift,shift*.75,shift*.5):
            move=[round(1000*delta*x) for x in (dx,dy)]
            moved=affinity.translate(blocks,xoff=move[0]/1000,yoff=move[1]/1000)
            if not shell.covers(moved) or moved.distance(shell.boundary)<gap+.001:continue
            for key in ("path","ring"):
                row[key]=[[p[0]+move[0],p[1]+move[1]] for p in row[key]]
            return

def connected(rows,shape,roads,source,r,m,payload):
    # A cadastral division is not a road. With no geodata only the original
    # outside boundary can stand in for the street, never an internal lot edge.
    split=payload.get("divide",True) or source=="drawn"
    house=payload["kind"]=="house"
    if not split and not house:return rows
    boundary=None if source=="drawn" else shape.boundary.buffer(.003)
    keep=[]
    free=[]
    for row in rows:
        site=row["cell"]
        edges=frontage(site,roads,boundary)
        if not edges:
            free.append(site)
            continue
        if house and r["parking"]>0:
            orient_house(row,edges,footprint(row),r,max(m["clearance"],payload.get("gap",6)/2))
        keep.append(row)
    # Share landlocked cells with adjoining, accessible lots as garden space.
    for cell in free:
        if not keep:break
        row=max(keep,key=lambda b:b["cell"].intersection(cell).length)
        joined=row["cell"].union(cell)
        if joined.geom_type=="Polygon" and not joined.interiors and len(joined.exterior.coords)<=257:
            row["cell"]=joined
            if row["lot"]:row["lot"]=ring(joined)
    return keep

def allocate(buildings,shape,street,street_source,r,m,payload):
    # Split lots are checked separately. For an undivided study the whole
    # marked parcel is the denominator and the parking supply is shared.
    footprints=[footprint(b) for b in buildings]
    boundary=None if street_source=="drawn" else shape.boundary.buffer(.003)
    totals=dict(area=0,base=0,sealed=0,green=0,parking=0,garage=0,underground=0,required=0,missing=0,units=0)
    zones=[]
    supplied=payload.get("unitCounts")
    residential=payload["kind"]=="complex"
    if supplied is not None and (not isinstance(supplied,list) or len(supplied)!=len(buildings)):raise PlanError("Wohnungszahl erneut berechnen.")
    split=payload.get("divide",True) or payload["mode"]=="road"
    groups=[[i] for i in range(len(buildings))] if split else [list(range(len(buildings)))]
    for ids in groups:
        parcel=buildings[ids[0]]["cell"] if split else shape
        blocks=unary_union([footprints[i] for i in ids])
        if parcel.area+.05<m["required"]*len(ids) or not parcel.buffer(.003).covers(blocks):return None
        if blocks.distance(parcel.boundary)+.003<m["clearance"]:return None
        homes=sum(number(supplied[i],1,5000,"Einheiten",True) if supplied is not None else
                  (m["perLevel"]*r["count"] if residential else 1) for i in ids)
        need=math.ceil(homes*r["parking"])
        limit=min(r["grz2"],1-r["green"])*parcel.area-blocks.area
        if residential:
            edges=frontage(parcel,street,boundary)
            if not edges and need:return None
            extra,tg=access(parcel,blocks,edges,axis_of(buildings[ids[0]]),r,need,limit)
            if r["garageMode"]=="prefer" and need and not tg:return None
        else:
            extra,tg=[],0
            remaining=need
            for j,i in enumerate(ids):
                b=buildings[i]
                target=math.ceil(remaining/(len(ids)-j))
                edges=frontage(b["cell"],street,boundary)
                drive=house_access(b["cell"],footprints[i],edges,axis_of(b),r,target,limit)
                extra.extend(drive)
                remaining-=sum(kind!="drive" for kind,_ in drive)
                limit-=sum(p.area for _,p in drive)
            limit=min(r["grz2"],1-r["green"])*parcel.area-blocks.area
        sealed=unary_union([blocks]+[p for _,p in extra])
        if sealed.area>blocks.area+limit+.02:return None
        ground=unary_union([blocks]+[p for k,p in extra if k!="underground"])
        green=parcel.difference(ground)
        for k,p in extra:
            zones.append(dict(type=k,ring=ring(p)))
        # Retain holes so surfaces do not cover the built portions of the lot.
        for p in pieces(green):
            if p.area>.01:
                zones.append(dict(type="green",ring=ring(p),holes=[ring(Polygon(h)) for h in p.interiors]))
        spots=sum(k=="parking" for k,_ in extra)
        garages=sum(k=="garage" for k,_ in extra)
        for k,n in dict(area=parcel.area,base=blocks.area,sealed=sealed.area,green=green.area,
                required=need,parking=spots,garage=garages,underground=tg,units=homes,
                missing=max(0,need-spots-garages-tg)).items():totals[k]+=n
        buildings[ids[0]]["served"]=spots+garages+tg
        buildings[ids[0]]["ratios"]=[round(x/parcel.area,4) for x in
            (blocks.area,sealed.area,blocks.area*r["count"],m["volume"]*len(ids))]
    area=totals["area"]
    totals.update(grz=totals["base"]/area,grz2=totals["sealed"]/area,gfz=totals["base"]*r["count"]/area,
                  bmz=m["volume"]*len(buildings)/area,street=street_source,estimated=supplied is None and residential and m.get("approximate",True),floors=r["count"],
                  **{k:m[k] for k in ("H","wall","roof","ridge","clearance","eaveClearance")})
    return dict(zones=zones,rules=r,metrics={k:round(v,4) if type(v) is float else v for k,v in totals.items()})
