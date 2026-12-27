// Compare the two isolated Docker contexts on the same CAD source data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../services/vectoplan-editor/node_modules/typescript');
const mesh = require('../services/vectoplan-cad/static/cad/js/studio_mesh.js');
const cad = require('../services/vectoplan-cad/static/cad/js/studio_design.js');
const array = require('../services/vectoplan-cad/static/cad/js/model_array.js');
const source = fs.readFileSync(require.resolve('../services/vectoplan-editor/src/frontend/scene/cad_profiles.ts'), 'utf8');
const editor = {};
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}
}).outputText, {exports: editor});

const body = {...cad.defaults, center_mm: [0, 0], height_mm: 2000, preview_base_mm: 0};
function read(reader, bodies) {
  const pattern = {format: 'vectoplan-cad-pattern/1', unit: 'mm', bodies};
  return JSON.parse(JSON.stringify(reader.readPattern(structuredClone(pattern), true)));
}
const {radial, project} = require('./scene_fixture.cjs');

test('standard body and vertical single face survive both readers', () => {
  const face = {...body, role: 'area', mesh_mm: {
    vertices: [[0,0,0],[2000,0,0],[2000,2000,0],[0,2000,0]], faces: [[0,1,2,3]]
  }};
  const result = read(editor, [body, face]);
  assert.deepEqual(result, read(cad, [body, face]));
  assert.equal(result.length, 2);
  assert.deepEqual(result[1].mesh_mm, face.mesh_mm);
});

test('both readers preserve the master layout, indices and all four linked frames', () => {
  const bodies = radial();
  const result = read(editor, bodies);
  assert.deepEqual(result, read(cad, bodies));
  assert.deepEqual(result.map(b => b.array_member), bodies.map(b => b.array_member));
});

test('neither reader silently accepts an invalid instance frame', () => {
  const bodies = radial();
  bodies[1].array_member.frame[0] = [0,0,0];
  for (const reader of [cad, editor]) assert.throws(() => read(reader, bodies));
});

test('imported master and project-specific storey dimensions survive both readers', () => {
  const host=project().bodies[0].body;
  host.storeys.floorBuildUps=[0];
  const [master]=radial();
  master.array_member.group='import-17';
  for(const reader of [cad,editor]){
    const [building,beam]=read(reader,[host,master]);
    assert.deepEqual(building.storeys,host.storeys);
    assert.deepEqual(beam.array_member,master.array_member);
    assert.throws(()=>read(reader,[{...host,storeys:{...host.storeys,floorBuildUps:[-1]}}]));
    const invalid=structuredClone(host);
    invalid.automatic.windows[0].wall=100;
    assert.throws(()=>read(reader,[invalid]));
  }
});

test('CAD invalidates the displayed and persisted reports only for affected floors', () => {
  const draft=require('../services/vectoplan-cad/static/cad/js/studio_draft.js');
  require('../services/vectoplan-cad/static/cad/automatic_plan.js');
  require('../services/vectoplan-cad/static/cad/js/studio_parts.js');
  const model=project(), first=model.bodies[0];
  const other=structuredClone(first);
  other.id='design_manual';
  other.body.storeys.floorBuildUps=[170];
  model.bodies.push(other);
  model.building.storeys[1].floorBuildUpMm=220;
  const {primitives,edits,cuts}=draft.decode(model,cad);
  const state={building:model.building,localCopies:primitives.map(primitive=>({primitive})),
    hiddenElementRefs:new Set(),studioEdits:new Map(),elementEdits:edits,
    pointGeometryOverrides:new Map(),cutByFloor:cuts};
  draft.linkPlanStoreys(state);
  const changed=state.studioEdits.get(first.id).automatic;
  assert.deepEqual(changed.metrics,{net:0,hall:24,stale:true});
  assert.deepEqual(changed.windows,first.body.automatic.windows);
  for(const key of ['score','features','buildingMetrics','programReport'])assert.ok(!(key in changed));
  const saved=draft.encode(state);
  assert.equal(saved.bodies[0].body.automatic,changed);
  assert.deepEqual(saved.bodies.at(-1).body,other.body);
  assert.deepEqual(draft.encode(state),saved);
});

test('CAD keeps the manually assigned level when another building inserts a mezzanine', () => {
  const draft=require('../services/vectoplan-cad/static/cad/js/studio_draft.js');
  const model=project(), row=model.bodies[0];
  row.storey='eg';
  row.body.storeys={...row.body.storeys,count:2,levelIds:['eg','og']};
  row.body.automatic.options.count=2;
  model.building.storeys[1].floorBuildUpMm=160;
  model.building.storeys.push({id:'extra',elevationMm:1800,heightMm:1500});
  const {primitives}=draft.decode(model,cad);
  draft.linkPlanStoreys({building:model.building,localCopies:primitives.map(primitive=>({primitive})),
    hiddenElementRefs:new Set(),studioEdits:new Map()});
  assert.deepEqual(primitives[0].metadata.storeys.levelIds,['eg','og']);
});
