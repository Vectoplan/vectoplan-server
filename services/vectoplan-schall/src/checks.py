"""Cross-discipline register of CAD objects and their independently scoped evaluations."""
from collections import Counter, defaultdict
from math import log10
from .geometry import digest
from .rules import (annual, compare, confirmed_room, direction, energetic, rating, room_use,
                    rounded, series, target_for, USE, USE_NAMES, cad_use)
from .environment import facade, services, reverberation, site
from .junctions import deck_edges, deck_paths, impact_k
from .scope import component, scope_checks, sources, door_input


def fmt(n):
    return f"{n:.3f}".rstrip("0").rstrip(".").replace(".",",")


def describe(r):
    return " · ".join(filter(None,[str(r.get("unit","")),r["name"]]))


class Check:
    def __init__(self,index,changes,model,key,title,basis,stamp,ref=None,**meta):
        self.v=dict(changes.get(key,{}))
        self.entered=bool(self.v)
        self.lines=[]
        self.needs=[]
        self.results=[]
        self.stale=bool(self.v and (self.v.get("stamp")!=stamp or self.v.get("model")!=model))
        self.entry=dict(title=title,basis=basis,lines=self.lines,issues=self.needs,
                        outcomes=self.results,status="open",stamp=stamp,locate=ref,**meta)
        index[key]=self.entry

    def derive(self, name, value, description):
        if value is not None and name not in self.v:
            self.v[name] = value
            self.entry.setdefault("derived",{})[name] = value
            self.lines.append(description)

    def need(self,text):
        if text not in self.needs:
            self.needs.append(text)

    def inputs(self,*names):
        return all(self.v.get(n) is not None and str(self.v[n]).strip() for n in names)

    def outcome(self,metric,value,target=None,safety=0,upper=False,source=""):
        result=dict(metric=metric,value=value,reference=source)
        if target is not None:
            result.update(compare(value,target,safety,upper),upper=upper)
        self.results.append(result)

    def finish(self, require_source=True):
        if self.stale:
            self.need("Älterer Stand · Zuordnung und Eingaben prüfen")
        if self.entered and not self.v.get("confirmed"):
            self.need("Fachliche Zuordnung bestätigen")
        if require_source and self.results and not self.inputs("source"):
            self.need("Beleg und Anwendungsbereich fehlen")
        if self.v.get("excluded"):
            if not self.stale and self.v.get("confirmed") and self.inputs("justification","source"):
                self.entry["status"]="excluded"
                self.lines[:]=["Ausgeschlossen · "+self.v["justification"]]
                self.results.clear()
                self.needs.clear()
                return
            self.need("Ausschluss mit Grund und Beleg dokumentieren")
        if self.stale or self.needs or not self.v.get("confirmed"):
            for o in self.results:
                for k in ("status","compared","reserve"):
                    o.pop(k,None)
            self.entry["status"]="stale" if self.stale else "open"
        elif any(o.get("status")=="fail" for o in self.results):
            self.entry["status"]="fail"
        elif self.entry.get("partial"):
            self.entry["status"]="open"
        elif self.results and all(o.get("status")=="pass" for o in self.results):
            self.entry["status"]="pass"
        else:
            self.entry["status"]=self.entry.get("bandStatus","estimate")


def required(x,profile,model):
    if not annual(profile) or profile.get("model")!=model:
        x.need("Projektprofil mit Stichtag bestätigen")


def path_sum(x,key="pathways"):
    try:
        values=series(x.v.get(key),minimum=1)
    except ValueError:
        x.need("Gleich bezogene Übertragungswege mit Beleg fehlen")
        return None
    if not x.v.get("verified"):
        x.need("Vollständigkeit aller Wege einschließlich Nebenwege prüfen")
    x.lines.append("−10 lg Σ 10^(−Ri / 10) · Beiträge in dB · "+" / ".join(map(fmt,values)))
    return energetic(values)


def connection(x,changes,model,a,b,profile,vertical=False):
    if not vertical and x.v.get("reverse"):
        a,b=b,a
    forward=direction(a,b,changes,vertical)
    backward=direction(b,a,changes,vertical)
    x.lines.extend([describe(a)+" → "+describe(b)+" · "+forward, "Gegenrichtung · "+backward])
    if not confirmed_room(a,changes,model) or not confirmed_room(b,changes,model):
        x.need("Nutzung und Einheiten im Projektprofil prüfen")
    if forward!="Schutzraum":
        x.need(forward)
    required(x,profile,model)


def plate_checks(x, link, plate, model, profile):
    v=x.v
    area=link["area"]
    if link["holes"]>0.000001 or area<=0:
        x.need("Durchbruch oder fehlende Deckenfläche · Sonderfall")
    if link["offset"]:
        x.need("Versatz · Übertragung gesondert untersuchen")
    if len(link["edges"])!=4 and not x.entry.get("edgesMatched"):
        x.need("Zusammengesetzte Anschlussgeometrie prüfen")
    x.lines.append("Kanten in m · "+" / ".join(map(fmt,link["edges"][:12])))
    if v.get("situation")!="direct":
        x.need("Direkte massive Wohnungstrenndecke bestätigen")
    shared_issues=len(x.needs)
    if area>0 and v.get("pathways"):
        value=path_sum(x)
        if value is not None:
            x.outcome(target_for(area),rating(value,area),54,2,source="4109-1 · Tab. 2 Z. 2")
    elif area>0 and x.entry.get("paths"):
        value=energetic([p["db"] for p in x.entry["paths"]])
        x.outcome(target_for(area),rating(value,area),source="Starre Anschlüsse · Vorberechnung")
        x.need("Starre Anschlüsse und Nebenwege prüfen")
    else:
        x.lines.append("Luftschall · Flanken und Nebenwege unvollständig")
    # Each partial result has its own evidence. An absent impact input must not
    # suppress a separately documented airborne assessment (or vice versa).
    def finish_part(prefix):
        missing=x.needs[shared_issues:]
        if missing:
            x.entry["partial"]=True
            x.lines.extend(prefix+" · "+reason for reason in missing)
            del x.needs[shared_issues:]
            if x.results and x.results[-1].get("kind")==prefix:
                for k in ("status","compared","reserve"):
                    x.results[-1].pop(k,None)
    if x.results:
        x.results[-1]["kind"]="Luftschall"
        x.lines.append(f"Luftschall · {target_for(area)} = {fmt(value)} + {fmt(rating(0,area))} dB · S = {fmt(area)} m²")
    finish_part("Luftschall")
    if {"bare","impactDelta","support","flank"} & x.entry.get("derived",{}).keys():
        x.need("Automatische Ansätze für Trittschall sind eine Vorberechnung")
    upward=x.entry.get("upward",v.get("reverse",False))
    build=plate if (plate.get("shared") and plate.get("confirmed") and plate.get("construction")=="massive"
                    and plate.get("source","").strip() and plate.get("product","").strip()) else {}
    if build and build.get("model")!=model:
        x.need("Deckenaufbau nach CAD-Änderung bestätigen")
    bare=v.get("bare",build.get("bare"))
    delta=v.get("impactDelta",build.get("impactDelta"))
    if "impactDelta" not in v and delta is not None:
        x.entry["sharedDelta"]=True
        x.lines.append(f"Auflage Senderboden · ΔLw {fmt(delta)} dB · gemeinsamer Aufbau")
    # DIN 4109-2:2018-01 §4.3.2.1.1/.2. K and KT are mutually exclusive.
    # Upward impact starts at the sender's floor, one slab below the separating slab.
    if upward:
        kt={"walls":10,"frame":20}.get(v.get("support"))
        correction=-kt if kt is not None else None
        formula="Gl. 29 · Tab. 2"
        if kt is None:
            x.need("Tragwerk für die aufsteigende Übertragung festlegen")
        elif v.get("situation")!="direct":
            correction=None
            x.need("Anwendungsbereich des Massivbaus für KT prüfen")
        else:
            x.lines.append(f"Anregung am Boden des unteren Raums · KT = {kt} dB")
    else:
        correction=v.get("flank")
        formula="Gl. 25"
    if bare is None or delta is None or correction is None:
        absent=[s for val,s in ((bare,"Rohdecke"),(delta,"ΔLw des Senderbodens"),
                 (correction,"KT aus Tragwerk" if upward else "K aus Flanken und Unterdecke")) if val is None]
        x.lines.append("Trittschall · Fehlend · "+", ".join(absent))
    else:
        if delta and not v.get("permanent"):
            x.need("Anrechenbarkeit des festen Aufbaus prüfen")
        if not v.get("bridge"):
            x.need("Randstreifen, Durchdringungen und Schallbrücken prüfen")
        if not v.get("verified"):
            x.need("Gültigkeit von Auflage, Unterdecke und Korrektur bestätigen")
        cap=53 if profile.get("existing") else 50
        term=f"− KT {kt}" if upward else f"+ K {correction}"
        x.lines.append(f"Rohdecke {bare} − Auflage {delta} {term} dB")
        x.outcome("L′n,w",bare-delta+correction,cap,3,True,"4109-2 · "+formula+" · 4109-1 Tab. 2 Z. 2")
        x.results[-1]["kind"]="Trittschall"
    finish_part("Trittschall")
    x.entry["partial"]=x.entry.get("partial",False) or len(x.results)<2
    if not x.results:
        x.need("Luft- und Trittschallwerte offen")


def vertical_checks(link, rooms, changes, model, profile, check, materials=None, floors=None, structure=None):
    upper,upper_title=rooms[link["a"]]
    lower,lower_title=rooms[link["b"]]
    nodes=[]
    matches=deck_edges(link,upper,lower,floors[link["a"]],floors[link["b"]],materials,nodes) if floors else []
    if upper.get("overlap") or lower.get("overlap"):
        matches=[]
    matched=len(matches)>=3 and all(pair for _,pair in matches)
    # Preserve the input direction of existing single-direction books. Future edits
    # address the two records independently. Their geometry has a single identity.
    keys=["vertical:"+link["id"], "vertical:"+digest(["counter",link["id"]])[:24]]
    if changes.get(keys[0],{}).get("reverse"):
        keys.reverse()
    for pos,key in enumerate(keys):
        upward=bool(pos)
        a,b=(lower,upper) if upward else (upper,lower)
        title=(lower_title+" → "+upper_title) if upward else (upper_title+" → "+lower_title)
        direction_label="Unten → oben" if upward else "Oben → unten"
        basis=direction_label+f" · Decke {fmt(link['area'])} m² · Öffnung {fmt(link['holes'])} m²"
        assembly=link["lowerPlate"] if upward else link["plate"]
        x=check(key,title,basis,digest([link,upward]),a["id"],rooms=[a["uid"],b["uid"]],
                contact=link["id"],upward=upward,opposite=keys[1-pos],assembly=link["plate"],impactAssembly=assembly)
        if a.get("access") or b.get("access"):
            x.need("Gemeinsame Erschließung · Anforderung gesondert beurteilen")
        separating=(materials or {}).get("type:"+link["plate"],{})
        sender=(materials or {}).get("type:"+assembly,{})
        if matches:
            covered=sum(bool(pair) for _,pair in matches)
            if any(n.get("reason")=="Wandöffnung im Konflikt" for n in nodes):
                x.need("Öffnungsgeometrie am Deckenrand prüfen · Modellprüfung")
            x.entry["assignedEdges"]=covered
            x.entry["edgeCount"]=len(matches)
            current=x.entry["nodes"]=[dict(n) for n in nodes]
            if upward:
                for n in current:
                    if "areas" in n:
                        n["areas"]=n["areas"][::-1]
            if matched:
                x.entry["edgesMatched"]=len(matches)
            x.lines.append(f"CAD · {covered} von {len(matches)} Randsegmenten beidseitig zugeordnet")
            x.lines.append("Stoßstellen · "+" / ".join(
                str(n["edge"])+" "+n["shape"]+" "+fmt(n["length"])+" m" for n in x.entry["nodes"]))
            if not x.v.get("pathways"):
                paths=deck_paths(link,matches,separating,upward,current)
                if matched and len(paths)==1+3*len(matches):
                    x.entry["paths"]=paths
                elif len(paths)>1:
                    x.entry["partialPaths"]=paths[1:]
                    x.lines.append(f"Luftschall · {len(paths)-1} Flankenwege als Teilwerte ohne Gesamtergebnis")
            pending=sorted({w["assembly"] for node,(_,pair) in zip(current,matches) for w,m,_ in pair
                            if not node.get("detail") and (not m.get("rigid") or m.get("issue"))})
            if pending:
                x.entry["missingTypes"]=pending
                x.lines.append("CAD · Flankenaufbauten fehlen · "+", ".join(sorted({
                    str(w["width"])+" mm "+("Außenwand" if w["kind"]=="exterior" else "Wand")
                    for _,pair in matches for w,m,_ in pair if w["assembly"] in pending})))
        if sender.get("impactDelta") is not None and "impactDelta" not in changes.get("type:"+assembly,{}):
            x.derive("impactDelta",sender["impactDelta"],f"Trittschall · ΔLw {fmt(sender['impactDelta'])} dB aus Estrichaufbau")
        if matched:
            lower_walls={w["id"]:(w,m) for _,pair in matches for w,m,_ in [pair[1]]}
            masses=[m.get("mass") if m.get("rigid") and not m.get("issue") else None for w,m in lower_walls.values()]
            if upward:
                # Never treat CAD's width-based default as a structural approval.
                evidence=(structure or {}).get("walls",{})
                support=[evidence.get(w["id"],{}) for w,m in lower_walls.values()]
                valid=structure and structure.get("current") and not structure.get("columns") and all(
                    v.get("width")==w["width"] and v.get("bearing") in (False,True)
                    for v,(w,m) in zip(support,lower_walls.values()))
                if valid and any(v["bearing"] for v in support):
                    x.lines.append("Statik · Wandtragwerk als Vorschlag aus dem gespeicherten Tragmodell")
                    if profile.get("rigid") and all(m and m>=150 for m in masses):
                        x.derive("support","walls","Trittschall · Wandtragwerk, starre Anbindung und Wandmassen ≥ 150 kg/m²")
                elif not x.v.get("support"):
                    x.lines.append("Trittschall · Tragwerk aus Statik nicht eindeutig zuordenbar")
            elif profile.get("rigid") and not separating.get("issue"):
                k=impact_k(separating.get("mass"),masses,profile.get("ceiling"))
                if k is not None:
                    x.derive("flank",k,f"Trittschall · m′f,m {fmt(sum(masses)/len(masses))} kg/m² · K {fmt(k)} dB")
        if separating.get("rw") is not None:
            x.entry["direct"]=separating["rw"]
            x.lines.append(f"Trenndecke · Rw {fmt(separating['rw'])} dB ohne Flanken · Planungswert")
        spec=changes.get("type:"+assembly,{})
        if "impactDelta" in spec and not (spec.get("confirmed") and spec.get("shared") and spec.get("source") and spec.get("product")):
            x.derive("impactDelta",spec["impactDelta"],f"Trittschall · ΔLw {fmt(spec['impactDelta'])} dB · Beleg prüfen")
        if sender.get("bare") is not None and not (spec.get("bare") and spec.get("shared") and spec.get("confirmed") and spec.get("source")):
            x.derive("bare",sender["bare"],f"Senderboden · Ln,eq,0,w {fmt(sender['bare'])} dB · Planungswert")
        surfaces=link.get("surfaces")
        connected=(len(surfaces)==1 and not surfaces[0]["holes"]) if surfaces is not None else len(link["edges"])==4
        if (link.get("between") and not link["offset"] and not link["holes"] and link["area"]>0
                and separating.get("construction")=="massive" and connected):
            x.derive("situation","direct","CAD · übereinanderliegende Räume mit massiver Trenndecke")
        connection(x,changes,model,a,b,profile,True)
        plate_checks(x,link,changes.get("type:"+assembly,{}),model,profile)
        x.finish()


def door_checks(x,c):
    v=x.v
    if v.get("situation") not in {"lobby","direct"}:
        x.need("Zugang zum Vorflur oder direkt zum Aufenthaltsraum prüfen")
        return
    target=27 if v["situation"]=="lobby" else 37
    x.lines.append(f"Türziel {target} dB · Wandziel {target+15} dB im bestätigten Anwendungsfall")
    if not v.get("verified"):
        x.need("Einbausituation, Wandbreite, Dichtungen und Bodenspalt prüfen")
    if c.get("length",1)<=.30:
        x.need("Schmale Wandstücke separat abgrenzen")
    if not x.inputs("door"):
        x.need("Rw des betriebsfertigen Türelements fehlt")
        return
    x.outcome("Rw Tür",v["door"],target,5,source="4109-1 · Tab. 2 Z. 18/19")
    if "solid" in v and c["net"]>0:
        transmission=c["net"]*10**(-v["solid"]/10)+c["opening"]*10**(-v["door"]/10)
        value=-10*log10(transmission/c["gross"])
        x.lines.append(f"Flächenanteile · direktes Mischmaß {fmt(value)} dB ohne Flanken")
    if "leaf" in v:
        x.outcome("R′w Wand",v["leaf"],target+15,2,source="4109-1 · Tab. 2 Z. 14")
    else:
        x.need("Separater Bauwert der Wand fehlt")


def impact_special(x,r,f,changes,model,profile):
    """External, already evaluated impact direction, never substitute a direct plate model."""
    v=x.v
    required(x,profile,model)
    if not confirmed_room(r,changes,model) or room_use(r,changes)[0] not in USE:
        x.need("Schutzraum und Einheit bestätigen")
    if not x.inputs("situation","location","detail","technical"):
        x.need("Anregung, Ausbreitungsrichtung und belegte Pegelprognose fehlen")
        return
    if not v.get("verified"):
        x.need("Entkopplung, Nebenwege und Gültigkeit bestätigen")
    if v["situation"] in ("stairs","landing"):
        target,source=53,"4109-1 · Tab. 2 Z. 12"
    elif v["situation"] in ("external","side") and x.inputs("impactLimit","rule"):
        target,source=v["impactLimit"],v["rule"]
    else:
        x.need("Individuellen Grenzwert mit Regelbezug eingeben")
        return
    x.outcome("L′n,w",v["technical"],target,3,True,source)


def register(g,changes,model,results,materials=None,structure=None,catalog=None):
    items={}
    profile=changes.get("profile",{})
    def check(key,title,basis,stamp,ref=None,**meta):
        return Check(items,changes,model,key,title,basis,stamp,ref,**meta)
    # Additional locations and operating conditions remain attached to their CAD receiver.
    extras=defaultdict(list)
    for k,v in changes.items():
        parent=v.get("reference")
        if parent and k!=parent and k.split(":")[0]==parent.split(":")[0]:
            extras[parent].append(k)
    def scenarios(parent,title,basis,stamp,ref,**meta):
        for i,k in enumerate([parent]+sorted(extras[parent]),1):
            name=title if i==1 else title+f" · Fall {i}"
            yield check(k,name,basis,stamp,ref,parent=parent,**meta)
    cfg=check("profile","Projekt und Schutzziele","BayTB November 2025 · DIN 4109-1/-2:2018",digest("by25/1"))
    components=(catalog or {}).get("components",[])
    cfg.entry["components"]=components
    for kind in ("flight","plant","unit","window"):
        component(cfg,kind,profile,components)
        if profile.get(kind+"System"):
            product=next((v for v in components if v["id"]==profile[kind+"System"]),None)
            if product:
                cfg.lines.append(product["source"])
    cfg.lines.append(f"Statik · Heft {structure['version']} · {len(structure['walls'])} Wände" if structure and structure.get("current")
                     else "Statik · Kein gespeichertes Tragmodell zum aktuellen CAD-Stand")
    if any(profile.get(k) is not None for k in ("windowRw","unitRw")) and not profile.get("componentsSource","").strip():
        cfg.need("Beleg der projektweiten Tür- oder Fensterwerte fehlt")
    if not annual(profile):
        cfg.need("Gebäude, Regelwerk, gültiges Datum und Entscheidungsgrundlage bestätigen")
    cfg.lines.append("Stichtag vor 20.11.2025 · Übergangsregel prüfen" if profile.get("date","9999")<"2025-11-20"
                     else "Verfahrensdatum und anzuwendende Landesfassung abgleichen")
    names={"masonry":"Mauerwerk","concrete":"Beton","timber":"Holzbau","steel":"Stahlbau"}
    methods=sorted({names.get(f.get("construction"),"nicht hinterlegt") for f in g["floors"]})
    cfg.entry["methods"]=methods
    if methods:
        cfg.lines.append("Bauweise aus CAD · "+" / ".join(methods))
    cfg.finish()
    rooms={}
    types={}
    counts=Counter()
    for f in g["floors"]:
        label=f"G{f['building']} · {f['name']}"
        slabs=[dict(f["plate"],id=f["ground"],kind="slab",hatch="Decke")]
        if f.get("cap"):
            slabs.append(dict(f["cap"],id=f["ceiling"],kind="cap",hatch="Decke"))
        for w in f["walls"]+slabs:
            k=w["assembly"]
            if k not in types:
                types[k]=w
            counts[k]+=1
        if f["level"]==0:
            for x in scenarios("site:"+digest(f["ref"])[:24],f"Gebäude {f['building']} · Immissionsort",
                    "DIN 18005 · Tag und Nacht getrennt",digest([f["ref"],f["origin"],f.get("transform")]),f["ground"]):
                site(x)
                x.finish()
        for r in f["rooms"]:
            title=label+" · "+describe(r)
            rooms[r["uid"]]=(r,title)
            room_basis=f"{fmt(r['area'])} m² · {fmt(r['height'])} m · {fmt(r['volume'])} m³"
            if r.get("access")=="stair":
                room_basis=f"Treppenraumquerschnitt · {fmt(r['area'])} m²"
            x=check("room:"+r["uid"],title,room_basis,
                    r["stamp"],r["id"])
            use,unit=room_use(r,changes)
            x.entry.update(cadUse=cad_use(r),cadUnit=bool(r.get("unitRef")),use=use)
            if use:
                origin="Heft" if x.inputs("use") and not r.get("access") else "CAD"
                x.lines.append(origin+" · Nutzung "+USE_NAMES.get(use,use))
            if not r.get("access") and (not use or not unit or (not x.inputs("unit") and not r.get("unitRef"))):
                x.need("Nutzung und Einheitenzuordnung offen")
            x.entry["access"]=r.get("access")
            if r.get("access"):
                x.lines.append("CAD · Gemeinsame Erschließung · "+r["name"])
            else:
                x.lines.append("CAD-Einheit "+(str(r["unit"]) or "ohne Zuordnung")+" · Höhe aus "+f["finishSource"])
                if r.get("unitRef"):
                    x.lines.append("Einheitenbezug · "+("Heft "+unit if x.inputs("unit") else "CAD je Geschoss"))
            x.finish(False)
            if not x.needs and not x.v:
                x.entry["status"]="estimate"
            if r.get("access")=="stair":
                # A cross-section of a continuous stairwell is not a closed receiver.
                continue
            for section,fn in [("envelope",facade),("plant",services),("hall",reverberation),("flight",impact_special)]:
                if section=="envelope" and not r["exterior"] and not f["topFloor"]:
                    continue
                stamp=digest([r["stamp"],r["exterior"],f["topFloor"],f.get("transform")])
                for x in scenarios(section+":"+r["uid"],title,room_basis,stamp,r["id"],room=r["uid"]):
                    sources(x,section,r,f,profile,components)
                    if section=="envelope":
                        if any(f["walls"][s["wall"]].get("openingIssues") for s in r["exterior"]):
                            x.need("Fassadenöffnung außerhalb der Wand oder im Konflikt · Modellprüfung")
                            x.finish()
                            continue
                        if use=="sleep":
                            x.derive("sleep",True,"CAD · Nachtfall für Schlafraum")
                        solids={(materials or {}).get("type:"+f["walls"][s["wall"]]["assembly"],{}).get("rw")
                                for s in r["exterior"]}
                        if len(solids)==1 and None not in solids:
                            rw=solids.pop()
                            x.derive("solid",rw,f"Außenwand · Rw {fmt(rw)} dB · Planungswert")
                            if "solid" in x.entry.get("derived",{}):
                                x.need("Außenwandwert als Planungsansatz prüfen")
                    fn(x,r,f,changes,model,profile)
                    x.finish()
        pairs=defaultdict(list)
        for c in f["cases"]:
            pairs[c["pair"]].append(c)
            if any("Tür" in t for t in c["missing"]):
                a,b=(f["rooms"][c[i]] for i in ("a","b"))
                x=check("door:"+c["id"],label+" · "+describe(a)+" / "+describe(b),
                        f"Öffnung {fmt(c['opening'])} m² · Wand {fmt(c['net'])} m²",c["stamp"],
                        f["walls"][c["wall"]]["id"],case=c["id"],rooms=[a["uid"],b["uid"]])
                required(x,profile,model)
                if not all(confirmed_room(r,changes,model) for r in (a,b)):
                    x.need("Erschließung und Raumnutzung beider Seiten bestätigen")
                if c["segments"]>1 or any("Fenster" in t for t in c["missing"]):
                    x.need("Teilflächen und gemischte Öffnungen gesondert prüfen")
                uses=[room_use(r,changes) for r in (a,b)]
                door_input(x,c,a,b,changes,profile,components)
                if not any(u=="corridor" for u,_ in uses) or uses[0][1]==uses[1][1]:
                    x.need("Gemeinsamer Zugang und getrennte Einheiten nicht belegt")
                if x.v.get("situation")=="lobby" and not all(u=="corridor" for u,_ in uses):
                    x.need("Geschlossenen Vorflur als Erschließung bestätigen")
                if x.v.get("situation")=="direct" and not any(u in USE for u,_ in uses):
                    x.need("Zugang zum Aufenthaltsraum prüfen")
                wall=(materials or {}).get("type:"+f["walls"][c["wall"]]["assembly"],{})
                if wall.get("rw") is not None:
                    x.derive("solid",wall["rw"],f"Wand direkt · Rw {fmt(wall['rw'])} dB · ohne Flanken")
                if f["walls"][c["wall"]].get("openingIssues"):
                    x.need("Öffnungsgeometrie widersprüchlich · Modellprüfung")
                else:
                    door_checks(x,c)
                x.finish()
        for pid,parts in pairs.items():
            first=parts[0]
            a,b=(f["rooms"][first[i]] for i in ("a","b"))
            area=sum(c["effective"] for c in parts)
            x=check("pair:"+pid,label+" · "+describe(a)+" / "+describe(b),
                    f"{len(parts)} Abschnitte · {fmt(area)} m² brutto · {fmt(sum(c['net'] for c in parts))} m² netto",
                    digest([c["stamp"] for c in parts]),f["walls"][first["wall"]]["id"],
                    cases=[c["id"] for c in parts],rooms=[a["uid"],b["uid"]],between=first["between"],access=first.get("access"))
            for c in parts:
                x.lines.append(f"W{int(f['walls'][c['wall']]['part'][4:])+1} · {fmt(c['length'])} m · "+
                               (" · ".join(c["missing"]) or target_for(c["effective"])))
            x.entry["simple"]=len(parts)==1 and not first["missing"]
            if x.entry["simple"] and not x.v:
                typ=(materials or {}).get("type:"+f["walls"][first["wall"]]["assembly"],{})
                if typ.get("construction"):
                    x.entry["derived"]={"construction":typ["construction"]}
                res=results[first["id"]]
                x.entry["status"]=res["status"]
                x.lines.extend(["Hinrichtung · "+res["direction"],"Gegenrichtung · "+res["opposite"]])
                x.needs.extend(res["reasons"])
                if res.get("conversion"):
                    x.lines.append("Flächenumrechnung R′w zu Dn,w · +"+fmt(res["conversion"])+" dB")
                if "value" in res:
                    x.lines.append(res["metric"]+" "+fmt(res["value"])+" dB")
                continue
            connection(x,changes,model,a,b,profile)
            if first.get("access"):
                x.need("Trennung zur Erschließung · Zugang und Anforderung gesondert prüfen")
            elif not first["between"]:
                x.need("Trennsituation für den Wohnungstrennwandvergleich gesondert beurteilen")
            if any(c["opening"] for c in parts):
                x.need("Öffnungen und Zugang gesondert beurteilen")
            if any(f["walls"][c["wall"]].get("openingIssues") for c in parts):
                x.need("Öffnungsgeometrie widersprüchlich · Modellprüfung")
                x.finish()
                continue
            methods={(materials or {}).get("type:"+f["walls"][c["wall"]]["assembly"],{}).get("construction") for c in parts}
            if len(methods)==1 and None not in methods:
                method=methods.pop()
                x.derive("construction",method,"CAD · "+("Massivbau" if method=="massive" else "Leichtbau"))
            if (len(parts)==1 and not first["opening"] and
                    not any("Mehrdeutig" in t or "raumhoch" in t or "Wandrest" in t for t in first["missing"])):
                x.derive("area",area,f"Gemeinsame Fläche {fmt(area)} m²")
            elif len(parts)>1:
                x.entry["segments"]=[dict(position=c["position"],net=c["net"]) for c in parts]
                x.lines.append("Teilflächen · "+", ".join(c["position"]+" "+fmt(c["net"])+" m²" for c in parts))
            needed=[name for k,name in (("area","wirksame Fläche"),("detail","Anschluss- und Teilflächenbeleg"),
                                         ("construction","Bauweise")) if not x.inputs(k)]
            if needed:
                x.need("Fehlend · "+", ".join(needed))
            elif x.v["area"]>area+.001:
                x.need("Wirksame Fläche größer als CAD-Bruttofläche")
            else:
                value=path_sum(x)
                if value is not None:
                    size=x.v["area"]
                    if first.get("access"):
                        x.outcome(target_for(size),rating(value,size),source="Erschließung · belegte Wege")
                    else:
                        x.outcome(target_for(size),rating(value,size),53,2,source="Fachlich belegte Wege · Tab. 2 Z. 13")
            x.finish()
    for key,w in types.items():
        name={"party":"Wohnungstrennwand","stair":"Treppenraumwand","exterior":"Außenwand","interior":"Innenwand",
              "cap":"Abschlussdecke","slab":"Decke","shaft":"Schacht"}.get(w["kind"],w["kind"])
        thick=w.get("width")
        hatch=w.get("hatch")
        material={"masonry":"Mauerwerk","concrete":"Beton","spz":"SPZ","timber":"Holz","steel":"Stahl",
                  "drywall":"Trockenbau","aerated":"Porenbeton"}.get(hatch,hatch or "ohne Schraffur")
        info=(materials or {}).get("type:"+key,{})
        product=(info.get("system") or info.get("material") or {}).get("name") or w.get("material")
        basis=f"{counts[key]} CAD-Bauteile"+(" · "+str(product) if product else "")
        if w["kind"] in ("slab","cap"):
            material=info.get("familyName") or product or "Baustoff offen"
            if "finishMm" in w:
                material+=" · "+fmt(w["finishMm"])+" mm Auflage"
        x=check("type:"+key,f"{name} · {thick or '–'} mm · {material}",basis,key,w["id"],slab=w["kind"]=="slab")
        x.entry["quantity"]=counts[key]
        x.entry.update({k:v for k,v in info.items() if k not in ("lines","issue")})
        x.lines.extend(info.get("lines",[]))
        if info.get("issue"):
            x.need(info["issue"])
        if info.get("floorIssue"):
            x.need(info["floorIssue"])
        if not info:
            for layer in (w.get("layers",[])+w.get("finish",[])):
                x.lines.append(f"{layer.get('material') or 'Baustoff offen'} · {layer.get('mm','–')} mm · {layer.get('density','–')} kg/m³")
        if thick and x.inputs("density"):
            x.lines.append("Masse der homogenen Schicht "+fmt(thick*x.v["density"]/1000)+" kg/m²")
        if not info.get("construction") and not x.inputs("construction"):
            x.need("Bauweise nicht eindeutig")
        if not info.get("system") and not x.inputs("product","source","rw") and "rw" not in info:
            x.need("Schalldämmung des konkreten Aufbaus nicht belegt")
        x.finish()
        if not x.needs and (info.get("system") or info.get("rw") is not None) and "type:"+key not in changes:
            x.entry["status"]="estimate"
    floors={r["uid"]:f for f in g["floors"] for r in f["rooms"]}
    for link in g["vertical"]:
        vertical_checks(link,rooms,changes,model,profile,check,materials,floors,structure)
    for link in g["diagonal"]:
        a,up=rooms[link["a"]]
        b,down=rooms[link["b"]]
        basis=f"Möglicher Eckkontakt · Abstand {fmt(link['gap'])} m · keine direkte Fläche"
        x=check("diagonal:"+link["id"],up+" → "+down,basis,digest(link),a["id"],rooms=[a["uid"],b["uid"]])
        connection(x,changes,model,a,b,profile)
        value=path_sum(x)
        if value is not None:
            x.outcome("Dn,w",value,53,2,source="Diagonale Flanken · Bezug Tab. 2 Z. 13 prüfen")
        x.finish()
    scope=scope_checks(g,items,results,changes)
    return dict(items=items,scope=scope,counts=dict(Counter(k.split(":")[0] for k in items)),
                between=sum(i.get("between",False) for i in items.values()),
                status=dict(Counter(i["status"] for i in items.values())))
