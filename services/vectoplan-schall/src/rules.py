"""Typed preliminary checks. No target is inferred from a room name or a CAD hatch."""
import math
import re
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

ENGINE = "schall-2.10"
NUMBERS = {
    "mass":(1,10000),"stiffness":(1,1000),"screedMass":(1,2000),"insulationMm":(1,500),
    "windowRw":(1,140),"unitRw":(1,140),
    "density":(1,30000),"thickness":(1,10000),"extra":(-40,80),"area":(.001,1e6),
    "solid":(1,140),"glass":(1,140),"inlet":(1,160),"roof":(1,140),
    "day":(0,200),"night":(0,200),"outside":(0,200),"surface":(0,1e6),
    "bare":(1,160),"impactDelta":(-30,100),"flank":(-50,100),"impactLimit":(1,150),
    "door":(1,140),"leaf":(0,200),"technical":(0,200),"peak":(0,200),
    "objectVolume":(0,1e6),"people":(0,100000),"occupancy":(0,100),"speed":(250,450),
    "levelLimit":(0,180),"spaceVolume":(.01,1e7),"extraArea":(0,1e6),"manualT":(0,100),
    "orientation":(-360,360),"limit":(0,160),"improvement":(-50,80)
}
FLAGS = {"floating","homogeneous","includeInternal","rigid","acceptRooms","confirmed","reverse","shared","inspection","sleep","required","measured","bridge",
         "excluded","detached","fixed","permanent","verified","airOnly","decoupled","existing","documented"}
TEXT = set(("insulation ceiling unitSystem windowSystem flightSystem plantSystem componentsSource roomStamp "
            "source rule stamp model note label relation kind law date location agreement use unit system catalog support product "
            "construction junction justification situation mode application reference report name quality "
            "zone absorption bandWall bandFloor bandCeiling bandOpening objects audience damping "
            "junctions additional pathways ratings detail field scenario evidence authority installer "
            "provider inspectionDate sourceType measure statusText type targetMetric party profile").split())
USE = {"living":"Aufenthalt","sleep":"Schlafen","kitchen":"Wohnküche","office":"Arbeit",
       "class":"Unterricht","other":"Sonstiger Schutzraum"}
ANCILLARY = {"side","corridor","bath","service","cook"}
KINDS = {"room","type","vertical","diagonal","envelope","plant","hall","door","pair","site","flight"}


def valid_key(key):
    return key=="profile" or (":" in key and key.split(":",1)[0] in KINDS
          and bool(re.fullmatch(r"[a-z]+:[0-9a-f]{24}",key)))


def series(value, size=None, minimum=-100, maximum=200):
    if not value or not isinstance(value,str):
        raise ValueError("Werte fehlen")
    tokens=re.split(r"[;\s]+",value.strip())
    if not 1<=len(tokens)<=80 or (size and len(tokens)!=size):
        raise ValueError(f"{size or '1–80'} Werte erforderlich")
    values=[float(x.replace(",",".")) for x in tokens]
    if not all(minimum<=n<=maximum for n in values):
        raise ValueError("Reihe außerhalb des Wertebereichs")
    return values


def rounded(value, digits=1):
    return float(Decimal(str(value)).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP))


def annual(profile):
    try:
        stichtag=date.fromisoformat(profile.get("date",""))
    except ValueError:
        return False
    return (stichtag >= date(2025,11,20) and profile.get("law")=="by25" and profile.get("kind")=="mfh"
            and bool(profile.get("confirmed")) and bool(profile.get("source","").strip()))


def target_for(area):
    return "Dn,w" if area<10 else "R′w"


def compare(value, target, safety, upper=False):
    corrected=rounded(rounded(value)+(safety if upper else -safety))
    margin=rounded(target-corrected if upper else corrected-target)
    return dict(compared=corrected,reserve=margin,target=target,safety=safety,
                status="pass" if margin>=0 else "fail")


def rating(rw, area):
    if area<=0:
        raise ValueError("Trennfläche fehlt")
    return rw-10*math.log10(area/10) if area<10 else rw


def energetic(values):
    if not values:
        raise ValueError("Übertragungswege fehlen")
    return -10*math.log10(math.fsum(10**(-v/10) for v in values))


ROOM_NAMES = {
    "living": ("wohnen","wohnzimmer","wohnen / essen","aufenthalt"),
    "sleep": ("schlafen","schlafzimmer","kind","kinderzimmer","schlafraum"),
    "kitchen": ("wohnküche","wohnen / küche","wohnen/kochen","wohnen/essen/kochen"),
    "cook": ("küche","kochen"), "office": ("büro","arbeiten","arbeitszimmer"),
    "class": ("unterricht","klassenraum"), "side": ("abstellraum","abstellen","speisekammer"),
    "corridor": ("flur","diele","gang","eingang"), "bath": ("bad/wc","wc","bad","bad / wc","dusche"),
    "service": ("technik","technikraum","heizung")
}
USE_NAMES = {**USE,"side":"Nebenraum","corridor":"Erschließung","bath":"Sanitär",
             "service":"Technik","cook":"Arbeitsküche"}


def cad_use(room):
    if room.get("access"):
        return "corridor"
    if room.get("type")!="Raum":
        return ""
    name=re.sub(r"\s+\d+$","",room.get("name","").casefold().strip())
    return next((k for k,names in ROOM_NAMES.items() if name in names),"")


def room_use(room,changes):
    values=changes.get("room:"+room["uid"],{})
    if room.get("access"):
        return "corridor","@access"
    return values.get("use") or cad_use(room),values.get("unit","").strip() or room["unit"]


def direction(a,b,changes,vertical=False):
    # CAD unit labels may repeat across levels.
    av,au=room_use(a,changes)
    bv,bu=room_use(b,changes)
    if not au or not bu:
        return "Einheiten prüfen"
    if au==bu:
        # Distinguish E1 on adjacent CAD levels. User-assigned identical names
        # can explicitly join them (e.g. a maisonette).
        overrides=[changes.get("room:"+r["uid"],{}).get("unit","").strip() for r in (a,b)]
        distinct=vertical and a.get("unitRef") and b.get("unitRef") and a["unitRef"]!=b["unitRef"]
        if not distinct or any(overrides):
            return "Einheit über Geschosse bestätigen" if vertical else "Eigener Bereich · Vertragsziel prüfen"
    if bv in ANCILLARY:
        return "Nebenraum · Bauteilqualität prüfen"
    if bv not in USE or av not in (set(USE)|ANCILLARY):
        return "Raumnutzung offen"
    if av=="service" or bv=="other":
        return "Sondernutzung prüfen"
    return "Schutzraum"


def confirmed_room(r,changes,model):
    v=changes.get("room:"+r["uid"],{})
    if v:
        return bool(v.get("confirmed") and v.get("stamp")==r["stamp"] and v.get("model")==model)
    profile=changes.get("profile",{})
    return bool(profile.get("acceptRooms") and profile.get("model")==model and annual(profile)
                and cad_use(r) and (r.get("unitRef") or r.get("access")))


def prepare_wall(f,case,changes,model,inputs,wall):
    """Resolve shared, evidenced inputs only for an explicitly assigned construction."""
    w=f["walls"][case["wall"]]
    spec=changes.get("type:"+w["assembly"],{})
    values=dict(inputs)
    resolved=dict(wall)
    shared=(spec.get("shared") and spec.get("confirmed") and spec.get("construction")=="massive"
            and spec.get("product","").strip() and spec.get("source","").strip()
            and spec.get("model")==model and spec.get("stamp")==w["assembly"])
    if shared and not any(k in wall for k in ("rw","source")):
        resolved=dict(spec)
    if shared and spec.get("junction","").strip():
        for k,v in spec.items():
            if k[:1] in ("0","1","2","3"):
                if inputs.get("reverse"):
                    suffix={"send":"receive","receive":"send","Fd":"Df","Df":"Fd"}.get(k[1:],k[1:])
                    k=k[0]+suffix
                values.setdefault(k,v)
        values.setdefault("source",spec["junction"])
    return values,resolved,spec if spec.get("shared") else {}


def classify(result,case,a,b,changes,model,values,spec):
    profile=changes.get("profile",{})
    if values.get("reverse"):
        a,b=b,a
    forward=direction(a,b,changes)
    reverse=direction(b,a,changes)
    area=case.get("effective",case["gross"])
    metric=target_for(area) if case.get("segments",1)==1 else "Fläche offen"
    result.update(metric=metric,direction=forward,opposite=reverse)
    if not case["missing"] and area>0:
        result["conversion"]=round(rating(0,area),4)
        if case.get("length") and case.get("height"):
            result["junctionTerms"]=[round(10*math.log10(area/length),4)
                                     for length in (case["length"],case["height"])]
    automatic=annual(profile) and forward=="Schutzraum" and case["between"] and profile.get("model")==model
    for k in ("target","compared","reserve","safety"):
        result.pop(k,None)
    if spec and (spec.get("construction")!="massive" or not spec.get("confirmed")
                 or not spec.get("product","").strip() or not spec.get("source","").strip()):
        result.update(status="open")
        for k in ("paths","rw"):
            result.pop(k,None)
        result["reasons"].append("Gemeinsamen Aufbau und Eignung für Massivbau prüfen")
        return
    if automatic and not case["missing"]:
        result.update(required=53,reference="DIN 4109-1:2018 · Tab. 2 Z. 13")
    if "rw" not in result:
        return
    value=rating(result["rw"],area)
    result.update(value=value)
    if result["status"]=="stale" or (spec and spec.get("model")!=model):
        result["status"]="stale"
        result["reasons"].append("Zuordnung und Aufbau aus vorigem Stand prüfen")
        return
    result.update(status="estimate",reasons=[])
    if not annual(profile):
        result["reasons"].append("Projektprofil und Stichtag nicht bestätigt")
    elif not all(confirmed_room(r,changes,model) for r in (a,b)):
        result["reasons"].append("Raumnutzung und Einheiten bestätigen")
    elif profile.get("model")!=model:
        result["reasons"].append("Projektprofil nach Modellwechsel prüfen")
    elif not automatic:
        result["reasons"].append(forward)
    elif spec.get("construction") and spec["construction"]!="massive":
        result["reasons"].append("Bauweise gesondert untersuchen")
    else:
        result.update(compare(value,53,2))
    if result["status"] in ("pass","fail") and values.get("target") is not None and values.get("rule","").strip() and "uncertainty" in values:
        if values.get("targetMetric","R′w")==metric:
            result["contract"]=compare(value,values["target"],values["uncertainty"])
        else:
            result["reasons"].append("Vereinbarte Kennzahl passt nicht zur Trennfläche")
