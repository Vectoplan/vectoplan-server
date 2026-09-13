import json
import math
from sqlalchemy import text
from wsgi import app
from extensions import db
from models import WorldObjectInstance
from routes import commands
from src.world.earth.terrain_pipeline import generate_earth_terrain_chunk

with app.app_context():
    try:
        db.session.execute(text('SET TRANSACTION READ ONLY'))
        _, _, world = commands._resolve_project_world_context(
            'chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657', 'world_spawn')
        parents = commands._query_without_relationships(WorldObjectInstance.query.filter(
            WorldObjectInstance.world_db_id == world.id,
            WorldObjectInstance.object_type_id == 'planning_build_area',
            WorldObjectInstance.deleted_at.is_(None))).all()
        provider = world.build_earth_provider()
        cache = {}
        output = []
        for parent in parents:
            probes = []
            for point in parent.metadata_json.get('pathBrush', {}).get('points', []):
                x, z = point['x'], point['z']
                cx, cz = math.floor(x / 16), math.floor(z / 16)
                if (cx, cz) not in cache:
                    cache[cx, cz] = generate_earth_terrain_chunk(world=world, provider=provider,
                        chunk_x=cx, chunk_y=0, chunk_z=cz)
                content = cache[cx, cz]
                shape = content.get('metadata', {}).get('terrainSurface', {})
                corners = shape.get('cornerHeights', [])
                ix, iz = int(x - cx * 16), int(z - cz * 16)
                probes.append({'x': x, 'z': z, 'storedPointY': point['y'],
                    'dgmSurfaceY': corners[ix + 17 * iz] if len(corners) == 289 else None,
                    'fallback': content.get('terrain', {}).get('fallback'),
                    'sampleStepM': shape.get('sampleStepM'), 'release': content.get('terrain', {}).get('releaseKey')})
            output.append({'parent': parent.object_instance_id, 'anchorY': parent.anchor_y, 'probes': probes})
        print(json.dumps(output, separators=(',', ':')))
    finally:
        db.session.rollback()
