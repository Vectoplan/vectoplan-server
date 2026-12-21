"""Construction grid and wall roles in the generated CAD payload."""
import math

import pytest

from src.geometry import masonry_axis, masonry_opening
from src.planner import plan


def test_wall_faces_are_set_out_from_outer_face():
    for thickness in (175, 240):
        options = dict(construction="masonry", wall=365)
        x = masonry_axis(9.445, options, thickness)
        pier = 1000*x + (options["wall"]-thickness)/2
        assert (pier+10) % 125 == pytest.approx(0)
    assert masonry_opening(1271, options) == 1260
    timber = dict(construction="timber", wall=300)
    assert masonry_axis(9.445, timber) == 9.445
    assert masonry_opening(1271, timber) == 1271


def test_lift_and_spz_returns_share_a_single_rear_axis():
    variants = plan(dict(schema="vp-plan/1", ring=[[0,0],[19000,0],[19000,11000],[0,11000]],
                         path=[[0,5500],[19000,5500]],
                         options=dict(count=10, depth=11000, lifts=1, window=1271)))
    assert {2,3} <= {len(f["units"]) for f in variants}
    for f in variants:
        shaft = [w for w in f["walls"] if w.get("wallKind") == "shaft"]
        assert len(shaft) >= 4
        assert all(w["manualWidth"] == 200 for w in shaft)
        party = [w for w in f["walls"] if w.get("wallKind") == "party"]
        assert party
        for w in party:
            assert w["manualWidth"] == 240
            if w["a"][0] == w["b"][0]:
                assert (w["a"][0]+72.5) % 125 == pytest.approx(0)
            else:
                assert w["a"][1] == w["b"][1]
                assert any(w["a"][1] == e["a"][1] == e["b"][1] for e in shaft)
        assert any(math.dist(w["a"],w["b"]) == pytest.approx(1260) for w in f["windows"])
