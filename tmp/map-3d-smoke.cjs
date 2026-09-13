const http=require('http'),path=require('path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../services/vectoplan-editor');
(async()=>{
 const built=await require(path.join(root,'node_modules/esbuild')).build({entryPoints:[path.join(root,'tests/browser/terrain_map_bridge_audit.ts')],bundle:true,platform:'browser',format:'iife',write:false,tsconfig:path.join(root,'tsconfig.json')});
 const server=http.createServer((req,res)=>{const js=req.url==='/audit.js';res.setHeader('Content-Type',js?'text/javascript':'text/html');res.end(js?built.outputFiles[0].contents:'<body><script src="/audit.js"></script></body>')});
 await new Promise(resolve=>server.listen(5192,'127.0.0.1',resolve));
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const page=await browser.newPage({viewport:{width:850,height:810}}); const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:5192/?renderer=http%3A%2F%2Flocalhost%3A5190%2Fmap%2Fterrain',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('.terrain-map-attribution')?.dataset.state==='ready',null,{timeout:90000});
 const status=await page.locator('.terrain-map-attribution').evaluate(el=>({...el.dataset}));
 if(errors.length||status.loadedTiles!=='12'||status.activeProviders!==status.provider)throw Error(JSON.stringify({errors,status}));
 console.log('DEPLOYED',JSON.stringify(status));await page.screenshot({path:path.join(__dirname,'map-3d-deployed.png')});
 await page.evaluate(()=>window.terrainAudit.destroy());
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1});