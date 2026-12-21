"""Cross-check compact plans independently of the generator's access graph."""
from copy import deepcopy
import math
import pytest
from shapely import Polygon, Point, unary_union
from app import create_app
from src.planner import plan
from src.preferences import fit
from src.schema import PlanError

def request(width=42000,depth=14000,**options):
    return dict(schema="vp-plan/1",ring=[[0,0],[width,0],[width,depth],[0,depth]],
                path=[[0,depth/2],[width,depth/2]],options={"count":7,"depth":depth,**options})

def region(r):
    return Polygon(r["points"],r.get("holes",[]))

def check(f):
    outer=region(f["outline"])
    spaces=[region(v) for v in [*f["units"],*f["cores"],*f["halls"]]]
    assert all(r.is_valid and r.area>0 for r in spaces)
    assert abs(sum(r.area for r in spaces)-outer.area)<1000
    assert unary_union(spaces).symmetric_difference(outer).area<1000
    assert sum(d["kind"]=="entry" for d in f["doors"])==len(f["halls"])
    for u in f["units"]:
        assert u["via"] in ["entry",*[c["id"] for c in f["cores"]],*["entry"+str(i) for i in range(len(f["halls"]))]]
        assert any(d["owner"]==u["id"] for d in f["doors"])
        if f["options"]["style"]!="solid":
            assert any(w["owner"]==u["id"] for w in f["windows"])
        assert region(u).contains(Point(u["label"]))
    for op in [*f["doors"],*f["windows"]]:
        w=f["walls"][op["wall"]]
        for x in (op["a"],op["b"]):
            assert math.dist(w["a"],x)+math.dist(w["b"],x)-math.dist(w["a"],w["b"])<.05
        if op["kind"]=="window":
            assert w["outside"]
    assert abs(sum(f["metrics"]["glazing"].values())-f["metrics"]["glass"])<.2
    assert len(f["features"])==10

@pytest.mark.parametrize("depth",[6000,14000])
@pytest.mark.parametrize("elbow",[False,True])
def test_floor(depth,elbow):
    q=request(depth=depth)
    a=depth//2
    if elbow:
        q.update(ring=[[0,0],[42000,0],[42000,depth],[depth,depth],[depth,29000],[0,29000]],
                 path=[[a,29000],[a,a],[42000,a]])
    rows=plan(q)
    assert 1<=len(rows)<=3
    for row in rows:
        check(row)
        assert row["cores"] and row["metrics"]["lifts"]>=1

def test_oblique_brush_wings():
    # Coordinates captured from the isolated CAD sample in the browser.
    q=request(depth=12000,count=6,occupancy=2)
    q.update(ring=[[0,0],[-10904.265,-37234.841],[17577.168,-32930.095],[19370.506,-44795.336],
                   [-27706.062,-51910.59],[-11516.327,3372.569]],
             path=[[-5758.163,1686.285],[-19305.163,-44572.715],[18473.837,-38862.715]])
    rows=plan(q)
    for row in rows:
        check(row)
    for unit in rows[0]["units"]:
        poly=region(unit)
        assert poly.length**2/(16*poly.area)<=2.6
        assert 42<=unit["area"]<=110

def test_direction_and_fixed_cores():
    q=request(cores=2,lifts=2,pins=[25,75],access="center",kind="office",target=120,max=180,
              mix=[[75,40],[140,60]],style="band",balcony=1200)
    for f in plan(q):
        check(f)
        assert [c["position"] for c in f["cores"]]==[25,75]
        assert sum(len(c["shafts"]) for c in f["cores"])==2
        assert any(w.get("balcony") for w in f["windows"])

@pytest.mark.parametrize("entry,pin,x",[("auto",78,42000),("auto",22,0),("start",78,0),("end",22,42000)])
def test_entry_follows_stair_or_manual_direction(entry,pin,x):
    f=plan(request(access="center",pins=[pin],entry=entry))[0]
    door=next(d for d in f["doors"] if d["kind"]=="entry")
    assert door["a"][0]==door["b"][0]==x
    check(f)

def test_trim_both_ends_for_oblique_side_corridor():
    from shapely import LineString
    axis=LineString([(0,0),(2800,-14200),(24950,-4350)])
    ring=axis.buffer(4000,cap_style=2,join_style=2)
    q=request(depth=8000,rise=2770,occupancy=2,target=60,min=40,max=85)
    q.update(ring=[list(p) for p in list(ring.exterior.coords)[:-1]],path=[list(v) for v in axis.coords])
    r=plan(q)[0]
    check(r)
    hall=unary_union([region(h) for h in r["halls"]])
    assert r["metrics"]["reclaimed"]>12 and r["metrics"]["net"]>230
    assert len(r["units"])==4
    for end in (axis.coords[0],axis.coords[-1]):
        assert hall.distance(Point(end))>4100
    assert all(d.get("swing") in [-1,1] for d in r["doors"] if d["kind"]=="unit")
    for d in r["doors"]:
        assert hall.boundary.distance(Point(d["a"]))<.1


@pytest.mark.parametrize("round_mm",[False,True])
def test_independent_blocks_on_long_residential_wings(round_mm):
    from shapely import LineString
    axis=LineString([(0,0),(0,92000),(13000,102000),(41000,97000),(48000,0)])
    ring=axis.buffer(3450,cap_style=2,join_style=2)
    q=request(depth=6900,rise=2645,count=9)
    q.update(ring=[list(p) for p in list(ring.exterior.coords)[:-1]],path=[list(v) for v in axis.coords])
    if round_mm:
        q["ring"]=[[round(x),round(y)] for x,y in q["ring"]]
    for f in plan(q):
        check(f)
        assert all(42 <= u["area"] <= 110 for u in f["units"])
        assert f["metrics"]["hall"]<.1*f["metrics"]["gross"]
        assert len(f["cores"])==len(f["halls"])>=4
        for core,hall in zip(f["cores"],f["halls"]):
            units=[u["id"] for u in f["units"] if u["via"]==core["id"]]
            assert 2<=len(units)<=4
            for door in f["doors"]:
                if door["owner"] in units+[core["id"]]:
                    assert region(hall).boundary.distance(Point(door["a"]))<.1
        assert {w["sill"] for w in f["windows"]}=={0,900}
        assert all(w["owner"].startswith("E") and w["height"]+w["sill"]==2645-170-300 for w in f["windows"])

def test_inference_without_centerline():
    q=request(lifts=0,style="solid")
    del q["path"]
    f=plan(q)[0]
    check(f)
    assert f["metrics"]["lifts"]==0 and not f["windows"]

def test_gallery():
    f=plan(request(access="gallery"))[0]
    assert any(w["rail"] for w in f["walls"])
    check(f)

def test_single_floor():
    f=plan(request(count=1))[0]
    check(f)
    assert not f["cores"] and f["metrics"]["lifts"]==0
    f=plan(request(width=85000,depth=8000,count=1))[0]
    check(f)
    assert len(f["halls"])>=3 and not f["cores"]
    for i,h in enumerate(f["halls"]):
        assert len([u for u in f["units"] if u["via"]=="entry"+str(i)])==2

@pytest.mark.parametrize("patch",[
    dict(mix=[[45,20],[70,60]]),dict(count=90),dict(count=True),dict(hall=90),
    dict(access="unknown"),dict(pins=[0]),dict(cores=3,pins=[5,95]),
    dict(target=999),dict(sill=4000),dict(color="<script>")])
def test_invalid(patch):
    with pytest.raises(PlanError):
        plan(request(**patch))

def test_ranking_accepts_only_bounded_numeric_examples():
    left=[.5,.75,.7,1,1,.75,.3,.03,.18,1]
    right=deepcopy(left)
    right[3]=0
    score=fit([[left,right]]*4)
    assert score(left)>score(right)
    with pytest.raises(PlanError):
        fit([[left,[float("nan")]*10]])

def test_api():
    c=create_app().test_client()
    assert c.get("/health/ready").json["ok"]
    uri="/api/v1/variants"
    assert c.post(uri,json={"schema":"vp-plan/1","ring":[[0,0],[0,6000],[12000,0],[12000,6000]]}).status_code==422
    assert c.post(uri,json={"a":"x"*100000}).status_code==413
    res=c.post(uri,json=request())
    assert res.status_code==200 and res.json["ok"] and res.cache_control.no_store
    assert "levels" not in res.json["variants"][0]
    assert len(res.data)<200000
    check(res.json["variants"][0])


def test_multiple_units_at_one_landing():
    variants=plan(request(width=96000, depth=8000))
    assert {v["perCore"] for v in variants} == {2,3,4}
    for v in variants:
        check(v)
        sizes=[sum(u["via"]==core["id"] for u in v["units"]) for core in v["cores"]]
        assert max(sizes)==v["perCore"] and min(sizes)>=2

@pytest.mark.parametrize("kind",["house","complex"])
def test_neighbourhood_proposals(kind):
    from src.sites import sites
    outline=[[0,0],[115000,0],[115000,76000],[60000,76000],[60000,48000],[0,48000]]
    q=dict(schema="vp-site/1",mode="area",kind=kind,points=outline)
    response=create_app().test_client().post("/api/v1/variants",json=q)
    assert response.status_code==200
    variants=response.get_json()["variants"]
    assert len(variants)==3
    for v in variants:
        lots=[]
        for b in v["buildings"]:
            lot=Polygon(b["lot"])
            assert Polygon(outline).buffer(1).covers(lot)
            assert lot.covers(Polygon(b["ring"]))
            assert all(lot.intersection(old).area<1 for old in lots)
            lots.append(lot)
    sides=sites(dict(q,mode="road",points=[[0,0],[130000,0]],divide=False))
    for v in sides:
        assert not any(b["lot"] for b in v["buildings"])
        assert {math.copysign(1,b["path"][0][1]) for b in v["buildings"]}=={-1,1}
    with pytest.raises(PlanError):
        sites(dict(q,points=[[0,0],[50000,50000],[0,50000],[50000,0]]))


@pytest.mark.parametrize("length,depth",[(11000,9000),(13000,10000),(9000,8000)])
def test_site_house_has_one_home(length,depth):
    result=plan(request(width=length,depth=depth,kind="house",count=2,target=115,min=40,max=180))[0]
    check(result)
    assert len(result["units"])==1 and len(result["cores"])==1
    assert not result["cores"][0]["shafts"]


def test_splayed_site_fits_staggered_rows_without_lot_overlap():
    from src.sites import sites
    coordinates=[[x*200,y*200] for x,y in [(939,290),(1156,380),(1119,454),(937,714),(883,772),(734,700)]]
    rows=sites(dict(kind="house",mode="area",points=coordinates,gap=6))
    assert len(rows[0]["buildings"])>=10
    for row in rows:
        lots=[Polygon(v["lot"]) for v in row["buildings"]]
        homes=[Polygon(v["ring"]) for v in row["buildings"]]
        assert abs(sum(p.area for p in lots)/Polygon(coordinates).area-1)<.0001
        for i,lot in enumerate(lots):
            assert all(lot.intersection(old).area<1 for old in lots[:i])
            assert lot.covers(homes[i])
            assert all(homes[i].distance(other)>=5998 for other in homes[:i])

def test_upper_floor_living_balconies_and_roller_shutter_headroom():
    q=request(width=32000,depth=12000,rise=2645,count=4,inner=120,wall=365,slab=220,buildup=175)
    f=plan(q)[0]
    assert all(w["sill"]+w["height"]<=2645-175-300 for w in f["windows"])
    doors=[w for w in f["windows"] if w.get("balcony")]
    assert len(doors)==len(f["units"])==len({w["owner"] for w in doors})
    assert all(w["sill"]==0 and w["use"]=="living" and w["balconyWidth"]>=1200 for w in doors)
    q["options"]["balcony"]=0
    assert all(not w.get("balcony") for w in plan(q)[0]["windows"])

def test_construction_and_wall_defaults():
    from src.schema import parse
    _, _, settings = parse(request())
    assert (settings["wall"], settings["construction"]) == (365, "masonry")
    for kind in ("steel", "timber"):
        _, _, settings = parse(request(construction=kind, wall=300))
        assert settings["construction"] == kind and settings["wall"] == 300
    with pytest.raises(PlanError):
        parse(request(construction="unknown"))


def test_room_axis_follows_rectangular_exterior_across_site_rotation():
    from shapely import affinity, box, LineString
    from src.rooms import room_axis
    for angle in [0, 27, -63]:
        outline = affinity.rotate(box(0, 0, 12, 8), angle)
        facade = LineString(outline.exterior.coords)
        for offset, expected in [(1.35, 0), (12, 12)]:
            room = affinity.rotate(box(0, 0, 5, 3), angle + offset)
            theta = room_axis(room, facade)
            assert abs(math.remainder(theta-math.radians(angle+expected), math.pi/2)) < 1e-8
