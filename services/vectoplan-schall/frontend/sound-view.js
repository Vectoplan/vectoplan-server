import {field,tones,labels,buildingColors,qualityTones} from "./sound-field.js?v=__PLANNING_VERSION__";

import {variableSheet} from "./sound-checks.js?v=__PLANNING_VERSION__";

const edges=["Boden","Decke","Wandanfang","Wandende"];
const fmt=x=>Number.isFinite(x)?x.toLocaleString("de-DE",{maximumFractionDigits:2}):"–";
const roomName=r=>[r.unit,r.name].filter(Boolean).join(" · ");
const pairName=({f,c},rev=false)=>[roomName(f.rooms[rev?c.b:c.a]),roomName(f.rooms[rev?c.a:c.b])].join(" → ");
import {iconButton,modes,sections,contents,header,sketch,roomKey,comparison,schedules,grid,cutaway} from "./sound-desk.js?v=__PLANNING_VERSION__";

export function mount({host,app,actions,panel,tools,scope,command,node,button,announce,refresh,records,mod}){
  const book=node("section",null,"sb-book so-document studio-ui"),nav=node("aside",null,"sb-bookmarks");
  const pages=node("section",null,"sb-pages so-desk"),legend=node("div",null,"sb-legend studio-ui"),hud=node("div",null,"sb-hud studio-ui");
  const inset=node("aside",null,"so-inset studio-ui"),progress=node("aside",null,"sb-progress");
  inset.hidden=progress.hidden=true;
  progress.setAttribute("role","status");
  const chapters=new Map();
  for(const [key,name] of sections){
    const sheet=node("section",null,"sb-slot"),side=node("div",null,"so-side");
    sheet.dataset.page=key;sheet.setAttribute("aria-label",name);
    pages.append(sheet);
    chapters.set(key,{sheet,side,name});
  }
  const desk=chapters.get("book").sheet;
  book.append(nav,pages,progress);
  app.querySelector(".workspace").append(book);
  app.querySelector("#studio-volume").append(hud,legend,inset);
  let lastPage="variables",painted;
  const action=(...args)=>iconButton(button,...args);
  let changes=structuredClone(scope.book.changes),version=scope.book.version,base=scope.book.model;
  let tab="model",mode="ways",single=false,edge=-1,variant=false,selected,floor=host.activeFloor(),model;
  let decks=[],deck,upward=false,impact=false,deckOnly=false,deckQuery="";
  let autoTimer,stored=scope.acousticResult;
  let dirty=false,writing=false,pending=false,error="",seq=0,controller,timer,dead=false;
  let geo,analysis,rows=[],current,query="",fit=true;
  const wallKey=r=>"wall:"+r.f.walls[r.c.wall].id;
  const wallName=(f,n)=>"W"+(Number(f.walls[n].part.slice(4))+1);
  const key=()=>current.c.id+(variant?":variant":"");
  const input=()=>changes[key()]||{};
  const aligned=()=>!!model&&analysis?.model===model&&analysis.version===version&&!analysis.previousEngine&&exact();
  const editable=()=>scope.edit&&aligned();
  const ready=()=>geo&&aligned()&&!pending&&!writing&&!error;
  const old=()=>!aligned()||pending||!!error;
  const exact=()=>model && model===scope.model && host.revision()?.split("|")[0]===model.split("|")[0];
  const result=()=>current && analysis?.results[key()];
  const note=text=>node("small",text);
  const control=(name,fn,active,disabled=false)=>{
    const b=button(name,fn,active);b.disabled=!!disabled;return b;
  };
  const variableState={};
  let targetId;
  const handlers={
      additional(item){
        if(!editable())return;
        const suffix=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,"0")).join("");
        const key=item.parent.split(":")[0]+":"+suffix;
        changes[key]={stamp:item.stamp,reference:item.parent,label:item.title.slice(0,310),model,confirmed:false};
        dirty=true;schedule(0);bar();
        return key;
      },
      edit(id,k,v){
        if(!editable())return;
        const item=analysis.index.items[id],row=changes[id]??={};
        if(!item){
          const r=rows.find(r=>r.c.id===id||wallKey(r)===id);
          if(!r)return;
          if(id.startsWith("wall:")){
            for(const other of rows.filter(other=>wallKey(other)===id)){
              for(const suffix of ["",":variant"])if(changes[other.c.id+suffix])changes[other.c.id+suffix].confirmed=false;
            }
          }else{
            row.stamp=r.c.stamp;row.relation=r.c.relation;
            if(k==="target")row.targetMetric=analysis.results[id].metric;
          }
          row.model=model;row.label=r.title.slice(0,320);
        }else{
          row.stamp=item.stamp;row.model=model;row.label=item.title.slice(0,320);
        }
        if(id==="profile"&&!row.kind&&item.cadKind)row.kind=item.cadKind;
        if(id==="profile")row.roomStamp=item.roomStamp;
        if(k==="system"){
          for(const name of ["rw","source","product","construction","density","mass","homogeneous"])delete row[name];
        }
        if(k==="insulation"){delete row.stiffness;delete row.insulationMm}
        if(k==="unitSystem")delete row.unitRw;
        if(k==="windowSystem")delete row.windowRw;
        if(id.startsWith("type:")&&analysis.catalog){row.catalog=analysis.catalog;row.shared=true}
        if(v===undefined)delete row[k];else row[k]=v;
        if(k!=="confirmed")row.confirmed=false;
        if(id.startsWith("type:")){
          for(const [key,entry] of Object.entries(analysis.index.items)){
            if(entry.contact&&changes[key]&&[entry.assembly,entry.impactAssembly].some(hash=>"type:"+hash===id))changes[key].confirmed=false;
          }
          for(const r of rows.filter(r=>"type:"+r.f.walls[r.c.wall].assembly===id)){
            for(const suffix of ["",":variant"]){
              const entry=changes[r.c.id+suffix];
              if(entry)entry.confirmed=false;
            }
          }
        }
        dirty=true;schedule();bar();
      }
  };
  for(const [name,chapter] of chapters){
    if(["book","overview","compare","variables","quality"].includes(name))continue;
    chapter.checks=true;
  }
  function openCheck(key){
    const name=key.split(":")[0];
    const chapter=chapters.get(name);
    if(!chapter?.checks)return;
    targetId=key.includes(":")?key:null;
    go(name);
  }
  function install(data){
    const geometry=data.geometry||geo;
    if(!geometry||geometry.hash!==data.hash)throw new Error("Geometrie und Rechenstand weichen voneinander ab.");
    if(data.geometry){
      geo=data.geometry;
      if(single&&!geo.floors.some(f=>f.id===floor))single=false;
      const prior=current?.c.id,wasVariant=variant;
      rows=geo.floors.flatMap(f=>f.cases.map((c,i)=>({c,f,i:i+1,title:"G"+f.building+" · "+f.name+" · "+(c.position||wallName(f,c.wall))+" · "+pairName({f,c})})));
      selectCandidate();
      if(current?.c.id===prior)variant=wasVariant;
    }
    analysis={...data,geometry};
    updateDecks();
    if(data.calculated)stored=analysis;
  }
  function deckRows(){
    return decks.filter(d=>!deckOnly||d.upper.f.id===floor||d.lower.f.id===floor);
  }
  function selectDeck(preferFloor=false){
    const choices=deckRows();
    const matches=choices.filter(d=>[d.upper.r.id,d.lower.r.id,d.upper.f.ground].includes(selected?.element));
    const pool=matches.length?matches:choices;
    const home=pool.filter(d=>d.upper.f.id===floor||d.lower.f.id===floor);
    const candidates=home.length?home:pool;
    const quality=d=>!d.link.offset&&!d.link.holes&&d.link.area>0&&d.link.between;
    deck=((!preferFloor||matches.length>0)&&pool.find(d=>d.link.id===deck?.link.id))||
      candidates.find(d=>quality(d)&&d.upper.f.id===floor)||candidates.find(quality)||
      candidates.find(d=>d.link.area>0)||candidates[0];
  }
  function updateDecks(){
    const prev=deck,byRoom=new Map(),directions=new Map();
    for(const f of geo.floors)for(const r of f.rooms)byRoom.set(r.uid,{f,r});
    for(const [id,item] of Object.entries(analysis.index?.items||{})){
      if(!item.contact)continue;
      if(!directions.has(item.contact))directions.set(item.contact,{});
      directions.get(item.contact)[item.upward?"up":"down"]=id;
    }
    decks=(geo.vertical||[]).filter(link=>directions.has(link.id)).map(link=>({
      link,upper:byRoom.get(link.a),lower:byRoom.get(link.b),...directions.get(link.id)
    }));
    deck=decks.find(d=>d.link.id===prev?.link.id);
    if(!deck)selectDeck(true);
  }
  const route=d=>upward?[d.lower,d.upper]:[d.upper,d.lower];
  const deckKey=d=>upward?d.up:d.down;
  function showDeck(d){
    if(deckOnly&&d.link.id!==deck?.link.id)fit=true;
    deck=d;
    if(aligned())host.locate(d.upper.f.ground);
    panel.parentElement.scrollTop=0;render();
  }
  function deckPanel(){
    const scroll=panel.parentElement.scrollTop;
    const directions=node("div",null,"so-row");
    directions.append(control("↓ Oben → unten",()=>{upward=false;render()},!upward),
      control("↑ Unten → oben",()=>{upward=true;render()},upward));
    panel.append(directions);
    if(deck){
      const [a,b]=route(deck),key=deckKey(deck),item=analysis.index.items[key];
      const types=node("div",null,"so-row");
      for(const [title,value] of [["Luftschall",false],["Trittschall",true]]){
        types.append(control(title,()=>{impact=value;render()},impact===value));
      }
      const result=item.outcomes.find(o=>o.kind===(impact?"Trittschall":"Luftschall"));
      const card=node("section",null,"so-output");
      card.hidden=!result;
      if(result){
        card.style.setProperty("--status",tones[old()?"stale":result.status||"estimate"]);
        card.append(node("strong",result.metric+" "+fmt(result.value)+" dB"));
        if(result.reserve!=null&&!old())card.append(note("Reserve "+fmt(result.reserve)+" dB"));
      }
      panel.append(node("strong",roomName(a.r)+" → "+roomName(b.r)),
        note("G"+a.f.building+" · "+a.f.name+" → "+b.f.name+" · "+fmt(deck.link.area)+" m²"),types,card,
        action("Rechenweg öffnen","book",()=>openCheck(key)),
        button(impact?"Bodenaufbau Sender":"Deckenaufbau",()=>openCheck("type:"+(impact?item.impactAssembly:item.assembly))));
    }else panel.append(note("Kein auswertbarer Deckenkontakt in dieser Ansicht."));
    const search=node("input"),list=node("div",null,"so-list");
    search.type="search";search.value=deckQuery;search.placeholder="Raum oder Geschoss suchen";
    search.setAttribute("aria-label","Deckenkontakte suchen");
    function show(){
      const entries=deckRows().filter(d=>analysis.index.items[deckKey(d)].title.toLowerCase().includes(deckQuery.trim().toLowerCase()));
      entries.sort((a,b)=>Number(b===deck)-Number(a===deck)||Number(b.upper.f.id===floor)-Number(a.upper.f.id===floor));
      list.replaceChildren(note(entries.length+" Deckenkontakte"));
      for(const d of entries){
        const [a,b]=route(d),item=analysis.index.items[deckKey(d)];
        const entry=control(roomName(a.r)+" → "+roomName(b.r),()=>showDeck(d),d===deck);
        entry.append(note("G"+a.f.building+" · "+a.f.name+" → "+b.f.name+" · "+fmt(d.link.area)+" m²"));
        entry.style.setProperty("--status",item.status==="open"?"#cedceb":tones[old()?"stale":item.status]);list.append(entry);
      }
    }
    search.oninput=()=>{deckQuery=search.value;show()};
    show();panel.append(search,list);panel.parentElement.scrollTop=scroll;
  }
  function visible(){
    return rows.filter(r=>!single||r.f.id===floor);
  }
  function selectCandidate(floorChanged=false){
    const list=visible();
    const matches=list.filter(({c,f})=>[f.rooms[c.a].id,f.rooms[c.b].id,f.walls[c.wall].id].includes(selected?.element));
    const pool=matches.length?matches:list;
    const prev=current;
    if(selected && !matches.length && geo?.floors.some(f=>f.rooms.some(r=>r.id===selected.element)||
        f.walls.some(w=>w.id===selected.element))){
      current=null;edge=-1;variant=false;return;
    }
    const candidate=list=>list.find(r=>r.c.between&&!r.c.missing.length)||list.find(r=>r.c.between)||
      list.find(r=>!r.c.missing.length)||list[0];
    current=((!floorChanged||matches.length>0)&&pool.find(r=>r.c.id===prev?.c.id))||
      candidate(pool.filter(r=>r.f.id===floor))||candidate(pool);
    if(current!==prev){edge=-1;variant=false}
  }
  function selectPosition(r,scrollToPlan=false,isVariant=false){
    if(!r)return;
    const differentFloor=current?.f!==r.f;
    if(aligned()&&(floor!==r.f.id||selected?.element!==r.f.walls[r.c.wall].id))
      host.locate(r.f.walls[r.c.wall].id);
    current=r;edge=-1;variant=isVariant;
    if(tab!=="book"){go("book");return}
    const y=pages.scrollTop;
    paper();
    if(differentFloor||scrollToPlan)jumpPage("book");
    else pages.scrollTop=y;
    listPanel();
  }
  function selectPlan(f){
    const same=rows.find(r=>r.f===f&&r.c.position&&r.c.position===current?.c.position);
    selectPosition(same||rows.find(r=>r.f===f&&r.c.between)||rows.find(r=>r.f===f),true);
  }
  function jump(r){
    current=r;edge=-1;variant=false;
    if(tab==="model"&&aligned())host.locate(r.f.walls[r.c.wall].id);
    panel.parentElement.scrollTop=0;render();
  }
  function changeView(next){
    if(app.dataset.view==="plan")app.querySelector('[data-studio-view="model"]')?.click();
    if(mode!==next){fit=true;panel.parentElement.scrollTop=0}
    if(next==="floors"&&geo)selectDeck();
    mode=next;go("model");
  }
  function draw(){
    const on=tab==="model";
    legend.hidden=!on;
    hud.hidden=!on||mode==="ways"||mode==="floors"||mode==="status";
    inset.hidden=!on||!aligned()||!(mode==="ways"&&current||mode==="floors"&&deck);
    if(!inset.hidden&&mode==="floors"){
      const [a,b]=route(deck);
      inset.replaceChildren(node("strong",a.f.name+" → "+b.f.name),sketch(deck.upper.f,deck.link),
        note(roomName(a.r)+" → "+roomName(b.r)),note(fmt(deck.link.area)+" m² · "+(impact?"Trittschall":"Luftschall")));
    }else if(!inset.hidden){
      const {f,c}=current;
      inset.replaceChildren(node("strong",f.name+" · "+wallName(f,c.wall)),sketch(f,c,input().reverse),
        note(pairName(current,input().reverse)),note(fmt(c.length)+" m · "+fmt(c.net)+" m² netto"));
    }
    if(!on){host.field(null);return}
    const isolate=mode==="floors"?deckOnly:single;
    const floors=(geo?.floors||[]).filter(f=>!isolate||f.id===floor);
    const ok=aligned();
    const view=ok&&!(old()&&mode==="status")?mode:"building";
    const drawKey=[view,geo?.hash,isolate?floor:"all",selected?.element,current?.c.id,
      deck?.link.id,upward,impact,edge,current&&input().reverse,view==="status"?seq:null].join("|");
    if(fit||drawKey!==painted){
      painted=drawKey;
      host.field(field({host,floors,current:current?.c.id,mode:view,analysis,deck,upward,impact,
        reverse:current&&input().reverse,edge,fit,single:isolate,focus:selected}));
      fit=false;
    }
    const floorName=floors[0]?.name||"Aktives Geschoss";
    const n=new Set(floors.map(f=>f.id)).size;
    const context=single?floorName:n+" "+(n===1?"Geschoss":"Geschosse");
    const count=floors.reduce((sum,f)=>sum+f.rooms.filter(r=>r.access!=="stair").length,0);
    hud.replaceChildren(node("strong",modes[mode]),note(geo?context+" · "+count+" Räume":"Modell wird geladen …"));
    if(ok&&view==="walls"){
      const walls=floors.flatMap(f=>f.walls);
      hud.append(note(walls.filter(w=>w.kind==="party").length+" Wohnungstrennwände"),
        note(walls.filter(w=>w.kind==="stair").length+" Treppenraumwände"));
      if(current)hud.append(node("strong",current.f.name+" · "+wallName(current.f,current.c.wall)));
    }
    if(error||!ok||pending)hud.append(note(error?"Letzter Stand · Abgleich offen":!model?"CAD-Abgleich ausstehend":"Berechnung läuft …"));
    const chip=(name,color)=>{
      const x=node("span",name,"sb-swatch"),dot=node("i");
      dot.style.backgroundColor=color;x.prepend(dot);return x;
    };
    legend.replaceChildren();
    if(view==="building"){
      legend.append(node("strong","Bauteile"),chip("Außenwände",buildingColors.wall),chip("Geschossdecken",buildingColors.plate),
        chip("Fenster",buildingColors.glass),chip("Türen",buildingColors.door));
      if(selected?.part)legend.append(chip("Auswahl",buildingColors.active));
    }else if(view==="floors"){
      if(deck){
        legend.append(node("strong",impact?"Trittschall":"Luftschall"),chip("Sender","#167c81"),chip("Empfänger","#3267bd"),
          chip("Trennfläche","#ff8417"),chip(upward?"Unten → oben":"Oben → unten",impact?"#7034b7":"#10274a"));
        if(impact&&upward)legend.append(chip("Angeregter Boden","#784abd"));
      }else legend.append(node("strong","Deckenflächen"),chip("Geschossdecke",buildingColors.plate));
    }else if(view==="status"){
      legend.append(node("strong","Modellprüfung"));
      for(const [id,title] of Object.entries(analysis?.quality?.labels||{}))legend.append(chip(title,qualityTones[id]));
    }else{
      legend.append(node("strong",view==="ways"?"Übertragungsweg":"Raumpaar"));
      if(current)legend.append(chip("Sender","#167c81"),chip("Empfänger","#3267bd"));
      if(view!=="rooms")legend.append(chip("Wohnungstrennwand","#bb7527"),chip("Treppenraumwand","#087c93"),chip("Auswahl","#ff8417"));
      if(view==="ways")legend.append(chip(edges[edge]||"Direkt",edge<0?"#10274a":"#7034b7"));
      if(view==="rooms")legend.append(chip("Gemeinsame Erschließung","#7cbec7"),note("Farbe je Nutzungseinheit"));
    }
  }
  function go(next){
    stopFollowing();
    if(next!=="model")destination=next;
    tab=next;
    if(tab!=="model"){lastPage=tab;painted=null}
    if(tab==="model"&&app.dataset.view==="plan")app.querySelector('[data-studio-view="model"]')?.click();
    refresh();
  }
  function choose(section){
    if(["variables","quality","overview","book","compare"].includes(section)){
      if(section==="book"){if(!current){selected=null;query="";selectCandidate()}}
      go(section);
    }else openCheck(section);
  }
  function bar(){
    actions.replaceChildren(action("3D-Modell","cube",()=>go("model"),tab==="model"),
      action("Berechnungen","book",()=>go(lastPage),tab!=="model"));
    const print=panel.querySelector(".so-pdf");
    if(print)print.disabled=!scope.edit||!ready()||dirty;
    if(tab!=="model"&&(pending||writing)&&!watching){
      progress.hidden=false;
      progress.replaceChildren(node("span",pending?"Schallschutz wird berechnet …":"Heft wird aktualisiert …"));
    }
  }
  async function exportPDF(){
    if(!scope.edit||!ready()||dirty)return;
    const revision=model;
    if(!version||base!==model||scope.frozen===false)await run("booksave",true);
    if(ready()&&!dirty&&version&&model===revision&&base===model&&scope.frozen!==false)await run("bookpdf");
  }
  function schedule(delay=300){
    stopFollowing();
    clearTimeout(timer);clearTimeout(autoTimer);controller?.abort();seq++;pending=!!model;error="";
    if(model)timer=setTimeout(()=>run("acoustics"),delay);
  }
  function packet(){
    return {changes:structuredClone(changes),version,model,catalog:analysis?.catalog,
      structuralVersion:analysis?.structuralVersion||0,known:geo?.hash};
  }
  async function run(op,automatic=false){
    if(dead||writing||!exact())return;
    clearTimeout(autoTimer);
    const preview=op==="acoustics",ticket=++seq,payload=packet();
    const previous=analysis,observe=followGeneration;
    controller=preview?new AbortController():null;
    writing=!preview;pending=preview;error="";bar();pages.inert=writing&&!automatic;
    try{
      const data=await command(op,payload,controller?.signal);
      if(dead)return;
      if(op==="booksave"){
        version=data.version;base=data.model;scope.frozen=true;
        if(ticket===seq)dirty=false;
      }
      if(ticket!==seq)return;
      if(op==="bookpdf"){
        const link=node("a");link.href=URL.createObjectURL(new Blob([data.file],{type:"application/pdf"}));
        link.download="Schall-Berechnungsheft.pdf";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        const ok=["created","updated","moved","unchanged"].includes(data.storage);
        announce(ok?"PDF in Projektablage gespeichert.":"PDF geladen. Projektablage nicht bestätigt.",!ok);
        return;
      }
      if(!exact()||data.model!==model)return;
      install(data);
      if(preview&&dirty&&scope.edit){
        autoTimer=setTimeout(()=>{if(!dead&&ticket===seq&&dirty&&ready())run("booksave",true)},800);
      }
      // Incremental replies omit known geometry. Keep a complete result for re-entry.
      if(geo && (!data.geometry||op==="booksave"))
        command.remember?.("acoustics",{...payload,version},{...data,geometry:geo});
    }catch(e){
      if(ticket===seq&&!dead&&e.name!=="AbortError"){
        error=e.message;announce(error,true);
      }
    }finally{
      if(!dead&&(ticket===seq||writing)){
        pending=writing=false;controller=null;pages.inert=false;
        if(model && (model!==payload.model||!exact()||ticket!==seq))schedule(0);
        render();
        if(preview&&ticket===seq&&!error&&previous!==analysis&&observe===followGeneration)
          followResults(previous);
      }
    }
  }
  async function reread(){
    if(writing||dirty&&!confirm("Lokalen Schallentwurf verwerfen und gespeichertes Heft laden?"))return;
    controller?.abort();clearTimeout(timer);clearTimeout(autoTimer);seq++;writing=true;pages.inert=true;
    try{
      const b=await command("bookread",{});
      changes=b.changes;version=b.version;base=b.model;dirty=false;
      scope.frozen=b.frozen;
      if(b.result?.geometry)install(b.result);
      schedule(0);
    }catch(e){announce(e.message,true)}
    finally{writing=pages.inert=false;render()}
  }
  function orphanPanel(){
    const list=analysis?.orphans||[];
    if(!list.length)return;
    const section=node("details");
    section.append(node("summary",list.length+" Eingabesätze ohne Zuordnung"));
    for(const id of list){
      const f=changes[id]||{};
      section.append(note([f.label||id,f.source].filter(Boolean).join(" · ")));
    }
    panel.append(section);
  }
  function paper(){
    const sheet=node("article");
    header(sheet,node,scope,"book");
    sheet.append(node("h2","Luftschall · Wände"));
    const chosen=current||rows.find(r=>r.f.id===floor)||rows[0];
    if(!chosen){
      sheet.append(note("Keine Wandkontakte im aktuellen CAD-Modell."));desk.replaceChildren(sheet);return;
    }
    const {f,c}=chosen;
    const id=c.id+(current===chosen&&variant?":variant":""),reverse=!!changes[id]?.reverse;
    const level=geo.floors.indexOf(f),spec=analysis.sheets?.book?.[level];
    const head=node("div",null,"so-plan-heading");
    head.append(node("strong","Positionsplan · G"+f.building+" · "+f.name),note(f.plan?.tags.length+" Wandpositionen · "+f.cases.length+" Abschnitte"));
    const figure=sketch(f,c,reverse,contact=>selectPosition(rows.find(q=>q.c===contact)));
    const graphic=cutaway(node,f,c,reverse,c.position+" · "+pairName(chosen,reverse));
    sheet.append(head,figure,roomKey(f,node),graphic);
    const pick=key=>{
      const row=rows.find(q=>q.c.id===key.split(":")[0]);
      selectPosition(row,false,key.endsWith(":variant"));
      const target=desk.querySelector(".so-cut");
      if(target)jumpPage("book",target);
    };
    schedules(node,sheet,spec,{pick,active:id,stale:old()});
    desk.replaceChildren(sheet);
  }
  function bookmark(title,fn,active=false){
    const link=node("a",title);link.href="#so-"+tab;
    link.onclick=e=>{e.preventDefault();fn()};
    if(active)link.setAttribute("aria-current","location");
    return link;
  }
  function planPanel(){
    const list=node("nav",null,"so-list so-plans");
    for(const f of geo.floors){
      if(!f.cases.length)continue;
      const link=bookmark("G"+f.building+" · "+f.name,()=>selectPlan(f),f===(current?.f||rows[0]?.f));
      link.append(note(new Set(f.cases.map(c=>c.wall)).size+" Wandpositionen"));
      list.append(link);
    }
    panel.append(node("strong","Positionspläne"),list);
  }
  function registerPage(name,sheet,side){
    const spec=analysis.sheets?.[name],article=node("article");
    header(article,node,scope,name);
    article.append(node("h2",spec?.title||chapters.get(name).name));
    const options={stale:old()};
    if(name==="vertical"&&spec&&deck){
      const choice=decks.find(d=>targetId===d.up||targetId===d.down)||deck;
      const id=targetId||deckKey(choice);
      const frame=node("div",null,"so-deck");
      const show=key=>{
        const item=analysis.index.items[key],link=geo.vertical.find(v=>v.id===item?.contact);
        const scene=geo.deckViews?.[item?.contact];
        if(!link||!scene){frame.replaceChildren(note("Keine geschlossene Kontaktfläche für diese Richtung."));return}
        frame.replaceChildren(cutaway(node,{cutaway:scene},link,item.upward,item.title));
      };
      options.active=id;
      options.pick=key=>{
        article.querySelector(".so-active")?.classList.remove("so-active");
        article.querySelector('[data-binding="'+key+'"]')?.classList.add("so-active");
        show(key);jumpPage(name,frame);
      };
      show(id);article.append(frame);
    }
    schedules(node,article,spec,options);
    if(!spec){
      // A cached result from the preceding engine stays visible during refresh.
      const prior=Object.entries(analysis.index.items).filter(([id])=>id.split(":")[0]===name);
      if(prior.length)article.append(grid(node,{headers:["Position","Ansatz","Ergebnis"],widths:[40,36,24],numeric:[],
        rows:prior.map(([key,v])=>({key,cells:[v.title,v.basis,v.outcomes.map(o=>o.metric+" "+fmt(o.value)+" dB").join(" · ")||labels[v.status]]}))}));
    }
    sheet.replaceChildren(article);
    side.replaceChildren();
    const rows=article.querySelectorAll("tr[data-binding]");
    if(rows.length){
      const links=node("nav",null,"so-list so-plans"),seen=new Set();
      const bindings=new Map();
      for(const row of rows)for(const id of [row.dataset.binding,...(row.dataset.also?.split(" ")||[])])bindings.set(id,row);
      // JSON object keys may be reordered by the storage layer. Follow CAD
      // levels and the first table row on each level, also for merged rows.
      const levelOrder=new Map(geo.floors.map((f,i)=>["G"+f.building+" · "+f.name,i]));
      const entries=Array.from(bindings,([id,row])=>[analysis.index.items[id].title.split(" · ").slice(0,2).join(" · "),row]);
      entries.sort(([a],[b])=>(levelOrder.get(a)??Infinity)-(levelOrder.get(b)??Infinity));
      for(const [section,row] of entries){
        if(!section||seen.has(section))continue;
        seen.add(section);
        links.append(bookmark(section,()=>jumpPage(name,row)));
      }
      side.append(node("strong",spec?.title||chapters.get(name).name),note(bindings.size+(bindings.size===1?" Position":" Positionen")));
      if(links.childElementCount>1)side.append(links);
    }
  }
  function history(block){
    if(!version)return;
    const details=node("details"),slot=node("input"),target=node("div");
    slot.type="number";slot.min="1";slot.max=version;slot.value=version;
    slot.setAttribute("aria-label","Gespeicherte Heftversion");
    const show=button("Ansehen",async()=>{
      if(!slot.reportValidity())return;
      show.disabled=true;
      try{
        const entry=await command("bookread",{slot:slot.valueAsNumber}),data=entry.result;
        target.replaceChildren(note("Archiv · Heft "+entry.version+" · CAD "+entry.model.split("|")[0]));
        if(!data){target.append(note("Diese Version enthält nur Eingaben."));return}
        target.append(note(data.engine+" · "+new Date(data.calculated).toLocaleString("de-DE")));
        for(const [key,v] of Object.entries(entry.changes)){
          const item=data.index?.items?.[key],res=data.results[key];
          const line=node("details");
          line.append(node("summary",item?.title||v.label||key));
          for(const [k,val] of Object.entries(v))if(!["label","stamp","model","relation"].includes(k))line.append(note(k+" · "+val));
          for(const o of (item?.outcomes||[res]).filter(Boolean))line.append(note(o.metric+" "+fmt(o.value)+" dB · "+(labels[o.status]||"offen")));
          for(const text of [...(item?.lines||[]),...(item?.issues||res?.reasons||[])])line.append(note(text));
          target.append(line);
        }
      }catch(e){target.replaceChildren(note(e.message))}
      finally{show.disabled=false}
    });
    details.append(node("summary","Archiv · "+version+(version===1?" Version":" Versionen")),slot,show,target);
    block.append(details);
  }
  let destination,watching,followGeneration=0,frame;
  function updateContents(){
    const visible=[...chapters].filter(([,c])=>!c.sheet.hidden).map(([k])=>k).join("|");
    if(nav.dataset.visible!==visible){
      nav.dataset.visible=visible;
      contents(nav,node,button,tab,analysis?.index,choose);
    }
    const index=nav.querySelector(".sb-index");
    for(const entry of index.children){
      if(entry.dataset.page===tab){
        entry.setAttribute("aria-current","page");
        const a=entry.getBoundingClientRect(),b=index.getBoundingClientRect();
        if(a.top<b.top||a.bottom>b.bottom)index.scrollTop+=a.top-b.top-50;
      }else entry.removeAttribute("aria-current");
    }
  }
  function jumpPage(name,element){
    const chapter=chapters.get(name);
    if(!chapter||chapter.sheet.hidden)return;
    tab=lastPage=name;
    pages.scrollTop=chapter.sheet.offsetTop;
    if(element){
      pages.scrollTop+=element.getBoundingClientRect().top-pages.getBoundingClientRect().top-18;
      if(element.matches("tr")){
        pages.querySelector(".so-target")?.classList.remove("so-target");
        element.classList.add("so-target");
      }
    }
    updateContents();
  }
  function renderDocument(){
    if(!analysis?.index||!geo)return;
    const before=pages.scrollTop-chapters.get(tab).sheet.offsetTop;
    const focus=pages.contains(document.activeElement)?document.activeElement:null;
    const y=focus?.getBoundingClientRect().top;
    for(const [name,{sheet,checks,side}] of chapters){
      sheet.hidden=!!checks&&!analysis.index.counts[name];
      if(sheet.hidden)continue;
      if(name==="variables"){
        variableSheet({desk:sheet,panel:side,node,button,fmt,scope,canEdit:editable(),analysis,changes,model,state:variableState,command,rows,...handlers});
      }else if(name==="book")paper();
      else if(name==="compare"){
        side.replaceChildren();
        comparison({node,desk:sheet,scope,mod,records,model});
      }else if(sheet.result!==analysis||sheet.stale!==old()||name==="vertical"&&destination==="vertical"){
        registerPage(name,sheet,side);
        sheet.result=analysis;sheet.stale=old();
      }
    }
    if(chapters.get(tab).sheet.hidden)destination="overview";
    if(destination){
      const target=targetId&&chapters.get(destination).sheet.querySelector('[data-binding="'+targetId+'"],[data-also~="'+targetId+'"]');
      jumpPage(destination,target);destination=null;targetId=null;
      panel.parentElement.scrollTop=0;
    }else if(focus&&pages.contains(document.activeElement)){
      pages.scrollTop+=document.activeElement.getBoundingClientRect().top-y;
    }else pages.scrollTop=chapters.get(tab).sheet.offsetTop+before;
    updateContents();
  }
  pages.addEventListener("scroll",()=>{
    if(frame||tab==="model")return;
    frame=requestAnimationFrame(()=>{
      frame=null;
      if(dead||tab==="model"||!analysis?.index)return;
      let key="variables";
      const end=pages.scrollTop+pages.clientHeight>=pages.scrollHeight-2;
      for(const [name,{sheet}] of chapters){
        if(!sheet.hidden&&(end||sheet.offsetTop<=pages.scrollTop+90))key=name;
      }
      if(tab===key)return;
      tab=lastPage=key;updateContents();listPanel();panel.parentElement.scrollTop=0;
    });
  });
  function stopFollowing(){
    followGeneration++;
    if(watching){
      clearTimeout(watching.timer);watching.box?.classList.remove("so-watched");
      watching=null;
    }
    progress.hidden=true;
  }
  for(const event of ["pointerdown","wheel","touchstart","keydown","input"]){
    book.addEventListener(event,e=>{if(!progress.contains(e.target))stopFollowing()},{passive:true,capture:true});
  }
  function followResults(previous){
    if(!previous||tab==="model"||!analysis?.index)return;
    // The solver responds atomically. Follow only the results actually changed in this reply.
    const changed=new Set();
    for(const [id,item] of Object.entries(analysis.index.items)){
      if(JSON.stringify(previous.index?.items?.[id])!==JSON.stringify(item))changed.add(id.split(":")[0]);
    }
    if(JSON.stringify(previous.results)!==JSON.stringify(analysis.results))changed.add("book");
    const queue=[...changed].filter(k=>{
      const slot=chapters.get(k)?.sheet;
      return slot&&!slot.hidden&&slot.querySelector(".so-formula");
    });
    if(!queue.length)return;
    const start=pages.scrollTop,reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const status=node("span");
    progress.hidden=false;
    const finish=()=>{stopFollowing();pages.scrollTop=start};
    progress.replaceChildren(status,bookmark("Zur Eingabe",finish));
    const visit=i=>{
      watching?.box?.classList.remove("so-watched");
      if(i===queue.length||i>0&&reduced){finish();return}
      const {sheet,name}=chapters.get(queue[i]);
      const box=sheet.querySelector(".so-formula");
      if(!box){finish();return}
      status.textContent="Aktualisiert · "+name+" · "+(i+1)+" / "+queue.length;
      box.classList.add("so-watched");
      if(!reduced)pages.scrollTop+=box.getBoundingClientRect().top-pages.getBoundingClientRect().top-105;
      watching={box,timer:setTimeout(()=>visit(i+1),1050)};
    };
    visit(0);
  }
  function inspectWall(detail,f,w,links){
    const type="type:"+w.assembly,item=analysis.index.items[type];
    const contacts=rows.filter(r=>r.f===f&&f.walls[r.c.wall]===w);
    const pairs=new Set(contacts.map(r=>r.c.pair));
    const role={party:"Wohnungstrennwand",stair:"Treppenraumwand",shaft:"Schachtwand",
      interior:"Innenwand",exterior:"Außenwand"}[w.kind]||w.kind;
    if(links){
      detail.append(note(item?.title||[role,w.hatch?.toUpperCase(),w.width+" mm"].filter(Boolean).join(" · ")));
      if(item?.system)detail.append(note(item.system.name+" · RDK "+item.system.rdk+" · Rw "+fmt(item.system.rw_db)+" dB"));
    }
    detail.append(button("Bauteilaufbau",()=>openCheck(type)));
    if(links){
      detail.append(note(contacts.length?pairs.size+" Raumpaar"+(pairs.size===1?"":"e")+" · "+contacts.length+
        (contacts.length===1?" Trennabschnitt":" Trennabschnitte"):"Keine beidseitige Raumzuordnung im CAD-Grundriss"));
      for(const row of contacts)detail.append(button(pairName(row)+" · "+fmt(row.c.length)+" m",()=>{
        query="";current=row;variant=false;edge=-1;changeView("ways");
      }));
    }
  }
  function modelSummary(){
    const index=analysis.index;
    const section=node("section",null,"so-inspector");
    const title="Gesamtmodell";
    section.append(node("strong",title));
    const links=node("div",null,"so-metrics");
    const metric=(label,n,key)=>{
      const b=button(label,()=>choose(key));
      b.disabled=!n;b.append(node("b",n));links.append(b);
    };
    metric("Räume und Treppenbereiche",index.counts.room||0,"room");
    metric("Raumpaare",index.counts.pair||0,"pair");
    metric("Geschosskontakte",geo.vertical?.length||0,"vertical");
    metric("Außenbauteile",index.counts.envelope||0,"envelope");
    const walls=geo.floors.flatMap(f=>f.walls);
    for(const [kind,title] of [["party","Wohnungstrennwände"],["stair","Treppenraumwände"]]){
      const matches=walls.filter(w=>w.kind===kind);
      if(matches.length){
        const b=button(title,()=>openCheck("type:"+matches[0].assembly));
        b.append(node("b",matches.length));links.append(b);
      }
    }
    section.append(links);
    panel.append(section);
    if(selected?.element){
      const f=geo.floors.find(f=>f.rooms.some(r=>r.id===selected.element)||f.walls.some(w=>w.id===selected.element)||
        [f.ground,f.ceiling].includes(selected.element));
      const room=f?.rooms.find(r=>r.id===selected.element);
      const wall=f?.walls.find(w=>w.id===selected.element);
      const detail=node("section",null,"sb-inspection");
      detail.append(node("strong",selected.label||"Auswahl"),note(selected.floor||f?.name||""));
      if(room){
        detail.append(note(fmt(room.area)+" m²"+(room.access==="stair"?" · Treppenraumquerschnitt":" · "+fmt(room.volume)+" m³")),button("Raumnutzung",()=>openCheck("room:"+room.uid)));
        if(index.items["envelope:"+room.uid])detail.append(button("Außenbauteile",()=>openCheck("envelope:"+room.uid)));
        if(current)detail.append(button("Raumpaar untersuchen",()=>changeView("ways")));
      }
      if(wall)inspectWall(detail,f,wall,true);
      if(f&&selected.slab)detail.append(button("Deckenaufbau",()=>openCheck("type:"+f.plate.assembly)));
      panel.prepend(detail);
    }
  }
  function statusPanel(){
    const qa=analysis.quality;
    if(!qa)return;
    const block=node("div",null,"so-inspector");
    const list=node("div",null,"so-metrics");
    block.append(node("strong","Modellprüfung"),note("Plausible Kontakte und Raumzuordnungen"),list);
    for(const [key,text] of [["rooms","Räume und Treppenbereiche"],["walls","Wandkontakte"],["decks","Deckenkontakte"],["openings","Wandöffnungen"]]){
      if(!qa[key])continue;
      const total=Object.keys(qa[key]).length;
      const link=button(text,()=>go("quality"));
      link.append(node("b",(qa.counts[key].ok||0)+" / "+total));list.append(link);
    }
    block.append(action("Prüfbericht öffnen","book",()=>go("quality")));
    if(qa.issues.length)block.append(note(qa.issues.length+" Hinweise zum Gesamtmodell"));
    panel.append(block);
  }
  function listPanel(){
    const scroll=panel.parentElement.scrollTop;
    panel.replaceChildren();
    const state=node("div",null,"so-state");
    if(error){
      state.append(node("p",error,"so-warning"),action("Erneut prüfen","reload",()=>{schedule(0);bar()}),
        button("Heft neu laden",reread));
    }
    if(!model||analysis&&!aligned())state.append(note("Letzter Rechenstand · CAD-Abgleich ausstehend"));
    if(tab!=="model"){
      const doc=node("div",null,"sb-document-actions");
      const pdf=action("PDF ausgeben","print",exportPDF,undefined,!scope.edit||!ready()||dirty);
      pdf.className="so-pdf";pdf.title="Berechnung als PDF in der Projektablage speichern";
      if(scope.edit)doc.append(pdf);
      state.append(doc);
      if(stored)state.append(note("CAD "+stored.model.split("|")[0]+" · "+new Date(stored.calculated).toLocaleString("de-DE")));
      if(dirty)state.append(note("Änderungen werden gesichert …"));
      if(tab==="variables")history(state);
    }
    panel.append(state);

    if(!geo||!analysis?.index){
      const msg=error?"Kein Rechenstand verfügbar.":"Räume und Bauteile werden ermittelt …";
      panel.append(note(msg));
      if(tab!=="model")panel.append(note("Das Heft öffnet sich nach dem CAD-Abgleich."));
      return;
    }
    if(tab!=="model"){
      const chapter=chapters.get(tab);
      if(chapter){
        panel.append(chapter.side);
      }
      if(tab==="overview"){
        panel.append(node("strong","Berechnungsumfang"),note("Vorberechnung · Fachliche Freigabe offen"));
        orphanPanel();return;
      }
      if(tab!=="book")return;
    }
    if(tab==="model"&&mode==="floors"){
      deckPanel();return;
    }
    if(tab==="model"&&mode==="rooms"){
      modelSummary();
      panel.parentElement.scrollTop=0;return;
    }
    if(tab==="book"){orphanPanel();planPanel();panel.parentElement.scrollTop=scroll;return}
    if(mode==="status"&&tab==="model")statusPanel();
    if(current&&tab==="model"){
      const {f,c}=current;
      panel.append(node("strong",pairName(current,input().reverse)));
      if(mode==="status"){
        const qa=analysis.quality,check=qa?.walls[c.id];
        if(check)panel.append(note([qa.labels[check.status],...check.reasons].join(" · ")));
      }else inspectWall(panel,f,f.walls[c.wall],false);
      if(mode==="ways"){
        const paths=node("div",null,"so-row");
        ["Direkt",...edges].forEach((name,i)=>paths.append(control(name,()=>{edge=i-1;render()},edge===i-1)));
        panel.append(paths);
        const joint=result()?.nodes?.[edge];
        if(joint){
          const ids=joint.walls?.map(i=>f.walls[i]?.part).filter(Boolean).map(part=>"W"+(Number(part.slice(4))+1));
          panel.append(note([joint.shape==="offen"?"Stoßstelle offen":joint.shape+"-Stoß",
            ids?[...new Set(ids)].join(" / "):"",joint.reason||"Kij · starrer Ansatz"].filter(Boolean).join(" · ")));
        }
      }
      if(result()?.value!=null)panel.append(note(result().metric+" "+fmt(result().value)+" dB"));
      if(c.access){
        const door="door:"+c.id;
        panel.append(action("Rechenweg öffnen","book",()=>openCheck("pair:"+c.pair)));
        if(analysis.index.items[door])panel.append(button("Tür und Wand prüfen",()=>openCheck(door)));
      }else panel.append(action("Rechenweg öffnen","book",()=>go("book")));
    }
    if(!current&&selected?.element){
      const f=geo.floors.find(f=>f.walls.some(w=>w.id===selected.element));
      if(f)inspectWall(panel,f,f.walls.find(w=>w.id===selected.element),true);
    }
    const items=node("div",null,"so-list"),search=node("input");
    search.type="search";search.placeholder="Raum oder Geschoss suchen";search.value=query;
    search.setAttribute("aria-label",search.placeholder);
    const show=()=>{
      items.replaceChildren();
      const isSelected=({f,c})=>[f.rooms[c.a].id,f.rooms[c.b].id,f.walls[c.wall].id].includes(selected?.element);
      const matches=visible().filter(r=>(pairName(r)+" "+r.f.name+" "+wallName(r.f,r.c.wall)+" "+r.f.walls[r.c.wall].hatch).toLowerCase().includes(query.toLowerCase()))
        .sort((a,b)=>Number(isSelected(b))-Number(isSelected(a))||
          (mode==="status"&&tab==="model"?Number(analysis.quality?.walls[a.c.id]?.status==="ok")-Number(analysis.quality?.walls[b.c.id]?.status==="ok"):0));
      if(!matches.length)items.append(note("Keine passenden Kontakte. Geschoss und Filter prüfen."));
      for(const r of matches){
        const text=pairName(r,changes[r.c.id]?.reverse);
        const b=control(text,()=>jump(r),r===current);
        const qa=analysis.quality,check=qa?.walls[r.c.id],showQA=tab==="model"&&mode==="status"&&check&&!old();
        const status=old()?"stale":analysis?.results[r.c.id]?.status||"stale";
        b.style.setProperty("--status",showQA?qualityTones[check.status]:tab!=="model"?tones[status]:"#cedceb");
        b.append(note("G"+r.f.building+" · "+r.f.name+" · "+wallName(r.f,r.c.wall)+(showQA?" · "+qa.labels[check.status]:tab==="model"?"":" · "+labels[status])));
        items.append(b);
      }
    };
    search.oninput=()=>{query=search.value;show()};
    show();panel.append(search,items);
    panel.parentElement.scrollTop=scroll;
  }
  function render(){
    if(dead)return;
    const report=tab!=="model";
    tools.hidden=report;book.hidden=!report;
    app.classList.toggle("sb-report",report);
    bar();
    if(report)renderDocument();
    else{
      tools.replaceChildren();
      for(const [key,title] of Object.entries(modes))
        tools.append(action(title,key,()=>changeView(key),mode===key));
      tools.append(node("hr"),action(mode==="floors"?"Nur Raumpaar":"Nur Geschoss","layers",()=>{
        if(mode==="floors"){deckOnly=!deckOnly;selectDeck()}
        else{single=!single;selectCandidate()}
        fit=true;changeView(mode);
      },mode==="floors"?deckOnly:single),action("Einpassen","focus",()=>{if(app.dataset.view==="plan")changeView(mode);host.fitField()}));
    }
    listPanel();
    if(!writing&&!pending&&!watching)progress.hidden=true;
    draw();
  }
  // Other editors can save a revision even while this CAD viewport remains open.
  let checking=false;
  async function checkProject(){
    if(dead||checking||writing||dirty||pending||document.hidden)return;
    const token=seq;
    checking=true;
    try{
      const latest=await command("revision",{});
      if(dead||token!==seq||dirty||writing)return;
      const dependenciesChanged=latest.catalog!==analysis?.catalog||(latest.structuralVersion||0)!==(analysis?.structuralVersion||0);
      if(latest.model===model&&latest.version===version&&!dependenciesChanged&&!error&&aligned())return;
      if(latest.model!==model&&analysis?.model!==latest.model){
        error="CAD wurde im Projekt geändert. Aktualisierung läuft.";
        render();
      }
      const b=await command("bookread",{});
      if(dead||token!==seq||dirty||writing)return;
      if(b.result?.model===latest.model&&b.result.version===b.version&&!b.result.previousEngine){
        const previous=analysis;
        changes=b.changes;version=b.version;base=b.model;scope.frozen=b.frozen;
        install(b.result);
        error=aligned()?"":"Neuer Rechenstand im Projekt. CAD-Ansicht aktualisieren.";
        render();
        if(aligned())followResults(previous);
      }else if(model===latest.model&&version===b.version&&(error||dependenciesChanged)){
        if(dependenciesChanged)command.invalidateAcoustics?.();
        schedule(0);
      }
    }catch{
      if(!dead&&token===seq&&!dirty&&!writing){error="Abgleich mit dem Projekt ausstehend.";render()}
    }finally{checking=false}
  }
  const poll=setInterval(checkProject,22000);
  // Match the shared workbench's tool rail, viewport panels and calculation layout.
  app.classList.add("sb-on","so-on");book.hidden=legend.hidden=hud.hidden=true;
  if(stored?.geometry)install(stored);
  return {
    main:()=>true,busy:()=>writing,dirty:()=>dirty,
    render,
    async flush(){
      if(!dirty)return;
      if(!editable()||writing)throw new Error("Schallentwurf noch nicht gesichert. CAD-Stand prüfen.");
      clearTimeout(timer);controller?.abort();
      await run("booksave");
      if(dirty)throw new Error(error||"Schallentwurf noch nicht gespeichert.");
    },
    sync(next,confirmed){
      const newFloor=host.activeFloor(),changed=model!==confirmed;
      const floorChanged=floor!==newFloor;
      const moved=selected?.element!==next?.element||floorChanged;
      if((mode==="floors"?deckOnly:single)&&floorChanged)fit=true;
      selected=next;floor=newFloor;
      if(changed){
        model=confirmed;fit=true;
        if(geo){selectCandidate(floorChanged);selectDeck(floorChanged)}
        if(!dirty&&stored?.geometry&&stored.model!==analysis?.model)install(stored);
        host.field(null);
        if(!writing){
          if(aligned()&&!dirty&&analysis?.calculated){clearTimeout(timer);controller?.abort();seq++;pending=false;error=""}
          else schedule(0);
        }
        render();
      }else if(moved&&geo){
        selectCandidate(floorChanged);
        selectDeck(floorChanged);
        render();
      }
    },
    destroy(){
      dead=true;clearInterval(poll);seq++;controller?.abort();clearTimeout(timer);clearTimeout(autoTimer);
      stopFollowing();host.field(null);book.remove();hud.remove();legend.remove();inset.remove();tools.hidden=false;
      app.classList.remove("so-on","sb-on","sb-report");
    }
  };
}
