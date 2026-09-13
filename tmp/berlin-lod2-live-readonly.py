import os,json,psycopg
from psycopg.rows import dict_row
connection=psycopg.connect(os.environ['VECTOPLAN_CHUNK_DATABASE_URL'].replace('postgresql+psycopg://','postgresql://'),row_factory=dict_row)
try:
 with connection.cursor() as cursor:
  cursor.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
  cursor.execute("""SELECT o.object_instance_id,o.object_type_id,o.anchor_x,o.anchor_y,o.anchor_z,o.footprint_json,o.metadata_json,o.revision FROM world_object_instances o JOIN world_instances w ON o.world_db_id=w.id JOIN projects p ON w.project_db_id=p.id WHERE p.project_id=%s AND w.world_id='world_spawn' AND o.object_type_id='building_roof' AND o.deleted_at IS NULL AND o.metadata_json->>'lod2BuildingId'=%s""",('chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657','DEBE01YYK00000wu'))
  refs=[{'objectInstanceId':r['object_instance_id'],'objectTypeId':r['object_type_id'],'anchor':{'x':r['anchor_x'],'y':r['anchor_y'],'z':r['anchor_z']},'footprint':r['footprint_json'],'metadata':r['metadata_json'],'revision':r['revision']} for r in cursor.fetchall()]
  with open('/tmp/berlin-lod2-live-wu.json','w') as output:json.dump({'buildingId':'DEBE01YYK00000wu','objectRefs':refs,'originalRoofObjectIds':[r['objectInstanceId'] for r in refs],'parentRef':None},output)
  print('Read-only current roof refs:',len(refs))
finally:connection.rollback();connection.close()
