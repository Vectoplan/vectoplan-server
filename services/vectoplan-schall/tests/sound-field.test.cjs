const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("A linked roof inheriting the active storey is omitted only in floor isolation",async()=>{
  const source=fs.readFileSync(path.resolve(__dirname,"../frontend/sound-field.js"));
  const {field}=await import("data:text/javascript;base64,"+source.toString("base64"));
  const previous=globalThis.VPPlan;
  globalThis.VPPlan={geometry(){}};
  try{
    let visits=0;
    const host={activeFloor:()=>"level",describe:()=>({floor:"level",role:"roof"})};
    const parts=new Map([["roof",{base:{},group:{updateWorldMatrix(){},traverse(){visits++}}}]]);
    for(const mode of ["ways","walls","status","building"]){
      const render=single=>field({host,mode,floors:[],analysis:{quality:{}},single}).build({Group:class{children=[]}},[0,0],parts);
      visits=0;
      render(true);
      assert.equal(visits,0,mode);
      render(false);
      assert.equal(visits,1,mode);
    }
  }finally{
    if(previous===undefined)delete globalThis.VPPlan;
    else globalThis.VPPlan=previous;
  }
});
