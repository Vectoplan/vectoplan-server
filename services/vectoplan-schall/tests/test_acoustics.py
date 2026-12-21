"""Numerical invariants, not project data or an approval reference."""
from math import log10
import pytest
from src.acoustics import combine, evaluate, validate


def test_sum_is_energetic_and_order_independent():
    paths = [{"db":60}] + [{"db":70} for _ in range(12)]
    assert combine(paths) == pytest.approx(56.575773191777934)
    assert combine(paths[::-1]) == pytest.approx(60 - 10*log10(2.2))
    assert sum(p["share"] for p in paths) == pytest.approx(100)


def test_twelve_paths_geometry_and_revision():
    # Dimensionless unity in the geometric correction, all 13 paths equally weighted.
    case = dict(stamp="same", relation="pair", missing=[], gross=1, length=1, height=1)
    wall = dict(rw=60, source="A", model="1")
    fields = dict(stamp="same", relation="pair", model="1", confirmed=True, source="B",
                  target=48, uncertainty=1, rule="C")
    for i in range(4):
        for key in ("send","receive","Ff","Fd","Df"):
            fields[str(i)+key] = 60 if key in ("send","receive") else 0
    data = evaluate(case,wall,fields,"1")
    assert len(data["paths"]) == 13
    assert data["rw"] == pytest.approx(60-10*log10(13))
    assert data["status"] == "fail"
    assert evaluate(case,wall,dict(fields,target=47),"1")["status"] == "pass"
    changed = evaluate(dict(case,stamp="new",gross=2,length=2),wall,fields,"2")
    assert changed["rw"] == pytest.approx(60-10*log10(1+6+3))
    assert changed["status"] == "stale" and "reserve" not in changed
    assert "rw" not in evaluate(dict(case,relation="other"),wall,fields,"2")
    assert "rw" not in evaluate(dict(case,missing=["Tür"]),wall,fields,"1")
    fields.pop("0Ff")
    assert "rw" not in evaluate(case,wall,fields,"1")


@pytest.mark.parametrize("value", [True, float("inf"), float("nan"), -1, "60"])
def test_invalid_db(value):
    with pytest.raises(ValueError):
        validate({"wall:id":{"rw":value}})
