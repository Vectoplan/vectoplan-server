"""Editable early design parameters. This is not a zoning or permit determination."""
import math
from .schema import number, choice, PlanError, OUTER_WALL

# BauNVO §17. None is deliberately different from a zero allowance.
PROFILES = {
    "WA": (.4,1.2,None), "WR": (.4,1.2,None), "WS": (.2,.4,None),
    "WB": (.6,1.6,None), "MI": (.6,1.2,None), "MD": (.6,1.2,None),
    "MDW": (.6,1.2,None), "MU": (.8,3,None), "MK": (1,3,None),
    "GE": (.8,2.4,10), "GI": (.8,2.4,10), "SO": (.8,2.4,10),
    "Ferienhaus": (.4,1.2,None), "Wochenendhaus": (.2,.2,None)
}
# key: initial value, allowed input range, label and unit
FIELDS={
    "grz":(.4,.01,1,"GRZ I"),"gfz":(1.2,.01,20,"GFZ"),"bmz":(None,.01,100,"BMZ"),
    "secondary":(.5,0,2,"Zuschlag GRZ"),"cap":(.8,.01,1,"GRZ II max."),
    "factor":(.4,.1,2,"Faktor H"),"boundary":(3,3,50,"Grenze · m"),
    "pitch":(30,5,80,"Dach · °"),"overhang":(.5,0,2,"Überstand · m"),
    "plinth":(0,0,15,"Geländeversatz · m"),"maxHeight":(None,1,160,"First max. · m"),
    "maxFloors":(None,1,30,"Geschosse max."),"attic":(0,0,1,"DG-Anteil BMZ"),
    "parking":(2,0,6,"Plätze / Wohnung"),"garages":(.25,0,1,"Garagenanteil"),
    "bayWidth":(2.6,2.5,4,"Stellplatz · m"),"bayDepth":(5,5,8,"Länge · m"),
    "lane":(6,6,12,"Fahrgasse · m"),"rampWidth":(3.5,2.75,8,"Rampe · m"),
    "slope":(15,5,15,"Gefälle · %"),"drop":(3,2.4,5,"TG-Tiefe · m"),
    "apron":(3,3,10,"Vorlauf · m"),"grossSpace":(30,22,55,"TG m² / Platz"),
    "basements":(1,1,4,"TG-Ebenen"),"green":(0,0,.9,"Grünanteil min.")
}
def catalogue():
    return dict(profiles=PROFILES,fields=FIELDS,order=list(FIELDS))

def rules(payload):
    options=payload.get("rules",{})
    if not isinstance(options,dict): raise PlanError("Planungswerte prüfen.")
    typ=choice(options.get("area","WA"),tuple(PROFILES))
    defaults=dict(zip(("grz","gfz","bmz"),PROFILES[typ]))
    special=options.get("largeCity",False) is True and typ not in ("GE","GI","MU","MK")
    defaults["factor"]=1 if special else .2 if typ in ("GE","GI") else .4
    r=dict(area=typ,largeCity=special)
    for k,(default,lo,hi,label) in FIELDS.items():
        val=options.get(k,defaults.get(k,default))
        r[k]=None if default is None and val is None else number(val,lo,hi,label,k in ("maxFloors","basements"))
    # GaStellV Anlage 1.1. A local ordinance may prescribe fewer spaces.
    r["parkingMode"]=choice(options.get("parkingMode","custom" if "parking" in options else "standard"),
                            ("standard","bound","custom"))
    if r["parkingMode"]!="custom":r["parking"]=.5 if r["parkingMode"]=="bound" else 2
    r["parkingLayout"]=choice(payload.get("parkingLayout","row"),("row","court"))
    r["garageMode"]=choice(payload.get("garageMode","auto"),("auto","off","prefer"))
    target=payload.get("buildingCount")
    r["buildingCount"]=None if target is None else number(target,1,80,"Gebäudezahl",True)
    r["form"]=choice(payload.get("form","auto"),("auto","open","joined"))
    r["automatic"]=payload.get("autoFloors","count" not in payload)
    if type(r["automatic"]) is not bool:raise PlanError("Geschossmodus prüfen.")
    r["count"]=1 if r["automatic"] else number(payload.get("count"),1,30,"Geschosse",True)
    r["rise"]=number(payload.get("rise",2645),2200,8000,"Geschosshöhe",True)/1000
    if typ in ("Ferienhaus","Wochenendhaus") and (r["grz"]>PROFILES[typ][0] or r["gfz"]>PROFILES[typ][1]):
        raise PlanError("Obergrenzen des Ferien- oder Wochenendhausgebiets prüfen.")
    if r["rise"]>3.5 and (r["bmz"] is None or r["maxHeight"] is None):
        r["bmz"]=min(3.5*r["gfz"],r["bmz"] or math.inf)
    if r["maxFloors"] and r["count"]>r["maxFloors"]: raise PlanError("Geschosszahl überschreitet die Vorgabe.")
    r["grz2"]=max(r["grz"],min(r["cap"],r["grz"]*(1+r["secondary"])))
    return r

def dimension(r,l,d,gap):
    # The generator uses wall axes, a 36.5 cm external wall and 20 cm roof skin.
    # Measure at the wall intersection, not the projecting eave.
    t=math.tan(math.radians(r["pitch"]))
    roof=((d+OUTER_WALL)/2)*t
    wall=r["count"]*(r["rise"]+.2)+r["plinth"]-OUTER_WALL/2*t
    weight=1 if r["pitch"]>70 else 1/3
    h=wall+roof*weight
    eave=wall if r["largeCity"] and r["pitch"]<=45 else h
    distance=max(r["boundary"],r["factor"]*h)
    eave_distance=max(r["boundary"],r["factor"]*eave)
    base=(l+OUTER_WALL)*(d+OUTER_WALL)
    volume=base*(r["count"]*(r["rise"]+.2)+r["attic"]*.5*roof)
    required=max(base/r["grz"],base*r["count"]/r["gfz"],volume/r["bmz"] if r["bmz"] else 0,
                 base/(1-r["green"]))
    # Use a common envelope in the row packer, with a rounding margin.
    w=max(gap,2*distance)+OUTER_WALL+.004
    w=max(w,math.sqrt(required+((l-d)/2)**2)-(l+d)/2+.005)
    return dict(clearance=distance,eaveClearance=eave_distance,wall=wall,roof=roof,H=h,
                ridge=wall+roof,footprint=base,volume=volume,required=required,gap=w)
