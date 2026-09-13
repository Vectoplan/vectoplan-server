// Read-only browser audit of real Core output; no live project writes/proxies.
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const fixtures = path.join(__dirname, 'cad-ui-fixture');
http.createServer((req, res) => {
  for(const [name,value] of Object.entries(JSON.parse(fs.readFileSync(path.join(fixtures,'headers.json'),'utf8')))) res.setHeader(name,value);
  const route = new URL(req.url, 'http://localhost').pathname;
  req.resume();
  process.stdout.write(req.method + ' ' + route + '\n');
  let file = null;
  if (/^\/api\/v1\/cad\/core\/projects\/core_[a-z0-9]+\/context\/parcels$/.test(route)) {
    http.get('http://127.0.0.1:5104'+req.url, upstream=>{
      res.writeHead(upstream.statusCode,{'Content-Type':'application/json'});upstream.pipe(res);
    }).on('error',()=>{res.statusCode=503;res.end('{}');});return;
  }
  if (route === '/' || route === '/cad') file = path.join(fixtures, 'index.html');
  else if (route.startsWith('/static/')) file = path.resolve(root, 'services/vectoplan-cad', route.slice(1));
  else if (route.endsWith('/bootstrap')) file = path.join(fixtures, 'bootstrap.json');
  else if (route.endsWith('/plan-rules')) file = path.join(fixtures, 'plan-rules.json');
  else if (route.endsWith('/map/context-provider')) file = path.join(fixtures, 'provider.json');
  else if (route.endsWith('/preview')) file = path.join(fixtures, 'preview.json');
  else if (route.endsWith('/projection')) file = path.join(fixtures, 'projection.json');
  else if (route.endsWith('/library/catalog')) {
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ok: true, items: []})); return;
  }
  if (!file || !file.startsWith(root + path.sep) || !fs.existsSync(file)) {res.statusCode = 404; res.end(); return;}
  res.setHeader('Content-Type', ({'.html':'text/html', '.css':'text/css', '.js':'application/javascript', '.json':'application/json'})[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(5117, '127.0.0.1', () => process.stdout.write('CAD read-only fixture: http://127.0.0.1:5117/cad?core_project_id=fixture&read_only=1\n'));
