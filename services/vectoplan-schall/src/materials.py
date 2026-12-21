"""Join CAD and Library by identity. Planning values never constitute project approval."""
from math import log10
from .rules import rounded
from .library_floor import FLOOR
from .library_junctions import JUNCTIONS


def junction_system(entry, system, library, width):
    """Keep the porous exterior product out of the generic rigid-masonry path."""
    spec=JUNCTIONS["systems"].get(system["id"])
    if not spec:
        return
    if (width!=spec["width"] or system["rw_db"]!=spec["rw"]
            or system["rdk"].replace(",",".")!=str(spec["rdk"])):
        entry["issue"]="Produktstand für den Außenwandanschluss prüfen"
        return
    rho=1000*spec["rdk"]-spec["classInterval"]/2
    inside,outside=spec["internalPlaster"],spec["externalPlaster"]
    mass=rho*width/1000+inside+outside
    entry.update(junctionSystem=spec,mass=mass)
    lines=entry["lines"]
    lines.extend([f"Stoßstellen · m′ = {number(rho)} kg/m³ × {number(width/1000)} m + {inside} + {outside} kg/m² Putz = {number(mass)} kg/m² · Planungsannahme",
                  "Schlagmann · Baulicher Schallschutz · S. 51–52, 65–67, 80–81, 87–88 · "+JUNCTIONS["source"]])
    if not library or not library.get("junctionValues"):
        return
    values=library["junctionValues"]
    if (not isinstance(values,dict) or library.get("junctionRevision")!=JUNCTIONS["revision"]
            or not set(values)<=spec["details"].keys()):
        entry["issue"]="Anschlussdetail und Stand der Library prüfen"
        return
    for key,v in values.items():
        if (not isinstance(v,dict) or v.get("applicable") is not True
                or not all(isinstance(v.get(k),str) and v[k].strip() and len(v[k])<=300 for k in ("source","conditions"))
                or not all(type(v.get(k)) in (int,float) and -20<=v[k]<=80 for k in ("Ff","corner"))):
            entry["issue"]="Prüfwerte und Geltung des Anschlusses prüfen"
            return
        lines.append(f"{spec['details'][key]['label']} · K Ff {number(v['Ff'])} dB · K Fd = K Df {number(v['corner'])} dB · {v['source']} · {v['conditions']}")
    entry["junctionValues"]=values


def floating_screed(mass, stiffness):
    """DIN 4109-34, 4.5.4.2.1, floating cement or calcium sulphate screed."""
    if 60<=mass<=160 and 6<=stiffness<=50:
        return rounded(13*log10(mass)-14.2*log10(stiffness)+20.8)


def floor_proposal(w,catalog):
    """Unbound CAD heights get a comparison only. Never feed this into a check."""
    if w.get("library") or w.get("layers") or w.get("finish") or w.get("material") not in ("concrete","concrete_2300"):
        return
    materials={m["id"]:m for m in catalog["materials"]+catalog.get("floorInsulation",[])}
    finish=FLOOR["layers"][:-1]
    cover,screed,impact,fill=finish
    rest=w["finishMm"]-sum(l.get("mm",0) for l in finish)
    if not fill["minMm"]<=rest<=fill["maxMm"] or not all(l["material"] in materials for l in finish):
        return
    mass=screed["mm"]*materials[screed["material"]]["density_kg_m3"]/1000
    spec=materials[impact["material"]]
    stiff=spec["stiffness"].get(str(impact["mm"]))
    delta=floating_screed(mass,stiff) if stiff else None
    if delta is not None:
        return dict(name=FLOOR["name"],thicknesses=[cover["mm"],screed["mm"],impact["mm"],rest],
                    mass=mass,stiffness=stiff,delta=delta,source=spec["source"])


def finish_values(w, fields, catalog, entry):
    options=catalog.get("floorInsulation",[])
    entry.update(insulationOptions=options,finishMm=w["finishMm"])
    layers=w.get("finish",[])
    lines=entry["lines"]
    lines.append("Fußbodenaufbau · "+number(w["finishMm"])+" mm")
    if not (fields.keys() & {"impactDelta","floating","insulation","stiffness","screedMass","insulationMm"}):
        proposal=floor_proposal(w,catalog)
        if proposal:
            entry["floorProposal"]=proposal
            lines.append("Library · unverbindliche Variante, nicht angesetzt · "+proposal["source"])
    if layers and (not all(type(l.get("mm")) in (int,float) and l["mm"]>0 for l in layers)
                   or abs(sum(l["mm"] for l in layers)-w["finishMm"])>1):
        entry["floorIssue"]="Schichtsumme des Fußbodens weicht vom CAD-Aufbau ab"
        lines.append(entry["floorIssue"])
        return
    screeds=[l for l in layers if l.get("role") in ("cement_screed","calcium_sulphate_screed")]
    products={p["id"]:p for p in options}
    isolators=[l for l in layers if l.get("role")=="impact" or l.get("material") in products]
    mass=fields.get("screedMass")
    stiff=fields.get("stiffness")
    product=fields.get("insulation")
    thickness=fields.get("insulationMm")
    if len(screeds)==1 and mass is None:
        layer=screeds[0]
        if type(layer.get("density")) in (int,float):
            mass=layer["mm"]*layer["density"]/1000
    if len(isolators)==1:
        layer=isolators[0]
        if not product:
            product=layer.get("material") if layer.get("material") in products else None
            thickness=layer["mm"]
            if stiff is None:
                stiff=layer.get("stiffness")
    if product:
        spec=products.get(product)
        value=spec and spec["stiffness"].get(str(int(thickness or 0)))
        if not value or int(thickness)!=thickness or thickness>=w["finishMm"] or stiff not in (None,value):
            entry["floorIssue"]="Lieferdicke und Steifigkeit der Trittschalldämmung prüfen"
            lines.append(entry["floorIssue"])
            return
        stiff=value
        lines.append(spec["name"]+" · "+number(thickness)+" mm · "+spec["source"])
    if len(isolators)>1 or len(screeds)>1:
        lines.append("Mehrlagiger Aufbau · bewertete Verbesserung separat belegen")
        return
    if "impactDelta" in fields:
        lines.append("Belegte Vorgabe ΔLw · "+number(fields["impactDelta"])+" dB · hat Vorrang vor der Estrichprognose")
        return
    order=[l.get("role") for l in layers]
    while order and order[0]=="cover":
        order.pop(0)
    continuous=(len(screeds)==len(isolators)==1 and len(order)>=2 and
                order[0] in ("cement_screed","calcium_sulphate_screed") and order[1]=="impact" and
                all(role in ("insulation","fill") for role in order[2:]))
    library=w.get("library") or {}
    if continuous and library.get("floating"):
        lines.append("Library · eine durchgehende Dämmlage, weitere Schichten ohne Federwirkung · Ausführung prüfen")
    if fields.get("floating") is False or not all(type(v) in (float,int) for v in (mass,stiff)) or not (fields.get("floating") or
            (continuous and (len(layers)==2 or library.get("floating")))):
        if "impactDelta" not in fields:
            lines.append("Schwimmender Estrich, Masse und dynamische Steifigkeit oder ΔLw fehlen")
        return
    delta=floating_screed(mass,stiff)
    if delta is not None:
        entry.update(screedMass=mass,stiffness=stiff)
        entry["impactDelta"]=delta
        lines.append(f"DIN 4109-34 Gl. 3 · ΔLw = 13 lg({number(mass)}) − 14,2 lg({number(stiff)}) + 20,8 = {number(delta)} dB · Prognose")
    else:
        lines.append("Estrich oder Dämmung außerhalb des Rechenbereichs · ΔLw separat belegen")


def number(value):
    return f"{value:.3f}".rstrip("0").rstrip(".").replace(".",",")


def concrete_values(mass, slab):
    values = {}
    if 65 < mass < 720:
        values["rw"] = 30.9 * log10(mass) - 22.2
    if slab and 100 <= mass <= 720:
        values["bare"] = 164 - 35 * log10(mass)
    return values


def layers(w, aliases, entry):
    lines = entry["lines"]
    for field, title in (("layers","Schichten"), ("finish","Auflage")):
        total = depth = 0
        complete = True
        for layer in w.get(field, []):
            ref = str(layer.get("material") or "")
            material = aliases.get(ref.casefold(), {})
            thickness = layer.get("mm")
            rho = layer.get("density")
            source = "Library · Planungswert" if layer.get("planning") else "CAD"
            if rho is None and not w.get("library"):
                rho = material.get("density_kg_m3")
                source = "Library · Planungswert"
            label = title + " · " + (material.get("name") or ref or "Baustoff offen")
            if not all(type(v) in (float,int) and 0<v<=limit for v,limit in ((rho,30000),(thickness,10000))):
                complete = False
                lines.append(label+" · Dicke oder Rohdichte prüfen")
                continue
            mass = thickness * rho / 1000
            depth += thickness
            total += mass
            lines.append(f"{label} · {number(thickness)} mm × {number(rho)} kg/m³ / 1000 = {number(mass)} kg/m² · {source}")
        if field == "layers" and complete and depth:
            if w.get("width") and abs(depth-w["width"])>1:
                entry["issue"] = "Schichtsumme und CAD-Dicke weichen um mehr als 1 mm ab"
            else:
                entry["mass"] = total
                lines.append("Schichtsumme ohne Auflage · "+number(total)+" kg/m²")


def resolve_materials(geometry, changes, catalog):
    resolved = changes.copy()
    info = {}
    if not catalog:
        if any(v.get("system") for v in changes.values()):
            raise ValueError("Materialbibliothek fehlt. Produktzuordnung prüfen.")
        return resolved, info
    aliases = {key.casefold(): row for row in catalog["materials"] for key in [row["id"], *row["aliases"]]}
    families = catalog.get("families", {})
    by_material = {v["planningMaterial"]: k for k,v in families.items() if v.get("planningMaterial")}
    systems = {row["id"]: row for row in catalog["systems"]}
    for floor in geometry["floors"]:
        for w in [*floor["walls"], floor["plate"],*([floor["cap"]] if floor.get("cap") else [])]:
            key = "type:" + w["assembly"]
            if key in info:
                continue
            entry = info[key] = {"lines": [], "options": []}
            lines = entry["lines"]
            width = w.get("width")
            entry["width"]=width
            hatch = str(w.get("hatch") or "").casefold()
            ref = str(w.get("material") or "").strip()
            fields = changes.get(key, {})
            explicit = systems.get(ref)
            library = w.get("library")
            if library:
                lines.append(f"Library · {library['name']} V{library['version']}")
                if library.get("source"):
                    lines.append(library["source"])
                if library.get("product") and library["product"] != explicit:
                    entry["issue"] = "Produktstand der Library geändert · Zuordnung prüfen"
            material = aliases.get(ref.casefold()) if ref else aliases.get(hatch)
            family = explicit["family"] if explicit else by_material.get((material or {}).get("id"),hatch)
            group = families.get(family,{})
            if group:
                entry.update(family=family, familyName=group["name"])
                if group.get("construction") and not w.get("layers"):
                    entry["construction"] = group["construction"]
                lines.append("CAD · "+group["name"]+" · "+({"massive":"Massivbau","light":"Leichtbau"}.get(
                    entry.get("construction"),"Aufbau gesondert beurteilen")))
            if ref and not explicit and not material:
                entry["issue"] = "Unbekannte CAD-Materialreferenz · "+ref
            if not width or width<=0:
                entry["issue"] = "Bauteildicke prüfen"
            layers(w,aliases,entry)
            if library and len(w["layers"])==1 and w["layers"][0].get("material")=="concrete_2300" and entry.get("mass"):
                entry.update(family="concrete",construction="massive",rigid=True,
                             **concrete_values(entry["mass"],w is floor["plate"]))
                lines.append("Stahlbeton · DIN 4109-32 · Rohbauteil, Planungswert")
            if "finishMm" in w:
                finish_fields=fields
                if library and "impactDelta" in library and "impactDelta" not in fields:
                    finish_fields=dict(fields,impactDelta=library["impactDelta"])
                finish_values(w,finish_fields,catalog,entry)
            if library and library.get("source") and not explicit and not entry.get("issue"):
                for field,label,limit in (("rw","Rw",140),("bare","Ln,eq,0,w",160),("impactDelta","ΔLw",100)):
                    val=library.get(field)
                    if (field not in fields and type(val) in (float,int) and (val>0 or field=="impactDelta")
                            and 0<=val<=limit and (field=="rw" or "finishMm" in w)):
                        entry[field]=val
                        lines.append(f"Library · {label} {number(val)} dB · Projektwert, Ausführung prüfen")
            if entry.get("issue"):
                entry["cadIssue"]=entry["issue"]
            if explicit and (width!=explicit["width_mm"] or (hatch and hatch!=explicit["family"]) or w.get("layers")):
                entry["cadIssue"]="CAD-Aufbau und Produktreferenz widersprechen sich"
            for row in systems.values():
                if row.get("role") and row["role"] != w.get("kind"):
                    continue
                if row.get("nonBearing") and w.get("bearing") is not False:
                    continue
                if row["width_mm"] == width and row["family"] == family and (not explicit or explicit is row):
                    entry["options"].append(row)
            selected = fields.get("system") or (ref if explicit else None)
            propose = (not selected and not ref and not fields.get("product") and "rw" not in fields
                       and not w.get("layers") and hatch=="spz" and w.get("kind") in ("party","stair")
                       and len(entry["options"])==1 and not entry.get("issue"))
            chosen=entry["options"][0]["id"] if propose else selected
            if chosen:
                system = systems.get(chosen)
                if (not system or system not in entry["options"] or w.get("layers") or entry.get("issue")
                        or (explicit and hatch and hatch != system["family"])):
                    entry["issue"] = "Bibliotheksaufbau und CAD-Wand stimmen nicht überein"
                    resolved[key] = dict(fields, confirmed=False)
                    continue
                entry.update(fromCAD=ref==chosen,construction="massive",rw=system["rw_db"],rigid=system.get("rigid",False))
                entry["proposal" if propose else "system"]=system
                source = system["source"] + " · " + system["edition"]
                lines.extend([("Vorschlag · Ausführung offen" if propose else "CAD-Referenz" if explicit else "Projektzuordnung")+" · "+system["name"]+
                              " · RDK "+system["rdk"]+" · Rw "+number(system["rw_db"])+" dB",
                              system["conditions"], source])
                if "mass_kg_m2" in system:
                    entry["mass"] = system["mass_kg_m2"]
                    lines.append(f"Flächenbezogene Masse mit Putz {system['mass_kg_m2']} kg/m²")
                if system.get("massSource"):
                    lines.append("Masse einschließlich Putz · "+system["massSource"])
                junction_system(entry,system,library,width)
                if not fields or propose:
                    continue
                effective = resolved[key] = dict(fields, product=system["name"], source=source,
                                                 rw=system["rw_db"], construction="massive")
                effective.pop("density", None)
                if fields and fields.get("catalog") != catalog["fingerprint"]:
                    effective["confirmed"] = False
                    entry["issue"] = "Produktstand der Library prüfen und erneut bestätigen"
            elif entry["options"] and not fields.get("product") and not w.get("layers"):
                for option in entry["options"]:
                    lines.append("Möglicher Aufbau · "+option["name"]+" · RDK "+option["rdk"]+
                                 " · Rw "+number(option["rw_db"])+" dB · "+option["conditions"])
                lines.append("Produkt und Ausführung nicht im CAD belegt. Kein Ansatz als Bauwert.")
            if material and not chosen and not w.get("layers") and not fields.get("product"):
                rho = material["density_kg_m3"]
                entry["material"] = material
                lines.append(f"Library · {material['name']} · {rho} kg/m³ · Planungswert"+
                             (" nach CAD-Schraffur" if not ref else " nach CAD-Material"))
                lines.append(material["source"])
                if width and width>0 and "density" not in fields:
                    mass = width * rho / 1000
                    entry["mass"] = mass
                    lines.append(f"m′ = {number(width)} mm × {number(rho)} kg/m³ / 1000 = {number(mass)} kg/m²")
                    if group.get("method") == "solidConcrete" and not entry.get("issue"):
                        values = concrete_values(mass,w is floor["plate"])
                        entry.update(values)
                        entry["rigid"]=True
                        for name,formula in (("rw","Rw = 30,9 lg(m′ / 1 kg/m²) − 22,2"),
                                             ("bare","Ln,eq,0,w = 164 − 35 lg(m′ / 1 kg/m²)")):
                            if name in values:
                                lines.append(f"{formula} = {number(values[name])} dB · DIN 4109-32 · Rohbauteil, Planungswert")
            if fields and not chosen:
                effective = resolved[key] = dict(fields)
                if entry.get("material") and entry.get("rw") is not None:
                    effective.setdefault("product",entry["material"]["name"])
                if entry.get("construction"):
                    effective.setdefault("construction", entry["construction"])
                if entry.get("issue") or (fields.get("catalog") and fields["catalog"]!=catalog["fingerprint"]):
                    effective["confirmed"] = False
                    entry.setdefault("issue","Library-Stand geändert · Aufbau prüfen")
            if (not chosen and not entry.get("issue") and fields.get("confirmed") and fields.get("shared")
                    and fields.get("product") and fields.get("source") and fields.get("stamp")==w["assembly"]
                    and fields.get("catalog")==catalog.get("fingerprint")):
                if "rw" in fields:
                    entry["rw"]=fields["rw"]
                if "mass" in fields:
                    entry["mass"]=fields["mass"]
                elif fields.get("density") and width:
                    entry["mass"]=fields["density"]*width/1000
                if fields.get("construction"):
                    entry["construction"]=fields["construction"]
                if fields.get("homogeneous") and ("mass" in fields or "density" in fields or w.get("layers")):
                    entry["rigid"]=entry.get("construction")=="massive"
                elif any(k in fields for k in ("mass","density","rw")):
                    entry["rigid"]=False
    return resolved, info
