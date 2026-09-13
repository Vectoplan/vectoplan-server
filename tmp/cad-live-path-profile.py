import json,time,sys
sys.path.insert(0,'/opt/vectoplan/services/vectoplan-core')
from config import BaseConfig as C
from src.clients.chunk_client import fetch_world_context,fetch_user_placements_summary,fetch_user_placements
kw=dict(base_url=C.CHUNK_INTERNAL_URL,project_id='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657',app_project_id='prj_da09805bc6e54b29816c8cd6',world_id='world_spawn',universe_id='chk_uni_prj_da09805bc6e54b29816c8cd6_6931567e1657',service_id=C.CHUNK_SERVICE_ID,api_key=C.CHUNK_SERVICE_API_KEY,timeout=45)
for name,fn in [('context',fetch_world_context),('summary',fetch_user_placements_summary),('placements',fetch_user_placements)]:
    start=time.perf_counter();value=fn(**kw)
    print(json.dumps({'stage':name,'seconds':time.perf_counter()-start,'bytes':len(json.dumps(value)),'count':len(value.get('placements',value.get('objects',[])))}),flush=True)
