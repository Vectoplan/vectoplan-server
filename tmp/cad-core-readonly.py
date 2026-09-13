import json, sys, time
sys.path.insert(0, '/opt/vectoplan/services/vectoplan-core')
from config import BaseConfig as C
from src.clients.chunk_client import fetch_user_placements, _json_request, _headers
from urllib.request import Request
project='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657'
app='prj_da09805bc6e54b29816c8cd6'
headers={'X-Service-API-Key':C.INTERNAL_API_KEY}
data=_json_request(Request('http://127.0.0.1:5000/api/v1/projects/by-app/'+app,headers=headers),timeout=30,label='Core read')
print(json.dumps(data))
kw=dict(base_url=C.CHUNK_INTERNAL_URL,project_id=project,app_project_id=app,world_id='world_spawn',service_id=C.CHUNK_SERVICE_ID,api_key=C.CHUNK_SERVICE_API_KEY,timeout=30)
started=time.perf_counter()
payload=fetch_user_placements(**kw,include_system_structures=True,page_size=2000)
open('/tmp/cad-berlin-placements.json','w').write(json.dumps(payload))
print(json.dumps({'seconds':time.perf_counter()-started,'count':len(payload['placements']),'frame':payload.get('coordinateFrame'),'first':payload['placements'][:2]}))
