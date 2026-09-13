"""Read-only check of production chunk boundary metadata; never generate chunks."""
import json
from copy import deepcopy
from flask import Flask
from sqlalchemy import text
from sqlalchemy.orm import noload
from config import Config
from extensions import db
from models.chunk import ChunkSnapshot
from routes.chunks import _resolve_project_world_context, _runtime_content_from_snapshot, _serialize_chunk_load_result

app = Flask('map-boundary-readonly')
app.config.from_object(Config)
app.config['SERVICE_CONFIG_CLASS'] = Config
options = deepcopy(app.config.get('SQLALCHEMY_ENGINE_OPTIONS') or {})
args = dict(options.get('connect_args') or {})
args['options'] = str(args.get('options') or '') + ' -c default_transaction_read_only=on -c statement_timeout=60000'
options['connect_args'] = args
app.config['SQLALCHEMY_ENGINE_OPTIONS'] = options
db.init_app(app)
with app.app_context(), app.test_request_context('/?contentProfile=surface-shell.v1', headers={'User-Agent':'vectoplan-editor/readonly-map-audit'}):
    assert db.session.execute(text('SHOW transaction_read_only')).scalar_one() == 'on'
    project, universe, world = _resolve_project_world_context('chk_prj_prj_da09805bc6e54b29816c8cd6_6931567e1657', 'world_spawn')
    rows = ChunkSnapshot.query.options(noload('*')).filter(ChunkSnapshot.world_db_id == world.id, ChunkSnapshot.deleted_at.is_(None), ChunkSnapshot.status == 'active', ChunkSnapshot.chunk_y == 0).order_by(ChunkSnapshot.chunk_x * ChunkSnapshot.chunk_x + ChunkSnapshot.chunk_z * ChunkSnapshot.chunk_z).limit(12).all()
    for row in rows:
        runtime = _runtime_content_from_snapshot(snapshot=row, project=project, universe=universe, world=world)
        result = dict(source='snapshot', chunkKey=f'{row.chunk_x}:{row.chunk_y}:{row.chunk_z}', chunk=runtime, snapshot=row, materialized=True, generated=False, createdSnapshot=False)
        body = _serialize_chunk_load_result(project=project, universe=universe, world=world, result=result, include_context=False, include_snapshot_metadata=False, include_route_hints=False, compact_cells=True)
        contract = (body['chunk'].get('metadata') or {}).get('geodataOverlays') or {}
        parcels = [item for item in contract.get('items', []) if item.get('semanticRole') == 'parcel-boundary']
        print(json.dumps({'key':result['chunkKey'], 'parcels':len(parcels), 'sourceLines':sum(len(item.get('geometry',{}).get('coordinates',[])) for item in parcels), 'availability':contract.get('availability')}), flush=True)
    assert not db.session.new and not db.session.dirty and not db.session.deleted
    db.session.rollback()
