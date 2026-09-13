import json
from sqlalchemy import text
from wsgi import app
from extensions import db
from models import WorldObjectInstance, WorldObjectChunkRef
from routes import commands

with app.app_context():
    try:
        db.session.execute(text('SET TRANSACTION READ ONLY'))
        project, universe, world = commands._resolve_project_world_context(
            'chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657', 'world_spawn')
        parents = commands._query_without_relationships(WorldObjectInstance.query.filter(
            WorldObjectInstance.world_db_id == world.id,
            WorldObjectInstance.object_type_id == 'planning_build_area',
            WorldObjectInstance.deleted_at.is_(None))).all()
        output = []
        for parent in parents:
            ids = [ref['objectInstanceId'] for ref in parent.metadata_json.get('generatedObjects', [])]
            children = commands._query_without_relationships(WorldObjectInstance.query.filter(
                WorldObjectInstance.world_db_id == world.id,
                WorldObjectInstance.object_instance_id.in_(ids),
                WorldObjectInstance.deleted_at.is_(None))).all()
            rows = []
            for child in children:
                if (child.metadata_json or {}).get('voxelOccupancy') == 'none':
                    continue
                refs = commands._query_without_relationships(WorldObjectChunkRef.query.filter(
                    WorldObjectChunkRef.object_instance_db_id == child.id,
                    WorldObjectChunkRef.deleted_at.is_(None))).all()
                requested = child.occupied_cells_json or []
                retained = [c for ref in refs for c in ref.occupied_cells_json or []]
                geometry = child.metadata_json.get('constructionCells') or []
                rows.append({'id': child.object_instance_id, 'type': child.object_type_id,
                    'requested': len(requested), 'retained': len(retained),
                    'minimumY': min((cell.get('minimumY', cell.get('y', 0)) for cell in geometry), default=None),
                    'maximumY': max((cell.get('maximumY', cell.get('y', 0)) for cell in geometry), default=None),
                    'chunkYs': sorted(set(ref.chunk_y for ref in refs))})
            output.append({'parent': parent.object_instance_id, 'generation': parent.metadata_json.get('generationId'),
                'anchorY': parent.anchor_y, 'baseY': parent.metadata_json.get('baseY'),
                'pathY': parent.metadata_json.get('pathBrush', {}).get('points', [{}])[0].get('y'),
                'rows': rows})
        print(json.dumps(output, separators=(',', ':')))
    finally:
        db.session.rollback()
