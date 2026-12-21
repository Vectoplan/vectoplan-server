// Shared by CAD and Editor. Store one local floor definition, never its triangles.
(function(root){
"use strict";
const palette=["#5abda4","#81c8cc","#96c582","#70a9d8","#53b8aa","#abc875","#70c5b7"];
const seg=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const toLocal=(arr,base)=>arr.map(p=>p.map((x,i)=>Math.round((x-base[i])*1000)/1000));
function matches(plan,points){
  const ring=plan?.outline?.points;
  if(!Array.isArray(ring)||!points?.length||ring.length!==points.length)return false;
  const local=toLocal(points,points[0]);
  return ring.every(a=>local.some(b=>length(a,b)<.1));
}
function floor(plan,i){
  const source=plan.overrides?.find(r=>r.levels.includes(i))?.value||plan;
  const current=root.CadFloor?.clearFloor?.(source)||source;
  const f=plan.wallHatches?.[i]?{...current,levelHatches:plan.wallHatches[i]}:current;
  if(!f.roomWalls?.length||f.expandedRooms)return f;
  return {...f,expandedRooms:true,walls:f.walls.concat(f.roomWalls),doors:f.doors.concat(f.roomDoors||[])};
}
// The same leaf is used by the plan symbol, the visible door and collision.
// Old plans have no swing flag. Infer it from the room side of the opening.
function leaf(f,op){
  if(op.kind==="lift"||op.leaves===0)return null;
  const [a,b]=op.hinge==="right"?[op.b,op.a]:[op.a,op.b];
  const L=length(a,b),ux=(b[0]-a[0])/L,uz=(b[1]-a[1])/L;
  const room=op.kind==="interior"?(f.roomBases||f.rooms)?.[op.room]:op.kind==="unit"?f.units.find(r=>r.id===op.owner):
    op.kind==="stair"?f.cores.find(r=>r.id===op.owner):f.halls?.[Number(op.owner?.slice(4))]||f.hall;
  if(!room&&op.kind!=="room")return null;
  function inside(p){
    let odd=false;
    for(let i=0,j=room.points.length-1;i<room.points.length;j=i++){
      const [x,y]=room.points[i],[X,Y]=room.points[j];
      if((y>p[1])!==(Y>p[1])&&p[0]<(X-x)*(p[1]-y)/(Y-y)+x)odd=!odd;
    }
    return odd;
  }
  const mid=seg(a,b,.5);
  const side=op.hinge==="right"?-1:1;
  const inward=op.kind==="unit"&&Math.abs(op.swing)===1?op.swing:
    op.kind==="room"||inside([mid[0]-uz*side*45,mid[1]+ux*side*45])?1:-1;
  const sign=op.kind==="room"&&op.normal?
    (ux*op.normal[1]-uz*op.normal[0]>0?-1:1)*(op.reverseSwing?-1:1):
    (op.kind==="entry"?-inward:inward)*(op.reverseSwing?-side:side);
  const hinge=seg(a,b,72/L),run=L-124;
  const arc=t=>[hinge[0]+run*(ux*Math.cos(t)-uz*sign*Math.sin(t)),hinge[1]+run*(uz*Math.cos(t)+ux*sign*Math.sin(t))];
  return {hinge,end:arc(Math.PI/2),arc};
}
function leaves(f,op){
  if(op.leaves!==2)return [leaf(f,op)].filter(Boolean);
  const mid=seg(op.a,op.b,.5);
  return [leaf(f,{...op,b:mid,hinge:"left"}),leaf(f,{...op,a:mid,hinge:"right"})].filter(Boolean);
}
function balcony(op,o){
  const half=Math.min(6000,op.balconyWidth||length(op.a,op.b))/2/length(op.a,op.b);
  const a=seg(op.a,op.b,.5-half),b=seg(op.a,op.b,.5+half);
  const move=p=>p.map((x,k)=>x+op.normal[k]*(op.balcony+o.wall/2));
  return [a,b,move(b),move(a)];
}
// Every representation uses this same wall axis, construction and corner detail.
// Derive ownership from boundaries so existing saved plans work without migration.
const wallCache=new WeakMap();
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const minus=(p,q)=>[p[0]-q[0],p[1]-q[1]];
const move=(p,v,t)=>[p[0]+v[0]*t,p[1]+v[1]*t];
const normal=v=>[-v[1],v[0]];
function onSide(p,a,b,tol=1){
  const u=minus(b,a),d=dot(u,u);
  return d>0&&length(p,seg(a,b,Math.max(0,Math.min(1,dot(minus(p,a),u)/d))))<tol;
}
const onRing=(p,r)=>r.some((b,i)=>onSide(p,r[(i+r.length-1)%r.length],b));
function wallSpecs(f){
  const key=f.expandedRooms?f.roomWalls:f.walls;
  const cached=wallCache.get(f.levelHatches||key);
  if(cached?.walls===key&&cached.options===f.options&&cached.count===f.walls.length)return cached.list;
  const nodes=new Map(),nodeKeys=new Map(),o=f.options;
  // Generated room/core boundaries can differ by a millimetre. Use the
  // same 2 mm coincidence tolerance as the wall-on-segment test.
  function nodeKey(p){
    const exact=p.map(Math.round).join(",");
    if(nodeKeys.has(exact))return nodeKeys.get(exact);
    const [x,y]=p.map(Math.round);
    for(let i=x-2;i<=x+2;i++)for(let j=y-2;j<=y+2;j++){
      const other=i+","+j;
      if(nodes.has(other)&&Math.hypot(i-x,j-y)<=2){
        nodeKeys.set(exact,other);
        return other;
      }
    }
    nodeKeys.set(exact,exact);
    return exact;
  }
  const list=f.walls.map(({a,b,outside,rail},index)=>{
    const mid=seg(a,b,.5),len=length(a,b),u=minus(b,a).map(x=>x/(len||1));
    let kind=outside?"exterior":"interior",width=outside?(o.wall||365):Math.max(80,Math.min(300,Number(o.inner)||150));
    // Older plans only describe the spatial relationship. A new or
    // edited wall retains its construction even after leaving that contour.
    const saved=f.walls[index].wallKind;
    if(!outside&&["shaft","party","stair","interior"].includes(saved)){
      kind=saved;
    }else if(!outside&&index<f.walls.length-(f.expandedRooms?f.roomWalls.length:0)){
      const adjacent=r=>onRing(mid,r.points)||(r.holes||[]).some(h=>onRing(mid,h));
      const units=f.units.filter(adjacent).length;
      if(f.cores.some(c=>c.shafts.some(r=>onRing(mid,r))))kind="shaft";
      else if(units>=2)kind="party";
      else if(units&&(f.cores.some(adjacent)||(f.halls||[f.hall]).some(adjacent)))kind="stair";
    }
    width=({shaft:200,party:240,stair:175})[kind]??width;
    const manual=f.walls[index].manualWidth;
    if(Number.isFinite(manual)&&manual>=20&&manual<=2000)width=manual;
    const hatch=kind==="shaft"?"concrete":kind==="party"||kind==="stair"?"spz":o.construction==="timber"?"timber":o.construction==="steel"?"steel":"masonry";
    const w={a,b,u,len,width,kind,hatch,rail,index,ends:[[0,0],[0,0]]};
    for(const [k,p] of [a,b].entries()){
      const key=nodeKey(p);
      if(!nodes.has(key))nodes.set(key,[]);
      nodes.get(key).push({w,k,v:k?[-u[0],-u[1]]:u});
    }
    return w;
  });
  // Intersect each arris with the actual host face. Assuming the axes
  // meet exactly leaves steps on rounded or slightly tilted floor plans.
  function abut(w,k,host,far=false){
    const p=k?w.b:w.a,v=k?w.u.map(x=>-x):w.u,n=normal(host.u);
    const d=dot(n,v),depth=(far?-1:1)*Math.sign(d)*host.width/2;
    for(const side of [0,1]){
      const q=move(p,normal(w.u),(side?-1:1)*w.width/2);
      w.ends[k][side]=(depth-dot(n,minus(q,host.a)))/d;
    }
  }
  // Room partitions also terminate mid-span on exterior or party walls.
  // Stop at the near face instead of painting a tongue into the host hatch.
  for(const w of list)for(const [k,p] of [w.a,w.b].entries()){
    const incident=nodes.get(nodeKey(p));
    if(incident.length>1&&!(incident.length===2&&Math.abs(dot(incident[0].v,incident[1].v))>.9999))continue;
    for(const host of list){
      if(host===w||!onSide(p,host.a,host.b,2)||Math.abs(dot(w.u,host.u))>.98)continue;
      if(length(p,host.a)<2||length(p,host.b)<2)continue;
      abut(w,k,host);
      break;
    }
  }
  for(const entries of nodes.values()){
    if(entries.length<2)continue;
    // At a split T or cross, carry one pair through the entire joint.
    // Using a different neighbour on each side creates a diagonal sliver
    // when the shaft, stair and partition have different thicknesses.
    const pairs=[];
    for(const a of entries)for(const b of entries){
      if(a.w.index>=b.w.index||dot(a.v,b.v)>-.9999)continue;
      pairs.push(a.w.width>=b.w.width?[a,b]:[b,a]);
    }
    const through=pairs.sort(([a],[b])=>b.w.width-a.w.width)[0];
    if(through&&entries.length>2){
      const [host,tail]=through,branches=entries.filter(e=>!through.includes(e));
      if(branches.every(e=>Math.abs(dot(host.v,e.v))<.003)){
        // Keep the material transition at the return face for unequal widths.
        if(host.w.width!==tail.w.width){
          const returnWall=branches.reduce((a,b)=>a.w.width>=b.w.width?a:b).w;
          abut(host.w,host.k,returnWall,true);
          abut(tail.w,tail.k,returnWall);
        }else{
          const joint=host.k?host.w.b:host.w.a;
          tail.w.ends[tail.k].fill(dot(minus(joint,tail.k?tail.w.b:tail.w.a),tail.v));
        }
        for(const e of branches)abut(e.w,e.k,host.w);
        continue;
      }
    }
    for(const {w,k,v} of entries){
      const neighbors=entries.filter(e=>e.w!==w);
      // A through wall keeps its arrises. Terminate the branch at its face.
      if(neighbors.some(e=>dot(e.v,v)<-.9999))continue;
      for(const side of [-1,1]){
        const n=normal(v);
        const other=neighbors.reduce((best,e)=>dot(n,e.v)*side>dot(n,best.v)*side?e:best);
        const cross=dot(n,other.v);
        if(Math.abs(cross)<.01)continue;
        const inset=(side*other.w.width/2+side*dot(v,other.v)*w.width/2)/cross;
        if(Math.abs(inset)<4*Math.max(other.w.width,w.width))
          w.ends[k][side*(k?-1:1)>0?0:1]=Math.min(inset,w.len*.48);
      }
    }
  }
  // Butt joint. Continue one wall past the axis, return the adjacent wall
  // to its inside face. The shared edge stays parallel to the return wall.
  for(const entries of nodes.values()){
    if(entries.length!==2)continue;
    const [main,branch]=entries.slice().sort((a,b)=>
      (b.w.kind==="exterior")-(a.w.kind==="exterior")||b.w.width-a.w.width||
      Math.abs(b.v[1])-Math.abs(a.v[1])||a.w.index-b.w.index);
    if(Math.abs(dot(main.v,branch.v))>.003)continue;
    abut(main.w,main.k,branch.w,true);
    abut(branch.w,branch.k,main.w);
  }
  // An SPZ joint replaces a strip of the facade across both adjoining
  // wall segments. Cap the concrete with 120 mm measured normal to the facade.
  const outer=list.filter(w=>w.kind==="exterior"&&!w.rail);
  for(const w of list){
    if(w.kind==="exterior"||(f.levelHatches?.[w.index]??w.hatch)!=="spz")continue;
    for(const [k,p] of [w.a,w.b].entries()){
      const host=outer.find(h=>onSide(p,h.a,h.b,2)&&Math.abs(dot(h.u,w.u))<.8);
      if(!host||host.width<=120)continue;
      const v=k?w.u.map(x=>-x):w.u,n=normal(host.u),d=dot(n,v);
      const inward=n.map(x=>Math.sign(d)*x),across=normal(w.u);
      const edge=side=>move(p,across,side*w.width/2);
      const dist=(q,depth)=>(depth-host.width/2-dot(minus(q,host.a),inward))/Math.abs(d);
      const ends=[edge(1),edge(-1)];
      const cap=depth=>ends.map(q=>move(q,v,dist(q,depth)));
      const strip=[...cap(120),...cap(0).reverse()];
      (w.caps??=[]).push(strip);
      w.ends[k]=ends.map(q=>dist(q,120));
      for(const h of outer){
        if(Math.abs(dot(host.u,h.u))<.99999||!onSide(p,h.a,h.b,w.width))continue;
        if(Math.abs(dot(minus(p,h.a),inward))>2)continue;
        (h.joints??=[]).push({across,p,half:w.width/2});
      }
    }
  }
  resolveContacts(list);
  wallCache.set(f.levelHatches||key,{list,walls:key,options:o,count:f.walls.length});
  return list;
}
function wallPiece(w,s=0,t=w.len){
  const n=normal(w.u),[a,b]=w.ends;
  const pt=(x,k)=>move(move(w.a,w.u,x),n,k*w.width/2);
  return [pt(s<=.01?a[0]:s,1),pt(t>=w.len-.01?w.len-b[0]:t,1),
          pt(t>=w.len-.01?w.len-b[1]:t,-1),pt(s<=.01?a[1]:s,-1)];
}
// Clip each solid and its plan footprint against the same SPZ boundaries.
function wallPieces(w,s,t){
  const ring=wallPiece(w,s,t);
  // A return shorter than the two cuts lies entirely in its neighbours.
  if(dot(minus(ring[1],ring[0]),w.u)<=.001&&dot(minus(ring[2],ring[3]),w.u)<=.001)return [];
  let pieces=[ring];
  for(const {across,p,half} of w.joints||[]){
    function clip(ring,side){
      const dist=q=>side*dot(minus(q,p),across)-half,ps=[];
      let a=ring.at(-1),x=dist(a);
      for(const b of ring){
        const y=dist(b);
        if((x>0)!==(y>0))ps.push(seg(a,b,x/(x-y)));
        if(y>0)ps.push(b);
        a=b;x=y;
      }
      return ps;
    }
    pieces=pieces.flatMap(ring=>[clip(ring,1),clip(ring,-1)]).filter(r=>r.length>=3);
  }
  for(const cut of w.cuts||[])pieces=pieces.flatMap(ring=>subtractContact(ring,cut));
  // Both walls can compute the same contact by different rotations.
  // Canonicalise below the survey precision before boolean operations.
  return pieces.map(r=>r.map(p=>p.map(x=>Math.round(x*1e6)/1e6)));
}

// The room model, renderer and solids all use the same disjoint polygons.
// Split a convex piece only where the other wall covers positive area.
function subtractContact(ring,cut){
  let inside=ring;
  const outside=[],sign=Math.sign(signedArea(cut));
  for(let i=0;i<cut.length;i++){
    const a=cut[i],b=cut[(i+1)%cut.length],d=length(a,b);
    if(d<1e-6)continue;
    const n=normal(minus(b,a)).map(x=>sign*x/d);
    const keep=[],discard=[];
    let p=inside.at(-1),x=dot(minus(p,a),n);
    for(const q of inside){
      const y=dot(minus(q,a),n);
      if(x*y<0){
        const hit=seg(p,q,x/(x-y));
        keep.push(hit);discard.push(hit);
      }
      if(y>=0)keep.push(q);
      if(y<=0)discard.push(q);
      p=q;x=y;
    }
    if(keep.length<3||Math.abs(signedArea(keep))<.001)return [ring];
    if(discard.length>=3&&Math.abs(signedArea(discard))>.001)outside.push(discard);
    inside=keep;
  }
  return outside;
}
function resolveContacts(walls){
  const priority={exterior:4,shaft:3,party:2,stair:1,interior:0};
  const hosts=[];
  const bounds=r=>[Math.min(...r.map(p=>p[0])),Math.min(...r.map(p=>p[1])),
    Math.max(...r.map(p=>p[0])),Math.max(...r.map(p=>p[1]))];
  for(const w of walls.slice().sort((a,b)=>priority[b.kind]-priority[a.kind]||b.width-a.width||b.len-a.len)){
    let pieces=wallPieces(w);
    if(!pieces.length)continue;
    const [x,y,X,Y]=bounds(pieces.flat());
    for(const {ring,box} of hosts){
      if(box[2]<=x||box[0]>=X||box[3]<=y||box[1]>=Y)continue;
      let changed=false;
      const rest=pieces.flatMap(piece=>{
        const parts=subtractContact(piece,ring);
        if(parts[0]!==piece)changed=true;
        return parts;
      });
      if(changed){
        (w.cuts??=[]).push(ring);
        pieces=rest;
        if(!pieces.length)break;
      }
    }
    for(const ring of pieces)hosts.push({ring,box:bounds(ring)});
  }
}
const hatchNames={timber:"Holzbau",steel:"Stahlbau",masonry:"Mauerwerk",spz:"SPZ · lila",concrete:"Stahlbeton",cross:"Kreuzschraffur",light:"Feine Schraffur",
  insulation:"Dämmung",aerated:"Porenbeton",drywall:"Trockenbau",brick:"Ziegel",
  paving:"Verbundpflaster",decking:"Holzdielen",gravel:"Kies"};
const wallNames={exterior:"Außenwand",interior:"Innenwand",shaft:"Aufzug · Stahlbeton",party:"Wohnungstrennwand · SPZ",stair:"Treppenhaus · SPZ"};
function hatchFor(plan,level,w){
  const name=plan.wallHatches?.[level]?.[w.index];
  return Object.hasOwn(hatchNames,name)?name:w.hatch;
}
let serial=0;
function patterns(svg,only=null,color=""){
  const ns="http://www.w3.org/2000/svg",defs=document.createElementNS(ns,"defs"),id="vp-h"+(++serial)+"-";
  for(const name of only?[only]:Object.keys(hatchNames)){
    const pattern=document.createElementNS(ns,"pattern"),size=({masonry:184,spz:184,cross:184,concrete:128,light:130,insulation:120,brick:200,paving:400,decking:145,gravel:180})[name]||92;
    for(const [key,value] of Object.entries({id:id+name,patternUnits:"userSpaceOnUse",width:size,height:size,patternTransform:["paving","decking","drywall","brick","insulation","gravel"].includes(name)?"rotate(0)":"rotate(45)"}))
      pattern.setAttribute(key,value);
    const bg=document.createElementNS(ns,"rect");
    bg.setAttribute("stroke","none");bg.setAttribute("x",-1);bg.setAttribute("y",-1);
    bg.setAttribute("width",size+2);bg.setAttribute("height",size+2);bg.setAttribute("shape-rendering","crispEdges");bg.setAttribute("fill",/^#[0-9a-f]{6}$/i.test(color)?color:name==="spz"?"#ea9bf9":"#fff");
    const l=document.createElementNS(ns,"path");
    l.setAttribute("d","M16 0V"+size+(name==="concrete"?"M40 0V148M78 52l24 28h-32ZM108 117h19":name==="cross"?"M0 16H"+size:""));
    const motif={
      concrete:"M14 0V128M38 0V45M38 72V128M78 14v18M78 66v34",
      insulation:"M0 60C26 -16 94 -16 60 60S-34 136 0 60M120 60C86 136 26 136 60 60S146 -16 120 60",
      aerated:"M8 0V92M38 20a8 8 0 1 0 16 0a8 8 0 1 0-16 0M56 70h10",
      drywall:"M0 12H92M0 80H92M0 20L92 72M0 72L92 20",
      brick:"M0 1H200M0 101H200M50 0V100M150 100V200",
      paving:"M0 2H400M0 202H400M2 0V400M202 0V400M0 102H200M200 302H400M302 0V200M102 200V400",
      decking:"M0 3H145M0 16H145",
      gravel:"M6 20l22-12 30 18-7 29-34 2zM106 12l47 4 9 44-32 19-30-27zM20 115l38-25 34 22-18 51-50-12zM123 134a17 20 0 1 0 34 0a17 20 0 1 0-34 0"
    };
    if(motif[name])l.setAttribute("d",motif[name]);
    if(name==="timber")l.setAttribute("d","M15 0V92M40 0Q77 46 40 92");
    if(name==="steel")l.setAttribute("d","M10 0V92M28 0V92M46 0V92");
    l.setAttribute("stroke",name==="light"?"#77828c":"#242a30");l.setAttribute("stroke-width",["light","paving","decking","gravel","insulation"].includes(name)?4:7);l.setAttribute("fill","none");
    pattern.append(bg,l);defs.append(pattern);
  }
  svg.append(defs);
  return name=>"url(#"+id+(name==="insulation"||Object.hasOwn(hatchNames,name)?name:"masonry")+")";
}
function hatchControl(host,value,apply,info=""){
  const row=document.createElement("label"),select=document.createElement("select");
  row.className="ap-hatch";row.textContent=info||"Mauerschraffur";select.setAttribute("aria-label","Mauerschraffur");
  for(const [key,name] of Object.entries(hatchNames))select.add(new Option(name,key));
  select.value=value;
  const preview=document.createElementNS("http://www.w3.org/2000/svg","svg");
  preview.setAttribute("width",46);preview.setAttribute("height",28);
  preview.setAttribute("aria-hidden","true");preview.setAttribute("class","ap-swatch");
  const refresh=()=>{
    preview.replaceChildren();
    const scale=["paving","decking","gravel"].includes(select.value)?2:1;
    preview.setAttribute("viewBox","0 0 "+460*scale+" "+280*scale);
    const chip=document.createElementNS(preview.namespaceURI,"rect");
    chip.setAttribute("width","100%");chip.setAttribute("height","100%");
    chip.setAttribute("fill",patterns(preview,select.value)(select.value));preview.append(chip);
  };
  refresh();
  select.value=value;
  select.onchange=async e=>{
    refresh();
    e.stopPropagation();select.disabled=true;
    try{await apply(select.value);value=select.value}
    catch(err){select.value=value;select.setCustomValidity(err.message);select.reportValidity()}
    finally{select.disabled=false}
  };
  row.append(preview,select);host.append(row);
}
function wallInfo(w){return wallNames[w.kind]+" · "+(w.width/10).toLocaleString("de-DE")+" cm"}
function openings(host,plan,storeys,apply,level=0,focus="",context=null){
  const wall=/^wall\d+$/.test(focus)&&wallSpecs(floor(plan,level))[Number(focus.slice(4))];
  if(wall)hatchControl(host,hatchFor(plan,level,wall),async name=>{
    const wallHatches={...plan.wallHatches,[level]:{...plan.wallHatches?.[level],[wall.index]:name}};
    const updated={...plan,wallHatches};await apply(updated);plan=updated;
  },"Mauerschraffur · "+wallInfo(wall));
  const box=document.createElement("details");
  box.className="ap-operate";
  box.innerHTML='<summary>Fenster und Türen</summary><div><select aria-label="Geschoss"></select><select aria-label="Öffnung"></select><button type="button"></button><output></output></div>';
  const [levels,list]=box.querySelectorAll("select"),button=box.querySelector("button"),out=box.querySelector("output");
  for(let i=0;i<storeys.count;i++)levels.add(new Option(i?i+". OG":"EG",i));
  levels.value=String(level);
  function paint(){
    const f=floor(plan,+levels.value);
    const open=opened(plan,+levels.value,list.value,f);
    button.disabled=!list.value;
    button.textContent=open?"Schließen":"Öffnen";
  }
  function refresh(){
    const k=+levels.value,f=floor(plan,k);
    list.replaceChildren();
    f.windows.forEach((op,i)=>list.add(new Option((op.balcony&&k?"Balkontür ":"Fenster ")+(i+1)+" · "+op.owner,"window"+i)));
    f.doors.forEach((d,i)=>{
      if(d.kind==="lift"||k&&d.kind==="entry")return;
      list.add(new Option((d.name||({entry:"Haustür",stair:"Treppe",unit:"Wohnungstür"})[d.kind]||"Tür")+" · "+d.owner,"door"+i));
    });
    if([...list.options].some(o=>o.value===focus)){list.value=focus;box.open=true}
    paint();
  }
  box.onchange=e=>{e.stopPropagation();if(e.target===levels){focus="";refresh()}else paint()};
  button.onclick=async()=>{
    button.disabled=true;
    const k=+levels.value,key=list.value,state={...plan.openStates};
    state[k]={...state[k],[key]:!opened(plan,k,key,floor(plan,k))};
    const updated={...plan,openStates:state};
    try{await apply(updated);plan=updated;out.textContent=""}
    catch(err){out.textContent=err.message}
    finally{paint()}
  };
  if(context)root.VPPlan.sheetControls?.(host,()=>plan,storeys,level,context,async updated=>{
    await apply(updated);plan=updated;
  });
  host.append(box);takeoff(host,plan,storeys);refresh();return box;
}
function opened(plan,i,key,f){
  return plan.openStates?.[i]?.[key]??(key.startsWith("door")||!!(i&&f.windows[+key.slice(6)]?.balcony));
}
// Join only neighbouring platforms on the same straight facade. Both doors
// remain independently operable, with a single railing around the outside.
function platforms(f){
  const spans=[];
  f.windows.forEach((op,i)=>{
    if(!op.balcony)return;
    const p=balcony(op,f.options),n=op.normal,t=[n[1],-n[0]];
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
    const axis=dot(n,p[0]),xs=p.slice(0,2).map(a=>dot(a,t));
    spans.push({i,n,t,axis,min:Math.min(...xs),max:Math.max(...xs),depth:op.balcony+f.options.wall/2});
  });
  const result=[];
  for(const s of spans.sort((a,b)=>a.min-b.min)){
    const prev=result.find(v=>length(v.n,s.n)<.00001&&Math.abs(v.axis-s.axis)<2&&s.min-v.max<1000&&v.depth===s.depth);
    if(prev)prev.max=Math.max(prev.max,s.max);else result.push(s);
  }
  const map=new Map();
  for(const s of result){
    const pt=(x,d)=>s.t.map((v,k)=>v*x+s.n[k]*(s.axis+d));
    map.set(s.i,[pt(s.min,0),pt(s.max,0),pt(s.max,s.depth),pt(s.min,s.depth)]);
  }
  return map;
}
// rise is the structural clear height (OK Rohboden to UK Decke).
const slabDepth=f=>Math.max(100,Math.min(1000,Number(f?.options?.slab)||200));
function levels(plan,spec){
  const z=[0];
  for(let i=0;i<spec.count;i++)z.push(z[i]+spec.rise+slabDepth(floor(plan,i)));
  return z;
}
const signedArea=r=>r.reduce((s,[x,y],i)=>{const [a,b]=r[(i+1)%r.length];return s+x*b-a*y},0)/2;
const perimeter=r=>r.reduce((s,a,i)=>s+length(a,r[(i+1)%r.length]),0);
function insetRing(r,inset){
  const sign=Math.sign(signedArea(r));
  const edges=r.map((a,i)=>{
    const b=r[(i+1)%r.length],u=minus(b,a).map(x=>x/(length(a,b)||1)),n=normal(u);
    return {u,n,offset:sign*(typeof inset==="number"?inset:inset(a,b,i))};
  });
  return r.map((p,i)=>{
    const a=edges[(i+r.length-1)%r.length],b=edges[i],q=move(p,b.n,b.offset);
    const cross=dot(b.u,a.n);
    if(Math.abs(cross)<.001)return q;
    const t=(a.offset-dot(minus(q,p),a.n))/cross;
    return Math.abs(t)<2000?move(q,b.u,t):q;
  });
}
function slabProfile(f,open,below=f){
  const specs=open?(below.walls===f.walls?wallSpecs(f):wallSpecs(f).concat(wallSpecs(below))):[];
  const half=(f.options.wall||365)/2;
  const outer=f.outline.points,inside=f.outline.holes||[];
  const edges=[outer,...inside].map((r,i)=>{
    const sign=i?1:-1;
    return {edge:insetRing(r,sign*half),core:insetRing(r,sign*(half-120))};
  });
  const voids=[];
  function opening(r,kind){
    if(!r?.length)return;
    const points=insetRing(r,(a,b)=>{
      // A wall may be split into several spans at a landing or doorway.
      // Test their full overlap on both storeys, not just the centre point.
      let inset=kind==="Aufzug"?100:0;
      for(const w of specs){
        if(w.rail)continue;
        const n=normal(w.u),v=minus(a,w.a),q=minus(b,w.a);
        if(Math.abs(dot(v,n))>2||Math.abs(dot(q,n))>2)continue;
        const x=dot(v,w.u),y=dot(q,w.u);
        if(Math.min(w.len,Math.max(x,y))-Math.max(0,Math.min(x,y))>2)inset=Math.max(inset,w.width/2);
      }
      return inset;
    });
    if(Math.abs(signedArea(points))>1)voids.push({kind,points});
  }
  if(open)for(const c of f.cores){
    // Leave concrete under the storey landing. Split the stair and lift
    // openings so the intervening shaft wall also has a full bearing.
    const [a,b,d,e]=c.corners;
    if(!c.noStair)opening([seg(a,b,.25),b,d,seg(e,d,.25)],"Treppe");
    for(const shaft of c.shafts)opening(shaft,"Aufzug");
  }
  return {edges,points:edges[0].core,holes:edges.slice(1).map(e=>e.core).concat(voids.map(v=>v.points)),voids};
}
// mm, relative to the top of the structural base. The vertical rim is separate.
function foundationProfile(plan,spec){
  const ring=floor(plan,0).outline.points;
  const outer=insetRing(ring,-250),inner=insetRing(ring,250);
  const plateMm=spec.baseThicknessMm??plan.options?.baseThicknessMm??250;
  return {plateMm,insulationMm:120,gravelMm:150,widthMm:500,heightMm:1000,outer,inner};
}
function quantities(plan,spec){
  const rows=[];
  for(let i=0;i<=spec.count;i++){
    const f=floor(plan,Math.min(i,spec.count-1)),s=slabProfile(f,i>0&&i<spec.count,i?floor(plan,i-1):f);
    const mm=i?slabDepth(floor(plan,i-1)):foundationProfile(plan,spec).plateMm;
    const area=r=>Math.abs(signedArea(r))/1e6;
    const net=area(s.points)-s.holes.reduce((n,r)=>n+area(r),0);
    const insulation=s.edges.reduce((n,e)=>n+Math.abs(area(e.edge)-area(e.core)),0);
    const openings=s.voids.map(v=>({kind:v.kind,area:area(v.points),length:perimeter(v.points)/1000,
      formwork:perimeter(v.points)*mm/1e6}));
    rows.push({name:i?"Decke über "+(i===1?"EG":(i-1)+". OG"):"Bodenplatte",mm,net,volume:net*mm/1000,
      insulation:insulation*mm/1000,openings});
    if(!i){
      const g=foundationProfile(plan,spec);
      rows[0].foundation={xps:net*g.insulationMm/1000,gravel:net*g.gravelMm/1000,
        concrete:(area(g.outer)-area(g.inner))*g.heightMm/1000};
    }
  }
  return rows;
}
// Opening widths in mm. Count each built window once, irrespective of its leaves.
// Entry doors in a landing layout become windows on the upper floors.
function windowTakeoff(plan,spec){
  const rows=[];
  for(let i=0;i<spec.count;i++){
    const f=floor(plan,i);
    function add(op,key){
      if(op.leaves===0)return;
      const width=length(op.a,op.b);
      const box=shadeBox({...op,kind:"window"},f.options.wall||365,0);
      const hasSill=windowSill(op,f.options)>0;
      rows.push({level:i,key,width,hasSill,screen:op.insectScreen===true,shade:box?op.shade:null,box:box?.length||0});
    }
    f.windows.forEach((op,j)=>add(op,"window"+j));
    if(i&&f.mode==="landing")f.doors.forEach((op,j)=>{
      if(op.kind==="entry")add({...op,sill:op.sill??900},"landingWindow"+j);
    });
  }
  return rows;
}
function takeoff(host,plan,spec){
  const box=document.createElement("details");
  box.className="ap-quantities";
  box.innerHTML="<summary>Massenermittlung</summary>";
  box.ontoggle=()=>{
    if(!box.open||box.childElementCount>1)return;
    const rows=quantities(plan,spec),fmt=n=>n.toLocaleString("de-DE",{minimumFractionDigits:2,maximumFractionDigits:2});
    const add=(tag,s)=>{const el=document.createElement(tag);el.textContent=s;box.append(el)};
    let total=0,net=0,volume=0,n=0;
    for(const r of rows){
      add("b",r.name+" · "+r.mm/10+" cm");
      add("div",fmt(r.net)+" m² netto · "+fmt(r.volume)+" m³ Beton");
      add("div",(r===rows[0]?"Perimeterdämmung am Rand":"Deckenranddämmung")+" · 12 cm · "+fmt(r.insulation)+" m³");
      if(r.foundation){
        add("div","Perimeterdämmung unter Platte · 12 cm · "+fmt(r.net)+" m² · "+fmt(r.foundation.xps)+" m³");
        add("div","Frostschutzkies · 15 cm · "+fmt(r.foundation.gravel)+" m³");
        add("div","Streifenfundament · 50 × 100 cm · "+fmt(r.foundation.concrete)+" m³ Beton");
      }
      net+=r.net;volume+=r.volume;
      for(const v of r.openings){
        add("div",v.kind+" · "+fmt(v.area)+" m² Abzug · "+fmt(v.length)+" m Rand · "+fmt(v.formwork)+" m² Schalung");
        total+=v.formwork;n++;
      }
    }
    add("b","Platten gesamt · "+fmt(net)+" m² · "+fmt(volume)+" m³");
    add("div",n+" Öffnungen · "+fmt(total)+" m² Leibungsschalung");
    const windows=windowTakeoff(plan,spec);
    if(windows.length){
      const meters=mm=>(mm/1000).toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})+" m";
      const total=rows=>meters(rows.reduce((s,r)=>s+r.width,0));
      const widths=new Map();
      for(const {width} of windows){
        const mm=Math.round(width);
        widths.set(mm,(widths.get(mm)||0)+1);
      }
      add("b","Fenster · "+windows.length+" St · "+total(windows));
      add("div",[...widths].sort(([a],[b])=>a-b).map(([mm,count])=>count+" × "+meters(mm)).join(" · "));
      const sills=windows.filter(w=>w.hasSill);
      if(sills.length){
        const quantity=total(sills);
        add("div","Fensterbank innen · "+quantity);
        add("div","Fensterbank außen · "+quantity);
      }
      const screens=windows.filter(w=>w.screen);
      if(screens.length)add("div","Insektenschutz · "+screens.length+" St · "+total(screens));
      for(const [type,title] of [["roller","Rollladenkasten"],["blind","Jalousiekasten"]]){
        const boxes=windows.filter(w=>w.shade===type);
        if(boxes.length)add("div",title+" · "+meters(boxes.reduce((s,r)=>s+r.box,0)));
      }
    }
    const sums=new Map();
    const sum=(key,value)=>sums.set(key,(sums.get(key)||0)+value);
    for(let i=0;i<spec.count;i++){
      const f=floor(plan,i);
      const rooms=f.rooms||[],owners=new Set(rooms.map(r=>r.owner));
      for(const r of [...rooms,...f.units.filter(u=>!owners.has(u.id)),...(f.halls||[f.hall])]){
        if(!r||r.removed)continue;
        const holes=r.holes||[];
        if(spec.floorBuildUps?.[i]!==0)sum("Randdämmstreifen",[r.points,...holes].reduce((s,p)=>s+perimeter(p),0)/1000);
        const finish=roomStamp(r)[2];
        if(finish!=="ohne Belag")sum("Belag · "+finish,(Math.abs(signedArea(r.points))-holes.reduce((s,p)=>s+Math.abs(signedArea(p)),0))/1e6);
      }
    }
    for(const [name,value] of sums)add("div",name+" · "+fmt(value)+(name.startsWith("Belag")?" m²":" m"));
  };
  host.append(box);
}
function automaticHead(op,o){
  if(typeof op.autoHead==="boolean")return op.autoHead;
  // Older generated plans stored the stock glass height, measured from FOK.
  return op.owner!=="Manuell"&&(op.height==null||
    Math.abs(op.height+(op.sill??(o.style==="full"||op.balcony?0:o.sill))-o.height-o.sill)<.01);
}
function windowSill(op,o){
  return op.sill??(o.style==="full"||op.balcony?0:o.sill);
}
function openingLevels(op,o,rise,finish){
  if(op.kind!=="window")return {bottom:finish,top:Math.min(rise,finish+(op.height||(op.kind==="door"?2020:2100)))};
  const sill=windowSill(op,o);
  const bottom=sill===0?0:finish+sill;
  const top=automaticHead(op,o)?rise-300:bottom+(op.height??o.height);
  return {bottom,top:Math.min(rise,Math.max(bottom,top))};
}
// Draw exposed edges only. Keep the underlying closed paths for hit testing,
// wall-specific hatching and selection. Partial overlaps occur at T joints.
function roomStamp(r){
  const finish=({tiles:"Fliesen",parquet:"Parkett",carpet:"Teppich",vinyl:"Vinyl",stone:"Naturstein",concrete:"Sichtbeton"})[r.finish]||"ohne Belag";
  return [r.name||"Raum",r.heating?"mit FBH":"ohne FBH",finish,Number(r.area||0).toFixed(2).replace(".",",")+" m²"];
}
// Dimensions in mm. The integrated housing follows the opening, never the moving sash.
// A 10 mm face projects beyond the facade so it remains visible without z-fighting.
function shadeBox(op,width,top){
  if(op.kind!=="window"||op.leaves===0||!["roller","blind"].includes(op.shade))return null;
  const {a,b}=op,L=length(a,b);
  if(!L||!(width>0))return null;
  const n=op.normal||[(a[1]-b[1])/L,(b[0]-a[0])/L];
  const edge=t=>move(seg(a,b,t),n,5);
  return {points:ribbon(edge(-250/L),edge(1+250/L),width+10),length:L+500,height:300,y:top,
    color:op.shade==="roller"?"#758390":"#506478"};
}
function shadeText(op){return op.shade==="blind"?"Jalousie":op.shade==="roller"?"Rollo":"ohne Rollo"}
function exposedEdges(rings,materials=[]){
  // Clip each edge against the other convex wall pieces. Projecting on
  // collinear edges alone misses a short return ending inside a thicker wall.
  const result=rings.map(()=>[]),pieces=[],edges=[],eps=.05;
  for(const [index,ps] of rings.entries())for(const ring of ps){
    const sign=Math.sign(signedArea(ring));
    if(!sign)continue;
    const piece={index,sides:[],lo:Infinity,hi:-Infinity,top:Infinity,bottom:-Infinity};
    ring.forEach((a,k)=>{
      const b=ring[(k+1)%ring.length],d=length(a,b);
      if(d<=eps)return;
      const u=minus(b,a).map(x=>x/d),n=normal(u).map(x=>x*sign);
      const e={piece,index,a,b,d,u,n,lo:Math.min(a[0],b[0]),hi:Math.max(a[0],b[0]),
        top:Math.min(a[1],b[1]),bottom:Math.max(a[1],b[1])};
      piece.lo=Math.min(piece.lo,e.lo);piece.hi=Math.max(piece.hi,e.hi);
      piece.top=Math.min(piece.top,e.top);piece.bottom=Math.max(piece.bottom,e.bottom);
      piece.sides.push(e);edges.push(e);
    });
    pieces.push(piece);
  }
  pieces.sort((a,b)=>a.lo-b.lo);
  for(const e of edges)for(const p of pieces){
    if(p.lo>e.hi+eps)break;
    if(p===e.piece||p.hi<e.lo-eps||p.bottom<e.top-eps||p.top>e.bottom+eps)continue;
    let a=0,b=e.d;
    for(const side of p.sides){
      const v=dot(e.u,side.n),h=dot(minus(e.a,side.a),side.n);
      const mid=dot(minus(side.a,e.a),e.u)+dot(e.u,side.u)*side.d/2;
      if(Math.abs(v)<1e-7||Math.abs(v)<.001&&Math.abs(v)*Math.min(e.d,side.d)<eps&&Math.abs(h+mid*v)<eps){
        // Suppress seams within one material. Keep exactly one visible
        // change of material, on the face drawn last.
        const gap=h+mid*v,parallel=dot(e.n,side.n)>0;
        if(gap < -eps || Math.abs(gap)<=eps && (parallel?e.index<p.index:
          e.index>p.index&&materials[e.index]!==materials[p.index])){b=0;break}
      }else if(v>0)a=Math.max(a,-h/v);
      else b=Math.min(b,-h/v);
      if(b<=a+eps)break;
    }
    if(b>a+eps)(e.cover??=[]).push([a,b]);
  }
  for(const e of edges){
    let s=0;
    for(const [a,b] of (e.cover||[]).sort((a,b)=>a[0]-b[0]).concat([[e.d,e.d]])){
      if(a>s+.05)result[e.index].push([move(e.a,e.u,s),move(e.a,e.u,a)]);
      s=Math.max(s,b);
    }
  }
  return result;
}
const floorFinish=(spec,i)=>Math.min(Math.max(0,spec.rise-2150),spec.floorBuildUps?.[i]??(i?160:170));
// The top floor displays the arriving flight. Other plans show the run up
// from this floor's finished surface to the next finished surface.
function stairHeight(plan,spec,level){
  const i=level>0&&level===spec.count-1?level-1:level;
  const f=plan.overrides?.find(r=>r.levels.includes(i))?.value||plan;
  return spec.rise+slabDepth(f)+floorFinish(spec,i+1)-floorFinish(spec,i);
}
function stairFlight(core,flightHeight){
  const steps=Math.max(3,Math.min(40,Math.round(core.steps||flightHeight/350)||8));
  const [a,b]=core.corners,risers=steps*2;
  return {steps,risers,jump:flightHeight/risers,going:length(a,b)*.5/steps};
}
function stairStamp(parent,[x,y],{risers,jump,going},maxWidth,maxHeight){
  if(!(risers>0&&jump>0&&going>0&&maxWidth>0&&maxHeight>0))return;
  const cm=mm=>(Math.round(mm+1e-6)/10).toFixed(1).replace(".",",")+" cm";
  const lines=[risers+" Steigungen","Stufenhöhe "+cm(jump),"Auftritt "+cm(going)];
  const font=Math.min(145,maxWidth/10.3,maxHeight/3.9);
  const add=(host,tag,attrs)=>{
    const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    host.append(el);return el;
  };
  const stamp=add(parent,"g",{class:"ap-stair-stamp","pointer-events":"none","aria-label":lines.join(", ")});
  add(stamp,"rect",{x:x-5.15*font,y:y-1.95*font,width:10.3*font,height:3.9*font,fill:"#fff",stroke:"none"});
  const text=add(stamp,"text",{x,y,"font-size":font,"font-family":"Arial, sans-serif","text-anchor":"middle",fill:"#172838",stroke:"none"});
  for(const [k,line] of lines.entries())add(text,"tspan",{x,dy:k?1.18*font:-.84*font}).textContent=line;
}
function drawing(plan,project=v=>v,labels=false,level=0,mode="architecture",part="",storeys={rise:plan.options.rise}){
  const source=plan;
  plan=floor(plan,level);
  const ns="http://www.w3.org/2000/svg",group=document.createElementNS(ns,"g");
  group.setAttribute("class","ap-drawing");
  group.setAttribute("stroke-dasharray","none");
  const add=(tag,attrs)=>{
    const el=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    group.append(el);return el;
  };
  const path=ps=>"M"+ps.map(v=>project(v).join(",")).join("L");
  function region(r,c,id){
    if(r.removed)return;
    if(!uses&&!id.startsWith("balcony"))c=r.fill===true&&/^#[0-9a-f]{6}$/i.test(r.color)?r.color:"transparent";
    const surface=add("path",{d:[r.points,...(r.holes||[])].map(ps=>path(ps)+"Z").join(" "),"fill-rule":"evenodd",
      fill:part===id?"#91c3ff":c,stroke:"none","data-part":id});
    if(r.phase==="demolition"&&part!==id){surface.setAttribute("stroke","#ba3730");surface.setAttribute("stroke-width",24);surface.setAttribute("stroke-dasharray","70 40")}
  }
  function line(points,color,width,id){
    add("path",{d:path(points),stroke:id&&part===id?"#075dce":color,fill:"none","stroke-width":width,"data-part":id||""});
  }
  add("path",{class:"ap-perimeter",d:path(plan.outline.points)+"Z",fill:"none",stroke:"none"});
  const uses=mode==="units"||!labels;
  (plan.halls||[plan.hall]).forEach((r,i)=>{
    const id=i?"hall"+i:"hall";
    region(r,uses?"#f4e3bf":"#f2e7d7",id);
    if(!r.removed&&r.name&&labels&&r.points?.length){
      const [x,y]=project(r.stampPosition||r.label||r.points.reduce((s,p)=>s.map((v,k)=>v+p[k]/r.points.length),[0,0]));
      add("text",{x,y,"font-size":320,"text-anchor":"middle",fill:"#263e57",stroke:"none","data-part":id}).textContent=r.name;
    }
  });
  for(const [i,u] of plan.units.entries()){
    if(u.removed)continue;
    region(u,uses?palette[i%palette.length]:["#f2f7fc","#f5faf7","#fcf7f0"][i%3],"room"+i);
    if(labels&&(uses||!plan.rooms?.some(q=>q.owner===u.id))){
      const xy=u.stampPosition||u.label||u.points.reduce((s,v)=>s.map((x,j)=>x+v[j]/u.points.length),[0,0]);
      const [x,y]=project(xy);
      const text=add("text",{x,y,"data-part":"room"+i,"font-size":570,"font-weight":600,"text-anchor":"middle",fill:"#193855",stroke:"none"});
      const name=document.createElementNS(ns,"tspan");
      name.setAttribute("x",x);name.setAttribute("dy",-210);
      name.textContent=({housing:"Wohnung",office:"Büro",hotel:"Zimmer"})[plan.options.kind]||"Einheit";
      name.textContent=u.name||name.textContent+" "+(i+1);
      const area=document.createElementNS(ns,"tspan");
      area.setAttribute("x",x);area.setAttribute("dy",700);
      area.setAttribute("font-size",510);area.setAttribute("font-weight",400);
      area.textContent=u.area.toFixed(1).replace(".",",")+" m²";
      text.append(name,area);
    }
  }
  if(!uses)for(const [i,r] of (plan.rooms||[]).entries()){
    const color=({"Schlafen":"#e7effc","Kind 1":"#eee9fc","Kind 2":"#f8e8f2","Familienraum":"#faf2e5","Küche":"#edf5e6","Bad/WC":"#dceff4","Flur":"#e6e3db"})[r.name]||"#faf2e5";
    region(r,color,"space"+i);
    const [cx,cy]=project(r.stampPosition||r.label),font=Math.min(150,(r.font||320)*.5);
    const lines=roomStamp(r),x=cx-Math.min(6,Math.max(...lines.map(s=>s.length))*.23)*font,y=cy-1.22*font;
    const text=add("text",{x,y,"font-size":font,"text-anchor":"start",fill:"#172838",stroke:"none","data-part":"space"+i});
    for(const [k,line] of lines.entries()){
      const sub=document.createElementNS(ns,"tspan");
      sub.setAttribute("x",x);sub.setAttribute("dy",k?font*1.12:0);sub.textContent=line;
      text.append(sub);
    }
  }
  for(const [index,c] of plan.cores.entries()){
    // The core also contains lift shafts. The stair has its own hit surface.
    if(!c.noStair)region({...c,points:c.stairs?.length?c.stairs:c.corners,holes:[]},"#d1dce4","stair"+index);
    let detail="stair"+index;
    for(const [j,shaft] of c.shafts.entries()){
      detail="lift"+index+"-"+j;
      region({points:shaft},"#dcd3eb","lift"+index+"-"+j);
      if(shaft.length===4)for(let k=0;k<2;k++)line([shaft[k],shaft[k+2]],"#7d6a98",32,detail);
    }
    if(c.noStair)continue;
    detail="stair"+index;
    const [a,b,d,e]=c.reverse?[...c.corners.slice(2),...c.corners.slice(0,2)]:c.corners;
    const at=(x,z)=>seg(seg(a,b,x),seg(e,d,x),z);
    const flight=stairFlight(c,stairHeight(source,storeys,level)),n=flight.steps;
    if(c.name){
      const [x,y]=project(at(.5,.5));
      add("text",{x,y,"font-size":230,"text-anchor":"middle",fill:"#263e57",stroke:"#fff","stroke-width":32,"paint-order":"stroke","data-part":detail}).textContent=c.name;
    }
    for(let i=0;i<=n;i++)line([at(.25+i*.5/n,0),at(.25+i*.5/n,1)],"#5b6d84",28,detail);
    line([at(.25,.5),at(.75,.5)],"#445471",70,detail);
    line([at(.15,.25),at(.87,.25),at(.87,.75),at(.15,.75)],"#26435e",40,detail);
    line([at(.24,.65),at(.15,.75),at(.24,.85)],"#26435e",40,detail);
    if(labels){
      // Use the free space on the approach landing, clear of the return arrow.
      const size=Math.min(.22*length(a,b),.44*length(a,e));
      stairStamp(group,project(at(.125,.55)),flight,size,size);
    }
  }
  const paint=patterns(group);
  if(level>0)platforms(plan).forEach((points,i)=>{
    region({points},paint("decking"),"balcony"+i);
    line([points[1],points[2],points[3],points[0]],"#467b81",72,"balcony"+i);
    if(!labels)return;
    // The merged platform starts on the wall axis. Measure only its usable projection.
    const host=plan.windows[i],width=length(points[0],points[1]),depth=host.balcony;
    const center=seg(seg(points[0],points[1],.5),seg(points[3],points[2],.5),1-depth/(2*length(points[1],points[2])));
    const [x,y]=project(center),lines=[host.balconyName||"Balkon",(width*depth/1e6).toFixed(2).replace(".",",")+" m²"];
    const columns=Math.max(...lines.map(s=>s.length))*.61+1;
    const font=Math.min(150,Math.min(width,depth)*.88/columns),w=font*columns;
    const stamp=add("g",{class:"ap-balcony-stamp","data-part":"balcony"+i});
    const back=add("rect",{x:x-w/2,y:y-1.42*font,width:w,height:2.84*font,fill:"#fff",stroke:"none"});
    const text=add("text",{x,y,"font-size":font,"text-anchor":"middle",fill:"#172838",stroke:"none"});
    for(const [k,line] of lines.entries()){
      const span=document.createElementNS(ns,"tspan");
      span.setAttribute("x",x);span.setAttribute("dy",k?1.14*font:-.22*font);span.textContent=line;
      text.append(span);
    }
    stamp.append(back,text);
  });
  const specs=wallSpecs(plan);
  function stroke(ps,id,width=14,fill="none",close=false,dash=""){
    const selected=part===id&&id;
    const p=add("path",{d:typeof ps==="string"?ps:path(ps)+(close?"Z":""),stroke:selected?"#0652cb":"#17222f",fill,
      "stroke-width":selected?Math.max(width,24):width,"data-part":id});
    p.style.strokeLinejoin="miter";
    if(dash)p.style.strokeDasharray=dash;
    return p;
  }
  const rings=specs.map(w=>wallPieces(w)),visible=exposedEdges(rings,specs.map(w=>hatchFor(source,level,w)));
  for(const w of specs){
    const id="wall"+w.index;
    const hatch=hatchFor(source,level,w);
    const item=plan.walls[w.index];
    const outline=rings[w.index].map(r=>path(r)+"Z").join(" ");
    const el=stroke(outline,id,0,item.fill===true?patterns(group,hatch,item.color)(hatch):paint(hatch));
    el.setAttribute("stroke","none");
    if(visible[w.index].length){
      const edge=stroke(visible[w.index].map(path).join(" "),id,16);
      edge.setAttribute("stroke-linecap","square");
      if(item.phase==="demolition"&&part!==id){edge.setAttribute("stroke","#b22d25");edge.style.strokeDasharray="64 32"}
    }
    if(id===part){
      const tint=stroke(outline,id,15,"#1976ff");
      tint.setAttribute("fill-opacity",.48);
      tint.setAttribute("pointer-events","none");
      tint.setAttribute("data-selected-wall","true");
    }
    for(const cap of w.caps||[])stroke(cap,id,12,paint("insulation"),true);
    el.setAttribute("data-construction",w.kind);el.setAttribute("data-thickness",w.width);
    el.setAttribute("data-hatch",hatch);
  }
  function opening(op,id,glass){
    const w=specs[op.wall];if(!w)return;
    const L=length(op.a,op.b);if(L<2)return;
    const u=minus(op.b,op.a).map(x=>x/L),n=normal(u),half=w.width/2;
    const at=(x,y)=>move(move(op.a,u,x),n,y);
    const box=(x,y,X,Y,fill="#fff",width=12)=>stroke([at(x,y),at(X,y),at(X,Y),at(x,Y)],id,width,fill,true);
    const open=op.category!=="fixed"&&opened(source,level,id,plan);
    // Reveal faces are measured from the host, never from a generic opening depth.
    const fill=op.fill===true&&/^#[0-9a-f]{6}$/i.test(op.color)?op.color:"#fff";
    box(0,-half,L,half,part===id?"#b7d9ff":fill,glass?12:0);
    if(op.phase==="demolition"&&part!==id){
      const border=box(0,-half,L,half,"none",25);
      border.setAttribute("stroke","#b22d25");border.style.strokeDasharray="64 32";
    }
    if(op.leaves===0){for(const x of [0,L])stroke([at(x,-half),at(x,half)],id);return}
    if(glass){
      const inset=Math.min(48,half*.64);
      for(const x of [0,L-55])box(x,-inset,x+55,inset);
      const swing=open&&op.normal;
      const right=op.hinge==="right",start=at(right?L-56:56,0);
      const far=swing?move(start,op.normal,112-L):at(right?56:L-56,0);
      const nLeaf=swing?normal(op.normal):n;
      const full=(op.sill??(plan.options.style==="full"||op.balcony?0:plan.options.sill))===0;
      const pt=(t,s)=>move(seg(start,far,t),nLeaf,s);
      const count=op.leaves===2?2:op.leaves===1?1:L>1580?2:1,sign=op.normal&&dot(n,op.normal)>0?-1:1;
      for(let j=0;j<count;j++){
        const a=j/count+.006,b=(j+1)/count-.006;
        stroke([pt(a,-31),pt(b,-31),pt(b,31),pt(a,31)],id,11,op.fill===false?"none":"#e8f4fa",true);
        stroke([pt(a,0),pt(b,0)],id,6);
        if(!swing&&op.category!=="fixed"){
          const hinge=j?b:a,end=j?a:b;
          const tip=pt(hinge+Math.cos(.675)*(end-hinge),sign*(b-a)*(L-112)*Math.sin(.675));
          stroke([pt(hinge,0),tip],id,10,"none",false,full?"":"32 32");
          const arc=Array.from({length:10},(_,i)=>{const angle=i*.075;return pt(hinge+(end-hinge)*Math.cos(angle),sign*Math.sin(angle)*(b-a)*(L-112))});
          stroke(arc,id,9,"none",false,full?"":"26 37");
        }
      }
      if(labels){
        const label=shadeText(op),font=Math.min(122,(L-80)/(label.length*.55),half*.65);
        const [x,y]=project(at(L/2,-sign*(half+font*1.08)));
        const vec=minus(project(op.b),project(op.a));
        let angle=Math.atan2(vec[1],vec[0])*180/Math.PI;
        if(angle>90||angle<=-90)angle+=180;
        add("text",{x,y,transform:"rotate("+angle+" "+x+" "+y+")","font-size":font,"dominant-baseline":"middle","text-anchor":"middle",fill:"#162739",stroke:"none","data-part":id}).textContent=label;
      }
      if(op.sill>0)box(-12,-sign*half,L+12,-sign*(half+42),"#f9fafc",8);
      return;
    }
    const outer=(op.category||op.kind)==="entry"||op.kind==="lift";
    for(const x of [0,L-52]){
      if(outer)box(x,-half,x+52,half);
      else{
        box(x,-half-20,x+52,half+20);
        box(x===0?-32:L-52,-half-22,x===0?52:L+32,-half+2);
        box(x===0?-32:L-52,half-2,x===0?52:L+32,half+22);
      }
    }
    if(outer)stroke([at(52,-half),at(L-52,-half)],id,9,"none",false,"50 24");
    const panels=leaves(plan,op);
    if(!panels.length){box(52,-25,L-52,25);return}
    for(const panel of panels){
      const end=open?panel.end:panel.arc(0);
      if(outer)stroke(ribbon(panel.hinge,end,62),id,12,fill,true);
      else stroke([panel.hinge,end],id,18);
      stroke(Array.from({length:29},(_,i)=>panel.arc(Math.PI*i/56)),id,12,"none",false,open?"":"42 32");
    }
  }
  plan.windows.forEach((op,i)=>opening(op,"window"+i,true));
  plan.doors.forEach((op,i)=>{
    if(!level||op.kind!=="entry")opening(op,"door"+i,false);
    else if(plan.mode==="landing")opening({...op,sill:op.sill??900},"landingWindow"+i,true);
  });
  return group;
}
function ribbon(a,b,w){
  const k=w/length(a,b)/2,dx=(a[1]-b[1])*k,dz=(b[0]-a[0])*k;
  return [[a[0]+dx,a[1]+dz],[b[0]+dx,b[1]+dz],[b[0]-dx,b[1]-dz],[a[0]-dx,a[1]-dz]];
}
// Build one non-indexed mesh with vertex colours. Ranges let physics skip other storeys.
function geometry(T,plan,storeys,at,mode="architecture",level=-1,gap=0,highlight="",highlightLevel=level,hiddenLevels=[],preview=false,capture=null){
  const ranges=[],colors=new Map();
  let color,size=0,pos=new Float32Array(32768),rgb=new Float32Array(32768);
  function reserve(extra){
    if(size+extra<=pos.length)return;
    const capacity=Math.max(size+extra,pos.length*2);
    if(capacity>33554432)throw Error("Bitte Modell in Gebäudeabschnitte aufteilen.");
    const p=new Float32Array(capacity),c=new Float32Array(capacity);
    p.set(pos);c.set(rgb);pos=p;rgb=c;
  }
  // Both hosts provide affine placement. Compute their transform once per building.
  const basePoint=at([0,0],0);
  const axis=v=>at(v,0).map((x,i)=>(x-basePoint[i])/1000);
  const X=axis([1000,0]),Z=axis([0,1000]);
  const place=([x,z],h)=>[basePoint[0]+x*X[0]+z*Z[0],basePoint[1]+h/1000,basePoint[2]+x*X[2]+z*Z[2]];
  let part,sections,highlightHere;
  function mark(key,kind){
    if(part)part.end=size/3;
    part={key,kind,start:size/3,end:size/3};
    sections.push(part);
  }
  function paint(hex){
    if(capture)return;
    if(highlightHere&&part?.key===highlight)hex="#186de7";
    if(!colors.has(hex))colors.set(hex,new T.Color(hex).toArray());
    color=colors.get(hex);
  };
  function vertex(v){
    pos[size]=v[0];rgb[size++]=color[0];
    pos[size]=v[1];rgb[size++]=color[1];
    pos[size]=v[2];rgb[size++]=color[2];
  }
  function tri(a,b,c){if(capture)return;reserve(9);vertex(a);vertex(b);vertex(c)}
  const reverse=[[0,2,1],[0,3,2]],forward=[[0,1,2],[0,2,3]];
  function faces(all){
    // Repeated jambs, treads, glass and walls are parallelograms.
    const ps=all[0];
    if(all.length===1&&ps.length===4){
      const [a,b,c,d]=ps;
      if(Math.abs(a[0]+c[0]-b[0]-d[0])+Math.abs(a[1]+c[1]-b[1]-d[1])<.001)
        return (b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0])?reverse:forward;
    }
    const v=all.map(loop=>loop.map(p=>new T.Vector2(p[0],-p[1])));
    return T.ShapeUtils.triangulateShape(v[0],v.slice(1));
  }
  function prism(points,y,h,tint,holes=[]){
    if(h<.01)return;
    if(capture){capture({points,holes,y,h,tint,level:currentLevel,key:part.key,kind:part.kind,...(part.shade?{shade:part.shade}:{})});return}
    paint(tint);
    const all=[points,...holes],p=holes.length?all.flat():points,low=p.map(v=>place(v,y)),high=p.map(v=>place(v,y+h));
    for(const [a,b,c] of faces(all)){
      tri(high[a],high[b],high[c]);tri(low[c],low[b],low[a]);
    }
    let k=0;
    for(const r of all){
      for(let j=0;j<r.length;j++){
        const a=k+j,b=k+(j+1)%r.length;
        tri(low[a],low[b],high[b]);tri(high[b],high[a],low[a]);
      }
      k+=r.length;
    }
  }
  let currentLevel=0;
  const {count,rise}=storeys,zLevels=levels(plan,storeys);
  const layers=new Map();
  const buildup=j=>floorFinish(storeys,j);
  for(let i=0;i<count;i++){
    if((level>=0&&i!==level)||hiddenLevels.includes(i))continue;
    currentLevel=i;
    const f=floor(plan,i),o=f.options,base=zLevels[i]+i*gap,slab=slabDepth(f),h=rise;
    sections=[];part=null;
    const start=size/3,category=(i===0?"start":i===count-1?"end":"repeat");
    // Reuse triangulation of identical intermediate floors.
    // A selected component belongs to one instance of a repeating floor.
    highlightHere=highlight && i===highlightLevel;
    const finish=buildup(i),nextFinish=buildup(i+1);
    const cacheKey=!capture&&category==="repeat"&&!highlightHere&&!plan.overrides?.length?finish+"-"+nextFinish+"-"+JSON.stringify(plan.openStates?.[i]||{}):null;
    const cached=layers.get(cacheKey);
    if(cached){
      const first=cached.start*3,last=cached.end*3,n=last-first;
      reserve(n);
      pos.copyWithin(size,first,last);rgb.copyWithin(size,first,last);
      for(let j=size+1;j<size+n;j+=3)pos[j]+=(base-cached.base)/1000;
      size+=n;
      sections=cached.sections.map(s=>({...s,start:s.start+start-cached.start,end:s.end+start-cached.start,
        openLeafEnd:s.openLeafEnd&&s.openLeafEnd+start-cached.start}));
    }else{
      function plate(profile,y,depth,key,color){
        mark(key,"slab");
        prism(profile.points,y,depth,color,profile.holes);
        mark(key+"-rim","insulation");
        for(const {edge,core} of profile.edges)for(let k=0;k<edge.length;k++){
          const j=(k+1)%edge.length;
          prism([edge[k],edge[j],core[j],core[k]],y,depth,o.color||"#efeadf");
        }
      }
      const profile=slabProfile(f,i>0,i?floor(plan,i-1):f);
      const foundation=i?null:foundationProfile(plan,storeys);
      const thickness=i?slabDepth(floor(plan,i-1)):foundation.plateMm;
      if(foundation){
        const {outer,inner,insulationMm,gravelMm,heightMm}=foundation;
        const xps=base-thickness-insulationMm,gravel=xps-gravelMm;
        mark("footing","foundation");
        prism(outer,gravel-heightMm,heightMm,"#958f84",[inner]);
        mark("base-gravel","gravel");
        prism(profile.points,gravel,gravelMm,"#bca780",profile.holes);
        mark("base-xps","insulation");
        prism(profile.points,xps,insulationMm,"#80cbd1",profile.holes);
      }
      plate(profile,base-thickness,thickness,"slab","#d4dce4");
      if(mode==="units"||mode==="architecture"){
        const diagram=mode==="units";
        for(const [j,u] of f.units.entries()){
          if(u.removed||!diagram&&f.rooms?.some(q=>q.owner===u.id))continue;
          mark("room"+j,"room");
          prism(u.points,base,diagram?rise-250:Math.max(1,finish),diagram?palette[j%palette.length]:["#ead6b9","#e2c6a9","#e8d0b2"][j%3],u.holes);
        }
        if(!diagram)for(const [j,q] of (f.rooms||[]).entries()){
          mark("space"+j,"room");
          const floorColor=({tiles:"#d6d4cc",parquet:"#d9b795",carpet:"#a2abb9",vinyl:"#ccbaa3",stone:"#a7a4a0",concrete:"#b9bdbe"})[q.finish];
          prism(q.points,base,Math.max(1,finish),floorColor||({"Küche":"#ddddce","Bad/WC":"#b9d1da","Flur":"#c4cbd0","Schlafen":"#d9b795"})[q.name]||"#ead6b9",q.holes);
        }
        (f.halls||[f.hall]).forEach((r,j)=>{
          if(r.removed)return;
          mark(j?"hall"+j:"hall","room");
          prism(r.points,base,diagram?40:Math.max(1,finish),"#c4cbd0",r.holes);
        });
      }
      if(mode!=="plates"&&mode!=="facade")for(const [ci,c] of f.cores.entries()){
        for(const [si,shaft] of c.shafts.entries()){
          mark("lift"+ci+"-"+si,"lift");
          if(mode==="units")prism(shaft,base,rise,"#9588ba");
        }
        if(c.noStair)continue;
        mark("stair"+ci,"stair");
        const [a,b,d,e]=c.reverse?[...c.corners.slice(2),...c.corners.slice(0,2)]:c.corners;
        if(mode==="units"){prism(c.stairs,base,h,"#617387");continue}
        const flightHeight=stairHeight(plan,storeys,i);
        const {steps,jump}=stairFlight(c,flightHeight);
        const point=(x,z)=>seg(seg(a,b,x),seg(e,d,x),z);
        const landing=(x,X,y)=>prism([point(x,0),point(X,0),point(X,1),point(x,1)],y-156,168,"#c1b19a");
        landing(0,.25,base+finish-12);
        if(i===count-1&&level<0)continue;
        // A cut on the last floor shows the arriving flight through the opening.
        const lower=(i===count-1?base-rise-thickness+buildup(i-1):base+finish)-12;
        if(i===count-1&&i===0)continue;
        landing(.75,1,lower+flightHeight/2);
        function tread(x,X,z,Z,y){
          const pts=[point(x,z),point(X,z),point(X,Z),point(x,Z)];
          prism(pts,y-jump-45,jump+26,"#99836d");
          prism(pts,y-19,31,"#e0c49d");
        }
        for(let j=0;j<steps;j++){
          const x=.25+.5*j/steps,X=.25+.5*(j+1)/steps;
          tread(x,X,.035,.485,lower+(j+1)*jump);
          tread(x,X,.515,.965,lower+flightHeight-j*jump);
        }
        // Continuous inner handrails and posts follow both stair flights.
        for(const sign of [1,-1]){
          const z=sign===1?.47:.53;
          const rail=j=>lower+940+(sign===1?j*jump:flightHeight-j*jump);
          for(let j=0;j<=steps;j+=2){
            const x=.25+.5*j/steps;
            prism([point(x-.005,z-.01),point(x+.005,z-.01),point(x+.005,z+.01),point(x-.005,z+.01)],rail(j)-940,940,"#536479");
          }
          paint("#425568");
          const sides=[point(.25,z-.012),point(.25,z+.012),point(.75,z+.012),point(.75,z-.012)];
          const v=sides.map((p,j)=>place(p,rail(j<2?0:steps)));
          const w=sides.map((p,j)=>place(p,rail(j<2?0:steps)+52));
          tri(v[0],v[1],v[2]);tri(v[2],v[3],v[0]);tri(w[0],w[2],w[1]);tri(w[2],w[0],w[3]);
          for(let j=0;j<4;j++){
            const k=(j+1)%4;
            tri(v[j],v[k],w[k]);tri(w[k],w[j],v[j]);
          }
        }
      }
      if(mode==="architecture"||mode==="facade"){
        const decks=platforms(f),cuts=f.walls.map(()=>[]);
        const keys=new Map();
        f.windows.forEach((op,k)=>keys.set(op,"window"+k));
        f.doors.forEach((op,k)=>keys.set(op,"door"+k));
        for(const op of [...f.windows,...f.doors]){
          if(op.kind==="entry"&&i>0){
            if(f.mode==="landing"){
              const light={...op,kind:"window",sill:op.sill??900,height:op.height??1250};
              keys.set(light,"landingWindow"+f.doors.indexOf(op));cuts[op.wall].push(light);
            }
            continue;
          }
          cuts[op.wall].push(op);
        }
        const specs=wallSpecs(f);
        f.walls.forEach(({a,b,outside,rail},index)=>{
          if(mode==="facade"&&!outside)return;
          mark("wall"+index,"wall");
          const w=specs[index],thickness=w.width,len=w.len,tint=outside?o.color:w.kind==="shaft"?"#bcc3c9":"#e5e3dd";
          const item=f.walls[index],offset=item.offset||0,limit=Math.min(h,offset+(item.height||h));
          const housings=[];
          // Subtract both bearings from adjacent wall panels, including overlapping cuts.
          const block=(s,t,y,H,depth=thickness,c=tint,start=0)=>{
            if(c===tint&&depth===thickness)for(let k=start;k<housings.length;k++){
              const box=housings[k],lo=Math.max(s,box.s),hi=Math.min(t,box.t);
              if(lo>=hi||box.top<=y||box.bottom>=y+H)continue;
              block(s,lo,y,H,depth,c,k+1);
              block(hi,t,y,H,depth,c,k+1);
              if(y<box.bottom)block(lo,hi,y,box.bottom-y,depth,c,k+1);
              if(y+H>box.top)block(lo,hi,box.top,y+H-box.top,depth,c,k+1);
              return;
            }
            const high=Math.min(y+H,limit);
            y=Math.max(offset,y);H=high-y;
            if(t-s<=1||H<=0)return;
            if(depth!==thickness)prism(ribbon(seg(a,b,s/len),seg(a,b,t/len),depth),base+y,H,c);
            else for(const piece of wallPieces(w,s,t))prism(piece,base+y,H,c);
          };
          let last=0;
          const spans=cuts[index].map(op=>{
            const x=length(a,op.a),z=length(a,op.b);
            const s=Math.min(x,z),t=Math.max(x,z);
            const {bottom,top}=openingLevels(op,o,rise,finish);
            const box=shadeBox(op,thickness,top);
            if(box)housings.push({s:s-250,t:t+250,bottom:top,top:top+box.height});
            return {op,s,t,bottom,top,box};
          }).sort((l,r)=>l.s-r.s);
          for(const {op,s,t,box,bottom,top} of spans){
            block(last,s,0,rail?1050:h);
            const glass=op.kind==="window";
            block(s,t,0,bottom);if(!rail)block(s,t,top,h-top);
            if(box){
              mark(keys.get(op).replace(/^window/,"shade").replace(/^landingWindow/,"landingShade"),"shade");
              part.shade=op.shade;
              prism(box.points,base+box.y,box.height,box.color);
            }
            if(op.leaves===0){last=t;continue}
            mark(keys.get(op),glass?"window":"door");
            const access=glass&&op.balcony&&i>0,open=op.category!=="fixed"&&opened(plan,i,keys.get(op),f);
            const frame="#354855",liner="#607584";
            if(glass){
              // A recessed fixed frame, articulated sash, separate glass and sill.
              const inset=op.hinge==="right"?1-56/(t-s):56/(t-s);
              const u=seg(op.a,op.b,inset),v=seg(op.a,op.b,1-inset);
              const n=op.normal||[(op.a[1]-op.b[1])/(t-s),(op.b[0]-op.a[0])/(t-s)];
              const far=open?u.map((x,k)=>x-n[k]*(t-s-112)):v;
              const bar=(a,b,d,y,H,c)=>prism(ribbon(a,b,d),base+y,H,c);
              bar(u,far,12,bottom+48,top-bottom-111,"#87c6df");
              part.glassCount=size/3-part.start;
              bar(u,far,57,bottom+8,52,frame);bar(u,far,57,top-97,50,frame);
              for(const x of [0,1])bar(seg(u,far,x?1-45/(t-s):0),seg(u,far,x?1:45/(t-s)),62,bottom+53,top-bottom-140,frame);
              if(op.leaves===2||op.leaves==null&&t-s>1580)bar(seg(u,far,.485),seg(u,far,.515),62,bottom+53,top-bottom-140,frame);
              const pull=bottom+Math.min(1010,(top-bottom)*.55);
              if(op.category!=="fixed")bar(seg(u,far,.935),seg(u,far,.96),105,pull-65,130,liner);
              if(open)part.openLeafEnd=size/3;
              if(bottom>finish){
                block(s-38,t+38,bottom-45,45,thickness+145,"#b6bfc2");
                block(s-40,t+40,bottom-58,16,thickness+160,liner);
              }
              block(s,t,bottom,access?9:35,90,frame);
            }else if(op.kind==="lift"){
              block(s,t,bottom,top-bottom,48,"#838c9c");
              block((s+t)/2-12,(s+t)/2+12,bottom,top-bottom,56,frame);
            }else{
              for(const panel of leaves(f,op)){
                const hinge=panel.hinge,end=open?panel.end:panel.arc(0);
                const board=(u,v,d,y,H,c)=>prism(ribbon(seg(hinge,end,u),seg(hinge,end,v),d),base+finish+y,H,c);
                const doorH=top-finish-66;
                board(0,1,46,20,doorH,(op.category||op.kind)==="entry"?"#4d626d":"#a77b54");
                board(.09,.91,50,130,doorH-230,(op.category||op.kind)==="entry"?"#5f7783":"#bf956d");
                board(.89,.94,95,975,133,"#425566");
                board(.76,.93,126,1040,24,"#a4aeb3");
                if(open)part.openLeafEnd=size/3;
              }
            }
            block(s,t,top-47,47,glass?90:thickness+18,frame);
            for(const x of [s,t-52])block(x,x+52,bottom,top-bottom,glass?90:thickness+18,frame);
            if(access&&decks.has(f.windows.indexOf(op))){
              mark("balcony"+f.windows.indexOf(op),"balcony");
              const points=decks.get(f.windows.indexOf(op)),y=base+finish-10;
              prism(points,y-160,160,"#c3cdd5");
              for(const [u,v] of [[points[0],points[3]],[points[3],points[2]],[points[2],points[1]]]){
                const posts=Math.ceil(length(u,v)/1150);
                prism(ribbon(u,v,55),y+1010,50,"#3d5567");
                prism(ribbon(u,v,30),y+110,865,"#98b3bd");
                for(let j=0;j<=posts;j++){
                  const [x,z]=seg(u,v,j/posts);
                  prism([[x-22,z-22],[x+22,z-22],[x+22,z+22],[x-22,z+22]],y,1030,"#496171");
                }
              }
            }
            mark("wall"+index,"wall");
            last=t;
          }
          block(last,len,0,rail?1050:h);
          if(w.caps){
            mark("cap"+index,"insulation");
            for(const cap of w.caps)prism(cap,base+offset,limit-offset,o.color);
          }

          if(outside&&!rail&&["panels","timber","brick"].includes(o.cladding)){
            const pitch=o.cladding==="panels"?1250:o.cladding==="timber"?230:160;
            const seam=o.cladding==="brick"?"#c9947d":o.cladding==="timber"?"#946d50":"#677e8f";
            if(o.cladding==="brick"){
              for(let y=pitch;y<h;y+=pitch){
                let x=0;
                for(const span of spans){block(x,span.s,y,9,thickness+6,seam);x=span.t}
                block(x,len,y,9,thickness+6,seam);
              }
            }else{
              for(let x=pitch;x<len-16;x+=pitch)if(!spans.some(v=>x>=v.s-16&&x<=v.t))block(x,x+13,0,h,thickness+6,seam);
              if(o.cladding==="panels")block(0,len,h-24,24,thickness+6,seam);
            }
          }
        });
      }
      if(i===count-1&&level<0&&["architecture","facade"].includes(mode)){
        plate(slabProfile(f,false),base+h,slab,"cap","#b2babc");
      }
      if(part)part.end=size/3;
      sections=sections.filter(s=>s.end>s.start);
      if(cacheKey)layers.set(cacheKey,{base,start,end:size/3,sections});
    }
    ranges.push({start,end:size/3,storey:storeys.levelIds?.[i],level:i,parts:sections});
  }
  if(capture)return;
  const geo=new T.BufferGeometry(),Attribute=T.BufferAttribute||T.Float32BufferAttribute;
  geo.setAttribute("position",new Attribute(pos.subarray(0,size),3));
  geo.setAttribute("color",new Attribute(rgb.subarray(0,size),3));
  geo.computeVertexNormals();
  geo.userData.ranges=ranges;
  // Share two draw calls over all storeys. Keep vertex addresses stable for
  // component picking and for the editor's collision mesh.
  const panes=ranges.flatMap(r=>r.parts.filter(p=>p.glassCount));
  if(panes.length&&geo.setIndex){
    const count=size/3,opaque=count-panes.reduce((sum,p)=>sum+p.glassCount,0);
    const indices=new (count<65535?Uint16Array:Uint32Array)(count);
    let at=0,clear=opaque,i=0;
    for(const p of panes){
      while(i<p.start)indices[at++]=i++;
      while(i<p.start+p.glassCount)indices[clear++]=i++;
    }
    while(i<count)indices[at++]=i++;
    geo.setIndex(T.BufferAttribute?new T.BufferAttribute(indices,1):Array.from(indices));
    geo.addGroup(0,opaque,0);geo.addGroup(opaque,count-opaque,1);
    geo.userData.glass=true;
  }
  return geo;
}
// Components are addressed by building + actual project storey + local key.
// Keep the template compact instead of serializing repeated arrays of polygons.
function components(m,level){
  const f=floor(m.automatic,level),storey=m.storeys.levelIds?.[level]||m.storey_id;
  const rows=[];
  const add=(key,type,name,shape,detail="")=>rows.push({key,type,name,shape,detail,storey,
    ref:[m.element_ref,storey,key].join("/")});
  for(const [j,u] of f.units.entries()){
    const use=({housing:"Wohnung",office:"Büro",hotel:"Zimmer"})[f.options.kind]||"Einheit";
    if(!u.removed)add("room"+j,"Räume",u.name||use+" "+(j+1),u,u.area.toLocaleString("de-DE")+" m²");
  }
  (f.rooms||[]).forEach((q,i)=>add("space"+i,"Räume",q.name+" · "+q.owner,q,q.area.toLocaleString("de-DE")+" m²"));
  (f.halls||[f.hall]).forEach((r,j)=>!r.removed&&add(j?"hall"+j:"hall","Räume",r.name||(f.mode==="landing"?"Vorplatz "+(j+1):"Flur"),r));
  for(const [i,c] of f.cores.entries()){
    if(!c.noStair)add("stair"+i,"Treppen und Aufzüge",c.name||"Treppe "+(i+1),c.stairs,level+1===m.storeys.count?"Austritt":"Aufgang");
    c.shafts.forEach((s,j)=>add("lift"+i+"-"+j,"Treppen und Aufzüge","Aufzug "+(i+1)+"."+(j+1),s));
  }
  const span=s=>(length(s.a,s.b)/1000).toLocaleString("de-DE",{maximumFractionDigits:2})+" m";
  for(const [i,d] of f.doors.entries()){
    if(d.kind==="entry"&&level){
      if(f.mode==="landing")add("landingWindow"+i,"Fenster","Treppenhausfenster",d,span(d));
      continue;
    }
    const label=d.name||({entry:"Hauseingang",stair:"Treppentür",lift:"Aufzugstür",unit:"Eingangstür"})[d.kind]||"Tür";
    add("door"+i,"Türen",label+" "+d.owner.replace(/^hall(\d*)$/,(_,n)=>n?String(Number(n)+1):""),d,span(d));
  }
  wallSpecs(f).forEach(w=>add("wall"+w.index,"Wände",wallInfo(w),f.walls[w.index],span(w)));
  f.windows.forEach((w,i)=>add("window"+i,"Fenster","Fenster "+(i+1),w,span(w)));
  if(level>0)platforms(f).forEach((points,i)=>add("balcony"+i,"Balkone","Balkon "+(i+1),{points},span({a:points[0],b:points[1]})+" breit"));
  if(!level){
    const g=foundationProfile(m.automatic,m.storeys),core=slabProfile(f,false);
    add("base-xps","Gründung","Perimeterdämmung unter Bodenplatte",core,"12 cm");
    add("base-gravel","Gründung","Frostschutzkies",core,"15 cm");
    add("footing","Gründung","Streifenfundament",{points:g.outer,holes:[g.inner]},"50 × 100 cm");
  }
  add("slab","Decken",level?"Geschossplatte":"Bodenplatte",f.outline,((level?slabDepth(floor(m.automatic,level-1)):foundationProfile(m.automatic,m.storeys).plateMm)/10)+" cm");
  return rows;
}
function materials(T,geo,solid){
  if(!geo.userData.glass)return solid;
  return [solid,new T.MeshStandardMaterial({vertexColors:true,transparent:true,
    opacity:.32*solid.opacity,depthWrite:false,roughness:.16,side:T.DoubleSide})];
}
function solids(plan,storeys){
  const result=[];
  geometry(null,plan,storeys,([x,z],h)=>[x/1000,h/1000,z/1000],"architecture",-1,0,"",-1,[],false,p=>result.push(p));
  return result;
}
// The symbol uses the inward normal regardless of the hinge side.
function windowArcs(a,b,inward,settings){
  if(settings.category==="fixed"||settings.leaves===0)return [];
  const c=seg(a,b,.5);
  const pairs=settings.leaves===2?[[a,c],[b,c]]:settings.hinge==="right"?[[b,a]]:[[a,b]];
  return pairs.map(([p,q])=>[...Array.from({length:10},(_,i)=>{
    const angle=i*.075;
    return move(seg(p,q,Math.cos(angle)),inward,length(p,q)*Math.sin(angle));
  }),p]);
}
root.VPPlan={stairFlight,stairHeight,stairStamp,windowArcs,roomStamp,shadeText,shadeBox,exposedEdges,leaf,insetRing,levels,foundationProfile,quantities,windowTakeoff,slabProfile,openingLevels,automaticHead,solids,wallSpecs,wallPiece,wallPieces,hatchFor,hatchControl,patterns,wallInfo,geometry,openings,platforms,materials,drawing,floor,matches,toLocal,components};
})(globalThis);

(function(root){
"use strict";
const api=root.VPPlan;
const recent=new Map();
const profiles={housing:[75,42,110],house:[125,55,240],office:[140,55,340],hotel:[28,16,46],industrial:[450,100,1800],mixed:[90,45,210],public:[120,30,420],other:[80,30,200]};
const finishes={plaster:["Putz","#e5ddd0"],panels:["Platten","#95a7b3"],timber:["Holz","#b18560"],brick:["Klinker","#a86652"]};
api.display=new WeakMap();
api.view=function(parent,m,redraw){
  const current=api.display.get(m.automatic);
  if(!current?.part)return;
  const row=api.components(m,m.plan_level??0).find(r=>r.key===current.part);
  if(!row)return;
  const focus=document.createElement("button");
  focus.type="button";focus.title="Bauteilauswahl aufheben";
  focus.textContent=row.name+(row.detail?" · "+row.detail:"")+"  ×";
  focus.onclick=()=>{
    api.display.delete(m.automatic);focus.remove();
    document.querySelectorAll(".ap-parts [aria-pressed=true]").forEach(b=>b.setAttribute("aria-pressed","false"));
    redraw();
  };
  parent.append(focus);
};
// Grid values refer to finished plan dimensions between the OUTSIDE faces.
// The stored building line and outline describe wall axes, in millimetres.
const grids={
  masonry:{name:"Mauerwerksbau",step:125,joint:10,wall:365,inner:115},
  timber:{name:"Holzbau",step:50,joint:0,wall:300,inner:125},
  steel:{name:"Stahlbau",step:100,joint:0,wall:300,inner:125}
};
api.gridSize=(axis,options,opening=false)=>{
  const {step,joint,wall}=grids[options.construction]||grids.masonry;
  const delta=opening?-joint:(options.wall||wall)+joint;
  return Math.max(step,Math.round((axis+delta)/step)*step-delta);
};
api.fitConstruction=(source,options,offsetPath)=>{
  const {ring,path=[],depth}=source;
  const fit=n=>api.gridSize(n,options);
  const delta=(p,q)=>p.map((x,i)=>x-q[i]),dist=v=>Math.hypot(...v);
  const along=path.length===2?delta(path[1],path[0]):ring.map((p,i)=>delta(p,ring[(i+1)%ring.length])).sort((a,b)=>dist(b)-dist(a))[0];
  const u=along.map(x=>x/dist(along)),v=[-u[1],u[0]],dot=(p,q)=>p[0]*q[0]+p[1]*q[1];
  if(path.length>2&&offsetPath){
    // Preserve all bearings of a bent brush. Rebuild the swept path after
    // rounding its straight runs and width, keeping its midpoint stationary.
    const next=[path[0]];
    for(let i=1;i<path.length;i++){
      const d=delta(path[i],path[i-1]),size=dist(d);
      next.push(next.at(-1).map((x,k)=>x+d[k]*fit(size)/size));
    }
    const p=next.map(q=>q.map((x,k)=>x+(path.at(-1)[k]-next.at(-1)[k])/2));
    return {...source,path:p,depth:fit(depth),ring:offsetPath(p,fit(depth))};
  }
  const axes=[u,v].map((dir,i)=>{
    const coords=ring.map(p=>dot(p,dir)),min=Math.min(...coords),max=Math.max(...coords);
    const n=path.length===2?(i?depth:dist(along)):max-min;
    const c=path.length===2?(dot(path[0],dir)+dot(path[1],dir))/2:(min+max)/2;
    return {dir,c,ratio:fit(n)/n};
  });
  const put=p=>p.map((x,k)=>Math.round((x+axes.reduce((s,{dir,c,ratio})=>s+(dot(p,dir)-c)*(ratio-1)*dir[k],0))*1000)/1000);
  return {...source,ring:ring.map(put),path:path.map(put),depth:depth?fit(depth):0};
};
api.retainDetails=(plan,old)=>{
  if(!old)return plan;
  const {sectionLine,annotations,wallHatches}=old;
  const result={...plan,sectionLine,annotations};
  if(wallHatches){
    result.wallHatches={};
    for(const [key,edits] of Object.entries(wallHatches)){
      const i=Number(key);if(!Number.isInteger(i)||i<0||i>=plan.options.count)continue;
      const prev=api.wallSpecs(api.floor(old,i)),next=api.wallSpecs(api.floor(plan,i));
      const keep={};
      for(const [k,h] of Object.entries(edits||{})){
        const w=prev[k],b=next[k];
        if(w&&b&&w.kind===b.kind&&Math.hypot(...w.a.map((v,j)=>v-b.a[j]))<350&&Math.hypot(...w.b.map((v,j)=>v-b.b[j]))<350)keep[k]=h;
      }
      result.wallHatches[i]=keep;
    }
  }
  return result;
};
const basics=[
  ["wall","Außenwand",365,100,650],["inner","Innenwand",115,80,300],
  ["slab","Geschossdecke",200,100,1000],["window","Fensterbreite",1260,500,4500],
  ["sill","Brüstung",900,0,2500],["spacing","Fensterraster",3000,900,9000],
  ["balconyWidth","Balkonbreite",3200,1200,6000],["balcony","Balkontiefe",1500,0,3000]
];
api.dimensions=(host,options,edit)=>{
  const box=document.createElement("details");
  box.className="ap-basics";
  box.innerHTML='<summary>Grundmaße · cm</summary><div><label class="ap-construction">Bauweise<select name="construction">'+
    Object.entries(grids).map(([v,g])=>'<option value="'+v+'">'+g.name+'</option>').join("")+'</select><span></span></label><button type="button" class="ap-preset">Wandstärken und Raster übernehmen</button>'+basics.map(([k,label,_,min,max])=>
    '<label>'+label+'<input type="number" step="0.1" required min="'+min/10+'" max="'+max/10+'" name="'+k+'"></label>').join("")+'</div><small>Balkontiefe 0 schaltet Balkone aus. Über Fenstern bleiben mindestens 30 cm frei.</small><output></output>';
  const input=k=>box.querySelector('[name="'+k+'"]');
  const method=input("construction"),hint=box.querySelector(".ap-construction span");
  const describe=()=>hint.textContent=method.value==="masonry"?"12,5 cm Raster · Außenmaß −1 cm · Öffnung +1 cm":
    grids[method.value].step/10+" cm Raster für Außenmaße und Fenster";
  function set(o){
    method.value=Object.hasOwn(grids,o?.construction)?o.construction:"masonry";
    for(const [k,,v] of basics)input(k).value=String((o?.[k]??v)/10);
    describe();
  }
  const snapOpening=()=>{
    const field=input("window");
    if(field.checkValidity())field.value=String(api.gridSize(field.valueAsNumber*10,{construction:method.value},true)/10);
  };
  method.onchange=()=>{
    const g=grids[method.value];
    input("wall").value=g.wall/10;input("inner").value=g.inner/10;
    snapOpening();describe();
  };
  box.querySelector(".ap-preset").onclick=()=>method.dispatchEvent(new Event("change",{bubbles:true}));
  input("window").onchange=snapOpening;
  set(options);host.append(box);
  function read(){
    const values={construction:method.value};
    for(const [k] of basics){
      const el=input(k);
      if(!el.checkValidity())throw Error("Grundmaße prüfen.");
      values[k]=Math.round(el.valueAsNumber*10);
    }
    return values;
  }
  if(edit){
    let version=0;
    box.onchange=async e=>{
      e.stopPropagation();
      const seq=++version,out=box.querySelector("output");
      try{
        out.textContent="Aktualisieren …";
        await edit(read(),()=>box.isConnected&&seq===version,e.target===method);
        if(seq===version)out.textContent="";
      }catch(e){if(seq===version)out.textContent=e.message}
    };
  }
  return {box,set,read};
};
api.mount=function(host,{source,accept,url,initial,shell=false,fitGrid=false}){
  let selected=0,variants=[],sequence=0,controller,timer,ready="",pending,working=false,modified=false;
  const panel=document.createElement("section");
  panel.className="ap";
  panel.innerHTML=`<strong class="ap-title">Automatischer Grundriss</strong><div class="ap-form">
    <div class="ap-switch">
      <button type="button" aria-pressed="true">Grundriss</button>
      <button type="button" aria-pressed="false">Fassade</button>
    </div>
    <div class="ap-fields">
      <label>Nutzung<select name="kind"><option value="housing">Wohnungen</option><option value="office">Büros</option><option value="hotel">Hotel</option><option value="house">Einfamilienhaus</option><option value="industrial">Gewerbe</option><option value="mixed">Mischnutzung</option><option value="public">Öffentlich</option><option value="other">Sonstiges</option><option value="shell">Nur Baukörper</option></select></label>
      <div class="ap-sizes">${["target","min","max"].map((k,i)=>'<label>'+["Ziel · m²","Min. · m²","Max. · m²"][i]+'<input type="number" step="1" min="1" name="'+k+'"></label>').join("")}</div>
    </div>
    <div class="ap-finishes" hidden></div>
    <output role="status"></output>
    <section class="ap-out" hidden><div class="ap-tabs"></div><div class="ap-map"></div></section>
  </div>`;
  host.append(panel);
  const find=s=>panel.querySelector(s),field=k=>find('[name="'+k+'"]');
  const note=find("output"),out=find(".ap-out"),pages=[find(".ap-fields"),find(".ap-finishes")];
  const status=(msg,err=false)=>{note.textContent=msg;note.classList.toggle("ap-warn",err)};
  panel.querySelectorAll(".ap-switch button").forEach((tab,i,all)=>tab.onclick=()=>{
    all.forEach((b,j)=>{b.setAttribute("aria-pressed",String(i===j));pages[j].hidden=i!==j});
  });
  let finish,color,original;
  const choose=(key,tint)=>{
    finish=key;color=tint||finishes[key][1];
    for(const el of pages[1].children)el.setAttribute("aria-pressed",String(el.dataset.finish===key));
  };
  for(const [key,[name]] of Object.entries(finishes)){
    const b=document.createElement("button");b.type="button";b.dataset.finish=key;b.textContent=name;
    b.onclick=()=>{modified=true;choose(key);edited()};pages[1].append(b);
  }
  const dims=api.dimensions(pages[0]);
  const edited=()=>panel.dispatchEvent(new Event("vp-plan-edit",{bubbles:true}));
  const numbers=["target","min","max"];
  function reset(plan,kind){
    original=plan;dims.set(plan?.options);
    const o=plan?.options||{},k=o.kind||kind||"housing";
    if(!plan&&!["house","housing","mixed"].includes(k))field("balcony").value="0";
    field("kind").value=k;
    numbers.forEach((name,i)=>field(name).value=o[name]??(profiles[k]||profiles.housing)[i]);
    choose(Object.hasOwn(finishes,o.cladding)?o.cladding:"plaster",o.color);
    modified=false;selected=0;invalidate();
  }
  field("kind").onchange=()=>{
    field("balcony").value=["house","housing","mixed"].includes(field("kind").value)?"150":"0";
    if(profiles[field("kind").value])numbers.forEach((name,i)=>field(name).value=profiles[field("kind").value][i]);
  };
  const enabled=()=>!panel.hidden&&field("kind").value!=="shell";
  const shape=()=>fitGrid?api.fitConstruction(source(),dims.read()):source();
  function request(){
    const {ring,path,depth,rise,count,buildup}=shape(),base=ring[0];
    const options={...original?.options,...dims.read(),depth:depth||0,count,rise,kind:field("kind").value,buildup:buildup??original?.options?.buildup??170};
    for(const k of numbers)options[k]=Number(field(k).value);
    options.height=1400;
    return JSON.stringify({schema:"vp-plan/1",ring:api.toLocal(ring,base),path:api.toLocal(path||[],base),options});
  }
  function show(i){
    selected=i;
    const f=variants[i],tabs=find(".ap-tabs"),map=find(".ap-map");
    tabs.replaceChildren();
    variants.forEach((v,j)=>{
      const b=document.createElement("button");b.type="button";
      const counts=v.cores.map(c=>v.units.filter(u=>u.via===c.id).length);
      const mix=counts.length&&Math.min(...counts)!==v.perCore;
      b.textContent=v.perCore&&counts.length&&variants.filter(t=>t.perCore===v.perCore).length===1?
        (mix?Math.min(...counts)+"–":"")+v.perCore+" je Treppe":"Variante "+(j+1);
      const n=document.createElement("small");
      n.textContent=v.metrics.units+(v.metrics.units===1?" Einheit":" Einheiten");b.append(n);
      b.setAttribute("aria-pressed",String(i===j));b.onclick=()=>{modified=true;show(j);edited()};tabs.append(b);
    });
    const xs=f.outline.points.map(p=>p[0]),ys=f.outline.points.map(p=>p[1]),a=Math.min(...xs),b=Math.min(...ys);
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox",[a-600,b-600,Math.max(...xs)-a+1200,Math.max(...ys)-b+1200].join(" "));
    svg.append(api.drawing(f));map.replaceChildren(svg);
    out.hidden=false;status("");
  }
  function invalidate(){
    clearTimeout(timer);sequence++;controller?.abort();pending=null;ready="";out.hidden=true;status("");
    dims.box.hidden=find(".ap-sizes").hidden=!enabled();
    panel.toggleAttribute("data-auto",enabled());
    panel.dispatchEvent(new Event("vp-plan-updated",{bubbles:true}));
    if(!enabled()||!panel.isConnected||panel.closest("[hidden]"))return;
    timer=setTimeout(()=>calculate(),260);
  }
  async function calculate(){
    const job=sequence;
    try{
      const stamp=request();
      if(ready===stamp)return true;
      if(pending?.stamp===stamp)return pending.promise;
      status("Grundrisse werden berechnet …");
      controller?.abort();
      controller=new AbortController();
      const promise=(async()=>{
        if(!recent.has(stamp)){
          const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:stamp,signal:controller.signal});
          const result=await response.json();
          if(job!==sequence||controller.signal.aborted)return false;
          if(!result.ok||!result.variants?.length)throw Error(result.message||"Berechnung derzeit nicht verfügbar.");
          if(recent.size>=6)recent.delete(recent.keys().next().value);
          recent.set(stamp,result.variants);
        }
        if(job!==sequence||request()!==stamp)return false;
        variants=recent.get(stamp);ready=stamp;
        if(original&&!modified){
          const index=variants.findIndex(v=>v.perCore===original.perCore&&v.units.length===original.units.length);
          selected=index<0?0:index;
        }
        show(Math.min(selected,variants.length-1));return true;
      })();
      pending={stamp,promise};
      return await promise;
    }catch(error){if(job===sequence)status(error.message,true);return false}
    finally{if(job===sequence)pending=null}
  }
  async function commit(guard=()=>true){
    if(working||!enabled())return false;
    working=true;clearTimeout(timer);
    try{
      if(!await calculate()||!guard()||!enabled()||!ready||ready!==request())return false;
      const f=variants[selected];
      await accept(api.retainDetails({...f,options:{...f.options,color,cladding:finish}},original),shape());
      return true;
    }catch(error){status(error.message,true);return false}
    finally{working=false}
  }

  for(const k of ["input","change"])panel.addEventListener(k,e=>{e.stopPropagation();if(e.target.name){modified=true;invalidate();if(k==="change")edited()}});
  panel.addEventListener("keydown",e=>{if(e.key!=="Escape")e.stopPropagation()});
  reset(initial,shell?"shell":undefined);
  return {panel,invalidate,reset,commit,enabled,settings:()=>dims.read(),modified:()=>modified,saved(){modified=false},destroy(){panel.remove();invalidate()}};
};
})(globalThis);
