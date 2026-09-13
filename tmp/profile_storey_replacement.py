"""Replay exported Berlin commands in a new transaction-only sandbox world."""
import cProfile
from copy import deepcopy
import gzip
import json
from pathlib import Path
import pstats
import time
import sys
import importlib.util
import ast
from uuid import uuid4

from wsgi import app
from extensions import db
from models import Project, Universe, WorldInstance, WorldObjectInstance, ChunkSnapshot
from routes import commands
from sqlalchemy.orm import noload

source = {item['id']: item['request'] for item in json.loads(gzip.decompress(Path('/tmp/storey-latest-batches.json.gz').read_bytes()))}
profile_name = __import__('sys').argv[1]
if '--optimized' in sys.argv:
    for name in ('object_cell_index', 'batch_chunk_mutation', 'frozen_json', 'chunk_object_projection'):
        spec = importlib.util.spec_from_file_location(f'src.{name}', f'/tmp/{name}.py')
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
    exec(compile(Path('/tmp/commands-optimized.py').read_text(), '/tmp/commands-optimized.py', 'exec'), commands.__dict__)
    from models import chunk
    tree = ast.parse(Path('/tmp/chunk-model-optimized.py').read_text())
    tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'make_json_safe']
    exec(compile(tree, '/tmp/chunk-model-optimized.py', 'exec'), chunk.__dict__)
    from models import event
    tree = ast.parse(Path('/tmp/event-model-optimized.py').read_text())
    tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'make_json_safe']
    exec(compile(tree, '/tmp/event-model-optimized.py', 'exec'), event.__dict__)
with app.app_context(), app.test_request_context('/'):
    try:
        base = WorldInstance.query.options(noload('*')).filter(WorldInstance.world_id == 'world_spawn', WorldInstance.project_id == 'none').first() if False else WorldInstance.query.options(noload('*')).filter(WorldInstance.deleted_at.is_(None)).first()
        project = db.session.get(Project, base.project_db_id, options=[noload('*')])
        universe = db.session.get(Universe, base.universe_db_id, options=[noload('*')])
        nonce = uuid4().hex
        world = WorldInstance.create(project_db_id=project.id, universe_db_id=universe.id,
            world_id=f'world_perf_{nonce}', slug=f'perf-{nonce}', name='Uncommitted storey benchmark',
            world_role='sandbox', template_id='flat', provider_id='flat', provider_world_id='flat',
            block_registry_id=base.block_registry_id, block_registry_version=base.block_registry_version,
            metadata_json={'testScope': 'storey-performance-rollback'})
        db.session.add(world); db.session.flush()
        first = deepcopy(source[1065]); first['commandId'] = f'perf_first_{nonce}'
        parent = first['commands'][-1]
        first['planningBuildingEdit'] = {'parentObjectInstanceId': parent['objectInstanceId'], 'previousGenerationId': None}
        started = time.perf_counter()
        commands._execute_command(project=project, universe=universe, world=world, payload=first)
        print(json.dumps({'initialSixSeconds': time.perf_counter()-started}), flush=True)
        next_payload = deepcopy(source[1066]); next_payload['commandId'] = f'perf_ten_{nonce}'
        profiler = cProfile.Profile()
        if '--no-profile' not in sys.argv:
            profiler.enable()
        started = time.perf_counter()
        log, result = commands._execute_command(project=project, universe=universe, world=world, payload=next_payload)
        db.session.flush()
        elapsed = time.perf_counter()-started
        if '--no-profile' not in sys.argv:
            profiler.disable(); profiler.dump_stats(f'/tmp/{profile_name}.prof')
            with Path(f'/tmp/{profile_name}.txt').open('w') as output:
                pstats.Stats(profiler, stream=output).sort_stats('cumtime').print_stats(65)
        live = WorldObjectInstance.query.options(noload('*')).filter_by(world_db_id=world.id, deleted_at=None).all()
        snapshots = ChunkSnapshot.query.options(noload('*')).filter_by(world_db_id=world.id).all()
        assert {obj.object_instance_id for obj in live} == {child['objectInstanceId'] for child in next_payload['commands']}
        assert next(obj for obj in live if obj.object_type_id == 'planning_build_area').metadata_json['storeyCount'] == 10
        summary = {'secondsProfiled': elapsed, 'snapshotCount': len(snapshots), 'liveObjectCount': len(live),
            'affectedCells': len(result['affectedCells']), 'changedChunks': len(result['changedChunks']),
            'eventCount': len(result['eventIds'])}
        Path(f'/tmp/{profile_name}.json').write_text(json.dumps(summary))
        geometry = [{'key':s.chunk_key, 'cells':s.content_json['cells'], 'palette':s.palette_json,
                     'refs':s.object_refs_json} for s in sorted(snapshots, key=lambda s:s.chunk_key)]
        Path(f'/tmp/{profile_name}-geometry.json.gz').write_bytes(gzip.compress(json.dumps(geometry, sort_keys=True).encode()))
        print(json.dumps(summary), flush=True)
    finally:
        db.session.rollback()
