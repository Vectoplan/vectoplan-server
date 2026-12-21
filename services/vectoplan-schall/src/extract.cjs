// Read the committed CAD model using precisely the floor, wall and opening rules of CAD.
// Physical coordinates are in millimetres, without camera, display offsets or exploded storeys.
const fs=require("node:fs"),path=require("node:path");
const cad=fs.existsSync(path.resolve(__dirname,"../cad")) ? "../cad/" : "../../vectoplan-cad/static/cad/";
globalThis.polygonClipping=require(cad+"vendor/polygon-clipping-0.15.7.umd.min.js");
require(cad+"js/studio_floor.js");
require(cad+"js/assembly-bindings.js");
require(cad+"drafting.js");
require(cad+"automatic_plan.js");
const vp=globalThis.VPPlan;
if(process.argv.includes("--check"))process.exit(vp && globalThis.CadFloor ? 0 : 1);
let raw="";
process.stdin.setEncoding("utf8");
process.stdin.on("data",chunk=>{raw+=chunk});
process.stdin.on("end",()=>{
  try { extract(JSON.parse(raw)); }
  catch { process.stderr.write("Invalid CAD geometry");process.exitCode=1; }
});

function extract(design){
const floors=[],issues=[];
const levels=new Map((design.building?.storeys||[]).map(s=>[s.id,s]));
let budget=0,building=0,other=0;
for(const {id,storey,body:m,transform} of design.bodies||[]){
  const plan=m.automatic && CadFloor.recover(m.automatic);
  if(!plan || !m.storeys?.levelIds || !m.free_points_mm?.length){
    if(m.role!=="roof")other++;
    continue;
  }
  building++;
  if(!vp.matches(plan,m.free_points_mm)){
    issues.push("Gebäude "+building+" · Kontur und Grundriss stimmen nicht überein.");
    continue;
  }
  if([transform?.scaleX??1,transform?.scaleY??1].some(v=>Math.abs(v)!==1) ||
      transform?.skewX || m.twist_deg || m.shear_x_mm || m.shear_z_mm || m.slope_mm){
    issues.push("Gebäude "+building+" · Verformung oder Skalierung prüfen.");
    continue;
  }
  const {count,rise,levelIds}=m.storeys;
  if(!Number.isInteger(count)||count<1||count>256||count!==levelIds.length)throw Error("Geschosse");
  const heights=vp.levels(plan,m.storeys);
  const base=(levels.get(storey)?.elevationMm??0)+(m.preview_base_mm||0);
  for(let i=0;i<count;i++){
    const f=vp.floor(plan,i),floor=levelIds[i],level=levels.get(floor);
    const buildUp=level?.floorBuildUpMm??m.storeys.floorBuildUps?.[i]??f.options?.buildup;
    const finish=Math.min(Math.max(0,rise-2150),buildUp??globalThis.VPDraft.finish(level));
    const layers=items=>Array.isArray(items)?items.slice(0,30).map(raw=>({
      material:String(raw?.acoustic_material_ref??raw?.thermal_material_ref??raw?.material_ref??raw?.material_id??raw?.material??raw?.name??"").slice(0,120),
      mm:raw?.thickness_mm??raw?.mm??raw?.thicknessMm??raw?.d,
      density:raw?.density_kg_m3??raw?.raw_density_kg_m3,
      role:raw?.acoustic_role, stiffness:raw?.dynamic_stiffness_mn_m3
    })):[];
    function bind(target,item){
      VPAssemblies.bind(plan,item);
      if(!item.assembly)return;
      const {a,core,finish}=VPAssemblies.resolve(plan,item.assemblyType);
      const convert=l=>({mm:l.mm,material:l.material||l.name,density:l.density_kg_m3,
        role:l.role,stiffness:l.dynamic_stiffness_mn_m3,planning:l.status==="planning"});
      target.library={...item.assembly,source:a.source,revision:a.acousticRevision};
      if(a.floating===true)target.library.floating=true;
      for(const field of ["rw","bare","impactDelta"])
        if(a.source&&Number.isFinite(a[field]))target.library[field]=a[field];
      target.material=a.system||"";
      target.layers=a.system?[]:core.map(convert);
      if(item.kind!=="wall")target.finish=finish.map(convert);
      if(a.product){
        target.library.product=a.product;
        if(a.junctionValues)Object.assign(target.library,{
          junctionValues:a.junctionValues,junctionRevision:a.junctionRevision
        });
        target.bearing=item.bearing;
      }
    }
    const rooms=[],walls=[],contacts=[];
    const key=part=>JSON.stringify([id,floor,part]);
    function room(r,part,type,unit,access){
      if(!r?.points?.length||r.removed)return;
      // CAD owner ids such as E1 are local to the floor plan, not building-wide ids.
      const unitRef=unit&&f.units?.some(u=>!u.removed&&u.id===unit)?key("unit:"+unit):undefined;
      rooms.push({id:key(part),part,type,access,unitRef,name:r.name||type,unit:unit??"",points:r.points,holes:r.holes||[]});
    }
    const owners=new Set();
    (f.rooms||[]).forEach((r,j)=>{if(!r.removed)owners.add(r.owner);room(r,"space"+j,"Raum",r.owner)});
    (f.units||[]).forEach((u,j)=>{if(!owners.has(u.id))room(u,"room"+j,"Einheit",u.id)});
    (f.halls||[f.hall]).forEach((h,j)=>{
      if(!h)return;
      const name=h.name&&h.name!=="Flur"?h.name:"Gemeinschaftsflur"+(j?" "+(j+1):"");
      room({...h,name},j?"hall"+j:"hall","Flur","","hall");
    });
    // The full core footprint also includes lift shafts. The stair subregion is the
    // adjacent space at the SPZ wall and keeps the original VPPlan component id.
    (f.cores||[]).forEach((core,j)=>{
      if(core.removed||core.noStair)return;
      const points=core.stairs?.length?core.stairs:core.corners;
      if(points?.length>=3)room({points,name:"Treppenraum "+(core.name||core.id||j+1)},
        "stair"+j,"Treppenraum","","stair");
    });
    budget+=rooms.length+f.walls.length;
    if(budget>30000 || f.walls.length>1500 || rooms.length>900)throw Error("Modellgröße");
    for(const spec of vp.wallSpecs(f)){
      const {index,width,kind}=spec,w=f.walls[index],hatch=vp.hatchFor?.(plan,i,spec)??spec.hatch;
      if(w.rail||w.removed)continue;
      const offset=w.offset||0,top=Math.min(rise,offset+(w.height||rise));
      const {spans,checked}=vp.openingAudit(f,spec,i,rise,finish);
      contacts.push({spans,checks:checked.map(({part,reasons})=>({part,reasons}))});
      const openings=checked.map(({type,op,bottom,top})=>({type,kind:op.kind,
        system:op.acoustic_material_ref,a:op.a,b:op.b,bottom,top}));
      const material=w.acoustic_material_ref??f.options?.acousticSystems?.[kind+"_"+width]??w.thermal_material_ref??w.thermalMaterial??w.material_ref??w.material_id??w.material??
        (w.outside?f.options.wallMaterial:hatch==="spz"?undefined:f.options.innerMaterial);
      walls.push({id:key("wall"+index),part:"wall"+index,a:w.a,b:w.b,width,kind,hatch,offset,top,openings,
        ...(typeof w.bearing==="boolean"?{bearing:w.bearing}:{}),material:String(material??"").slice(0,120),
        layers:layers(w.thermalLayers??w.layers??(w.outside?f.options.wallLayers:hatch==="spz"?undefined:f.options.innerLayers))});
      bind(walls.at(-1),{kind:"wall",wallRole:kind,material:hatch,thickness:width,
        bearing:hatch==="drywall"?false:(w.bearing??(w.outside||width>=175)),
        thermalLayers:w.thermalLayers??w.layers??(w.outside?f.options.wallLayers:f.options.innerLayers),
        localSystem:w.acoustic_material_ref??f.options?.acousticSystems?.[kind+"_"+width]});
    }
    const below=vp.floor(plan,Math.max(0,i-1));
    const slab=vp.slabProfile(f,i>0,below),upper=i+1<count?vp.slabProfile(vp.floor(plan,i+1),true,f):vp.slabProfile(f,false);
    floors.push({id:floor,name:level?.name||floor,ref:id,building,level:i,origin:m.free_points_mm[0],
      base:base+heights[i],rise,finish,rooms,walls,contacts,slab,upper,buildingUse:f.options?.kind??plan.options?.kind,construction:f.options?.construction??plan.options?.construction,
      transform,finishSource:buildUp==null?"CAD-Vorgabe":"Aufbau",topFloor:i===count-1,
      cores:(f.cores||[]).filter(c=>!c.removed).map(c=>({id:c.id,stairs:!c.noStair,shafts:c.shafts?.length||0,system:c.acoustic_material_ref})),
      ...(i===count-1?{cap:{width:heights[i+1]-heights[i]-rise,material:level?.capMaterial??f.options?.capMaterial??"concrete",
        layers:layers(level?.capLayers??f.options?.capLayers),finish:[]}}:{}),
      plate:{width:i?heights[i]-heights[i-1]-rise:vp.foundationProfile(plan,m.storeys).plateMm,
        finishMm:finish,
        material:level?.acoustic_material_ref??level?.plateMaterial??f.options?.plateMaterial??"concrete",layers:layers(level?.plateLayers??f.options?.plateLayers),
        finish:layers(level?.floorLayers??f.options?.floorLayers)},
      ground:key("slab"),ceiling:i+1<count?JSON.stringify([id,levelIds[i+1],"slab"]):key("cap")});
    const {plate,cap}=floors.at(-1),type=i?"plate":"base";
    bind(plate,{kind:type,thickness:plate.width,finishMm:buildUp,material:"concrete",
      thermalLayers:level?.[type+"Layers"]??f.options?.[type+"Layers"],floorLayers:plate.finish,localSystem:level?.acoustic_material_ref});
    if(cap)bind(cap,{kind:"cap",thickness:cap.width,material:"concrete",thermalLayers:cap.layers,localSystem:level?.acoustic_material_ref});
  }
}
if(other)issues.push(other+" freie CAD-Körper ohne automatische Raumzuordnung. Anschlüsse separat prüfen.");
if(!floors.length)issues.push("Kein auswertbarer automatischer Grundriss mit Geschossen im gespeicherten CAD-Modell.");
process.stdout.write(JSON.stringify({floors,issues}));
}
