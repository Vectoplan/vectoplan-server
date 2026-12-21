// Common construction tools for CAD and WorldEdit. Coordinates in project mm.
(function(root){
"use strict";
const shapes={straight:"Gerade",straight_landing:"Zwischenpodest",quarter_turn:"Viertelwendung",l_landing:"L-Podest",
 half_turn:"Halbwendung",u_shaped:"U-Podest",three_u:"U · drei Läufe",spiral:"Spindel",
 split_t:"T · teilen",merge_t:"T · vereinen",split_e:"E · teilen",merge_e:"E · vereinen"};
const styles={solid:"Block",stringer:"Wangen",closed_stringer:"Wangen geschlossen",saddle:"Aufgesattelt",closed_saddle:"Mit Setzstufe",folded:"Faltwerk",glass:"Glas"};
function picture(id,layout){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("aria-hidden","true");
  svg.setAttribute("width","24");svg.setAttribute("height","24");
  if(styles[id]){
    svg.setAttribute("viewBox","0 0 75 58");
    const glass=id==="glass",closed=id==="solid"||id==="folded"||id.startsWith("closed");
    const bar=x=>'<path d="M'+x+' 41l20-31 6 3-20 32z" fill="#db8657"/>';
    const side=id.includes("stringer");
    if(side)svg.innerHTML=bar(6);
    if(id.includes("saddle")||glass)svg.innerHTML=bar(14)+bar(35);
    for(let i=2;i>=0;i--){
      svg.innerHTML+='<g transform="translate('+ (9+i*7)+' '+ (40-i*13)+')"><path d="M0 0l11-8 39 5-11 8z" fill="'+(glass?"#a5e5f7":"#d1dce9")+'" stroke="#425d76"/><path d="M0 0l39 5v'+(closed?12:3)+'l-39-5z" fill="#71879c"/></g>';
    }
    if(side)svg.innerHTML+=bar(48);
    return svg;
  }
  const {slabs}=layout([[-30,-30],[30,-30],[30,30],[-30,30]],{stairType:id,widthMm:1000,treadCount:15,heightMm:2645,strideMm:630,startSide:"bottom",endSide:"right",direction:"up"});
  const ps=slabs.flatMap(s=>s.ring),xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
  svg.setAttribute("viewBox",[x-.13,y-.13,Math.max(...xs)-x+.26,Math.max(...ys)-y+.26].join(" "));
  svg.innerHTML=slabs.map(s=>'<polygon points="'+s.ring.join(" ")+'" fill="hsl(207,55%,'+(99-s.top*16)+'%)" stroke="#264b75" stroke-width=".046"/>').join("");
  for(const s of slabs)if(s.top<.2)svg.innerHTML+='<circle cx="'+s.ring.reduce((a,p)=>a+p[0]/4,0)+'" cy="'+s.ring.reduce((a,p)=>a+p[1]/4,0)+'" r=".115" fill="#eb762f"/>';
  return svg;
}
function stairs(select,layout){
  const wrap=document.createElement("section"),label=select.closest("label");
  wrap.className="vp-stairs";label.hidden=true;label.style.display="none";label.after(wrap);
  const old=select.value;
  select.replaceChildren(...Object.entries(shapes).map(([v,n])=>new Option(n,v)));
  select.value=old||"straight";
  let construction="solid";
  for(const [title,entries] of [["Treppenlauf",shapes],["Bauart",styles]]){
    const header=document.createElement("strong"),grid=document.createElement("div");
    header.textContent=title;wrap.append(header,grid);
    for(const [id,name] of Object.entries(entries)){
      const b=document.createElement("button");
      b.type="button";b.title=name;b.ariaLabel=name;b.dataset.choice=id;
      b.append(picture(id,layout));
      b.onclick=()=>{if(shapes[id])select.value=id;else construction=id;sync(construction);select.dispatchEvent(new Event("change",{bubbles:true}))};
      grid.append(b);
    }
  }
  function sync(style="solid"){
    construction=style;
    for(const btn of wrap.querySelectorAll("button"))btn.setAttribute("aria-pressed",String([select.value,style].includes(btn.dataset.choice)));
    const [a,b]=wrap.querySelectorAll("strong");a.textContent="Lauf · "+shapes[select.value];b.textContent="Bauart · "+(styles[style]||styles.solid);
  }
  sync();
  return {sync,value:()=>construction};
}
function finish(f){
  return f?.floorBuildUpMm??(f?.elevationMm<0?150:f?.elevationMm>0?160:170);
}
// Unproject each fragment onto the working plane. Derivatives keep the grid legible at grazing angles.
function grid(T){
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const mat=new T.MeshStandardMaterial({transparent:true,opacity:.38,depthWrite:false,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=`
      varying vec3 vStart,vEnd;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        mat4 inv=inverse(projectionMatrix*modelViewMatrix);
        vec4 a=inv*vec4(position.xy,-1.,1.);
        vec4 b=inv*vec4(position.xy,1.,1.);
        vStart=a.xyz/a.w;vEnd=b.xyz/b.w;
      }`;
    shader.fragmentShader=`
      uniform float opacity;
      varying vec3 vStart,vEnd;
      uniform mat4 projectionMatrix,modelViewMatrix;
      float gridLine(vec2 p){
        vec2 d=max(fwidth(p),vec2(.0001));
        vec2 a=abs(fract(p-.5)-.5)/d;
        return (1.-min(1.,min(a.x,a.y)))*(1.-smoothstep(.15,.55,max(d.x,d.y)));
      }
      void main(){
        vec3 ray=vEnd-vStart;
        if(abs(ray.y)<.00001)discard;
        float t=-vStart.y/ray.y;
        vec3 p=vStart+t*ray;
        float a=max(gridLine(p.xz)*.62,max(gridLine(p.xz*.1),gridLine(p.xz*.01)));
        if(t<0.||t>1.||a<.002)discard;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_FragDepth=.5+.5*clip.z/clip.w;
        gl_FragColor=vec4(.43,.56,.69,a*opacity);
      }`;
  };
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;mesh.raycast=()=>{};mesh.renderOrder=-2;
  return mesh;
}
const names={line:"Linie",line3d:"3D-Linie",guide:"Hilfslinie",circle:"Kreis",ellipse:"Ellipse",rect:"Rechteck"};
const glyphs={line:"M4 20L20 4",line3d:"M4 18L18 3M4 18L20 21V4Z",guide:"M2 19L6 15M8 13L13 8M15 6L20 1",circle:"M3 12a9 9 0 1 1 18 0a9 9 0 1 1-18 0",ellipse:"M2 12a10 6 0 1 1 20 0a10 6 0 1 1-20 0",rect:"M3 5H21V19H3Z"};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function measure(m){
  const [a,b]=m.path;
  return {lengthM:Math.round(dist(a,b))/1000,widthM:m.depth/1000,
    angle:Math.round(Math.atan2(b[1]-a[1],b[0]-a[0])*18000/Math.PI)/100};
}
function resize(m,length,width,degrees){
  const [a,b]=m.path,c=a.map((v,k)=>(v+b[k])/2),t=degrees*Math.PI/180;
  const u=[Math.cos(t),Math.sin(t)],n=[-u[1],u[0]];
  const path=[-1,1].map(s=>c.map((v,k)=>Math.round(v+s*u[k]*length*500)));
  const depth=Math.round(width*1000),corner=(i,s)=>path[i].map((v,k)=>Math.round(v+s*n[k]*depth/2));
  return {path,depth,ring:[corner(1,-1),corner(1,1),corner(0,1),corner(0,-1)]};
}
function segmentHit(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
  return dist(p,[a[0]+t*dx,a[1]+t*dy]);
}
function contains(ps,[x,y]){
  let odd=false;
  for(let i=0,j=ps.length-1;i<ps.length;j=i++){
    const [u,v]=ps[i],[a,b]=ps[j];
    if((v>y)!==(b>y)&&x<u+(y-v)*(a-u)/(b-v))odd=!odd;
  }
  return odd;
}
function simple(ps,closed=true){
  if(ps.length<(closed?3:2))return false;
  const sides=closed?[...ps,ps[0]]:ps;
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
  for(let i=1;i<sides.length;i++){
    const a=sides[i-1],b=sides[i];
    if(dist(a,b)<1)return false;
    for(let j=i+2;j<sides.length;j++){
      if(closed&&i===1&&j===sides.length-1)continue;
      const c=sides[j-1],d=sides[j];
      if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||
          Math.min(segmentHit(c,a,b),segmentHit(d,a,b),segmentHit(a,c,d),segmentHit(b,c,d))<.01)return false;
    }
  }
  return !closed||Math.abs(ps.reduce((s,p,i)=>s+cross([0,0],p,sides[i+1]),0))>1;
}
const rowName=r=>({district:"Quartiersfläche",alignment:"Straßenlinie",parcel:"Grundstück"})[r.type]||names[r.type];
function withRing(row,ring){return {...row,ring,a:[...ring[0],0],b:[...ring[1],0]}}
// Shared corners of neighbouring lots belong to one subdivision. Unrelated sketches
// and buildings stay independent, even when coordinates happen to coincide.
function changeLine(rows,row,insert=-1){
  const before=rows.find(v=>v.id===row.id);
  if(!before)throw Error("Zeichnung wurde inzwischen geändert.");
  const family=row.type==="parcel"&&row.id.match(/^lot-[^-]+-/)?.[0];
  const moves=new Map();
  if(family)before.ring.forEach((v,i)=>{
    const dest=row.ring[insert>=0&&i>=insert?i+1:i];
    if(dist(v,dest)>0)moves.set(String(v),dest);
  });
  return rows.map(v=>{
    if(v.id===row.id)return row;
    if(!family||v.storey!==row.storey||v.type!=="parcel"||!v.id.startsWith(family))return v;
    const ring=[];
    for(const [i,p] of v.ring.entries()){
      ring.push(moves.get(String(p))||p);
      if(insert>0){
        const a=before.ring[insert-1],b=before.ring[insert%before.ring.length],q=v.ring[(i+1)%v.ring.length];
        if((!dist(a,p)&&!dist(b,q))||(!dist(a,q)&&!dist(b,p)))ring.push(row.ring[insert]);
      }
    }
    if(ring.length===v.ring.length&&ring.every((p,i)=>p===v.ring[i]))return v;
    if(ring.length>256||!simple(ring))throw Error("Die Änderung würde ein Nachbargrundstück ungültig machen.");
    return withRing(v,ring);
  });
}
function valid(r){
  return typeof r?.id==="string"&&typeof r.storey==="string"&&(Object.hasOwn(names,r.type)||["district","alignment","parcel"].includes(r.type)&&Array.isArray(r.ring)&&r.ring.length>=(r.type==="alignment"?2:3)&&r.ring.length<=256&&r.ring.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=1e9)))&&[r.a,r.b].every(p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9));
}
function path({type,a,b,ring}){
  if(ring)return (type==="alignment"?ring:[...ring,ring[0]]).map(p=>[...p,0]);
  const [x,y,z]=a,dx=b[0]-x,dy=b[1]-y;
  if(type==="rect")return [a,[b[0],y,z],b,[x,b[1],z],a];
  if(type==="circle"||type==="ellipse"){
    const u=type==="circle"?dist(a,b):dx,v=type==="circle"?u:dy;
    return Array.from({length:97},(_,i)=>[x+u*Math.cos(i*Math.PI/48),y+v*Math.sin(i*Math.PI/48),z]);
  }
  if(type==="guide"){
    const t=2e6/Math.max(1,dist(a,b));
    return [[x-dx*t,y-dy*t,z],[b[0]+dx*t,b[1]+dy*t,z]];
  }
  return [a,b];
}
function snap(rows,point,tol=125,{details=false}={}){
  let best=null,near=tol,edge=null,gap=tol;
  const guides=[];
  function test(p){const d=dist(point,p);if(d<=near){best=p.slice(0,2);near=d}}
  for(const r of rows){
    if(!valid(r))continue;
    const {a,b,type}=r;
    if(r.ring){r.ring.forEach(test);continue}
    test(a);
    if(type==="ellipse"||type==="circle"){
      const ring=path(r);
      for(let j=0;j<96;j+=24)test(ring[j]);
      continue;
    }
    test(b);
    if(type==="rect"){test([a[0],b[1]]);test([b[0],a[1]])}
    test([(a[0]+b[0])/2,(a[1]+b[1])/2]);
    if(type!=="guide")continue;
    const x=b[0]-a[0],y=b[1]-a[1],t=((point[0]-a[0])*x+(point[1]-a[1])*y)/(x*x+y*y);
    const p=[a[0]+x*t,a[1]+y*t],d=dist(p,point);
    if(d>tol)continue;
    if(d<gap){edge=p;gap=d}
    for(const [q,u,v] of guides){
      const cross=x*v-y*u;if(Math.abs(cross)<.00001)continue;
      const s=((q[0]-a[0])*v-(q[1]-a[1])*u)/cross;test([a[0]+x*s,a[1]+y*s]);
    }
    if(guides.length<64)guides.push([a,x,y]);
  }
  if(!details)return best||edge;
  // A projection moves with the mouse. Only a fixed location can anchor
  // a new pair of tracking guides in the plan editor.
  return best?{point:best,kind:"draft-vertex"}:edge?{point:edge,kind:"guide"}:null;
}
const zoneColors={green:"#a4bf94",garage:"#a89c8a",parking:"#96aab9",drive:"#657482",ramp:"#be8751",underground:"#5268ac"};
function zones(row){
  return Array.isArray(row.study?.zones)?row.study.zones:[];
}
function drawZones(T,group,row,point){
  const packed=new Map();
  for(const z of zones(row)){
    if(!Object.hasOwn(zoneColors,z.type)||!Array.isArray(z.ring)||z.ring.length<3)continue;
    const c=zoneColors[z.type],green=z.type==="green",ramp=z.type==="ramp",garage=z.type==="garage",tg=z.type==="underground";
    const at=(p,h)=>point([...p,h],row.storey);
    const y=green?0:garage?2420:tg?-1000*row.study.rules.drop:12;
    const paths=[z.ring,...(z.holes||[])];
    const vectors=paths.map(ps=>ps.map(p=>new T.Vector2(p[0],p[1])));
    const vertices=paths.flat().map((p,i)=>at(p,ramp&&i>=2?-1000*row.study.rules.drop:y));
    if(!packed.has(c))packed.set(c,[]);
    const faces=packed.get(c);
    for(const [a,b,d] of T.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1)))faces.push(...vertices[a],...vertices[b],...vertices[d]);
    if(garage||ramp||z.type==="parking"){
      for(let j=0;j<z.ring.length;j++){
        const k=(j+1)%z.ring.length,a=vertices[j],b=vertices[k];
        if(garage||ramp){
          const h=ramp?310:0,u=at(z.ring[j],h),v=at(z.ring[k],h);
          if(!ramp||j%2)faces.push(...a,...u,...v,...a,...v,...b);
        }
        if(garage&&j===0){
          // First edge faces the common driveway.
          const door=(x,h,offset)=>at(z.ring[0].map((v,i)=>v+(z.ring[1][i]-v)*x+(v-z.ring[3][i])*offset),h);
          for(const [lo,hi,tone] of [[15,2200,"#60707d"],[820,865,"#afb9bc"],[2170,2220,"#435260"]]){
            const d=lo===15 ? .003 : .005;
            const u=door(.055,lo,d),v=door(.945,lo,d),s=door(.055,hi,d),t=door(.945,hi,d);
            if(!packed.has(tone))packed.set(tone,[]);
            packed.get(tone).push(...u,...s,...t,...u,...t,...v);
          }
        }else if(!garage){
          if(!packed.has("#f8f6df"))packed.set("#f8f6df",[]);
          const mid=z.ring.reduce((v,p)=>v.map((x,k)=>x+p[k]/z.ring.length),[0,0]);
          const inner=p=>at(p.map((x,i)=>x+(mid[i]-x)*.034),22);
          const u=at(z.ring[j],22),v=at(z.ring[k],22),s=inner(z.ring[j]),t=inner(z.ring[k]);
          packed.get("#f8f6df").push(...u,...s,...t,...u,...t,...v);
        }
      }
    }
  }
  for(const [color,data] of packed){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(data,3));geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.92}));
    mesh.raycast=()=>{};mesh.userData.siteZone=true;group.add(mesh);
  }
}
function renderThree(T,group,rows,point){
  const lines=[],guides=[],parcels=[];
  for(const r of rows){
    if(!valid(r))continue;
    if(r.study)drawZones(T,group,r,point);
    const pts=path(r).map(p=>point(p,r.storey)),arr=r.type==="guide"?guides:r.ring?parcels:lines;
    for(let i=1;i<pts.length;i++)arr.push(...pts[i-1],...pts[i]);
  }
  for(const data of [lines,guides,parcels])if(data.length){
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(data,3));
    const mesh=new T.LineSegments(g,new T.LineBasicMaterial({color:data===guides?0xef6726:data===parcels?0x248278:0x165bd5,transparent:true,opacity:.94,depthWrite:false,depthTest:data===parcels}));
    mesh.raycast=()=>{};mesh.renderOrder=8;group.add(mesh);
  }
}
// A site proposal is saved as ordinary line-brush bodies. Parcel sketches stay
// independent of the authoritative project boundary from OpenLayer.
function siteBodies(rows,kind,count,rise,rules={}){
  return rows.map(({path,depth,ring},i)=>{
    const house=kind==="house",center_mm=[0,1].map(k=>(path[0][k]+path[1][k])/2);
    const base={design:"box",width_mm:2000,depth_mm:2000,center_mm,radius_mm:0,turn_deg:0,sides:64,
      shear_x_mm:0,shear_z_mm:0,twist_deg:0,top_pct:100,slope_mm:0,material_ref:"concrete"};
    const body={...base,path_mm:path,path_width_mm:depth,free_points_mm:ring,preview_base_mm:0,role:"building",
      label:(house?"Haus ":"Wohnanlage ")+(i+1),building_outline:true,height_mm:count*(rise+200),preview_color:house?"#e6dbc9":"#c5d3d5",
      storeys:{count,rise,kind:"residential"}};

    const pitch=rules.pitch??30,overhang=Math.round(1000*(rules.overhang??.5));
    const bearing=Math.round(overhang*Math.tan(pitch*Math.PI/180));
    const h=200+bearing+Math.round(depth*.5*Math.tan(pitch*Math.PI/180));
    const axis=path[1].map((x,k)=>(x-path[0][k])/dist(...path));
    const extended=path.map((p,i)=>p.map((x,k)=>Math.round(x+axis[k]*overhang*(i?1:-1))));
    const eaves=ring.map((p,i)=>p.map((x,k)=>{
      const end=i<2?1:0;return Math.round(x+extended[end][k]-path[end][k]+(x-path[end][k])*2*overhang/depth);
    }));
    const vertices=[...eaves.map(([x,z])=>[x,0,z]),...eaves.map(([x,z])=>[x,200,z]),
      ...[1,0].map(i=>[extended[i][0],h,extended[i][1]])];
    const faces=[[0,1,2,3],[1,0,4,8,5],[2,1,5,6],[3,2,6,9,7],[0,3,7,4],[4,7,9,8],[5,8,9,6]];
    const roof={...base,height_mm:h,role:"roof",label:"Satteldach",preview_base_mm:count*(rise+200)-bearing,
      preview_color:"#b7644a",mesh_mm:{vertices,faces},roof_config:{type:"gable",axis:"auto",ring,pitch,depth:200,
        overhang,bearing_mm:bearing,close:true}};
    return {body,roof,kind};
  });
}
const finishFloor=finish;
// A shared token links one study to its parcels and independently editable
// building bodies. Imported older models used separate timestamps. Only match
// their generated footprints where a garden cut-out identifies the same house.
function siteToken(row){return row?.id?.match(/^outline-(q[a-z0-9]{11,32})$/)?.[1]}
function siteLots(site,rows){
  const key=siteToken(site);
  return rows.filter(r=>{
    if(r.type!=="parcel"||r.storey!==site.storey)return false;
    if(key)return r.id.startsWith("lot-"+key+"-");
    if(!/^lot-[a-z0-9]{7,10}-\d+$/.test(r.id))return false;
    const rings=site.type==="district"?[site.ring]:site.study.zones.filter(z=>z.type==="green").map(z=>z.ring);
    return r.ring.every(p=>rings.some(ring=>contains(ring,p)||ring.some((a,i)=>segmentHit(p,a,ring[(i+1)%ring.length])<3)));
  });
}
function siteMembers(site,copies){
  const key=siteToken(site),ids=new Set();
  const holes=key?[]:site.study.zones.flatMap(z=>z.holes||[]);
  for(const {primitive:p} of copies){
    const m=p.metadata,id=p.primitive_ref;
    if(m?.role!=="building")continue;
    if(key?id.startsWith("design_"+key+"_"):m.storey_id===site.storey&&m.path_mm?.length===2&&
       /^(Haus|Wohnanlage) \d+$/.test(m.label)&&m.free_points_mm?.length===4&&
       holes.some(r=>r.length===4&&m.free_points_mm.every(a=>r.some(b=>dist(a,b)<240))))ids.add(id);
  }
  for(const {primitive:p} of copies){
    const m=p.metadata;
    if(m?.role==="roof"&&m.roof_link?.length&&m.roof_link.every(link=>ids.has(link.id)))ids.add(p.primitive_ref);
  }
  return ids;
}
function removeStudy(state,site){
  const lines=new Set([site,...siteLots(site,state.linework)]);
  state.linework=state.linework.filter(row=>!lines.has(row));
  for(const id of siteMembers(site,state.localCopies))state.hiddenElementRefs.add(id);
}
function removeEmptySites(state,removed){
  for(const site of state.linework||[]){
    if(!site.study)continue;
    const ids=[...siteMembers(site,state.localCopies)];
    if(ids.some(id=>removed.has(id))&&ids.every(id=>state.hiddenElementRefs.has(id)))removeStudy(state,site);
  }
}
function neighbourhood({opt,panel,overlay,getLevel,project,signal,close}){
  const area=document.createElement("section");
  area.className="vp-site";area.hidden=true;
  area.innerHTML='<div class="vp-site-modes"><button type="button" data-route="area">Fläche</button><button type="button" data-route="road">Straßenlinie</button></div>'+
    '<label>Bebauung<select data-use><option value="house">Einzelhäuser</option><option value="complex">Wohnanlagen</option></select></label>'+
    '<div class="vp-levels"><label>Geschosse<input data-count type="number" placeholder="–" min="1" max="30" title="Eigene Geschosszahl eingeben"></label><label title="Größte passende Geschosszahl für die Variante"><input data-auto type="checkbox" checked>Auto</label></div>'+
    '<label data-road hidden>Seite<select data-side><option value="both">Beidseitig</option><option value="left">Links</option><option value="right">Rechts</option></select></label>'+
    '<label data-road hidden>Straßenbreite · m<input data-aisle type="number" min="2" max="40" value="7" step="0.5"></label>'+
    '<label title="Leer lassen für automatische Belegung. Bei Teilung entsteht je Gebäude ein Grundstück.">Gebäude<input data-target type="number" placeholder="Auto" min="1" max="80"></label>'+
    '<label>Grundstücke teilen<input data-divide type="checkbox" checked></label>'+
    '<label data-parcel hidden>Ganze Grenze übernehmen<input data-whole type="checkbox"></label>'+
    '<label data-structure hidden>Bauweise<select data-form><option value="auto">Automatisch</option><option value="open">Offen · bis 50 m</option><option value="joined">Zusammenhängend</option></select></label>'+
    '<label title="Planungswert je Wohnung. Örtliche Satzung prüfen.">Stellplätze<select data-parking><option value="standard">GaStellV · 2 je WE</option><option value="bound" title="Mietwohnungen mit Bindung nach BayWoFG">BayWoFG · 0,5 je WE</option><option value="custom">Eigener Wert</option></select></label>'+
    '<label data-garage-row>Tiefgarage<select data-garage><option value="auto">Automatisch</option><option value="off">Nein</option><option value="prefer">Ja · unterirdisch</option></select></label>'+
    '<label data-layout-row>Anordnung<select data-layout><option value="row">Reihe</option><option value="court">Parkhof · zwei Reihen</option></select></label>'+
    '<label>Abstandsflächen<input data-setbacks type="checkbox" checked></label>'+
    '<small data-replace hidden>Neu generieren ersetzt auch Einzeländerungen an den Quartiersgebäuden.</small>'+
    '<label data-custom hidden>Plätze je Wohnung<input data-rate type="number" min="0" max="6" step="any" value="1"></label>'+
    '<div class="vp-site-modes"><button type="button" data-undo>Zurück</button><button type="button" data-reset>Neu zeichnen</button></div>'+
    '<div class="vp-site-modes"><button type="button" data-end>Abschließen · Esc</button><button type="button" data-outline>Nur Umriss</button></div>'+
    '<output aria-live="polite"></output><div class="vp-site-options"></div><button type="button" data-build disabled>Erstellen</button>';
  panel.append(area);
  const el=s=>area.querySelector(s),field=s=>el("[data-"+s+"]"),status=el("output"),tabs=el(".vp-site-options");
  let pts=[],mode="area",rows=[],selected=0,job=0,timer,request,saving=false,surface;
  let finished=false,drag=null,sketch=null,preference=null;
  let original=null;
  const variant=()=>rows[selected]?.buildings;
  const minimum=()=>mode==="area"?3:2;
  const boundary=()=>withRing({type:mode==="area"?"district":"alignment",storey:getLevel(),id:"outline-"+Date.now().toString(36)},pts);
  let context,query;
  async function send(body,signal){
    const res=await fetch(opt.planUrl,{method:"POST",headers:{"Content-Type":"application/json"},signal,body:JSON.stringify(body)});
    const data=await res.json();
    if(!data.ok)throw Error(data.message||"Berechnung fehlgeschlagen.");
    return data;
  }
  function details(v,node){
    node.replaceChildren();
    const m=v?.metrics,r=v?.rules;
    if(!m||!r)return;
    const fmt=n=>n==null?"–":n.toLocaleString("de-DE",{maximumFractionDigits:2});
    const add=(a,b)=>{const label=document.createElement("span"),value=document.createElement("b");
      label.textContent=a;value.textContent=b;node.append(label,value)};
    add("Entwurfsstand · "+r.area,fmt(m.area)+" m²");
    add("GRZ I / II",fmt(m.grz)+" / "+fmt(m.grz2));
    add("GFZ / BMZ",fmt(m.gfz)+" / "+fmt(m.bmz));
    add("Grünfläche",fmt(m.green)+" m²");
    add("Traufe / First",fmt(m.wall)+" / "+fmt(m.ridge)+" m");
    add("H / Grenzabstand",fmt(m.H)+" / "+fmt(m.clearance)+" m");
    if(m.required){
      add("Parken · "+(m.estimated?"ca. ":"")+m.required+" Plätze","Außen "+m.parking+" · Garage "+m.garage);
      add("Tiefgarage",m.underground+" Plätze");
      add("Straßenbezug",({drawn:"Straßenlinie",wfs:"GeoServer",boundary:"Grenze · Ersatz"})[m.street]);
      if(m.missing){add("Noch offen",m.missing+" Plätze");node.lastChild.className="vp-shortage"}
    }
  }
  function projectLocation(){
    const o=context?.origin,a=context?.anchor;
    if(!o||!a)return;
    const [east,north]=context.metresPerDegree||[111320*Math.cos(o.latitude*Math.PI/180),111132];
    return [o.longitude+(pts[0][0]-a[0])/(1000*east),o.latitude+(pts[0][1]-a[1])/(1000*north)];
  }
  function projectZones(v){
    const shift=ring=>ring.map(p=>p.map((x,k)=>x+pts[0][k]));
    return (v.zones||[]).map(z=>({...z,ring:shift(z.ring),holes:(z.holes||[]).map(shift)}));
  }
  function boundaryHit(xy,target){
    if(mode!=="area"||finished)return;
    let hit,near=8;
    for(const ring of context?.rings||[]){
      const ps=ring.map(p=>project([...p,0],target));
      ps.forEach((v,i)=>{
        const k=(i+1)%ps.length;
        if(dist(v,ps[k])<.1)return;
        const d=segmentHit(xy,v,ps[k]);
        if(d<=near){near=d;hit=[ring[i],ring[k],ring]}
      });
    }
    return hit;
  }
  function useEdge([from,to,ring]){
    let a=from.map(Math.round),b=to.map(Math.round);
    if(field("whole").checked){
      if(ring.length>129){status.textContent="Maximal 128 Punkte. Einzelne Kanten übernehmen.";return}
      pts=ring.map(p=>p.map(Math.round));if(dist(pts[0],pts.at(-1))<2)pts.pop();
      finished=true;update();return;
    }
    if(!pts.length)pts=[a,b];
    else{
      if(dist(pts.at(-1),b)<2||dist(pts[0],a)<2)[a,b]=[b,a];
      if(dist(pts.at(-1),a)<2){
        if(dist(pts[0],b)<2){if(pts.length>2)finish();return}
        if(pts.length<128&&!pts.some(v=>dist(v,b)<2))pts.push(b);
      }else if(dist(pts[0],b)<2){
        if(pts.length<128&&!pts.some(v=>dist(v,a)<2))pts.unshift(a);
      }else{status.textContent="Angrenzende Kante wählen oder mit Umschalt einen freien Punkt setzen.";return}
    }
    update();
  }
  function finish(){
    if(saving)return;
    if(pts.length<minimum()||finished){close();return}
    finished=true;drag=null;field("end").textContent="Weiterzeichnen";paint();
  }
  field("end").onclick=()=>{if(finished){finished=false;field("end").textContent="Abschließen · Esc";paint()}else finish()};
  field("outline").onclick=async()=>{
    if(saving||opt.locked())return;
    if(original){
      saving=true;
      try{
        await opt.createSite({storey:original.storey,buildings:[],parcels:[],outline:original,sketch:original.id,remove:true});
        close();
      }catch(e){status.textContent=e.message}
      finally{saving=false}
      return;
    }
    if(!simple(pts,mode==="area")){status.textContent="Kontur ohne Kreuzungen zeichnen.";return}
    saving=true;
    try{
      const row={...boundary(),id:sketch||"sketch-"+Date.now().toString(36)};
      await opt.save({linework:sketch?changeLine(opt.rows(),row):[...opt.rows(),row]});close();
    }
    catch(e){status.textContent=e.message}
    finally{saving=false}
  };
  function paint(cursor){
    if(area.hidden||!surface)return;
    const projectAll=ps=>ps.map(p=>project([...p,0],surface)).join(" ");
    const tag=(ps,fill,stroke,closed=true)=>'<'+(closed?'polygon':'polyline')+' fill="'+fill+'" stroke="'+stroke+'" stroke-width="1.7" points="'+projectAll(ps)+'"/>';
    const line=cursor&&!finished&&!drag?[...pts,cursor]:pts;
    overlay.innerHTML=(line.length>1?tag(line,mode==="area"?(original?"#ecf5ff":"#4c94ff18"):"none","#2269cf",mode==="area"):"")+
      (rows[selected]?.zones||[]).filter(z=>z.type!=="green").map(z=>z.type==="underground"?
        '<polygon fill="#516cb30a" stroke="#516cb3" stroke-dasharray="6 4" points="'+projectAll(z.ring)+'"/>':tag(z.ring,zoneColors[z.type]+"ad",zoneColors[z.type])).join("")+
      (field("setbacks").checked?variant()||[]:[]).filter(b=>b.setback).map(b=>
        '<path fill="#f3a32230" fill-rule="evenodd" stroke="#b8690e" stroke-dasharray="5 3" d="M'+projectAll(b.setback)+'Z M'+projectAll(b.ring)+'Z"/>').join("")+
      (variant()||[]).map(b=>(b.lot.length?tag(b.lot,"#8ac3a127","#3e926d"):"")+tag(b.ring,"#327ed994","#114a98")+tag(b.path,"none","#fff",false)).join("")+
      pts.map(p=>{const [x,y]=project([...p,0],surface);return '<circle cx="'+x+'" cy="'+y+'" r="4" fill="white" stroke="#2269cf" stroke-width="2"/>'}).join("");
    if(!overlay.isConnected)document.body.append(overlay);
  }
  function choose(i){
    selected=i;
    const m=rows[i].metrics;
    if(field("auto").checked)field("count").value=m.floors;
    for(const [j,b] of [...tabs.children].entries())b.setAttribute("aria-pressed",String(i===j));
    field("build").disabled=!variant();
    const units=m.units+(m.units===1?" Wohnung":" Wohnungen"),spaces=m.required-m.missing;
    status.textContent=units+" · "+spaces+(spaces===1?" Stellplatz":" Stellplätze");
    if(m.missing){
      const warning=document.createElement("strong");
      warning.className="vp-shortage";warning.textContent=" · "+m.missing+" fehlen";status.append(warning);
    }
    if(m.underground)status.append(" · "+m.underground+" TG");
    if(field("setbacks").checked&&m.clearance){
      const offset=document.createElement("span");
      offset.className="vp-site-distance";
      offset.textContent="Abstand "+m.clearance.toFixed(2).replace(".",",")+" m";
      status.append(offset);
    }
    status.title=m.garage+" Garagen · "+m.parking+" im Freien · "+m.underground+" in der Tiefgarage";
    paint();
  }
  function clear(){
    job++;clearTimeout(timer);request?.abort();tabs.replaceChildren();rows=[];field("build").disabled=true;
  }
  function update(){
    clear();paint();
    field("structure").hidden=mode!=="area"||field("use").value!=="complex"||field("divide").checked;
    const houses=field("use").value==="house";
    field("garage-row").hidden=houses;
    field("layout-row").hidden=houses||field("garage").value==="prefer";
    field("replace").hidden=!original;
    field("outline").textContent=original?"Quartier löschen":"Nur Umriss";
    field("build").textContent=original?"Neu generieren":"Erstellen";
    for(const btn of area.querySelectorAll("[data-route]"))btn.disabled=!!sketch&&btn.dataset.route!==mode;
    field("custom").hidden=field("parking").value!=="custom";
    if(field("auto").checked)field("count").value="";
    const id=job,min=mode==="area"?3:2;
    field("undo").disabled=!pts.length;
    field("end").disabled=pts.length<min;
    field("outline").disabled=!original&&pts.length<min;
    if(pts.length<min)finished=false;
    field("end").textContent=finished?"Weiterzeichnen":"Abschließen · Esc";
    if(pts.length<min){status.textContent=mode==="area"?"Mindestens drei Eckpunkte setzen.":"Straßenachse mit mindestens zwei Punkten zeichnen.";return}
    if([...area.querySelectorAll("input[type=number]")].some(n=>!n.closest("[hidden]")&&!(n===field("count")&&field("auto").checked)&&((!n.value&&n!==field("target"))||!n.checkValidity()))){status.textContent="Maße und Geschosse prüfen.";return}
    status.textContent="Varianten werden berechnet …";
    timer=setTimeout(async()=>{
      request=new AbortController();
      try{
        const q={schema:"vp-site/1",mode,count:+field("count").value,rise:Math.round(opt.floors().find(s=>s.id===getLevel())?.heightMm||2770),
          location:projectLocation(),metresPerDegree:context?.metresPerDegree,rules:{...original?.study?.rules,parkingMode:field("parking").value,...(field("custom").hidden?{}:{parking:+field("rate").value})},kind:field("use").value,divide:field("divide").checked,side:field("side").value,
          buildingCount:field("target").value?+field("target").value:null,
          garageMode:houses?"off":field("garage").value,parkingLayout:houses?"row":field("layout").value,
          autoFloors:field("auto").checked,form:field("structure").hidden?"auto":field("form").value,aisle:+field("aisle").value,points:pts.map(p=>p.map((x,k)=>x-pts[0][k]))};
        query=q;const data=await send(q,request.signal);
        if(id!==job)return;
        if(!data.ok||!data.variants?.length)throw Error(data.message||"Berechnung fehlgeschlagen.");
        rows=data.variants;
        rows.forEach((v,i)=>{
          v.zones=projectZones(v);
          for(const row of v.buildings)for(const key of ["ring","path","lot","setback"])if(row[key])row[key]=row[key].map(p=>p.map((x,k)=>x+pts[0][k]));
          const b=document.createElement("button");b.type="button";b.textContent=v.label+" · "+v.buildings.length;b.onclick=()=>{preference=v.label;choose(i)};tabs.append(b);
        });
        let pick=rows.findIndex(v=>v.label===preference);
        if(pick===-1){
          // Start with the highest number of served homes. An explicit
          // choice survives redraws and changes to the storey count.
          const rank=m=>(m.missing?-100000-m.missing*1000:0)+m.units+(m.base||0)/100;
          pick=rows.reduce((i,v,j)=>rank(v.metrics)>rank(rows[i].metrics)?j:i,0);
        }
        choose(pick);
      }catch(e){if(id===job)status.textContent=e.message}
    },220);
  }
  function start(next){
    context=opt.siteContext?.();
    field("parcel").hidden=next!=="area"||!context?.rings?.length;
    mode=next;original=null;pts=[];selected=0;finished=false;drag=null;sketch=null;preference=null;
    for(const b of area.querySelectorAll("[data-route]"))b.setAttribute("aria-pressed",String(b.dataset.route===mode));
    for(const r of area.querySelectorAll("[data-road]"))r.hidden=mode!=="road";
    update();
  }
  field("undo").onclick=()=>{pts.pop();update()};
  field("reset").onclick=()=>{pts=[];finished=false;drag=null;update()};
  for(const b of area.querySelectorAll("[data-route]"))b.onclick=()=>{if(!sketch)start(b.dataset.route)};
  area.oninput=e=>{
    if(e.target===field("setbacks")){if(variant())choose(selected);return}
    if(e.target===field("count"))field("auto").checked=false;
    if(e.target===field("use"))field("auto").checked=true;
    if(e.target===field("use")||e.target===field("form")||e.target===field("divide"))preference=null;
    if(e.target===field("auto")&&!e.target.checked&&!field("count").value)field("count").value=field("use").value==="house"?2:4;
    update();
  };
  async function addPlans(buildings,level,version){
    const templates=new Map();
    for(const {body} of buildings){
      const base=body.free_points_mm[0],local=pts=>pts.map(p=>p.map((x,i)=>x-base[i]));
      const house=field("use").value==="house",spec=body.storeys;
      const key=JSON.stringify({schema:"vp-plan/1",siteTemplate:true,ring:local(body.free_points_mm),path:local(body.path_mm),
        options:{depth:body.path_width_mm,count:spec.count,rise:spec.rise,kind:house?"house":"housing",
          color:body.preview_color,height:1400,buildup:finishFloor(opt.floors().find(s=>s.id===level)),...(house?{min:40,target:115,max:180,lifts:0}:{})}});
      if(!templates.has(key)){
        request=new AbortController();
        const response=await fetch(opt.planUrl,{method:"POST",headers:{"Content-Type":"application/json"},body:key,signal:request.signal});
        const data=await response.json();
        if(version!==job||level!==getLevel())throw Error("Auswahl wurde geändert.");
        if(!data.ok||!data.variants?.length)throw Error(data.message||"Grundriss konnte nicht erstellt werden.");
        templates.set(key,data.variants[0]);
      }
      body.automatic=structuredClone(templates.get(key));
    }
  }
  field("build").onclick=async()=>{
    if(saving||!variant()||opt.locked())return;
    const level=getLevel(),floor=opt.floors().find(s=>s.id===level);
    const rise=Math.round(floor?.heightMm||2770),count=+field("count").value;
    if(count*(rise+200)>120000){status.textContent="Gebäudehöhe auf 120 m begrenzen.";return}
    const choice=rows[selected];
    const buildings=siteBodies(variant(),field("use").value,count,rise,choice.rules);
    const stamp="q"+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
    const parcels=variant().flatMap((b,i)=>!b.lot.length?[]:[{type:"parcel",storey:level,id:"lot-"+stamp+"-"+i,
      a:[...b.lot[0],0],b:[...b.lot[1],0],ring:b.lot}]);
    const replacing=original?1+siteLots(original,opt.rows()).length:sketch?1:0;
    if(1+parcels.length+opt.rows().length-replacing>3000){status.textContent="Zu viele Zeichnungselemente.";return}
    saving=true;area.inert=true;
    const version=job;
    try{
      status.textContent="Grundrisse werden erstellt …";
      await addPlans(buildings,level,version);
      if(version!==job)return;
      const outline={...boundary(),id:"outline-"+stamp};
      if(choice.rules){
        if(query.kind==="complex"&&choice.metrics.units!==buildings.reduce((n,{body})=>n+body.automatic.units.length*count,0)){
          const unitCounts=buildings.map(({body})=>body.automatic.units.length*count);
          const data=await send({...query,unitCounts,variant:choice.label},request.signal);
          if(version!==job)return;
          const revised=data.variants[0];
          if(revised.buildings.length!==buildings.length||revised.metrics.floors!==count||
             revised.buildings.some((v,i)=>v.path.some((p,j)=>dist(p.map((x,k)=>x+pts[0][k]),buildings[i].body.path_mm[j])>1)))
            throw Error("Fläche erneut berechnen.");
          choice.zones=projectZones(revised);choice.metrics=revised.metrics;
        }
        outline.study={rules:{...choice.rules,kind:query.kind,divide:query.divide,side:query.side,aisle:query.aisle,
          label:choice.label,setbacks:field("setbacks").checked},metrics:choice.metrics,zones:choice.zones};
      }
      const spec={storey:level,buildings,parcels,outline,sketch};
      if(opt.editor&&JSON.stringify(spec).length>1020000)throw Error("Bitte das Quartier in zwei Abschnitten erstellen.");
      await opt.createSite(spec);close();
    }
    catch(e){if(version===job)status.textContent=e.message}
    finally{saving=false;area.inert=false}
  };
  signal.addEventListener("abort",clear,{once:true});
  return {start(){area.hidden=false;start(mode)},stop(){clear();pts=[];area.hidden=true},get active(){return !area.hidden},
    resume(row,target){
      start(row.type==="district"?"area":"road");surface=target;sketch=row.id;
      if(row.study){
        original=row;
        const r=row.study.rules;
        field("use").value=r.kind||(row.study.metrics.underground||row.study.metrics.units>siteLots(row,opt.rows()).length&&r.count>1?"complex":"house");
        field("divide").checked=r.divide??!!siteLots(row,opt.rows()).length;
        field("auto").checked=!!r.automatic;
        field("setbacks").checked=r.setbacks!==false;
        field("whole").checked=false;
        for(const [key,value] of Object.entries({form:r.form||"auto",side:r.side||"both",aisle:r.aisle||7,count:r.count,
            parking:r.parkingMode||"standard",rate:r.parking??1,target:r.buildingCount||"",layout:r.parkingLayout||"row",garage:r.garageMode||"auto"}))
          field(key).value=value;
        preference=r.label;
      }
      pts=row.ring.slice();finished=true;update();
    },
    paint,finish,details,back(){if(!saving){pts.pop();update()}},
    clearPoints(){if(!saving)field(original?"outline":"reset").click()},
    release(){if(drag){const dirty=drag.dirty;drag=null;if(dirty)update()}},
    draw(p,target,commit,e){
      if(saving)return;
      surface=target;
      const xy=[e.clientX,e.clientY];
      let pt=p.slice(0,2);
      if(e.shiftKey&&opt.constrain&&pts.length&&!finished&&!drag)pt=opt.constrain(pts.at(-1),pt,target);
      if(commit){
        const nodes=pts.map(v=>project([...v,0],target));
        const index=nodes.findIndex(v=>dist(v,xy)<=9);
        if(index>=0){
          if(!finished&&index===0&&mode==="area"&&pts.length>=3)finish();
          drag={index,point:pt,nodes:pts};
          return;
        }
        const edge=!e.shiftKey&&boundaryHit(xy,target);
        if(edge){useEdge(edge);return}
        const end=mode==="area"?nodes.length:nodes.length-1;
        if(finished||e.shiftKey){
          for(let i=0;i<end;i++){
            if(segmentHit(xy,nodes[i],nodes[(i+1)%nodes.length])>7)continue;
            if(e.shiftKey&&pts.length<128){
              pts=pts.slice();pts.splice(i+1,0,pt);drag={index:i+1,point:pt,nodes:pts,dirty:true};clear();paint();
            }else drag={edge:i,point:pt,nodes:pts};
            return;
          }
        }
        if(finished)return;
        if(pts.length>=128||pts.length&&dist(p,pts.at(-1))<100)return;
        pts.push(pt);update();
      }else if(drag){
        if(!drag.dirty&&dist(pt,drag.point)<1)return;
        if(!drag.dirty)clear();
        drag.dirty=true;
        pts=drag.nodes.map((v,i)=>i===drag.index||i===drag.edge||i===(drag.edge+1)%pts.length?
          v.map((x,k)=>x+pt[k]-drag.point[k]):v);
        paint();
      }else{
        paint(pt);
        const edge=!e.shiftKey&&boundaryHit(xy,target);
        if(edge)overlay.insertAdjacentHTML("beforeend",'<polyline points="'+edge.slice(0,2).map(p=>project([...p,0],target)).join(" ")+'" fill="none" stroke="#f38225" stroke-width="4"/>');
      }
    }};
}

function mount(opt){
  const panel=document.createElement("section"),button=document.createElement("button");
  const icon=k=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="'+glyphs[k]+'"/></svg>';
  button.innerHTML=icon("line");button.type="button";button.title=button.ariaLabel="Zeichnen und Hilfslinien";
  button.className="vp-pencil";panel.className="vp-pencil-panel";panel.hidden=true;
  panel.dataset.editorUiInteractive=button.dataset.editorUiInteractive="true";
  if(opt.editor){panel.classList.add("editor-pencil");button.classList.add("editor-pencil")}
  panel.innerHTML='<header>Zeichnen<button type="button" aria-label="Schließen">×</button></header>'+
   (opt.editor?'<select aria-label="Zeichengeschoss"></select><label>Fußbodenaufbau · cm<input data-finish type="number" step=".1" min="0" max="100"></label>':'')+
   '<div class="vp-tools">'+Object.entries(names).map(([k,name])=>'<button type="button" data-kind="'+k+'">'+icon(k)+name+'</button>').join("")+'</div>'+
   '<div data-z hidden><label>Anfang · m<input value="0" inputmode="decimal"></label><label>Ende · m<input value="1" inputmode="decimal"></label></div>'+
   '<output></output><footer><select aria-label="Zeichnungselement"></select><button type="button" title="Element löschen">Löschen</button></footer>';
  opt.host.append(button);opt.root.append(panel);
  const overlay=document.createElementNS("http://www.w3.org/2000/svg","svg");
  overlay.style.cssText="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998";
  const get=sel=>panel.querySelector(sel),floor=opt.editor?get("select"):null,finishInput=get("[data-finish]"),list=get("footer select"),out=get("output"),del=get("footer button");
  const controller=new AbortController(),signal=controller.signal;
  let kind="line",start,active,busy=false,level="",fingerprint="",lastCanvas;
  const site=neighbourhood({opt,panel,overlay,getLevel:()=>level,project:(p,s)=>opt.project(p,level,s),signal,close});
  const siteButton=button.cloneNode(false);
  siteButton.title=siteButton.ariaLabel="Bebauungsplanung";
  siteButton.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" stroke="currentColor" fill="none" stroke-width="1.5"><path d="M2 10l5-4 5 4v10H2zM13 20h9V3H11v3M5 20v-6h4v6M15 7h4m-4 4h4m-4 4h4"/></svg>';
  siteButton.classList.replace("vp-pencil","vp-district");
  opt.host.append(siteButton);
  const pages=opt.tabs?.(panel,["Grundstück","Gebäude","Stellplätze"]);
  if(pages)pages.hidden=true;
  siteButton.onclick=()=>{if(site.active)return close();if(!panel.hidden)close();toggle(true)};
  function controls(on){
    panel.classList.toggle("is-site",on);
    get("header").firstChild.textContent=on?"Bebauungsplanung":"Zeichnen";
    if(pages){pages.hidden=!on;pages.select(0)}
    if(on)site.start();else site.stop();
    siteButton.setAttribute("aria-expanded",String(on));
  }
  function reset(){
    opt.coordinate?.(null);start=null;overlay.remove();if(lastCanvas)lastCanvas.style.removeProperty("cursor");
    out.textContent=kind==="circle"||kind==="ellipse"?"Mittelpunkt und Radius festlegen":"Start- und Endpunkt anklicken";
  }
  const current=()=>opt.rows().filter(r=>r.storey===level);
  function sync(force=false){
    if(panel.hidden)return;
    const floors=opt.floors(),f=floors.find(v=>v.id===(floor?floor.value:opt.level()))||floors.find(v=>v.elevationMm===0)||floors[0];
    if(!f)return;
    const next=JSON.stringify([f.id,floors.map(v=>[v.id,v.name,finish(v)]),opt.rows().map(r=>r.id)]);
    if(!force&&fingerprint===next)return;
    if(level!==f.id&&site.active)site.start();fingerprint=next;level=f.id;reset();
    if(floor){
      floor.replaceChildren(...floors.map(v=>new Option(v.name||v.id,v.id)));floor.value=level;
      finishInput.value=String(finish(f)/10);
      opt.setLevel?.(f);
    }
    list.replaceChildren(...current().map((r,i)=>new Option((i+1)+" · "+rowName(r),r.id)));
    list.selectedIndex=list.options.length-1;del.disabled=!list.options.length;
    get("footer").hidden=del.disabled;
  }
  async function save(change){
    if(busy||opt.locked())return;
    busy=true;reset();
    try{await opt.save(change);sync(true)}catch(e){sync(true);out.textContent=e.message}finally{busy=false}
  }
  function choose(type){
    kind=type;reset();get("[data-z]").hidden=kind!=="line3d";
    for(const b of panel.querySelectorAll("[data-kind]"))b.setAttribute("aria-pressed",String(kind===b.dataset.kind));
  }
  function close(){deselect();controls(false);panel.hidden=true;button.setAttribute("aria-expanded","false");reset();opt.close?.()}
  function toggle(isSite=false){
    if(!panel.hidden)return close();
    if(opt.locked())return;
    deselect();opt.open?.();panel.hidden=false;button.setAttribute("aria-expanded",String(!isSite));sync(true);choose(kind);controls(isSite);
  }
  button.onclick=()=>{if(site.active)close();toggle()};get("header button").onclick=close;
  if(!opt.editor){
    // Hover exposes variants without cancelling a draft or starting a line.
    const menu=document.createElement("div");
    menu.popover="manual";menu.className="cad-line-menu studio-ui";
    let enter,leave;
    const hide=()=>{clearTimeout(enter);clearTimeout(leave);if(menu.matches(":popover-open"))menu.hidePopover()};
    const defer=()=>{clearTimeout(enter);leave=setTimeout(hide,200)};
    for(const [type,label] of Object.entries(names)){
      const item=document.createElement("button");item.type="button";item.innerHTML=icon(type)+label;
      item.onclick=()=>{hide();if(site.active)close();if(panel.hidden)toggle();choose(type)};
      menu.append(item);
    }
    opt.root.append(menu);
    button.onpointerenter=e=>{
      if(e.buttons||e.pointerType==="touch")return;
      hide();
      enter=setTimeout(()=>{
        if(!button.getClientRects().length)return;
        menu.showPopover();
        const r=button.getBoundingClientRect();
        menu.style.left=r.right+8+"px";menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-6,r.top))+"px";
      },130);
    };
    button.onpointerleave=menu.onpointerleave=defer;
    menu.onpointerenter=()=>clearTimeout(leave);
    window.addEventListener("pointerdown",e=>{if(!menu.contains(e.target))hide()},{signal,capture:true});
    window.addEventListener("keydown",e=>{if(e.key==="Escape")hide()},{signal});
  }
  for(const b of panel.querySelectorAll("[data-kind]"))b.onclick=()=>choose(b.dataset.kind);
  if(floor){
    floor.onchange=()=>sync(true);
    finishInput.onchange=()=>{if(finishInput.value&&finishInput.checkValidity())save({floorBuildUp:{storey:level,mm:Math.round(finishInput.valueAsNumber*10)}});else sync(true)};
  }
  del.onclick=()=>{
    const row=opt.rows().find(r=>r.id===list.value);
    if(row?.study){controls(true);site.resume(row,null);return}
    save({linework:opt.rows().filter(r=>r.id!==list.value)});
  };
  const z=i=>kind==="line3d"?Math.round(Number(get("[data-z]").querySelectorAll("input")[i].value.replace(",","."))*1000):0;
  // A single screen-space picker serves SVG, the CAD canvas and WorldEdit.
  // Never steal pointer input while a different construction tool is active.
  let selection=null,motion=null,groundClick=null;
  const editBar=document.createElement("section");
  editBar.className="vp-pencil-panel vp-line-editor"+(opt.editor?" editor-pencil":"");
  editBar.hidden=true;editBar.dataset.editorUiInteractive="true";
  editBar.innerHTML='<header><strong></strong><button type="button" aria-label="Schließen">×</button></header>'+
    '<div class="vp-metrics"></div><output>Punkte oder Kante ziehen</output><button type="button" data-resume hidden>Bebauung planen</button><footer><button data-remove type="button">Löschen</button><button data-done type="button">Fertig</button></footer>';
  opt.root.append(editBar);
  function deselect(){
    selection=motion=groundClick=null;editBar.hidden=true;
    if(panel.hidden)overlay.remove();
  }
  function paintSelection(){
    if(!selection)return;
    const {row,surface}=selection,project=p=>opt.project(p,row.storey,surface);
    const nodes=row.ring?row.ring.map(v=>[...v,0]):[row.a,row.b];
    overlay.innerHTML='<polyline stroke="#0764d5" stroke-width="2.5" points="'+path(row).map(project).join(" ")+'" fill="'+(row.ring&&row.type!=="alignment"?"#1865d617":"none")+'"/>'+
      nodes.map(p=>{const [x,y]=project(p);return '<circle cx="'+x+'" cy="'+y+'" r="5" fill="white" stroke="#1468d9" stroke-width="2"/>'}).join("");
    if(!overlay.isConnected)document.body.append(overlay);
  }
  function inspect(e){
    groundClick=null;
    if(!panel.hidden||button.hidden||busy||opt.locked()||!opt.surface(e.target)||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||opt.canPick?.(e)===false)return;
    const surface=e.target.ownerSVGElement||e.target;
    const xy=[e.clientX,e.clientY],storey=opt.level?.()||level||opt.floors()[0]?.id;
    const modelTarget=e.target.closest?.("[data-element-ref]");
    const canvas=surface.tagName.toLowerCase()==="canvas";
    const at=(p,row)=>opt.project(p,row.storey,surface);
    let best=Infinity,hit=null;
    for(const row of opt.rows()){
      if(row.storey!==storey)continue;
      const isSelected=selection?.row.id===row.id;
      const nodes=(row.ring?row.ring.map(v=>[...v,0]):[row.a,row.b]).map(p=>at(p,row));
      const verts=path(row).map(p=>at(p,row));
      const index=nodes.findIndex(p=>dist(p,xy)<9);
      let score=index>=0?-3:Infinity,edge=-1;
      if(index<0)for(let k=1;k<verts.length;k++){
        const d=segmentHit(xy,verts[k-1],verts[k]);
        if(d<=6&&d<score){score=d;edge=k-1}
      }
      if(!Number.isFinite(score)&&!modelTarget&&
          (row.ring&&row.type!=="alignment"||["rect","circle","ellipse"].includes(row.type))&&contains(verts,xy)){
        score=row.type==="district"?20:12;
      }
      if(row.type==="district"&&score<=6)score-=.5;
      if(isSelected)score-=2;
      if(score>=best||!Number.isFinite(score))continue;
      best=score;hit={row,surface,index,edge};
    }
    if(!hit){if(selection)deselect();return}
    if(canvas&&hit.row.ring&&opt.hitBody?.(e)){deselect();return}
    // In 3D an empty-ground drag still orbits the view. Only select the
    // polygon on release if the pointer stayed in place.
    if(!e.shiftKey&&hit.row.type==="parcel"){
      const owner=opt.rows().find(r=>r.study&&siteLots(r,[hit.row]).length);
      if(owner)hit.row=owner;
    }
    // An unselected parcel is also the empty background of the plan.
    // Let a drag draw the screen marquee. Only a click picks the parcel.
    const emptyLot=opt.planMarquee&&hit.row.ring&&selection?.row.id!==hit.row.id;
    if((canvas||hit.row.study||emptyLot)&&hit.index<0&&hit.edge<0){
      groundClick={id:e.pointerId,xy,hit};return;
    }
    startEdit(hit,e);
  }
  function startEdit({row,index,edge,surface},e,clickOnly=false){
    if(row.study){
      if(!clickOnly){e.preventDefault();e.stopImmediatePropagation()}
      opt.unselect?.();toggle(true);
      if(floor&&floor.value!==row.storey){floor.value=row.storey;sync(true)}
      site.resume(row,surface);return;
    }
    const h=index===1?row.b[2]:row.a[2],origin=opt.point(e,h,row.storey);
    if(!origin)return;
    if(!clickOnly){e.preventDefault();e.stopImmediatePropagation()}
    if(!selection)opt.unselect?.();
    editBar.hidden=false;
    editBar.querySelector("[data-resume]").hidden=!row.ring||!row.id.startsWith("sketch-");
    editBar.querySelector("strong").textContent=rowName(row);
    site.details(row.study,editBar.querySelector(".vp-metrics"));
    editBar.querySelector("output").textContent=row.ring?"Punkt oder Kante ziehen · Umschalt + Klick fügt einen Punkt ein.":"Endpunkt oder Linie ziehen";
    selection={surface,row};
    if(clickOnly){paintSelection();return}
    motion={id:e.pointerId,origin,h,row,index,edge,original:row,source:opt.rows()};
    if(row.ring&&e.shiftKey&&edge>=0&&row.ring.length<128){
      const ps=row.ring.slice();ps.splice(edge+1,0,origin.map(Math.round));
      selection.row=motion.original=withRing(row,ps);motion.index=edge+1;motion.changed=true;
    }
    surface.setPointerCapture?.(e.pointerId);
    paintSelection();
  }
  function moveSelection(e){
    if(!motion||motion.id!==e.pointerId)return;
    e.preventDefault();e.stopImmediatePropagation();
    const {origin,h,index,edge,original:r}=motion,p=opt.point(e,h,r.storey);
    if(!p)return;
    const delta=p.map((v,k)=>Math.round(v-origin[k]));
    const move=v=>v.map((x,k)=>k===2?x:x+delta[k]);
    if(r.ring){
      const ps=r.ring.map((v,i)=>index>=0?(i===index?move(v):v):
        edge<0||i===edge||i===(edge+1)%r.ring.length?move(v):v);
      selection.row=withRing(r,ps);
    }else selection.row={...r,a:index===1?r.a:move(r.a),b:index===0?r.b:move(r.b)};
    motion.changed=true;
    paintSelection();
  }
  async function writeSelection(remove,insert=-1){
    if(!selection||busy||opt.locked())return;
    const {row}=selection,rows=opt.rows();
    if(!remove&&(!valid(row)|| (row.ring?!simple(row.ring,row.type!=="alignment"):
        dist(row.a,row.b)<1&&row.a[2]===row.b[2]))){
      editBar.querySelector("output").textContent="Ungültige Kontur. Bitte erneut ziehen.";
      selection.row=rows.find(v=>v.id===row.id);paintSelection();return;
    }
    busy=true;editBar.inert=true;
    try{
      const linework=remove?rows.filter(v=>v.id!==row.id):changeLine(rows,row,insert);
      await opt.save({linework});
      if(remove)deselect();else paintSelection();
    }catch(error){
      if(selection){selection.row=rows.find(v=>v.id===row.id);paintSelection()}
      editBar.querySelector("output").textContent=error.message;
    }
    finally{busy=false;editBar.inert=false}
  }
  function drop(e){
    if(groundClick?.id===e.pointerId){
      const {xy,hit}=groundClick;groundClick=null;
      if(e.type==="pointerup"&&panel.hidden&&dist(xy,[e.clientX,e.clientY])<=4&&opt.surface(e.target))startEdit(hit,e,true);
      else deselect();
    }
    if(site.active)site.release();
    if(!motion||motion.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    const drag=motion;motion=null;
    if(e.type==="pointercancel"||drag.source!==opt.rows()){deselect();return}
    if(drag.changed)void writeSelection(false,drag.row===drag.original?-1:drag.index);
    else if(drag.index>=0&&selection?.surface.tagName.toLowerCase()==="svg"&&opt.measure){
      const row=drag.row,k=drag.index,ps=row.ring||[row.a,row.b];
      const other=k+1<ps.length?k+1:row.ring&&row.type!=="alignment"?0:k-1;
      opt.measure(ps[k],ps[other],q=>{
        if(selection?.row!==row||drag.source!==opt.rows())return;
        const p=q.map(Math.round);
        if(row.ring)selection.row=withRing(row,ps.map((v,j)=>j===k?p:v));
        else selection.row={...row,[k?"b":"a"]:[...p,ps[k][2]]};
        void writeSelection(false);
      });
    }
  }
  editBar.querySelector("[data-resume]").onclick=()=>{
    if(!selection||busy||opt.locked())return;
    const {row,surface}=selection;toggle(true);
    if(floor&&floor.value!==row.storey){floor.value=row.storey;sync(true)}
    site.resume(row,surface);
  };
  editBar.querySelector("[data-remove]").onclick=()=>writeSelection(true);
  editBar.querySelector("[data-done]").onclick=editBar.querySelector("header button").onclick=deselect;
  window.addEventListener("pointerdown",inspect,{signal,capture:true});
  window.addEventListener("pointermove",moveSelection,{signal,capture:true});
  for(const name of ["pointerup","pointercancel"])window.addEventListener(name,drop,{signal,capture:true});
  function key(e){
    if(!selection&&panel.hidden)return false;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"&&!e.target.closest?.("input,textarea,select")&&!busy&&!panel.querySelector('[inert]')){close();return false}
    const esc=e.key==="Escape",end=e.key==="Enter",del=e.key==="Delete"||e.key==="Backspace";
    if(!esc&&(!(end||del)||e.target.closest?.("input,select,textarea,[contenteditable=true]")))return false;
    if(!esc&&!site.active&&!selection)return false;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.repeat||busy)return true;
    if(selection){if(del)void writeSelection(true);else deselect()}
    else if(site.active){
      if(del){if(e.key==="Backspace")site.back();else site.clearPoints()}
      else site.finish();
    }else if(start)reset();else close();
    return true;
  }
  function draw(event,commit,exact){
    if(panel.hidden||!opt.surface(event.target)||event.button>0||event.altKey||event.buttons>1)return;
    if(commit){event.preventDefault();event.stopImmediatePropagation()}
    if(busy||opt.locked())return;
    const surface=event.target.ownerSVGElement||event.target;
    if(active!==surface){reset();active=surface}
    const height=site.active?0:z(start?1:0);
    if(!Number.isFinite(height)||Math.abs(height)>1e6){out.textContent="Höhe prüfen";return}
    const pt=opt.point(event,height,level);
    if(!pt)return;
    const hit=surface.tagName?.toLowerCase()==="svg"&&opt.isSnap?.()?pt:snap(current(),pt,opt.tolerance?.()||125);
    let [x,y]=hit||pt;
    if(event.shiftKey&&start&&opt.constrain){
      [x,y]=opt.constrain(start,pt,surface);
    }else if(start&&(event.shiftKey||event.ctrlKey&&!hit&&kind!=="ellipse"&&kind!=="rect")){
      const t=Math.round(Math.atan2(y-start[1],x-start[0])*4/Math.PI)*Math.PI/4,d=dist(start,pt);
      x=start[0]+d*Math.cos(t);y=start[1]+d*Math.sin(t);
    }
    let p=[Math.round(x),Math.round(y),height];
    if(!site.active&&opt.coordinate&&surface.tagName?.toLowerCase()==="svg"){
      const anchor=start||p;
      const take=(point,dz)=>draw(event,true,[...point,kind==="line3d"?anchor[2]+dz:height]);
      const typed=exact?null:opt.coordinate(anchor,take);
      if(typed){
        if(!typed.point)return;
        p=[...typed.point,kind==="line3d"?anchor[2]+typed.dz:height];
      }
      if(exact)p=exact;
      if(commit)opt.coordinate(null);
    }
    if(site.active){site.draw(p,surface,commit,event);return}
    if(commit&&!start){
      start=p;out.textContent="Endpunkt wählen · Esc bricht ab";
      if(opt.coordinate&&surface.tagName?.toLowerCase()==="svg")
        opt.coordinate(start,(point,dz)=>draw(event,true,[...point,kind==="line3d"?start[2]+dz:height]));
      return;
    }
    const r={type:kind,storey:level,a:start||p,b:p};
    if(commit){
      if(dist(start,p)<1&&(kind!=="line3d"||start[2]===p[2])||["ellipse","rect"].includes(kind)&&(start[0]===p[0]||start[1]===p[1]))return;
      if(opt.rows().length>=3000){out.textContent="Maximal 3.000 Zeichnungselemente";return}
      r.id="ln-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,9);
      save({linework:[...opt.rows(),r]});return;
    }
    lastCanvas=surface;if(surface.tagName!=="svg")lastCanvas.style.setProperty("cursor","crosshair","important");
    const project=p=>opt.project(p,level,surface);
    const verts=start?path(r).map(project):[],c=project(p);
    if(!overlay.isConnected)document.body.append(overlay);
    overlay.innerHTML='<polyline fill="none" stroke="#1468d9" stroke-width="2" points="'+verts.join(" ")+'"/><circle fill="white" stroke="'+(hit?"#0758c9":"#1468d9")+'" stroke-width="2" cx="'+c[0]+'" cy="'+c[1]+'" r="'+(hit?6:3)+'"/>';
  }
  for(const name of ["pointerdown","pointermove","pointerup","mousedown","mouseup","click","dblclick"])window.addEventListener(name,e=>{
    if(panel.hidden||!opt.surface(e.target)||e.button>0||e.altKey||e.buttons>1)return;
    if(name==="pointerdown"||name==="pointermove")draw(e,name==="pointerdown");
    else{e.preventDefault();e.stopImmediatePropagation()}
  },{signal,capture:true});
  let redraw;
  function refreshSite(){
    if(!site.active&&!selection)return;
    clearTimeout(redraw);
    redraw=setTimeout(()=>{if(!signal.aborted){if(site.active)site.paint();if(selection)paintSelection()}},100);
  }
  for(const name of ["wheel","resize","pointerup"])window.addEventListener(name,refreshSite,{signal,passive:true});
  window.addEventListener("keydown",e=>{
    key(e)
  },{signal,capture:true});
  return {sync,close,key,show(v){button.hidden=siteButton.hidden=!v;if(!v)close()},destroy(){close();controller.abort();button.remove();siteButton.remove();panel.remove();editBar.remove()}};
}
function editor(T,ui,group,save,signal){
  const runtime=ui.runtime,canvas=runtime.getRenderer().domElement,ray=new T.Raycaster();
  let active,workplane;
  const fallback={id:"ground_floor",elevationMm:0,name:"Erdgeschoss"};
  const floors=()=>group()?.userData.storeys?.length?group().userData.storeys:[fallback];
  const rows=()=>group()?.userData.linework||[];
  const elevation=(id,h)=>1+((floors().find(s=>s.id===id)?.elevationMm||0)+h)/1000;
  const snapper=(x,z)=>snap(rows().filter(r=>r.storey===(active?.id||fallback.id)),[1000*x,1000*z]);
  root.VPDraft.worldSnap=snapper;
  function cast(e){
    const camera=runtime.getCamera(),r=canvas.getBoundingClientRect();
    if(!camera)return false;
    ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),camera);
    return true;
  }
  const api=mount({editor:true,siteContext(){
    const detail={};window.dispatchEvent(new CustomEvent("vp-site-context",{detail}));return detail.context;
  },planUrl:"/editor/api/cad/automation/plan/variants",createSite:spec=>save({revision:group().userData.revision,createSite:spec}),root:ui.root,host:ui.root,locked:()=>!group(),surface:target=>target===canvas,
    canPick:()=>!document.pointerLockElement&&runtime.getWorkspaceMode()==="planning"&&
      !ui.root.querySelector('button[title^="CAD-Körper"][aria-pressed=true]'),
    floors,rows,open(){
      if(document.pointerLockElement)void runtime.getInputController()?.exitPointerLock("cad-settings");
      const parent=group().parent;
      if(parent){
        workplane=grid(T);workplane.position.y=1.006;parent.add(workplane);
      }
    },
    close(){if(workplane){workplane.removeFromParent();workplane.material.dispose();workplane.geometry.dispose();workplane=null}},
    setLevel(f){active=f;if(workplane)workplane.position.y=elevation(f.id,6)},
    save:change=>save({revision:group().userData.revision,...change}),
    hitBody(e){return cast(e)&&ray.intersectObjects(group().children,true).some(hit=>hit.object.isMesh)},
    point(e,h,id){
      if(!cast(e))return;
      const p=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-elevation(id,h)),new T.Vector3());
      return p&&[1000*p.x,1000*p.z];
    },
    project([x,z,h],id){
      const p=new T.Vector3(x/1000,elevation(id,h),z/1000).project(runtime.getCamera()),r=canvas.getBoundingClientRect();
      return [r.left+(p.x+1)*r.width/2,r.top+(1-p.y)*r.height/2];
    }
  });
  signal.addEventListener("abort",()=>{api.destroy();if(root.VPDraft.worldSnap===snapper)delete root.VPDraft.worldSnap},{once:true});
  return api;
}
root.VPDraft={siteToken,siteLots,siteMembers,removeStudy,removeEmptySites,editor,zoneColors,zones,changeLine,measure,resize,simple,siteBodies,stairs,picture,finish,grid,valid,snap,path,renderThree,mount};
})(globalThis);
