// Floor plans for freeform solids. Model coordinates are millimetres, Y is up.
// Derive from the authored mesh on both clients. Never save a second outline.
(function(root){
"use strict";
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const pairs=r=>r.map((v,i)=>[v,r[(i+1)%r.length]]);
const area=r=>pairs(r).reduce((s,[[x,y],[a,b]])=>s+x*b-y*a,0)/2;
const box=r=>[0,1].map(k=>[Math.min(...r.map(p=>p[k])),Math.max(...r.map(p=>p[k]))]);
const inside=(r,[x,y])=>pairs(r).reduce((odd,[[a,b],[u,v]])=>((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))?!odd:odd,false);
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const clean=r=>r.filter((p,i)=>{
  const a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length];
  return Math.abs((a[0]-p[0])*(b[1]-p[1])-(a[1]-p[1])*(b[0]-p[0]))>.001*dist(a,b);
});
function contours(M,mesh,y){
  const loops=M.section(mesh,y).filter(s=>s.closed).map(s=>clean(s.points.slice(0,-1)))
    .filter(r=>r.length>=3&&Math.abs(area(r))>10).sort((a,b)=>Math.abs(area(b))-Math.abs(area(a)));
  const shapes=[];
  for(const ring of loops){
    const outer=shapes.find(s=>inside(s.points,ring[0])&&!s.holes.some(h=>inside(h,ring[0])));
    if(outer)outer.holes.push(ring);
    else shapes.push({points:ring,holes:[]});
  }
  return shapes;
}
// Intersect complete lines with every loop. Even/odd intervals preserve courtyards
// and separate wings even along a concave or tapered floor plate.
function spans(shape,k,pos){
  const xs=[];
  for(const r of [shape.points,...shape.holes])for(const [a,b] of pairs(r)){
    if((a[k]>pos)===(b[k]>pos))continue;
    xs.push(lerp(a,b,(pos-a[k])/(b[k]-a[k]))[1-k]);
  }
  xs.sort((a,b)=>a-b);
  return xs.filter((_,i)=>!(i%2)).map((a,i)=>[a,xs[2*i+1]]).filter(([a,b])=>b-a>1);
}
function fits(s,x,y,w,h){
  const corners=rect(x,y,w,h);
  if(!corners.every(p=>inside(s.points,p)&&!s.holes.some(r=>inside(r,p))))return false;
  for(const r of [s.points,...s.holes])for(const [a,b] of pairs(r)){
    if(a[0]>=x&&a[0]<=x+w&&a[1]>=y&&a[1]<=y+h)return false;
    for(const k of [0,1])for(const v of k?[y,y+h]:[x,x+w]){
      if((a[k]>v)===(b[k]>v))continue;
      const u=lerp(a,b,(v-a[k])/(b[k]-a[k]))[1-k];
      if(k?u>=x&&u<=x+w:u>=y&&u<=y+h)return false;
    }
  }
  return true;
}
const mapShape=(s,fn)=>({points:s.points.map(fn),holes:s.holes.map(r=>r.map(fn))});
function coreFor(levels){
  if(levels.length<2||levels.some(s=>!s.length))return null;
  const smallest=levels.slice().sort((a,b)=>Math.abs(area(a[0].points))-Math.abs(area(b[0].points)))[0][0];
  const [[x,X],[y,Y]]=box(smallest.points);
  const fractions=[.5,.4,.6,.3,.7,.2,.8,.1,.9];
  for(const fy of fractions)for(const fx of fractions){
    const a=x+(X-x)*fx-2100,b=y+(Y-y)*fy-1100;
    if(levels.every(shapes=>shapes.some(s=>fits(s,a-300,b-2400,4800,4900))))return [a,b];
  }
  return null;
}
function partition(s,core,options,level,out,world){
  const [[x,X],[y,Y]]=box(s.points),w=X-x,h=Y-y;
  const kind=options.usage,office=kind==="office",hall=kind==="industrial";
  const hasCore=core&&fits(s,...core,4200,2200);
  const low=hasCore?core[1]-1900:y+h/2-950,high=low+1900;
  const walls=out.walls;
  function wall(a,b,door=false,swing=1){
    const d=dist(a,b);
    if(d<80)return;
    // Reserve the leaf sweep on the room side, especially at angled ends.
    let gap=0,center=.5;
    if(door&&d>1260){
      const size=Math.min(1000,d-320),dx=(b[0]-a[0])/d,dy=(b[1]-a[1])/d;
      const inset=options.edge==="outside"?options.wall+35:35;
      for(const t of [.5,.55,.45,.6,.4,.65,.35,.7,.3]){
        if(Math.min(t,1-t)*d<size/2+120)continue;
        const tests=[-size/2-inset,size/2+inset].flatMap(u=>[-inset,size+inset].map(v=>
          [a[0]+dx*(d*t+u)-dy*v*swing,a[1]+dy*(d*t+u)+dx*v*swing]));
        if(tests.every(p=>inside(s.points,p)&&!s.holes.some(h=>inside(h,p)))){
          gap=size;center=t;break;
        }
      }
      if(!gap)gap=Math.min(900,d-320);
    }
    walls.push({a:world(a),b:world(b),gap,center,swing});
  }
  function label(name,u,v){
    if(inside(s.points,[u,v])&&!s.holes.some(r=>inside(r,[u,v]))&&
       !(hasCore&&u>core[0]-250&&u<core[0]+4450&&v>high-200&&v<high+2400))
      out.labels.push({name,at:world([u,v])});
  }
  if(options.interior){
    if(hall){
      // A clear production bay, service rooms only along one short side.
      const end=x+Math.min(5100,w*.24);
      if(w>11500&&h>6300){
        const cuts=[y,y+h*.32,y+h*.63,Y];
        for(const [a,b] of spans(s,0,end))for(let j=0;j<3;j++){
          const l=Math.max(a,cuts[j]),r=Math.min(b,cuts[j+1]);
          if(r-l<1250||hasCore&&end>core[0]-300&&x<core[0]+4500&&l<high&&r>low)continue;
          wall([end,l],[end,r],true);
          const middle=(l+r)/2;
          const span=spans(s,1,middle).find(([u,v])=>u<=end&&v>=end);
          if(span)label(["Büro","WC / Spinde","Lager"][j],(span[0]+end)/2,middle);
        }
        for(const v of cuts.slice(1,-1))for(const [a,b] of spans(s,1,v))
          if(a<end&&!(hasCore&&v>=low&&v<=high&&end>core[0]))wall([a,v],[Math.min(b,end),v]);
      }
      label("Halle",x+w*.64,y+h*.62);
    }else{
      let index=0;
      for(const side of [-1,1]){
        const v=side<0?low:high,depth=side<0?v-y:Y-v;
        if(depth<1900)continue;
        for(const [start,end] of spans(s,1,v)){
          const bands=hasCore&&side>0&&start<core[0]&&end>core[0]+4200?
            [[start,core[0]],[core[0]+4200,end]]:[[start,end]];
          for(const [left,right] of bands){
          const len=right-left,n=Math.max(1,Math.min(36,Math.floor(len/(office?3500:3200))));
          if(len<1600)continue;
          for(let j=0;j<n;j++){
            const l=left+j*len/n,r=left+(j+1)*len/n,u=(l+r)/2;
            if(j||left!==start)for(const [a,b] of spans(s,0,l)){
              if(a<=v+.01&&b>=v-.01)wall([l,v],[l,side<0?a:b]);
            }
            const ext=spans(s,0,u).find(([a,b])=>a<=v&&b>=v);
            if(!ext)continue;
            const far=side<0?ext[0]:ext[1];
            if(Math.abs(far-v)<1400)continue;
            wall([l,v],[r,v],true,side);
            const names=office?["Besprechung","Büro","Büro","Teeküche","WC","Teamraum"]:
              (level?["Schlafen","Bad/WC","Kind","Wohnen","Küche"]:["Wohnen","Küche","Bad/WC","Schlafen","Kind"]);
            label(names[index++%names.length],u,(v+far)/2);
          }
          }
          if(bands.length===2){
            const l=core[0],r=l+4200;
            const far=spans(s,0,l).find(([a,b])=>a<=v&&b>=v)?.[1];
            if(far!==undefined){
              wall([l,v],[l,Math.min(far,v+2200)]);
              if(far>v+2300){
                wall([l,v+2200],[l,far],true,-1);
                const back=spans(s,0,l+2100).find(([a,b])=>a<=v&&b>=v)?.[1];
                if(back>v+3550)label(office?"Archiv":"Abstellen",l+2100,(v+2200+back)/2);
              }
            }
            wall([l,v+2200],[r,v+2200]);
          }
        }
      }
      const mid=(low+high)/2;
      for(const [a,b] of spans(s,1,mid))if(b-a>2300)label(index?"Flur":office?"Büro":"Wohnen",hasCore?(core[0]-a>b-core[0]-4200?(a+core[0])/2:(b+core[0]+4200)/2):(a+b)/2,mid);
    }
  }
  if(options.skeleton){
    const step=options.grid,ox=(Math.ceil((x+420)/step-.5)+.5)*step,oy=(Math.ceil((y+420)/step-.5)+.5)*step;
    for(let i=ox;i<X-350;i+=step)for(let j=oy;j<Y-350;j+=step){
      if(out.columns.length>=400)break;
      if(options.interior&&!hall&&j>=low-250&&j<=high+250)continue;
      if(hasCore&&i>=core[0]-400&&i<=core[0]+4600&&j>=high-400&&j<=high+2600)continue;
      if(!fits(s,i-325,j-325,650,650))continue;
      const center=world([i,j]);
      if(walls.some(({a,b,gap,center:t})=>gap&&dist(center,lerp(a,b,t))<gap+300))continue;
      out.columns.push(rect(i-175,j-175,350,350).map(world));
    }
  }
}
// Constrain interior elements over the whole floor height. A single cut
// would leave the ends of straight walls outside a curved or stepped wing.
function fitWalls(f,cuts){
  const at=(s,p)=>inside(s.points,p)&&!s.holes.some(q=>inside(q,p));
  f.columns=f.columns.filter(r=>cuts.every(shapes=>shapes.some(s=>r.every(p=>at(s,p)))));
  f.solids=f.walls.flatMap(({a,b,gap,center,width=115,height,key})=>{
    const d=dist(a,b),u=(b[0]-a[0])/d,v=(b[1]-a[1])/d;
    const local=([x,z])=>[(x-a[0])*u+(z-a[1])*v,(z-a[1])*u-(x-a[0])*v];
    let ranges=[[0,d]];
    for(const shapes of cuts){
      const cross=shapes.map(s=>mapShape(s,local));
      for(const offset of [-width/2-1.5,width/2+1.5]){
        const bands=cross.flatMap(s=>spans(s,1,offset));
        ranges=ranges.flatMap(([l,r])=>bands.map(([p,q])=>[Math.max(l,p+8),Math.min(r,q-8)]).filter(([x,y])=>y-x>60));
        if(!ranges.length)return [];
      }
    }
    return ranges.map(([l,r])=>{
      const door=gap&&center*d-gap/2>=l&&center*d+gap/2<=r;
      return {a:lerp(a,b,l/d),b:lerp(a,b,r/d),width,height,key,gap:door?gap:0,center:(center*d-l)/(r-l)};
    });
  });
}
// Joined offsets for the exterior and interior wall skins. Horizontal faces
// follow the same displaced corner vertices, including stepped roof plates.
function skin(M,mesh,amount){
  if(!amount)return mesh;
  const dirs=mesh.vertices.map(()=>[]);
  let orientation=0;
  const o=mesh.vertices[0];
  for(const f of mesh.faces){
    const points=M.vertices(mesh,f),n=M.normal(points);
    for(let i=2;i<f.length;i++)orientation+=M.dot(M.sub(points[0],o),M.cross(M.sub(points[i-1],o),M.sub(points[i],o)));
    if(Math.abs(n[1])>.98)continue;
    const v=M.unit([n[0],0,n[2]]);
    for(const i of f)if(!dirs[i].some(q=>M.dot(q,v)>.99999))dirs[i].push(v);
  }
  return {faces:mesh.faces,vertices:mesh.vertices.map((p,i)=>{
    const n=M.unit(dirs[i].reduce(M.add,[0,0,0]));
    const den=Math.max(.5,...dirs[i].map(v=>M.dot(n,v)));
    return M.add(p,M.mul(n,amount*Math.sign(orientation)/den));
  })};
}
function generate(M,mesh,spec,options){
  if(!Number.isInteger(spec.count)||spec.count<1||spec.count>120||mesh.faces.length*spec.count>120000||
     !Number.isFinite(options.grid)||options.grid<2500||options.grid>15000)throw Error("Geschosszahl und Stützenraster prüfen.");
  const height=M.bounds(mesh.vertices)[1][1],step=height/spec.count;
  const floors=Array.from({length:spec.count},(_,i)=>({
    base:i*step,top:(i+1)*step,shapes:contours(M,mesh,i*step+Math.min(1200,.45*step)),
    plates:contours(M,mesh,(i+1)*step-Math.min(.1,step*.01)),walls:[],columns:[],labels:[]
  }));
  const heights=[...new Set(mesh.vertices.map(p=>p[1]))].sort((a,b)=>a-b);
  const cuts=floors.map(f=>{
    const h=[f.base+.1,f.top-.1];
    const breaks=heights.filter(y=>y>f.base+.2&&y<f.top-.2);
    for(let j=0;j<breaks.length;j+=Math.max(1,Math.ceil(breaks.length/12)))h.push(breaks[j]-.1,breaks[j]+.1);
    return h.map(y=>contours(M,mesh,y));
  });
  const main=floors[0].shapes[0];
  if(!main)return floors;
  const [a,b]=pairs(main.points).sort(([u,v],[p,q])=>dist(p,q)-dist(u,v))[0];
  const d=dist(a,b),u=(b[0]-a[0])/d,v=(b[1]-a[1])/d;
  const local=([x,z])=>[(x-a[0])*u+(z-a[1])*v,(z-a[1])*u-(x-a[0])*v];
  const world=([x,z])=>[a[0]+x*u-z*v,a[1]+x*v+z*u];
  const levels=floors.map(f=>f.shapes.map(s=>mapShape(s,local)));
  const core=options.interior&&levels.length>1?coreFor([...levels,...cuts.flat().map(shapes=>shapes.map(s=>mapShape(s,local)))]):null;
  floors.forEach((f,i)=>{
    if(core)f.stair=rect(...core,4200,2200).map(world);
    for(const s of levels[i])partition(s,core,options,i,f,world);
    f.walls.forEach((w,k)=>w.key="partition"+k);
    options.partitions?.forEach((w,k)=>{if(w.level===i)f.walls.push({...w,key:"manual"+k})});
    const settings=key=>options.partSettings?.[i+":"+key]||{};
    f.stairSettings=settings("stair0");
    if(f.stairSettings.removed)delete f.stair;
    if(f.stair&&f.stairSettings.reverse)f.stair=[...f.stair.slice(2),...f.stair.slice(0,2)];
    f.walls=f.walls.filter(w=>!settings(w.key).removed);
    for(const w of f.walls){
      Object.assign(w,settings(w.key));
      if(!w.gap)continue;
      const door=settings("passage-"+w.key);
      if(door.center!=null)w.center=door.center;
      w.gap=door.removed?0:Math.min(door.width||w.gap,dist(w.a,w.b)*2*Math.min(w.center,1-w.center));
    }
    fitWalls(f,cuts[i]);
    if(i&&options.skeleton){
      const supports=new Set(floors[i-1].columns.map(r=>r[0].map(Math.round).join(",")));
      f.columns=f.columns.filter(r=>supports.has(r[0].map(Math.round).join(",")));
    }
    // Keep original column indices for subsequent selections.
    f.columns.forEach((r,k)=>{if(settings("column"+k).removed)delete f.columns[k]});
  });
  return floors;
}
// The drawn contour is one wall face. Keep it fixed and offset the other
// face by the full wall thickness. At courtyards the material side reverses.
function wallBands(shapes,options,level=0){
  let index=0;
  return shapes.flatMap(({points,holes})=>[points,...holes].map((ring,i)=>{
    const inside=options.edge==="inside",k=index++;
    const sign=(i?-1:1)*(inside?-1:1);
    const settings=ring.map((_,j)=>options.partSettings?.[level+":wall"+k+"-"+j]);
    if(settings.some(r=>r?.vertex))ring=ring.map((v,j)=>settings[j]?.vertex||v);
    const offset=root.VPPlan.insetRing(ring,settings.some(Boolean)?
      (_,__,j)=>sign*(settings[j]?.width||options.wall):sign*options.wall);
    return {ring,outer:inside?offset:ring,inner:inside?ring:offset,settings};
  }));
}
// Project partial glazing (including knife cuts) onto the two finished faces.
// An opening ending at a corner follows the same mitre as the adjacent wall.
function glassPanels(bands,cuts){
  const panels=[];
  for(const {ring,outer,inner} of bands)for(const [i,[a,b]] of pairs(ring).entries()){
    const n=(i+1)%ring.length,L=dist(a,b);
    if(L<.01)continue;
    const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;
    const along=p=>(p[0]-a[0])*dx+(p[1]-a[1])*dz;
    const onLine=p=>Math.abs((p[0]-a[0])*dz-(p[1]-a[1])*dx)<.01;
    function at(r,t){
      if(t<.01)return r[i];
      if(t>L-.01)return r[n];
      const s=t-along(r[i]);
      return [r[i][0]+s*dx,r[i][1]+s*dz];
    }
    for(const [p,q] of cuts){
      if(!onLine(p)||!onLine(q))continue;
      const start=Math.max(0,Math.min(along(p),along(q))),end=Math.min(L,Math.max(along(p),along(q)));
      if(end-start>.01)panels.push([at(outer,start),at(outer,end),at(inner,end),at(inner,start)]);
    }
  }
  return panels;
}
// The same section supplies CAD picks, opening positions and the plan symbols.
// Keep the offset from each end at its mitre to avoid cutting the next wall.
function facade(bands,all=false){
  return bands.flatMap(({inner,outer,settings},ring)=>pairs(outer).map(([p,q],i)=>{
    const j=(i+1)%outer.length,r=inner[j],s=inner[i],len=dist(p,q)||1;
    const dx=(q[0]-p[0])/len,dz=(q[1]-p[1])/len;
    const shift=v=>(v[0]-p[0])*dx+(v[1]-p[1])*dz;
    const normal=[-dz,dx],depth=(s[0]-p[0])*normal[0]+(s[1]-p[1])*normal[1];
    const axis=t=>[p[0]+dx*t+normal[0]*depth/2,p[1]+dz*t+normal[1]*depth/2];
    const lo=Math.max(0,shift(s)),hi=Math.min(len,shift(r));
    return {...settings?.[i],key:"wall"+ring+"-"+i,points:[p,q,r,s],a:axis(lo),b:axis(Math.max(lo,hi)),width:Math.abs(depth),normal:normal.map(x=>x*Math.sign(depth))};
  })).filter(w=>all||!w.removed);
}
function interiors(f){
  return f.walls.map(({a,b,key,width=115,gap,center,height})=>{
    const d=dist(a,b)||1;
    return {key,a,b,width,gap,center,height,normal:[(a[1]-b[1])/d,(b[0]-a[0])/d]};
  });
}
function openings(walls,config,level){
  const byKey=new Map(walls.map(w=>[w.key,w]));
  return (config.openings||[]).flatMap((op,index)=>{
    const wall=byKey.get(op.key);
    if(!wall||op.level!==level)return [];
    const size=dist(wall.a,wall.b),d=op.width/2;
    if(size<op.width-.01)return [];
    const x=Math.min(size-d,Math.max(d,op.position*size));
    const at=v=>lerp(wall.a,wall.b,v/size);
    return [{...op,wall,index,a:at(x-d),b:at(x+d)}];
  });
}
let clipSerial=0;
function stairFlight(settings,height,run){
  const steps=settings.steps||Math.max(6,Math.round(height/360));
  return {steps,risers:2*steps,jump:height/(2*steps),going:run*.75/steps};
}
function drawing(M,m,i,project,selection='',dimensions=false){
  const g=document.createElementNS("http://www.w3.org/2000/svg","g");
  g.setAttribute("class","ap-drawing vp-mass");
  function add(tag,attrs,parent=g){
    const node=document.createElementNS(g.namespaceURI,tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    parent.append(node);return node;
  }
  const f=generate(M,m.mesh_mm,m.storeys,m.mass)[i];
  if(!f)return g;
  const path=r=>"M"+r.map(v=>project(v).join(",")).join("L");
  const bands=wallBands(f.shapes,m.mass,i),paint=root.VPPlan.patterns(g);
  const closed=r=>path(r)+"Z";
  const clear=bands.map(b=>closed(b.inner)).join(" ");
  add("path",{d:clear,fill:"transparent","fill-rule":"evenodd",stroke:"none"});
  const clip=add("clipPath",{id:"vp-mass-clear-"+(++clipSerial)});
  add("path",{d:clear,"clip-rule":"evenodd"},clip);
  const inside=add("g",{"clip-path":"url(#"+clip.id+")"});
  const hatch=m.mass.construction;
  const edge={stroke:"#17222f","stroke-width":.8,"vector-effect":"non-scaling-stroke","stroke-dasharray":"none"};
  const walls=facade(bands),seams=root.VPPlan.exposedEdges(walls.map(w=>[w.points]));
  for(const [j,w] of walls.entries()){
    const name=m.mass.hatches?.[i+":"+w.key]||hatch;
    add("path",{d:closed(w.points),fill:w.fill?root.VPPlan.patterns(g,name,w.color)(name):paint(name),stroke:"none",
      "data-construction":"exterior","data-thickness":Math.round(w.width),"data-hatch":name,"data-part":w.key});
    const attrs=w.phase==="demolition"?{stroke:"#b22d25","stroke-dasharray":"6 3"}:{};
    add("path",{...edge,...attrs,d:seams[j].map(path).join(" "),fill:"none","data-part":w.key});
  }
  const stroke=(r,color,w,cls="")=>add("path",{class:cls,d:path(r),fill:"none",stroke:color,"stroke-width":w,"stroke-dasharray":"none"},inside);
  // These strokes are the physical width of partitions, not drawing pens.
  const band=(r,color,w)=>stroke(r,color,w,"vp-wall-band");
  for(const {a,b,gap,center,swing,key,width=115,fill,color,phase} of f.walls){
    const pattern=m.mass.hatches?.[i+":"+key];
    const line=(p,q)=>{
      const selected=selection===key;
      if(fill||pattern){
        const border=band([p,q],phase==="demolition"?"#b22d25":"#253748",width+20);
        border.setAttribute("class","vp-wall-band vp-wall-border");
        border.setAttribute("style","--body-width:"+width+"px");
      }
      const el=band([p,q],selected?"#2379ef":phase==="demolition"?"#b22d25":fill?root.VPPlan.patterns(g,pattern||"masonry",color)(pattern||"masonry"):pattern?paint(pattern):"#3c5166",width);
      el.setAttribute("data-part",key);
    };
    if(!gap)line(a,b);
    else{
      const k=gap/dist(a,b)/2,p=lerp(a,b,center-k),q=lerp(a,b,center+k);
      line(a,p);line(q,b);
      const part="passage-"+key,edit=m.mass.annotations?.swings?.[i+":"+part];
      const props=m.mass.partSettings?.[i+":"+part];
      band([p,q],props?.fill&&/^#[a-f0-9]{6}$/i.test(props.color)?props.color:"transparent",width).setAttribute("data-part",part);
      if(props?.leaves===0)continue;
      const mid=lerp(p,q,.5),sign=edit?.reverse?-swing:swing;
      for(const [hinge,other] of props?.leaves===2?[[p,mid],[q,mid]]:[edit?.right?[q,p]:[p,q]]){
        const scale=props?.leaves===2 ? .5 : 1;
        const leaf=[hinge[0]+scale*sign*(p[1]-q[1]),hinge[1]+scale*sign*(q[0]-p[0])];
        const arc=Array.from({length:13},(_,j)=>hinge.map((v,k)=>v+Math.cos(j*Math.PI/24)*(other[k]-v)+Math.sin(j*Math.PI/24)*(leaf[k]-v)));
        const color=selection===part?"#075dce":props?.phase==="demolition"?"#b22d25":"#79664f";
        for(const path of [stroke([hinge,leaf],color,32),stroke(arc,color,14)])path.setAttribute("data-part",part);
      }
    }
  }
  const y=f.base+Math.min(1200,.45*(f.top-f.base));
  if(m.glass_faces?.length){
    const cuts=m.glass_faces.flatMap(id=>{
      const face=m.mesh_mm.faces[id];
      if(!face)return [];
      return M.section({vertices:m.mesh_mm.vertices,faces:[face]},y)
        .map(({points})=>[points[0],points.at(-1)]);
    });
    for(const [a,b,c,d] of glassPanels(bands,cuts)){
      add("path",{...edge,d:closed([a,b,c,d]),fill:"#edfaff","data-construction":"glass"});
      for(const t of [.4,.6])add("path",{d:path([lerp(a,d,t),lerp(b,c,t)]),stroke:"#28789f","stroke-width":14,fill:"none"});
    }
  }
  for(const [k,r] of f.columns.entries())if(r)add("path",{"data-part":"column"+k,d:path(r)+"Z",fill:selection==="column"+k?"#075dce":"#606d7a",stroke:"#16293c","stroke-width":28},inside);
  if(f.stair){
    const [a,b,c,d]=f.stair,flight=stairFlight(f.stairSettings,f.top-f.base,dist(a,b));
    const at=(u,v)=>lerp(lerp(a,b,u),lerp(d,c,u),v);
    add("path",{"data-part":"stair0",d:path(f.stair)+"Z",fill:selection==="stair0"?"#91c3ff":f.stairSettings.fill&&/^#[a-f0-9]{6}$/i.test(f.stairSettings.color)?f.stairSettings.color:"transparent",stroke:f.stairSettings.phase==="demolition"?"#b22d25":"#375165","stroke-width":50},inside);
    if(f.stairSettings.name){
      const [x,y]=project(lerp(a,c,.5));
      add("text",{x,y,"font-size":230,"text-anchor":"middle",fill:"#263e57",stroke:"none","data-part":"stair0"}).textContent=f.stairSettings.name;
    }
    for(let j=1;j<=flight.steps;j++){
      const u=.75*j/flight.steps;
      stroke([at(u,0),at(u,1)],"#4e6a84",26).setAttribute("data-part","stair0");
    }
    stroke([at(0,.5),at(.75,.5)],"#4e6a84",40).setAttribute("data-part","stair0");
    const size=Math.min(.23*dist(a,b),.85*dist(a,d));
    root.VPPlan.stairStamp(g,project(at(.875,.5)),flight,size,size);
  }
  for(const {at,name} of f.labels){
    const [x,y]=project(at);
    add("text",{x,y,"font-size":320,"text-anchor":"middle",stroke:"none",fill:"#29435d"}).textContent=name;
  }
  const ops=openings([...walls,...interiors(f)],m.mass,i);
  for(const {key,points} of walls){
    const chosen=selection===key;
    const attrs={d:closed(points),"data-part":key,fill:chosen?"#6daaff":"transparent",
      stroke:chosen?"#075dce":"transparent","stroke-width":chosen?2:5,
      "vector-effect":"non-scaling-stroke","pointer-events":"all"};
    add("path",attrs);
  }
  for(const {a,b,wall,index,kind,leaves,hinge,swing,phase,shade,color,fill,sill,category} of ops){
    const key="opening"+index;
    const at=(p,t)=>p.map((x,k)=>x+wall.normal[k]*wall.width*t);
    const frame={...edge,stroke:selection===key?"#075dce":phase==="demolition"?"#b22d25":edge.stroke,fill:selection===key?"#8fc5ff":fill&&/^#[a-f0-9]{6}$/i.test(color)?color:"#fff","data-part":key};
    add("path",{...frame,d:closed([at(a,-.5),at(b,-.5),at(b,.5),at(a,.5)])});
    if(leaves===0)continue;
    if(kind==="window"){
      const label=root.VPPlan.shadeText({shade}),font=Math.min(122,dist(a,b)/(.65*label.length));
      const [x,y]=project(at(lerp(a,b,.5),-.5-font/wall.width));
      const [ax,ay]=project(a),[bx,by]=project(b);
      const angle=(Math.atan2(by-ay,bx-ax)*180/Math.PI+270)%180-90;
      add("text",{x,y,"font-size":font,transform:"rotate("+angle+" "+x+" "+y+")","text-anchor":"middle",fill:"#162739",stroke:"none","data-part":key}).textContent=label;
      for(const t of [-.11,.11])add("path",{...frame,d:path([at(a,t),at(b,t)])});
      for(const arc of root.VPPlan.windowArcs(a,b,wall.normal,{category,hinge,leaves}))
        add("path",{...frame,d:path(arc),fill:"none","stroke-dasharray":sill===0?"none":"3 3"});
      if(leaves===2){const c=lerp(a,b,.5);add("path",{...frame,d:path([at(c,-.16),at(c,.16)])})}
    }else{
      const mid=lerp(a,b,.5);
      for(const [p,q] of leaves===2?[[a,mid],[b,mid]]:[hinge==="right"?[b,a]:[a,b]]){
      const end=at(p,(swing==="negative"?-1:1)*dist(p,q)/wall.width);
      const arc=Array.from({length:17},(_,j)=>p.map((v,k)=>v+Math.cos(j*Math.PI/32)*(q[k]-v)+Math.sin(j*Math.PI/32)*(end[k]-v)));
      add("path",{...frame,d:path([...arc,p]),fill:"none"});
      }
    }
  }
  if(dimensions)root.VPPlan.measureOutline?.(g,bands,ops,project,m.mass.annotations,interiors(f),i,m.mass.hatches);
  return g;
}
function clip(r,h,up){
  const out=[];
  for(const [a,b] of pairs(r)){
    const va=up?a[1]>=h:a[1]<=h,vb=up?b[1]>=h:b[1]<=h;
    if(va)out.push(a);
    if(va!==vb&&a[1]!==h&&b[1]!==h)out.push(lerp(a,b,(h-a[1])/(b[1]-a[1])));
  }
  return out;
}
// Subtract one projected rectangular aperture from a convex face. Return
// disjoint outside polygons so the original triangle winding is retained.
function subtractOpening(ps,op){
  const outside=[];
  let rest=ps;
  for(const distance of op.planes){
    if(!rest.length)break;
    const keep=[],discard=[];
    for(const [a,b] of pairs(rest)){
      const l=distance(a),r=distance(b);
      (l>=0?keep:discard).push(a);
      if((l>=0)!==(r>=0)){
        const q=lerp(a,b,l/(l-r));
        keep.push(q);discard.push(q);
      }
    }
    if(discard.length>=3)outside.push(discard);
    rest=keep;
  }
  return outside;
}
function geometry(T,M,m,at,hidden=[],view={}){
  const source=m.mesh_mm,config=m.mass,spec=m.storeys;
  const shell=config?.edge==="inside"?skin(M,source,config.wall):source;
  const lining=config?.edge==="outside"?skin(M,source,-config.wall):source;
  const levels=config?generate(M,source,spec,config):[];
  const glass=new Set(m.glass_faces||[]),colors=new Map();
  const solid=[],panes=[],rgb=[],tints=[];
  const frame="#334757",concrete="#c5cbd0";
  function tri(a,b,c,color,transparent=false){
    if(solid.length+panes.length>7500000)throw Error("Entwurf in kleinere Abschnitte gliedern.");
    if(!colors.has(color))colors.set(color,new T.Color(color).toArray());
    const shade=colors.get(color);
    for(const p of [a,b,c]){
      (transparent?panes:solid).push(...at(p));
      (transparent?tints:rgb).push(...shade);
    }
  }
  function quad(a,b,c,d,color){tri(a,b,c,color);tri(a,c,d,color)}
  function prism(r,y,h,color,holes=[]){
    const flat=[r,...holes].flat(),to2=loop=>loop.map(([x,z])=>new T.Vector2(x,z));
    const pt=([x,z],k)=>[x,y+h*k,z];
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(to2(r),holes.map(to2))){
      tri(pt(flat[a],1),pt(flat[c],1),pt(flat[b],1),color);
      tri(pt(flat[a],0),pt(flat[b],0),pt(flat[c],0),color);
    }
    for(const loop of [r,...holes])for(const [a,b] of pairs(loop))quad(pt(a,0),pt(b,0),pt(b,1),pt(a,1),color);
  }
  // Slim tubular profiles follow the actual cut edges, including sloping glazing.
  function rail(a,b,width){
    if(dist(a,b)<1)return;
    const d=M.unit(M.sub(b,a)),u=M.mul(M.unit(M.cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0])),width/2),v=M.cross(d,u);
    const loop=[M.add(u,v),M.sub(u,v),M.mul(M.add(u,v),-1),M.sub(v,u)];
    for(const [p,q] of pairs(loop))quad(M.add(a,p),M.add(a,q),M.add(b,q),M.add(b,p),frame);
  }
  const facadeOps=[],insideOps=new Map();
  let selected;
  for(const [level,f] of levels.entries()){
    if(hidden.includes(level))continue;
    const highlighted=view.part&&view.highlightLevel===level;
    if(!highlighted&&!config.partSettings&&!config.openings?.some(op=>op.level===level))continue;
    const exterior=facade(wallBands(f.shapes,config,level),true);
    for(const w of exterior){
      const lo=f.base+(w.removed?0:w.height??spec.rise),hi=f.top;
      if(lo>=hi)continue;
      const [a,b]=w.points,width=dist(a,b)||1;
      const along=([x,,z])=>((x-a[0])*(b[0]-a[0])+(z-a[1])*(b[1]-a[1]))/width;
      const across=([x,,z])=>(x-a[0])*w.normal[0]+(z-a[1])*w.normal[1];
      facadeOps.push({lo,hi,planes:[p=>p[1]-lo,p=>hi-p[1],along,p=>width-along,p=>Math.max(config.wall,w.width)+1-across(p),p=>1+across(p)]});
    }
    const walls=[...exterior.filter(w=>!w.removed),...interiors(f)];
    if(highlighted){
      const w=walls.find(w=>w.key===view.part);
      if(w?.points)selected={...w,lo:f.base,hi:f.top};
    }
    for(const op of openings(walls,config,level)){
      const {wall:w,a,b,width}=op;
      const lo=f.base+op.sill,hi=Math.min(f.top-200,lo+op.height);
      if(hi<=lo)continue;
      const [nx,nz]=w.normal;
      const box=root.VPPlan.shadeBox({...op,normal:[-nx,-nz]},w.width,hi);
      if(box)prism(box.points,box.y,box.height,box.color);
      const along=([x,,z])=>((x-a[0])*(b[0]-a[0])+(z-a[1])*(b[1]-a[1]))/width;
      const across=([x,,z])=>(x-a[0])*nx+(z-a[1])*nz;
      const pt=(p,y,t=0)=>[p[0]+nx*t,y,p[1]+nz*t];
      const edge=t=>[pt(a,lo,t),pt(b,lo,t),pt(b,hi,t),pt(a,hi,t)];
      const left=edge(-w.width/2),right=edge(w.width/2),glass=edge(0);
      for(let j=0;j<4;j++){
        const k=(j+1)%4;
        quad(left[j],left[k],right[k],right[j],"#d4d7da");
        if(op.leaves!==0)rail(glass[j],glass[k],64);
      }
      if(op.leaves===2)rail(lerp(glass[0],glass[1],.5),lerp(glass[2],glass[3],.5),55);
      const color=highlighted&&view.part==="opening"+op.index?"#2187ff":op.kind==="door"?"#97745b":"#6ba7c7";
      if(op.leaves!==0){
      tri(glass[0],glass[1],glass[2],color,op.kind==="window");
      tri(glass[0],glass[2],glass[3],color,op.kind==="window");
      }
      if(w.points){
        const depth=w.width/2+20;
        facadeOps.push({lo,hi,planes:[p=>p[1]-lo,p=>hi-p[1],along,p=>width-along,p=>depth-across(p),p=>depth+across(p)]});
      }else{
        const id=level+":"+w.key;
        if(!insideOps.has(id))insideOps.set(id,[]);
        insideOps.get(id).push({...op,lo:lo-f.base,hi:hi-f.base});
      }
    }
  }
  function selectedFace(ps){
    if(!selected)return false;
    const {normal:[nx,nz],width,a,b}=selected,L=dist(a,b);
    const [x,y,z]=M.avg(ps);
    const d=((x-a[0])*(b[0]-a[0])+(z-a[1])*(b[1]-a[1]))/(L||1);
    return y>=selected.lo&&y<=selected.hi&&d>=-width&&d<=L+width&&Math.abs((x-a[0])*nx+(z-a[1])*nz)<=width*.7;
  }
  const visible=(ps,fn)=>{
    if(!levels.length||!hidden.length&&!facadeOps.length&&!selected){fn(ps);return}
    const [min,max]=M.bounds(ps)[1];
    levels.forEach(({base,top},i)=>{
      if(hidden.includes(i)||min>top||max<base||max===base&&base>0)return;
      const clipped=clip(clip(ps,base,true),top,false);
      if(clipped.length<3)return;
      let pieces=[clipped];
      for(const op of facadeOps){
        if(op.lo>=top||op.hi<=base||op.planes.some(test=>clipped.every(p=>test(p)<0)))continue;
        pieces=pieces.flatMap(r=>subtractOpening(r,op));
      }
      for(const piece of pieces)fn(piece);
    });
  };
  const framed=new Set();
  shell.faces.forEach((face,id)=>{
    const pane=glass.has(id),r=M.vertices(shell,face);
    // The last storey's slab already closes the top. Avoid a second coplanar surface.
    if(!pane&&levels.length&&levels.at(-1).plates.length&&r.every(p=>Math.abs(p[1]-levels.at(-1).top)<.001))return;
    const color=pane?"#78bdd7":m.preview_color||"#e2ded7";
    for(const t of M.triangles(shell,face))visible(M.vertices(shell,t),ps=>{
      for(let j=2;j<ps.length;j++)tri(ps[0],ps[j-1],ps[j],selectedFace(ps)?"#3984ee":color,pane);
    });
    if(!pane){
      if(config&&Math.abs(M.normal(r)[1])<.98){
        for(const t of M.triangles(shell,face))visible(M.vertices(lining,t),ps=>{
          for(let j=2;j<ps.length;j++)tri(ps[0],ps[j],ps[j-1],"#f0e9df");
        });
      }
      return;
    }
    const bar=(a,b)=>{
      if(!hidden.length||!levels.length)return rail(a,b,58);
      for(const [i,f] of levels.entries())if(!hidden.includes(i)){
        const high=Math.max(a[1],b[1]),low=Math.min(a[1],b[1]);
        if(low>f.top||high<f.base)continue;
        const cut=q=>q[1]>=f.base&&q[1]<=f.top?q:lerp(a,b,((q[1]<f.base?f.base:f.top)-a[1])/(b[1]-a[1]));
        rail(cut(a),cut(b),58);
      }
    };
    for(const [i,j] of pairs(face)){
      const key=i<j?i+":"+j:j+":"+i;
      if(framed.has(key))continue;
      framed.add(key);bar(shell.vertices[i],shell.vertices[j]);
    }
    if(face.length===4){
      const k=Math.abs(r[1][1]-r[0][1])>Math.abs(r[2][1]-r[1][1])?1:0;
      const [a,b,c,d]=[...r.slice(k),...r.slice(0,k)];
      const n=Math.min(80,Math.ceil(Math.max(dist(a,b),dist(c,d))/1800));
      for(let j=1;j<n;j++)bar(lerp(a,b,j/n),lerp(d,c,j/n));
    }
  });
  for(const [i,f] of levels.entries()){
    if(hidden.includes(i))continue;
    const h=f.top-f.base,slab=Math.min(200,h/5);
    const slabColor=config.skeleton?concrete:config.construction==="timber"?"#c59e74":"#e7e5df";
    for(const s of f.plates){
      const voids=s.holes.slice();
      if(f.stair&&i<levels.length-1&&f.stair.every(p=>inside(s.points,p)&&!s.holes.some(q=>inside(q,p))))voids.push(f.stair);
      // A small exposed slab edge avoids coplanar strips at the facade.
      const offset=config.edge==="inside"?config.wall+20:20;
      const rim=root.VPPlan?.insetRing(s.points,-offset)||s.points;
      prism(rim,f.top-slab,slab,slabColor,voids);
    }
    for(const r of f.columns)if(r)prism(r,f.base,h-slab,concrete);
    for(const {a,b,gap,center,width=115,height,key} of f.solids){
      const len=dist(a,b),dx=(b[1]-a[1])*width/2/len,dz=(a[0]-b[0])*width/2/len;
      const high=Math.min(h-slab,height||h);
      const color=view.highlightLevel===i&&view.part===key?"#3984ee":"#ebe7e0";
      function segment(l,r,start,end=high){
        if(r<=l||start>=end)return;
        const p=lerp(a,b,l),q=lerp(a,b,r);
        prism([p,q].map(([x,z])=>[x+dx,z+dz]).concat([q,p].map(([x,z])=>[x-dx,z-dz])),f.base+start,end-start,color);
      }
      const cuts=gap?[{l:center-gap/len/2,r:center+gap/len/2,lo:0,hi:config.partSettings?.[i+":passage-"+key]?.height||2100}]:[];
      for(const op of insideOps.get(i+":"+key)||[]){
        const along=p=>((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(len*len);
        const l=Math.max(0,along(op.a)),r=Math.min(1,along(op.b));
        if(r>l)cuts.push({...op,l,r});
      }
      let pos=0;
      for(const {l,r,lo,hi} of cuts.sort((p,q)=>p.l-q.l)){
        segment(pos,l,0);segment(l,r,0,Math.min(lo,high));segment(l,r,hi);pos=r;
      }
      segment(pos,1,0);
    }
    if(f.stair&&i<levels.length-1){
      const [a,b,c,d]=f.stair,{steps}=stairFlight(f.stairSettings,h,dist(a,b));
      const p=(u,v)=>lerp(lerp(a,b,u),lerp(d,c,u),v);
      for(let j=0;j<steps*2;j++){
        const back=j>=steps,s=back?2*steps-j-1:j,t=back?.51:0;
        const l=.75*s/steps,r=.75*(s+1)/steps;
        prism([p(l,t),p(r,t),p(r,t+.49),p(l,t+.49)],f.base+(j+1)*h/(2*steps)-130,130,concrete);
      }
      prism([p(.75,0),b,c,p(.75,1)],f.base+h/2-150,150,concrete);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(solid.concat(panes),3));
  geo.setAttribute("color",new T.Float32BufferAttribute(rgb.concat(tints),3));
  geo.addGroup(0,solid.length/3,0);
  if(panes.length)geo.addGroup(solid.length/3,panes.length/3,1);
  geo.computeVertexNormals();
  return geo;
}
function materials(T){
  return [new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.72}),
    new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.14,transparent:true,opacity:.46,depthWrite:false})];
}
root.VPMass={stairFlight,interiors,facade,openings,generate,wallBands,glassPanels,drawing,geometry,materials,contours,clip};
})(globalThis);
