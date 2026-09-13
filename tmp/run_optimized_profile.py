import importlib.util
import runpy
import sys
for name, path in [('src.geodata.visual_overlays', '/tmp/overlays-optimized.py'), ('routes.chunks', '/tmp/chunks-optimized.py')]:
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
runpy.run_path('/tmp/berlin_render_profile_readonly.py', run_name='__main__')
