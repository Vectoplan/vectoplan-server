"""Export existing Berliner chunks and profile the production read path. No generation/writes."""
import cProfile
import io
import json
import pstats
import time
from pathlib import Path
from copy import deepcopy
from flask import Flask
from sqlalchemy import text
from sqlalchemy.orm import noload
from config import Config
from extensions import db
from models.chunk import ChunkSnapshot
from routes.chunks import _resolve_project_world_context, _runtime_content_from_snapshot, _serialize_chunk_load_result
from src.geodata.structure_streaming import structure_streaming_hints

app = Flask('berlin-render-profile-readonly')
app.config.from_object(Config)
app.config['SERVICE_CONFIG_CLASS'] = Config
options = deepcopy(app.config.get('SQLALCHEMY_ENGINE_OPTIONS') or {})
args = dict(options.get('connect_args') or {})
args['options'] = str(args.get('options') or '') + ' -c default_transaction_read_only=on -c statement_timeout=60000'
options['connect_args'] = args
app.config['SQLALCHEMY_ENGINE_OPTIONS'] = options
db.init_app(app)
with app.app_context(), app.test_request_context('/?contentProfile=surface-shell.v1', headers={'User-Agent': 'vectoplan-editor/readonly-audit'}):
    assert db.session.execute(text('SHOW transaction_read_only')).scalar_one() == 'on'
    project, universe, world = _resolve_project_world_context('chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657', 'world_spawn')
    query = ChunkSnapshot.query.options(noload("*")).filter(ChunkSnapshot.world_db_id == world.id, ChunkSnapshot.deleted_at.is_(None), ChunkSnapshot.status == 'active')
    rows = query.filter(ChunkSnapshot.chunk_x.between(-8, 4), ChunkSnapshot.chunk_z.between(-8, 4), ChunkSnapshot.chunk_y.between(0, 4)).order_by((ChunkSnapshot.chunk_x+2)*(ChunkSnapshot.chunk_x+2)+(ChunkSnapshot.chunk_z+2)*(ChunkSnapshot.chunk_z+2), ChunkSnapshot.chunk_y).limit(96).all()
    prof = cProfile.Profile()
    prof.enable()
    output = []
    timing = []
    hints = structure_streaming_hints(world, [{'chunkX': row.chunk_x, 'chunkY': row.chunk_y, 'chunkZ': row.chunk_z} for row in rows])
    for row in rows:
        start = time.perf_counter()
        runtime = _runtime_content_from_snapshot(snapshot=row, project=project, universe=universe, world=world)
        adapted = time.perf_counter()
        result = dict(source='snapshot', chunkKey=f'{row.chunk_x}:{row.chunk_y}:{row.chunk_z}', chunk=runtime, snapshot=row, materialized=True, generated=False, createdSnapshot=False)
        body = _serialize_chunk_load_result(project=project, universe=universe, world=world, result=result, include_context=False, include_snapshot_metadata=False, include_route_hints=False, compact_cells=True, structure_hints=hints)
        output.append(body['chunk'])
        timing.append(dict(key=result['chunkKey'], adapterMs=round((adapted-start)*1000, 2), serializerMs=round((time.perf_counter()-adapted)*1000, 2)))
        if len(output) % 12 == 0:
            print(json.dumps(dict(exported=len(output), last=timing[-1])), flush=True)
    prof.disable()
    stream = io.StringIO()
    pstats.Stats(prof, stream=stream).sort_stats('cumulative').print_stats(55)
    Path('/tmp/berlin-render-chunks.json').write_text(json.dumps(output, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    Path('/tmp/berlin-render-profile.txt').write_text(stream.getvalue(), encoding='utf-8')
    Path('/tmp/berlin-render-timing.json').write_text(json.dumps(timing, indent=2), encoding='utf-8')
    print(stream.getvalue())
    assert not db.session.new and not db.session.dirty and not db.session.deleted
    db.session.rollback()
    db.session.remove()
