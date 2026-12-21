const byId=id=>document.getElementById(id);
const lv=byId("lv"), trade=byId("trade"), output=byId("output"), dialog=byId("dialog"), editor=byId("editor");
let report={}, records=[], pane="need", generation=0, saving=false, recordsError="", demandError="";
const fmt=n=>n==null?"offen":Number(n).toLocaleString("de-DE",{maximumFractionDigits:7});
const label=g=>[g.name||"Material offen",g.manufacturer||"Hersteller offen",g.sku||g.article].filter(Boolean).join(" · ");
const amount=g=>g.missing?"Offen · "+g.missing+" unvollständig"+(g.known!=null?" · bisher "+fmt(g.known)+" "+g.unit:""):fmt(g.total)+" "+g.unit;
const when=iso=>new Date(iso).toLocaleString("de-DE");
const cat=value=>value==="material"?"Material":"Konzept";
function node(tag,text,cls){
  const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
}
function block(cls,...children){const n=node("div",null,cls);n.append(...children.filter(Boolean));return n}
function notify(text){byId("notice").textContent=text||""}
function failure(e){
  if(dialog.open)dialog.querySelector(".error").textContent=e.message;
  else notify(e.message);
}
function job(fn){return async()=>{try{await fn()}catch(e){failure(e)}}}
function button(text,fn,cls){const b=node("button",text,cls);b.type="button";b.onclick=job(fn);return b}
function field(name,input){const l=node("label",name);l.append(input);return l}
function entry(value="",placeholder="",max=255){
  const n=node("input");n.value=value;n.placeholder=placeholder;n.maxLength=max;return n;
}
function badge(status){const n=node("span",status,"badge");n.dataset.value=status;return n}
function wikiLink(path){
  const a=node("a","Wiki öffnen","link");a.href=wikiBase+"/"+path.split("/").map(encodeURIComponent).join("/");
  a.target="_blank";a.rel="noopener noreferrer";return a;
}
async function request(action,options={}){
  const response=await fetch(location.pathname,{method:"POST",headers:{"Content-Type":"application/json"},
    cache:"no-store",body:JSON.stringify({action,...options})});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw Error(data?.message||"Anfrage fehlgeschlagen. Projektzugriff prüfen.");
  return data;
}
function modal(title){
  byId("modal-heading").textContent=title;
  dialog.querySelector(".error").textContent="";
  editor.replaceChildren();
  if(!dialog.open)dialog.showModal();
}
byId("close").onclick=()=>{if(!saving)dialog.close()};
dialog.oncancel=e=>{if(saving)e.preventDefault()};
async function save(action,body){
  if(saving)return;
  saving=true;editor.inert=true;
  try{
    const result=await request(action,body);
    dialog.close();pane="approvals";await refresh();
    notify(result.archived?"Stand gespeichert und in der Projektakte abgelegt.":
      "Stand gespeichert. Die Ablage in der Projektakte steht aus. Im Eintrag erneut versuchen.");
  }finally{saving=false;editor.inert=false}
}
function selectValues(select,rows,prior){
  select.replaceChildren(...rows.map(([k,v])=>new Option(v,k)));
  if(rows.some(([k])=>k===prior))select.value=prior;
}
async function refresh(){
  const seq=++generation, old=lv.value, prior=trade.value;
  notify(""); output.replaceChildren(node("p","Lädt …","empty"));
  recordsError=demandError="";report={};records=[];
  const [approvals,docs]=await Promise.allSettled([request("records"),request("demand")]);
  if(seq!==generation)return;
  if(approvals.status==="fulfilled")records=approvals.value.records;
  else recordsError=approvals.reason.message;
  const choices=(docs.value?.documents||[]).map(d=>[d.id,d.name]);
  selectValues(lv,choices.length?choices:[["","Kein aktives LV"]],old);
  if(docs.status==="rejected")demandError=docs.reason.message;
  if(lv.value){
    try{
      const data=await request("demand",{lv:lv.value});
      if(seq!==generation)return;
      report=data;
    } catch(e){if(seq!==generation)return;demandError=e.message}
  }
  const trades=Array.from(new Set([...(report.groups||[]),...(report.unassigned||[])].map(g=>g.trade))).sort();
  selectValues(trade,[["","Alle Gewerke"],...trades.map(t=>[t,t])],prior);
  render();
}
function trace(g){
  const d=node("details");d.append(node("summary","Mengenansätze ("+g.parts.length+")"));
  for(const p of g.parts)d.append(node("p",(p.oz||"–")+" · "+(p.name||"Position")+" · "+fmt(p.amount)+
      " "+(p.unit||"")+" × "+fmt(p.factor)+" = "+fmt(p.quantity)+" "+g.unit));
  return d;
}
function columns(names, cls=""){
  return block("row head "+cls,...names.map(name=>node("span",name)));
}
function overview(title,...notes) {
  return block("strip",node("h2",title),...notes.map(n=>node("small",n)));
}
function showLV(){
  if(window.parent!==window)window.parent.postMessage({type:"vectoplan:qs-open-lv"},location.origin);
}
function renderDemand(){
  if(demandError){output.append(node("p",demandError,"warn"));return}
  if(!report.lv){output.append(node("p","Kein LV vorhanden. Materialien und Konzepte können direkt im Projekt angelegt werden.","empty"));return}
  const text=byId("query").value.trim().toLocaleLowerCase("de");
  const matchesText=values=>values.join(" ").toLocaleLowerCase("de").includes(text);
  const groups=report.groups.filter(g=>(!trade.value||g.trade===trade.value)&&
    matchesText([g.trade,g.name,g.manufacturer,g.article,g.sku,...g.parts.flatMap(p=>[p.oz,p.name])]));
  const missing=report.unassigned.filter(p=>(!trade.value||p.trade===trade.value)&&matchesText([p.oz,p.name,p.trade]));
  const doc=report.documents.find(d=>d.id===report.lv);
  output.append(overview(doc?.name||"Materialbedarf",report.basis,groups.length===1?"1 Material":groups.length+" Materialien",
    missing.length+" ohne Materialansatz"));
  let current;
  if(groups.length)output.append(columns(["Material / Artikel","Hersteller","Bedarf","Freigaben","Zuordnung"]));
  for(const g of groups){
    if(current!==g.trade){
      current=g.trade;
      output.append(block("group",node("h2",current)));
    }
    const matches=records.filter(r=>r.group===g.key&&r.lv===report.lv);
    const statuses=block("flex");
    for(const r of matches){
      const changed=r.fingerprint!==g.fingerprint;
      statuses.append(button(r.scope+" · "+cat(r.category)+" · "+(changed?"Bedarf geändert":r.status),()=>historyView(r)));
    }
    if(!matches.length)statuses.append(node("small",recordsError?"Status nicht verfügbar":"Noch nicht zugeordnet"));
    const actions=block("actions");
    if(edit&&!recordsError){
      actions.append(button("+ Material",()=>compose({group:g})),button("+ Konzept",()=>compose({group:g,category:"concept"})));
    }
    const title=block("",node("h3",g.name||"Material offen"));
    if(g.sku||g.article)title.append(node("small",g.sku||g.article));
    title.append(trace(g));
    output.append(block("row amounts",title,node("span",g.manufacturer||"Hersteller offen"),
      node("div",amount(g),g.missing?"warn":"amount"),statuses,actions));
  }
  if(missing.length){
    const header=block("group",node("h2","Positionen ohne Materialansatz"),node("small",missing.length+" offen"));
    if(window.parent!==window)header.append(button("Im LV öffnen",showLV));
    output.append(header,columns(["OZ","Position / Text","Gewerk","Status"],"unassigned"));
    for(const p of missing)output.append(block("row unassigned",node("span",p.oz||"–"),node("strong",p.name||"Position"),
      node("span",p.trade),block("",node("span","Ansatz fehlt","badge"))));
  }
  if(!groups.length&&!missing.length)output.append(node("p","Keine passenden Positionen für diese Auswahl.","empty"));
}
function renderRecords(){
  if(recordsError)return;
  const section=node("section",null,"records"),list=block("list");
  const search=entry("","Gewerk, Produkt oder Bauabschnitt suchen");
  search.setAttribute("aria-label","Freigaben durchsuchen");
  const filter=node("select");filter.setAttribute("aria-label","Status");
  for(const t of ["Alle Stände","Entwurf","Eingereicht","Freigegeben","Mit Auflagen","Abgelehnt"])filter.add(new Option(t));
  section.append(block("flex subbar",node("h2","Projektweite Freigaben"),search,filter),list);
  output.append(section);
  function paint(){
    list.replaceChildren();
    for(const r of records.slice().sort((a,b)=>b.when.localeCompare(a.when))){
      if(filter.selectedIndex && r.status!==filter.value)continue;
      if(![r.title,r.scope,r.trade,r.status,cat(r.category)].join(" ").toLowerCase().includes(search.value.trim().toLowerCase()))continue;
      const title=block("",node("h3",r.title),node("small",cat(r.category)+(r.legacy?" · Bestand":" · Stand "+r.revision)+" · "+when(r.when)));
      if(!r.archived)title.append(node("p","Ablage ausstehend","warn"));
      if(r.group && report.lv===r.lv && report.groups.find(g=>g.key===r.group)?.fingerprint!==r.fingerprint)
        title.append(node("p","Abweichender LV-Stand","warn"));
      if(!list.childNodes.length)list.append(columns(["Material / Konzept","Bauabschnitt / Gewerk","Status","Verlauf"]));
      list.append(block("row",title,block("",node("div",r.scope),node("small",r.trade||"Ohne Gewerk")),
        block("",badge(r.status)),block("actions",button("Öffnen",()=>historyView(r)))));
    }
    if(!list.childNodes.length)list.append(node("p","Keine Einträge für diese Auswahl.","empty"));
  }
  search.oninput=filter.onchange=paint;paint();
}
async function historyView(r){
  if(r.legacy){
    modal(r.title);
    editor.append(block("flex",badge(r.status),node("span","Filecloud · Bestand · "+r.trade)),
      node("p",[r.lv,r.position,r.file?"Datei "+r.file:""].filter(Boolean).join(" · "),"small"),
      node("pre",r.note||"Keine Beschreibung"),node("small","Bearbeitung über den bestehenden Filecloud-Eintrag."));
    return;
  }
  const {events}=await request("history",{key:r.key});
  const now=events[0];if(!now)throw Error("Eintrag nicht mehr verfügbar.");
  modal(now.title);
  editor.append(block("flex",badge(now.status),node("span",now.scope+" · "+now.trade+" · Stand "+now.revision)));
  const source=now.source;
  if(source.material)editor.append(node("p",label(source.material)+" · "+amount(source.material)),trace(source.material));
  if(source.product)editor.append(node("p",source.product.manufacturer+" · "+source.product.product+" · "+source.product.sku));
  if(source.positions)editor.append(node("p","LV · "+source.positions.map(p=>p.oz+" "+p.name).join(", "),"small"));
  if(source.wiki)editor.append(block("flex",wikiLink(source.wiki.path),node("small","Quelle · "+source.wiki.title+" · "+when(source.wiki.updatedAt))));
  for(const p of source.references||[]){
    const related=node("details");
    related.append(node("summary",p.kindLabel+" · "+p.title+" · "+when(p.updatedAt)),wikiLink(p.path),node("pre",p.content));
    editor.append(related);
  }
  if(now.text)editor.append(node("pre",now.text));
  const ref={key:now.key,sequence:now.sequence};
  if(edit && !now.archived){
    editor.append(button("Ablage erneut versuchen",()=>save("retry",ref)));
  }else if(edit){
    const controls=block("actions");
    const options=now.status==="Entwurf"?["Eingereicht"]:now.status==="Eingereicht"&&manage?["Freigegeben","Mit Auflagen","Abgelehnt"]:[];
    if(options.length){
      const s=node("select");s.setAttribute("aria-label","Neuer Status");
      options.forEach(t=>s.add(new Option(t)));
      const note=entry("",now.status==="Entwurf"?"Vorgangsnummer oder Hinweis":"Prüfer, Datum, Beleg und ggf. Auflagen",4000);
      editor.append(field(now.status==="Entwurf"?"Einreichung dokumentieren":"Entscheidungsnachweis (Pflichtfeld)",note));
      controls.append(s,button("Status speichern",()=>save("status",{...ref,status:s.value,note:note.value}),"primary"));
    }
    controls.append(button("Neuer Stand",()=>{
      modal("Neuer Entwurf · Stand "+(now.revision+1));
      const text=node("textarea");text.maxLength=150000;text.value=now.text;
      editor.append(node("p",now.title+" · "+now.scope),field("Inhalt",text),
        button(now.group?"Aktuellen Bedarf als Entwurf speichern":"Als Entwurf speichern",()=>save("revise",{...ref,text:text.value}),"primary"));
    }));
    editor.append(controls);
  }
  editor.append(node("h3","Verlauf"));
  for(const event of events){
    const line=block("timeline",block("flex",badge(event.status),node("small","Stand "+event.revision+" · "+when(event.when)+" · "+event.actor)));
    if(event.note)line.append(node("p",event.note));
    if(event.status==="Entwurf"){
      const d=node("details");d.append(node("summary","Gespeicherter Inhalt"));
      if(event.source.material)d.append(node("p",amount(event.source.material)),trace(event.source.material));
      if(event.source.wiki)d.append(node("pre",event.source.wiki.content));
      for(const p of event.source.references||[])d.append(node("h3",p.title),node("pre",p.content));
      d.append(node("pre",event.text||event.title));line.append(d);
    }
    editor.append(line);
  }
}
function wikiCategory(p){
  return ["produkt","datenblatt","anleitung"].includes(p.kind)?"material":"concept";
}
function norm(value){
  return String(value||"").toLowerCase().replaceAll("ä","ae").replaceAll("ö","oe").replaceAll("ü","ue")
    .replaceAll("ß","ss").replace(/[^a-z0-9_]+/g,"-").replace(/^-|-$/g,"");
}
async function compose({category="material",group,product,path}={}){
  modal("Neuer Projekteinsatz");
  const activeLV=report.lv||"", type=node("select"),scope=entry("","z. B. BA 1 · Kappenstreifen",160);
  const automatic=!!path;
  selectValues(type,[["material","Material"],["concept","Ausführungskonzept"]],category);type.disabled=!!product;
  const title=entry("","Bezeichnung");
  const craft=entry(group?.trade||"","Gewerk",160);
  const source=entry(path||group?.wiki||product?.wiki||"","Alternativ Wiki-Pfad eingeben",240);
  const position=node("select");position.multiple=true;position.size=4;
  for(const p of report.positions||[])position.add(new Option((p.oz||"–")+" "+p.name,p.id));
  const content=node("textarea");content.maxLength=150000;
  const useLV=node("input");useLV.type="checkbox";useLV.checked=!!group;
  const lvCheck=node("label");lvCheck.className="flex";
  lvCheck.append(useLV,node("span","Mit "+lv.selectedOptions[0]?.text+" verknüpfen"));
  const material=node("select"), linkInfo=block(""), info=node("small");
  const groups=report.groups||[];
  selectValues(material,[["","Ohne Materialbezug"],...groups.map(g=>[g.key,g.trade+" · "+label(g)+" · "+amount(g)])],group?.key);
  const known=group;
  let page,items=[],autoTitle="",autoText="";
  const documents=node("select"), stamp=node("small"),references=node("select");
  references.multiple=true;references.size=4;
  const attached=block("");
  const names=p=>p.kindLabel+" · "+p.title+(p.template?" (Vorlage)":"");
  function listSources(){
    const keys=new Set(page?.subjects||[]);
    for(const [key,value] of [["gewerk",craft.value],["produkt",group?.product_uid||product?.product_uid],
      ["hersteller",group?.manufacturer_id||product?.manufacturer_id]]){
      if(value)keys.add(key+"-"+norm(value));
    }
    const match=p=>p.path===(group?.wiki||product?.wiki)||p.subjects.some(s=>keys.has(s));
    const ordered=items.slice().sort((a,b)=>Number(match(b))-Number(match(a))||
      Number(b.kind==="konzept")-Number(a.kind==="konzept")||Number(b.template)-Number(a.template)||a.title.localeCompare(b.title,"de"));
    const selected=new Set(Array.from(references.selectedOptions,o=>o.value));
    const options=ordered.map(p=>[p.path,(match(p)?"Passend · ":"")+names(p)]);
    selectValues(documents,[["","Vorlage oder Unterlage wählen"],...options],source.value);
    references.replaceChildren(...options.filter(([key])=>key!==source.value).map(([key,name])=>new Option(name,key,false,selected.has(key))));
    references.onchange();
  }
  references.onchange=()=>{
    attached.replaceChildren();
    for(const option of references.selectedOptions){
      attached.append(block("flex",node("small",option.text),wikiLink(option.value)));
    }
  };
  function updateTitle(){
    const last=autoTitle;
    autoTitle=type.value==="material" && group?label(group):product?.product||page?.title||"";
    title.disabled=!!product||!!group&&type.value==="material";
    if(title.disabled||!title.value||title.value===last)title.value=autoTitle;
  }
  function bindGroup(){
    linkInfo.replaceChildren();
    craft.disabled=!!group;
    useLV.disabled=!!group;
    if(group){
      craft.value=group.trade;
      useLV.checked=true;
      linkInfo.append(node("p",label(group)+" · "+amount(group)),trace(group));
    }
    position.disabled=!useLV.checked||!!group;
    position.parentElement.hidden=!!group;
    updateTitle();listSources();
  }
  useLV.onchange=()=>position.disabled=!useLV.checked;
  position.onchange=()=>{
    if(!craft.value && position.value)craft.value=report.positions.find(p=>p.id===position.value)?.trade||"";
    listSources();
  };
  material.onchange=()=>{
    group=groups.find(g=>g.key===material.value);
    if(!group)craft.value="";
    bindGroup();
  };
  type.onchange=updateTitle;
  craft.onchange=listSources;
  let turn=0;
  async function loadPage(initial=false){
    const requested=source.value.trim(), tick=++turn;
    page=null;stamp.textContent="";
    if(!requested){
      if(content.value===autoText)content.value=autoText="";
      updateTitle();listSources();return;
    }
    const fetched=await request("page",{path:requested});
    if(tick!==turn||requested!==source.value.trim()||!editor.contains(stamp))return;
    page=fetched;
    if(initial&&automatic)type.value=wikiCategory(page);
    stamp.textContent=page.kindLabel+" · "+page.title+" · "+when(page.updatedAt);
    if(!content.value||content.value===autoText)content.value=autoText=page.content||"";
    else stamp.textContent+=" · Eigener Entwurf beibehalten";
    updateTitle();listSources();
  }
  source.oninput=()=>{page=null;stamp.textContent="";documents.value=""};
  documents.onchange=job(async()=>{source.value=documents.value;await loadPage()});
  editor.append(block("grid",field("Art",type),field("Bauabschnitt / Geltungsbereich",scope)),
    field("Bezeichnung",title),field("Gewerk",craft));
  const positionsField=field("LV-Positionen (Mehrfachauswahl möglich)",position);
  if(activeLV){
    if(groups.length&&!product&&!known)editor.append(field("Material aus dem LV",material));
    editor.append(linkInfo,lvCheck,positionsField);
  }
  if(product)editor.append(node("p",product.manufacturer+" · "+product.product+" · "+product.sku));
  const extra=node("details");
  extra.append(node("summary","Weitere Unterlagen verknüpfen"),field("Bis zu fünf Quellen auswählen",references),attached);
  const direct=node("details");
  direct.append(node("summary","Wiki-Pfad manuell eingeben"),block("flex",source,button("Quelle laden",()=>loadPage())));
  editor.append(field("Fachwiki (optional)",documents),info,stamp,direct,extra,
    field("Projektinhalt / Konzeptentwurf",content),button("Entwurf speichern",()=>{
      if(source.value.trim()&&!page)throw Error("Wiki-Quelle zuerst laden oder Pfad leeren.");
      const refs=Array.from(references.selectedOptions,o=>({path:o.value,updated:items.find(p=>p.path===o.value).updatedAt}));
      return save("create",{title:title.disabled?"":title.value,trade:craft.disabled?"":craft.value,lv:useLV.checked?activeLV:"",
        scope:scope.value,category:type.value,group:group?.key||"",fingerprint:group?.fingerprint||"",
        product_uid:product?.product_uid||"",wiki:page?.path||"",updated:page?.updatedAt||"",text:content.value,references:refs,
        positions:useLV.checked&&!group?Array.from(position.selectedOptions,o=>o.value):[]});
    },"primary"));
  bindGroup();
  scope.focus();
  request("pages").then(data=>{items=data.items;listSources()}).catch(()=>{info.textContent="Wiki-Liste nicht erreichbar."});
  if(source.value){
    direct.open=true;
    await loadPage(true);
    direct.open=false;
  }
}
function catalog(){
  const section=node("section",null,"catalog"), input=entry("","Produkt, Artikel oder Hersteller",100), matches=block("list");
  input.setAttribute("aria-label","Produkte suchen");
  let pending=0;
  async function search(){
    const seq=++pending;
    const {items,more}=await request("products",{q:input.value});
    if(seq!==pending)return;
    matches.replaceChildren();
    if(items.length)matches.append(columns(["Produkt","Hersteller","Artikel","Aktion"]));
    for(const p of items){
      const actions=block("actions");
      if(p.wiki)actions.append(wikiLink(p.wiki));
      if(edit)actions.append(button("Übernehmen",()=>compose({product:p})));
      matches.append(block("row",node("h3",p.product),node("span",p.manufacturer),node("small",p.sku),actions));
    }
    if(!items.length)matches.append(node("p","Keine freigegebenen Produkte gefunden.","empty"));
    if(more)matches.append(node("p","Erste 100 Treffer · Suche eingrenzen","small"));
  }
  input.onkeydown=e=>{if(e.key==="Enter")job(search)()};
  section.append(block("flex subbar",node("h2","Library"),input,button("Produkte suchen",search)),matches);
  const wiki=node("section",null,"catalog"),pages=block("list"), open=wikiLink("");
  const kind=node("select"),q=entry("","Titel, Gewerk oder Produkt",100);
  q.setAttribute("aria-label","Unterlagen durchsuchen");
  kind.setAttribute("aria-label","Dokumentart");
  selectValues(kind,[["","Alle Dokumentarten"],["konzept","Ausführungskonzepte"],["anleitung","Verarbeitungsanleitungen"],
    ["datenblatt","Datenblätter"],["produkt","Produkte"],["beitrag","Fachbeiträge"]]);
  wiki.append(block("flex subbar",node("h2","Fachwiki"),kind,q,open),pages);
  output.append(wiki,section);
  job(search)();
  request("pages").then(({items})=>{
    const paint=()=>{
      pages.replaceChildren();
      const text=q.value.toLocaleLowerCase("de").trim();
      const shown=items.filter(p=>(!kind.value||p.kind===kind.value)&&
        [p.title,p.kindLabel,p.description,...p.subjects].join(" ").toLocaleLowerCase("de").includes(text))
        .sort((a,b)=>Number(b.template)-Number(a.template)||a.title.localeCompare(b.title,"de"));
      if(!shown.length)pages.append(node("p","Keine passenden Dokumente.","empty"));
      else pages.append(columns(["Titel","Dokumentart","Stand","Aktion"]));
      for(const p of shown){
        const actions=block("actions",wikiLink(p.path));
        if(edit)actions.append(button("Übernehmen",()=>compose({path:p.path,category:wikiCategory(p)})));
        pages.append(block("row",block("",node("h3",p.title),node("small",p.description)),
          block("",node("span",p.kindLabel),p.template&&node("span","Vorlage","badge")),
          node("small",new Date(p.updatedAt).toLocaleDateString("de-DE")),actions));
      }
    };
    q.oninput=kind.onchange=paint;paint();
  }).catch(e=>pages.append(node("p",e.message,"warn")));
}
function render(){
  for(const id of ["need","approvals","catalog"])byId(id)?.setAttribute("aria-pressed",String(id===pane));
  byId("sources").hidden=pane==="approvals";
  byId("query").hidden=pane!=="need";
  trade.parentElement.style.display=pane==="need"?"":"none";
  output.replaceChildren();
  if(recordsError)output.append(node("p","Freigaben · "+recordsError,"warn"));
  if(pane==="need")renderDemand();else if(pane==="approvals")renderRecords();else catalog();
}
for(const id of ["need","approvals","catalog"])if(byId(id))byId(id).onclick=()=>{pane=id;notify("");render()};
if(edit)byId("create").onclick=job(()=>compose());
byId("refresh").onclick=lv.onchange=job(refresh);
trade.onchange=byId("query").oninput=render;
job(async()=>{
  await refresh();
  const path=new URLSearchParams(location.search).get("wiki");
  if(path&&edit)await compose({category:"concept",path});
})();
