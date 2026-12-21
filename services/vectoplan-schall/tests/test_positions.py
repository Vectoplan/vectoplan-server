"""Drawing-space invariants, independent of the building and CAD origin."""
from math import cos, sin, radians, dist
import pytest
from shapely import Polygon
from src.positions import frame, project, room_label


@pytest.mark.parametrize("deg",[-178,-91,-35,0,45,90,145])
def test_floor_axis_alignment_preserves_distance_and_handedness(deg):
    u,v=cos(radians(deg)),sin(radians(deg))
    def point(x,y):
        return [23456+u*x-v*y,-74232+v*x+u*y]
    a,b,c,d=points=[point(0,0),point(0,4000),point(12000,4000),point(12000,0)]
    plan=frame([dict(kind="exterior",a=a,b=b)],points)
    assert plan["axes"]==pytest.approx([12,4])
    result=[project(plan["matrix"],p) for p in points]
    assert result[0][0]==pytest.approx(result[1][0])
    assert result[1][1]==pytest.approx(result[2][1])
    assert dist(result[0],result[2])/plan["scale"]==pytest.approx(dist(a,c))
    assert Polygon(result).exterior.is_ccw==Polygon(points).exterior.is_ccw


def test_room_label_avoids_a_central_void():
    outer=[(0,0),(300,0),(300,180),(0,180)]
    hole=[(100,50),(200,50),(200,130),(100,130)]
    room=dict(points=outer,holes=[hole],name="Wohnen",unit="E1")
    label=room_label(room,[1,0,0,0])
    assert label["lines"]==["E1","Wohnen"]
    x,y=label["x"],label["y"]
    w,h=label["width"]/2,label["height"]/2
    assert Polygon(outer,[hole]).contains(Polygon([(x-w,y-h),(x+w,y-h),(x+w,y+h),(x-w,y+h)]))
