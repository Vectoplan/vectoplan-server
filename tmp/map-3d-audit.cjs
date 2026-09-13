const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../services/vectoplan-editor');
const esbuild = require(path.join(root, 'node_modules/esbuild'));
(async () => {
  const { outputFiles } = await esbuild.build({ entryPoints: [path.join(root, 'tests/browser/parcel_boundary_render_audit.ts')],
    bundle: true, format: 'iife', platform: 'browser', write: false, tsconfig: path.join(root, 'tsconfig.json') });
  const server = http.createServer((req, res) => { res.setHeader('Content-Type', req.url === '/audit.js' ? 'text/javascript' : 'text/html');
    res.end(req.url === '/audit.js' ? outputFiles[0].contents : '<body><script src="/audit.js"></script></body>'); });
  await new Promise(resolve => server.listen(5192, '127.0.0.1', resolve));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage(); page.on('pageerror', error => console.error(String(error)));
    await page.goto('http://127.0.0.1:5192'); await page.waitForFunction(() => window.boundaryAudit);
    console.log(JSON.stringify(await page.evaluate(() => window.boundaryAudit)));
    await page.screenshot({ path: path.join(__dirname, 'parcel-boundary-gpu.png') });
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
