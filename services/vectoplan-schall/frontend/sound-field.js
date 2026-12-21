// Build only the temporary CAD field. Original meshes and drawing history stay untouched.
export const qualityTones={ok:"#11877d",review:"#ef9214",error:"#d3374a",unknown:"#7785a0"};
export const tones={scope:"#667489",excluded:"#677787",open:"#d48527",stale:"#8492a8",estimate:"#5266ca",pass:"#148261",fail:"#c83c48"};
export const labels={scope:"Bedarf klären",excluded:"Ausgenommen",open:"Offen",stale:"Veraltet",estimate:"Prognose",pass:"Ziel erreicht",fail:"Verfehlt"};
// Build an independent analysis mesh with the same automatic CAD geometry as the studio.
// A floor cut, exploded view and the selected CAD component must not clip the overall view.
export const buildingColors={wall:"#b4cbe6",plate:"#53779d",glass:"#2979af",door:"#208a91",roof:"#879ebc",active:"#ff9637"};
function building(T,origin,parts,host,single,focus,ghost=false){
  const root=new T.Group(),vp=globalThis.VPPlan;
  if(!parts||!vp?.geometry)return root;
  for(const [ref,{group,base}] of parts){
    const floor=host.activeFloor();
    if(base.automatic&&base.storeys?.levelIds){
      const ids=base.storeys.levelIds,level=single?ids.indexOf(floor):-1;
      if(single&&level<0)continue;
      const at=(p,h)=>{
        const [u,v]=host.floorPoint(ref,base.planOrigin,p);
        return [(u-origin[0])/1000,(base.y+h)/1000,(v-origin[1])/1000];
      };
      if(!host.floorPoint(ref,base.planOrigin,[0,0]))continue;
      const geo=vp.geometry(T,base.automatic,base.storeys,at,"architecture",level);
      const attribute=geo.getAttribute("color"),colors=buildingColors;
      const ranges=[];
      for(const row of geo.userData.ranges){
        const walls=vp.floor(base.automatic,row.level).walls;
        for(const section of row.parts){
          if(section.end<=section.start)continue;
          const part=section.key.replace(/-rim$/,"").replace(/^cap(\d+)$/,"wall$1");
          const item={ref,level:row.level,part};
          ranges.push({start:section.start,end:section.end,item});
          const active=focus?.ref===ref&&focus?.level===row.level&&focus?.part===part;
          let tint;
          if(active)tint=colors.active;
          else if(part==="cap")tint=colors.roof;
          else if(part==="slab"||section.kind==="balcony")tint=colors.plate;
          else if(part.startsWith("wall"))tint=walls[Number(part.slice(4))]?.outside?colors.wall:"#dadfe8";
          else if(section.kind==="window")tint="#29496b";
          else if(section.kind==="door")tint=colors.door;
          else if(section.kind==="room")tint="#e8eef5";
          if(!tint)continue;
          const color=new T.Color(tint),glass=new T.Color(active?tint:colors.glass);
          for(let n=section.start;n<section.end;n++){
            const c=n<section.start+section.glassCount?glass:color;
            attribute.setXYZ(n,c.r,c.g,c.b);
          }
        }
      }
      const solid=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
      const mesh=new T.Mesh(geo,geo.userData.glass?[solid,new T.MeshStandardMaterial({
        vertexColors:true,roughness:.3,metalness:.1,side:T.DoubleSide,transparent:true,opacity:.83
      })]:solid);
      mesh.userData.itemAt=face=>{
        // Glass indices are sorted into a separate draw call. Ranges refer to raw vertices.
        const n=geo.index?geo.index.getX(face*3):face*3;
        return ranges.find(r=>n>=r.start&&n<r.end)?.item;
      };
      if(ghost){
        // Keep the actual façade, balconies and roof as context, without hiding interior picks.
        const indices=[];
        for(const {start,end,item} of ranges){
          const wall=item.part.startsWith("wall")&&vp.floor(base.automatic,item.level).walls[Number(item.part.slice(4))];
          if(wall&&!wall.outside||/^(space|room|hall)/.test(item.part))continue;
          for(let n=start;n<end;n++)indices.push(n);
        }
        geo.clearGroups();geo.setIndex(indices);
        for(const mat of [mesh.material].flat())mat.dispose();
        mesh.material=new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.115,
          side:T.DoubleSide,depthWrite:false,roughness:.92});
        mesh.raycast=()=>{};
      }
      root.add(mesh);
      continue;
    }
    // Linked roofs and individually modelled building components already exist in the CAD scene.
    const info=host.describe?.(ref,base);
    // A linked roof can inherit the active floor when it has no own storey.
    if(!info||single&&(info.floor!==floor||info.role==="roof"||base.kind==="roof"||base.style==="roof"))continue;
    if(!["roof","wall","floor","slab","column","building","beam","foundation","door","window","opening","structure","body"]
         .some(kind=>kind===info.role||kind===base.kind))continue;
    group.updateWorldMatrix(true,true);
    group.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.geometry.getAttribute("position"))return;
      const tint=focus?.ref===ref?buildingColors.active:mesh.userData.pv?"#19466f":
        info.role==="roof"?buildingColors.roof:buildingColors.wall;
      const copy=new T.Mesh(mesh.geometry.clone(),new T.MeshStandardMaterial({color:tint,side:T.DoubleSide,roughness:.84}));
      copy.applyMatrix4(mesh.matrixWorld);copy.userData.item={ref,part:"",level:0};
      if(ghost){
        Object.assign(copy.material,{transparent:true,opacity:info.role==="roof"?.32:.12,depthWrite:false});
        copy.raycast=()=>{};
      }
      root.add(copy);
    });
  }
  return root;
}

function decks(T,origin,host,single,focus,contact){
  const root=new T.Group();
  const project=ring=>ring.map(([x,z])=>new T.Vector2(x-origin[0]/1000,-z+origin[1]/1000));
  for(const p of host.geometry()){
    if(!["plate","base","cap"].includes(p.kind)||!p.outline?.length||!(p.thickness>0))continue;
    if(single&&(p.kind==="cap"||JSON.parse(p.id)[1]!==host.activeFloor()))continue;
    const profile=new T.Shape(project(p.outline));
    for(const hole of p.holes||[])if(hole.length>2)profile.holes.push(new T.Path(project(hole)));
    const h=p.thickness/1000;
    const g=new T.ExtrudeGeometry(profile,{depth:h,bevelEnabled:false});
    g.rotateX(-Math.PI/2);g.translate(0,p.z-h,0);
    const color=p.id===focus?.element?buildingColors.active:p.kind==="base"?"#758ca4":
      p.kind==="cap"?buildingColors.roof:buildingColors.plate;
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.88,
      transparent:!!contact,depthWrite:!contact,opacity:contact?.105:1}));
    mesh.userData.item={ref:p.ref,part:p.part,level:p.level};
    root.add(mesh,new T.LineSegments(new T.EdgesGeometry(g,20),
      new T.LineBasicMaterial({color:"#304f77",opacity:contact?.26:.62,transparent:true,depthWrite:false})));
  }
  return root;
}

function drawArrow(T,group,points,color){
  for(let i=1;i<points.length;i++){
    const a=points[i-1],v=points[i].clone().sub(a),len=v.length();
    if(len>.01){
      const axis=v.normalize(),side=new T.Vector3().crossVectors(axis,new T.Vector3(0,1,0));
      if(side.lengthSq()<1e-8)side.set(1,0,0);
      side.normalize();
      const normal=new T.Vector3().crossVectors(axis,side);
      const ring=(index,t,r)=>a.clone().addScaledVector(axis,t)
        .addScaledVector(side,r*Math.cos(index*Math.PI/4)).addScaledVector(normal,r*Math.sin(index*Math.PI/4));
      const positions=[],shaft=i===1?len:len-Math.min(.7,len*.45);
      for(let j=0;j<8;j++){
        const v0=ring(j,0,.075),v1=ring(j+1,0,.075),v2=ring(j,shaft,.075),v3=ring(j+1,shaft,.075);
        for(const pt of [v0,v1,v2,v2,v1,v3])positions.push(...pt.toArray());
        if(i===2)for(const pt of [ring(j,shaft,.29),ring(j+1,shaft,.29),points[i]])positions.push(...pt.toArray());
      }
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
      g.computeVertexNormals();
      const arrow=new T.Mesh(g,new T.MeshStandardMaterial({color,transparent:true,depthTest:false,
        depthWrite:false,side:T.DoubleSide,roughness:.75}));
      arrow.renderOrder=9;arrow.raycast=()=>{};group.add(arrow);
    }
  }
}

// The separating footprint is a true polygon intersection, including stair and shaft cutouts.
// Orient the arrow from the sender to the receiver. Upward impact starts one slab lower.
function verticalField(T,origin,parts,host,single,deck,upward,impact){
  const root=single?new T.Group():building(T,origin,parts,host,false,null,true);
  const {upper,lower,link}=deck;
  if(!single&&host.geometry)root.add(decks(T,origin,host,false,null,upper.f.ground));
  const map=(f,p)=>{
    const ref=host.resolve?.(f.ground)?.ref||f.ref;
    const [x,y]=host.floorPoint(ref,f.origin,p);
    return [(x-origin[0])/1000,(y-origin[1])/1000];
  };
  if(!host.floorPoint(host.resolve?.(upper.f.ground)?.ref||upper.f.ref,upper.f.origin,[0,0]))return root;
  function volume(f,region,y,depth,color,opacity,part,order){
    const path=ring=>ring.map(p=>{const [x,z]=map(f,p);return new T.Vector2(x,-z)});
    const shape=new T.Shape(path(region.points));
    for(const hole of region.holes)shape.holes.push(new T.Path(path(hole)));
    const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
    geo.rotateX(-Math.PI/2);geo.translate(0,y,0);
    const mat={color,transparent:true,opacity,depthWrite:false,depthTest:false};
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({...mat,side:T.DoubleSide,roughness:.88}));
    mesh.userData.item={ref:host.resolve?.(f.ground)?.ref||f.ref,level:f.level,part};
    const edges=new T.LineSegments(new T.EdgesGeometry(geo,20),new T.LineBasicMaterial({...mat,opacity:.95}));
    mesh.renderOrder=order;edges.renderOrder=order+.1;
    root.add(mesh,edges);
  }
  const [send,receive]=upward?[lower,upper]:[upper,lower];
  const base=f=>(f.base+(f.finish||0))/1000;
  for(const slot of [send,receive]){
    const {f,r}=slot;
    volume(f,r,base(f),Math.max(.05,r.height-.05),slot===send?"#167c81":"#3267bd",.5,r.part,4);
  }
  const h=upper.f.plate.width/1000;
  for(const shape of link.surfaces){
    volume(upper.f,shape,upper.f.base/1000-(h||0),h||.004,"#ff8417",.9,"slab",6);
  }
  if(impact&&upward)volume(lower.f,lower.r,base(lower.f),.035,"#784abd",.84,"slab",6);
  const largest=link.surfaces.reduce((best,p)=>!best||p.area>best.area?p:best,null);
  if(largest){
    const [x,z]=map(upper.f,largest.point);
    const point=(slot,offset)=>new T.Vector3(x,base(slot.f)+offset,z);
    drawArrow(T,root,[point(send,impact?.045:send.r.height*.55),new T.Vector3(x,upper.f.base/1000-(h||0)/2,z),
      point(receive,receive.r.height*.55)],impact?"#7034b7":"#10274a");
  }
  return root;
}

function viewDirection(host,floors,single,current){
  let longest=0,yaw=.78;
  for(const f of floors)for(const w of f.walls){
    if(w.kind!=="exterior")continue;
    const length=Math.hypot(w.a[0]-w.b[0],w.a[1]-w.b[1]);
    if(length<=longest)continue;
    const a=host.floorPoint(f.ref,f.origin,w.a),b=host.floorPoint(f.ref,f.origin,w.b);
    if(!a||!b)continue;
    longest=length;yaw=Math.atan2(b[1]-a[1],b[0]-a[0])+1.04;
  }
  if(current){
    for(const f of floors){
      const c=f.cases.find(row=>row.id===current);
      if(!c)continue;
      const ref=host.resolve?.(f.ground)?.ref||f.ref;
      const a=host.floorPoint(ref,f.origin,c.start),b=host.floorPoint(ref,f.origin,c.end);
      if(a&&b)yaw=Math.atan2(b[1]-a[1],b[0]-a[0])+.38;
      break;
    }
  }
  const high=floors.length&&Math.max(...floors.map(f=>f.level))>=6;
  return [Math.cos(yaw),single?1.26:high?.32:.55,Math.sin(yaw)];
}
export function field({host,floors,current,mode,analysis,reverse,fit,edge,single,focus,deck,upward,impact}){
  return {fit,followModel:mode==="building",orientation:viewDirection(host,floors,single&&mode!=="floors",mode==="ways"?current:null),build(T,origin,parts){
    if(mode==="floors"&&deck)return verticalField(T,origin,parts,host,single,deck,upward,impact);
    if(mode==="floors"&&host.geometry){
      const plates=decks(T,origin,host,single,focus);
      if(plates.children.length)return plates;
    }
    if(mode==="building"){
      const scene=building(T,origin,parts,host,single,focus);
      if(scene.children.length)return scene;
    }
    const acoustic=mode==="ways"||mode==="walls";
    const qa=mode==="status"?analysis?.quality:null;
    const group=acoustic||qa?building(T,origin,parts,host,single,null,true):new T.Group();
    for(const f of floors){
      const object=host.resolve?.(f.ground)?.ref||f.ref;
      if(!host.floorPoint(object,f.origin,[0,0]))continue;
      const map=p=>{
        const [x,y]=host.floorPoint(object,f.origin,p);
        return [(x-origin[0])/1000,(y-origin[1])/1000];
      };
      const z=(f.base+(f.finish||0))/1000;
      const c=f.cases.find(v=>v.id===current);
      const ref=part=>({ref:object,level:f.level,part});
      function add(g,color,opacity,part,outline=true,priority=0){
        const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color,opacity,roughness:.9,transparent:opacity<1,
          depthWrite:opacity>=.8,side:T.DoubleSide}));
        mesh.renderOrder=priority;
        if(priority){
          mesh.material.transparent=true;mesh.material.depthWrite=false;mesh.material.depthTest=false;
        }
        if(part)mesh.userData.item=ref(part);
        group.add(mesh);
        if(outline){
          const outlineMesh=new T.LineSegments(new T.EdgesGeometry(g,20),
            new T.LineBasicMaterial({color:priority?color:"#385371",transparent:true,
              depthWrite:false,depthTest:!priority,opacity:priority?.88:acoustic?.22:.43}));
          outlineMesh.renderOrder=priority+.1;
          group.add(outlineMesh);
        }
      }
      const path=ring=>ring.map(p=>{const [x,y]=map(p);return new T.Vector2(x,-y)});
      const palette=["#c5dafa","#d8d1fa","#b1dfdd","#fee3b4","#f6c8cf"];
      const units=[...new Set(f.rooms.map(r=>r.unit))];
      const centers=[];
      f.rooms.forEach((room,i)=>{
        if(qa){
          const status=qa.rooms[room.uid]?.status;
          if(status==="ok")return;
          const g=new T.ExtrudeGeometry(new T.Shape(path(room.points)),{depth:.01,bevelEnabled:false});
          g.rotateX(-Math.PI/2);g.translate(0,z+.02,0);
          add(g,qualityTones[status]||qualityTones.unknown,.55,room.part,true,3);
          return;
        }
        const shape=new T.Shape(path(room.points));
        room.holes.forEach(h=>shape.holes.push(new T.Path(path(h))));
        const active=c && (i===c.a||i===c.b);
        const color=mode==="floors"?(f.level%2?"#6092c6":"#94bce1"):active?(i===(reverse?c.b:c.a)?"#167c81":"#3267bd"):
          mode==="rooms"?(room.access?"#7cbec7":palette[units.indexOf(room.unit)%palette.length]):"#d8e1eb";
        const depth=mode==="rooms"||active&&acoustic?Math.max(.05,room.height-.06):
          mode==="floors"?Math.max(.04,(f.plate?.width||0)/1000):.045;
        const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
        g.rotateX(-Math.PI/2);g.translate(0,mode==="floors"?(f.base-(f.plate?.width||0))/1000:z,0);g.computeBoundingBox();
        const center=g.boundingBox.getCenter(new T.Vector3());
        if(room.center){
          const [x,y]=map(room.center);
          center.set(x,center.y,y);
        }
        centers.push(center);
        add(g,color,mode==="floors"?.88:active?(acoustic?.53:1):mode==="rooms"?.55:acoustic?.12:.35,
          room.part,true,active&&acoustic?4:0);
      });
      if(qa){
        const ids=new Set(f.rooms.map(r=>r.uid));
        for(const link of analysis.geometry.vertical){
          if(!ids.has(link.a))continue;
          const status=qa.decks[link.id]?.status,accent=status!=="ok";
          for(const region of link.surfaces){
            const shape=new T.Shape(path(region.points));
            for(const hole of region.holes)shape.holes.push(new T.Path(path(hole)));
            const g=new T.ExtrudeGeometry(shape,{depth:.012,bevelEnabled:false});
            g.rotateX(-Math.PI/2);g.translate(0,f.base/1000,0);
            add(g,qualityTones[status]||qualityTones.unknown,accent?.45:.06,"slab",accent,accent?2:0);
          }
        }
      }
      if(mode==="floors")continue;
      function segment(start,end,bottom,top,width,color,alpha,part,outline,priority){
        const [x,y]=map(start),[u,v]=map(end),len=Math.hypot(u-x,v-y);
        if(!len||top<=bottom)return;
        const section=new T.Shape([[-len/2,bottom],[len/2,bottom],[len/2,top],[-len/2,top]].map(([a,b])=>new T.Vector2(a,b)));
        const g=new T.ExtrudeGeometry(section,{depth:width,bevelEnabled:false});
        g.translate(0,-(bottom+top)/2,-width/2);
        g.rotateY(-Math.atan2(v-y,u-x));g.translate((x+u)/2,z+(bottom+top)/2,(y+v)/2);
        add(g,color,alpha,part,outline,priority);
      }
      if(qa?.openings)for(const w of f.walls){
        w.openings.forEach((op,i)=>{
          const check=qa.openings[w.id+"#"+i];
          if(check?.status!=="error")return;
          const bottom=(op.bottom-(f.finish||0))/1000;
          segment(op.a,op.b,bottom,Math.max(bottom+.02,(op.top-(f.finish||0))/1000),
            w.width/1000+.03,qualityTones.error,.94,w.part,true,7);
        });
      }
      if(acoustic)f.walls.forEach((w,i)=>{
        const flank=c && edge>=2 && c.ends[edge-2]?.includes(i);
        const party=w.kind==="party",stair=w.kind==="stair",spz=w.hatch==="spz";
        const selected=focus?.element===w.id;
        if(!flank&&!party&&!stair&&!spz&&!selected)return;
        const color=flank?"#7357c8":selected?"#ff8b1e":party?"#bb7527":stair?"#087c93":"#91745d";
        segment(w.a,w.b,Math.max(0,(w.offset-(f.finish||0))/1000),(w.top-(f.finish||0))/1000,w.width/1000,
          color,(flank||selected)?.66:mode==="walls"?.52:.17,w.part,mode==="walls"||selected||flank,flank||selected?5:1);
      });
      for(const row of f.cases){
        const active=row===c,w=f.walls[row.wall];
        if(mode==="rooms"||!active&&mode==="ways"||!active&&mode==="walls"&&["party","stair"].includes(w.kind))continue;
        if(mode==="status"){
          const status=qa?.walls[row.id]?.status,accent=status!=="ok";
          const color=qualityTones[status]||qualityTones.unknown;
          segment(row.start,row.end,0,row.height,w.width/1000+.01,color,active?.91:accent?.82:.145,
            w.part,active||accent,active?6:accent?4:0);
        }else segment(row.start,row.end,0,row.height,w.width/1000+.01,active?"#ff8417":row.between?"#507fae":"#9aaabd",
          active?.86:.33,w.part,true,active?6:0);
      }
      if(c && mode==="ways"){
        const p=centers[reverse?c.b:c.a].clone(),q=centers[reverse?c.a:c.b].clone();
        p.y=q.y=z+c.height*.5;
        const [u,v]=map(c.start),[x,y]=map(c.end);
        const via=new T.Vector3((u+x)/2,p.y,(v+y)/2);
        if(edge===0||edge===1)via.y=z+(edge===0?.08:c.height);
        if(edge>=2)via.set(edge===2?u:x,p.y,edge===2?v:y);
        const points=[p,via,q],color=edge<0?"#10274a":"#7034b7";
        drawArrow(T,group,points,color);
      }
    }
    return group;
  }};
}
