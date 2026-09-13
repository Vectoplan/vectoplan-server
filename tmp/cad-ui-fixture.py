import json
from pathlib import Path
from app import create_app
from src.projection.service import build_preview

app = create_app('testing')
client = app.test_client()
out = Path('/tmp/cad-ui-fixture')
out.mkdir(exist_ok=True)
for path, name in [('/cad', 'index.html'), ('/api/v1/cad/bootstrap', 'bootstrap.json'), ('/api/v1/cad/plan-rules', 'plan-rules.json')]:
    response = client.get(path)
    assert response.status_code == 200, path
    (out / name).write_bytes(response.data)
projection = json.loads(Path('/tmp/cad-fixture-projection.json').read_text())
preview = build_preview(projection)
assert preview['ok']
(out/'preview.json').write_text(json.dumps(preview))
(out/'projection.json').write_text(json.dumps({'ok': True, 'snapshot': {'projection': projection, 'statistics': {'elementCount': len(projection['sheets'][0]['elements'])}, 'sourceFingerprint': 'readonly-berlin-fixture'}}))
print('fixture', len(preview['scene']['sheets'][0]['viewports'][0]['primitives']), 'primitives', projection['sheets'][0]['viewports'][0]['model_view_box_mm'])
