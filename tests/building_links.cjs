// Run the same authored model through the deployed browser code of both services.
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const {load}=require("../services/vectoplan-automatic-plan/tests/facade/client.cjs");
const input=JSON.parse(fs.readFileSync(0,"utf8"));

async function exercise(dir){
  const root=load("../"+dir);
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../services",dir,"automatic_plan.js"),"utf8"),root);
  const {VPPlan:plan,VPFacadeProject:P,VPFacadeHousing:H,VPFacadeEdits:E}=root;
  const {mixed,office,home,compare,edits,pins}=structuredClone(input);
  const address=plan.buildingLinks(mixed);
  assert.equal(address.length,3);
  assert.equal(new Set(address.flatMap(f=>f.rooms.map(r=>r.roomId))).size,35);
  const proposal={query:{kind:"complex"},originXZ:[80000,0]};
  const housing=H.request(mixed.body,"B1",proposal,{baseRevision:0,runId:"mixed",model:{parts:[]}});
  const exterior=new Set(address.flatMap(f=>f.portals.filter(p=>p.exterior).map(p=>p.portalId)));
  assert.equal(exterior.size,housing.query.residential.openings.length);
  assert.ok(housing.query.residential.openings.every(([id])=>exterior.has(id)));
  if(!home)return {query:housing.query,address};
  const hosts=[{id:mixed.id,body:mixed.body},...office.map(({id,body})=>({id,feature:body.feature}))];
  function site(token,x,kind,values){
    const rules={kind,pattern:"standard",label:"Studie",facadeDesign:JSON.stringify({
      schema:"vp-facade-edit/1",records:values.map((v,i)=>[JSON.stringify([kind,"standard","Studie","B"+(i+1)]),v])})};
    const row={id:"outline-"+token,type:"district",storey:"eg",a:[x,0,0],b:[x+50000,0,0],
      ring:[[x,0],[x+50000,0],[x+50000,24000],[x,24000]],study:{rules,zones:[],metrics:{}}};
    rules.facadeDesign=P.bind(row,hosts);
    return row;
  }
  const records=compare.map((result,i)=>{
    const state={active:"A",panel:"tectiva",profile:"fws50",pitch:"1500",pitchB:"1500",glass:"48",
      pins:pins[i],edits:edits[i],focus:result.faceId};
    const record=E.record(state,result);
    record.scene=P.snapshot(result,office[i].body.feature.recipe);
    return record;
  });
  const a=[site("q123456789012",0,"office",records),
    site("q123456789013",80000,"complex",[H.record(home,housing.source,"direct",0)])];
  const items=P.resolve(a,hosts);
  assert.equal(items.length,3);
  for(const item of items)assert.ok(!item.error,item.error);
  const book=E.book(),proposal2={query:{kind:"office"},recipe:{pattern:"standard"},variant:{label:"Studie"}};
  for(const [index,record] of records.entries()){
    const saved=await book.open(proposal2,"B"+(index+1),(raw,_,building)=>{
      const line=structuredClone(a[0]);
      line.study.rules.facadeDesign=raw;
      return {confirmed:P.bind(line,hosts,building),message:"ok"};
    }).apply(record);
    assert.equal(saved,"ok");
  }
  assert.ok(book.confirmed()===a[0].study.rules.facadeDesign);
  const b=P.switchRows(a,items[0],"B");
  const read=P.resolve(JSON.parse(JSON.stringify(b)),hosts.slice().reverse());
  assert.equal(read[0].value.active,"B");
  assert.equal(JSON.stringify(read[1].value),JSON.stringify(items[1].value));
  assert.equal(b[1],a[1]);
  assert.equal(JSON.stringify(P.switchRows(b,read[0],"A")),JSON.stringify(a));
  assert.throws(()=>P.switchRows(b,items[0],"B"));
  const swapped=structuredClone(hosts);
  [swapped[1].id,swapped[2].id]=[swapped[2].id,swapped[1].id];
  assert.ok(P.resolve(b,swapped).slice(0,2).every(e=>e.error));
  assert.ok(P.resolve(b,[...hosts,hosts[1]])[0].error);
  const incomplete=structuredClone(mixed.body.automatic);
  incomplete.overrides[0].value.furniture.rooms[0].partial=true;
  assert.match(plan.review(incomplete),/Möblierung/);
  const edited=structuredClone(mixed.body.automatic);
  edited.furniture.rooms[0].edited=true;
  const separate=structuredClone(mixed.body.automatic);
  plan.restoreFurniture(separate,edited);
  assert.ok(separate.furniture.rooms[0].edited);
  const merged=structuredClone(mixed.body.automatic);
  merged.overrides=[];
  plan.restoreFurniture(merged,edited);
  assert.ok(!merged.furniture.rooms[0].edited);
  assert.ok(!plan.matches(mixed.body.automatic,[0,2,1,3].map(i=>mixed.body.free_points_mm[i])));
  return {a,b};
}
async function main(){
  const cad=JSON.stringify(await exercise("vectoplan-cad/static/cad"));
  const editor=JSON.stringify(await exercise("vectoplan-editor/static"));
  assert.ok(cad===editor,"CAD and Editor produced different building assignments");
  process.stdout.write(cad);
}
main().catch(error=>{console.error(error);process.exitCode=1});
