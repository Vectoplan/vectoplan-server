import os,json,psycopg
from psycopg.rows import dict_row
uri=os.environ['VECTOPLAN_CHUNK_DATABASE_URL'].replace('postgresql+psycopg://','postgresql://').replace('postgresql+psycopg2://','postgresql://')
connection=psycopg.connect(uri,row_factory=dict_row)
try:
    with connection.cursor() as cur:
        cur.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        cur.execute("""SELECT obj.object_instance_id,obj.deleted_at,obj.revision,obj.created_at,obj.updated_at,
            obj.created_by_command_id,obj.updated_by_command_id,
            obj.metadata_json->>'generationId' AS generation,
            obj.metadata_json->>'source' AS source,
            obj.metadata_json->'pathBrush' AS path,
            obj.metadata_json->'baseY' AS base_y,obj.metadata_json->'storeyCount' AS storeys,
            creation.id AS creation_log_id,creation.created_at AS creation_log_time,
            creation.user_id AS creator,creation.session_id AS creation_session,
            creation.request_payload_json->'planningBuildingEdit' AS creation_descriptor,
            update_log.id AS update_log_id,update_log.created_at AS update_log_time,
            update_log.user_id AS updater,update_log.session_id AS update_session
            FROM world_object_instances obj JOIN world_instances w ON obj.world_db_id=w.id
            JOIN projects p ON w.project_db_id=p.id
            LEFT JOIN world_command_logs creation ON creation.command_id=obj.created_by_command_id
            LEFT JOIN world_command_logs update_log ON update_log.command_id=obj.updated_by_command_id
            WHERE p.project_id=%s AND w.world_id='world_spawn' AND obj.object_type_id='planning_build_area'
            ORDER BY obj.created_at""",('chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657',))
        print(json.dumps(cur.fetchall(),default=str,ensure_ascii=False))
finally:
    connection.rollback();connection.close()
