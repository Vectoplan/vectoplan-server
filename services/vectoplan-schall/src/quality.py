"""Physical and topological consistency of the CAD extract, independent of evidence and targets."""
from collections import Counter
from math import hypot, isclose

from .rules import cad_use

QUALITY_LABELS = {"ok":"Plausibel", "review":"Auffällig", "error":"Widerspruch", "unknown":"Zuordnung fehlt"}


def assessment(errors, missing, review):
    status = "error" if errors else "unknown" if missing else "review" if review else "ok"
    return dict(status=status, reasons=list(dict.fromkeys(errors+missing+review)))


def wall_quality(c, wall, room_checks, material):
    errors, missing, review = [], [], []
    length = hypot(c["end"][0]-c["start"][0], c["end"][1]-c["start"][1])/1000
    errors.extend(wall.get("openingIssues",[]))
    if (min(length,c["height"],wall["width"])<=0 or not isclose(length,c["length"],abs_tol=.00001)
            or not isclose(c["gross"],length*c["height"],abs_tol=.00001)):
        errors.append("Wandmaße und Kontaktfläche widersprechen sich")
    if (c["opening"]<0 or c["net"]<0 or not isclose(c["gross"],c["net"]+c["opening"],abs_tol=.000002)):
        errors.append("Öffnungsbilanz fehlerhaft")
    elif not c["net"]:
        review.append("Öffnung über die gesamte Kontaktfläche")
    if any(v["status"]=="error" for v in room_checks):
        errors.append("Widerspruch in der Raumgeometrie")
    if any(v["status"]=="unknown" for v in room_checks):
        missing.append("Raum oder Einheit nicht zugeordnet")
    if not material.get("family") and not material.get("system") and not material.get("mass"):
        missing.append("Materialfamilie fehlt")
    if material.get("cadIssue"):
        review.append(material["cadIssue"])
    if wall.get("kind")=="party" and not c["between"] and not c.get("access"):
        review.append("Wohnungstrennwand innerhalb einer Einheit")
    if wall.get("kind")=="interior" and c["between"]:
        review.append("Innenwand trennt zwei Einheiten")
    if c["length"]<.05:
        review.append("Kontakt kürzer als 50 mm")
    for line in c["missing"]:
        if line=="Mehrdeutige Zuordnung":
            errors.append(line)
        if line=="Wand nicht raumhoch" or "durchbrochen" in line:
            review.append(line)
    return assessment(errors,missing,review)


def quality(geometry, materials):
    rooms, walls, decks, types = {}, {}, {}, {}
    openings = {}
    issues = list(geometry["issues"])
    for f in geometry["floors"]:
        attached = {c["wall"] for c in f["cases"]}
        for w,contact in zip(f["walls"],f.get("contacts",[])):
            for i,(op,check) in enumerate(zip(w["openings"],contact["checks"])):
                openings[w["id"]+"#"+str(i)]=dict(assessment(check["reasons"],[],[]),
                    part=check["part"],wall=w["id"],position=f"W{int(w['part'][4:])+1} · {op['type']} {i+1}")
        for j,w in enumerate(f["walls"]):
            if w["kind"] in ("party","stair") and j not in attached:
                issues.append(f"G{f['building']} · {f['name']} · W{int(w['part'][4:])+1} ohne Raumkontakt")
        for i,r in enumerate(f["rooms"]):
            errors, missing, review = [], [], []
            if min(r["area"],r["height"],r["volume"])<=0 or r["openingArea"]>r["wallArea"]+.001:
                errors.append("Raummaße oder Öffnungsbilanz fehlerhaft")
            for other in r.get("overlap",[]):
                errors.append("Raum überlappt "+f["rooms"][other]["name"])
            if not cad_use(r):
                missing.append("Raumnutzung nicht eindeutig")
            if not r.get("access") and not r.get("unitRef"):
                missing.append("CAD-Einheit fehlt")
            if i in f["unassigned"]:
                review.append("Kein Wandkontakt erkannt")
            rooms[r["uid"]] = assessment(errors,missing,review)
        for c in f["cases"]:
            w = f["walls"][c["wall"]]
            checks = [rooms[f["rooms"][c[k]]["uid"]] for k in ("a","b")]
            walls[c["id"]] = wall_quality(c,w,checks,materials.get("type:"+w["assembly"],{}))
        types[f["plate"]["assembly"]] = f["plate"]
    room_area = {r["uid"]:r["area"] for f in geometry["floors"] for r in f["rooms"]}
    for link in geometry["vertical"]:
        errors, missing, review = [], [], []
        a,b = link["a"],link["b"]
        if link["area"]<0 or link["area"]+link["holes"]>min(room_area[a],room_area[b])+.00001:
            errors.append("Überdeckung größer als der kleinere Raum")
        if not link["area"] or link["holes"]>.000001:
            review.append("Deckenöffnung im Kontakt")
        if link["offset"]:
            review.append("Teilüberdeckung der Räume")
        if not types[link["plate"]].get("width"):
            missing.append("Dicke der Geschossdecke fehlt")
        plate=materials.get("type:"+link["plate"],{})
        if plate.get("cadIssue"):
            review.append(plate["cadIssue"])
        for uid in (a,b):
            if rooms[uid]["status"]=="unknown":
                missing.append("Raum oder Einheit nicht zugeordnet")
            elif rooms[uid]["status"]=="error":
                errors.append("Unplausible Raumabmessungen")
        decks[link["id"]] = assessment(errors,missing,review)
    groups = dict(rooms=rooms,walls=walls,decks=decks,openings=openings)
    return dict(**groups,issues=issues,labels=QUALITY_LABELS,
                counts={name:dict(Counter(v["status"] for v in items.values())) for name,items in groups.items()})
