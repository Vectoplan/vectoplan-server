import importlib.util
import sys
import pytest
for name, path in [('src.geodata.visual_overlays', '/tmp/overlays-optimized.py'), ('routes.chunks', '/tmp/chunks-optimized.py')]:
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
raise SystemExit(pytest.main(['-q', '/tmp/test_geodata_visual_overlays.py', '/tmp/test_chunk_json_scalars.py']))
