"""Boundary conditions only. No project fixtures or catalogue defaults."""
import math
import pytest
from src.rules import rating, compare, target_for, energetic, series, annual, classify
from src.checks import Check, plate_checks, door_checks
from src.environment import room_goal, absorption_goal, decay, facade, reverberation, services


def test_unrounded_area_changes_metric_and_direction_of_margin():
    assert target_for(9.9999999)=="Dn,w"
    assert target_for(10)=="R′w"
    assert rating(53,5)==pytest.approx(53+10*math.log10(2))
    assert rating(53,10)==53
    with pytest.raises(ValueError):
        rating(53,0)
    assert compare(54.9,53,2)["status"]=="fail"
    assert compare(55,53,2)["reserve"]==0
    assert compare(47,50,3,True)["status"]=="pass"
    assert compare(47.1,50,3,True)["reserve"]==-.1
    assert compare(54.95,53,2)["compared"]==53
    assert energetic([60,60])==pytest.approx(60-10*math.log10(2))
    with pytest.raises(ValueError):
        energetic([])


@pytest.mark.parametrize("invalid",["NaN","Inf","1 2","", "0 0 0 0 0 -1"])
def test_spectra_must_have_six_valid_bands(invalid):
    with pytest.raises(ValueError):
        series(invalid,6,0,2)


def verified(**kw):
    return dict(model="1",stamp="1",source="A",confirmed=True,verified=True,**kw)


def check(**kw):
    return Check({},{"x":verified(**kw)},"1","x","","","1")


def profile():
    return verified(date="2026-01-01",law="by25",kind="mfh")


def test_profile_and_legacy_target_are_not_automatic_approval():
    assert not annual(dict(profile(),date=""))
    assert not annual(dict(profile(),date="2025-11-19"))
    assert not annual(dict(profile(),source="  "))
    assert annual(profile())
    case=dict(gross=5,between=True,missing=[])
    a,b=[dict(uid=i,stamp="1",unit=i) for i in ("a","b")]
    changes={"profile":profile(),"room:a":verified(use="living"),"room:b":verified(use="kitchen")}
    values=verified(target=53,uncertainty=2,rule="A")
    r=dict(rw=52,reasons=[],status="pass")
    classify(r,case,a,b,changes,"1",values,{})
    assert r["metric"]=="Dn,w" and r["status"]=="pass" and "contract" not in r
    changes["room:b"]["use"]="cook"
    classify(r,case,a,b,changes,"1",values,{})
    assert "reserve" not in r and r["status"]=="estimate"


def test_plate_assessments_always_distinguish_partial_and_complete():
    x=check(situation="direct",bare=70,impactDelta=23,flank=0,permanent=True,bridge=True)
    link=dict(area=10,edges=[2,5,2,5],holes=0,offset=False)
    plate_checks(x,link,{},"1",profile())
    x.finish()
    assert x.results[0]["reserve"]==0 and x.entry["status"]=="open"
    x=check(**{k:v for k,v in x.v.items() if k not in verified()},pathways="56")
    plate_checks(x,link,{},"1",profile())
    x.finish()
    assert x.entry["status"]=="pass" and len(x.results)==2
    reverse=check(situation="direct",pathways="56",reverse=True,bare=70,impactDelta=23,
                  flank=0,permanent=True,bridge=True)
    plate_checks(reverse,link,{},"1",profile())
    reverse.finish()
    assert reverse.entry["status"]=="open" and reverse.results[0]["reserve"]==0
    assert len(reverse.results)==1 and any("Tragwerk" in text for text in reverse.lines)
    x.stale=True
    x.finish()
    assert x.entry["status"]=="stale" and all("reserve" not in o for o in x.results)


def test_door_requires_wall_and_changes_with_access():
    for access,target in (("lobby",27),("direct",37)):
        x=check(door=32,situation=access)
        door_checks(x,dict(net=8,gross=10,opening=2))
        x.finish()
        assert x.results[0]["target"]==target and x.entry["status"]=="open"


def test_no_double_surcharge_and_glazing_loss():
    room=dict(exterior=[dict(area=8,opening=2,wall=0)],area=10,stamp="1",uid="a",unit="a")
    floor=dict(topFloor=False,walls=[dict(part="wall0")])
    changes={"room:a":verified(use="sleep")}
    values=[]
    for mode,glass in (("la",40),("street",40),("la",30)):
        x=check(mode=mode,glass=glass,solid=50,outside=63,night=50,day=59,sleep=True,location="A")
        facade(x,room,floor,changes,"1",profile())
        x.finish()
        assert x.results[0]["target"]==33
        values.append(x.results[0]["value"])
    assert values[0]==values[1]>values[2]


def test_room_bands_and_validity():
    assert room_goal("A3",100)==.47
    assert room_goal("A5",10000)==2
    with pytest.raises(ValueError):
        room_goal("A4",500)
    assert absorption_goal("B3",2.5)==.2
    assert decay(100,0,20,345.6)==pytest.approx(.80005,abs=.0001)
    r=dict(volume=100,wallArea=110,area=40,dimensions=[8,5,2.5],height=2.5,uid="a",stamp="1",unit="a")
    bands="0,10 0.1 0.1 0.1 0.1 0.1"
    def run(code,n):
        x=check(application=code,bandFloor=bands,bandWall=bands,bandCeiling="1 1 1 1 1 1",
                audience=bands,objectVolume=0,people=n,damping="0 0 0 0 0 0",documented=True)
        reverberation(x,r,{},{"room:a":verified(use="class")},"1",{})
        x.finish()
        return x
    assert run("B2",1).lines==run("B2",30).lines
    assert len([l for l in run("B2",1).lines if "Hz" in l])==4
    a=run("A3",10)
    assert len([l for l in a.lines if "Hz" in l])==6
    assert any("Ungleich" in t for t in a.needs)


def test_water_installation_requires_inspection_and_report():
    x=check(sourceType="water",scenario="A",detail="B",technical=30,decoupled=True)
    services(x,dict(uid="a",unit="A",stamp="1"),{},{"room:a":verified(use="living")},"1",profile())
    x.finish()
    assert len(x.needs)==2 and "reserve" not in x.results[0]
