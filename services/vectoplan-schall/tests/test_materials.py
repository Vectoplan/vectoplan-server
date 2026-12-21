"""Input boundaries only. No project data or catalogue copies."""
import pytest
from src.materials import resolve_materials
from src.rules import prepare_wall


def test_product_selection_requires_library():
    with pytest.raises(ValueError, match="Materialbibliothek"):
        resolve_materials({}, {"type:wall": {"system": "spz"}}, None)


def test_confirmed_assembly_cannot_cross_cad_revision():
    spec = dict(confirmed=True, shared=True, stamp="a", product="P", source="B", construction="massive", model="1")
    def wall(model, overrides):
        return prepare_wall({"walls":[{"assembly":"a"}]}, {"wall":0}, {"type:a":spec}, model, {}, overrides)[1]
    assert wall("1", {}) == spec
    assert wall("2", {}) == {}
    assert wall("1", {"source": "Einzelbeleg"}) == {"source": "Einzelbeleg"}
