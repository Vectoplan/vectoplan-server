"""Check the returned geometry independently of the packing algorithm."""
import math
import pytest
from shapely import Polygon, LineString, unary_union
from src.site_rules import rules, dimension, catalogue
from src.sites import sites
from src.planner import plan
from src.schema import PlanError

def lot(**kw):
    return dict(schema="vp-site/1", mode="area", kind="complex", count=4,
                points=[[0,0],[100000,0],[100000,85000],[0,85000]],**kw)

def test_profile_limits():
    assert catalogue()["order"][0]=="grz"
    wa=rules(lot())
    assert wa["bmz"] is None and wa["grz2"]==pytest.approx(.6)
    assert rules(lot(rules={"area":"GE"}))["factor"]==.2
    assert rules(lot(rules={"largeCity":True}))["factor"]==1
    assert rules(lot(rise=4000))["bmz"]==pytest.approx(4.2)
    for param in ({"maxHeight":8},{"maxFloors":3},{"bmz":.05},{"boundary":2}):
        with pytest.raises(PlanError):sites(lot(rules=param))

@pytest.mark.parametrize("pitch,share",[(30,1/3),(70,1/3),(71,1)])
def test_ridge_and_setback(pitch,share):
    p=dimension(rules(lot(rules={"pitch":pitch})),32,12,6)
    assert p["H"]==pytest.approx(p["wall"]+p["roof"]*share)
    assert p["ridge"]==pytest.approx(4*(2.645+.2)+6*math.tan(math.radians(pitch)))
    assert p["clearance"]==pytest.approx(max(3,p["H"]*.4))

def test_sealing_and_parking():
    v=sites(lot(variant="Standard",rules={"basements":2}))[0]
    m=v["metrics"]
    assert m["street"]=="boundary"
    assert m["parking"]+m["garage"]+m["underground"]+m["missing"]==m["required"]
    assert m["underground"]>0
    building=[]
    for b in v["buildings"]:
        base=Polygon(b["ring"]).buffer(182.5,join_style=2)
        assert base.distance(Polygon(b["lot"]).boundary)>=1000*m["clearance"]-4
        assert b["ratios"][0]<=.4 and b["ratios"][1]<=.6 and b["ratios"][2]<=1.2
        building.append(base)
    ground=[Polygon(z["ring"],z.get("holes")) for z in v["zones"] if z["type"]!="underground"]
    assert sum(p.area for p in ground+building)-unary_union(ground+building).area<1e6
    sealed=[Polygon(z["ring"]) for z in v["zones"] if z["type"]!="green"]
    assert unary_union(sealed+building).area/1e6==pytest.approx(m["sealed"],abs=.5)
    assert any(z["type"]=="ramp" for z in v["zones"])
    assert sites(lot(variant="Standard",rules={"parking":0}))[0]["metrics"]["required"]==0

def test_street_lookup_and_fallback(monkeypatch):
    q=lot(location=[11,48],variant="Standard",divide=False)
    monkeypatch.setattr("src.site_zones.streets",lambda *a:[[[11,47.99998],[11.002,47.99998]]])
    v=sites(q)[0]
    assert v["metrics"]["street"]=="wfs"
    drive=[Polygon(z["ring"]) for z in v["zones"] if z["type"]=="drive"]
    assert drive and all(d.bounds[1]==0 for d in drive)
    def unavailable(*a):raise TimeoutError
    monkeypatch.setattr("src.site_zones.streets",unavailable)
    assert sites(q)[0]["metrics"]["street"]=="boundary"
    assert sites({**q,"mode":"road","points":q["points"][:2]})[0]["metrics"]["street"]=="drawn"

@pytest.mark.parametrize("x,y",[(32000,12000),(11000,9000)])
def test_room_doors_and_areas(x,y):
    f=plan(dict(schema="vp-plan/1",ring=[[0,0],[x,0],[x,y],[0,y]],path=[[0,y/2],[x,y/2]],
                options=dict(count=4,depth=y,kind="housing" if x==32000 else "house")))[0]
    for unit in f["units"]:
        sub=[Polygon(a["points"],a.get("holes")) for a in f["rooms"] if a["owner"]==unit["id"]]
        expected={"Flur","Wohnen","Bad/WC","Schlafen","Küche"}
        if x==32000 and unit["area"]>=75:expected.add("Kind 1")
        assert len(sub)==len(expected)
        assert {a["name"] for a in f["rooms"] if a["owner"]==unit["id"]}==expected
        assert any(w["use"]=="kitchen" and w["owner"]==unit["id"] for w in f["windows"])
        assert any(w["use"]=="bath" and w["owner"]==unit["id"] and w["sill"]>0 for w in f["windows"])
        original=Polygon(unit["points"],unit.get("holes"))
        assert unary_union(sub).symmetric_difference(original).area<10000
        assert abs(sum(s.area for s in sub)-original.area)<10000
        assert sum(d["owner"]==unit["id"] for d in f["roomDoors"])==len(expected)-2  # Flur und Wohnen sind offen verbunden
    for d in f["roomDoors"]:
        segment=(f["walls"]+f["roomWalls"])[d["wall"]]
        assert LineString([segment["a"],segment["b"]]).buffer(1).covers(LineString([d["a"],d["b"]]))


def test_web_grid_scale_and_no_distant_roads(monkeypatch):
    from src.site_zones import street_reference
    site=Polygon([(0,0),(50,0),(50,60),(0,60)])
    q=lot(location=[11,48],metresPerDegree=[111111,111111])
    monkeypatch.setattr("src.site_zones.streets",lambda *a:[[[11.00054,48],[11.00054,48.001]]])
    roads,source=street_reference(q,site,False)
    assert source=="wfs" and roads.distance(site)==pytest.approx(10,abs=.01)
    monkeypatch.setattr("src.site_zones.streets",lambda *a:[[[11.001,48],[11.001,48.001]]])
    assert street_reference(q,site,False)==(None,"boundary")


def test_parking_presets_and_local_override():
    assert rules(lot())["parking"]==2
    assert rules(lot(rules=dict(parkingMode="bound")))["parking"]==.5
    assert rules(lot(rules=dict(parkingMode="custom",parking=1.25)))["parking"]==1.25
    with pytest.raises(PlanError):rules(lot(rules=dict(parkingMode="guess")))

def test_driveways_touch_public_perimeter_and_follow_angled_house():
    area=[[0,0],[80000,60000],[29000,128000],[-51000,68000]]
    v=sites(dict(kind="house",mode="area",points=area,variant="Standard"))[0]
    m=v["metrics"]
    assert m["units"]==m["parking"]==m["garage"]==len(v["buildings"]) and not m["missing"]
    outside=Polygon(area).boundary.buffer(2)
    for b in v["buildings"]:
        lot=Polygon(b["lot"]).buffer(2)
        drives=[Polygon(z["ring"]) for z in v["zones"] if z["type"]=="drive" and lot.covers(Polygon(z["ring"]))]
        assert drives and all(d.intersection(outside).length>2500 for d in drives)
        for z in v["zones"]:
            if z["type"] not in ("parking","garage") or not lot.covers(Polygon(z["ring"])):continue
            assert min(Polygon(z["ring"]).distance(d) for d in drives)<2
            def angle(points):
                (x,y),(X,Y)=points[:2]
                return math.atan2(Y-y,X-x)
            assert abs(math.sin(2*(angle(b["path"])-angle(z["ring"]))))<.002

@pytest.mark.parametrize("form",["open","joined"])
def test_connected_site_consistent_with_automatic_floor(form):
    v=sites(dict(lot(variant="Standard",divide=False,autoFloors=True,form=form,
                     rules=dict(maxFloors=4,parkingMode="bound")),
                 points=[[0,0],[110000,0],[110000,32000],[0,32000]]))[0]
    m=v["metrics"]
    assert m["floors"]==v["rules"]["count"]<=4 and not m["missing"]
    assert m["required"]==math.ceil(.5*m["units"])
    w=math.dist(*v["buildings"][0]["path"])
    if form=="open":assert w<=49700
    else:assert w>50000
    total=0
    for b in v["buildings"]:
        f=plan(dict(schema="vp-plan/1",ring=b["ring"],path=b["path"],siteTemplate=True,
                    options=dict(count=m["floors"],rise=2645,depth=b["depth"])))[0]
        total+=len(f["units"])*m["floors"]
    assert total==m["units"]

def test_private_stair_open_and_template_reusable():
    # Project axes rotated, template starts at the end of the building line.
    b=dict(schema="vp-plan/1",siteTemplate=True,ring=[[6600,8800],[-600,14200],[-7200,5400],[0,0]],
           path=[[-3600,2700],[3000,11500]],options=dict(kind="house",rise=2645,count=2,depth=9000))
    f=plan(b)[0]
    assert f["cores"][0]["openLanding"] and not any(op["kind"]=="stair" for op in f["doors"])
    assert {room["name"] for room in f["rooms"]}=={"Flur","Wohnen","Bad/WC","Schlafen","Küche"}
    assert any(op["use"]=="bath" for op in f["windows"])
    for op in f["windows"]+f["doors"]+f["roomDoors"]:
        segment=(f["walls"]+f["roomWalls"])[op["wall"]]
        assert LineString([segment["a"],segment["b"]]).buffer(1).covers(LineString([op["a"],op["b"]]))
    assert f==plan(b)[0]

def test_skew_front_keeps_garden_and_ramp_uses_corner():
    from src.site_zones import frames,access
    road=LineString([(0,0),(60,9)])
    length,module,link=next(frames([road],0,2.6))
    drive,h=link(0,52,6)
    assert drive.is_valid and drive.area<52*6+5
    assert drive.distance(road)<.001 and h>6
    parcel=Polygon([(0,0),(80,0),(80,60),(0,60)])
    blocks=Polygon([(24,22),(55,22),(55,40),(24,40)])
    zones,count=access(parcel,blocks,[LineString([(0,0),(80,0)])],0,rules(lot()),65,2300)
    ramp=next(p for kind,p in zones if kind=="ramp")
    assert count>0 and (ramp.bounds[0]<.01 or ramp.bounds[2]>79.99)
    assert ramp.disjoint(blocks)


@pytest.mark.parametrize("width,depth",[(9000,8000),(11000,9000),(13000,10000)])
def test_family_storeys(width,depth):
    data=dict(schema="vp-plan/1",siteTemplate=True,ring=[[width,0],[width,depth],[0,depth],[0,0]],
              path=[[0,depth/2],[width,depth/2]],options=dict(depth=depth,kind="house",count=2,rise=2645))
    ground=plan(data)[0]
    assert ground["overrides"][0]["levels"]==[1]
    upper=ground["overrides"][0]["value"]
    assert upper["cores"]==ground["cores"]
    data["options"]["count"]=1
    for level in (upper,plan(data)[0]):
        areas=[Polygon(a["points"],a.get("holes")) for a in level["rooms"]]
        assert abs(sum(a.area for a in areas)-unary_union(areas).area)<10000
        assert unary_union(areas).symmetric_difference(Polygon(level["units"][0]["points"])).area<10000
        for name in ("Schlafen","Bad/WC","Kind 1","Kind 2"):
            i=next(i for i,r in enumerate(level["rooms"]) if r["name"]==name)
            assert any(o["room"]==i for o in level["roomDoors"])
            assert any(areas[i].distance(LineString((o["a"],o["b"])).centroid)<1 for o in level["windows"])


def test_facade_bath_and_access():
    f=plan(dict(schema="vp-plan/1",siteTemplate=True,ring=[[32000,0],[32000,12000],[0,12000],[0,0]],
                path=[[0,6000],[32000,6000]],options=dict(depth=12000,count=4,rise=2645)))[0]
    for unit in f["units"]:
        spaces={r["name"]:Polygon(r["points"]) for r in f["rooms"] if r["owner"]==unit["id"]}
        assert spaces["Bad/WC"].intersection(spaces["Schlafen"]).length>1200
        assert any(o["use"]=="kitchen" and spaces["Küche"].distance(LineString([o["a"],o["b"]]).centroid)<2
                   for o in f["windows"])
        for door in f["roomDoors"]:
            if door["owner"]==unit["id"] and door["name"] in ("Bad/WC","Schlafen"):
                assert spaces["Flur"].distance(LineString([door["a"],door["b"]]).centroid)<1


def test_quota_setback_and_parking_choice():
    query=lot(buildingCount=2,variant="Standard",parkingLayout="court",garageMode="off",divide=True)
    layout=sites(query)[0]
    assert len(layout["buildings"])==2 and all(b["lot"] for b in layout["buildings"])
    for b in layout["buildings"]:
        margin=Polygon(b["setback"]).boundary.distance(Polygon(b["ring"]))
        assert margin==pytest.approx(182.5+1000*layout["metrics"]["clearance"],abs=3)
    assert not any(z["type"] in ("ramp","underground") for z in layout["zones"])
    spaces=[Polygon(z["ring"]) for z in layout["zones"] if z["type"] in ("parking","garage")]
    assert len(spaces)>2
    drives=[Polygon(z["ring"]) for z in layout["zones"] if z["type"]=="drive"]
    assert all(min(p.distance(d) for d in drives)<2 for p in spaces)
    assert any(abs(a.distance(b)-6000)<2 for a in spaces for b in spaces)
    tg=sites(dict(query,garageMode="prefer"))[0]
    assert tg["metrics"]["underground"]>0 and any(z["type"]=="ramp" for z in tg["zones"])
    assert not any(z["type"] in ("parking","garage") for z in tg["zones"])
    with pytest.raises(PlanError):sites(dict(query,buildingCount=80))
    with pytest.raises(PlanError):sites(dict(query,buildingCount=1.5))

