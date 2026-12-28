// Real CAD draft persistence against the local six-service test. No browser secrets in arguments.
const assert=require("node:assert/strict");
const input=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
require("../services/vectoplan-cad/static/cad/js/studio_mesh.js");
require("../services/vectoplan-cad/static/cad/js/studio_design.js");
const draft=require("../services/vectoplan-cad/static/cad/js/studio_draft.js");
const records=new Map();
global.localStorage={
  getItem:key=>records.get(key)??null,
  setItem:(key,value)=>records.set(key,value)
};
global.location={search:"",hash:"#"+new URLSearchParams(input.grant)};
const badge={classList:{toggle(){}},toggleAttribute(){},setAttribute(){}};
global.document={getElementById:()=>badge};
let online,offline=false;
global.window={addEventListener(key,fn){if(key==="online")online=fn}};
global.window.parent=global.window;
const stored=()=>JSON.parse([...records.values()][0]);
async function open(deny=false){
  const state={studioEdits:new Map(),visibleLayers:new Set(),hiddenElementRefs:new Set(),
    pointGeometryOverrides:new Map(),elementEdits:new Map(),cutByFloor:new Map(),workspaceVisible:true};
  const client=draft.mount({state,project:{coreProjectId:input.core,projectPublicId:input.project},
    routePrefix:input.prefix,normalize:b=>b,planScale:()=>[1,-1],studio:{setSpace(){},editing:()=>false},
    async fetchJson(url,options){
      if(deny)throw Object.assign(Error(),{status:403});
      if(offline)throw Error("Offline");
      const response=await fetch(url,options);
      if(!response.ok)throw Object.assign(Error(),{status:response.status});
      return response.json();
    }});
  await client.open({});
  if(deny){
    assert.equal(client.restore({}),false);
    assert.equal(badge.textContent,"Zugriff prüfen");
    return;
  }
  assert.ok(client.restore({}));
  assert.equal(state.localCopies.length,1,badge.textContent);
  return {state,client};
}

async function run(){
  const {client,state}=await open();
  if(input.district){
    // Load the Editor's revision through the actual CAD codec. A deliberate
    // undo and redo must also survive the local cache and a second open.
    assert.equal(client.syncedRevision(),3);
    assert.deepEqual(state.districtStudy,input.district);
    assert.deepEqual(state.lockedGroups,["manual_77"]);
    state.districtStudy=null;
    client.save();await client.flush();
    assert.equal(client.syncedRevision(),4);
    assert.equal(stored().model.districtStudy,null);
    state.districtStudy={...input.district,baseRevision:4};
    client.save();await client.flush();
    assert.equal(client.syncedRevision(),5);
    const reopened=await open();
    assert.deepEqual(reopened.state.districtStudy,state.districtStudy);
    assert.deepEqual(reopened.state.lockedGroups,["manual_77"]);
    console.log("OK  CAD study codec v3, clear v4, restore and reopen v5");
    return;
  }
  assert.equal(client.syncedRevision(),5);
  async function local(color){
    offline=true;
    state.studioEdits.set(input.id,{preview_color:color});
    client.save();
    await client.flush();
    assert.equal(stored().pending,true);
    assert.equal(badge.textContent,"Nur Browser");
    for(const token of Object.values(input.grant))assert.ok(!JSON.stringify(stored()).includes(token));
    offline=false;
  }
  await local("#228811");
  await online();
  assert.equal(client.syncedRevision(),6);
  assert.equal(stored().pending,false);
  assert.equal(stored().model.bodies[0].body.preview_color,"#228811");
  await local("#991111");
  const pending=stored();
  const response=await fetch(input.scene,{method:"POST",headers:{...input.editor,"Content-Type":"application/json"},
    body:JSON.stringify({id:input.id,revision:6,color:"#223388"})});
  assert.equal(response.status,200);
  assert.equal((await response.json()).revision,7);
  await open(true);
  assert.deepEqual(stored(),pending);
  const reopened=await open();
  assert.equal(badge.textContent,"Konflikt");
  await reopened.client.flush();
  assert.deepEqual(stored(),pending);
  console.log("OK  CAD reconnect v6, offline conflict v7 preserved locally, expired session hides cache");
}
run().catch(error=>{console.error(error);process.exitCode=1});
