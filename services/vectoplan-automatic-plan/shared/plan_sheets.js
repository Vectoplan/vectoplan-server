// Orthographic drawings from the shared building model.
(function(api){
"use strict";
const ns="http://www.w3.org/2000/svg";
const plus=(p,q,t=1)=>[p[0]+q[0]*t,p[1]+q[1]*t],sub=(p,q)=>plus(p,q,-1);
const dot=(p,q)=>p[0]*q[0]+p[1]*q[1],perp=p=>[-p[1],p[0]];
const unit=p=>p.map(x=>x/(Math.hypot(...p)||1));
const axis=(p,u)=>[dot(p,u),dot(p,perp(u))];
const point=([x,z],u)=>plus([u[0]*x,u[1]*x],perp(u),z);
const span=xs=>[Math.min(...xs),Math.max(...xs)];
const bounds=ps=>[span(ps.map(p=>p[0])),span(ps.map(p=>p[1]))];
const middle=([a,b])=>(a+b)/2;
const mm=x=>Math.round(x).toString();
const measure=x=>{
  const n=Math.round(Math.abs(x)),whole=Math.floor(n/10);
  return (n>=1000?(whole/100).toFixed(2).replace(".",","):String(whole))+" ¹²³⁴⁵⁶⁷⁸⁹"[n%10].trim();
};
const altitude=n=>(Math.abs(n)<.5?"±":n<0?"−":"+")+(Math.abs(n)/1000).toFixed(3).replace(".",",");
function svg(host,tag,attrs={},text){
  const node=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  if(text!==undefined)node.textContent=text;
  host.append(node);return node;
}
function lines(host,ps,width=14,color="#222b37",fill="none",close=false){
  return svg(host,"path",{d:"M"+ps.map(p=>p.map(mm).join(",")).join("L")+(close?"Z":""),
    "stroke-width":width,stroke:color,fill,"stroke-linejoin":"miter"});
}
function label(host,x,y,text,size=200,anchor="middle",color="#182537"){
  return svg(host,"text",{x,y,"font-family":"Arial, sans-serif","text-anchor":anchor,fill:color,
    "font-size":size,stroke:"#fff","stroke-width":size*.14,"paint-order":"stroke"},text);
}
function mainAxis(outline){
  const edges=outline.map((p,i)=>sub(p,outline[(i+1)%outline.length]));
  const u=unit(edges.sort((a,b)=>Math.hypot(...b)-Math.hypot(...a))[0]);
  return u[0]<0?[-u[0],-u[1]]:u;
}
// Edited points are offsets along the source axis. Keep the generated
// measurement live, even when openings or the wall layout change.
function chain(host,positions,origin,dir,font,notes=[],key="",edits={}){
  const valid=x=>Number.isFinite(x)&&Math.abs(x)<1e9;
  const list=k=>Array.isArray(edits?.[k])?edits[k].slice(0,512):[];
  const removed=list("removed").filter(valid);
  positions=positions.filter(x=>!removed.some(v=>Math.abs(v-x)<2)).concat(list("added").filter(valid));
  const xs=positions.slice().sort((a,b)=>a-b).filter((x,i,arr)=>!i||x-arr[i-1]>2);
  if(xs.length<2)return;
  const g=svg(host,"g",{transform:"translate("+origin.join(" ")+") rotate("+Math.atan2(dir[1],dir[0])*180/Math.PI+")"});
  if(key){
    g.setAttribute("data-chain",key);
    g.chain={xs,font,notes};
  }
  const flip=dir[0]<-.001||Math.abs(dir[0])<.001&&dir[1]>0,rad=font*.46;
  lines(g,[[xs[0]-rad,0],[xs.at(-1)+rad,0]],10);
  const used=[-Infinity,-Infinity,-Infinity];
  xs.forEach((x,i)=>{
    lines(g,[[x,-rad],[x,rad]],9);
    lines(g,[[x-rad*.56,rad*.56],[x+rad*.56,-rad*.56]],20);
    if(!i)return;
    const prev=xs[i-1],s=measure(x-prev),width=(s.length*.5+.38)*font;
    const center=(x+prev)/2;
    let row=used.findIndex(right=>center-width/2>=right);
    if(row<0)row=2;
    used[row]=center+width/2;
    const p=svg(g,"g",{transform:"translate("+center+" 0) rotate("+(flip?180:0)+")"});
    label(p,0,-font*(.32+row*1.04),s,font);
    const note=notes.find(n=>Math.abs(n[0]-prev)<3&&Math.abs(n[1]-x)<3);
    const custom=list("notes").find(o=>o&&valid(o.left)&&valid(o.right)&&Math.abs(o.left-prev)<3&&Math.abs(o.right-x)<3);
    const height=valid(custom?.height)?measure(custom.height):note?.[2];
    if(height)label(p,0,font*1.1,height,font*.83);
    if(valid(custom?.sill))label(p,0,font*2.15,"BRH "+(custom.sill/1000).toFixed(2).replace(".",","),font*.77);
  });
}
function dimensionWriter(g,project,settings,level){
  const edits=settings?.chains?.[level]||{};
  function row(key,values,origin,dir,font,notes=[]){
    chain(g,values,origin,dir,font,notes,key,edits[key]);
  }
  function custom(){
    for(const [key,c] of Object.entries(edits).slice(0,512)){
      if(!/^free-\d+$/.test(key)||!Array.isArray(c?.line))continue;
      const [a,b,offset]=c.line;
      if(![a,b].every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<1e9))||
        !Number.isFinite(offset)||Math.abs(offset)>1e9)continue;
      const d=sub(b,a),origin=plus(a,perp(unit(d)),offset);
      if(Math.hypot(...d)<3)continue;
      row(key,[0,Math.hypot(...d)],project(origin),unit(sub(project(b),project(a))),185*(settings.scale||1));
    }
  }
  return {row,custom};
}
api.freeDimensions=function(host,project,chains){
  const g=svg(host,"g",{class:"vp-chains","pointer-events":"none"});
  dimensionWriter(g,project,{chains:[chains]},0).custom();
  return g;
};
// Keep explicit chain edits on their original keys and avoid coincident
// rows when a floor has no additional lightweight partitions.
function sameStations(a,b){
  const includes=(xs,y)=>xs.some(x=>Math.abs(x-y)<=2);
  return a.every(x=>includes(b,x))&&b.every(x=>includes(a,x));
}
function measurePlan(host,f,project=p=>p,level=0,finish=level?160:170,rise=f.options.rise,settings={}){
  const g=svg(host,"g",{class:"vp-chains","pointer-events":"none"});
  const write=dimensionWriter(g,project,settings,level);
  write.custom();
  const walls=api.wallSpecs(f),outer=walls.filter(w=>w.kind==="exterior");
  if(!outer.length)return;
  const u=mainAxis(f.outline.points),pieces=outer.flatMap(w=>api.wallPiece(w));
  const ops=[...f.windows,...f.doors.filter(d=>!level||d.kind!=="entry"||f.mode==="landing")];
  for(const dir of [u,perp(u)]){
    const n=perp(dir),along=p=>dot(p,dir),across=p=>dot(p,n);
    const [x0,x1]=span(pieces.map(along)),[y0,y1]=span(pieces.map(across));
    const font=Math.min(245,Math.max(155,(x1-x0)*.009))*Math.max(.7,Math.min(1.5,Number(settings.scale)||1));
    for(const sign of [-1,1]){
      const near=sign<0?y0:y1,base=[x0,x1],open=[...base],cross=[...base],notes=[];
      const side=p=>(across(p)-(y0+y1)/2)*sign>0;
      for(const op of ops){
        const w=walls[op.wall];
        if(!w||w.kind!=="exterior"||!side(op.a)||Math.abs(dot(w.u,dir))<.96)continue;
        const [l,r]=span([along(op.a),along(op.b)]);
        open.push(l,r);
        const light=op.kind==="entry"&&level?{kind:"window",height:op.height??1250,sill:op.sill??900}:op;
        const {top,bottom}=api.openingLevels(light,f.options,rise,finish);
        if(top>bottom)notes.push([l,r,measure(top-bottom)]);
      }
      // A separate structural chain sees the exterior faces and both
      // faces of SPZ walls, including those ending well inside the plan.
      const structure=[...base];
      for(const w of walls){
        const alignment=Math.abs(dot(w.u,n));
        if(alignment<.98)continue;
        const outside=w.kind==="exterior";
        const spz=(f.levelHatches?.[w.index]??w.hatch)==="spz";
        if(outside||spz){
          const x=along(plus(w.a,sub(w.b,w.a),.5)),d=w.width/(2*alignment);
          for(const v of [x-d,x+d])if(v>x0+2&&v<x1-2)structure.push(v);
        }
        if(!side(w.a)&&!side(w.b))continue;
        const x=along(w.a),d=w.width/2;
        if(w.kind!=="exterior"&&Math.min(Math.abs(across(w.a)-near),Math.abs(across(w.b)-near))>f.options.wall)continue;
        for(const v of [x-d,x+d])if(v>x0+3&&v<x1-3)cross.push(v);
      }
      const q=project([0,0]),delta=sub(project(dir),q),v=unit(delta),factor=Math.hypot(...delta);
      let offset=level&&f.windows.some(w=>w.balcony&&side(w.a)&&Math.abs(dot(w.normal,n))>.95)?
        Math.max(...f.windows.map(w=>w.balcony||0)):0;
      offset+=Math.max(0,Math.min(4000,Number(settings.offset)||0));
      const key=(dir===u?"x":"y")+sign;
      const rows=[[open,notes,"open"]];
      if(!sameStations(cross,structure)||settings.chains?.[level]?.[key+"cross"])rows.push([cross,[],"cross"]);
      rows.push([structure,[],"spz"],[base,[],"total"]);
      for(const [values,details,name] of rows){
        if(values!==base&&values.length<=2)continue;
        offset+=font*3.85;
        write.row(key+name,values.map(x=>x*factor),project(point([0,near+sign*offset],dir)),v,font,details.map(([l,r,h])=>[l*factor,r*factor,h]));
      }
    }
  }
  return g;
}
api.measure=measurePlan;
// Free-form storeys do not have a rectangular room template. Dimension the
// actual section, including setbacks, wall faces and the current openings.
api.measureOutline=function(host,bands,openings=[],project=p=>p,settings={},partitions=[],level=0,hatches={}){
  if(!bands.length)return;
  const g=svg(host,"g",{class:"vp-chains","pointer-events":"none"});
  const write=dimensionWriter(g,project,settings,level);
  write.custom();
  const u=dominantAxis(bands.map(b=>b.outer));
  const scale=Math.max(...bounds(bands[0].outer).map(([a,b])=>b-a));
  const corners=bands.flatMap(b=>b.outer);
  const font=Math.max(175,Math.min(950,scale*.0135))*(settings.scale||1);
  // Dimension oblique openings along their host rather than projecting a
  // shortened width onto either principal axis.
  const oblique=new Map();
  for(const op of openings){
    const w=op.wall;
    if(!w?.points)continue;
    const d=unit(sub(op.b,op.a));
    if(Math.max(Math.abs(dot(d,u)),Math.abs(dot(d,perp(u))))>.99999)continue;
    if(!oblique.has(w))oblique.set(w,[]);
    oblique.get(w).push(op);
  }
  for(const [w,ops] of oblique){
    const [p,q]=w.points,dir=unit(sub(q,p)),along=x=>dot(sub(x,p),dir);
    const origin=plus(p,w.normal,-(font*2.7+(settings.offset||0)));
    const notes=ops.map(op=>[...span([along(op.a),along(op.b)]),measure(op.height)]);
    const values=[0,along(q),...notes.flatMap(([l,r])=>[l,r])];
    write.row("side-"+w.key,values,project(origin),unit(sub(project(q),project(p))),font,notes);
  }
  for(const dir of [u,perp(u)]){
    const n=perp(dir),along=p=>dot(p,dir),across=p=>dot(p,n);
    const base=span(corners.map(along)),limits=span(corners.map(across));
    const v=unit(sub(project(dir),project([0,0])));
    for(const sign of [-1,1]){
      const near=p=>sign*(across(p)-middle(limits))>=0;
      const outside=limits[sign<0?0:1];
      const steps=[...base],cuts=[...base],notes=[];
      for(const {outer,inner} of bands)outer.forEach((p,i)=>{
        if(!near(p))return;
        steps.push(along(p));
        if(inner&&Math.abs(along(p)-along(inner[i]))>2&&
           (Math.abs(along(p)-base[0])<2||Math.abs(along(p)-base[1])<2))steps.push(along(inner[i]));
      });
      const structure=steps.slice();
      for(const {a,b,width,key} of partitions){
        if(Math.abs(dot(unit(sub(b,a)),n))<.99999)continue;
        if(hatches?.[level+":"+key]==="spz")structure.push(along(a)-width/2,along(a)+width/2);
        if(!near(a)&&!near(b))continue;
        steps.push(along(a)-width/2,along(a)+width/2);
      }
      for(const {a,b,height,wall} of openings){
        if(!wall?.points||oblique.has(wall)||!near(a)||Math.abs(dot(unit(sub(b,a)),dir))<.99999)continue;
        const [l,r]=span([along(a),along(b)]);
        cuts.push(l,r);notes.push([l,r,measure(height)]);
      }
      let offset=settings.offset||0;
      const rows=[cuts,steps];
      if(!sameStations(steps,structure))rows.push(structure);
      for(const row of [...rows,base]){
        const ordered=row.filter(x=>x>=base[0]-.01&&x<=base[1]+.01).sort((a,b)=>a-b);
        const distinct=ordered.filter((x,i)=>!i||x-ordered[i-1]>2);
        if(row!==base&&(distinct.length<3||distinct.length>90))continue;
        offset+=font*3.85;
        write.row((dir===u?"x":"y")+sign+(row===cuts?"open":row===steps?"cross":row===structure?"spz":"total"),distinct,project(point([0,outside+sign*offset],dir)),v,font,row===cuts?notes:[]);
      }
    }
  }
  return g;
};
// Exact intervals for a section of a prism, including stairwell voids. A half-open
// crossing convention counts a vertex once and ignores edges along the plane.
function intervals(loops){
  const crossings=[];
  for(const ps of loops)for(let i=0;i<ps.length;i++){
    const [x,a]=ps[i],[y,b]=ps[(i+1)%ps.length];
    if((a>0)!==(b>0))crossings.push(x+(y-x)*a/(a-b));
  }
  crossings.sort((a,b)=>a-b);
  const out=[];
  for(let i=1;i<crossings.length;i+=2)if(crossings[i]-crossings[i-1]>.01)out.push([crossings[i-1],crossings[i]]);
  return out;
}
function sheetModel(plan,storeys,ctx){
  const world=ctx.world||((p)=>p),base=world(ctx.origin);
  const convert=p=>sub(world(plus(ctx.origin,p)),base);
  const floors=Array.from({length:storeys.count},(_,i)=>api.floor(plan,i));
  const solids=api.solids(plan,storeys).map(s=>({...s,points:s.points.map(convert),holes:s.holes.map(r=>r.map(convert))}));
  const roofs=ctx.roofs().map(m=>{
    const local=([x,h,z])=>[x-base[0],z-base[1],h];
    if(!m.detail)return {faces:m.faces,vertices:m.vertices.map(local)};
    const {assembly,mapRoof}=m.detail;
    const at=p=>{const [x,h,z]=mapRoof(p);return local([x,h+m.base,z])};
    const blocks=assembly.blocks.map(({role,bottom,top})=>({role,bottom:bottom.map(at),top:top.map(at)}));
    return {blocks,vertices:blocks.filter(b=>b.role==="ridge"||b.role==="roof_tile").flatMap(b=>b.top)};
  });
  const outline=plan.outline.points.map(convert);
  const peak=Math.max(api.levels(plan,storeys).at(-1),...roofs.flatMap(r=>r.vertices.map(v=>v[2])));
  const east=facadeAxis(outline,ctx.planAngle);
  return {plan,floors,storeys,solids,roofs,outline,peak,convert,east};
}
function plate(host){
  const s=svg(host,"svg",{xmlns:ns,"preserveAspectRatio":"xMidYMid meet"});
  const fill=api.patterns(s);
  function rect(x,y,r,t,color,edge="#23303d",width=12){
    if(r-x<1||t-y<1)return;
    return svg(s,"rect",{x,y:-t,width:r-x,height:t-y,fill:color,stroke:edge,"stroke-width":width});
  }
  return {s,fill,rect};
}
// The roof mesher splits planar fields and gables at support vertices.
// Rejoin neighbouring coplanar faces before projecting their outlines.
function roofFaces(roof){
  const polygons=[];
  for(const face of roof.faces){
    const n=[0,0,0];
    face.forEach((v,i)=>{
      const a=roof.vertices[v],b=roof.vertices[face[(i+1)%face.length]];
      for(let k=0;k<3;k++){
        const j=(k+1)%3,l=(k+2)%3;n[k]+=a[j]*b[l]-a[l]*b[j];
      }
    });
    const length=Math.hypot(...n)||1;
    const dir=n.map(x=>x/length);
    let loop=face;
    for(let i=polygons.length-1;i>=0;i--){
      const other=polygons[i];
      if(dir.some((x,k)=>Math.abs(x-other.dir[k])>.0001))continue;
      const a=other.loop;
      const j=a.findIndex((v,k)=>{
        const m=loop.indexOf(v);return m>=0&&loop[(m+loop.length-1)%loop.length]===a[(k+1)%a.length];
      });
      if(j<0)continue;
      const m=loop.indexOf(a[j]);
      loop=[...a.slice(0,j),...loop.slice(m),...loop.slice(0,m),...a.slice(j+2)];
      if(j===a.length-1)loop.shift();
      polygons.splice(i,1);
    }
    polygons.push({loop,dir});
  }
  // A north-up transform can mirror the source Z axis. The upper roof
  // surface at the ridge determines the winding in the drawing frame.
  const peak=Math.max(...roof.vertices.map(p=>p[2]));
  const top=polygons.find(p=>Math.abs(p.dir[2])>.0001&&p.loop.some(i=>roof.vertices[i][2]===peak));
  if(top?.dir[2]>0)for(const p of polygons){
    p.loop=[...p.loop].reverse();p.dir=p.dir.map(x=>-x);
  }
  return polygons;
}
// Intersect the actual member edges with the same plane used for masonry.
// Sections retain timber cross sections, not just the roof silhouette.
function hull(points){
  const sorted=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const side=ps=>{
    const out=[];
    for(const p of ps){
      while(out.length>=2){
        const a=out.at(-2),b=out.at(-1);
        if((b[0]-a[0])*(p[1]-a[1])-(p[0]-a[0])*(b[1]-a[1])>.001)break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();return out;
  };
  return side(sorted).concat(side(sorted.reverse()));
}
function memberView(g,blocks,project,cut){
  const behind=[],section=[];
  for(const {role,top,bottom} of blocks){
    if(!cut&&!["gable","roof_tile","ridge","roof_sheathing"].includes(role))continue;
    const project3=p=>[...project(p),-p[2]],lo=bottom.map(project3),hi=top.map(project3),all=lo.concat(hi);
    const [near,far]=span(all.map(v=>v[1]));
    if(cut&&near>.01)continue;
    const screen=p=>[p[0],p[2]];
    if(!cut||role==="purlin"||role==="rafter"){
      const visible=hull(all.filter(p=>!cut||p[1]<=0).map(screen));
      if(visible.length>2)behind.push({role,ps:visible,d:(near+far)/2});
    }
    if(!cut||far<-.01)continue;
    const intersections=[];
    function intersect(a,b){
      if(Math.abs(a[1])<.01)intersections.push(screen(a));
      if(a[1]*b[1]<0){
        const t=-a[1]/(b[1]-a[1]);
        intersections.push([a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t]);
      }
    }
    lo.forEach((v,i)=>{
      const j=(i+1)%lo.length;
      intersect(v,lo[j]);intersect(hi[i],hi[j]);intersect(v,hi[i]);
    });
    const ps=hull(intersections);
    if(ps.length>=3)section.push({role,ps});
  }
  for(const {role,ps} of behind.sort((a,b)=>a.d-b.d)){
    lines(g.s,ps,cut?7:role==="roof_tile"?7:12,cut?"#8997a4":role==="roof_tile"?"#73818a":"#253446",
      cut?"none":role==="roof_tile"?"#f6f7f8":"white",true);
  }
  const styles={gable:"masonry",insulation:"insulation",roof_sheathing:"timber",underlay:"#334155",roof_tile:"#bd7758",ridge:"#a45836"};
  for(const {role,ps} of section){
    const fill=styles[role]||"timber";
    const p=lines(g.s,ps,role==="gable"?17:10,"#192633",fill.startsWith("#")?fill:g.fill(fill),true);
    p.setAttribute("data-roof-part",role);
    if(["purlin","rafter"].includes(role)&&ps.length===4){
      lines(g.s,[ps[0],ps[2]],7);lines(g.s,[ps[1],ps[3]],7);
    }
  }
}
function roofPlan(page,model,plane){
  const g=plate(page),project=p=>axis(p,plane.east);
  const blocks=model.roofs.flatMap(r=>r.blocks||[]);
  const outline=model.outline.map(project),[[x,X],[y,Y]]=bounds(outline);
  const pad=3200;
  g.s.setAttribute("viewBox",[x-pad,y-pad,X-x+2*pad,Y-y+2*pad].join(" "));
  lines(g.s,outline,35,"#57687a","white",true);
  for(const role of ["gable","purlin","rafter","ridge"]){
    for(const b of blocks.filter(p=>p.role===role)){
      const ps=hull(b.top.concat(b.bottom).map(project));
      if(ps.length<3)continue;
      const shape=lines(g.s,ps,role==="purlin"?24:13,"#243446",role==="gable"?g.fill("masonry"):role==="purlin"?"#daa568":role==="rafter"?"#f7e4c7":"#9d573c",true);
      shape.setAttribute("data-roof-part",role);
      if(role==="rafter")shape.setAttribute("fill-opacity",.8);
    }
  }
  chain(g.s,[x,X],[0,y-1850],[1,0],285);
  chain(g.s,[y,Y],[x-1850,0],[0,1],285);
  return g.s;
}
function roofView(g,roofs,project,cut){
  for(const roof of roofs){
    if(roof.blocks){memberView(g,roof.blocks,project,cut);continue}
    const v=roof.vertices.map(p=>[...project(p),p[2]]);
    const segments=[],faces=[];
    for(const {loop:face,dir} of roof.polygons??=roofFaces(roof)){
      // The underside participates in the cut, but cannot cover the visible skin.
      const underside=dir[2]>.0001;
      const ps=face.map(i=>v[i]),hits=[],visible=[];
      for(let j=0;j<ps.length;j++){
        const a=ps[j],b=ps[(j+1)%ps.length];
        if(!cut||a[1]<=0)visible.push(a);
        if(cut&&(a[1]>0)!==(b[1]>0)){
          const p=a.map((x,k)=>x+(b[k]-x)*a[1]/(a[1]-b[1]));
          visible.push(p);hits.push([p[0],-p[2]]);
        }
      }
      // Face indices in the model wind outwards. A negative signed area
      // in screen coordinates belongs to the back of the roof.
      const area=visible.reduce((sum,p,j)=>{
        const q=visible[(j+1)%visible.length];return sum+p[0]*q[2]-q[0]*p[2];
      },0);
      if(visible.length>=3&&area>1&&!underside)faces.push(visible);
      for(let j=1;j<hits.length;j+=2)segments.push([hits[j-1],hits[j]]);
    }
    const depth=ps=>ps.reduce((s,p)=>s+p[1]/ps.length,0);
    faces.sort((a,b)=>depth(a)-depth(b));
    for(const ps of faces){
      const slope=Math.abs(ps.reduce((s,p,i)=>s+p[0]*ps[(i+1)%ps.length][1]-p[1]*ps[(i+1)%ps.length][0],0))>100;
      lines(g.s,ps.map(p=>[p[0],-p[2]]),16,"#202a34",slope?g.fill("light"):"#fff",true);
    }
    for(const seg of segments)lines(g.s,seg,43);
  }
}
// A vertical prism face has linear depth over its projected X interval.
// Sweep those intervals to occlude the far facade, including through oblique
// views. Merge adjacent strips before emitting vector linework.
function faceRuns(ps,y,h,material,cut,faces){
  for(let i=0;i<ps.length;i++){
    let a=ps[i],b=ps[(i+1)%ps.length];
    if(a[0]>b[0])[a,b]=[b,a];
    if(b[0]-a[0]<.05||cut&&Math.min(a[1],b[1])>0)continue;
    const k=(b[1]-a[1])/(b[0]-a[0]),c=a[1]-a[0]*k;
    const l=cut&&a[1]>0?-c/k:a[0],r=cut&&b[1]>0?-c/k:b[0];
    if(r-l>.05)faces.push({l,r,k,c,y,t:y+h,material});
  }
}
function hiddenLines(s,faces,cut,slabEdges){
  const events=new Map(),active=new Set(),paths=new Map();
  const colors={wall:"#fff",shade:"#d6dfe6",frame:"#738698",glass:"#e5f2fa",step:"#f0eee9",wood:"#f6f1e7",rail:"#455567",deck:"#e5eaee"};
  for(const f of faces){
    for(const x of [f.l,f.r]){
      if(!events.has(x))events.set(x,[]);
      events.get(x).push(f);
    }
  }
  const push=(kind,d)=>{
    if(!paths.has(kind))paths.set(kind,[]);
    paths.get(kind).push(d);
  };
  const path=(x,y)=>"M"+mm(x)+" "+mm(-y);
  const same=(a,b,x)=>a?.material===b?.material&&(!a||Math.abs((a.k-b.k)*x+a.c-b.c)<38&&Math.abs(a.k-b.k)<.025);
  let prev=[],last=null;
  const strokes=new Map();
  // Coalesce horizontal lines so their weight does not depend on the number of openings.
  function rail(y,l,r){
    if(!strokes.has(y))strokes.set(y,[]);
    const rows=strokes.get(y),p=rows.at(-1);
    if(p&&Math.abs(p[1]-l)<.1)p[1]=r;
    else rows.push([l,r]);
  }
  for(const x of [...events.keys()].sort((a,b)=>a-b)){
    if(last!==null&&x>last){
      const mid=(last+x)/2,order=[...active].sort((a,b)=>(b.k-a.k)*mid+b.c-a.c);
      const levels=[...new Set(order.flatMap(f=>[f.y,f.t]))].sort((a,b)=>a-b);
      const curr=[];
      for(let j=1;j<levels.length;j++){
        const y=levels[j-1],t=levels[j],top=curr.at(-1);
        const visible=order.find(f=>f.y<=y&&f.t>=t);
        if(!visible)continue;
        if(top&&top.t===y&&same(top.face,visible,mid))top.t=t;
        else curr.push({y,t,face:visible});
      }
      const joins=[...new Set([...prev,...curr].flatMap(q=>[q.y,q.t]))].sort((a,b)=>a-b);
      for(let j=1;j<joins.length;j++){
        const a=joins[j-1],b=joins[j],z=(a+b)/2;
        const find=rows=>rows.find(q=>q.y<=z&&z<q.t)?.face;
        if(!same(find(prev),find(curr),last))push("edges",path(last,a)+"V"+mm(-b));
      }
      for(const q of curr){
        if(q.face.material!=="wall")push(q.face.material,path(last,q.y)+"H"+mm(x)+"V"+mm(-q.t)+"H"+mm(last)+"Z");
        for(const y of [q.y,q.t]){
          if(cut||q.face.material!=="wall"||!slabEdges.has(y))rail(y,last,x);
        }
      }
      prev=curr;
    }
    for(const f of events.get(x))if(f.l===x)active.add(f);else active.delete(f);
    last=x;
  }
  for(const q of prev)push("edges",path(last,q.y)+"V"+mm(-q.t));
  for(const [y,rows] of strokes)for(const [a,b] of rows)push("edges",path(a,y)+"H"+mm(b));
  for(const [kind,color] of Object.entries(colors)){
    if(paths.has(kind))svg(s,"path",{d:paths.get(kind).join(""),fill:color,stroke:color,"stroke-width":1});
  }
  svg(s,"path",{d:(paths.get("edges")||[]).join(""),fill:"none",stroke:cut?"#697886":"#283743","stroke-width":cut?12:16});
}
// Draw hardware only at the cutting plane. The casing follows the actual
// intercepted prism, also when the cut passes through a bearing beside the jamb.
function shadeSection(s,{a,b,y,h,shade}){
  const roller=shade==="roller";
  const g=svg(s,"g",{class:"vp-shade-section","data-shade":shade,
    "aria-label":roller?"Rollladenkasten":"Jalousiekasten",
    transform:"translate("+a+" "+(-y-h)+")",stroke:"#253341","stroke-width":12,fill:"none"});
  const w=b-a;
  svg(g,"rect",{width:w,height:h,fill:"#f1f5f8","stroke-width":16});
  const r=Math.min(w,h)*.34,cx=w/2,cy=h/2;
  if(r<27)return;
  if(roller){
    for(const radius of [r,r*.34])svg(g,"circle",{cx,cy,r:radius,fill:"#fff"});
    svg(g,"path",{d:"M"+(cx-r)+" "+cy+"V"+(h-10)});
  }else{
    for(let i=-2;i<=2;i++){
      const z=cy+i*r*.41;
      svg(g,"line",{x1:cx-r,y1:z+r*.13,x2:cx+r,y2:z-r*.13,"stroke-width":16});
    }
  }
}
function vertical(host,model,u,offset=null){
  const cut=offset!==null,g=plate(host),{s,rect,fill}=g;
  const {plan,floors,storeys,outline,peak}=model;
  const {count,rise}=storeys;
  const project=p=>[dot(p,u),dot(p,perp(u))-(offset||0)];
  const wallBounds=api.wallSpecs(floors[0]).filter(w=>w.kind==="exterior").flatMap(w=>api.wallPiece(w).map(p=>model.convert(p)));
  const [x0,x1]=span((wallBounds.length?wallBounds:outline).map(p=>dot(p,u)));
  const margin=Math.max(4200,(x1-x0)*.13);
  const font=Math.min(440,Math.max(235,(x1-x0)/56));
  const underground=model.solids.filter(q=>q.y<0);
  const low=Math.min(0,...underground.map(q=>q.y));
  const slabs=model.solids.filter(q=>q.kind==="slab");
  const slabEdges=new Set(slabs.flatMap(q=>[q.y,q.y+q.h]));
  const view=[x0-margin*1.25,-peak-2000,x1-x0+margin*2.7,peak-low+3500];
  s.setAttribute("viewBox",view.join(" "));
  s.setAttribute("class",cut?"vp-section":"vp-elevation");
  const background=[],slices=[],names=[];
  const specs=floors.map(f=>api.wallSpecs(f));
  // Orthographic projection along the view normal. Keep only the far half of
  // a section, then overlay the true intersections at the cutting plane.
  for(const item of model.solids){
    const {level,key,kind,y,h,tint}=item;
    if(!cut&&(y<0||kind==="stair"||kind==="room"||kind==="slab"))continue;
    const wall=kind==="wall"?specs[level][+key.slice(4)]:null;
    const f=floors[level];
    const door=kind==="door"?f.doors[+key.slice(4)]:null;
    if(!cut&&(wall&&wall.kind!=="exterior"||door&&!f.walls[door.wall]?.outside))continue;
    const ps=item.points.map(project),[near,far]=span(ps.map(p=>p[1]));
    if(cut&&near>0)continue;

    if(cut&&far>=0){
      const loops=[ps,...item.holes.map(r=>r.map(project))];
      for(const [a,b] of intervals(loops)){

        let hatch=null;
        if(kind==="gravel")hatch="gravel";
        if(kind==="insulation")hatch="insulation";
        if(wall)hatch=api.hatchFor(plan,level,wall);
        if(kind==="foundation"||kind==="slab")hatch="concrete";
        if(kind==="room"){
          const name=key.startsWith("space")?f.rooms[+key.slice(5)].name:key.startsWith("hall")?"Flur":"";
          if(name&&b-a>name.length*font*.57+200)names.push({a,b,y:y+rise*.42,name});
          hatch="light";
        }
        slices.push({a,b,y,h,hatch,kind,shade:item.shade});
      }
    }
    if(kind==="room"||kind==="gravel"||kind==="foundation"||kind==="slab")continue;
    const material=wall||kind==="insulation"?"wall":kind==="shade"?"shade":tint==="#87c6df"||tint==="#98b3bd"?"glass":
      kind==="stair"?"step":kind==="balcony"?(h>120&&h<220?"deck":"rail"):
      kind==="door"&&h>1300&&!["#354855","#607584"].includes(tint)?"wood":"frame";
    faceRuns(ps,y,h,material,cut,background);
  }
  if(cut)rect(x0-margin,low,x1+margin,0,fill("light"),"none");
  hiddenLines(s,background,cut,slabEdges);
  if(!cut){
    // Project the actual slab and strip footing extents. Coincident front
    // and rear edges share a single dotted path, also in vector exports.
    const buried=new Map();
    for(const q of underground){
      if(q.kind==="insulation"&&q.key!=="base-xps")continue;
      const [a,b]=span(q.points.map(p=>dot(p,u)));
      buried.set([mm(a),mm(b),q.y,q.h].join(","),{a,b,y:q.y,h:q.h});
    }
    for(const {a,b,y,h} of buried.values()){
      const edge=rect(a,y,b,y+h,"none","#475869",23);
      if(!edge)continue;
      edge.setAttribute("class","vp-below-grade");
      edge.setAttribute("stroke-linecap","round");
      edge.setAttribute("stroke-dasharray","22 65");
    }
    for(const y of slabEdges)if(y>0){
      const edge=lines(s,[[x0,-y],[x1,-y]],14,"#89949f");
      edge.setAttribute("class","vp-slab-edge");
      edge.setAttribute("stroke-dasharray","130 75");
    }
  }
  roofView(g,model.roofs,project,cut);
  for(const q of slices){
    const {a,b,y,h,hatch,kind}=q;
    if(kind==="shade")continue;
    rect(a,y,b,y+h,hatch?fill(hatch):kind==="window"?"#cfdfeb":"#f5f6f7","#14212b",hatch?19:12);
  }
  for(const q of slices)if(q.kind==="shade")shadeSection(s,q);
  for(const {a,b,y,name} of names){
    const x=(a+b)/2;
    if(!slices.some(q=>q.kind==="wall"&&x>q.a&&x<q.b&&y>=q.y&&y<q.y+q.h))
      label(s,x,-y,name,font*.84);
  }
  lines(s,[[x0-margin,0],[x1+margin,0]],26);
  function mark(x,h,text,below=false){
    const y=-h,d=below?1:-1;
    lines(s,[[x-90,y+d*110],[x+90,y+d*110],[x,y]],10,"#273c50","#273c50",true);
    lines(s,[[x-145,y],[x+font*4.8,y]],10,"#435266");
    label(s,x+130,below?y+font*.93:y-55,text,font*.85,"start","#254b6b");
  }
  const levels=[...slabEdges,low,0],at=x1+margin*.55;
  const elevations=api.levels(plan,storeys),available=elevations[count];
  if(low<0&&!slabEdges.has(low))mark(at,low,altitude(low),true);
  for(const slab of slabs)mark(at,slab.y,altitude(slab.y),true);
  for(let i=0;i<=count;i++){
    const y=elevations[i];
    mark(at,y,altitude(y));
    if(i<count&&cut){
      const finish=storeys.floorBuildUps?.[i]??(i?160:170);
      label(s,x1+margin*.55,-y-font*1.64,"FOK "+altitude(y+finish),font*.77,"start","#526f88");
    }
  }
  if(peak>available+1)levels.push(peak);
  const crest=model.roofs.flatMap(r=>r.vertices).filter(v=>Math.abs(v[2]-peak)<1);
  if(peak>available+1)mark(crest.length?middle(span(crest.map(v=>dot(v,u)))):middle([x0,x1]),peak,altitude(peak));
  chain(s,levels,[x0-margin*.72,0],[0,-1],font*.85);
  chain(s,[x0,x1],[0,-peak-950],[1,0],font);
  navigate(s);
  return s;
}
function navigate(s){
  const initial=s.getAttribute("viewBox");
  s.dataset.fullView=initial;
  let pan=null;
  s.addEventListener("wheel",e=>{
    e.preventDefault();e.stopPropagation();
    const [x,y,w,h]=s.getAttribute("viewBox").split(" ").map(Number);
    const orig=Number(initial.split(" ")[2]);
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(s.getScreenCTM().inverse());
    const k=Math.max(orig/24,Math.min(orig,w*Math.exp(Math.sign(e.deltaY)*.23)))/w;
    s.setAttribute("viewBox",w*k>=orig-.01?initial:[p.x+(x-p.x)*k,p.y+(y-p.y)*k,w*k,h*k].join(" "));
  },{passive:false});
  s.addEventListener("dblclick",()=>s.setAttribute("viewBox",initial));
  s.style.userSelect="none";
  s.addEventListener("pointerdown",e=>{
    if(e.button===0)e.preventDefault();
    if(e.target.closest(".vp-cut")||e.button!==0||s.getAttribute("viewBox")===initial)return;
    const [x,y,w,h]=s.getAttribute("viewBox").split(" ").map(Number);
    pan={x,y,w,h,X:e.clientX,Y:e.clientY,k:s.getScreenCTM().a};
    s.setPointerCapture(e.pointerId);
  });
  s.addEventListener("pointermove",e=>{
    if(!pan)return;
    const {x,y,w,h,X,Y,k}=pan;
    s.setAttribute("viewBox",[x+(X-e.clientX)/k,y+(Y-e.clientY)/k,w,h].join(" "));
  });
  s.addEventListener("lostpointercapture",()=>{pan=null});
}
const directions={Nord:[-1,0],Ost:[0,-1],Süd:[1,0],West:[0,1]};
function dominantAxis(outlines){
  // Prefer the dominant pair of perpendicular façade directions, so a
  // single long diagonal wing cannot turn all the chains on an L-shaped lot.
  const axes=new Map();
  for(const r of outlines)r.forEach((p,i)=>{
    const d=sub(r[(i+1)%r.length],p),size=Math.hypot(...d);
    const angle=Math.atan2(d[1],d[0]),quarter=Math.PI/2;
    const key=Math.round((angle-Math.round(angle/quarter)*quarter)*100);
    const prev=axes.get(key);
    axes.set(key,{size:(prev?.size||0)+size,v:prev?.long>size?prev.v:unit(d),long:Math.max(prev?.long||0,size)});
  });
  return [...axes.values()].sort((a,b)=>b.size-a.size)[0].v;
}
// The CAD camera rotates north-up geometry into screen space. Its inverse
// gives the sheet's right axis. Align to this building's grid even when the
// parcel is absent or several buildings have different orientations.
function facadeAxis(outline,angle=0){
  const u=dominantAxis([outline]),a=Math.atan2(u[1],u[0]),q=Math.PI/2;
  const right=a-Math.round((a+angle)/q)*q;
  return [Math.cos(right),Math.sin(right)];
}
function facadeDirections(east){
  const names=["Nord","Nord-Ost","Ost","Süd-Ost","Süd","Süd-West","West","Nord-West"];
  return Object.values(directions).map(v=>{
    const dir=point(v,east),[x,y]=perp(dir);
    const sector=(Math.round(Math.atan2(x,-y)*4/Math.PI)+8)%8;
    return [names[sector],dir];
  });
}
const validCut=c=>Array.isArray(c)&&c.length===3&&c.every(Number.isFinite)&&Math.abs(c[2])<1e7&&Math.abs(Math.hypot(c[0],c[1])-1)<.001;
// Coordinates are relative to the first footprint vertex in project north.
// This avoids tessellating any storeys when only the 2D marker is needed.
function cuttingPlane(plan,convert,turn){
  const outline=plan.outline.points.map(convert),long=mainAxis(outline);
  const east=long[1]<0?perp(long):perp(long).map(x=>-x);
  const stored=validCut(plan.sectionLine)?plan.sectionLine:null;
  const u=turn||(stored?stored.slice(0,2):east),n=perp(u);
  const [[l,r],[t,b]]=bounds(outline.map(p=>axis(p,u)));
  const mid=(t+b)/2;
  const flight=plan.cores.filter(c=>!c.noStair).map(c=>{
    const [a,b,,d]=c.corners.map(convert);
    return dot(plus(plus(a,sub(b,a),.56),sub(d,a),.27),n);
  }).sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid))[0]??mid;
  const clamp=z=>Math.min(b-1,Math.max(t+1,z));
  const offset=clamp(stored&&!turn?stored[2]:flight);
  return {u,east,l,r,t,b,clamp,offset};
}
function cutSymbol(g,plane,project,interactive){
  const {u,l,r,t,b,offset}=plane,size=Math.max(r-l,b-t);
  const marker=svg(g,"g",{class:"vp-cut","aria-label":"Schnittlinie A–A","pointer-events":interactive?"visiblePainted":"none"});
  const at=(x,d=0)=>project(point([x,offset+d],u));
  const scale=Math.min(1.6,Math.max(.9,size/21000)),ends=[l-3300*scale,r+3300*scale],color="#131820";
  const path=lines(marker,ends.map(x=>at(x)),19*scale,color);
  path.style.strokeDasharray="480 85 22 85";path.style.pointerEvents="none";
  for(const x of ends){
    const [cx,cy]=at(x);
    const [tx,ty]=at(x,-510*scale);
    label(marker,tx,ty,"A",285*scale,"middle",color).setAttribute("stroke","none");
    lines(marker,[at(x,-370*scale),at(x-188*scale,-32*scale),at(x+188*scale,-32*scale)],10,color,color,true);
    if(interactive)svg(marker,"circle",{cx,cy,r:410*scale,fill:"transparent",stroke:"none"});
  }
  return marker;
}
api.annotate=function(g,plan,level,project,world,finish,rise,save){
  const base=world(project([0,0])),convert=p=>sub(world(project(p)),base);
  const origin=project([0,0]),ex=sub(world(plus(origin,[1,0])),base),ey=sub(world(plus(origin,[0,1])),base);
  const det=ex[0]*ey[1]-ex[1]*ey[0];if(Math.abs(det)<1e-8)return;
  const put=([x,y])=>plus(origin,[(x*ey[1]-y*ey[0])/det,(y*ex[0]-x*ex[1])/det]);
  measurePlan(g,api.floor(plan,level),project,level,finish,rise,plan.annotations);
  const plane=cuttingPlane(plan,convert);
  const marker=cutSymbol(g,plane,put,!!save);
  if(!save)return;
  marker.style.cursor="move";
  marker.setAttribute("role","slider");marker.setAttribute("tabindex","0");
  marker.setAttribute("aria-valuemin",mm(plane.t));marker.setAttribute("aria-valuemax",mm(plane.b));
  marker.setAttribute("aria-valuenow",mm(plane.offset));
  const n=perp(plane.u);
  let drag=null,z=plane.offset;
  const position=e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(g.getScreenCTM().inverse());
    return dot(sub(world([p.x,p.y]),base),n);
  };
  function update(next){
    z=plane.clamp(next);
    const delta=sub(put(n.map(v=>v*(z-plane.offset))),origin);
    marker.setAttribute("transform","translate("+delta.join(" ")+")");
    marker.setAttribute("aria-valuenow",mm(z));
  }
  const commit=()=>{if(Math.abs(z-plane.offset)>.01&&!save({...plan,sectionLine:[...plane.u,z]}))update(plane.offset)};
  marker.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();e.stopPropagation();marker.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,start:position(e)};
  };
  marker.onpointermove=e=>{if(drag?.id===e.pointerId){e.stopPropagation();update(plane.offset+position(e)-drag.start)}};
  marker.onpointerup=e=>{if(drag?.id===e.pointerId){e.stopPropagation();drag=null;commit()}};
  marker.onlostpointercapture=()=>{if(drag){drag=null;update(plane.offset)}};
  marker.onkeydown=e=>{
    if(!["ArrowUp","ArrowLeft","ArrowRight","ArrowDown"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    update(z+(["ArrowUp","ArrowLeft"].includes(e.key)?-1:1)*(e.shiftKey?500:100));commit();
  };
};
// A single vector sheet with its own zoom and fitted drawing frames.
// Repeated storeys with identical geometry share one drawing on tall buildings.
function sheetPage(host,model,ctx,plan=model.plan){
  const {storeys,floors,convert}=model;
  const plane={...cuttingPlane(plan,convert),east:model.east},flat=p=>axis(convert(p),plane.east);
  const [[l,r],[t,b]]=bounds(plan.outline.points.map(flat));
  const pad=Math.max(4250,Math.min(6000,Math.max(r-l,b-t)*.22))+(+plan.annotations?.offset||0);
  const plots=[];
  for(let i=0;i<storeys.count;i++){
    const prev=plots.at(-1),o=plan.overrides?.find(r=>r.levels.includes(i))?.value||plan;
    const height=floors[i].cores.some(c=>!c.noStair)?api.stairHeight(plan,storeys,i):null;
    const variant=JSON.stringify([plan.wallHatches?.[i],plan.openStates?.[i],storeys.floorBuildUps?.[i],height]);
    if(storeys.count>4&&i>1&&prev.o===o&&prev.variant===variant)prev.last=i;
    else plots.push({i,last:i,o,variant});
  }
  const opts=ctx.layout||{},type=opts.type||"Entwurfsplan",layout=opts.layout||"Gesamtplan";
  const detailed=type==="Ausführungsplan",submission=type==="Eingabeplan";
  const roofAvailable=model.roofs.some(r=>r.blocks?.some(b=>b.role==="rafter"));
  const framed=layout==="Dachstuhl"||detailed&&layout==="Gesamtplan"&&roofAvailable;
  const withSection=layout!=="Grundrisse",withFacades=layout==="Gesamtplan"||layout==="Schnitt und Ansichten";
  if(layout==="Schnitt und Ansichten"||layout==="Dachstuhl")plots.length=0;
  const n=plots.length+Number(framed)+Number(withSection);
  const cols=Math.min(4,Math.max(1,n===5?3:n)),rows=Math.ceil(n/cols);
  const W=1680,margin=35,gap=20,cell=(W-2*margin+gap)/cols-gap;
  const rowH=cols===4?455:cols<3?650:525,end=83+rows*rowH,H=end+575;
  const page=svg(host,"svg",{xmlns:ns,class:"vp-sheet-page",viewBox:"0 0 "+W+" "+H,role:"img","aria-label":"Planlayout "+(ctx.name||"Gebäude")});
  const box=(x,y,width,height,fill="none",stroke="none")=>svg(page,"rect",{x,y,width,height,fill,stroke});
  const rule=(x,y,a,z,color="#acb8c5")=>lines(page,[[x,y],[a,z]],1,color);
  const text=(x,y,s,size=16,bold=400,color="#142e49",anchor="start")=>
    svg(page,"text",{x,y,"font-family":"Arial, sans-serif","font-size":size,"font-weight":bold,fill:color,"text-anchor":anchor},s);
  box(0,0,W,H,"#fff");box(15,15,W-30,H-30,"none","#37485e");
  text(margin,53,ctx.name||"Gebäude",28,700);
  text(W-margin,51,type.toUpperCase()+"   /   "+layout.toUpperCase(),16,600,"#37526e","end");
  rule(margin,68,W-margin,68,"#233e59");
  let number=0;
  const mount=(s,x,y,width,height,title)=>{
    const code=String(++number).padStart(2,"0");
    text(x,y+21,code,15,700,"#2161a5");text(x+35,y+21,title,18,600);
    rule(x,y+31,x+width,y+31);
    for(const [k,v] of Object.entries({x,y:y+39,width,height:height-49,"pointer-events":"none"}))s.setAttribute(k,v);
  };
  const cellAt=j=>[margin+j%cols*(cell+gap),83+Math.floor(j/cols)*rowH];
  const fmt=i=>ctx.floorNames?.[i]||(i?i+". Obergeschoss":"Erdgeschoss");
  for(const [j,{i,last}] of plots.entries()){
    const s=svg(page,"svg",{viewBox:[l-pad,t-pad,r-l+2*pad,b-t+2*pad].join(" "),class:"vp-sheet-floor"});
    const g=api.drawing(plan,flat,true,i,"architecture","",storeys);
    s.append(g);
    if(submission||detailed)for(const p of g.querySelectorAll('path[data-part^="space"],path[data-part^="room"]'))p.setAttribute("fill",submission?"#fff":"#fafafa");
    measurePlan(g,floors[i],flat,i,ctx.finishes?.[i],storeys.rise,plan.annotations);
    cutSymbol(g,plane,p=>axis(p,plane.east),false);
    mount(s,...cellAt(j),cell,rowH,i===last?fmt(i):fmt(i)+" – "+fmt(last));
  }
  if(framed)mount(roofPlan(page,model,plane),...cellAt(plots.length),cell,rowH,"Dachstuhl · Pfetten und Sparren");
  const j=plots.length+Number(framed),remaining=cols-j%cols;
  if(withSection)mount(vertical(page,model,plane.u,plane.offset),...cellAt(j),remaining*cell+(remaining-1)*gap,rowH,"Schnitt A–A");
  const width=550;
  if(withFacades)for(const [i,[name,dir]] of facadeDirections(model.east).entries()){
    mount(vertical(page,model,dir),margin+i%2*(width+gap),end+Math.floor(i/2)*267,width,267,"Ansicht von "+name);
  }
  const x=margin+2*(width+gap),z=W-margin;
  text(x,end+21,"Zeichenerklärung",18,600);rule(x,end+31,z,end+31);
  const fill=api.patterns(page);
  const key=gridsLabel(plan.options.construction);
  const legend=[[key+" · Außenwand",plan.options.construction||"masonry",plan.options.wall],["Wohnungstrennwand · SPZ","spz",240],
    ["Treppenhaus · SPZ","spz",175],["Aufzugsschacht · Stahlbeton","concrete",200],["Randdämmung · Platte und Decken","insulation",120]];
  const specs=api.wallSpecs(floors[0]);
  const shown=legend.filter((_,i)=>!i||i===4||specs.some(w=>w.kind===["","party","stair","shaft"][i]));
  shown.forEach(([name,pattern,mm],i)=>{
    const y=end+62+i*40;
    const sample=svg(page,"svg",{x,y:y-18,width:62,height:23,viewBox:"0 0 760 280"});
    svg(sample,"rect",{width:760,height:280,fill:fill(pattern),stroke:"#213148","stroke-width":19});
    text(x+76,y,name,16);text(z,y,(mm/10).toLocaleString("de-DE")+" cm",16,400,"#142e49","end");
  });
  rule(x,end+262,z,end+262);
  text(x,end+296,"Gebäudedaten",18,600);
  [["Bauweise",key],["Geschosse",storeys.count],["OK Rohboden bis UK Decke",altitude(storeys.rise).slice(1)+" m"],
   ["Oberkante",altitude(model.peak)+" m"]].forEach(([k,v],i)=>{
    const y=end+329+31*i;text(x,y,k,16);text(z,y,v,16,600,"#142e49","end");
  });
  rule(x,end+452,z,end+452,"#233e59");
  const head=opts.head||"Standard";
  if(head==="Werkplanung"){
    box(x,end+458,z-x,78,"#f1f5fa","#526b83");
    text(x+10,end+482,"VECTOPLAN   /   "+type.toUpperCase(),16,700);
    text(x+10,end+510,opts.author||"Bearbeitung",15,500);
    text(z-10,end+510,opts.number||"Blatt 01",16,700,"#142e49","end");
  }else if(head!=="Ohne Plankopf"){
    text(x,end+486,opts.author||"VECTOPLAN",19,700);
    text(z,end+486,type.toUpperCase(),15,600,"#2161a5","end");
    text(x,end+520,"Höhen in m  ·  Projekt-Nord",15,400,"#37526e");
    if(opts.number)text(z,end+520,opts.number,15,600,"#142e49","end");
  }
  if(!withFacades){
    const q=api.quantities(plan,storeys),openings=q.flatMap(row=>row.openings);
    const num=v=>v.toLocaleString("de-DE",{minimumFractionDigits:2,maximumFractionDigits:2});
    const sum=(records,key)=>num(records.reduce((s,r)=>s+r[key],0));
    const members=model.roofs.flatMap(r=>r.blocks||[]);
    for(const [j,[title,items]] of [
      ["Beton und Öffnungsschalung",[
        ["Platten netto",sum(q,"net")+" m² · "+sum(q,"volume")+" m³"],
        ["Streifen 50 × 100 cm",num(q[0].foundation.concrete)+" m³"],
        ["XPS 12 cm / Kies 15 cm",num(q[0].foundation.xps)+" / "+num(q[0].foundation.gravel)+" m³"],
        ["Deckenöffnungen",String(openings.length)],["Flächenabzug",sum(openings,"area")+" m²"],
        ["Leibungslänge",sum(openings,"length")+" m"],["Leibungsschalung",sum(openings,"formwork")+" m²"]]],
      ["Konstruktion",[
        ["Bodenplatte",num(q[0].mm/10)+" cm"],["Randdämmung","12 cm"],["Deckendicke EG",num((floors[0].options.slab||200)/10)+" cm"],
        ...[["Sparren","rafter"],["Pfetten","purlin"],["Konterlatten","counter_batten"],["Dachlatten","tile_batten"]]
          .map(([k,r])=>[k,String(members.filter(b=>b.role===r).length)])]]
    ].entries()){
      const a=margin+j*(width+gap);
      text(a,end+21,title,18,600);rule(a,end+31,a+width,end+31);
      items.forEach(([k,v],i)=>{text(a,end+67+36*i,k);text(a+width,end+67+36*i,v,16,600,"#142e49","end")});
    }
  }
  page.dataset.planType=type;
  navigate(page);return page;
}
const gridsLabel=k=>k==="timber"?"Holzbau":k==="steel"?"Stahlbau":"Mauerwerksbau";
function downloadSheet(page,name){
  const copy=page.cloneNode(true);
  copy.setAttribute("viewBox",page.dataset.fullView||page.getAttribute("viewBox"));
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml"}));
  link.download=name+".svg";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function fullSheet(page){
  const copy=page.cloneNode(true);
  copy.setAttribute("viewBox",page.dataset.fullView||page.getAttribute("viewBox"));
  return copy;
}
function printPlan(page,format){
  const frame=document.createElement("iframe");
  frame.setAttribute("title","Druckansicht");
  Object.assign(frame.style,{position:"fixed",width:"1px",height:"1px",left:"-99px",border:"none"});
  document.body.append(frame);
  const win=frame.contentWindow,doc=win.document;
  const style=doc.createElement("link");
  style.rel="stylesheet";
  style.href=document.querySelector('link[href*="automatic_plan.css"]').href;
  doc.documentElement.className="vp-print";
  doc.body.dataset.paper=format;
  doc.body.append(fullSheet(page));
  doc.title=page.getAttribute("aria-label")||"Planlayout";
  win.onafterprint=()=>setTimeout(()=>frame.remove(),250);
  style.onload=()=>{win.focus();win.print()};
  style.onerror=()=>{frame.remove();const out=page.closest(".vp-layout")?.querySelector("output");
    if(out){out.hidden=false;out.textContent="Druckvorlage konnte nicht geladen werden."}};
  doc.head.append(style);
  setTimeout(()=>frame.remove(),180000);
}
// Local, lossless PDF. Stream RGB scanlines in bands so large sheets do not
// require an additional full-page RGBA canvas. Printing uses the vector SVG.
async function exportPDF(page,format){
  const [w,h]=({A3:[420,297],A2:[594,420],A1:[841,594],A0:[1189,841]})[format];
  const copy=fullSheet(page),[, ,dx,dy]=copy.getAttribute("viewBox").split(" ").map(Number);
  const k=Math.min((w-12)/dx,(h-12)/dy),px=Math.min(300/25.4,7600/Math.max(dx*k,dy*k));
  const width=Math.round(dx*k*px),height=Math.round(dy*k*px);
  copy.setAttribute("width",width);copy.setAttribute("height",height);
  const src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml"}));
  const image=new Image();image.src=src;
  let pixels;
  try{
    await image.decode();
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=256;
    const c=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
    const zip=new CompressionStream("deflate"),writer=zip.writable.getWriter();
    const compressed=new Response(zip.readable).blob();
    for(let i=0;i<height;i+=256){
      const size=Math.min(height-i,256);
      c.fillStyle="white";c.fillRect(0,0,width,size);
      c.drawImage(image,0,-i,width,height);
      const data=c.getImageData(0,0,width,size).data,rgb=new Uint8Array(width*size*3);
      for(let j=0,p=0;j<data.length;j+=4){rgb[p++]=data[j];rgb[p++]=data[j+1];rgb[p++]=data[j+2]}
      await writer.write(rgb);
    }
    await writer.close();pixels=await compressed;
  }finally{URL.revokeObjectURL(src)}
  const pt=n=>(n*72/25.4).toFixed(3);
  const content="q "+pt(dx*k)+" 0 0 "+pt(dy*k)+" "+pt((w-dx*k)/2)+" "+pt((h-dy*k)/2)+" cm /Plan Do Q";
  const chunks=[],offsets=[];
  let size=0;
  function put(data){chunks.push(data);size+=typeof data==="string"?data.length:data.size}
  function object(...parts){
    offsets.push(size);put(offsets.length+" 0 obj\n");parts.forEach(put);put("\nendobj\n");
  }
  put("%PDF-1.5\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pt(w)+" "+pt(h)+"] /Resources << /XObject << /Plan 4 0 R >> >> /Contents 5 0 R >>");
  object("<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Width "+width+" /Height "+height+" /Filter /FlateDecode /Length "+pixels.size+" >>\nstream\n",pixels,"\nendstream");
  object("<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream");
  const xref=size;
  put("xref\n0 6\n0000000000 65535 f \n");
  for(const n of offsets)put(String(n).padStart(10,"0")+" 00000 n \n");
  put("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(chunks,{type:"application/pdf"});
}
const sheetIcons={
  building:"M3 21V7l10-4v18M13 9h8v12H3M7 10h2m-2 4h2m-2 4h2m8-5h1m-1 4h1",
  layout:"M2 4h20v16H2ZM2 12h20M12 4v8m4 0v8",
  head:"M2 4h20v16H2Zm8 16v-8h12m-12 4h12m-5 0v4",
  type:"M6 3h12l3 3v12H6Zm9 0v5h6M3 7v14h14M9 11h9m-9 3h6",
  detail:"M2 12h20M5 8v8m14-8v8M2 6l3-3 3 3m8 0 3-3 3 3M5 3v5m14-5v5M5 19v2m14-2v2",
  fit:"M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M7 7h10v10H7Z",
  pdf:"M5 3h10l4 4v5m-4-9v5h4M5 3v18h5m5-9v9m-4-4 4 4 4-4M7 11h5",
  print:"M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6Zm10-3h2",
  svg:"M4 4h16v16H4Zm4 12 4-8 4 8ZM3 3h3v3H3Zm15 15h3v3h-3Z"
};
const defaults={layout:"Gesamtplan",type:"Entwurfsplan",head:"Standard",number:"",author:"",format:"A2"};
const planTools=[["building","Gebäude","Gebäude auswählen"],["layout","Layout","Planlayout auswählen"],["head","Plankopf","Plankopf auswählen"],["type","Planart","Planart auswählen"],
  ["detail","Schnitt","Schnitt bearbeiten"],["fit","Einpassen","Blatt einpassen"],["pdf","PDF","PDF exportieren"],["print","Drucken","Plan drucken"],["svg","SVG","SVG speichern"]];
api.layout=function(host,entries,selected,change){
  host.innerHTML='<aside class="vp-tools" aria-label="Planwerkzeuge"></aside><div class="vp-board"></div><section class="vp-options" hidden></section><output role="status" hidden></output>';
  const rail=host.querySelector("aside"),board=host.querySelector(".vp-board"),panel=host.querySelector(".vp-options"),info=host.querySelector("output");
  if(!entries.length){board.textContent="Erstelle zuerst ein Gebäude mit automatischem Grundriss.";return}
  host.settings??=new Map();
  let current=entries.find(e=>e.id===selected)||entries[0],opts,model,page;
  const buttons={};
  function show(){
    opts=host.settings.get(current.id)||{...defaults};
    host.settings.set(current.id,opts);
    const {plan,storeys,ctx,save}=current;
    change(current.id);
    model=sheetModel(plan,{...storeys,floorBuildUps:ctx.finishes},ctx);
    buttons.detail.disabled=!save;
    buttons.building.title=ctx.name||"Gebäude";
    if(opts.layout==="Dachstuhl"&&!model.roofs.some(r=>r.blocks?.some(b=>b.role==="rafter")))opts.layout="Gesamtplan";
    draw();
  }
  function draw(){
    board.replaceChildren();
    page=sheetPage(board,model,{...current.ctx,layout:opts});
    buttons.type.title=opts.type;buttons.layout.title=opts.layout;buttons.head.title=opts.head;
  }
  function close(){panel.hidden=true;for(const b of Object.values(buttons))b.setAttribute("aria-expanded","false")}
  board.onpointerdown=e=>{if(e.button===0)e.preventDefault();close()};
  host.onkeydown=e=>{if(e.key==="Escape"&&!panel.hidden){e.stopPropagation();close()}};
  function field(key,title,values){
    const row=document.createElement("label"),el=document.createElement(values?"select":"input");
    row.append(title,el);panel.append(row);el.name=key;
    if(values)for(const v of values)el.add(new Option(...(Array.isArray(v)?v:[v,v])));
    else el.maxLength=key==="number"?16:20;
    el.value=key==="building"?current.id:opts[key];
    el.onchange=()=>{
      if(key==="building"){current=entries.find(e=>e.id===el.value);show();close()}
      else{opts[key]=el.value;draw()}
    };
    return el;
  }
  function options(key,title){
    const same=!panel.hidden&&panel.dataset.panel===key;
    close();if(same)return;
    panel.hidden=false;panel.dataset.panel=key;buttons[key].setAttribute("aria-expanded","true");
    panel.innerHTML='<strong></strong><button type="button" aria-label="Schließen">×</button>';
    panel.querySelector("strong").textContent=title;panel.querySelector("button").onclick=close;
    panel.style.top=Math.max(8,Math.min(host.clientHeight-296,buttons[key].offsetTop-3))+"px";
    if(key==="building")field(key,"Gebäude",entries.map(e=>[e.ctx.name||"Gebäude",e.id]));
    if(key==="layout"){
      const names=["Gesamtplan","Grundrisse","Schnitt und Ansichten"];
      if(model.roofs.some(r=>r.blocks?.some(b=>b.role==="rafter")))names.push("Dachstuhl");
      field(key,"Blattinhalt",names);
      field("format","Papierformat · Querformat",["A3","A2","A1","A0"]);
    }
    if(key==="head"){
      field(key,"Vorlage",["Standard","Werkplanung","Ohne Plankopf"]);
      field("author","Planverfasser");field("number","Plannummer");
    }
    if(key==="type")field(key,"Planart",["Entwurfsplan","Eingabeplan","Ausführungsplan"]);
  }
  function downloadName(){return [current.ctx.name||"Gebäude",opts.type,opts.layout,opts.number].filter(Boolean).join(" - ")}
  async function pdf(){
    const name=downloadName(),{ctx}=current,ref=[opts.type,opts.layout,opts.number].join("-");
    buttons.pdf.disabled=true;info.hidden=false;info.textContent="PDF wird erstellt …";
    try{
      const data=await exportPDF(page,opts.format),link=document.createElement("a");
      link.download=name+".pdf";link.href=URL.createObjectURL(data);link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),3000);
      info.hidden=true;
      if(ctx.publish)await ctx.publish(data,ref);
    }catch(error){info.textContent="PDF konnte nicht erstellt werden. "+error.message}
    finally{buttons.pdf.disabled=false}
  }
  const actions={fit:()=>page.setAttribute("viewBox",page.dataset.fullView),print:()=>printPlan(page,opts.format),
    svg:()=>downloadSheet(page,downloadName()),pdf,detail:()=>showDrawings(current.plan,current.storeys,current.level,current.ctx,current.save)};
  for(const [key,name,title] of planTools){
    const b=buttons[key]=document.createElement("button");
    b.type="button";b.title=title;b.setAttribute("aria-label",title);b.dataset[key]="";
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+sheetIcons[key]+'"/></svg><span>'+name+'</span>';
    b.onclick=()=>{if(actions[key]){close();actions[key]()}else options(key,title)};
    rail.append(b);
  }
  show();
};
function showDrawings(plan,storeys,level,ctx,apply){
  const model=sheetModel(plan,{...storeys,floorBuildUps:ctx.finishes},ctx);
  const dialog=document.createElement("dialog");
  dialog.className="vp-sheets";dialog.setAttribute("aria-label","Gebäudezeichnungen");
  dialog.dataset.editorUiInteractive="true";
  dialog.innerHTML=`<header><strong></strong><nav><button data-tab="Planlayout">Planlayout</button><button data-tab="Grundriss">Grundriss</button><button data-tab="Dachstuhl">Dachstuhl</button><button data-tab="Schnitt">Schnitt A–A</button><button data-tab="Ansichten">Ansichten</button></nav>
    <button data-close>Fertig</button></header>
    <section class="vp-paper"><article><div><select aria-label="Plangeschoss"></select><button data-rotate>Quer / längs</button>
    <label><input type="checkbox" checked> Maßketten</label></div><figure></figure></article>
    <article><div><b>Schnitt A–A</b><span></span></div><figure></figure></article></section>
    <footer><output></output><button data-download>SVG speichern</button></footer>`;
  document.body.append(dialog);
  const $=q=>dialog.querySelector(q),[left,right]=dialog.querySelectorAll("article"),paper=$(".vp-paper");
  const planBox=left.querySelector("figure"),detail=right.querySelector("figure"),note=$("output"),levels=$("select");
  $("[data-tab=Dachstuhl]").hidden=!model.roofs.some(r=>r.blocks?.some(b=>b.role==="rafter"));
  $("strong").textContent=ctx.name||"Gebäude";
  for(let i=0;i<storeys.count;i++)levels.add(new Option(i?i+". Obergeschoss":"Erdgeschoss",i));
  levels.value=String(level);
  const plane={...cuttingPlane(plan,model.convert),east:model.east},east=plane.east;
  const flat=p=>axis(model.convert(p),east);
  const [[l,r],[t,b]]=bounds(plan.outline.points.map(flat));
  const size=Math.max(b-t,r-l),pad=Math.max(3600,size*.14);
  let {u,offset}=plane,tab="Schnitt",changed=false,drag=false,view;
  function cutExtents(){
    const [xs,zs]=bounds(model.outline.map(p=>axis(p,u)));
    return {xs,zs};
  }
  function update(){
    if(!view||tab!=="Schnitt")return;
    view.querySelector(".vp-cut")?.remove();
    const {xs:[x0,x1],zs:[z0,z1]}=cutExtents();
    offset=Math.min(z1-1,Math.max(z0+1,offset));
    const marker=svg(view,"g",{class:"vp-cut",role:"slider",tabindex:0,"aria-label":"Schnittlinie A–A","aria-valuemin":0,"aria-valuemax":mm(z1-z0),"aria-valuenow":mm(offset-z0)});
    const at=(x,d=0)=>axis(point([x,offset+d],u),east);
    const ends=[x0-pad*.41,x1+pad*.41],color="#131820",scale=Math.max(1,size/16500);
    lines(marker,ends.map(x=>at(x)),19*scale,color).style.strokeDasharray="480 85 22 85";
    for(const x of ends){
      const [cx,cy]=at(x,-510*scale);
      label(marker,cx,cy,"A",285*scale,"middle",color).setAttribute("stroke","none");
      lines(marker,[at(x,-370*scale),at(x-188*scale,-32*scale),at(x+188*scale,-32*scale)],10,color,color,true);
    }
    const hit=lines(marker,ends.map(x=>at(x)),Math.max(650,scale*530),"transparent");
    hit.setAttribute("pointer-events","stroke");
    marker.onkeydown=e=>{
      if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key))return;
      e.preventDefault();offset+=(["ArrowUp","ArrowLeft"].includes(e.key)?-1:1)*(e.shiftKey?500:100);
      changed=true;update();view.querySelector(".vp-cut").focus();
    };
    right.querySelector("span").textContent=((offset-z0)/1000).toFixed(2).replace(".",",")+" m ab Außenachse";
    const previous=detail.firstChild;
    detail.replaceChildren();const drawing=vertical(detail,model,u,offset);
    if(previous&&previous.dataset.fullView===drawing.dataset.fullView)
      drawing.setAttribute("viewBox",previous.getAttribute("viewBox"));
  }
  function drawPlan(){
    planBox.replaceChildren();
    view=svg(planBox,"svg",{xmlns:ns,viewBox:[l-pad,t-pad,r-l+pad*2,b-t+pad*2].join(" ")});
    navigate(view);
    const f=api.floor(plan,+levels.value);
    const g=api.drawing(plan,flat,true,+levels.value,"architecture","",model.storeys);view.append(g);
    if($("input").checked)measurePlan(g,f,flat,+levels.value,ctx.finishes?.[+levels.value],storeys.rise,plan.annotations);
    view.onpointerdown=e=>{
      if(e.button!==0||!e.target.closest(".vp-cut"))return;
      e.preventDefault();view.setPointerCapture(e.pointerId);drag=true;
    };
    view.onpointermove=e=>{
      if(!drag)return;
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(view.getScreenCTM().inverse());
      offset=dot(point([p.x,p.y],east),perp(u));changed=true;update();
    };
    view.onlostpointercapture=()=>{drag=false};
    update();
  }
  function render(next){
    tab=next;
    for(const el of dialog.querySelectorAll("[data-tab]"))el.setAttribute("aria-pressed",el.dataset.tab===tab);
    paper.dataset.page=tab;
    for(const el of paper.querySelectorAll(".vp-face"))el.remove();
    paper.querySelector(".vp-sheet-page")?.remove();
    left.hidden=tab==="Ansichten"||tab==="Planlayout";right.hidden=tab!=="Schnitt";$("[data-rotate]").hidden=tab!=="Schnitt";
    if(tab==="Dachstuhl"){
      const frame=document.createElement("article");
      frame.className="vp-face";frame.innerHTML="<div><b>Dachstuhl · Pfetten und Sparren</b></div><figure></figure>";
      left.hidden=true;paper.append(frame);
      navigate(roofPlan(frame.querySelector("figure"),model,plane));
      note.textContent="Mausrad zum Zoomen · Doppelklick zum Einpassen";
      return;
    }
    if(tab==="Planlayout"){
      sheetPage(paper,model,ctx,{...plan,sectionLine:[...u,offset]});
      note.textContent="Mausrad zum Zoomen · Ziehen zum Verschieben · Doppelklick zum Einpassen";
      return;
    }
    if(tab==="Ansichten"){
      for(const [name,dir] of facadeDirections(model.east)){
        const frame=document.createElement("article");
        frame.className="vp-face";frame.innerHTML="<div><b></b></div><figure></figure>";
        frame.querySelector("b").textContent="Ansicht von "+name;
        paper.append(frame);vertical(frame.querySelector("figure"),model,dir);
      }
    }else drawPlan();
    note.textContent=(tab==="Schnitt"?"Schnittlinie ziehen · Pfeiltasten 10 cm":tab==="Ansichten"?"Gebäudeachsen · Höhen in m":"Öffnungen · Wandketten · Gesamtmaße")+"   |   Mausrad zum Zoomen · Doppelklick zum Einpassen";
  }
  for(const el of dialog.querySelectorAll("[data-tab]"))el.onclick=()=>render(el.dataset.tab);
  $("[data-rotate]").onclick=()=>{
    u=Math.abs(dot(east,u))>.9?perp(east):east;
    offset=cuttingPlane(plan,model.convert,u).offset;changed=true;update();
  };
  levels.onchange=drawPlan;$("input").onchange=drawPlan;
  $("[data-download]").onclick=()=>{
    if(tab==="Planlayout")return downloadSheet(paper.querySelector(".vp-sheet-page"),tab);
    const drawings=[...paper.querySelectorAll("article:not([hidden]) figure > svg")];
    const page=document.createElementNS(ns,"svg"),rows=drawings.length===4?2:1,cols=drawings.length===1?1:2;
    page.setAttribute("viewBox","0 0 "+cols*1200+" "+rows*950);
    drawings.forEach((draw,i)=>{
      const copy=draw.cloneNode(true);
      copy.setAttribute("viewBox",draw.dataset.fullView);
      const x=i%cols*1200,y=Math.floor(i/cols)*950;
      const title=draw.closest("article").querySelector("b")?.textContent||levels.selectedOptions[0].textContent;
      label(page,x+35,y+48,title,26,"start");
      for(const [k,v] of Object.entries({x,y:y+60,width:1200,height:875}))copy.setAttribute(k,v);
      page.append(copy);
    });
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(page)],{type:"image/svg+xml"}));
    link.download=tab+".svg";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>dialog.remove();
  $("[data-close]").onclick=async e=>{
    e.currentTarget.disabled=true;
    try{if(changed)await apply({...plan,sectionLine:[...u,offset]});dialog.close()}
    catch(err){note.textContent=err.message;$("[data-close]").disabled=false}
  };
  dialog.showModal();render(tab);
}
api.sheetControls=function(host,current,storeys,level,ctx,apply){
  const row=document.createElement("div");row.className="ap-sheets";
  const show=document.createElement("button");show.type="button";show.textContent="Grundriss, Schnitt & Ansichten";
  show.onclick=()=>showDrawings(current(),storeys,level,ctx,apply);
  row.append(show);
  host.append(row);
};
api.sections={cuttingPlane,sheetModel,intervals,measure,directions,facadeDirections,vertical,showDrawings};
})(globalThis.VPPlan);
