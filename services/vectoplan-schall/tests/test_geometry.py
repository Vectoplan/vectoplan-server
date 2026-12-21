from shapely import box
from src.geometry import faces, opening_area


def test_walls_match_opposite_faces_but_not_corners():
    wall=dict(a=(0,0),axis=(1,0,4000),width=240)
    rooms=[dict(poly=box(0,-3000,4000,-120)),dict(poly=box(0,120,2400,3000)),
           dict(poly=box(2600,120,4000,3000)),dict(poly=box(4000,120,5000,3000))]
    sides=faces(wall,rooms)
    assert sides[-1] == [(0,4000,0)]
    assert sides[1] == [(0,2400,1),(2600,4000,2)]


def test_openings_are_clipped_and_not_counted_twice():
    opening=dict(a=(0,0),b=(1100,0),bottom=0,top=2000,type="Tür")
    wall=dict(a=(0,0),axis=(1,0,4000),openings=[opening,opening])
    area,kinds=opening_area(wall,200,4000,0,2500)
    assert area==1.8 and kinds==["Tür"]


def test_axis_aligned_hall_match_only_on_its_interior_side():
    wall = dict(a=(0, 0), axis=(1, 0, 4000), width=240)
    corridor = box(0, -1800, 4000, 0)
    assert faces(wall, [dict(poly=corridor, type="Raum")]) == {-1: [], 1: []}
    sides = faces(wall, [dict(poly=corridor, type="Flur")])
    assert sides == {-1: [(0, 4000, 0)], 1: []}
