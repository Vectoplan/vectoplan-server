// The studio already loads the shared workbench stylesheet used by Statik.
const icons={
  cube:"M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10",
  book:"M5 2h10l4 4v16H5z M14 2v5h5 M8 11h8 M8 15h8 M8 19h5",
  rooms:"M3 3h18v18H3z M11 3v6m0 4v8m0-10h3m4 0h3",
  floors:"M2 5h20v3H2zM2 16h20v3H2zM6 8v8m12-8v8",
  walls:"M3 5h7v14H3zM14 5h7v14h-7zM12 2v20",
  ways:"M2 10h4l5-4v12l-5-4H2zM14 9a4 4 0 0 1 0 6M17 6a8 8 0 0 1 0 12M20 3a12 12 0 0 1 0 18",
  status:"M12 2 3 6v5q1 7 9 11 8-4 9-11V6z M8 11l3 3 5-6",
  focus:"M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 9h6v6H9z",
  layers:"M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  print:"M6 8V3h12v5M6 17H2V8h20v9h-4M6 13h12v8H6z",
  next:"M5 12h14m-6-6 6 6-6 6",
  reload:"M20 9a9 9 0 1 0-1 9M20 3v6h-6"
};
const svg=(tag,attrs)=>{
  const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  return el;
};

export function iconButton(button,label,name,fn,pressed,disabled=false){
  const btn=button(label,fn,pressed);
  btn.disabled=!!disabled;
  const icon=svg("svg",{viewBox:"0 0 24 24","aria-hidden":"true",class:"sb-icon"});
  icon.append(svg("path",{d:icons[name]}));
  btn.prepend(icon);
  return btn;
}

export const modes={ways:"Schallwege",rooms:"Räume",walls:"Trennflächen",floors:"Decken",status:"Prüfstatus"};

export const sections=[
  ["variables","Variablen"],["overview","Übersicht"],["quality","Modellprüfung"],["profile","Projekt und Schutzziele"],["room","Raumnutzung"],
  ["type","Bauteilaufbauten"],["pair","Raumpaare"],["book","Luftschall · Wände"],
  ["vertical","Geschossdecken"],["diagonal","Eckkontakte"],["flight","Treppen und Podeste"],
  ["door","Türen und Wände"],["site","Städtebau"],["envelope","Außenbauteile"],
  ["plant","Technische Anlagen"],["hall","Hörsamkeit"],["compare","Belegvergleich"]
];

export function contents(nav,node,button,active,index,choose){
  const last=nav.querySelector(".sb-index")?.scrollTop||0;
  const list=node("div",null,"sb-index");
  const title=node("strong","Lesezeichen");
  for(const [i,[k,name]] of sections.entries()){
    if(!["variables","quality","overview","book","compare"].includes(k)&&!index?.counts[k])continue;
    const b=node("a",name);b.href="#so-"+k;
    b.onclick=e=>{e.preventDefault();choose(k)};
    b.dataset.page=k;
    b.prepend(node("small",String(i+1).padStart(2,"0")));
    if(k===active)b.setAttribute("aria-current","page");
    list.append(b);
  }
  nav.replaceChildren(title,list);list.scrollTop=last;
}

export function header(sheet,node,scope,section){
  const top=node("header");
  const index=sections.findIndex(([k])=>k===section);
  top.append(node("strong","SCHALLSCHUTZ"),node("span",scope.name||"Gebäudemodell"),node("b",String(index+1).padStart(2,"0")));
  top.querySelector("span").title=scope.name||"Gebäudemodell";
  sheet.classList.add("sb-paper");
  sheet.prepend(top);
}

// Plan coordinates and apertures come from the same saved CAD extract as the calculation.
export function sketch(f,selected,reverse=false,select){
  const plan=f.plan;
  if(!plan)return document.createDocumentFragment();
  const [u,v,tx,ty]=plan.matrix,interactive=!!select;
  const drawing=svg("svg",{class:"so-plan",viewBox:"0 0 "+plan.width+" "+plan.height,
    role:interactive?"group":"img","aria-label":(interactive?"Positionsplan":"Grundriss")+" · Gebäude "+f.building+" · "+f.name});
  const label=(x,y,value,size,color,weight=550)=>{
    const text=svg("text",{x,y,fill:color,"font-size":size,"font-weight":weight,
      "text-anchor":"middle","dominant-baseline":"central"});
    text.textContent=value;return text;
  };
  const path=shape=>[shape.points,...shape.holes].map(ring=>"M"+ring.join("L")+"Z").join(" ");
  const line=(a,b,color,width)=>svg("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],
    stroke:color,"stroke-width":width,"stroke-linecap":"round"});
  const tip=(el,text)=>{const title=svg("title",{});title.textContent=text;el.append(title)};
  const geometry=svg("g",{transform:"matrix("+[u,-v,v,u,tx,ty].join(" ")+")"});
  drawing.append(geometry);
  const a=selected?.[reverse?"b":"a"],b=selected?.[reverse?"a":"b"];
  for(const [i,r] of f.rooms.entries()){
    const color=i===a?"#a8e3dc":i===b?"#b4d7ff":r.access?"#e2eaf5":"#f2f6fb";
    const area=svg("path",{d:path(r),"fill-rule":"evenodd",fill:color});
    tip(area,[r.unit,r.name].filter(Boolean).join(" · "));geometry.append(area);
  }
  for(const w of f.walls){
    const color=w.kind==="exterior"?"#324f70":["party","stair"].includes(w.kind)?"#54799e":"#92aac2";
    geometry.append(line(w.a,w.b,color,w.width));
    for(const op of w.openings)geometry.append(line(op.a,op.b,op.type==="Tür"?"#fff":"#66c0cf",w.width+5));
  }
  for(const shape of selected?.surfaces||[])
    geometry.append(svg("path",{d:path(shape),fill:"#ffcc8a","fill-rule":"evenodd",stroke:"#bf5c0c","stroke-width":25}));
  if(selected?.start){
    geometry.append(line(selected.start,selected.end,"#e46d12",Math.max(f.walls[selected.wall].width,6/plan.scale)));
    if(selected.length*1000*plan.scale<10){
      const x=(selected.start[0]+selected.end[0])/2,y=(selected.start[1]+selected.end[1])/2;
      geometry.append(svg("circle",{cx:x,cy:y,r:7/plan.scale,fill:"#f08424",stroke:"#fff","stroke-width":2/plan.scale}));
    }
  }
  // Coordinates are rotated as a group. All text stays horizontal in paper space.
  const captions=svg("g",{class:"so-captions","pointer-events":"none"});
  for(const [i,r] of plan.rooms.entries()){
    const color=i===a?"#075e59":i===b?"#134e94":"#314f70";
    r.lines.forEach((value,k)=>{
      const unit=!k&&f.rooms[i].unit&&!r.key;
      captions.append(label(r.x,r.y+(k-(r.lines.length-1)/2)*(r.size+1),value,unit?r.size*.84:r.size,
        unit&&i!==a&&i!==b?"#59748e":color,unit?600:650));
    });
  }
  drawing.append(captions);
  if(!interactive)return drawing;
  const dimColor="#617c98";
  const measure=(x,y,width,value,rotate)=>{
    const g=svg("g",{transform:"translate("+x+" "+y+") rotate("+rotate+")"});
    g.append(line([0,0],[width,0],dimColor,1));
    for(const at of [0,width])g.append(line([at-4,4],[at+4,-4],dimColor,1.3),line([at,-7],[at,12],dimColor,.8));
    g.append(label(width/2,-11,value.toFixed(2).replace(".",",")+" m",14,dimColor));
    drawing.append(g);
  };
  measure(54,24,plan.width-84,plan.axes[0],0);
  measure(24,plan.height-30,plan.height-84,plan.axes[1],-90);
  const groups=new Map();
  for(const c of f.cases){
    if(!groups.has(c.wall))groups.set(c.wall,[]);
    groups.get(c.wall).push(c);
    const hit=line(c.start,c.end,"transparent",Math.max(f.walls[c.wall].width,15/plan.scale));
    hit.setAttribute("class","so-hit");
    tip(hit,c.position+" · "+f.rooms[c.a].name+" → "+f.rooms[c.b].name);
    hit.onclick=()=>select(c);geometry.append(hit);
  }
  for(const tag of plan.tags){
    const contacts=groups.get(tag.wall),active=tag.wall===selected?.wall;
    const caption=tag.name+" · "+contacts.length+(contacts.length===1?" Abschnitt":" Abschnitte");
    const btn=svg("a",{class:"so-marker",href:"#so-position",tabindex:0,"aria-label":caption,
      "aria-current":String(active),"data-wall":tag.name});
    if(tag.leader)btn.append(line(tag.leader,[tag.x,tag.y],active?"#c96611":"#42658a",1.3));
    const box=svg("rect",{x:tag.x-tag.width/2,y:tag.y-11,width:tag.width,height:22,rx:5});
    btn.append(box,label(tag.x,tag.y,tag.name,14,"currentColor",700));tip(btn,caption);
    btn.onclick=e=>{e?.preventDefault();select(active?contacts[(contacts.indexOf(selected)+1)%contacts.length]:contacts[0])};
    btn.onkeydown=e=>{
      if(e.key==="Enter"||e.key===" "){
        e.preventDefault();btn.onclick();
        document.querySelector('.so-marker[data-wall="'+tag.name+'"]')?.focus({preventScroll:true});
      }
    };
    drawing.append(btn);
  }
  return drawing;
}

export function roomKey(f,node){
  const items=[];
  for(const [i,label] of (f.plan?.rooms||[]).entries()){
    const r=f.rooms[i];
    if(label.key)items.push([label.lines[0],r.unit,r.name].filter(Boolean).join(" · "));
  }
  return items.length?node("small",items.join("   /   ")):document.createDocumentFragment();
}

// Tables use the frozen values and the column widths of the PDF.
export function grid(node,spec,{pick,active,stale=false,hints}={}){
  const scroll=node("div",null,"so-table");
  const table=node("table"),cols=node("colgroup"),head=node("thead"),tr=node("tr"),body=node("tbody");
  for(const [i,title] of spec.headers.entries()){
    const col=node("col");col.style.width=spec.widths[i]+"%";cols.append(col);
    const cell=node("th",title);
    cell.scope="col";if(spec.numeric.includes(i))cell.classList.add("amount");tr.append(cell);
  }
  head.append(tr);table.append(cols,head,body);scroll.append(table);
  for(const row of spec.rows){
    const tr=node("tr");
    if(row.key)tr.dataset.binding=row.key;
    if(row.also)tr.dataset.also=row.also.join(" ");
    if(active&&row.key===active)tr.className="so-active";
    const selectable=pick&&row.key;
    for(const [i,text] of row.cells.entries()){
      const cell=node(i?"td":"th",text);
      if(!i){
        cell.scope="row";
        if(selectable){
          const a=node("a",text);a.href="#so-position";
          a.onclick=e=>{e.preventDefault();pick(row.key)};
          cell.replaceChildren(a);
        }
      }
      if(spec.numeric.includes(i))cell.classList.add("amount");
      if(i===row.cells.length-1){
        if(row.status){
          const label=stale?"Letzter Stand":({scope:"Bedarf klären",open:"Offen",pass:"Ziel erreicht",fail:"Verfehlt",estimate:"Prognose",stale:"Veraltet",excluded:"Ausgenommen"})[row.status];
          cell.dataset.status=stale?"stale":row.status;cell.title=label;
          if(stale||(!text.includes(label)&&["pass","fail","stale","open"].includes(row.status)))cell.append(node("small",label));
        }
        if(row.ref){
          const ref=node("sup",row.ref);ref.title=hints?.get(row.ref)||"Hinweis "+row.ref;cell.append(ref);
        }
      }
      tr.append(cell);
    }
    body.append(tr);
  }
  return scroll;
}

export function schedules(node,sheet,spec,opts={}){
  if(!spec){
    sheet.append(node("small","Die Tabellen werden mit dem aktuellen CAD-Stand geladen."));return;
  }
  const intro=node("div",null,"so-formula");
  if(spec.formula)intro.append(node("strong",spec.formula));
  intro.append(node("p",spec.caption));
  if(opts.stale)intro.append(node("small","Letzter Rechenstand · Abgleich ausstehend"));
  sheet.append(intro);
  const hints=spec.tables.find(t=>t.headers[0]==="Kürzel");
  if(hints)opts.hints=new Map(hints.rows.map(row=>row.cells));
  for(const table of spec.tables){
    if(!table.rows.length)continue;
    if(table.title)sheet.append(node("h3",table.title));
    sheet.append(grid(node,table,opts));
  }
  for(const text of spec.notes||[])sheet.append(node("small",text));
}

// Transparent CAD envelope and solid room highlights share one projected frame.
// No WebGL canvas or screen capture is required to reproduce the graphic in print.
export function cutaway(node,f,c,reverse,caption){
  const scene=f.cutaway,section=scene?.contacts[c.id],vertical=!!scene?.labels;
  if(!section)return document.createDocumentFragment();
  const figure=node("figure",null,"so-cut");
  const art=svg("svg",{viewBox:scene.view.join(" "),role:"img","aria-label":caption});
  const face=(rings,color,stroke,opacity,width=1)=>{
    if(!rings.length)return;
    const d=rings.map(points=>"M"+points.join("L")+"Z").join(" ");
    art.append(svg("path",{d,fill:color,stroke,"stroke-width":width,"fill-rule":"evenodd",
      "fill-opacity":opacity,"stroke-linejoin":"round"}));
  };
  for(const p of scene.base)face([p],"#aec2d7","#87a2bf",.9);
  if(!vertical)for(const r of scene.rooms)face(r.base,"#e1eaf5","#aabdd5",1);
  for(const [outer,p,rim,panes] of scene.walls){
    face([p,...panes.map(v=>v[1])],outer?"#abc5e1":"#d4e0ed",outer?"#839ebb":"#b9ccdf",outer?.32:.2);
    face([rim],outer?"#99b6d2":"#c5d6e5","#9eb4cc",.64);
    for(const [glass,shape] of panes)face([shape],glass?"#8bcfdf":"#fcfdff",glass?"#4d8da9":"#9eb4cc",.5,1.8);
  }
  const ids=vertical?[0,1]:[c.a,c.b];
  const [send,receive]=(reverse?ids.reverse():ids).map(i=>scene.rooms[i]);
  for(const [room,color,stroke] of [[send,"#17a39a","#087c77"],[receive,"#478ee4","#2358a4"]]){
    for(const side of room.sides)face([side],color,stroke,.55,1.4);
    face(room.lid,color,stroke,.52,1.6);
  }
  face(section.plane,"#fa971d","#c65c08",.96,3);
  const a=send.anchor,b=receive.anchor,m=section.center;
  const arrow=svg("g",{transform:"translate("+b.join(" ")+") rotate("+Math.atan2(b[1]-m[1],b[0]-m[0])*180/Math.PI+")"});
  art.append(svg("polyline",{points:[a,m,b].join(" "),fill:"none",stroke:"#122e51","stroke-width":6,"stroke-linejoin":"round"}));
  art.append(svg("circle",{cx:a[0],cy:a[1],r:6,fill:"#122e51"}));
  arrow.append(svg("path",{d:"M4 0 L-22 -13 L-18 0 L-22 13 Z",fill:"#122e51"}));art.append(arrow);
  const legend=node("figcaption"),info=[["Sender",send,"#118981"],["Empfänger",receive,"#3270c4"],["Trennfläche",null,"#ed8314"]];
  legend.append(node("strong",vertical?(reverse?"Von unten nach oben":"Von oben nach unten"):"Schallweg · "+c.position));
  for(const [label,r,color] of info){
    const item=node("div"),name=node("small",label);
    item.style.borderColor=color;
    const i=scene.rooms.indexOf(r),room=f.rooms?.[i];
    const title=vertical?scene.labels[i]:room&&[room.unit,room.name].filter(Boolean).join(" · ");
    item.append(name,node("span",title||(vertical?c.area:c.net).toLocaleString("de-DE",{maximumFractionDigits:2})+" m² netto"));
    legend.append(item);
  }
  figure.append(art,legend);return figure;
}

export function comparison({node,desk,scope,mod,records,model}){
  const sheet=node("article");
  header(sheet,node,scope,"compare");
  sheet.append(node("h2","Belegvergleich"));
  const table={headers:["Position","Sender / Empfänger","Beleg","Soll dB","Ist dB","Ergebnis"],widths:[16,21,21,10,10,22],numeric:[3,4],rows:[]};
  for(const [,row] of records){
    if(!row.version)continue;
    const v=row.fields;
    let result="Unvollständig";
    if(v.source&&v.receiver&&v.document&&[v.target,v.actual].every(n=>Number.isFinite(n)&&n>=0)){
      try{result=mod.result(mod.local(v)).headline}catch(e){result=e.message}
    }
    table.rows.push({cells:[v.label||v.floor||String(table.rows.length+1),[v.source,v.receiver].filter(Boolean).join(" / ")||"–",
      v.document||"–",v.target??"–",v.actual??"–",row.model!==model?"Älterer Beleg · "+result:result]});
  }
  if(table.rows.length)schedules(node,sheet,{formula:"Differenz = Istwert − Sollwert",caption:"Separat gespeicherte Vergleichswerte aus der Projektakte.",tables:[table]});
  else sheet.append(node("p","Keine separaten Vergleichsbelege hinterlegt."));
  desk.replaceChildren(sheet);
}
