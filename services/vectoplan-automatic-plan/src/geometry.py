"""Parametric circulation spines, landings and facade-facing divisions."""
import math
from shapely import difference, intersection, union, Polygon, LineString, Point, affinity, box, get_parts, line_merge
from shapely.geometry.polygon import orient
from shapely.ops import split
from .schema import PlanError

def masonry_axis(x, options, thickness=240):
    """Station in metres from the exterior axis to a separating wall axis."""
    if options["construction"] != "masonry":
        return x
    # Lay out the pier to the near face. The overall pier is n * 125 - 10
    # millimetres. Neither half-wall belongs in the rounding error.
    delta = (options["wall"] - thickness) / 2 + 10
    return (round((1000*x + delta)/125)*125 - delta)/1000


def masonry_opening(width, options):
    if options["construction"] != "masonry":
        return width
    return 125*round((width-10)/125) + 10


def pair(v):
    return [round(x*1000,3) for x in v]

def ring(poly):
    return [pair(v) for v in list(orient(poly).exterior.coords)[:-1]]

def shape(poly):
    return {"points":ring(poly),"holes":[[pair(v) for v in list(h.coords)[:-1]] for h in poly.interiors]}

def pieces(g):
    return [p for p in get_parts(g) if p.geom_type=="Polygon" and p.area>.00001]

def lines(g):
    return [p for p in get_parts(g) if p.geom_type=="LineString" and p.length>.0001]

def common(a,b):
    # Both boundary sets come from the same overlay. Tolerate sub-mm GEOS roundoff.
    return lines(line_merge(a.boundary.intersection(b.boundary.buffer(.00002))))

def axes(poly):
    pts=list(poly.minimum_rotated_rectangle.exterior.coords)
    a,b=max(zip(pts,pts[1:]),key=lambda v:math.dist(*v))
    return math.atan2(b[1]-a[1],b[0]-a[0])

def direction(path,s):
    a=path.interpolate(max(0,s-.04))
    b=path.interpolate(min(path.length,s+.04))
    return math.atan2(b.y-a.y,b.x-a.x)

def point(center,t,x,y):
    return (center.x+x*math.cos(t)-y*math.sin(t),center.y+x*math.sin(t)+y*math.cos(t))

def rect(center,t,x,y,w,d):
    return Polygon([point(center,t,i,j) for i,j in [(x,y),(x+w,y),(x+w,y+d),(x,y+d)]])

def spine(poly,path,p,mode):
    if path is None:
        t=axes(poly)
        center=poly.centroid
        if not poly.contains(center):
            center=poly.representative_point()
        cut=LineString([point(center,t,-1600,0),point(center,t,1600,0)])
        path=max(lines(cut.intersection(poly)),key=lambda l:l.length)
    depth=p["depth"]/1000 or poly.area/path.length
    if mode!="center":
        offset=depth/2-p["hall"]/2000+.002
        if offset<.1:
            raise PlanError("Zu wenig Platz für den Seitenflur.")
        path=path.offset_curve(offset*(1 if mode in ("left","gallery") else -1),join_style=2)
        if path.geom_type!="LineString" or path.length<1:
            raise PlanError("Seitenflur folgt dem Umriss nicht.")
    start,end=path.interpolate(0),path.interpolate(path.length)
    coords=list(path.coords)
    extended=LineString([point(start,direction(path,0),-1000,0),*coords,point(end,direction(path,path.length),1000,0)])
    clipped=max(lines(extended.intersection(poly)),key=lambda g:g.length,default=None)
    if not clipped or clipped.length<3 or not clipped.is_simple:
        raise PlanError("Keine durchgehende Flurachse gefunden.")
    hall=clipped.buffer(p["hall"]/2000,cap_style=3,join_style=2).intersection(poly)
    if hall.geom_type!="Polygon" or hall.interiors:
        raise PlanError("Der Flur ist unterbrochen.")
    return clipped,hall

def cores(poly,path,hall,p,n,shift):
    lifts=p["lifts"]
    if lifts<0:
        average=sum(a*b/100 for a,b in p["mix"]) or p["target"]
        demand=poly.area*.8/average*p["count"]*p["occupancy"]
        lifts=min(12,max(n,math.ceil(demand/95))) if p["count"]>1 else 0
    if n==0:
        return []
    result=[]
    for i in range(n):
        pos=p["pins"][i]/100 if p["pins"] else (i+.5+shift)/n
        center=pos*path.length
        count=lifts//n+int(i<lifts%n)
        w=4.6+count*2.15
        half=p["hall"]/2000
        # Candidates are fixed-size rectangles tangent to a straight section.
        for ds in ([0] if p["pins"] else [0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6,-8,8,-11,11]):
            s=center+ds
            if s<w/2+.1 or s>path.length-w/2-.1:
                continue
            t=direction(path,s)
            origin=path.interpolate(s)
            for sign in ([1,-1] if shift>=0 else [-1,1]):
                block=rect(origin,t,-w/2,sign*half,w,sign*2.35)
                if (not poly.buffer(.00001).covers(block) or block.intersection(hall).area>.0001
                        or any(block.distance(c["area"])<1 for c in result)):
                    continue
                if sum(l.length for l in common(block,hall))<w-.001:
                    continue
                # Width of the shaft group is deducted exactly once.
                stair=rect(origin,t,-w/2,sign*half,4.6,sign*2.35)
                shafts=[rect(origin,t,-w/2+4.6+j*2.15,sign*half,2.15,sign*2.35) for j in range(count)]
                result.append(dict(area=block,stairs=stair,shafts=shafts,s=s,side=sign,
                                   origin=origin,angle=t,width=w))
                break
            else:
                continue
            break
        else:
            raise PlanError("Kein Platz für die Kerne. Position ändern oder Gebäude verbreitern.")
    return result

def trim_ends(poly,path,hall,units,blocks,p):
    """Return dead corridor ends to the adjoining units, keeping a door landing.

    Only a straight terminal bay may be reclaimed. Never trim past a turn,
    another unit or the stair/lift frontage. Divide a two-sided bay at its
    centreline so that each apartment gets a rectangular extension.
    """
    half=p["hall"]/2000
    side=any(s.length>2*half+.15 for s in common(hall,poly))
    fixed=p["entry"]
    if fixed=="auto" and not side:
        # Keep one complete path to an exterior door for a central corridor.
        stations=[b["s"] for b in blocks] or [path.length/2]
        fixed="start" if min(stations)<=path.length-max(stations) else "end"
    coords=list(path.simplify(.0001).coords)
    for name,start,towards in (("start",coords[0],coords[1]),("end",coords[-1],coords[-2])):
        if name==fixed:
            continue
        t=math.atan2(towards[1]-start[1],towards[0]-start[0])
        origin=Point(start)
        # Keep sufficient straight frontage next to every corner and core.
        reach=min(math.dist(start,towards)-half-.35,path.length*.47)
        for block in blocks:
            s=block["s"] if name=="start" else path.length-block["s"]
            reach=min(reach,s-block["width"]/2-.2)
        if reach<1:
            continue
        def strip(a,b,w):
            return rect(origin,t,-.03,a,w+.03,b-a)
        sides=[]
        terminal=reach
        for sign in (-1,1):
            # Probe just across the wall, then follow that same apartment's
            # frontage along the spine to its first interruption.
            probe=LineString([point(origin,t,x,sign*(half+.01)) for x in (.05,reach+1.85)])
            if not poly.contains(Point(probe.coords[0])):
                continue
            match=next((i for i,g in enumerate(units) if g.covers(Point(probe.coords[0]))),None)
            if match is None:
                reach=0
                break
            runs=lines(probe.intersection(units[match]))
            reach=min(reach,max((s.length+.05 for s in runs if s.distance(Point(probe.coords[0]))<.001),default=0))
            sides.append((sign,match))
        # A single apartment can take the entire end cap. The new transverse
        # wall hosts its door, saving a further door bay along the facade.
        # Two opposing apartments still need side-by-side door landings.
        if len(sides)==1 and half>=.7:
            reach=min(terminal,reach-.25)
        else:
            reach-=1.65
        if not sides or reach<.45:
            continue
        # Intersections are local to the end cap. The unrelated side of an
        # adjacent wing must never be subtracted as a second island.
        candidate=units.copy()
        remaining=hall
        for sign,index in sides:
            margin=half+.015
            lo,hi=(-margin,margin) if len(sides)==1 else (min(0,sign*margin),max(0,sign*margin))
            mask=strip(lo,hi,reach)
            tail=intersection(hall,mask,grid_size=.000001)
            if tail.geom_type!="Polygon" or tail.area<.3:
                break
            expanded=union(candidate[index],tail,grid_size=.000001)
            if expanded.geom_type!="Polygon" or len(expanded.interiors)>len(candidate[index].interiors):
                break
            candidate[index]=expanded
            remaining=difference(remaining,mask,grid_size=.000001)
        else:
            if remaining.geom_type!="Polygon" or remaining.is_empty or remaining.interiors:
                continue
            if not any(s.length>=1.12 for s in common(remaining,poly)):
                continue
            if any(max((math.dist(a,b) for s in common(candidate[i],remaining)
                        for a,b in zip(s.coords,list(s.coords)[1:])),default=0)<1.22 for _,i in sides):
                continue
            hall,units=remaining,candidate
    return hall,units

def split_units(poly,hall,area,goals,p):
    # Bisect along the long axis in local coordinates. Try the orthogonal
    # axis at elbows. Each child must retain an entrance and a facade.
    if len(goals)<2 and area.area*.88>p["max"] and area.area*.88>=2*p["min"]:
        goals=[p["target"]]*2
    if len(goals)<2 or area.area<2*p["min"]*.99:
        return [area]
    k=len(goals)//2
    ideal=sum(goals[:k])/sum(goals)
    angle=axes(area)
    # A bounding rectangle may be diagonal to both wings. In that case
    # a cut normal to the dominant facade keeps units facing the hall.
    pts=list(area.exterior.simplify(.001).coords)
    a0,b0=max(zip(pts,pts[1:]),key=lambda v:math.dist(*v))
    edge=math.atan2(b0[1]-a0[1],b0[0]-a0[0])
    angles=[angle,angle+math.pi/2]
    if abs(math.sin(edge-angle))>.001:
        angles.insert(0,edge)
    for t in angles:
        rot=affinity.rotate(area,-t,origin=(0,0),use_radians=True)
        a,b,c,d=rot.bounds
        # A length fraction is an area fraction only in a rectangular wing.
        # Locate the area quantile for an elbow or a recess next to a core.
        frac=ideal
        if rot.area<(c-a)*(d-b)*.995:
            lo,hi=a,c
            for _ in range(9):
                mid=(lo+hi)/2
                if rot.intersection(box(a-1,b-1,mid,d+1)).area<ideal*rot.area:
                    lo=mid
                else:
                    hi=mid
            frac=((lo+hi)/2-a)/(c-a)
        for frac in dict.fromkeys((frac,ideal,.5,.37,.63)):
            x=a+(c-a)*frac
            if p["construction"]=="masonry":
                start=min(px*math.cos(t)+py*math.sin(t) for px,py in poly.exterior.coords)
                x=start+masonry_axis(x-start,p)
            cut=affinity.rotate(LineString([(x,b-1),(x,d+1)]),t,origin=(0,0),use_radians=True)
            halves=pieces(split(area,cut))
            if len(halves)!=2:
                continue
            if any(h.area<p["min"]*.90 or h.buffer(-.85).is_empty or
                   (h.area<=p["max"]*1.35 and h.length**2>16*h.area*2.6) or
                   max((l.length for l in common(h,hall)),default=0)<1.25 or
                   max((l.length for l in common(h,poly)),default=0)<1.45 for h in halves):
                continue
            halves.sort(key=lambda g:g.centroid.x*math.cos(t)+g.centroid.y*math.sin(t))
            return split_units(poly,hall,halves[0],goals[:k],p)+split_units(poly,hall,halves[1],goals[k:],p)
    return [area]
