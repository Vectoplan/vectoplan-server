"""Short, independent residential landings in the actual swept footprint."""
import math
from shapely import Point, LineString, difference, set_precision, unary_union
from shapely.ops import split
from .geometry import point, rect, pieces, lines, common, direction, axes, masonry_axis
from .schema import PlanError

def section(poly, axis, depth, station):
    origin = axis.interpolate(station)
    angle = direction(axis, station)
    cut = LineString([point(origin, angle, 0, y) for y in (-depth, depth)])
    span = min(lines(poly.intersection(cut)), key=origin.distance, default=None)
    if span is None or origin.distance(span) > .005 or abs(span.length-depth) > .04:
        return None
    return origin, angle

def bays(poly, axis, depth, n, minimum_pair, p):
    # Cut only the local wing. An infinite cut can cross a neighbouring wing.
    rest = poly
    start = 0
    targets=[axis.length*i/n for i in range(1,n)]
    corners={}
    # Split an elbow on its mitre and distribute the remaining bays per wing.
    coords=list(axis.simplify(.002).coords)
    if len(coords)>2 and n>=len(coords)-1:
        lengths=[math.dist(a,b) for a,b in zip(coords,coords[1:])]
        counts=[1]*len(lengths)
        for _ in range(n-len(counts)):
            k=max(range(len(lengths)),key=lambda i:lengths[i]/(counts[i]+.5))
            counts[k]+=1
        if min(d/k for d,k in zip(lengths,counts))>=10:
            targets=[]
            for j,(d,k) in enumerate(zip(lengths,counts)):
                base=sum(lengths[:j])
                if j:
                    t=direction(axis,base)
                    corners[base]=LineString([point(Point(coords[j]),t,0,v) for v in (-depth*1.6,depth*1.6)])
                    targets.append(base)
                targets.extend(base+d*u/k for u in range(1,k))
    for i,target in enumerate(targets,1):
        for offset in (0,-.6,.6,-1.5,1.5,-3,3,-4.5,4.5,-6,6):
            station = target+offset
            if not corners and len(coords)==2:
                station=masonry_axis(station,p)
            if station-start < 8 or axis.length-station < 8:
                continue
            edge = section(rest,axis,depth,station)
            if station in corners:
                cut=corners[station]
            elif edge:
                o,t=edge
                cut=LineString([point(o,t,0,y) for y in (-depth*.51,depth*.51)])
            else:
                continue
            parts=pieces(split(rest,cut))
            if len(parts)!=2:
                continue
            parts.sort(key=axis.interpolate(start+.1).distance)
            # A short corner wing may only need a two-home landing.
            minimum=min(.63*poly.area/n,minimum_pair) if corners else .63*poly.area/n
            if parts[0].area<minimum or parts[1].area<minimum*(n-i):
                continue
            yield parts[0],start,station
            start=station
            rest=parts[1]
            break
        else:
            raise PlanError("Kein geeigneter Trennschnitt zwischen zwei Eingängen.")
    yield rest,start,axis.length

def landing(bay, axis, depth, start, end, p, lifts, shift, side, requested):
    half=p["hall"]/2000
    ground_only=p['count']==1 and not lifts
    w=2.4 if ground_only else 4.6+lifts*2.0
    for ds in (0,.25,-.25,-1,1,-2,2,-3.5,3.5,-5,5,-7,7,-9,9):
        s=(start+end)/2+ds+shift
        if not ds and end-start>w+7.5:
            if start==0 and end<axis.length: s=max(start+w/2+4.25,s)
            if end==axis.length and start>0: s=min(end-w/2-4.25,s)
        if len(axis.coords)==2:
            # Slide the entire core. Keep the stair and lift dimensions fixed.
            s=masonry_axis(s-w/2,p,175)+w/2
        if not start+w/2+.5<s<end-w/2-.5:
            continue
        frame=section(bay,axis,depth,s)
        if not frame:
            continue
        o,t=frame
        for sign in (side,-side):
            center=Point(point(o,t,0,-sign*(depth/2-half)))
            def box(x,y,a,b):
                return rect(center,t,x,sign*y,a,sign*b)
            divider_x=masonry_axis(s,p)-s if len(axis.coords)==2 else 0
            if ground_only:
                # A shared entrance recess is enough for a pair of ground-floor homes.
                hall=set_precision(box(-w/2,-half-.02,w,2*half+.02).intersection(bay),.000001)
                if hall.geom_type!="Polygon" or max((l.length for l in common(hall,bay)),default=0)<w-.05:
                    continue
                divider=LineString([point(center,t,divider_x,sign*v) for v in (half-.01,depth)])
                free=difference(bay,hall,grid_size=.000001)
                if p["kind"]=="house" and free.geom_type=="Polygon":
                    return hall,[free],None
                rooms=pieces(split(free,divider))
                if len(rooms)==2 and all(r.area>=max(11,p["min"]*.7) and
                        max((l.length for l in common(r,hall)),default=0)>1.14 for r in rooms):
                    return hall,rooms,None
                continue
            core=box(-w/2,half,w,2.35)
            # Extra landing width at either end makes room for a third/fourth door.
            demand=(bay.area-core.area-w*2*half)*.88/p["target"]
            partitions=[1] if p["kind"]=="house" else [2]
            if depth>=6.8 and (requested in (3,4) or not requested and demand>=2.55):
                partitions.insert(0,3)
            if depth>=6.8 and (requested==4 or not requested and demand>=3.42):
                partitions.insert(0,4)
            for count in partitions:
                # Size each short return for the landing, rather than
                # widening both ends of all circulation zones.
                width=max(1.40,2*half)+(.15 if depth>=7.4 else 0)
                left=width if count>=3 else 0
                right=width if count>=4 else 0
                if len(axis.coords)==2 and p["construction"]=="masonry":
                    if left:left=s-w/2-masonry_axis(s-w/2-left,p,175)
                    if right:right=axis.length-masonry_axis(axis.length-s-w/2-right,p,175)-s-w/2
                hall=box(-w/2-left,-half,w+left+right,2*half)
                # A facade rounded to project millimetres need not be exactly
                # parallel to the brush. Test the core strictly but clip the
                # outside edge of the landing to that facade below.
                if core.difference(bay).area>.00003 or not bay.buffer(.002).covers(hall):
                    continue
                # Snap the entrance to the real facade even after mm rounding.
                hall=set_precision(box(-w/2-left,-half-.02,w+left+right,2*half+.02).intersection(bay),.000001)
                if hall.geom_type!="Polygon" or max((l.length for l in common(hall,bay)),default=0)<w-.05:
                    continue
                if left:
                    wings=[box(-w/2-left,-.01,left,half+2.36)]
                    if right: wings.append(box(w/2,-.01,right,half+2.36))
                    hall=unary_union([hall,*wings],grid_size=.000001)
                    if hall.geom_type!="Polygon" or hall.difference(bay).area>.00003: continue
                space=difference(bay,unary_union([core,hall],grid_size=.000001),grid_size=.000001)
                cuts=[((divider_x,half+2.35-.01),(divider_x,depth))] if count in (2,4) else []
                if left:
                    # Keep full-depth corners for the side apartments. The rear
                    # unit(s) take a share of the facade based on usable depth.
                    rear_depth=depth-2*half-2.35
                    span=(bay.area-core.area-hall.area)*(count-2)/count/rear_depth
                    for k,extra in [(-1,left),(1,right)]:
                        limit=(s-start if k<0 else end-s)-2.65
                        x=k*min(max(w/2+extra+.25,span/2),max(w/2+extra+.25,limit))
                        if len(axis.coords)==2:
                            x=masonry_axis(s+x,p)-s
                            if p["construction"]=="masonry" and k*x<w/2+extra+.25:
                                x+=k*.125
                        # Enter the cutter inside the core, then run along the
                        # true rear edge. An offset on the return creates a step.
                        cuts.append(((k*(w/2-.01),half+2.34),(k*w/2,half+2.35),(x,half+2.35),(x,depth)))
                rooms=pieces(space)
                for cut in cuts:
                    cutter=LineString([point(center,t,x,sign*y) for x,y in cut])
                    rooms=[r for room in rooms for r in pieces(split(room,cutter)) if r.area>.0001]
                if len(rooms)!=count or any(r.area<max(11,p["min"]*.7) or
                        max((l.length for l in common(r,hall)),default=0)<1.17 or r.buffer(-.85).is_empty for r in rooms):
                    continue
                # The requested density is a ceiling. Fewer, larger homes
                # at tight corners are preferable to undersized rear units.
                if count>2 and any(r.buffer(-p["inner"]/2000,join_style=2).difference(
                        bay.boundary.buffer(p["wall"]/2000)).area < p["min"] for r in rooms):
                    continue
                stairs=box(-w/2,half,4.6,2.35)
                shafts=[box(-w/2+4.6+j*2.0,half,2.0,2.35) for j in range(lifts)]
                return hall,rooms,dict(area=core,stairs=stairs,shafts=shafts,s=s,side=sign,
                    origin=center,angle=t,width=w)
    raise PlanError("Treppenhaus passt nicht an eine gerade Außenkante.")

def residential(poly,axis,p,n,shift,side,requested=0):
    if axis is None:
        t=axes(poly)
        cut=LineString([point(poly.centroid,t,x,0) for x in (-1600,1600)])
        axis=max(lines(poly.intersection(cut)),key=lambda l:l.length,default=None)
    if not axis:
        raise PlanError("Mittellinie fehlt.")
    depth=p["depth"]/1000 or poly.area/axis.length
    lifts=p["lifts"] if p["lifts"]>=0 else (0 if p["count"]==1 or p["kind"]=="house" else n)
    halls,units,blocks,owners=[],[],[],[]
    # Allow for the entry, stairs and lift plus walls around both homes.
    minimum_pair=2*p['min']/.85+27
    for i,(bay,a,b) in enumerate(bays(poly,axis,depth,n,minimum_pair,p)):
        h,rooms,block=landing(bay,axis,depth,a,b,p,lifts//n+int(i<lifts%n),shift,side,requested)
        halls.append(h)
        units.extend(rooms)
        if block is not None:
            blocks.append(block)
        owners.extend([i]*len(rooms))
    return axis,halls,units,blocks,owners
