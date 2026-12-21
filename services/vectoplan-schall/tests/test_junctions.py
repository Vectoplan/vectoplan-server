"""Formula limits and binding invariants. No project fixtures or archived data."""
from math import log10

import pytest

from src.acoustics import current_inputs, evaluate, validate
from src.geometry import digest
from src.junctions import rigid_k, impact_k, deck_paths, project, product_joint, interrupted
from src.library_junctions import JUNCTIONS
from src.materials import floating_screed


@pytest.mark.parametrize("cross,straight,angle",[(False,5.7,4.7),(True,8.7,5.7)])
def test_rigid_junction_minimum_for_each_path(cross,straight,angle):
    simple=rigid_k(cross,400,400,3,12,12,12)
    assert simple==pytest.approx(dict(Ff=straight,Fd=angle,Df=angle))
    minimum=rigid_k(cross,400,400,3,12,.1,12)
    assert minimum["Ff"]==pytest.approx(10*log10(3*(10+1/12)))
    assert minimum["Fd"]==minimum["Ff"] and minimum["Df"]==angle
    with pytest.raises(ValueError):
        rigid_k(cross,400,0,3,12,12,12)


def test_ratio_branches_and_direction():
    for cross,lo,hi in [(False,5.7,8+6.8*log10(2)),(True,8.7,9.6+11*log10(2))]:
        assert rigid_k(cross,400,200,3,12,12,12)["Ff"]==pytest.approx(hi)
        assert rigid_k(cross,200,400,3,12,12,12)["Ff"]<lo


def test_downward_correction_needs_valid_bare_masses_and_ceiling():
    assert impact_k(460,[200,260],"none")==2.3
    assert impact_k(460,[470],"none")==0
    assert impact_k(460,[200,260],"delta10")==-2.2
    for plate,walls,ceiling in [(460,[],"none"),(460,[None],"none"),(901,[200],"none"),
                               (460,[99],"none"),(460,[501],"none"),(460,[230],"")]:
        assert impact_k(plate,walls,ceiling) is None


def test_screed_requires_valid_stiffness_and_mass():
    assert floating_screed(100,10)==32.6
    assert floating_screed(160,50) is not None
    for mass,s in [(59,10),(161,10),(100,5),(100,51)]:
        assert floating_screed(mass,s) is None
    with pytest.raises(ValueError):
        validate({"type:"+"a"*24:{"insulationMm":-1}})


def test_projection_is_independent_of_cad_axis_orientation():
    # A signed distance changes sign when the host axis is reversed.
    for dx,dy in ((1,0),(0,1),(3,4),(-4,3)):
        a,b=(0,0),(dx,dy)
        p=(dx/2-dy,dy/2+dx)
        length=(dx**2+dy**2)**.5
        assert project(a,b,p)==pytest.approx((length/2,length))
        assert project(b,a,p)==pytest.approx((length/2,-length))


def test_unresolved_edges_never_produce_a_complete_set():
    plate=dict(rigid=True,mass=460,rw=60,construction="massive")
    paths=deck_paths({"area":11},[(3,[])]*4,plate,False)
    assert not paths


def test_s9_product_pair_and_embedment_limits():
    # Measured CAD face dimensions of W1 after the opening deduction.
    spec=JUNCTIONS["systems"]["schlagmann_s9_365"]
    flank=dict(junctionSystem=spec,mass=334.125,rw=spec["rw"])
    direct=dict(mass=486,system={"id":"schlagmann_spz_240"})
    areas=[2.9604,3.456]
    def resolve(depth,part=direct):
        return product_joint(dict(shape="T",depth=depth),part,flank,2.83,19.38,areas)
    embedded=resolve(245)
    assert embedded==rigid_k(False,486,334.125,2.83,19.38,*areas)
    assert resolve(0)["Ff"]==pytest.approx(embedded["Ff"]-(30.9*log10(334.125)-22.2-spec["rw"])/2)
    assert resolve(120) is None
    assert resolve(0,dict(mass=157,system={"id":"schlagmann_t12_115"})) is None
    assert resolve(245,dict(mass=363,system={"id":"schlagmann_spz_175"})) is None


def test_slab_contact_subtracts_the_union_at_the_joint_only():
    # Project length and floor-reaching opening in local mm, both axis directions.
    length=3567.5
    a,b=(0,0),(length,0)
    def cut(bottom,top):
        return dict(a=a,b=(1260,0),bottom=bottom,top=top)
    for start,stop in ((a,b),(b,a)):
        def loss(upper,lower):
            return interrupted(start,stop,0,length,dict(openings=upper),dict(openings=lower),
                               dict(finish=160),dict(rise=3000))
        assert loss([cut(1060,2700)],[cut(160,2180)])==0
        assert loss([cut(0,2700)],[])==pytest.approx(1260)
        assert loss([cut(160,2180)],[cut(1060,3000)])==pytest.approx(1260)


def test_preliminary_sum_has_no_pass_or_reserve():
    fields=dict(model="1",stamp="1",source="DIN",target=1,uncertainty=0,rule="test")
    for i in range(4):
        for suffix in ("send","receive","Ff","Fd","Df"):
            fields[str(i)+suffix]=60 if len(suffix)>2 else 5
    case=dict(stamp="1",missing=[],gross=12,length=4,height=3)
    result=evaluate(case,dict(rw=60,model="1",source="DIN"),fields,"1",preliminary=True)
    assert result["status"]=="estimate" and "reserve" not in result and len(result["paths"])==13
    assert evaluate(case,dict(rw=60,model="1",source="DIN"),fields,"1")["status"]=="open"


def test_rebinding_requires_the_matching_scope_and_never_mutates_input():
    g={"floors":[]}
    entry=dict(stamp=digest("by25/1"),roomStamp=digest([]),model="old")
    inputs={"profile":entry}
    assert current_inputs(g,inputs,"new",None)[0]["profile"]["model"]=="new"
    assert entry["model"]=="old"
    entry["roomStamp"]="different"
    assert current_inputs(g,inputs,"new",None)[0]["profile"]["model"]=="old"
