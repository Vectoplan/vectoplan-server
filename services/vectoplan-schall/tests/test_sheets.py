"""Report contracts. No project fixtures or exported files."""
from reportlab.pdfbase.pdfmetrics import stringWidth
from src.sheets import SPECS, TITLES, schedule, note_key, params, compare, comparisons
from src.report import wrap
from src.illustration import projection


def test_all_assessments_have_fixed_columns_and_described_results():
    assert set(TITLES)==set(SPECS)
    for name in SPECS:
        spec=schedule(name)
        assert spec["caption"]
        assert name=="profile" or spec["formula"]
        table=spec["tables"][0]
        assert len(table["widths"])==len(table["headers"])
        assert sum(table["widths"])==100


def test_only_identical_notes_share_a_reference():
    notes={}
    assert note_key(notes,[])==""
    assert note_key(notes,["K","K"])==note_key(notes,["K"])
    assert note_key(notes,["KT"])!=note_key(notes,["K"])


def test_comparison_does_not_replace_an_absent_reserve_with_zero():
    target=comparisons()
    compare(target,"",dict(metric="R′w",value=51.2,safety=0))
    assert target["rows"][0]["cells"][2:7]==["51,20","–","0,00","–","–"]


def test_inputs_are_readable_and_dont_include_internal_metadata():
    labels=params(dict(model="private",stamp="private",confirmed=False,kind="mfh",law="by25"))
    assert "private" not in labels
    assert "Mehrfamilienhaus" in labels and "Bestätigt nein" in labels and "BayTB" in labels


def test_references_fit_pdf_width_even_without_spaces():
    word="X"*720
    lines=wrap(word,"Helvetica",8,53)
    assert "".join(lines)==word
    assert all(stringWidth(s,"Helvetica",8)<=53 for s in lines)


def test_cutaway_uses_same_metric_scale_for_both_room_levels():
    point,xy,_,_,_=projection(dict(scale=.1,matrix=[0,.1,18,22]))
    origin=xy([0,0])
    low,mid,high=[point(origin,h) for h in (-1000,0,1000)]
    assert low[0]==mid[0]==high[0]
    assert low[1]-mid[1]==mid[1]-high[1]==86
