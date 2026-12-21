from collections import Counter
import pytest
import numpy as np
from manifold3d import Manifold
from app import create_app
from src.schema import PlanError
from src.solids import union


def part(x, y, z, h=3, mirror=False):
    m = Manifold.cube((4, h, 5)).translate((x,y,z)).to_mesh64()
    return dict(vertices=m.vert_properties.tolist(),
                triangles=(m.tri_verts[:, ::-1] if mirror else m.tri_verts).tolist())


@pytest.mark.parametrize("offset,volume", [(2,90), (4,120), (6,120), (0,60)])
def test_volume_and_shared_faces(offset, volume):
    model = union(dict(parts=[part(0,0,0),part(offset,0,0,mirror=True)]))
    edges = Counter()
    v = np.array(model["vertices"])
    total = 0
    for f in model["faces"]:
        edges.update(zip(f, f[1:]+f[:1]))
        for a,b in zip(f[1:],f[2:]):
            total += np.dot(v[f[0]],np.cross(v[a],v[b])) / 6
    assert total == pytest.approx(volume)
    assert all(n == edges[b,a] == 1 for (a,b),n in edges.items())
    if offset<=4:
        assert len(model["faces"])==6


def test_separate_roof_plates():
    client=create_app().test_client()
    response=client.post("/api/v1/variants",json={"schema":"vp-union/1",
        "parts":[part(0,0,0),part(3,0,0,6),part(6,0,0,9),part(9,0,0,4)]})
    assert response.status_code==200
    m=response.json["variants"][0]
    assert {3,4,6,9} <= {m["vertices"][f[0]][1] for f in m["faces"]
                         if len({m["vertices"][i][1] for i in f})==1}


def test_open_and_invalid_solid():
    for t in ([], [[0,1,2]]*4, [[1,-1,0]]*4, [[0,1,400000]]*4):
        with pytest.raises(PlanError):
            union(dict(parts=[part(0,0,0),dict(part(1,0,0),triangles=t)]))
