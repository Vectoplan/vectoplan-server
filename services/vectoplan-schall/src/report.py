"""Vector drawings and paginated schedules of the frozen calculation."""
from io import BytesIO
from math import atan2, degrees
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase.pdfmetrics import stringWidth
from .positions import project
from .sheets import TITLES, STATUS, num, room, table, add


def latin(value):
    return str(value).translate(str.maketrans({"′":"'","→":" -> ","−":"-","≥":">=","Σ":"Summe",
        "Δ":"Delta ","≤":"<=","α":"alpha","∑":"Summe","ψ":"psi","τ":"tau","ρ":"rho"}))


def wrap(value,font,size,width):
    """Wrap even long references and non-breaking material identifiers."""
    result=[]
    for paragraph in latin(value).split("\n"):
        line=""
        for word in paragraph.split():
            test=(line+" "+word).strip()
            if stringWidth(test,font,size)<=width:
                line=test
                continue
            if line:
                result.append(line)
            start=0
            length=0
            for i,ch in enumerate(word):
                step=stringWidth(ch,font,size)
                if length+step>width and i>start:
                    result.append(word[start:i])
                    length=0
                    start=i
                length+=step
            line=word[start:]
        result.append(line)
    return result


def pdf(body,geometry,analysis):
    buf=BytesIO()
    c=Canvas(buf,pagesize=(595,842),pageCompression=1,invariant=1)
    c.setTitle("Schall | Vorberechnung")

    def text(x,y,value,size=9,bold=False,color="#17314a",right=False):
        c.setFillColor(HexColor(color))
        c.setFont("Helvetica-Bold" if bold else "Helvetica",size)
        (c.drawRightString if right else c.drawString)(x,y,latin(value))

    def rect(x,y,width,height,fill):
        c.setFillColor(HexColor(fill))
        c.rect(x,y,width,height,stroke=0,fill=1)

    def write(y,message):
        for line in wrap(message,"Helvetica",8.5,505):
            if y<67:
                y=page("Fortsetzung")
            text(44,y,line,8.5)
            y-=11
        return y-4

    def page(title):
        if getattr(c,"header_done",False):
            c.showPage()
        c.header_done=True
        c.bookmarkPage(str(c.getPageNumber()))
        c.addOutlineEntry(title,str(c.getPageNumber()))
        text(44,799,"VECTOPLAN   /   SCHALL",10,True,"#115b91")
        text(551,799,"VORBERECHNUNG",9,True,"#965016",True)
        rect(44,788,507,1.1,"#16446c")
        t=wrap(title,"Helvetica-Bold",15,507)[0]
        text(44,763,t,15,True)
        name=wrap(str(body["name"]),"Helvetica",8,340)[0]
        text(44,745,name,8,False,"#506887")
        text(551,745,"CAD "+body["model"].split("|")[0]+"   /   Heft "+str(body["version"]),8,True,"#506887",True)
        rect(44,54,507,.7,"#d1dce9")
        text(44,37,"Entwurf   /   Fachliche Prüfung offen   /   Kein normativer Nachweis",8)
        text(551,37,str(c.getPageNumber()),9,True,"#16446c",True)
        return 726

    def formula(y,spec):
        lines=wrap(spec["formula"],"Helvetica-Bold",10,486) if spec["formula"] else []
        caption=wrap(spec["caption"],"Helvetica",8.6,486)
        h=15+len(lines)*14+len(caption)*11
        rect(44,y-h,507,h,"#f1f6fc")
        rect(44,y-h,2,h,"#3873aa")
        y-=15
        for line in lines:
            text(54,y,line,10,True,"#163f69")
            y-=14
        for line in caption:
            text(54,y,line,8.6,False,"#38536e")
            y-=11
        return y-9

    def schedule(spec,y,title):
        widths=[507*w/sum(spec["widths"]) for w in spec["widths"]]
        def heading(y):
            if spec["title"]:
                for line in wrap(spec["title"],"Helvetica-Bold",9,507):
                    text(44,y-9,line,9,True,"#174779")
                    y-=14
            headings=[wrap(v,"Helvetica-Bold",7.7,w-7) for w,v in zip(widths,spec["headers"])]
            h=8+9*max(map(len,headings))
            rect(44,y-h,507,h,"#e1ebf6")
            x=44
            for i,(w,lines) in enumerate(zip(widths,headings)):
                right=i in spec["numeric"]
                for j,line in enumerate(lines):
                    text(x+w-4 if right else x+4,y-11-9*j,line,7.7,True,"#254564",right)
                x+=w
            return y-h
        if not spec["rows"]:
            return y
        if y<126:
            y=page(title+"   /   Fortsetzung")
        y=heading(y)
        for index,row in enumerate(spec["rows"]):
            cells=list(row["cells"])
            status=row.get("status")
            if status in ("open","pass","fail","stale") and STATUS[status] not in cells[-1]:
                cells[-1]+=" · "+STATUS[status]
            if row.get("ref"):
                cells[-1]+="  "+row["ref"]
            def bold(i):
                return i==0 or bool(status and i==len(cells)-1)
            lines=[wrap(v,"Helvetica-Bold" if bold(i) else "Helvetica",8,w-8)
                   for i,(w,v) in enumerate(zip(widths,cells))]
            length=max(map(len,lines))
            start=0
            pad=3.2 if spec["headers"][0]=="Pos." else 5
            while start<length:
                space=int((y-65-pad)/9.5)
                if space<1 or (start==0 and length>space and length<60):
                    y=heading(page(title+"   /   Fortsetzung"))
                    space=int((y-65-pad)/9.5)
                count=min(length-start,space)
                h=pad+9.5*count
                if index%2:
                    rect(44,y-h,507,h,"#f4f8fc")
                rect(44,y-h,507,.4,"#d6e0ed")
                x=44
                for i,(w,values) in enumerate(zip(widths,lines)):
                    right=i in spec["numeric"] or bool(status and i==len(cells)-1)
                    color="#183650"
                    if status and i==len(cells)-1:
                        color={"open":"#925313","fail":"#ad3340","pass":"#136553","stale":"#677789"}.get(status,"#16537e")
                    for j,line in enumerate(values[start:start+count]):
                        text(x+w-4 if right else x+4,y-10-9.5*j,line,8,bold(i),color,right)
                    x+=w
                start+=count
                y-=h
        return y-11

    def sketch(f,selected=None,reverse=False):
        plan=f.get("plan")
        if not plan:
            return 700
        scale=min(500/plan["width"],355/plan["height"])
        left=297.5-plan["width"]*scale/2
        def at(x,y):
            return left+x*scale,710-y*scale
        def xy(p):
            return at(*project(plan["matrix"],p))
        c.saveState()
        for i,r in enumerate(f["rooms"]):
            color="#eff4f9"
            if selected and i==selected["b" if reverse else "a"]: color="#a6e2de"
            if selected and i==selected["a" if reverse else "b"]: color="#98c5f8"
            path=c.beginPath()
            for ring in [r["points"],*r["holes"]]:
                path.moveTo(*xy(ring[0]))
                for pt in ring[1:]:
                    path.lineTo(*xy(pt))
                path.close()
            c.setFillColor(HexColor(color))
            c.drawPath(path,stroke=0,fill=1)
        c.setLineCap(1)
        for w in f["walls"]:
            color="#324f70" if w["kind"]=="exterior" else "#54799e" if w["kind"] in ("party","stair") else "#92aac2"
            c.setStrokeColor(HexColor(color))
            c.setLineWidth(w["width"]*plan["scale"]*scale)
            c.line(*xy(w["a"]),*xy(w["b"]))
            for op in w["openings"]:
                c.setStrokeColor(HexColor("#ffffff" if op["type"]=="Tür" else "#66c0cf"))
                c.line(*xy(op["a"]),*xy(op["b"]))
        if selected:
            c.setLineWidth(4)
            c.setStrokeColor(HexColor("#dc650e"))
            c.line(*xy(selected["start"]),*xy(selected["end"]))
        def measure(x,y,length,value,angle=0):
            c.saveState()
            c.translate(*at(x,y))
            c.rotate(angle)
            c.setFillColor(HexColor("#536d89"))
            c.setStrokeColor(HexColor("#617c98"))
            c.setFont("Helvetica",8)
            c.setLineWidth(.55)
            end=length*scale
            c.line(0,0,end,0)
            for i in (0,end):
                c.line(i-2,-2,i+2,2)
                c.line(i,-6,i,3)
            c.drawCentredString(end/2,3,num(value)+" m")
            c.restoreState()
        measure(54,24,plan["width"]-84,plan["axes"][0])
        measure(24,plan["height"]-30,plan["height"]-84,plan["axes"][1],90)
        c.setFillColor(HexColor("#254363"))
        for r in plan["rooms"]:
            for i,line in enumerate(r["lines"]):
                x,y=at(r["x"],r["y"]+(i-(len(r["lines"])-1)/2)*(r["size"]+1))
                size=r["size"]*scale
                c.setFont("Helvetica-Bold",size)
                c.drawCentredString(x,y-size*.34,line)
        for tag in plan["tags"]:
            active=selected and selected["wall"]==tag["wall"]
            x,y=at(tag["x"],tag["y"])
            w,h=tag["width"]*scale,22*scale
            c.setLineWidth(.65)
            c.setStrokeColor(HexColor("#bd5007" if active else "#7597ba"))
            if tag["leader"]:
                c.line(x,y,*at(*tag["leader"]))
            c.setFillColor(HexColor("#bd5007" if active else "#ffffff"))
            c.roundRect(x-w/2,y-h/2,w,h,4*scale,stroke=1,fill=1)
            c.setFillColor(HexColor("#ffffff" if active else "#154778"))
            c.setFont("Helvetica-Bold",14*scale)
            c.drawCentredString(x,y-4.8*scale,tag["name"])
        c.restoreState()
        bottom=at(0,plan["height"])[1]-10
        for i,layout in enumerate(plan["rooms"]):
            if layout.get("key"):
                r=f["rooms"][i]
                bottom=write(bottom," · ".join(filter(None,[layout["lines"][0],r["unit"],r["name"]])))
        return bottom

    def illustration(y,f,selected,reverse):
        vertical=f is None
        scene=geometry["deckViews"].get(selected["id"]) if vertical else f.get("cutaway")
        if not selected or not scene:
            return y
        shape=scene["contacts"][selected["id"]]
        x0,y0,w,h=scene["view"]
        scale=min(319/w,(169 if vertical else 220)/h)
        height=max(h*scale+14,130)
        if y-height<67:
            y=page("Schallweg   /   "+("Geschossdecke" if vertical else f["name"]))
        rect(44,y-height,507,height,"#f4f8fc")
        x=206-w*scale/2
        top=y-(height-h*scale)/2
        def at(p):
            return x+(p[0]-x0)*scale,top-(p[1]-y0)*scale
        def face(rings,color,stroke,opacity,width=1):
            path=c.beginPath()
            for ring in rings:
                if not ring:
                    continue
                path.moveTo(*at(ring[0]))
                for pt in ring[1:]:
                    path.lineTo(*at(pt))
                path.close()
            c.setLineWidth(width*scale)
            c.setFillColor(HexColor(color))
            c.setFillAlpha(opacity)
            c.setStrokeColor(HexColor(stroke))
            c.drawPath(path,stroke=1,fill=1,fillMode=0)
        c.saveState()
        c.setLineJoin(1)
        for p in scene["base"]:
            face([p],"#aec2d7","#87a2bf",.9)
        for r in ([] if vertical else scene["rooms"]):
            face(r["base"],"#e1eaf5","#aabdd5",1)
        for outer,p,rim,panes in scene["walls"]:
            face([p,*[v[1] for v in panes]],"#abc5e1" if outer else "#d4e0ed",
                 "#839ebb" if outer else "#b9ccdf",.32 if outer else .2)
            face([rim],"#99b6d2" if outer else "#c5d6e5","#9eb4cc",.64)
            for glass,pane in panes:
                face([pane],"#8bcfdf" if glass else "#fcfdff","#4d8da9" if glass else "#9eb4cc",.5,1.8)
        pair=[0,1] if vertical else [selected["a"],selected["b"]]
        sender,target=reversed(pair) if reverse else pair
        for index,color,stroke in ((sender,"#17a39a","#087c77"),(target,"#478ee4","#2358a4")):
            r=scene["rooms"][index]
            for side in r["sides"]:
                face([side],color,stroke,.55,1.4)
            face(r["lid"],color,stroke,.52,1.6)
        face(shape["plane"],"#fa971d","#c65c08",.96,3)
        a,b=(at(scene["rooms"][i]["anchor"]) for i in (sender,target))
        m=at(shape["center"])
        c.setFillAlpha(1)
        c.setLineWidth(6*scale)
        c.setFillColor(HexColor("#122e51"))
        c.setStrokeColor(HexColor("#122e51"))
        c.line(*a,*m)
        c.line(*m,*b)
        c.circle(*a,6*scale,fill=1,stroke=0)
        c.translate(*b)
        c.rotate(degrees(atan2(b[1]-m[1],b[0]-m[0])))
        c.scale(scale,scale)
        path=c.beginPath()
        path.moveTo(4,0)
        for pt in ((-22,-13),(-18,0),(-22,13)):
            path.lineTo(*pt)
        path.close()
        c.drawPath(path,stroke=0,fill=1)
        c.restoreState()
        sy=y-height/2+50
        title=("Von unten nach oben" if reverse else "Von oben nach unten") if vertical else "Schallweg · "+selected["position"]
        text(376,sy,title,11,True)
        names=scene["labels"] if vertical else [room(r) for r in f["rooms"]]
        sy-=19
        for name,val,color in (("Sender",names[sender],"#118981"),
                               ("Empfänger",names[target],"#3270c4"),
                               ("Trennfläche",num(selected["area"] if vertical else selected["net"])+" m² netto","#ed8314")):
            lines=wrap(val,"Helvetica",9,158)
            rect(376,sy-13,2,21,color)
            text(384,sy,name,8,True,color)
            for line in lines[:2]:
                sy-=10
                text(384,sy,line,9)
            sy-=21
        return y-height-14

    sheets=analysis["sheets"]
    for group in ("overview","quality",*TITLES):
        if group not in sheets:
            continue
        if group=="book":
            # Keep each plan as an independent PDF destination. The selected
            # direction is reproducible and never depends on a browser session.
            notes={}
            for f,spec in zip(geometry["floors"],sheets["book"],strict=True):
                title=f"G{f['building']}   /   {f['name']}"
                page("Positionsplan   /   "+title)
                selected=max(f["cases"],key=lambda c:("value" in analysis["results"][c["id"]],c["between"],c["net"]),default=None)
                reverse=selected and body["changes"].get(selected["id"],{}).get("reverse",False)
                y=sketch(f,selected,reverse)
                y=illustration(y,f,selected,reverse)
                if f["unassigned"]:
                    y=write(y,"Ohne Kontakt · "+", ".join(f["rooms"][i]["name"] for i in f["unassigned"]))
                if not selected:
                    write(y,"Keine erkannten Kontakte.")
                    continue
                if y>=123:
                    write(y,"Schematischer Direktweg · "+str(len(f["cases"]))+" Wandabschnitte. Positionen mit mehreren Abschnitten sind in der Tabelle mit .1, .2 usw. gekennzeichnet.")
                title="Luftschall · Wände   /   "+title
                y=formula(page(title),spec)
                for t in spec["tables"]:
                    if t["headers"][0]=="Kürzel":
                        for row in t["rows"]:
                            ref,content=row["cells"]
                            notes[content]=ref
                        continue
                    y=schedule(t,y,title)
            if notes:
                title="Luftschall · Hinweise zu den Wandpositionen"
                key=table("Kürzel|Hinweis",[12,88])
                for content,ref in notes.items():
                    add(key,ref,content)
                schedule(key,page(title),title)
            continue
        spec=sheets[group]
        title=spec["title"]
        y=page(title)
        if group=="vertical":
            selected=next((v for v in geometry["vertical"] if v["id"] in geometry["deckViews"]),None)
            if selected:
                y=illustration(y,None,selected,False)
        y=formula(y,spec)
        for t in spec["tables"]:
            y=schedule(t,y,title)
        for note in spec.get("notes",[]):
            y=write(y,note)
        if group=="overview":
            for line in ["Bearbeiter-ID "+str(body["actor"])+"   /   "+body["changed"],
                         "Modell "+body["model"],"CAD-Auszug "+geometry["hash"],
                         "Rechenstand "+analysis["engine"]+"   /   "+analysis.get("calculated",""),
                         "Nicht zugeordnete Eingabesätze · "+str(len(analysis["orphans"]))]:
                y=write(y,line)
    c.save()
    return buf.getvalue()
