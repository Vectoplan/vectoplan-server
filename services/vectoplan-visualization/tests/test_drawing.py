"""Drawing passes run on the Windows worker, without Blender in these tests."""
import pytest

np=pytest.importorskip("numpy")
Image=pytest.importorskip("PIL.Image")
from scripts.illustration import illustrate


def test_drawings_are_reproducible_across_frames_and_strip_boundaries():
    sample=Image.fromarray(np.random.default_rng(42).integers(0,256,(397,469,3),dtype=np.uint8))
    versions=set()
    for style in ["pencil","watercolor","color","hybrid"]:
        art=illustrate(sample,style)
        assert art.size==sample.size
        assert art.tobytes()==illustrate(sample,style).tobytes()
        versions.add(art.tobytes())
    assert len(versions)==4
    hybrid=np.asarray(illustrate(sample,"hybrid"))
    np.testing.assert_array_equal(hybrid[:,260:],np.asarray(sample)[:,260:])
    np.testing.assert_array_equal(hybrid[:,:196],np.asarray(illustrate(sample,"pencil"))[:,:196])
    assert illustrate(sample,"hybrid",split=0) is sample
    assert illustrate(sample,"natural") is sample
    assert illustrate(sample,"hybrid",split=100).tobytes()==illustrate(sample,"pencil").tobytes()
    assert illustrate(sample,"pencil",15).tobytes()!=illustrate(sample,"pencil",95).tobytes()
