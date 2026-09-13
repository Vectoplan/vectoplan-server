"""Temporary loopback-only browser plan sink. No database or command execution."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parent
IDS = {'planning_build_area_mto4qfdv_gomn9e', 'planning_build_area_mto6gn4a_c8e275'}
ORIGIN = 'http://127.0.0.1:5100'
MAX_BYTES = 32 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, payload):
        data = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin', ORIGIN)
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.reply(200, {})

    def do_GET(self):
        if self.path != '/input' or self.headers.get('Origin') != ORIGIN:
            return self.reply(403, {'ok': False})
        self.reply(200, json.loads((ROOT / 'grounding-input.json').read_text(encoding='utf-8')))

    def do_POST(self):
        size = int(self.headers.get('Content-Length') or 0)
        if self.path != '/plan' or self.headers.get('Origin') != ORIGIN or not 0 < size <= MAX_BYTES:
            return self.reply(403, {'ok': False})
        try:
            record = json.loads(self.rfile.read(size))
            payload = record['payload']
            descriptor = payload['planningBuildingEdit']
            identity = descriptor['parentObjectInstanceId']
            parent = next(child for child in payload['commands'] if child.get('objectTypeId') == 'planning_build_area')
            if identity not in IDS or parent['objectInstanceId'] != identity or payload['type'] != 'ObjectBatch':
                raise ValueError('Unexpected planning parent')
            source = next(value for value in json.loads((ROOT/'grounding-input.json').read_text(encoding='utf-8'))
                          if value['parent']['objectInstanceId'] == identity)
            if (record['sourceSha256'] != source['parentSha256']
                    or descriptor['previousGenerationId'] != source['parent']['metadata']['generationId']
                    or parent['metadata']['baseY'] != source['terrain']['baselineY']
                    or parent['metadata']['storeyCount'] != source['parent']['metadata']['storeyCount']):
                raise ValueError('Input identity, generation, count or terrain baseline changed')
            encoded = json.dumps(record, ensure_ascii=False, separators=(',', ':')).encode()
            path = ROOT / f'grounding-plan-{identity}.json'
            path.write_bytes(encoded)
            self.reply(200, {'ok': True, 'bytes': len(encoded), 'sha256': hashlib.sha256(encoded).hexdigest(), 'file': str(path)})
        except (ValueError, KeyError, StopIteration) as error:
            self.reply(400, {'ok': False, 'error': str(error)})


HTTPServer(('127.0.0.1', 5113), Handler).serve_forever()
