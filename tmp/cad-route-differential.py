import sys,json,time,importlib.util
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,'/opt/vectoplan/services/vectoplan-chunk')
from flask import Flask
from config import Config
from extensions import db
from sqlalchemy.orm import noload
from sqlalchemy import text
from models.project import Project
from models.world import WorldInstance
import routes.chunks as old
def load(name,file):
 spec=importlib.util.spec_from_file_location(name,file);module=importlib.util.module_from_spec(spec);sys.modules[name]=module;spec.loader.exec_module(module);return module
load('src.placement_projection_payloads','/tmp/cad-placement-projection-payloads.py')
new=load('cad_optimized_routes','/tmp/cad-optimized-chunks.py')
app=Flask('cad-readonly-route-differential');app.config.from_object(Config);db.init_app(app)
with app.app_context():
 db.session.execute(text('SET TRANSACTION READ ONLY'))
 world=WorldInstance.query.options(noload('*')).join(Project,WorldInstance.project_db_id==Project.id).filter(Project.project_id=='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657',WorldInstance.world_id=='world_spawn').one()
 project=SimpleNamespace(project_id='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657');universe=SimpleNamespace(universe_id='chk_uni_prj_da09805bc6e54b29816c8cd6_6931567e1657')
 old._current_user_placement_index(world_db_id=world.id,include_system_structures=False)
 # Only resolver is substituted in this isolated transaction; the authenticated
 # service path is separately measured via the configured Core HTTP client.
 new._current_user_placement_index=old._current_user_placement_index
 for offset in (0,2000):
  responses=[]
  for name,module in [('old',old),('new',new)]:
   with app.test_request_context('/?offset='+str(offset)+'&limit=2000'),patch.object(module,'_resolve_project_world_context',return_value=(project,universe,world)):
    start=time.perf_counter();response=module.get_project_world_user_placements(project.project_id,'world_spawn');value=response.get_json();print(name,offset,'seconds',time.perf_counter()-start,'status',response.status_code,flush=True)
    assert response.status_code==200,value
    responses.append(value)
  for key in ('placements','fingerprint','total','offset','limit','hasMore','coordinateFrame'):
   assert responses[0][key]==responses[1][key],key
  print('route_equal',offset,'count',len(responses[0]['placements']),'hasMore',responses[0]['hasMore'],flush=True)
 db.session.rollback()
