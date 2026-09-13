import json,sys,urllib.request
from pathlib import Path
root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'services/vectoplan-cad'))
from app import create_app
from src.projection.service import build_preview
client=create_app('testing').test_client()
out=root/'tmp/cad-ui-fixture'
for path,name in [('/cad','index.html'),('/api/v1/cad/bootstrap','bootstrap.json'),('/api/v1/cad/plan-rules','plan-rules.json')]:
    response=client.get(path)
    (out/name).write_bytes(response.data)
    if name=='index.html':
        (out/'headers.json').write_text(json.dumps({key:value for key,value in response.headers.items()
            if key in ['Content-Security-Policy','X-Content-Type-Options','Referrer-Policy']}),encoding='utf-8')
projection=json.loads((root/'tmp/site-projection.json').read_text(encoding='utf-8'))
(out/'preview.json').write_text(json.dumps(build_preview(projection)),encoding='utf-8')
(out/'projection.json').write_text(json.dumps({'ok':True,'snapshot':{'projection':projection,'statistics':{},'sourceFingerprint':'readonly-site-fixture'}}),encoding='utf-8')
with urllib.request.urlopen('http://localhost:5104/api/v1/cad/map/context-provider') as response:
    (out/'provider.json').write_bytes(response.read())
