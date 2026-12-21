"""Separate assessments for site, external envelope, plant and room acoustics."""
import math
from .rules import room_use, confirmed_room, annual, rounded, series

BANDS=(125,250,500,1000,2000,4000)


def site(x):
    v=x.v
    if not x.inputs("zone","sourceType","location","day","night"):
        x.need("Gebiet, Quelle, Immissionsort und Beurteilungspegel fehlen")
        return
    if v["zone"]!="wa" or v["sourceType"] not in ("traffic","trade"):
        x.need("Gebiet und Quellenverfahren gesondert beurteilen")
        return
    for key,label,limit in [("day","Tag",55),("night","Nacht",45 if v["sourceType"]=="traffic" else 40)]:
        x.entry.setdefault("differences", {})[key] = rounded(limit-v[key])
        x.lines.append(f"{label} · {v[key]} dB(A) · Orientierung {limit} dB(A) · Differenz {rounded(limit-v[key])} dB")
    x.lines.append("Orientierung für WA · Abwägung dokumentieren. Kein Fassadennachweis.")


def facade(x,r,f,changes,model,profile):
    v=x.v
    for s in r["exterior"]:
        x.lines.append(f"W{int(f['walls'][s['wall']]['part'][4:])+1} · {s['area']:.2f} m² · Öffnung {s['opening']:.2f} m²")
    gross=sum(s["area"] for s in r["exterior"])
    windows=sum(s["opening"] for s in r["exterior"])
    roof=r["area"] if f["topFloor"] else 0
    x.entry["basis"]=f"Wand {gross:.2f} m² · Öffnungen {windows:.2f} m² · oberer Abschluss {roof:.2f} m²"
    if not x.inputs("mode","source","location"):
        x.need("Fassadenabschnitt, Gutachten und Pegelart fehlen")
        return
    if v["mode"]=="la" and x.inputs("outside"):
        la=v["outside"]
    elif v["mode"]=="street" and x.inputs("day","night"):
        # Single road source only. Finished La must never receive this surcharge again.
        la=max(v["day"],v["night"]+10 if v.get("sleep") else v["day"])+3
    else:
        x.need("Geprüften Gesamtpegel oder Tag und Nacht einer einzelnen Straße eingeben")
        return
    use,_=room_use(r,changes)
    if use not in ("office","class","living","sleep","kitchen"):
        x.need("Raumart für Außenlärm offen")
        return
    if use=="sleep" and v["mode"]=="street" and not v.get("sleep"):
        x.need("Nachtfall für Schlafraum prüfen")
    if not annual(profile) or profile.get("model")!=model or not confirmed_room(r,changes,model):
        x.need("Projektprofil und Raumfunktion bestätigen")
    if not v.get("verified"):
        x.need("Außenflächen, Ausrichtung, Lüftung, Fugen und Nebenwege bestätigen")
    if len(r["exterior"])>1 and not v.get("detail","").strip():
        x.need("Mehrere Fassadenabschnitte · einheitliche Belastung belegen")
    office=use=="office"
    requirement=max(30,la-(35 if office else 30))
    necessary=la>=(66 if office else 61) or v.get("required")
    x.lines.append(f"La {la:.1f} dB(A) · Grundanforderung {requirement:.1f} dB")
    if not necessary:
        x.need("Auslöser der Nachweispflicht nach BayTB prüfen")
    if requirement>50 or la>80:
        x.need("Behördliche Einzelfestlegung erforderlich")
    if (requirement>=50 or la>80) and not x.inputs("report","provider"):
        x.need("Messung durch anerkannte Prüfstelle offen")
    area=gross+roof
    if area<=0 or windows>gross or r["area"]<=0:
        x.need("Wirksame Hülle prüfen")
        return
    kal=10*math.log10(area/(.8*r["area"]))
    x.lines.append(f"KAL {kal:.2f} dB · Außenfläche {area:.2f} m² · Ziel {requirement+kal:.2f} dB")
    tau=0
    for part,size,label in (("solid",gross-windows,"Außenwand"),("glass",windows,"Fenster/Türen"),("roof",roof,"Dach")):
        if size<=0:
            continue
        if not x.inputs(part):
            x.need(label+" · Rw im Einbauzustand fehlt")
            continue
        tau+=size/area*10**(-v[part]/10)
    if any("Rw im Einbauzustand" in i for i in x.needs):
        return
    if x.inputs("inlet"):
        tau+=10/area*10**(-v["inlet"]/10)
    if x.inputs("additional"):
        try:
            tau+=sum(10**(-value/10) for value in series(v["additional"],minimum=1))
        except ValueError:
            x.need("Belegte zusätzliche Wege prüfen")
            return
    if tau>0:
        x.outcome("R′w,ges",-10*math.log10(tau),requirement+kal,2,source="DIN 4109-2 · 4.4")


def services(x,r,f,changes,model,profile):
    v=x.v
    if x.inputs("quality"):
        x.lines.append("QS-Verweis beim Verknüpfen · "+v["quality"])
    if not x.inputs("sourceType","scenario","detail"):
        x.need("Quelle, Betriebszustand und Übertragungswege prüfen")
        return
    kind=v["sourceType"]
    if not annual(profile) or profile.get("model")!=model or not confirmed_room(r,changes,model):
        x.need("Projektprofil und Empfänger bestätigen")
    if not x.inputs("report","provider") or not v.get("measured"):
        x.need("Raumbezogener Messbericht mit Prüfstelle fehlt")
    if kind=="water" and not (v.get("inspection") and x.inputs("installer","inspectionDate")):
        x.need("Teilabnahme mit Bauleitung vor Verschließen dokumentieren")
    if not v.get("decoupled"):
        x.need("Körperschallbrücken und Entkopplungen kontrollieren")
    use,_=room_use(r,changes)
    if kind=="vent":
        if use not in ("living","sleep","kitchen","cook"):
            x.need("Anwendungsbereich eigene Lüftung prüfen")
            return
        if not v.get("fixed"):
            x.need("Nicht beeinflussbare Lüftung bestätigen")
        cap=33 if use=="cook" else 30
    elif use in ("living","sleep","kitchen","office","class"):
        cap=35 if use in ("office","class") else 30
    else:
        x.need("Schutzraum für Anlagengeräusche prüfen")
        return
    if kind in ("tradeDay","tradeNight"):
        limit=25 if kind=="tradeNight" and cap==30 else 35
        if not x.inputs("technical","peak"):
            x.need("Beurteilungs- und Spitzenpegel fehlen")
            return
        x.outcome("Lr",v["technical"],limit,0,True,"4109-1 · Tab. 9")
        x.outcome("LAF,max",v["peak"],limit+10,0,True,"4109-1 · Tab. 9")
    elif kind in ("water","vent","plant") and x.inputs("technical"):
        x.outcome("LAF,max,n",v["technical"],cap,0,True,"4109-1 · Tab. 10" if kind=="vent" else "4109-1 · Tab. 9")
    else:
        x.need("Passender Norm-Schalldruckpegel im Empfangsraum fehlt")


def room_goal(code,volume):
    ranges={"A1":(30,1000,.45,.07),"A2":(50,5000,.37,-.14),"A3":(30,1000,.32,-.17),
            "A3i":(30,5000,.32,-.17),"A4":(30,500,.26,-.14),"A5":(200,30001,.75,-1)}
    if code not in ranges:
        raise ValueError("Nutzung fehlt")
    lo,hi,a,b=ranges[code]
    if volume<lo or volume>=hi or (code=="A5" and volume>30000):
        raise ValueError("Volumen außerhalb des regulären Bereichs")
    return 2.0 if code=="A5" and volume>=10000 else rounded(a*math.log10(volume)+b,2)


def absorption_goal(code,h):
    i=["B2","B3","B4","B5"].index(code)
    return [.15,.20,.25,.30][i] if h<=2.5 else 1/([4.80,3.13,2.13,1.47][i]+4.69*math.log10(h))


def decay(volume,psi,absorption,speed):
    if not 0<=psi<1 or absorption<=0 or speed<=0:
        raise ValueError("Absorption und Objektvolumen prüfen")
    return 55.3*volume*(1-psi)/(speed*absorption)


def reverberation(x,r,f,changes,model,profile):
    v=x.v
    code=v.get("application")
    x.lines.append(f"Wände {r['wallArea']:.2f} m² · CAD-Öffnungen {r.get('openingArea',0):.2f} m² · Boden und Decke je {r['area']:.2f} m²")
    if r["volume"]<=0 or r["wallArea"]<=0:
        x.need("Raumvolumen und Hülle prüfen")
        return
    if not code:
        x.need("Hörsamkeit · Nutzung oder Ausschluss festlegen")
        return
    if code in ("skip","B1"):
        x.lines.append("Ausnahme · keine quantitative Bewertung")
        if not x.inputs("justification"):
            x.need("Ausschluss begründen")
        return
    use,_=room_use(r,changes)
    if not confirmed_room(r,changes,model):
        x.need("Nutzung bestätigen")
    if use in ("living","sleep","kitchen") or not v.get("verified"):
        x.need("Wohnräume ausgenommen · Anwendungsbereich prüfen")
    if code not in ("A1","A2","A3","A3i","A4","A5","B2","B3","B4","B5"):
        x.need("Nutzung prüfen")
        return
    a=code.startswith("A")
    volume=r["volume"]
    height=r["height"]
    psi=v.get("objectVolume",0)/volume
    if psi>=1:
        x.need("Objektvolumen prüfen")
        return
    try:
        if a:
            goal=room_goal(code,volume)
            x.lines.append(f"{code} · Soll {goal:.2f} s · {v.get('occupancy',80)} % der Regelbesetzung")
        else:
            goal=absorption_goal(code,height)
            x.lines.append(f"{code} · A/V ≥ {goal:.3f} 1/m · ohne Personen")
        def bands(key,maximum,optional=False):
            if optional and not x.inputs(key):
                return [0]*6
            return series(v.get(key),6,0,maximum)
        walls=bands("bandWall",2)
        floor=bands("bandFloor",2)
        ceiling=bands("bandCeiling",2)
        opening=v.get("surface",r.get("openingArea",0))
        if "surface" in v and not x.inputs("justification"):
            x.need("Abweichende Öffnungsfläche begründen")
        if opening>r["wallArea"]:
            x.need("Öffnungsfläche größer als Raumwandfläche")
            return
        glass=bands("bandOpening",2,not opening)
        objects=bands("objects",1e6,True)
        audience=bands("audience",20,not a or not v.get("people")) if a else [0]*6
        m=bands("damping",.5)
    except ValueError:
        x.need("Gültigkeitsbereich und sechs Oktavwerte je benötigter Reihe prüfen")
        return
    people=v.get("people",0)*v.get("occupancy",80)/100 if a else 0
    if a and ("people" not in v or "objectVolume" not in v):
        x.need("Regelbelegung und Objektvolumen explizit angeben")
    dims=r["dimensions"]
    if a and (max(dims)>5*min(dims) or psi>=.2 or not v.get("documented")):
        x.need("Diffusfeld, Geometrie, Streuung und Objektanteil prüfen")
    if not a and volume>5000:
        x.need("Raumvolumen gesondert prüfen")
    passed=True
    for i,hz in enumerate(BANDS):
        if (not a or code=="A5") and hz not in (250,500,1000,2000):
            continue
        wall=(r["wallArea"]-opening)*walls[i]+opening*glass[i]
        absorption=(wall+r["area"]*(ceiling[i]+floor[i])+objects[i]+people*audience[i]+4*m[i]*volume*(1-psi))
        if a:
            coefficients=[wall/r["wallArea"],floor[i],ceiling[i]]
            if max(coefficients)>3*min(coefficients):
                x.need("Ungleich verteilte Absorption · erweiterte Prüfung")
            try:
                sec=rounded(decay(volume,psi,absorption,v.get("speed",345.6)),2)
            except ValueError as exc:
                x.need(str(exc))
                return
            lo,hi=(.65,1.45) if hz==125 else (.65,1.2) if hz==4000 else (.8,1.2)
            ok=lo*goal-1e-10<=sec<=hi*goal+1e-10
            text=f"{sec:.2f} s · Bereich {lo*goal:.3f} bis {hi*goal:.3f} s"
        else:
            ok=absorption/volume>=goal
            text=f"A/V {absorption/volume:.3f} 1/m · fehlen {max(0,goal*volume-absorption):.2f} m²"
        x.entry.setdefault("bands", []).append(dict(hz=hz, absorption=absorption, value=sec if a else absorption/volume,
                                                   unit="s" if a else "1/m", ok=ok))
        passed &= ok
        x.lines.append(f"{hz} Hz · {absorption:.2f} m² · {text} · "+("im Bereich" if ok else "außerhalb"))
    if not x.inputs("source"):
        x.need("Absorptionsdaten belegen")
    if a and not x.needs and not x.stale and v.get("confirmed"):
        x.entry["bandStatus"]="pass" if passed else "fail"
    if not a:
        x.lines.append("Orientierungswert · Empfehlung")
