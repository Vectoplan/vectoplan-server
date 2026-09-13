import ast
from pathlib import Path
import sys
import src
src.__path__ = ['/tmp', *src.__path__]
from routes import commands
from src import chunk_object_projection
exec(compile(Path('/tmp/chunk_object_projection.py').read_text(), '/tmp/chunk_object_projection.py', 'exec'), chunk_object_projection.__dict__)
exec(compile(Path('/tmp/commands-optimized.py').read_text(), '/tmp/commands-optimized.py', 'exec'), commands.__dict__)
from models import chunk
tree = ast.parse(Path('/tmp/chunk-model-optimized.py').read_text())
tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'make_json_safe']
exec(compile(tree, '/tmp/chunk-model-optimized.py', 'exec'), chunk.__dict__)
from models import event
tree = ast.parse(Path('/tmp/event-model-optimized.py').read_text())
tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'make_json_safe']
exec(compile(tree, '/tmp/event-model-optimized.py', 'exec'), event.__dict__)
import pytest
raise SystemExit(pytest.main(sys.argv[1:]))
