import sys, json, time, cProfile,pstats,io
from unittest.mock import patch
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
app=Flask('cad-readonly-profile');app.config.from_object(Config);db.init_app(app)
with app.app_context():
 db.session.execute(text('SET TRANSACTION READ ONLY'))
 world=WorldInstance.query.options(noload('*')).join(Project,WorldInstance.project_db_id==Project.id).filter(Project.project_id=='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657',WorldInstance.world_id=='world_spawn').one()
 clock=time.perf_counter();entries,fp=routes._current_user_placement_index(world_db_id=world.id,include_system_structures=False);print('coldIndex',time.perf_counter()-clock,'entries',len(entries),flush=True)
 ids=list({e['eventDbId'] for e in entries[:2000]});print('uniquePageEventIds',len(ids),flush=True)
 # Profile the actual read route in an isolated read-only DB transaction. Auth
 # was exercised separately through the configured service HTTP client.
 with app.test_request_context('/?offset=0&limit=2000'),patch.object(routes,'_resolve_project_world_context',return_value=(world.project,world.universe,world)):
  profile=cProfile.Profile();profile.enable();response=routes.get_project_world_user_placements('audit','world_spawn');profile.disable()
  print('status',response.status_code if hasattr(response,'status_code') else 'tuple',flush=True)
  stream=io.StringIO();pstats.Stats(profile,stream=stream).sort_stats('cumtime').print_stats(24);print(stream.getvalue(),flush=True)
 db.session.rollback()
