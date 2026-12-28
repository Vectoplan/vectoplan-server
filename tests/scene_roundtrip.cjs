// Called by scripts/test_scene_roundtrip.py. Exercise both real geometry readers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {project} = require('./scene_fixture.cjs');
const M = require('../services/vectoplan-cad/static/cad/js/studio_mesh.js');
const design = require('../services/vectoplan-cad/static/cad/js/studio_design.js');
const draft = require('../services/vectoplan-cad/static/cad/js/studio_draft.js');
const geometry = require('../services/vectoplan-cad/static/cad/js/studio_geometry.js');
require('../services/vectoplan-cad/static/cad/drafting.js');
require('../services/vectoplan-cad/static/cad/js/model_workspace.js');
require('../services/vectoplan-cad/static/cad/js/studio_parts.js');
global.polygonClipping = require('../services/vectoplan-cad/static/cad/vendor/polygon-clipping-0.15.7.umd.min.js');
require('../services/vectoplan-cad/static/cad/automatic_plan.js');
const json = x => JSON.parse(JSON.stringify(x));
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-5, a+' != '+b);

function reopen(model, editWindow=false) {
  const {primitives,edits,cuts} = draft.decode(structuredClone(model),design);
  const state = {building:structuredClone(model.building),cutByFloor:cuts,elementEdits:edits,
    localCopies:primitives.map(primitive=>({primitive})),hiddenElementRefs:new Set(),
    pointGeometryOverrides:new Map(),studioEdits:new Map()};
  if(editWindow){
    const host=primitives.find(p=>p.primitive_ref==='import-17').metadata;
    const windows=host.automatic.windows.map(w=>({...w,height:1100}));
    state.studioEdits.set('import-17',CadParts.override(host,0,{...host.automatic,windows}));
  }
  return json({...draft.encode(state),planScale:model.planScale});
}

function prepare() {
  const model = project();
  const solids = model.bodies.slice(2,4).map(({body:{mesh_mm:m}})=>{
    near(CadModelWorkspace.volume(m),1);
    const triangles = m.faces.flatMap(f=>M.triangles(m,f));
    const area = triangles.reduce((sum,t)=>{
      const [a,b,c] = t.map(i=>m.vertices[i]);
      return sum+Math.hypot(...M.cross(M.sub(b,a),M.sub(c,a)))/2e6;
    },0);
    near(area,6);
    return {vertices:m.vertices,triangles};
  });
  const saved = reopen(model);
  assert.deepEqual(saved,model);
  return {model:saved,solids};
}

async function checkScene({model,scene,moved,stale,edited}) {
  const esbuild = require('../services/vectoplan-editor/node_modules/esbuild');
  const bundle = esbuild.buildSync({
    entryPoints:[require.resolve('../services/vectoplan-editor/src/frontend/scene/cad_project_scene.ts')],
    bundle:true,platform:'node',format:'cjs',write:false
  }).outputFiles[0].text;
  const mod = {exports:{}};
  new Function('module','exports','require',bundle)(mod,mod.exports,require);
  const {buildCadScene,disposeCad} = mod.exports;
  const {changeId,...payload} = model;
  const again = reopen(model);
  assert.deepEqual(again,payload);
  const initial = project();
  assert.deepEqual(again.bodies.slice(1),initial.bodies.slice(1));
  assert.deepEqual(scene.bodies,again.bodies);
  assert.deepEqual(scene.storeys,again.building.storeys);
  assert.deepEqual(scene.planScale,again.planScale);
  const {primitives}=draft.decode(again,design);
  const [cadHost]=geometry.parts([primitives[0]],again.building.storeys,v=>v,v=>v);
  assert.equal(cadHost.y,moved?3775:3525);
  assert.equal(cadHost.height,3200);
  const finish=again.building.storeys[1].floorBuildUpMm;
  assert.equal(cadHost.storeys.floorBuildUps[0],finish);
  const group = await buildCadScene(scene,new AbortController().signal);
  try {
    assert.equal(group.children.length,8);
    const obj = id=>group.getObjectByName('cad:'+id);
    const host = obj('import-17'), p=host.userData.params;
    const expected=initial.bodies[0].body.automatic.windows;
    if(edited)expected[0].height=1100;
    assert.deepEqual(VPPlan.floor(p.automatic,0).windows,expected);
    assert.deepEqual(VPPlan.floor(cadHost.automatic,0).windows,expected);
    assert.deepEqual(p.automatic.annotations,initial.bodies[0].body.automatic.annotations);
    assert.deepEqual(p.storeys,initial.bodies[0].body.storeys);
    assert.equal(p.planGeometry.finishes[0],finish);
    assert.equal(!!p.automatic.metrics.stale,stale);
    for(const k of ['score','features','buildingMetrics','programReport'])
      assert.equal(Object.hasOwn(p.automatic,k),!stale,k);
    assert.equal(Object.hasOwn(p.automatic.metrics,'cost'),!stale);
    near(host.position.y,1+cadHost.y/1000);
    // First point rotated by 90 degrees about (-6000,4000) in north-up plan space.
    const [x,y]=p.planGeometry.world([-9000,-6000]);
    near(x,-8050+(moved?300:0));
    near(y,1075+(moved?400:0));
    assert.ok(host.geometry.getAttribute('position').count>36);
    for(let i=0;i<4;i++) {
      const beam = obj('design_beam'+i);
      near(beam.position.y,1+3.4+2.69);
      assert.deepEqual(beam.userData.params.arrayMember,initial.bodies[i+4].body.array_member);
    }
    const face=obj('design_face').geometry;
    face.computeBoundingBox();
    const {max,min}=face.boundingBox;
    near((max.x-min.x)*(max.y-min.y),4);
    near(max.z-min.z,0);
  } finally { disposeCad(group); }
  return again;
}

const mode=process.argv[2];
const input=mode==='create'?null:JSON.parse(fs.readFileSync(0,'utf8'));
const result=mode==='create'?prepare():mode==='edit'?reopen(input.model,true):checkScene(input);
Promise.resolve(result).then(data=>process.stdout.write(JSON.stringify(data)));
