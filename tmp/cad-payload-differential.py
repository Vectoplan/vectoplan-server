import sys,json,time,importlib.util,hashlib
sys.path.insert(0,'/opt/vectoplan/services/vectoplan-chunk')
from flask import Flask
from config import Config
from extensions import db
from sqlalchemy.orm import noload
from sqlalchemy import text
from models.project import Project
from models.world import WorldInstance
from models.event import ChunkEvent,WorldCommandLog
import routes.chunks as routes
spec=importlib.util.spec_from_file_location('cad_payloads','/tmp/cad-placement-projection-payloads.py');new=importlib.util.module_from_spec(spec);spec.loader.exec_module(new)
app=Flask('cad-readonly-differential');app.config.from_object(Config);db.init_app(app)
with app.app_context():
 db.session.execute(text('SET TRANSACTION READ ONLY'))
 world=WorldInstance.query.options(noload('*')).join(Project,WorldInstance.project_db_id==Project.id).filter(Project.project_id=='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657',WorldInstance.world_id=='world_spawn').one()
 start=time.perf_counter();entries,fp=routes._current_user_placement_index(world_db_id=world.id,include_system_structures=False);print('index_seconds',time.perf_counter()-start,flush=True)
 ids=sorted({e['eventDbId'] for e in entries})
 start=time.perf_counter();compact=new.page_projection_payloads(ids);print('compact_query_seconds',time.perf_counter()-start,'rows',len(compact),flush=True)
 start=time.perf_counter();rows=db.session.query(ChunkEvent.id,ChunkEvent.payload_json,ChunkEvent.object_footprint_json,WorldCommandLog.request_payload_json).outerjoin(WorldCommandLog,ChunkEvent.command_log_db_id==WorldCommandLog.id).filter(ChunkEvent.id.in_(ids)).all();full={row.id:(row.payload_json,row.request_payload_json,row.object_footprint_json) for row in rows};print('old_query_seconds',time.perf_counter()-start,flush=True)
 for e in entries:
  def semantic(values):
   event,command,footprint=values
   return {'semantics':routes._compact_placement_semantics(event,command,block_type_id=e['blockTypeId'],object_type_id=e['objectTypeId'],object_variant_id=e['objectVariantId']),'footprint':footprint}
  assert semantic(compact[e['eventDbId']])==semantic(full[e['eventDbId']]),e['eventDbId']
 print('differential_equal',len(entries),'entries','compact_bytes',len(json.dumps(compact)),'old_bytes',len(json.dumps(full)),flush=True)
 db.session.rollback()
