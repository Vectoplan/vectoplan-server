import sys, importlib.util, json, time
sys.path.insert(0, '/opt/vectoplan/services/vectoplan-chunk')
from flask import Flask
from config import Config
from extensions import db
from sqlalchemy.orm import noload
from sqlalchemy import text
from models.project import Project
from models.world import WorldInstance
app=Flask('cad-readonly-audit');app.config.from_object(Config);db.init_app(app)
spec=importlib.util.spec_from_file_location('cad_plan_context', '/tmp/cad-plan-context.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
with app.app_context():
 db.session.execute(text('SET TRANSACTION READ ONLY'))
 world=WorldInstance.query.options(noload('*')).join(Project,WorldInstance.project_db_id==Project.id).filter(Project.project_id=='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657',WorldInstance.world_id=='world_spawn').one()
 for i in range(2):
  start=time.perf_counter();result=module.plan_context(world);elapsed=time.perf_counter()-start
  print(json.dumps({'run':i,'seconds':elapsed,'objects':len(result['objects']),'overlays':[(x['id'],x['geometry']['type'],len(x['geometry'].get('features',x['geometry'].get('coordinates',[])))) for x in result['overlays']],'errors':result['errors'][:5]}),flush=True)
 open('/tmp/cad-plan-context.json','w').write(json.dumps(result))
 db.session.rollback()
