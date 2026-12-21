"""Direction-specific calculations and geometry boundaries, without project fixtures."""
import pytest
from shapely import box

from src.checks import Check, plate_checks, vertical_checks
from src.geometry import faces, contact_shapes
from src.rules import direction, room_use


def test_stair_boundary_uses_axis_and_is_not_an_apartment_corridor():
    wall=dict(a=(0,0),axis=(1,0,5000),width=175)
    stair=dict(uid="s",poly=box(0,0,5000,3500),type="Treppenraum",access="stair",unit="")
    lobby=dict(uid="l",poly=box(100,-2400,4850,-87.5),type="Raum",unit="E2")
    assert faces(wall,[stair,lobby])=={-1:[(100,4850,1)],1:[(0,5000,0)]}
    assert room_use(stair,{})==("corridor","@access")
    assert room_use(lobby,{})==("","E2")


def test_room_owners_are_floor_scoped_and_can_be_linked_across_floors():
    a,b=[dict(uid=i,unit="E1",unitRef=i) for i in ("a","b")]
    changes={"room:a":dict(use="sleep"),"room:b":dict(use="living")}
    assert direction(a,b,changes,True)=="Schutzraum"
    assert direction(a,b,changes,False)!="Schutzraum"
    for row in changes.values():
        row["unit"]="Maisonette"
    assert direction(a,b,changes,True)!="Schutzraum"


def test_overlay_preserves_two_islands_and_the_cutout():
    footprint=box(0,0,3000,6000).difference(box(500,500,700,1100)).union(box(5000,0,7000,6000))
    regions=contact_shapes(footprint)
    assert len(regions)==2 and sum(len(r["holes"]) for r in regions)==1
    assert sum(r["area"] for r in regions)==pytest.approx(footprint.area/1e6)
    assert not contact_shapes(box(0,0,1,1).intersection(box(1,0,2,1)))


@pytest.mark.parametrize("support,kt",[("walls",10),("frame",20)])
def test_upward_impact_never_adds_downward_flanking(support,kt):
    v=dict(situation="direct",support=support,flank=7,bare=78,impactDelta=21)
    x=Check({},{"test":v},"1","test","","","x",upward=True)
    plate_checks(x,dict(area=16,holes=0,edges=[4]*4,offset=False),{},"1",{})
    assert x.results[0]["value"]==78-21-kt
    assert "Gl. 29" in x.results[0]["reference"]


@pytest.mark.parametrize("legacy_reverse",[False,True])
def test_both_directions_keep_separate_airborne_inputs_and_sender_floors(legacy_reverse):
    link=dict(id="deck",a="a",b="b",area=16,edges=[4]*4,holes=0,offset=False,plate="slab",lowerPlate="ground")
    rooms={i:(dict(uid=i,id=i,unit=i,name=i),i) for i in ("a","b")}
    items={}
    def assembly(bare):
        return dict(model="1",construction="massive",product="p",source="s",confirmed=True,shared=True,bare=bare,impactDelta=15)
    changes={"type:slab":assembly(78),"type:ground":assembly(72),"vertical:deck":dict(reverse=legacy_reverse)}
    def run():
        def create(key,*args,**kwargs):
            return Check(items,changes,"1",key,*args,**kwargs)
        vertical_checks(link,rooms,changes,"1",{},create)
    run()
    assert len(items)==2 and items["vertical:deck"]["upward"] is legacy_reverse
    for key,item in items.items():
        assert items[item["opposite"]]["opposite"]==key
        changes.setdefault(key,{}).update(situation="direct",pathways="61" if item["upward"] else "57",
                                          support="walls",flank=2)
    run()
    for item in items.values():
        if item["upward"]:
            assert item["rooms"]==["b","a"]
            assert [o["value"] for o in item["outcomes"]]==pytest.approx([61,47])
        else:
            assert item["rooms"]==["a","b"]
            assert [o["value"] for o in item["outcomes"]]==pytest.approx([57,65])
