const { chromium } = require('C:/Users/tjany/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const target = path.resolve(__dirname, '../../services/vectoplan-openLayer/static/map-designs');
(async () => {
  fs.mkdirSync(target, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    for (const design of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: 180, height: 108 }, deviceScaleFactor: 2 });
      await page.setContent('<html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/ol@10.6.1/ol.css"><style>html,body,#map{margin:0;width:100%;height:100%}.ol-attribution{font:7px/9px Arial,sans-serif;right:0;bottom:0;max-width:100%;padding:1px 2px;background:rgba(255,255,255,.85)}.ol-attribution ul{padding:0}</style></head><body><div id="map"></div></body></html>');
      await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/ol@10.6.1/dist/ol.js' });
      await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/ol-mapbox-style@12.4.0/dist/olms.js' });
      await page.evaluate(async design => {
        const layer = design === 'osm' ? new ol.layer.Tile({ source: new ol.source.OSM() }) : new ol.layer.Group();
        // Attribution is shared once in the containing map UI, outside previews.
        const map = new ol.Map({ target: 'map', layers: [layer], view: new ol.View({ center: ol.proj.fromLonLat([13.4, 52.519]), zoom: 14.8 }), controls: [] });
        if (design !== 'osm') {
          const style = await fetch('https://tiles.openfreemap.org/styles/' + (design === 'light' ? 'positron' : design)).then(response => response.json());
          // The thumbnail conveys colors and linework without clipped labels.
          style.layers = style.layers.filter(layer => layer.type !== 'symbol');
          await olms.apply(layer, style);
          layer.getLayers().forEach(child => child.getSource()?.setAttributions('© OpenMapTiles © OpenStreetMap'));
        }
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('preview render timeout')), 25000);
          map.once('rendercomplete', () => { clearTimeout(timer); resolve(); });
          map.render();
        });
        await document.fonts.ready;
      }, design);
      await page.screenshot({ path: path.join(target, design + '.png') });
      console.log('Saved', design);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
