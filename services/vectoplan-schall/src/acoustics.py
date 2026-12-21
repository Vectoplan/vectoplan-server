"""Single-number pre-calculation for aligned massive rooms, no implicit material defaults."""
import math
import re
from .rules import (FLAGS, TEXT, NUMBERS, valid_key, prepare_wall, classify, ENGINE, series)
from .checks import register
from .materials import resolve_materials
from .quality import quality
from .sheets import schedules
from .junctions import wall_junctions, material
from .geometry import digest

EDGES = ("Boden", "Decke", "Wandanfang", "Wandende")
PATHS = ("Ff", "Fd", "Df")
LIMITS = {**NUMBERS,"rw":(1,140),"target":(1,140),"uncertainty":(0,30)}
for i in range(4):
    for key in ("send","receive",*PATHS):
        LIMITS[str(i)+key] = (-50,150) if key in PATHS else (1,140)


def validate(changes):
    if not isinstance(changes,dict) or len(changes)>7000:
        raise ValueError("Zu viele oder ungültige Schallpositionen.")
    for key, fields in changes.items():
        if not isinstance(fields,dict) or len(key)>550 or not (
            valid_key(key) or key.startswith("wall:") or re.fullmatch(r"[a-f0-9]{24}(:variant)?",key)
        ):
            raise ValueError("Schallposition prüfen.")
        for name,value in fields.items():
            if name in LIMITS:
                lo,hi = LIMITS[name]
                if type(value) not in (int,float) or not lo <= value <= hi:
                    raise ValueError(f"{name} muss zwischen {lo} und {hi} liegen.")
            elif name in TEXT:
                if not isinstance(value,str) or len(value)>650 or any(ord(c)<32 for c in value):
                    raise ValueError("Quellen und Bezeichnungen prüfen.")
            elif name in FLAGS:
                if type(value) is not bool:
                    raise ValueError("Bestätigung prüfen.")
            else:
                raise ValueError("Unbekannte Schalleingabe.")


def combine(paths):
    weights = [10**(-p["db"]/10) for p in paths]
    total = math.fsum(weights)
    for row,w in zip(paths,weights):
        row["share"] = 100*w/total
    return -10*math.log10(total)


def evaluate(case, wall, fields, model, preliminary=False):
    reasons = list(case["missing"])
    result = {"status":"open", "reasons":reasons}
    if not fields and not wall:
        if not reasons:
            reasons.append("Rw und Beleg der Trennwand sowie Kennwerte für vier Anschlüsse fehlen")
        return result
    changed = (fields and (fields.get("stamp") != case["stamp"] or fields.get("model") != model)
               or wall and wall.get("model") != model)
    if changed:
        result["status"]="stale"
        if fields.get("relation") != case["relation"] or reasons:
            reasons.append("Geänderte CAD-Zuordnung prüfen und bestätigen")
            return result
    if wall.get("rw") is None or not wall.get("source","").strip():
        reasons.append("Trennwand · Rw und Beleg fehlen")
    if not fields.get("source","").strip():
        reasons.append("Quelle der Anschlusswerte fehlt")
    if not fields.get("confirmed") and not preliminary:
        reasons.append("Massivbau, Anschlüsse und Anwendungsbereich bestätigen")
    for i,edge in enumerate(EDGES):
        if any(str(i)+key not in fields for key in ("send","receive",*PATHS)):
            reasons.append(edge+" · Kennwerte unvollständig")
    if reasons:
        return result
    direct=wall["rw"]
    paths=[dict(edge=-1,path="Dd",db=direct+fields.get("improvement",0))]
    # Closed, single-leaf assemblies without linings. No corrections implied by CAD hatches.
    for i in range(4):
        length=case["length"] if i<2 else case["height"]
        correction=10*math.log10(case.get("effective",case["gross"])/length)  # reference length 1 m
        send,receive=fields[str(i)+"send"],fields[str(i)+"receive"]
        for path,ri,rj in (("Ff",send,receive),("Fd",send,direct),("Df",direct,receive)):
            k=fields[str(i)+path]
            paths.append(dict(edge=i,path=path,db=(ri+rj)/2+k+correction,ri=ri,rj=rj,k=k,
                              length=length,correction=correction))
    if fields.get("additional"):
        try:
            for v in series(fields["additional"],minimum=1):
                paths.append(dict(edge=-2,path="Nebenweg",db=v))
        except ValueError:
            reasons.append("Zusätzliche Wege in dB prüfen")
            return result
    rw=combine(paths)
    result.update(rw=rw,paths=sorted(paths,key=lambda v:-v["share"]),status="estimate")
    if preliminary:
        reasons.append("Starre Anschlüsse als Modellannahme")
        return result
    if changed:
        result["status"]="stale"
        reasons.append("Automatisch neu gerechnet mit bisherigen Eingaben. Zuordnung und Annahmen prüfen.")
        return result
    if "target" not in fields or "uncertainty" not in fields or not fields.get("rule","").strip():
        reasons.append("Vorgabe, Quelle oder Sicherheitsabschlag fehlt")
    else:
        adjusted=rw-fields["uncertainty"]
        reserve=adjusted-fields["target"]
        result.update(compared=adjusted,reserve=reserve,status="pass" if reserve>=0 else "fail")
    return result


def current_inputs(geometry,changes,model,catalog):
    """Rebind only verifiably unchanged decisions. Never modify the archived book."""
    out=changes.copy()
    uses=[]
    for floor in geometry["floors"]:
        for r in floor["rooms"]:
            uses.append([r["uid"],r["name"],r["type"],r.get("unitRef"),r["unit"],r.get("access"),
                         floor.get("buildingUse"),floor.get("construction")])
            key="room:"+r["uid"]
            if out.get(key,{}).get("stamp")==r["stamp"]:
                out[key]=dict(out[key],model=model)
    room_stamp=digest(sorted(uses,key=lambda item:item[0]))
    profile=changes.get("profile",{})
    if profile.get("stamp")==digest("by25/1") and profile.get("roomStamp")==room_stamp:
        out["profile"]=dict(profile,model=model)
    for key,v in changes.items():
        if (key.startswith("type:") and v.get("stamp")==key[5:] and catalog
                and v.get("catalog")==catalog["fingerprint"] and not v.get("junction")
                and not any(k[:1] in ("0","1","2","3") for k in v)):
            out[key]=dict(v,model=model)
    return out,room_stamp


def study(geometry,changes,model,catalog=None,structure=None):
    validate(changes)
    entered=changes
    changes,room_stamp=current_inputs(geometry,changes,model,catalog)
    carried=[k for k,v in changes.items() if v.get("model")!=entered[k].get("model")]
    changes,materials=resolve_materials(geometry,changes,catalog)
    # A missing type or procedure is never approved by the program. Only propose MFH
    # for exclusively residential CAD bodies with more than one explicit unit per plan.
    floors=geometry["floors"]
    housing=bool(floors) and all(f.get("buildingUse")=="housing" and
             len({r.get("unitRef") for r in f["rooms"] if r.get("unitRef")})>1 for f in floors)
    results, known = {},{"profile"}
    levels={(f["ref"],f["level"]):f for f in geometry["floors"]}
    for floor in geometry["floors"]:
        above=levels.get((floor["ref"],floor["level"]+1))
        slabs=[floor["plate"],above["plate"] if above else floor.get("cap")]
        for case in floor["cases"]:
            wall="wall:"+floor["walls"][case["wall"]]["id"]
            known.add(wall)
            for key in (case["id"],case["id"]+":variant"):
                known.add(key)
                if key.endswith(":variant") and key not in changes:
                    continue
                fields,build,spec=prepare_wall(floor,case,changes,model,changes.get(key,{}),changes.get(wall,{}))
                # Resolve matching assemblies. Product proposals remain preliminary.
                direct=material(floor["walls"][case["wall"]],materials)
                planned={}
                if not build and direct.get("rw") is not None:
                    build=dict(rw=direct["rw"],source="Library",model=model)
                    planned["rw"]=direct["rw"]
                nodes=[]
                derived,joints=wall_junctions(floor,case,levels,materials,fields.get("reverse"),nodes)
                for i in range(4):
                    sides=([slabs[i]]*2 if i<2 else
                           [floor["walls"][j] if j is not None and j!=case["wall"] else None
                            for j in nodes[i].get("walls",case["ends"][i-2])])
                    if fields.get("reverse"):
                        sides.reverse()
                    for side,part in zip(("send","receive"),sides):
                        val=material(part,materials).get("rw")
                        name=str(i)+side
                        if val is not None and name not in fields:
                            planned[name]=val
                if fields and not changes.get(key) and spec.get("junction") and spec.get("confirmed") and spec.get("model")==model:
                    fields.update(stamp=case["stamp"],model=model,relation=case["relation"],confirmed=True)
                for name,val in derived.items():
                    if name not in fields:
                        planned[name]=val
                if fields or joints:
                    fields.update({k:v for k,v in planned.items() if k!="rw"})
                # The idealised rigid model is a separate estimate. Never turn its
                # parameters into user confirmation or overwrite edited junctions.
                auto=bool(len(joints)==4 and not changes.get(key) and not spec.get("junction")
                          and not changes.get(wall) and direct.get("rw")==build.get("rw"))
                if auto:
                    fields.update(model=model,stamp=case["stamp"],relation=case["relation"],
                                  source="Starre Anschlüsse · Modellannahme")
                elif fields and not changes.get(key) and not fields.get("model"):
                    fields.update(model=model,stamp=case["stamp"],relation=case["relation"])
                results[key]=evaluate(case,build,fields,model,preliminary=auto)
                classify(results[key],case,floor["rooms"][case["a"]],floor["rooms"][case["b"]],
                         changes,model,fields,spec)
                result=results[key]
                result["nodes"]=nodes
                if auto and "rw" in result:
                    result.update(status="estimate")
                    for name in ("reserve","compared","contract","target","safety"):
                        result.pop(name,None)
                if joints:
                    result["junctions"]=joints
                if direct.get("proposal"):
                    result["candidate"]=direct["proposal"]["name"]
                    result["reasons"].append("SPZ-Vorschlag · Füllung und Putz bestätigen")
                if any(n.get("detail") for n in nodes):
                    result["reasons"].append("Produktanschluss · Einbindung und Ausführung prüfen")
                elif any(k in planned for k in derived):
                    result["reasons"].append("Starre T- und Kreuzstöße als Planungsannahme · Anschlüsse prüfen")
                if fields:
                    result["inputs"]={k:v for k,v in fields.items() if k[:1] in ("0","1","2","3")}
                if planned:
                    result["derived"]=planned
                    if "rw" in result and result["status"]!="stale":
                        for name in ("reserve","compared","contract","target","safety"):
                            result.pop(name,None)
                        result.update(status="estimate")
                        result["reasons"].append("Bibliothekswerte im Übertragungsweg · Planungsansatz prüfen")
                    if not result.get("rw") and build.get("rw") is not None:
                        partial=[]
                        for joint in joints:
                            i=str(joint["edge"])
                            if not all(i+k in fields for k in ("send","receive","Ff","Fd","Df")):
                                continue
                            for path in PATHS:
                                ri=build["rw"] if path=="Df" else fields[i+"send"]
                                rj=build["rw"] if path=="Fd" else fields[i+"receive"]
                                k=fields[i+path]
                                partial.append(dict(path=path,edge=int(i),ri=ri,rj=rj,k=k,length=joint["length"],
                                             db=(ri+rj)/2+k+10*math.log10(case["gross"]/joint["length"])))
                        if partial:
                            result["partialPaths"]=partial
                if build.get("rw") is not None:
                    result["direct"]=build["rw"]
                if not build and direct.get("options") and not direct.get("system"):
                    result["reasons"].append("Produktaufbau in den Variablen festlegen")
    index=register(geometry,changes,model,results,materials,structure,catalog)
    index["items"]["profile"]["roomStamp"]=room_stamp
    for key in carried:
        if key in index["items"]:
            index["items"][key]["carried"]=True
    if housing:
        item=index["items"]["profile"]
        item["cadKind"]="mfh"
        item["lines"].append("CAD · Wohngebäude mit mehreren Einheiten je Geschoss")
    qa=quality(geometry,materials)
    known.update(index["items"])
    analysis=dict(engine=ENGINE,catalog=(catalog or {}).get("fingerprint"),index=index,quality=qa,results=results,orphans=sorted(changes.keys()-known),
                  structuralVersion=(structure or {}).get("version",0))
    analysis["sheets"]=schedules(geometry,analysis,entered)
    return analysis
