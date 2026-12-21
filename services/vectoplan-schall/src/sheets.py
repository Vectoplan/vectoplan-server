"""Display-only schedules built once from the same calculation as the archived PDF."""
from collections import defaultdict
import re
from .rules import USE_NAMES

STATUS = {"open":"Offen","stale":"Veraltet","estimate":"Prognose","pass":"Ziel erreicht","fail":"Verfehlt","excluded":"Ausgenommen","scope":"Bedarf klären"}
TITLES = {"profile":"Projekt und Schutzziele","room":"Raumnutzung","type":"Bauteilaufbauten","pair":"Raumpaare",
          "book":"Luftschall · Wände","vertical":"Geschossdecken","diagonal":"Eckkontakte","flight":"Treppen und Podeste",
          "door":"Türen und Wände","site":"Städtebau","envelope":"Außenbauteile","plant":"Technische Anlagen","hall":"Hörsamkeit"}
SUM = "R′w = −10 lg Σ 10^(−Rij / 10)"
FORMULAS = {
    "room": ("V = A × h", "Grundfläche mal lichte Höhe ergibt das Raumvolumen. Treppenraumquerschnitte zählen als offene Bereiche. Die Zuordnung gilt je Geschoss."),
    "pair": ("S netto = Σ (S brutto − S Öffnungen)", "Alle Abschnitte einer Raumgrenze werden zusammengefasst. Die geometrische Summe allein belegt keine wirksame Schallfläche."),
    "type": ("m′ = ρ × d", "Masse je Fläche aus Rohdichte und homogener Schichtdicke in Metern. Rw gilt für das Bauteil ohne Flanken. Produktvorschläge zählen nicht als Rechenwerte."),
    "book": ("S = l × h − S Öffnungen     ·     "+SUM, "Länge mal Höhe abzüglich Öffnungen ergibt die Nettofläche. Die Dämmung ergibt sich aus den belegten Direkt- und Nebenwegen. Unter 10 m² gilt Dn,w = R′w − 10 lg(S / 10 m²)."),
    "vertical": (SUM+"\nAbwärts   L′n,w = Ln,eq,0,w − ΔLw + K\nAufwärts   L′n,w = Ln,eq,0,w − ΔLw − KT", "Luftschall aus allen Wegen. Für Trittschall zählt der Boden im Senderaum. Rw der Trenndecke und Ln,eq,0,w des Senderbodens sind Einzelwerte in dB."),
    "diagonal": ("Dn,w = −10 lg Σ 10^(−Dn,f,w / 10)", "Energetische Summe der normierten Flankenbeiträge ohne gemeinsame Trennfläche."),
    "door": ("Rm = −10 lg [Σ (Si × 10^(−Ri / 10)) / Σ Si]", "Flächengewichtetes Mischmaß für den Direktweg. Tür und Wand werden getrennt bewertet."),
    "flight": ("Reserve = Grenzwert − (L′n,w + Sicherheit)", "Die belegte Pegelprognose bezieht sich auf den jeweiligen Anregungsort und die Übertragungsrichtung."),
    "site": ("Differenz = Orientierungswert − Beurteilungspegel", "Tag und Nacht werden je Immissionsort getrennt betrachtet. Negative Differenzen kennzeichnen Überschreitungen."),
    "envelope": ("R′w,ges = −10 lg τ", "τ ist der gesamte bewertete Transmissionsgrad. Die Öffnungen sind in der Bruttowandfläche enthalten. Der obere Abschluss wird gesondert geführt."),
    "plant": ("Reserve = Grenzwert − Vergleichspegel", "Die Bewertung gilt je Empfangsraum, Anlage und Betriebszustand. Maßgeblich sind die belegten Pegel."),
    "hall": ("T = 55,3 × V × (1 − ψ) / (c × A)     ·     A / V", "Je Frequenzband ergeben sich Nachhallzeit oder Absorption je Volumen aus Raumvolumen V, Objektanteil ψ, Schallgeschwindigkeit c und äquivalenter Absorptionsfläche A."),
}
BUILD = {"massive":"Massivbau","light":"Leichtbau","double":"Mehrschalig","other":"Sonderbauweise"}
SPECS = {
    "profile": ("Bereich|Grundlage|Bauweise|Stand", [23,36,23,18]),
    "room": ("Ebene|Einheit|Raum|Nutzung|A m²|h m|V m³", [12,10,23,17,12,10,16]),
    "type": ("Bauteil|Stück|Bauweise|m′ kg/m²|Rw dB", [36,10,17,14,23]),
    "pair": ("Ebene|Raum A|Raum B|Position|Brutto m²|Netto m²|Ergebnis", [11,17,17,15,12,12,16]),
    "vertical": ("Sender|Empfänger|S m²|Rw dB|Ln,eq,0,w|Ergebnis", [25,25,11,10,12,17]),
    "diagonal": ("Sender|Empfänger|Abstand m|Ergebnis", [30,30,16,24]),
    "door": ("Ebene|Pos.|Räume|Öffnung m²|Wand m²|Ergebnis", [12,10,31,15,12,20]),
    "envelope": ("Ebene|Raum|Wand m²|Öffnung m²|Oben m²|Ergebnis", [12,25,13,16,13,21]),
    "plant": ("Ebene|Empfangsraum|Anlage|Betrieb|Ergebnis", [13,26,18,19,24]),
    "flight": ("Ebene|Empfangsraum|Anregung|Lage|Ergebnis", [13,26,18,19,24]),
    "site": ("Ort|Gebiet|Quelle|Tag dB(A)|Nacht dB(A)|Differenz dB", [23,11,16,13,15,22]),
    "hall": ("Ebene|Raum|V m³|Wand m²|Öffnung m²|Ergebnis", [12,28,12,13,15,20]),
    "book": ("Pos.|Raum A|Raum B|d mm|l m|h m|Öffn. m²|S m²|Ergebnis", [8,17,18,8,7,7,10,9,16])
}


def num(v, places=2):
    if v is None:
        return "–"
    return f"{v:.{places}f}".replace(".",",")


def table(headers,widths,title="",numeric=()):
    return dict(title=title,headers=headers.split("|"),widths=widths,rows=[],numeric=list(numeric))


def add(t, *cells, key=None, status=None):
    assert len(cells)==len(t["headers"])==len(t["widths"])
    row = dict(cells=[str(v) if v is not None and v!="" else "–" for v in cells])
    if key:
        row["key"]=key
    if status:
        row["status"]=status
    t["rows"].append(row)
    return row


def compact(f):
    level=re.sub(r"^(\d+)\. (Ober|Unter)geschoss$",lambda m:m[1]+". "+m[2][0]+"G",f["name"])
    return f"G{f['building']} "+("EG" if level=="Erdgeschoss" else level)


def room(r):
    return " ".join(filter(None,[str(r.get("unit") or ""),r["name"]]))


def note_key(notes,lines):
    content=" · ".join(dict.fromkeys(l for l in lines if l))
    if not content:
        return ""
    return notes.setdefault(content,"H"+str(len(notes)+1))


def schedule(kind):
    header,widths=SPECS[kind]
    numeric=[i for i,v in enumerate(header.split("|")) if v.endswith((" m²"," m"," m³"," dB"," dB(A)"," mm","kg/m²")) or v in ("Ln,eq,0,w","Stück")]
    main=table(header,widths,numeric=numeric)
    formula,caption=FORMULAS.get(kind,("","Projektbezogene Festlegungen und Geltungsbereich der Vorberechnung."))
    return dict(title=TITLES[kind],formula=formula,caption=caption,tables=[main])


def finish(sheet,notes,*tables):
    if notes:
        t=table("Kürzel|Hinweis",[11,89],"Hinweise zu den Positionen")
        for text,ref in notes.items():
            add(t,ref,text)
        sheet["tables"].append(t)
    sheet["tables"].extend(t for t in tables if t["rows"])
    return sheet


def comparisons():
    return table("Position|Größe|Wert|Ziel|Sich.|Vergl.|Reserve|Grundlage",[21,13,9,9,8,10,11,19],
                 "Zielvergleich in dB",range(2,7))


def compare(t,title,o):
    add(t,title,o.get("metric"),*[num(o.get(k)) for k in ("value","target","safety","compared","reserve")],o.get("reference"))


def result_label(item):
    return "\n".join(o["metric"]+" "+num(o["value"])+" dB" for o in item["outcomes"]) or STATUS[item["status"]]


LABELS={
    "kind":"Gebäudefall","law":"Regelprofil","date":"Stichtag","agreement":"Vertrag","existing":"Bestandsänderung",
    "confirmed":"Bestätigt","acceptRooms":"Raumzuordnung geprüft","use":"Nutzung","unit":"Einheit","note":"Hinweis",
    "source":"Beleg","product":"Produkt","construction":"Bauweise","density":"Rohdichte in kg/m³","system":"Produktkennung",
    "shared":"Gemeinsamer Aufbau","junction":"Anschlussnachweis","detail":"Ausführung","pathways":"Wege in dB",
    "area":"Wirksame Fläche in m²","verified":"Gültigkeit geprüft","situation":"Situation","reverse":"Gegenrichtung",
    "rw":"Rw in dB","bare":"Rohdecke in dB","impactDelta":"Verbesserung in dB","flank":"K in dB","support":"Tragwerk",
    "bridge":"Schallbrücken geprüft","permanent":"Dauerhafter Aufbau","location":"Ort","technical":"Pegel in dB",
    "impactLimit":"Grenze in dB","rule":"Regelbezug","solid":"Wand Rw in dB","leaf":"Wand R′w in dB","door":"Tür Rw in dB",
    "zone":"Gebiet","sourceType":"Quelle","mode":"Pegelart","day":"Tag in dB(A)","night":"Nacht in dB(A)","sleep":"Nachtnutzung",
    "outside":"La in dB(A)","glass":"Fenster Rw in dB","roof":"Dach Rw in dB","inlet":"Lüfter in dB",
    "additional":"Zusatzwege in dB","provider":"Prüfstelle","report":"Messbericht","required":"Nachweispflicht",
    "scenario":"Betriebszustand","peak":"Spitze in dB(A)","fixed":"Fester Betrieb","decoupled":"Entkopplung geprüft",
    "inspection":"Teilabnahme","installer":"Ausführung","inspectionDate":"Abnahmedatum","measured":"Messung belegt",
    "quality":"QS-Verweis","application":"Nutzungsart","justification":"Begründung","excluded":"Ausgeschlossen",
    "bandWall":"Wände α","bandCeiling":"Decke α","bandFloor":"Boden α","bandOpening":"Öffnungen α","surface":"Öffnungen in m²",
    "objects":"Einrichtung in m²","objectVolume":"Objektvolumen in m³","people":"Personen","occupancy":"Besetzung in %",
    "audience":"Absorption je Person in m²","damping":"Luftdämpfung in 1/m","speed":"Schallgeschwindigkeit in m/s",
    "documented":"Diffusfeld geprüft","targetMetric":"Zielgröße","target":"Ziel in dB","uncertainty":"Abschlag in dB",
    "improvement":"Verbesserung direkt in dB","mass":"Masse in kg/m²","insulation":"Trittschalldämmung",
    "screedMass":"Estrich in kg/m²","insulationMm":"Dämmdicke in mm","stiffness":"s′ in MN/m³",
    "ceiling":"Unterdecke","rigid":"Starre Anbindung","homogeneous":"Homogener Massivbau",
    "floating":"Schwimmender Estrich","includeInternal":"Innerhalb der Wohnung prüfen",
    "unitSystem":"Wohnungstür","unitRw":"Tür Rw in dB","windowSystem":"Fenster","windowRw":"Fenster Rw in dB",
    "flightSystem":"Treppenanschluss","plantSystem":"Anlage","componentsSource":"Produktbeleg"
}
VALUES={"kind":{"mfh":"Mehrfamilienhaus","other":"Sonstiges"},"law":{"by25":"BayTB November 2025","other":"Andere Landesfassung"},
        "support":{"walls":"Tragende Wände","frame":"Skelettbau"},"use":USE_NAMES,"construction":BUILD,
        "mode":{"la":"Gesamtpegel","street":"Straße"},"zone":{"wa":"Allgemeines Wohngebiet","other":"Sonstiges"},
        "sourceType":{"traffic":"Verkehr","trade":"Gewerbe","water":"Wasserinstallation","plant":"Fremdanlage",
                      "vent":"Lüftung","tradeDay":"Gewerbe Tag","tradeNight":"Gewerbe Nacht"},
        "situation":{"direct":"Direkt","stairs":"Treppenlauf","landing":"Podest","lobby":"Vorflur","other":"Sonderfall",
                     "external":"Außenfläche","side":"Nebenrichtung"}}


def params(fields):
    def show(k,v):
        if isinstance(v,bool):
            return "ja" if v else "nein"
        if isinstance(v,float):
            return str(v).replace(".",",")
        return str(VALUES.get(k,{}).get(v,v))
    def title(k):
        if k[:1] in ("0","1","2","3"):
            edge=("Boden","Decke","Anfang","Ende")[int(k[0])]
            return edge+" "+{"send":"Rw F","receive":"Rw f"}.get(k[1:],"K "+k[1:])+" in dB"
        return LABELS.get(k,k)
    return " · ".join(title(k)+" "+show(k,v) for k,v in sorted(fields.items())
                      if k not in {"model","stamp","reference","label","relation","catalog","roomStamp"})


def chapter(kind, entries, g, a, changes, rooms, cases, links):
    sheet=schedule(kind)
    main=sheet["tables"][0]
    notes={}
    evidence=table("Position|Ansatz und Belege",[24,76],"Rechengrundlagen")
    outcomes=comparisons()
    bands=table("Raum|Hz|A m²|Ergebnis|Bereich",[36,11,13,20,20],"Frequenzbänder",(1,2))
    floors=table("Auflage|Schichten von oben · mm|m′ kg/m²|s′ MN/m³|ΔLw dB",[22,42,12,12,12],
                 "Fußboden · ΔLw = 13 lg(m′) − 14,2 lg(s′) + 20,8 dB · schwimmender Estrich",(2,3,4))
    paths=table("Deckenrichtung|Stoß|Weg|Ri|Rj|Kij|l m|Rij",[32,10,8,10,10,10,10,10],
                "Luftschall · starre Anschlüsse als Modellannahme · dB",(3,4,5,6,7))
    collect=defaultdict(list)
    for key,item in entries:
        val=changes.get(key,{})
        uid=key.split(":")[-1] if kind=="room" else item.get("room") or (item.get("rooms") or [None])[0]
        f,r=rooms[uid] if uid else (None,None)
        floor=compact(f) if f else ""
        name=room(r) if r else item["title"]
        if item.get("parent") and item["parent"]!=key:
            name+=" · "+item["title"].rsplit(" · ",1)[-1]
        label=" ".join(filter(None,[floor,name]))
        lines=item["lines"]
        reasons=list(item["issues"])
        status=item["status"]
        value=result_label(item)
        if status=="scope":
            lines=[]
        if kind=="room":
            stair=r.get("access")=="stair"
            data=[floor,val.get("unit") or r["unit"],r["name"],USE_NAMES.get(item.get("use"),"Offen"),num(r["area"],3),
                  num(r["height"]) if not stair else "–",num(r["volume"],3) if not stair else "Querschnitt"]
            if not val:
                reasons.extend(lines if status!="estimate" else [])
                lines=[]
        elif kind=="profile":
            data=[name,item["basis"],", ".join(item["methods"]),value]
        elif kind=="type":
            rw=val.get("rw",item.get("rw"))
            data=[name,item["quantity"],BUILD.get(val.get("construction") or item.get("construction")),
                  num(item.get("mass")),num(rw) if rw is not None else value]
            lines=[item["basis"],*lines]
            proposal=item.get("floorProposal")
            if proposal:
                add(floors,num(item["finishMm"],0)+" mm · Vorschlag",
                    proposal["name"]+" · "+" / ".join(num(t) for t in proposal["thicknesses"]),
                    num(proposal["mass"]),num(proposal["stiffness"]),num(proposal["delta"]))
            elif item.get("slab") and item.get("impactDelta") is not None:
                add(floors,num(item["finishMm"])+" mm",name,num(item.get("screedMass")),
                    num(item.get("stiffness")),num(item["impactDelta"]))
        elif kind in ("pair","door"):
            parts=[cases[c] for c in (item["cases"] if kind=="pair" else [item["case"]])]
            positions=", ".join(c["position"] for c in parts)
            names=[room(rooms[id][1]) for id in item["rooms"]]
            label=floor+" "+positions
            net=sum(c["net"] for c in parts)
            if kind=="pair":
                if item["simple"] and not val:
                    result=a["results"][parts[0]["id"]]
                    if "value" in result:
                        value=result["metric"]+" "+num(result["value"])+" dB"
                data=[floor,*names,positions,num(sum(c["effective"] for c in parts)),num(net),value]
                # Geometry issues are referenced by wall position. Preserve both directions here.
                lines=lines[len(parts):] if not val.get("excluded") else lines
                if not val and lines:
                    reasons.extend([lines[0].split(" · ")[-1],*lines[1:]])
                    lines=[]
            else:
                data=[floor,positions," / ".join(names),num(parts[0]["opening"]),num(net),value]
        elif kind in ("vertical","diagonal"):
            ends=[compact(rooms[id][0])+" · "+room(rooms[id][1]) for id in item["rooms"]]
            label=" → ".join(ends)
            if kind=="vertical":
                link=links[item["contact"]]
                shapes={node["edge"]:node["shape"] for node in item.get("nodes",[])}
                for node in item.get("nodes",[]):
                    edge=str(node["edge"])
                    if node.get("detail"):
                        shapes[node["edge"]]+=" S9"
                    if node.get("deductedLength"):
                        reasons.append(f"Rand {edge} · l = {num(node['grossLength'])} − {num(node['deductedLength'])} = {num(node['length'])} m")
                    if node.get("reason"):
                        reasons.append(f"Rand {edge} · "+node["reason"])
                    if node.get("evidence"):
                        reasons.append(f"Rand {edge} · "+node["evidence"])
                for p in item.get("paths",item.get("partialPaths",[])):
                    edge=p["edge"]
                    add(paths,label,(str(edge)+" "+shapes.get(edge,"")).strip() if edge else "–",
                        p["path"],*[num(p.get(k)) for k in ("ri","rj","k","length","db")])
                data=[*ends,num(link["area"]),num(item.get("direct")),num(val.get("bare",item.get("derived",{}).get("bare"))),value]
                if not val and not item.get("paths"):
                    reasons.extend(l for l in lines if l.startswith(("Luftschall","Trittschall","Gegenrichtung","CAD ·")))
                    reasons.extend(l.split(" · ")[-1] for l in lines if " → " in l)
                    lines=[]
                if link["holes"]>.000001 or val:
                    lines=[item["basis"],*lines]
            else:
                data=[*ends,num(links[key.split(":")[1]]["gap"],3),value]
        elif kind=="envelope":
            facets=r["exterior"]
            data=[floor,name,num(sum(v["area"] for v in facets)),num(sum(v["opening"] for v in facets)),
                  num(r["area"] if f["topFloor"] else 0),value]
            if not val:
                reasons.extend(l for l in lines if not re.match(r"^W\d+ ·",l))
                lines=[]
        elif kind=="hall":
            for b in item.get("bands",[]):
                add(bands,label,b["hz"],num(b["absorption"]),num(b["value"],3)+" "+b["unit"],"im Bereich" if b["ok"] else "außerhalb")
            if item.get("bands"):
                value=f"{sum(b['ok'] for b in item['bands'])} / {len(item['bands'])} im Bereich"
            data=[floor,name,num(r["volume"]),num(r["wallArea"]),num(r["openingArea"]),value]
            lines=[l for l in lines if not l.startswith("Wände ") and " Hz · " not in l]
        elif kind=="site":
            dif=item.get("differences")
            if dif:
                value=num(dif["day"])+" / "+num(dif["night"])
            data=[name,val.get("zone","").upper(),{"traffic":"Verkehr","trade":"Gewerbe"}.get(val.get("sourceType")),
                  num(val.get("day")),num(val.get("night")),value]
        elif kind=="flight":
            data=[floor,name,{"stairs":"Treppenlauf","landing":"Podest","external":"Außen","side":"Seitlich"}.get(val.get("situation")) or item.get("component"),val.get("location") or ", ".join(item.get("cores",[])),value]
        else:
            data=[floor,name,VALUES["sourceType"].get(val.get("sourceType")) or item.get("component"),val.get("scenario") or (str(item["shafts"])+" Schachtflächen" if item.get("shafts") else None),value]
        row=add(main,*data,key=key,status=status)
        ref=note_key(notes,reasons)
        if ref:
            row["ref"]=ref
        for o in item["outcomes"]:
            compare(outcomes,label,o)
        info=" · ".join(filter(None,[*lines,params(val)]))
        if info:
            add(evidence,label,info)
        # Repeated, unassigned sources are identical questions per receiving
        # room. Keep every binding and split the row as soon as one is edited.
        if kind in ("flight","plant") and not val and not info and not item["outcomes"] and status in ("open","scope"):
            collect[f["ref"],*row["cells"][1:],ref].append((f,row))
    if collect:
        merged=set()
        for members in collect.values():
            levels=[compact(f) for f,_ in members]
            if len(levels)<2 or len(set(levels))!=len(levels):
                continue
            row=members[0][1]
            row["also"]=[v["key"] for _,v in members[1:]]
            merged.update(row["also"])
            prefix="G"+str(members[0][0]["building"])+" "
            short=[s.removeprefix(prefix) for s in levels]
            nums=[int(s.split(".")[0]) for s in short if re.fullmatch(r"\d+\. OG",s)]
            if len(nums)>1 and nums==list(range(nums[0],nums[-1]+1)):
                short=[s for s in short if not re.fullmatch(r"\d+\. OG",s)]+[f"{nums[0]}–{nums[-1]}. OG"]
            row["cells"][0]=prefix+", ".join(short)
        if merged:
            main["rows"]=[row for row in main["rows"] if row["key"] not in merged]
            main["widths"]=[21,24,16,19,20]
            sheet["caption"]+=" Gleiche offene Fälle sind je Gebäude und Raum über die angegebenen Geschosse zusammengefasst."
    if kind=="room":
        sources=", ".join(dict.fromkeys(f["finishSource"] for f in g["floors"]))
        sheet["caption"]+=" Höhenbezug aus "+sources+"."
    if kind=="vertical" and paths["rows"]:
        sheet["caption"]+=" Flankenflächen ohne Öffnungen. Koppellänge l abzüglich der am Deckenrand unterbrochenen Breite. S9 bezeichnet den T-Stoß der 200-mm-Stahlbetondecke mit POROTON S9 365."
    if floors["rows"]:
        sheet["caption"]+=" Vorschläge aus der CAD-Höhe bleiben bis zur Zuordnung in der Library außerhalb der Berechnung."
    return finish(sheet,notes,floors,outcomes,bands,paths,evidence)

def wall_schedule(f,a,changes):
    sheet=schedule("book")
    main=sheet["tables"][0]
    notes={}
    paths=table("Pos.|Anschluss|Weg|Ri|Rj|Kij|l m|Rij|Anteil %",[10,18,14,9,9,9,9,10,12],
                "Rij = (Ri + Rj) / 2 + Kij + 10 lg(S / (1 m × l)) · dB",range(3,9))
    evidence=table("Pos.|Ansatz und Belege",[13,87],"Rechengrundlagen")
    outcomes=comparisons()
    edges=["Boden","Decke","Wandanfang","Wandende"]
    topology=table("Position|Boden|Decke|Anfang|Ende",[24,16,16,22,22],
                   "Stoßstellen aus CAD · * Geometrie erkannt, Kij separat prüfen")
    patterns=defaultdict(list)
    joints=table("Pos.|Anschluss|Rw F|Rw f|K Ff|K Fd|K Df",[30,20,10,10,10,10,10],"Flankierende Bauteile in dB",range(2,7))
    groups=defaultdict(list)
    for c in f["cases"]:
        wall=f["walls"][c["wall"]]
        for key in (c["id"],c["id"]+":variant"):
            if key not in a["results"]:
                continue
            res=a["results"][key]
            v=changes.get(key,{})
            names=[room(f["rooms"][c[i]]) for i in ("a","b")]
            if v.get("reverse"):
                names.reverse()
            pos=c["position"]+(" V" if key.endswith(":variant") else "")
            value=STATUS[res["status"]]
            if res.get("value") is not None:
                value=res["metric"]+" "+num(res["value"])+" dB"
                compare(outcomes,pos,res)
            if res.get("contract"):
                compare(outcomes,pos+" Vertrag",dict(res["contract"],metric=res["metric"],value=res["value"],reference=v.get("rule")))
            row=add(main,pos,*names,wall["width"],num(c["length"]),num(c["height"]),num(c["opening"]),
                    num(c["net"]),value,key=key,status=res["status"])
            extra=[]
            if res.get("direct") is not None:
                extra.append("Rw direkt "+num(res["direct"])+" dB")
            if res.get("conversion"):
                extra.append("Umrechnung auf Dn,w +"+num(res["conversion"])+" dB")
            if res.get("required") is not None:
                extra.append("Anforderung "+num(res["required"])+" dB · "+res["reference"])
            if res.get("direction"):
                extra.append(res["direction"]+" / Gegenrichtung "+res["opposite"])
            inputs={**res.get("derived",{}),**v,**res.get("inputs",{})}
            reasons=[]
            if res.get("nodes"):
                pattern=tuple(n["shape"]+(" *" if n.get("reason") and n["shape"]!="offen" else "")
                              for n in res["nodes"])
                patterns[pattern].append(pos)
                pending=defaultdict(list)
                for n in res["nodes"]:
                    if n.get("reason"):
                        pending[n["reason"]].append(edges[n["edge"]])
                reasons=[" / ".join(labels)+" · "+why for why,labels in pending.items()]
            ref=note_key(notes,[*extra,*res["reasons"],*reasons])
            if ref:
                row["ref"]=ref
            for i,edge in enumerate(edges):
                values=tuple(inputs.get(str(i)+field) for field in ("send","receive","Ff","Fd","Df"))
                if any(val is not None for val in values):
                    groups[edge,values].append(pos)
            for path in res.get("paths",res.get("partialPaths",[])):
                edge=path["edge"]
                add(paths,pos,edges[edge] if edge>=0 else "Direkt" if edge==-1 else "Zusatz",path["path"],
                    *[num(path.get(k)) for k in ("ri","rj","k","length","db","share")])
            values=" · ".join(filter(None,[params(changes.get("wall:"+wall["id"],{})),params(v)]))
            if res.get("junctions"):
                joints_text=", ".join(f"{edges[j['edge']]} {j['shape']} ({num(j['masses'][0])}/{num(j['masses'][1])} kg/m²)"
                                        for j in res["junctions"])
                values=" · ".join(filter(None,[values,joints_text,"Teilwege ohne Gesamtwert" if res.get("partialPaths") else ""]))
                for j in res["junctions"]:
                    if not (j.get("detail") or any(j.get("deductions",[]))):
                        continue
                    info=[edges[j["edge"]],j.get("detail"),j.get("evidence") or "starr angesetzt",
                          "S netto "+"/".join(map(num,j["areas"]))+" m²",
                          "Abzug "+"/".join(map(num,j["deductions"]))+" m²"]
                    if "reduction" in j:
                        info.append("ΔK Ff = −"+num(j["reduction"])+" + "+num(j["correction"])+" dB")
                    values+=" · "+" · ".join(filter(None,info))
            if res.get("rw") is not None:
                values=" · ".join(filter(None,["R′w "+num(res["rw"])+" dB",values]))
            if values:
                add(evidence,pos,values)
    for (edge,values),positions in groups.items():
        add(joints,"Alle" if len(positions)==len(main["rows"]) else ", ".join(positions),edge,*map(num,values))
    for pattern,positions in patterns.items():
        add(topology,", ".join(positions),*pattern)
    sheet["tables"].extend(t for t in (topology,joints,paths) if t["rows"])
    if any(v.get("junctions") for v in a["results"].values()):
        sheet["caption"]+=" Kij nach DIN 4109-32, 5.2.4.1 und DIN 4109-2 Gl. 17. Starre Anschlüsse als Annahme. Abzug nur im Raumkontakt. Teilwege ohne Prozentanteil ergeben keinen Gesamtwert."
    return finish(sheet,notes,outcomes,evidence)


def pending_inputs(a,changes):
    """One actionable row per shared input, not a second list of individual results."""
    items=a["index"]["items"]
    t=table("Bezug|Noch benötigte Angaben|Anzahl",[29,59,12],"Offene Grundlagen · gemeinsame Angaben zuerst",(2,))
    if items["profile"]["status"] in ("open","stale"):
        cfg=changes.get("profile",{})
        missing=[s for k,s in (("kind","Gebäudefall"),("law","Regelprofil"),("date","Stichtag"),
                               ("source","Grundlage"),("acceptRooms","Raumnutzungen")) if not cfg.get(k)]
        add(t,"Projekt",", ".join(missing+["Bestätigung für den gültigen Stand"]),1)
    for k,item in items.items():
        if not k.startswith("type:"):
            continue
        val=changes.get(k,{})
        needs=[]
        if item.get("proposal"):
            needs.append("Produkt, Füllung und Putz bestätigen")
        elif item.get("rw") is None and not val.get("rw"):
            needs.append("Produktaufbau und Rw belegen")
        elif item["status"] in ("open","stale"):
            needs.append("Aufbau und Beleg prüfen")
        if item.get("slab") and item.get("impactDelta") is None and "impactDelta" not in val:
            needs.append("ΔLw oder Estrichmasse und Steifigkeit")
        if needs:
            add(t,item["title"]," · ".join(needs),item["quantity"])
    def active(kind):
        return [(v,changes.get(k,{})) for k,v in items.items() if k.startswith(kind+":") and v["status"] in ("open","stale")]
    walls=[v for v in a["results"].values() if v["status"] in ("open","stale")]
    decks=active("vertical")
    for name,reason,n in [
        ("Wandabschnitte","Wandfortsetzung, fehlende Flanken oder mehrere Teilflächen beurteilen",
         sum(any(t.startswith(("Wandfortsetzung","Flanke am","Mehrere Wandabschnitte")) for t in v["reasons"]) for v in walls)),
        ("Deckenrichtungen","Randsegmente oder Teilüberdeckungen prüfen",sum(not v.get("edgesMatched") for v,_ in decks)),
        ("Trittschall aufwärts","Tragwerk und starre Anschlüsse belegen",
         sum(v["upward"] and not val.get("support") and not v.get("derived",{}).get("support") for v,val in decks)),
        ("Trittschall abwärts","Flankenmassen, Unterdecke und Korrektur K",
         sum(not v["upward"] and "flank" not in val and "flank" not in v.get("derived",{}) for v,val in decks)),
        ("Wohnungseingänge","Türwert im Einbauzustand und angrenzende Wand prüfen",
         sum(v.get("doorKind")=="unit" for v,_ in active("door"))),
        ("Außenbauteile","Fassadenpegel, Öffnungen und Außenbauteile prüfen",len(active("envelope"))),
        ("Treppen","Auflager, Entkopplung und Pegel prüfen",len(active("flight"))),
        ("Anlagen","Quelle, Betriebszustand und Empfangspegel prüfen",len(active("plant"))),
        ("Hörsamkeit","Nutzungsgruppe und gegebenenfalls Absorptionsspektren prüfen",len(active("hall"))),
        ("Städtebau","Gebiet und Beurteilungspegel Tag und Nacht",len(active("site"))),
    ]:
        if n:
            add(t,name,reason,n)
    return t


def summary(g,a,changes):
    index=a["index"]
    stats=table("Gebäude|Geschosse|Räume|Treppenräume|Raumpaare|Deckenflächen",[16,16,13,20,17,18],numeric=range(6))
    stairs=sum(r.get("access")=="stair" for f in g["floors"] for r in f["rooms"])
    add(stats,len({f["ref"] for f in g["floors"]}),len({f["id"] for f in g["floors"]}),
        index["counts"].get("room",0)-stairs,stairs,index["counts"].get("pair",0),len(g["vertical"]))
    checks=table("Bereich|Gesamt|Offen|Veraltet|Prognose|Erreicht|Verfehlt|Ausgen.|Bedarf",[21,10,8,10,11,10,10,10,10],
                 "Bearbeitungsstand",range(1,9))
    scope=table("Prüfumfang noch zu klären|Positionen",[83,17],"Bedarfsfälle · keine fachlichen Ausschlüsse",(1,))
    pending=pending_inputs(a,changes)
    for reason,count in index.get("scope",{}).items():
        add(scope,reason,count)
    stages=table("Automatische Vorberechnung|Anzahl",[83,17],"Rechenfortschritt",(1,))
    walls=list(a["results"].values())
    add(stages,"Wandabschnitte mit direktem Rw",sum("direct" in w for w in walls))
    add(stages,"Davon mit unbestätigtem Produktvorschlag",sum("candidate" in w for w in walls))
    ends=[n for w in walls for n in w.get("nodes",[]) if n["edge"]>=2]
    add(stages,"Wandenden · T-Stöße mit beidseitigen Flanken",sum(n["shape"]=="T" for n in ends))
    add(stages,"Wandenden · Kreuzstöße",sum(n["shape"]=="Kreuz" for n in ends))
    add(stages,"Wandenden · einseitige Stöße oder Zuordnung offen",sum(n["shape"] not in ("T","Kreuz") for n in ends))
    add(stages,"Wandenden · Kij berechnet",sum(not n.get("reason") for n in ends))
    add(stages,"Davon mit Produktdetail",sum(bool(n.get("detail")) and not n.get("reason") for n in ends))
    decks=[r for k,r in index["items"].items() if k.startswith("vertical:")]
    add(stages,"Deckenrichtungen · alle Luftschallwege berechnet",sum(bool(r.get("paths")) for r in decks))
    add(stages,"Deckenränder · Koppellänge mit Öffnungsabzug je Richtung",
        sum(bool(n.get("deductedLength")) for r in decks for n in r.get("nodes",[])))
    add(stages,"Wände · berechnete Flankenwege ohne Gesamtwert",sum(len(w.get("partialPaths",[])) for w in walls))
    add(stages,"Decken · berechnete Flankenwege ohne Gesamtwert",sum(len(w.get("partialPaths",[])) for w in index["items"].values()))
    add(stages,"Wandabschnitte mit Gesamtwert",sum("rw" in w for w in walls))
    add(stages,"Deckenrichtungen mit vollständig zugeordneten Randsegmenten",sum(bool(v.get("edgesMatched")) for v in index["items"].values()))
    by_kind=defaultdict(list)
    for k,item in index["items"].items():
        by_kind[k.split(":")[0]].append(item["status"])
    by_kind["book"]=[res["status"] for res in a["results"].values()]
    for k,name in TITLES.items():
        statuses=by_kind[k]
        if statuses:
            add(checks,name,len(statuses),*[statuses.count(s) for s in STATUS])
    return dict(title="Schallschutz und Raumakustik",formula="",
                caption=f"Vorberechnung · Fachliche Prüfung offen. {index['between']} Raumpaare zwischen Nutzungseinheiten. Ein Strich kennzeichnet fehlende oder nicht anwendbare Werte.",
                tables=[stats,checks,stages]+[t for t in (pending,scope) if t["rows"]],
                notes=["Treppenräume sind je Geschoss als Querschnitt gezählt.",
                       "Offene Grundlagen können dieselbe Position mehrfach betreffen."]+g["issues"])


def quality_sheet(g,a):
    qa=a["quality"]
    counts=table("Bereich|"+"|".join(qa["labels"].values()),[32]+[17]*len(qa["labels"]),numeric=range(1,1+len(qa["labels"])))
    issues=table("Ebene|Position|Prüfung|Grund",[14,30,15,41],"Auffällige Positionen")
    for group,title in (("rooms","Räume und Treppenbereiche"),("walls","Wandkontakte"),("decks","Deckenkontakte"),("openings","Wandöffnungen")):
        if group not in qa["counts"]:
            continue
        add(counts,title,*[qa["counts"][group].get(s,0) for s in qa["labels"]])
    def check(group,key,level,name):
        item=qa[group][key]
        if item["status"]!="ok":
            add(issues,level,name,qa["labels"][item["status"]]," · ".join(item["reasons"]))
    for f in g["floors"]:
        for r in f["rooms"]:
            check("rooms",r["uid"],compact(f),room(r))
        for c in f["cases"]:
            check("walls",c["id"],compact(f),c["position"])
        for w in f["walls"]:
            for i in range(len(w["openings"])):
                key=w["id"]+"#"+str(i)
                if key in qa.get("openings",{}):
                    check("openings",key,compact(f),qa["openings"][key]["position"])
    for item in a["index"]["items"].values():
        if item.get("contact") and not item["upward"]:
            check("decks",item["contact"],"Decke",item["title"])
    return dict(title="Modellprüfung",formula="S netto = l × h − S Öffnungen",
                caption="Prüfung von Raumbezug, Flächen und Deckenüberdeckung. Türen und Fenster werden gegen Wandkörper, Höhe, Achse und andere Öffnungen geprüft. Geometrietoleranz 2 mm. Sturz und Auflager sind gesondert nachzuweisen.",
                tables=[counts]+([issues] if issues["rows"] else []),notes=qa["issues"])


def schedules(g,a,changes):
    rooms={r["uid"]:(f,r) for f in g["floors"] for r in f["rooms"]}
    cases={c["id"]:c for f in g["floors"] for c in f["cases"]}
    links={l["id"]:l for group in ("vertical","diagonal") for l in g[group]}
    grouped=defaultdict(list)
    for k,item in a["index"]["items"].items():
        grouped[k.split(":")[0]].append((k,item))
    sheets={"overview":summary(g,a,changes),"quality":quality_sheet(g,a)}
    for kind in TITLES:
        if grouped[kind]:
            sheets[kind]=chapter(kind,grouped[kind],g,a,changes,rooms,cases,links)
    sheets["book"]=[wall_schedule(f,a,changes) for f in g["floors"]]
    # Stable keys across all storeys, including a printout with one common legend.
    refs={}
    for sheet in sheets["book"]:
        local={}
        for t in sheet["tables"]:
            if t["headers"][0]=="Kürzel":
                for row in t["rows"]:
                    ref,content=row["cells"]
                    local[ref]=row["cells"][0]=refs.setdefault(content,"W-H"+str(len(refs)+1))
        for row in sheet["tables"][0]["rows"]:
            if row.get("ref"):
                row["ref"]=local[row["ref"]]
    return sheets
