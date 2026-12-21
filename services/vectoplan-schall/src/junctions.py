"""Bounded preliminary calculations for continuous, rigid massive junctions."""
from math import hypot, log10
from .rules import rounded


def rigid_k(cross, separating, flank, length, area, send_area, receive_area,
            *, straight_delta=0, measured=None):
    """DIN 4109-32 §5.2.4.1.4/5 and DIN 4109-2 eq. 17. Symmetric flanks only."""
    if min(separating,flank,length,area,send_area,receive_area)<=0:
        raise ValueError("Anschlussmaße und Massen prüfen")
    m=log10(separating/flank)
    if cross:
        straight=8.7+17.1*m+5.7*m*m if m<.182 else 9.6+11*m
        corner=5.7+15.4*m*m
    else:
        straight=5.7+14.1*m+5.7*m*m if m<.215 else 8+6.8*m
        corner=4.7+5.7*m*m

    if measured:
        straight,corner=measured["Ff"],measured["corner"]
    else:
        straight+=straight_delta

    def limit(k,a,b):
        return max(k,10*log10(length*(1/a+1/b)))
    return dict(Ff=limit(straight,send_area,receive_area),
                Fd=limit(corner,send_area,area),Df=limit(corner,area,receive_area))


def impact_k(plate, masses, ceiling):
    """DIN 4109-2 eqs. 26–28. Do not silently assume an absent suspended ceiling."""
    if not masses or not all(v and v>0 for v in masses) or not plate:
        return None
    mean=sum(masses)/len(masses)
    if not (100<=plate<=900 and 100<=mean<=500):
        return None
    if ceiling=="none":
        return rounded(.6+5.5*log10(plate/mean)) if mean<=plate else 0
    if ceiling=="delta10":
        return rounded(-5.3+10.2*log10(plate/mean))


def material(part, types):
    if not part:
        return {}
    v=types.get("type:"+part["assembly"],{})
    return {} if v.get("issue") or v.get("cadIssue") else v


def compatible(spec):
    return (spec.get("rigid") and spec.get("construction")=="massive" and
            spec.get("mass") and spec.get("rw") is not None)


def product_joint(node, direct, flank, length, area, areas, slab=False):
    """Only apply a Library record to its exact partner, topology and depth."""
    spec=flank.get("junctionSystem")
    if not spec or node["shape"]!="T":
        return None
    details=spec["details"]
    if slab:
        key="slab"
        rule=details[key]
        if direct.get("family")!=rule["family"] or direct.get("width")!=rule["width"]:
            return None
    else:
        partner=direct.get("system") or direct.get("proposal",{})
        depth=node.get("depth")
        if depth is None:
            return None
        key=next((k for k,d in details.items() if d.get("separator")==partner.get("id")
                  and "depth" in d and abs(depth-d["depth"])<=TOL),None)
        if not key:
            return None
    node["detail"]="S9 · "+details[key]["label"]
    measured=flank.get("junctionValues",{}).get(key)
    if details[key].get("requiresEvidence") and not measured:
        node["reason"]=node["detail"]
        return None
    if measured and not slab and not direct.get("system"):
        node["reason"]="Prüfwert erfordert zugeordnetes Trennwandprodukt"
        return None
    delta=0
    if measured:
        node["evidence"]=measured["source"]
    elif key=="butt":
        # Schlagmann, Baulicher Schallschutz §5.3.3, equations 5.40–41.
        reduction=max(0,30.9*log10(flank["mass"])-22.2-flank["rw"])/2
        correction=max(0,10*log10(1.25*sum(1/s for s in areas))) if max(areas)<2.5 else 0
        delta=correction-reduction
        node.update(reduction=reduction,correction=correction)
    return rigid_k(False,direct["mass"],flank["mass"],length,area,*areas,
                   straight_delta=delta,measured=measured)


TOL = 3.0  # mm, same tolerance as the finished room faces in geometry.py


def project(a,b,p):
    """Distance along a CAD axis and signed offset. Independent of building rotation."""
    dx,dy=b[0]-a[0],b[1]-a[1]
    length=hypot(dx,dy)
    x,y=p[0]-a[0],p[1]-a[1]
    return (x*dx+y*dy)/length,(y*dx-x*dy)/length


def interval(a,b,w):
    return sorted(project(a,b,w[k])[0] for k in ("a","b"))


def collinear(a,b,w):
    return all(abs(project(a,b,w[k])[1])<=TOL for k in ("a","b"))


def cut(w,a,b,lo,hi):
    for opening in w["openings"]:
        start,end=interval(a,b,opening)
        if min(hi,end)-max(lo,start)>TOL:
            return True
    return False


def continuation(wall,case,adjacent):
    """Check coverage over this contact only, including collinear split CAD walls."""
    a,b=case["start"],case["end"]
    length=hypot(b[0]-a[0],b[1]-a[1])
    spans=[]
    for w in adjacent["walls"]:
        if not collinear(a,b,w):
            continue
        lo,hi=interval(a,b,w)
        lo,hi=max(0,lo),min(length,hi)
        if hi-lo>TOL:
            spans.append((lo,hi,w))
    stop=0
    for lo,hi,w in sorted(spans,key=lambda row:row[0]):
        if (abs(lo-stop)>TOL or w["assembly"]!=wall["assembly"] or w.get("openingIssues") or cut(w,a,b,lo,hi)
                or w["offset"]>(adjacent.get("finish") or 0)+TOL or w["top"]<adjacent["rise"]-TOL):
            return False
        stop=hi
    return bool(spans) and length-stop<=TOL


def lateral(floor,case,rooms,end):
    """Resolve the two *room faces*, then count arms at the physical intersection."""
    walls=floor["walls"]
    sep=walls[case["wall"]]
    a,b=sep["a"],sep["b"]
    point=case["end" if end else "start"]
    station=project(a,b,point)[0]
    pair=case["ends"][end]
    node=dict(edge=2+end,shape="offen")
    candidates=[]
    for sign,room,hint in zip((-1,1),rooms,pair):
        if hint==case["wall"]:
            candidates.append([])
            continue
        matches=[]
        for e in room.get("boundaries",[]):
            j=e["wall"]
            if j==case["wall"] or (hint is not None and j!=hint):
                continue
            w=walls[j]
            # Both walls meet at a right angle, at the room-side face.
            u,v=project(a,b,w["a"])
            x,y=project(a,b,w["b"])
            if abs(u-x)>.001*abs(v-y) or min(v*sign,y*sign)>sep["width"]/2+TOL:
                continue
            points=[project(a,b,e[k]) for k in ("start","end")]
            if (max(abs(s-station) for s,_ in points)>TOL
                    or abs(min(sign*n for _,n in points)-sep["width"]/2)>TOL):
                continue
            centre=(u+x)/2
            if abs(centre-station-(1 if end else -1)*w["width"]/2)>TOL:
                continue
            matches.append((j,e,centre))
        candidates.append(matches)
    if any(len(side)>1 for side in candidates):
        return dict(node,reason="Mehrdeutige Flanke")
    if not all(candidates):
        if case["wall"] in pair and any(candidates):
            return dict(node,shape="T einseitig",reason="Wandfortsetzung · Sonderstoß")
        return dict(node,reason="Raumkante oder Flanke fehlt")
    (j,e,s),(k,h,t)=[side[0] for side in candidates]
    first,second=walls[j],walls[k]
    node["walls"]=[j,k]
    if abs(s-t)>TOL or not collinear(first["a"],first["b"],second):
        return dict(node,shape="versetzt",reason="Flankenachsen versetzt")
    half=first["width"]/2
    distance=hypot(b[0]-a[0],b[1]-a[1])-s if end else s
    if distance < -half-TOL:
        return dict(node,reason="Trennwand erreicht den Anschluss nicht")
    # A fourth arm may be part of the same wall or a separate CAD object.
    other=[]
    for w in walls:
        if w is sep or not collinear(a,b,w):
            continue
        lo,hi=interval(a,b,w)
        near,far=(lo-s,hi-s) if end else (s-hi,s-lo)
        if near<=half+TOL and far>half+TOL:
            other.append(w)
    cross=distance>half+TOL
    if len(other)+int(cross)>1:
        return dict(node,reason="Mehrdeutige Wandfortsetzung")
    node["shape"]="Kreuz" if cross or other else "T"
    if other and (other[0]["assembly"]!=sep["assembly"] or other[0]["top"]<floor["rise"]-TOL or
                  other[0]["offset"]>(floor.get("finish") or 0)+TOL):
        return dict(node,reason="Wechsel der Trennwand")
    if first["assembly"]!=second["assembly"]:
        return dict(node,reason="Unterschiedliche Flankenaufbauten")
    if any(w.get("openingIssues") or cut(w,a,b,min(s,t)-half,max(s,t)+half) for w in (sep,*other)):
        return dict(node,reason="Öffnung am Stoß")
    if node["shape"]=="T" and first["kind"]==second["kind"]=="exterior" and floor.get("contacts"):
        # A CAD axis ends at the intersection. The trimmed solid may continue
        # through part of the facade. Measure from its inner face in local mm.
        spans=floor["contacts"][case["wall"]]["spans"]
        if spans:
            tip=spans[-1][1] if end else spans[0][0]
            depth=(tip-station) if end else (station-tip)
            node["depth"]=round(depth,2)
    for w,face in ((first,e),(second,h)):
        if w.get("openingIssues") or (w["openings"] and "opening" not in face):
            return dict(node,reason="Wandöffnung der Flanke prüfen")
        if w["offset"]>(floor.get("finish") or 0)+TOL or w["top"]<floor["rise"]-TOL:
            return dict(node,reason="Flanke nicht raumhoch")
        # A door that cuts into the node itself may end before the room face starts.
        joint=project(w["a"],w["b"],point)[0]
        if cut(w,w["a"],w["b"],joint-sep["width"]/2,joint+sep["width"]/2):
            return dict(node,reason="Öffnung am Stoß")
    node["deductions"]=[face.get("opening",0) for face in (e,h)]
    node["areas"]=[face["length"]*case["height"]-face.get("opening",0) for face in (e,h)]
    if min(node["areas"])<=1e-6:
        return dict(node,reason="Keine wirksame Flankenfläche")
    return node


def wall_junctions(floor,case,levels,types,reverse,nodes=None):
    wall=floor["walls"][case["wall"]]
    rooms=[floor["rooms"][case[i]] for i in ("a","b")]
    direct=material(wall,types)
    values,details={},[]
    for i in range(4):
        if i<2:
            adjacent=levels.get((floor["ref"],floor["level"]+(-1 if i==0 else 1)))
            plate=floor["plate"] if i==0 else (adjacent["plate"] if adjacent else floor.get("cap"))
            node=dict(edge=i,shape="Kreuz" if adjacent else "T",areas=[r["area"] for r in rooms])
            if not plate or any(t.startswith(("Boden" if i==0 else "Decke")+" durch") for t in case["missing"]):
                node.update(shape="offen",reason="Decke nicht durchgehend")
            elif adjacent and not continuation(wall,case,adjacent):
                node.update(shape="offen",reason="Wandfortsetzung im Nachbargeschoss prüfen")
            elif not adjacent and ((i==0 and floor["level"]!=0) or (i==1 and not floor.get("topFloor"))):
                node.update(shape="offen",reason="Nachbargeschoss fehlt")
            flank=material(plate,types)
        else:
            node=lateral(floor,case,rooms,i-2)
            flank=material(floor["walls"][node["walls"][0]],types) if node.get("walls") else {}
        areas=node.pop("areas",[])
        if nodes is not None:
            nodes.append(node)
        if node.get("reason"):
            continue
        if wall.get("openingIssues") or case["opening"] or any(r.get("overlap") for r in rooms) or any(t in case["missing"] for t in
                ("Mehrdeutige Zuordnung","Wand nicht raumhoch","Kurzer Wandrest unter 50 mm · Anschluss prüfen")):
            node["reason"]="Trennfläche prüfen"
        elif not compatible(direct):
            node["reason"]="Trennwand · Masse oder Systemwert fehlt"
        else:
            length=case["length"] if i<2 else case["height"]
            if reverse:
                areas.reverse()
                if "deductions" in node:
                    node["deductions"].reverse()
            if compatible(flank):
                k=rigid_k(node["shape"]=="Kreuz",direct["mass"],flank["mass"],length,case["gross"],*areas)
            else:
                k=product_joint(node,direct,flank,length,case["gross"],areas)
                if not k:
                    node.setdefault("reason","Produktdetail für Anschluss fehlt" if flank.get("junctionSystem")
                                    else "Flanke · Masse oder Systemwert fehlt")
                    continue
            values.update({str(i)+path:v for path,v in k.items()})
            details.append(dict(node,masses=[direct["mass"],flank["mass"]],areas=areas,length=length))
    return values,details


def interrupted(a,b,start,end,w1,w2,uf,lf):
    """Union of cuts reaching this slab, projected onto its shared edge in mm."""
    spans=[]
    for wall,upper in ((w1,True),(w2,False)):
        for op in wall["openings"]:
            if upper:
                if op["bottom"]>(uf.get("finish") or 0)+TOL:
                    continue
            elif op["top"]<lf["rise"]-TOL:
                continue
            lo,hi=interval(a,b,op)
            if hi>start and lo<end:
                spans.append((max(start,lo),min(end,hi)))
    loss=0
    cursor=start
    for lo,hi in sorted(spans):
        loss+=max(0,hi-max(lo,cursor))
        cursor=max(cursor,hi)
    return loss


def deck_edges(link,upper,lower,uf,lf,types,nodes=None):
    """Split the shared perimeter at every wall end. Keep all unpaired spans."""
    surfaces=link.get("surfaces",[])
    if link["offset"] or link["holes"]>1e-6 or len(surfaces)!=1 or surfaces[0]["holes"]:
        return []
    found=[]
    pts=surfaces[0]["points"]
    for a,b in zip(pts,pts[1:]+pts[:1]):
        length=hypot(a[0]-b[0],a[1]-b[1])
        if length<TOL:
            continue
        limits={0,length}
        sides=[]
        for r,f in ((upper,uf),(lower,lf)):
            spans=[]
            for e in r.get("boundaries",[]):
                points=[project(a,b,e[k]) for k in ("start","end")]
                if any(abs(y)>TOL for _,y in points):
                    continue
                lo,hi=sorted(x for x,_ in points)
                lo,hi=max(lo,0),min(hi,length)
                if hi-lo<TOL:
                    continue
                limits.update((lo,hi))
                wall=f["walls"][e["wall"]]
                area=e["length"]*r["height"]-e.get("opening",0)
                if wall["openings"] and "opening" not in e:
                    area=0
                spans.append((lo,hi,(wall,material(wall,types),area)))
            sides.append(spans)
        breaks=[0]
        for x in sorted(limits):
            if x-breaks[-1]>TOL and length-x>TOL:
                breaks.append(x)
        breaks.append(length)
        for start,end in zip(breaks,breaks[1:]):
            pair=[]
            for spans in sides:
                matches=[part for lo,hi,part in spans if lo<=start+TOL and hi>=end-TOL]
                if len(matches)!=1:
                    pair=[]
                    break
                pair.append(matches[0])
            if pair:
                w1,w2=pair[0][0],pair[1][0]
                if not collinear(w1["a"],w1["b"],w2) or any(
                        w["offset"]>(f.get("finish") or 0)+TOL or w["top"]<f["rise"]-TOL
                        for w,f in ((w1,uf),(w2,lf))):
                    pair=[]
            node=dict(edge=len(found)+1,grossLength=(end-start)/1000,shape="offen")
            loss=0
            if pair:
                loss=interrupted(a,b,start,end,w1,w2,uf,lf)
                node.update(shape="T" if w1["kind"]=="exterior" else "Kreuz",
                            areas=[p[2] for p in pair],deductedLength=loss/1000)
                if w1.get("openingIssues") or w2.get("openingIssues"):
                    node["reason"]="Wandöffnung im Konflikt"
                elif end-start-loss<=TOL or min(node["areas"])<=1e-6:
                    node["reason"]="Keine durchgehende Restkopplung"
                if node.get("reason"):
                    pair=[]
            node["length"]=max(0,end-start-loss)/1000
            if nodes is not None:
                nodes.append(node)
            found.append((node["length"],pair))
    return found


def deck_paths(link,edges,plate,upward,nodes=None):
    if not compatible(plate) or plate.get("issue") or plate.get("cadIssue") or len(edges)<3:
        return []
    paths=[dict(edge=0,path="Dd",db=plate["rw"])]
    for i,(length,pair) in enumerate(edges,1):
        if not pair:
            continue
        (w1,f,s),(w2,g,t)=pair[::-1] if upward else pair
        node=nodes[i-1] if nodes is not None else dict(shape="T" if w1["kind"]=="exterior" else "Kreuz")
        if (w1["assembly"]!=w2["assembly"] or min(length,s,t)<=0 or w1["kind"]!=w2["kind"] or
                w1["kind"] not in ("exterior","party","interior","stair")):
            node["reason"]="Flankenaufbauten abweichend oder nicht unterstützt"
            continue
        cross=w1["kind"]!="exterior"
        if compatible(f) and compatible(g):
            kvals=rigid_k(cross,plate["mass"],f["mass"],length,link["area"],s,t)
        else:
            kvals=product_joint(node,plate,f,length,link["area"],[s,t],slab=True)
            if not kvals:
                node.setdefault("reason","Flanke · System oder Anschlussdetail fehlt")
                continue
        for path,k in kvals.items():
            ri=plate["rw"] if path=="Df" else f["rw"]
            rj=plate["rw"] if path=="Fd" else g["rw"]
            paths.append(dict(edge=i,path=path,length=length,k=k,ri=ri,rj=rj,
                         db=(ri+rj)/2+k+10*log10(link["area"]/length)))
    return paths if len(paths)>1 else []
