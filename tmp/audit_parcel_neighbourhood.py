import json,sys,time
sys.path.insert(0,'/opt/vectoplan/services/vectoplan-core')
from app import create_app
from src.clients.chunk_client import fetch_parcel_context
from models import CoreProject
app=create_app()
with app.app_context():
    p=CoreProject.query.filter_by(project_id='core_4e729f5f97714e8db6729b29b680ed70').one()
    for attempt in range(2):
        start=time.monotonic()
        result=fetch_parcel_context(base_url=app.config['CHUNK_INTERNAL_URL'],project_id=p.chunk_project_id,
            app_project_id=p.app_project_id,world_id=p.chunk_world_id,universe_id=p.chunk_universe_id,
            service_id=app.config['CHUNK_SERVICE_ID'],api_key=app.config['CHUNK_SERVICE_API_KEY'],
            longitude=13.4037789,latitude=52.5200908)
        assert result['featureCount'] <= 1000
        print(json.dumps({'attempt':attempt,'seconds':round(time.monotonic()-start,3),
            'errors':result['errors'],'bounds':result['bounds'],'radius':result['radiusMeters'],
            'count':result['featureCount'],'limit':result['featureLimit'],
            'stats':[i['stats'] for i in result['overlays']]}))
