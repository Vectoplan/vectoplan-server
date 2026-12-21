"""Boundaries for CAD inference and model QA. No saved designs or product fixtures."""
import pytest

from src.materials import concrete_values, layers
from src.quality import wall_quality
from src.rules import cad_use, confirmed_room, direction


@pytest.mark.parametrize("name,use",[("Schlafen","sleep"),("Kind 2","sleep"),("Wohnen / Küche","kitchen"),
    ("Küche","cook"),("Flur","corridor"),("Bad/WC","bath"),("Schlafen oder Büro",""),("Zimmer 1","")])
def test_use_requires_a_recognized_room(name,use):
    assert cad_use(dict(name=name,type="Raum"))==use
    assert cad_use(dict(name=name,type="Einheit"))==""


def test_cad_has_no_implicit_approval_and_revision_invalidates_review():
    a=dict(type="Raum",uid="a",name="Schlafen",unit="E1",unitRef="01")
    b=dict(type="Raum",uid="b",name="Wohnen",unit="E1",unitRef="11")
    assert direction(a,b,{},vertical=True)=="Schutzraum"
    assert not confirmed_room(a,{},"1")
    changes=dict(profile=dict(kind="mfh",law="by25",date="2026-01-01",source="Prüfung",
                             model="1",confirmed=True,acceptRooms=True))
    assert confirmed_room(a,changes,"1")
    assert not confirmed_room(a,changes,"2")
    assert not confirmed_room(dict(a,unitRef=None),changes,"1")
    assert not confirmed_room(dict(a,name="Zimmer offen"),changes,"1")


def test_mass_curves_only_within_their_scope():
    assert concrete_values(65,True)=={}
    assert "bare" not in concrete_values(99.9,True)
    assert "bare" not in concrete_values(460,False)
    assert concrete_values(460,True)==pytest.approx(dict(rw=60.079217,bare=70.803475),abs=.001)
    assert set(concrete_values(720,True))=={"bare"}
    assert concrete_values(720.1,True)=={}


def test_layer_balance_keeps_finish_separate_and_rejects_mismatch():
    entry={"lines":[]}
    layers(dict(width=200,layers=[dict(mm=200,density=2300)],finish=[dict(mm=50,density=2000)]),{},entry)
    assert entry["mass"]==460
    entry={"lines":[]}
    layers(dict(width=200,layers=[dict(mm=180,density=2300)]),{},entry)
    assert "issue" in entry and "mass" not in entry


def test_qa_distinguishes_algorithm_limits_from_physical_inconsistency():
    def status(**params):
        values=dict(start=(0,0),end=(4000,0),length=4,height=3,gross=12,net=10,opening=2,between=True,
                    missing=["Versetzte Trennfläche","Flanke am Ende offen","Öffnung in der Trennfläche · Tür"])
        return wall_quality({**values,**params},dict(kind="party",width=240),[],{"family":"spz"})["status"]
    assert status()=="ok"
    assert status(opening=3)=="error"
    assert status(length=3)=="error"
    assert status(end=(40,0),length=.04,gross=.12,opening=0,net=.12)=="review"
