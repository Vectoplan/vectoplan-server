import json, time
from flask import Flask
from config import get_config_class
from extensions import db
from models import *
from models.chunk import ChunkSnapshot
from models.project import Project
from sqlalchemy.orm import noload
from src.chunk_object_projection import project_chunk_construction_refs

app=Flask(__name__)
app.config.from_object(get_config_class())
db.init_app(app)
with app.app_context():
    project_id=db.session.query(Project.id).filter(Project.project_id=='chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657').scalar()
    rows=db.session.query(ChunkSnapshot).options(noload('*')).filter(ChunkSnapshot.project_db_id==project_id, ChunkSnapshot.chunk_x==-3, ChunkSnapshot.chunk_z==-3).all()
    for row in rows:
        content={**row.content_json,'objectRefs':row.object_refs_json,'chunkSize':row.chunk_size,'chunkX':row.chunk_x,'chunkY':row.chunk_y,'chunkZ':row.chunk_z}
        started=time.perf_counter()
        compact=project_chunk_construction_refs(content)
        before=len(json.dumps(content,separators=(',',':')))
        after=len(json.dumps(compact,separators=(',',':')))
        print(json.dumps({'key':row.chunk_key,'before':before,'after':after,'projectionMs':round((time.perf_counter()-started)*1000), 'refs':len(row.object_refs_json or []), 'profiles':list({(ref.get('metadata') or {}).get('renderProfile','') for ref in row.object_refs_json or []}), 'surface':(content.get('stats') or {}).get('minimumSurfaceY'), 'terrainSurface':bool((content.get('metadata')or{}).get('terrainSurface')), 'cellCounts':{str(value):content['cells'].count(value) for value in set(content.get('cells',[]))}}))
