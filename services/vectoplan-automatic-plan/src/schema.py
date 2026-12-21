"""Wire format uses local millimetres. GEOS operations below use metres."""
from shapely import Polygon, LineString

OUTER_WALL_MM = 365
OUTER_WALL = OUTER_WALL_MM / 1000

class PlanError(ValueError):
    pass

def number(n, low, high, name, integer=False):
    if type(n) not in (int,float) or not low <= n <= high or (integer and n != int(n)):
        raise PlanError(f"{name} muss zwischen {low} und {high} liegen.")
    return int(n) if integer else float(n)

def choice(value, options):
    if value not in options:
        raise PlanError("Unbekannte Planungsoption.")
    return value

def points(data, minimum):
    if not isinstance(data,list) or not minimum <= len(data) <= 128:
        raise PlanError("Umriss mit höchstens 128 Punkten wählen.")
    result=[]
    for p in data:
        if not isinstance(p,list) or len(p)!=2:
            raise PlanError("Ungültiger Eckpunkt.")
        result.append(tuple(number(n,-500000,500000,"Koordinate")/1000 for n in p))
    return result

def parse(data):
    if not isinstance(data,dict) or data.get("schema")!="vp-plan/1":
        raise PlanError("Unbekanntes Grundrissformat.")
    holes=data.get("holes",[])
    if not isinstance(holes,list) or len(holes)>6:
        raise PlanError("Höchstens sechs Innenhöfe pro Baukörper.")
    poly=Polygon(points(data.get("ring"),3),[points(h,3) for h in holes])
    if not poly.is_valid or not 12<=poly.area<=18000 or poly.length>1300:
        raise PlanError("Geschlossene, überschneidungsfreie Fläche von 12 bis 18.000 m² wählen.")
    axis=LineString(points(data["path"],2)) if data.get("path") else None
    if axis is not None and (not axis.is_simple or axis.length<1 or axis.length>800 or not poly.buffer(.03).covers(axis)):
        raise PlanError("Die Mittellinie muss innerhalb des Baukörpers verlaufen.")
    opts=data.get("options",{})
    if not isinstance(opts,dict):
        raise PlanError("Einstellungen fehlen.")
    p={}
    for key,default,low,high in [
        ("count",1,1,120),("rise",3000,2200,8000),("target",75,12,3000),
        ("min",42,8,3000),("max",110,12,6000),("hall",1500,1000,4000),
        ("cores",0,0,8),("lifts",-1,-1,12),("wall",OUTER_WALL_MM,100,650),
        ("window",1260,500,4500),("height",1400,300,4500),
        ("sill",900,0,2500),("spacing",3000,900,9000),("depth",0,0,80000),
        ("inner",115,80,300),("slab",200,100,1000),("buildup",170,0,1000),
        ("occupancy",1,1,100),("unitCost",2200,0,20000),("balcony",1500 if opts.get("kind","housing") in ("housing","house","mixed") else 0,0,3000),
        ("balconyWidth",3200,1200,6000)]:
        p[key]=number(opts.get(key,default),low,high,key,True)
    if not p["min"]<=p["target"]<=p["max"]:
        raise PlanError("Die Zielgröße muss im gewählten Größenbereich liegen.")
    # Reserve the roller shutter box below the slab, measured from finished floor.
    limit=p["rise"]-p["buildup"]-300
    p["height"]=min(p["height"],limit-p["sill"])
    if p["height"]<300:
        raise PlanError("Brüstung, Fußboden und Decke lassen zu wenig Fensterhöhe.")
    p["kind"]=choice(opts.get("kind","housing"),["housing","office","house","hotel","industrial","mixed","public","other"])
    p["style"]=choice(opts.get("style","grid"),["grid","band","full","solid"])
    p["access"]=choice(opts.get("access","auto"),["auto","center","left","right","gallery"])
    p["objective"]=choice(opts.get("objective","balance"),["balance","area","distance","light","count","cost"])
    p["entry"]=choice(opts.get("entry","auto"),["auto","start","end"])
    p["construction"]=choice(opts.get("construction","masonry"),["masonry","timber","steel"])
    p["cladding"]=choice(opts.get("cladding","plaster"),["plaster","panels","timber","brick"])
    p["color"]=opts.get("color","#e5ddd0")
    if not isinstance(p["color"],str) or len(p["color"])!=7 or p["color"][0]!="#" or any(c not in "0123456789abcdefABCDEF" for c in p["color"][1:]):
        raise PlanError("Ungültige Fassadenfarbe.")
    p["mix"]=[]
    mix=opts.get("mix",[])
    if not isinstance(mix,list) or len(mix)>8:
        raise PlanError("Bis zu acht Einheitsgrößen angeben.")
    for row in mix:
        if not isinstance(row,list) or len(row)!=2:
            raise PlanError("Mischung als Fläche und prozentualen Anteil angeben.")
        p["mix"].append([number(row[0],p["min"],p["max"],"Größe"),number(row[1],1,100,"Anteil")])
    if mix and abs(sum(r[1] for r in p["mix"])-100)>.01:
        raise PlanError("Anteile müssen zusammen 100 % ergeben.")
    pins=opts.get("pins",[])
    if not isinstance(pins,list) or len(pins)>8:
        raise PlanError("Bis zu acht Kernpositionen angeben.")
    p["pins"]=[number(v,0,100,"Kernposition") for v in pins]
    if p["pins"] and p["cores"] and len(p["pins"])!=p["cores"]:
        raise PlanError("Eine Position je festgelegtem Kern angeben.")
    p["sun"]=number(opts.get("sun",0),-360,360,"Nordwinkel")
    for k,default in [("wallU",.24),("windowU",1.3)]:
        p[k]=number(opts.get(k,default),.01,8,k)
    if p["count"]*(p["rise"]+p["slab"])>120000 or poly.area/p["target"]>130:
        raise PlanError("Bitte in kleinere Gebäudeabschnitte aufteilen.")
    return poly,axis,p
