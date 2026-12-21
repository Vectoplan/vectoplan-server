// One calculation in project millimetres. XYZ here is plan X, plan Z, height
// above the support. No triangulated view data is written to the draft.
(function(api){
"use strict";
const move=(p,v,t=1)=>p.map((x,k)=>x+v[k]*t),sub=(p,q)=>move(p,q,-1);
const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0),unit=a=>a.map(x=>x/(Math.hypot(...a)||1));
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const normal=ps=>unit(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])));
const area=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p[0]*q[1]-p[1]*q[0]},0)/2;
function clip(poly,distance){
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],s=distance(a),t=distance(b);
    if(s>=0)out.push(a);
    if(s*t<0)out.push(move(a,sub(b,a),s/(s-t)));
  }
  return out;
}
function within(ps,ring){
  const k=Math.sign(area(ring));
  for(let i=0;i<ring.length&&ps.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    ps=clip(ps,p=>k*((p[1]-a[1])*(b[0]-a[0])-(p[0]-a[0])*(b[1]-a[1])));
  }
  return ps;
}
const wood="#bb8650",clay="#ad5233";
function assembly(result,cfg,support){
  const data=result.roof_build_up,structure=result.structure;
  if(!data?.top_faces?.length||!structure)return;
  const spec=support?.automatic;
  const opts=spec?.options?api.floor(spec,Math.max(0,(support.storeys?.count||1)-1)).options:null;
  const half=(opts?.wall||365)/2;
  const contour=cfg.ring,exterior=api.insetRing(contour,-half),interior=api.insetRing(contour,half);
  const blocks=[],skin=[],origin=contour[0];
  const add=(role,bottom,top,color,tileAxis)=>{
    if(bottom.length>=3&&top.length===bottom.length)blocks.push({role,bottom,top,color,tileAxis});
  };
  function member(m,role,color){
    const u=unit(sub(m.end_3d_mm,m.start_3d_mm)),n=unit(m.height_axis_3d),v=unit(cross(u,n));
    const {width,height}=m.section_mm,a=m.start_3d_mm,b=m.end_3d_mm;
    const ring=[move(a,v,width/2),move(b,v,width/2),move(b,v,-width/2),move(a,v,-width/2)];
    add(role,ring.map(p=>move(p,n,-height/2)),ring.map(p=>move(p,n,height/2)),color);
  }
  const spacing=result.normalized_request.parameters.roof_build_up.tile_batten.spacing_mm;
  const fields=result.geometry.faces.filter(f=>f.polygon_3d_mm.length>=3);
  const surfaces=new Map(data.top_faces.map(f=>[f.face_ref,f.outward_normal_3d]));
  const convex=exterior.every((a,i,r)=>{
    const b=r[(i+1)%r.length],c=r[(i+2)%r.length];
    return area([a,b,c])*Math.sign(area(r))>=-.1;
  });
  const insulated=data.layers.find(l=>l.role==="insulation");
  for(const field of fields){
    const ps=field.polygon_3d_mm,n=surfaces.get(field.face_ref)||normal(ps);
    if(n[2]<.01)continue;
    const fieldAt=(x,y)=>(ps[0][2]-((x-ps[0][0])*n[0]+(y-ps[0][1])*n[1])/n[2]);
    // Fill the real wall strip only. The verge still overhangs the facade.
    if(cfg.close??!!support?.automatic)for(let i=0;i<contour.length;i++){
      const j=(i+1)%contour.length;
      const wall=within([exterior[i],exterior[j],interior[j],interior[i]],ps);
      if(Math.abs(area(wall))<1)continue;
      const underside=Math.min(insulated?.bottom_offset_mm||0,-(structure.rafters?.[0]?.section_mm.height||0));
      const top=wall.map(([x,y])=>[x,y,Math.max(0,fieldAt(x,y)+underside/n[2])]);
      if(top.some(p=>p[2]>1))add("gable",wall.map(q=>[...q,0]),top,opts?.color||support?.preview_color||"#e5ddd0");
    }
    const base=ps.map(([x,y])=>[x,y,fieldAt(x,y)]);
    for(const layer of data.layers){
      const {role,bottom_offset_mm:lo,top_offset_mm:hi}=layer;
      if(hi<=lo||role==="counter_batten"||role==="tile_batten")continue;
      // Use vertical offsets at the ridge so both inclined skins meet.
      const slab=(r,d)=>r.map(([x,y,h])=>[x,y,h+d/n[2]]);
      if(role==="roof_tile"){
        const top=slab(base,hi);
        skin.push(top);
        // Lap courses with a shallow nose. Keep individual tiles out of the
        // picking mesh, even on very large residential complexes.
        const down=unit([n[0],n[1],0]),coords=base.map(p=>dot(p,down));
        const first=Math.min(...coords),last=Math.max(...coords);
        const count=Math.max(1,Math.min(150,Math.ceil((last-first)/(spacing*n[2])))),step=(last-first)/count;
        if(step<1){add(role,slab(base,lo),top,clay);continue}
        for(let i=0;i<count;i++){
          const start=first+step*i;
          const strip=clip(clip(base,p=>dot(p,down)-start+.0001),p=>start+step-dot(p,down)+.0001);
          if(Math.abs(area(strip))<1)continue;
          add(role,slab(strip,lo),slab(strip,hi).map(p=>move(p,[0,0,1],(dot(p,down)-start)/step*10)),i%2?"#af5535":clay,[-down[1],down[0],0]);
        }
      }else{
        const r=role==="insulation"&&convex?within(base,exterior):base;
        if(Math.abs(area(r))>1)add(role,slab(r,lo),slab(r,hi),role==="insulation"?"#d3b772":role==="underlay"?"#505960":"#ad845c");
      }
    }
  }
  for(const m of structure.rafters||[])member(m,"rafter",wood);
  for(const m of structure.purlins||[])member(m,"purlin","#a56b3c");
  for(const m of data.counter_battens||[])member(m,"counter_batten",wood);
  for(const m of data.tile_battens||[])member(m,"tile_batten",wood);
  for(const m of data.roof_caps||[])member(m,"ridge","#90442c");
  if(!skin.length||blocks.length>12000)return;
  return {blocks,skin,origin,structure,coverage:result.geometry.roof_coverage_polygon_mm,
    loadLayers:data.layers.map(({role,bottom_offset_mm,top_offset_mm})=>({
      role,mm:top_offset_mm-bottom_offset_mm
    }))};
}
api.roofSkin=(a,map)=>{
  const vertices=[],faces=[];
  for(const r of a.skin){
    const ids=r.map(p=>vertices.push(map(p))-1);
    // CAD uses X, height, Z.
    faces.push(area(r)>0?ids.reverse():ids);
  }
  return {vertices,faces};
};
api.roofGeometry=(T,a,map)=>{
  const xyz=[],colors=[],palette=new Map(),parts=[];
  const profiled=a.skin.reduce((sum,r)=>sum+Math.abs(area(r)),0)<320e6;
  for(const {color,role,bottom,top,tileAxis} of a.blocks){
    if(!palette.has(color))palette.set(color,new T.Color(color).toArray());
    const rgb=palette.get(color),low=bottom.map(map),high=top.map(map);
    const tri=(p,q,r)=>{
      for(const v of [p,q,r]){xyz.push(v[0]/1000,v[1]/1000,v[2]/1000);colors.push(...rgb)}
    };
    const start=xyz.length/3;
    for(let i=2;i<low.length;i++){
      tri(low[0],low[i],low[i-1]);
    }
    // The calculator supplies batten pitch and tile thickness. A shallow
    // side rebate at 250 mm cover width gives the courses their tile profile.
    // Split only the upper surface, within one batch and a bounded face budget.
    if(tileAxis&&profiled){
      const ps=high.map((p,i)=>[...p,dot(top[i],tileAxis)]);
      const xs=ps.map(p=>p[3]),first=Math.min(...xs),last=Math.max(...xs);
      const draw=(a,b,h,H)=>{
        const patch=clip(clip(ps,p=>p[3]-a),p=>b-p[3]);
        if(patch.length<3)return;
        for(const p of patch)p[1]+=h+(H-h)*(p[3]-a)/(b-a);
        for(let i=2;i<patch.length;i++)tri(patch[0],patch[i-1],patch[i]);
      };
      for(let x=Math.floor(first/250)*250;x<last;x+=250){
        draw(x,x+30,-4,9);draw(x+30,x+250,9,-4);
      }
    }else for(let i=2;i<high.length;i++)tri(high[0],high[i-1],high[i]);
    for(let i=0;i<low.length;i++){
      const j=(i+1)%low.length;
      tri(low[i],low[j],high[j]);tri(low[i],high[j],high[i]);
    }
    parts.push({role,start,end:xyz.length/3});
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();geo.userData.roofParts=parts;
  return geo;
};
// Coalesce identical roof requests. The cache is transient, bounded, and
// stores local coordinates, so moving a house never gives it a stale roof.
const cache=new Map();
api.roofLayers=async(cfg,support,url,signal)=>{
  if(!cfg?.ring?.length||cfg.type==="flat"||cfg.type==="fitted"||cfg.grade?.length||!(cfg.pitch>0))return;
  const origin=cfg.ring[0],ring=api.toLocal(cfg.ring,origin);
  const req={contract_version:"cad-roof-calculation-request/0.1",roof_type:cfg.type,footprint:{outer_ring_mm:ring},
    parameters:{pitch_deg:cfg.pitch,eaves_height_mm:0,ridge_direction:cfg.axis,roof_skin_thickness_mm:cfg.depth,
      overhang_mm:{default_mm:cfg.overhang}}};
  const key=JSON.stringify(req);
  try{
    if(!cache.has(key)){
      const job=fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:key,signal:AbortSignal.timeout(12000)})
        .then(async r=>{if(!r.ok)throw Error("Dachberechnung "+r.status);const data=await r.json();if(!data.ok)throw Error(data.message);return data});
      cache.set(key,job);
      if(cache.size>32)cache.delete(cache.keys().next().value);
    }
    const result=await cache.get(key);
    if(signal?.aborted)return;
    const a=assembly(result,{...cfg,ring},support);
    if(!a)return;
    const place=([x,y,h])=>[x+origin[0],y+origin[1],h];
    a.origin=origin;
    for(const b of a.blocks){b.top=b.top.map(place);b.bottom=b.bottom.map(place)}
    a.skin=a.skin.map(r=>r.map(place));
    return a;
  }catch(e){cache.delete(key);console.warn("Dachaufbau nicht verfügbar",e.message)}
};
api.roofAssembly=assembly;
})(globalThis.VPPlan);
