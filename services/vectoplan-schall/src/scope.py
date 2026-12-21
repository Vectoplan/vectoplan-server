"""Separate possible contractual/special cases from active checks and signed exclusions."""
from collections import Counter
from .rules import room_use, USE, ANCILLARY


def component(x,kind,profile,components,reference=None):
    ref=reference or profile.get(kind+"System")
    if not ref:
        return
    row=next((o for o in components if o["kind"]==kind and o["id"]==ref),None)
    if not row:
        x.need("Produktverweis in der Library prüfen")
        return
    x.entry["component"]=row["name"]
    x.lines.append("Library · "+row["name"]+" · "+row["conditions"])
    if "testRw" in row:
        x.lines.append(f"Türprüfwert Rw,P {row['testRw']} dB · Einbauwert ausstehend")
    if "inlet" in row:
        x.lines.append(f"Außenluftdurchlass Dn,e,w {row['inlet']} dB · getrennt vom Betriebsgeräusch")


def sources(x,section,r,f,profile,components):
    if section=="flight":
        cores=[c for c in f.get("cores",[]) if c["stairs"]]
        x.entry["cores"]=[str(c["id"]) for c in cores]
        component(x,section,profile,components,cores[0].get("system") if len(cores)==1 else None)
    if section=="plant":
        x.entry["shafts"]=sum(c["shafts"] for c in f.get("cores",[]))
        component(x,section,profile,components)
    if section=="envelope":
        ops=[o for s in r["exterior"] for o in s.get("openings",[])]
        if ops and all(o["type"]=="Fenster" for o in ops):
            refs={o.get("system") or profile.get("windowSystem") for o in ops}
            if len(refs)==1:
                ref=refs.pop()
                component(x,"window",profile,components,ref)
                if ref==profile.get("windowSystem") and profile.get("componentsSource","").strip():
                    x.derive("glass",profile.get("windowRw"),"Fensterwert aus Projektbeleg")
                    if "glass" in x.entry.get("derived",{}) and not profile.get("confirmed"):
                        x.need("Projektweiten Fensterwert bestätigen")


def door_input(x,c,a,b,changes,profile,components):
    doors=[o for o in c.get("openings",[]) if o["type"]=="Tür"]
    if len(doors)!=1:
        return
    op=doors[0]
    kind=x.entry["doorKind"]=op.get("kind")
    access={"unit":"Wohnungseingang","stair":"Treppenraumtür","interior":"Innentür","lift":"Aufzugstür"}.get(kind)
    if access:
        x.lines.append("CAD · "+access)
    if kind=="unit" and sum(bool(r.get("access")) for r in (a,b))==1:
        private=a if b.get("access") else b
        use=room_use(private,changes)[0]
        if use=="corridor" or use in USE:
            x.derive("situation","lobby" if use=="corridor" else "direct",
                     "CAD · Zugang zum privaten Flur" if use=="corridor" else "CAD · Direkter Zugang")
        component(x,"unit",profile,components,op.get("system"))
        if profile.get("componentsSource","").strip() and op.get("system") in (None,profile.get("unitSystem")):
            x.derive("door",profile.get("unitRw"),"Türwert aus Projektbeleg")
            if "door" in x.entry.get("derived",{}) and not profile.get("confirmed"):
                x.need("Projektweiten Türwert bestätigen")


def scope_checks(g,items,results,changes):
    profile=changes.get("profile",{})
    rooms={r["uid"]:(r,f) for f in g["floors"] for r in f["rooms"]}
    covered=Counter()

    def defer(key,row,reason):
        if changes.get(key) or row["status"]!="open" or row.get("outcomes") or row.get("rw") is not None:
            return
        row.update(status="scope",scope=reason)
        if "issues" in row:
            row["issues"][:]=[reason]
        else:
            row["reasons"][:]=[reason,*row["reasons"]]
        covered[reason]+=1

    adjacent=set()
    for f in g["floors"]:
        for c in f["cases"]:
            a,b=(f["rooms"][c[i]] for i in ("a","b"))
            if c.get("access")=="stair":
                adjacent.update((a["uid"],b["uid"]))
            r=results[c["id"]]
            pair="pair:"+c["pair"]
            door="door:"+c["id"]
            ua,ub=(room_use(obj,changes)[1] for obj in (a,b))
            if (not profile.get("includeInternal") and not a.get("access") and not b.get("access")
                    and ua and ua==ub and a.get("unitRef") and a.get("unitRef")==b.get("unitRef")
                    and not any(changes.get("room:"+obj["uid"]) for obj in (a,b))):
                reason="Innerhalb einer Wohnung · vertragliches Schutzziel prüfen"
                if not changes.get(pair) and not changes.get(door) and not changes.get("wall:"+f["walls"][c["wall"]]["id"]):
                    defer(c["id"],r,reason)
                if not any(changes.get(k) for k in items[pair]["cases"]):
                    defer(pair,items[pair],reason)
                if door in items and items[door].get("doorKind")=="interior":
                    defer(door,items[door],reason)
            elif a.get("access") and b.get("access"):
                reason="Zwei gemeinsame Verkehrsflächen · Schutzziel klären"
                for key in (c["id"],pair,door):
                    if key in items or key in results:
                        defer(key,items.get(key) or results.get(key),reason)
    for k,item in items.items():
        kind=k.partition(":")[0]
        if kind not in ("flight","plant","envelope","hall") or item.get("room") not in rooms:
            continue
        r,f=rooms[item["room"]]
        use,_=room_use(r,changes)
        residential=f.get("buildingUse")=="housing"
        if not residential or not use or changes.get("room:"+r["uid"]):
            continue
        if kind=="hall" and use in ("sleep","living","kitchen","cook","bath","corridor","side") and not r.get("access"):
            defer(k,item,"Private Wohnnutzung · Anwendungsbereich und Vertrag prüfen")
        elif kind=="envelope" and use in ANCILLARY:
            defer(k,item,"Neben- oder Verkehrsraum · Außenlärmschutz klären")
        elif kind in ("flight","plant"):
            if use in ANCILLARY:
                defer(k,item,"Neben- oder Verkehrsraum · relevante Empfangsnutzung klären")
            elif kind=="flight" and r["uid"] not in adjacent:
                defer(k,item,"Keine gemeinsame Treppenraumwand erkannt · indirekte Übertragung prüfen")
            elif kind=="plant" and not profile.get("plantSystem") and not any(c.get("shafts") for c in f.get("cores",[])):
                defer(k,item,"Keine zugeordnete Anlagenquelle · Bestand prüfen")
    return dict(covered)
