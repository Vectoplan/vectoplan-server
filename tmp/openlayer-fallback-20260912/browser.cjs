const { chromium } = require('C:/Users/tjany/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const results = [];
  try {
    for (const scenario of ['no-token', 'mapbox-unavailable', 'style-unavailable', 'tiles-unavailable', 'mapbox-healthy']) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const pageErrors = [];
      const logs = [];
      const requests = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      page.on('console', message => logs.push(message.type() + ': ' + message.text()));
      page.on('response', response => requests.push({ url: response.url(), status: response.status() }));
      await page.route('https://api.mapbox.com/**', route => scenario === 'mapbox-healthy'
        ? route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9H8AAAAASUVORK5CYII=', 'base64') })
        : route.abort());
      if (scenario === 'style-unavailable') {
        await page.route('https://tiles.openfreemap.org/styles/**', route => route.fulfill({ status: 503, body: 'unavailable' }));
      }
      if (scenario === 'tiles-unavailable') {
        await page.route(/tiles\.openfreemap\.org\/.*\.pbf/, route => route.abort());
      }
      // Record any transient notices, including before the final render.
      await page.addInitScript(() => {
        window.visibleStatusEvents = [];
        new MutationObserver(() => {
          for (const id of ['map-status-banner', 'map-status']) {
            const element = document.getElementById(id);
            if (element && !element.hidden) window.visibleStatusEvents.push(element.textContent.trim());
          }
        }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
      });
      await page.goto('http://127.0.0.1:5191/' + (scenario === 'no-token' ? '' : '?token=1'), { waitUntil: 'domcontentloaded' });
      const expectedRole = ['style-unavailable', 'tiles-unavailable'].includes(scenario) ? 'base-osm'
        : scenario === 'mapbox-healthy' ? 'base-mapbox' : 'base-openfreemap';
      try {
        await page.waitForFunction(role => window.vectoMap && window.vectoMap.getLayers().getArray().some(layer => layer.get('layerRole') === role && layer.getVisible()), expectedRole, { timeout: 45000 });
        if (expectedRole === 'base-openfreemap') {
          await page.waitForFunction(() => document.querySelector('.ol-attribution')?.textContent.includes('OpenMapTiles'), { timeout: 45000 });
        }
        await page.evaluate(() => new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('map render timed out')), 25000);
          window.vectoMap.once('rendercomplete', () => { clearTimeout(timer); resolve(); });
          window.vectoMap.render();
        }));
        await page.screenshot({ path: path.join(__dirname, scenario + '.png') });
        const status = await page.evaluate(() => ({
          notices: window.visibleStatusEvents,
          attribution: document.querySelector('.ol-attribution')?.textContent,
          center: ol.proj.toLonLat(window.vectoMap.getView().getCenter()),
          zoom: window.vectoMap.getView().getZoom(),
          baseLayers: window.vectoMap.getLayers().getArray().map(layer => ({ role: layer.get('layerRole'), visible: layer.getVisible() })),
        }));
        assert.deepEqual(status.notices, []);
        assert.deepEqual(pageErrors, []);
        if (expectedRole === 'base-openfreemap') {
          assert.ok(status.baseLayers.find(layer => layer.role === expectedRole && layer.visible));
          assert.match(status.attribution, /OpenMapTiles/);
          assert.ok(requests.some(r => /\.pbf/.test(r.url) && r.status === 200));
        }
        if (expectedRole === 'base-mapbox') {
          assert.ok(!requests.some(r => /tiles\.openfreemap\.org|ol-mapbox-style/.test(r.url)));
        }
        results.push({ scenario, status, tileResponses: requests.filter(r => /openfreemap|mapbox/.test(r.url)) });
        console.log('PASS', scenario, status.attribution);
      } catch (error) {
        await page.screenshot({ path: path.join(__dirname, scenario + '-failed.png') });
        console.log(JSON.stringify({ scenario, error: error.message, logs, requests }, null, 2));
        throw error;
      } finally { await page.close(); }
    }
    fs.writeFileSync(path.join(__dirname, 'browser-results.json'), JSON.stringify(results, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
