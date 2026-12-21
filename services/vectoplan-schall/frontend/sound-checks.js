// The index and every comparison originate in the project-scoped acoustic service.
import {header} from "./sound-desk.js?v=__PLANNING_VERSION__";
import {tones} from "./sound-field.js?v=__PLANNING_VERSION__";

const groups={profile:"Projekt und Schutzziele",room:"Raumnutzung",type:"Bauteilaufbauten",
  pair:"Raumpaare",vertical:"Geschossdecken",diagonal:"Eckkontakte",flight:"Treppe und Nebenrichtungen",
  door:"Türen und Wände",site:"Städtebau",envelope:"Außenbauteile",plant:"Technische Anlagen",hall:"Hörsamkeit"};
const proof=["source","Beleg · Dokument, Stand, Seite und Geltungsbereich"];
const assembly=["construction","Bauweise",{massive:"Einschalig massiv",light:"Leichtbau",double:"Mehrschalig",other:"Sonderbauweise"}];
const directions=["reverse","Sender und Empfänger tauschen","check"];
const verify=["verified","Gültigkeit, Einbauzustand und Vollständigkeit geprüft","check"];
const paths=["pathways","Direkt- und Nebenwege mit gleichem Bezug · dB je Weg"];
const times=[["day","Tag · dB(A)",1],["night","Nacht · dB(A)",1]];
const locationField=["location","Lage, Höhe und Richtung"];
const impact=[["bare","Rohdecke Ln,eq,0,w · dB",1],["impactDelta","Verbesserung ΔLw · dB",1]];
const report=[["provider","Anerkannte Prüfstelle"],["report","Messbericht und Datum"]];
const joints=["Boden","Decke","Wandanfang","Wandende"].flatMap((side,i)=>
  Object.entries({send:"Rw F",receive:"Rw f",Ff:"K Ff",Fd:"K Fd",Df:"K Df"}).map(([k,t])=>[i+k,side+" · "+t+" in dB",1]));

function fields(group,item){
  switch(group){
    case "profile":return [
      ["kind","Gebäudefall",{mfh:"Mehrfamilienhaus",other:"Anderer Gebäudefall · Einzelprüfung"}],
      ["law","Regelprofil",{by25:"Bayern · BayTB November 2025",other:"Andere Landesfassung · Einzelprüfung"}],
      ["date","Verfahrensstichtag","date"],["agreement","Vertrag, Schutzziele und abweichende Vorgaben"],
      ["existing","Bestandsänderung · Fertigstellung vor Juli 2016 und Fußnote belegt","check"],proof];
    case "room":return item.access?[["note","Gemeinsame Erschließung · Hinweise zur Zuordnung"]]:[["use","Gebrauch",{living:"Aufenthalt",sleep:"Schlafen",kitchen:"Wohnküche",office:"Arbeiten",
      class:"Unterricht",side:"Nebenraum",cook:"Abgeschlossene Arbeitsküche",corridor:"Erschließung / Flur",
      bath:"Sanitär",service:"Technikraum",other:"Sonderfall"}],["unit","Einheit · nur bei Abweichung vom CAD"],["note","Begründung / Raumfunktion"]];
    case "type":return [
      ...(!item.system?[assembly,["product","Produkt, Schichten, Füllung und Grenzen"],["density","Homogene Rohdichte · kg/m³",1],
        ["rw","Rw · dB",1],proof]:[]),
      ...(!item.system&&!item.slab?[["mass","Belegte flächenbezogene Masse mit Putz · kg/m²",1],
        ["homogeneous","Homogenes Massivbauteil für starre Stöße geeignet","check"]]:[]),
      ...(item.slab?[...impact,["floating","Schwimmender Zement- oder Calciumsulfatestrich im Geltungsbereich","check"],
        ["screedMass","Estrichplatte · kg/m²",1],["insulation","Trittschalldämmung",Object.fromEntries((item.insulationOptions||[]).map(o=>[o.id,o.name]))],
        ["insulationMm","Lieferdicke der Dämmung · mm",1],["stiffness","Dynamische Steifigkeit s′ · MN/m³",1]]:
        [["junction","Anschlussnachweis · gleiche vier Anschlüsse in Grundrichtung"],...joints])];
    case "pair":return [assembly,["area","Wirksame Trennfläche · m²",1],["detail","Teilflächen, Winkel und Anschlüsse"],paths,directions,verify,proof];
    case "diagonal":return [["pathways","Normierte Flankenbeiträge Dn,f,w · dB"],["detail","Belegte gemeinsame Anschlüsse"],directions,verify,proof];
    case "vertical":return [["situation","Situation",{direct:"Übereinander · massive Wohnungstrenndecke",other:"Versatz oder Sonderfall"}],
      ["detail","Decke, Unterdecke und flankierende Massen"],paths,...impact,
      item.upward?["support","Massivbau · Tragwerk",{walls:"Tragende Wände · KT 10 dB",frame:"Skelettbau · KT 20 dB"}]:["flank","Korrektur K · dB",1],
      ["permanent","Aufbau ist dauerhaft und anrechenbar","check"],["bridge","Randanschluss und Schallbrücken geprüft","check"],verify,proof];
    case "flight":return [["situation","Anregung",{stairs:"Treppenlauf",landing:"Podest",external:"Außenfläche",side:"Nebenrichtung"}],
      locationField,["technical","Belegte Prognose L′n,w vor Zuschlag · dB",1],["detail","Anschluss, Entkopplung und Nebenwege"],
      ["impactLimit","Individuelle Obergrenze · dB",1],["rule","Regel für Außenfläche oder Nebenrichtung"],verify,proof];
    case "door":return [["situation","Zugang vom gemeinsamen Flur",{lobby:"Geschlossener Vorflur",direct:"Direkt zum Aufenthaltsraum"}],
      ["door","Betriebsfertige Tür Rw · dB",1],["solid","Wand direkt Rw · dB",1],["leaf","Wand mit Flanken R′w · dB",1],
      ["detail","Dichtungen, Wandbreite und Einbaufuge"],verify,proof];
    case "site":return [["zone","Gebiet",{wa:"Allgemeines Wohngebiet",other:"Andere Gebietsart"}],
      ["sourceType","Quelle",{traffic:"Verkehr",trade:"Gewerbe"}],locationField,...times,["note","Festsetzungen und Abwägung"],proof];
    case "envelope":return [["mode","Bezugspegel",{la:"Fertiger Gesamtpegel La",street:"Einzelne Straße · Tag und Nacht"}],
      locationField,["outside","La · dB(A)",1],...times,["sleep","Schlafnutzung berücksichtigen","check"],
      ["solid","Außenwand Rw · dB",1],["glass","Fenster und Türen Rw · dB",1],["roof","Dach Rw · dB",1],
      ["inlet","Lüfter gesamt Dn,e,w · dB",1],["additional","Weitere auf die Hülle bezogene Wege · dB"],
      ["detail","Pegelverteilung, Dach, Fugen und Nebenwege"],["required","Weitere Nachweispflicht nach BayTB","check"],...report,verify,proof];
    case "plant":return [["sourceType","Anlage",{water:"Wasserinstallation",vent:"Eigene Lüftung",plant:"Sonstige fremde Anlage",
      tradeDay:"Gewerbe · Tag",tradeNight:"Gewerbe · Nacht"}],["scenario","Quelle und Betriebszustand"],
      ["detail","Übertragungswege, Einbau und Mängel"],["technical","LAF,max,n oder gewerblicher Lr · dB(A)",1],
      ["peak","Spitze bei Gewerbe · dB(A)",1],["fixed","Lüftung nicht beeinflussbar","check"],
      ["decoupled","Entkopplung und Schallbrücken geprüft","check"],["inspection","Teilabnahme vor Verschließen erfolgt","check"],
      ["installer","Ausführende und Bauleitung"],["inspectionDate","Datum der Teilabnahme","date"],
      ["measured","Messung für diesen Raum belegt","check"],...report,proof];
    case "hall":return [["application","Nutzung nach DIN 18041",{skip:"Nicht anwendbar",A1:"A1 · Musik",A2:"A2 · Sprache",
      A3:"A3 · Kommunikation",A3i:"A3 · Sonderbereich bis 5.000 m³",A4:"A4 · Inklusion",A5:"A5 · Sport",
      B1:"B1",B2:"B2",B3:"B3",B4:"B4",B5:"B5"}],["justification","Begründung und Nutzung"],
      ["bandWall","Wände · α"],["bandCeiling","Decke · α"],["bandFloor","Boden · α"],["surface","Öffnungen abweichend vom CAD · m²",1],
      ["bandOpening","Öffnungen · α"],["objects","Einrichtung · m²"],["objectVolume","Objektvolumen · m³",1],
      ["people","Regelbelegung · Personen",1],["occupancy","Besetzung · % (Vorgabe 80)",1],["audience","Personen · m² je Person"],
      ["damping","Luftdämpfung m · 1/m"],["speed","Schallgeschwindigkeit · m/s (Vorgabe 345,6)",1],
      ["documented","Streuung und Diffusfeld geprüft","check"],verify,proof];
  }
}

const extraFields=[["excluded","Fachlich ausgeschlossen","check"],["justification","Begründung des Ausschlusses"]];
const confirmField=["confirmed","Zuordnung, Belege und Geltungsbereich geprüft","check"];
function available(group,item,values){
  const derived=item.derived||{};
  return fields(group,item).filter(([k])=>{
    if(group==="type"&&(["shared","system","junction"].includes(k)||/^[0-3]/.test(k)))return false;
    if(k in values)return true;
    if(k in derived&&!["support","situation","flank","impactDelta","door","glass"].includes(k))return false;
    if(group==="type"){
      if(k==="stiffness"&&values.insulation||k==="insulationMm"&&!values.insulation)return false;
      if(["screedMass","insulation","insulationMm","stiffness"].includes(k)&&(!values.floating||values.impactDelta!=null))return false;
      if(k==="mass"&&item.rigid)return false;
      if((k==="construction"&&item.construction)||(k==="density"&&(item.mass||item.material))||
         (k==="rw"&&item.rw!=null)||(k==="bare"&&item.bare!=null))return false;
      if(item.material&&k==="product"&&item.rw!=null)return false;
    }
    if(group==="room"&&(k==="use"&&item.cadUse||k==="unit"&&item.cadUnit))return false;
    if(group==="hall"&&k==="surface")return false;
    if(group==="pair"&&item.simple&&k==="area")return false;
    if(group==="vertical"&&k==="impactDelta"&&item.sharedDelta)return false;
    return true;
  });
}

export function variableSheet({desk,panel,node,button,fmt,scope,edit,canEdit,analysis,changes,model,state,command,additional,rows}){
  const actions=node("div",null,"so-side");
  const active=desk.contains(document.activeElement)?document.activeElement:null;
  const items=analysis.index.items,all=Object.entries(items),note=t=>node("small",t);
  const sheet=node("article"),form=node("fieldset");
  const refresh=()=>variableSheet({desk,panel,node,button,fmt,scope,edit,canEdit,analysis,changes,model,state,command,additional,rows});
  header(sheet,node,scope,"variables");
  sheet.append(node("h2","Variablen"),note("Projektvorgaben und ergänzende Belege für die Vorberechnung"));
  const summary=node("div",null,"so-overview");
  const rooms=all.filter(([k])=>k.startsWith("room:"));
  const builds=all.filter(([k])=>k.startsWith("type:"));
  for(const [label,value] of [["Bauweise",items.profile?.methods?.join(" / ")||"Zuordnung fehlt"],
    ["Nutzung aus CAD",rooms.filter(([,v])=>v.cadUse).length+" / "+rooms.length],
    ["Aufbauten",builds.length+" Typen"]]){
    const cell=node("div");cell.append(note(label),node("strong",value));summary.append(cell);
  }
  sheet.append(summary,form);
  form.disabled=!canEdit;
  function input(id,[key,title,kind]){
    const label=node("label",title),options=typeof kind==="object",el=node(options?"select":"input");
    el.name=key;el.dataset.binding=id;
    if(options){
      el.add(new Option(key==="system"?"Produkt nicht festgelegt":"Bitte auswählen",""));
      for(const [k,t] of Object.entries(kind))el.add(new Option(t,k));
    }else if(kind==="check"){
      el.type="checkbox";label.className="so-check";el.checked=!!changes[id]?.[key];label.prepend(el);
    }else if(kind===1){
      el.type="number";el.step="any";el.inputMode="decimal";
    }else{el.type=kind||"text";el.maxLength=650}
    if(kind!=="check"){el.value=changes[id]?.[key]??(key==="kind"?items.profile.cadKind:"")??"";label.append(el)}
    el.oninput=()=>{
      if(el.validity.badInput)return;
      edit(id,key,kind==="check"?el.checked:el.value===""?undefined:kind===1?el.valueAsNumber:el.value);
      if(key!=="confirmed")for(const e of form.querySelectorAll('[name="confirmed"]'))if(e.dataset.binding===id)e.checked=false;
    };
    return label;
  }
  function grid(id,defs){
    const g=node("div",null,"so-fields");
    for(const d of defs)g.append(input(id,d));
    return g;
  }
  const alert=(id,item)=>{
    const v=changes[id];
    if(v&&!item.carried&&(v.model!==model||item.stamp!==v.stamp))
      form.append(node("p","Älterer Stand · Zuordnung vor Bestätigung prüfen.","so-warning"));
  };
  form.append(node("h3","Projekt und Schutzziele"));
  alert("profile",items.profile);
  const fromCAD=items.profile.cadKind&&(!changes.profile?.kind||items.profile.cadKind===changes.profile.kind);
  if(fromCAD)form.append(note("Gebäudefall aus CAD · Mehrfamilienhaus"));
  form.append(grid("profile",[...fields("profile",items.profile).filter(([k])=>k!=="kind"||!fromCAD),
    ["includeInternal","Vertragliche Prüfung innerhalb der Wohnungen","check"],
    ["acceptRooms","CAD-Nutzungen und Einheiten je Geschoss geprüft","check"]]));
  const assumptions=node("details",null,"so-extras");
  assumptions.open=!!state.components;
  assumptions.ontoggle=()=>{if(assumptions.isConnected)state.components=assumptions.open};
  assumptions.append(node("summary","Gemeinsame Anschlüsse, Öffnungen und Anlagen"),
    note("Nur bei übereinstimmender Ausführung. Einzelbelege haben Vorrang. Prüfwerte und Produktbereiche sind keine Einbauwerte."));
  const shared=[["ceiling","Unterdecke im Empfangsraum",{none:"Ohne Unterdecke",delta10:"Unterdecke mit ΔRw ≥ 10 dB",other:"Sonderfall"}],
    ["rigid","Starre Anbindung und massive Flanken ohne Bekleidung geprüft","check"]];
  for(const [kind,title] of [["unit","Wohnungseingang"],["window","Fenster"],["flight","Treppenanschluss"],["plant","Anlage"]]){
    const options=(items.profile.components||[]).filter(o=>o.kind===kind);
    if(options.length)shared.push([kind+"System",title,Object.fromEntries(options.map(o=>[o.id,o.name]))]);
    if(kind==="unit"||kind==="window")shared.push([kind+"Rw",title+" · belegtes Rw in dB",1]);
  }
  shared.push(["componentsSource","Beleg und Geltungsbereich für Tür- und Fensterwerte"]);
  assumptions.append(grid("profile",shared));
  for(const o of items.profile.components||[]){
    if(changes.profile?.[o.kind+"System"]===o.id)
      assumptions.append(note([o.name,o.testRw?"Rw,P "+o.testRw+" dB":o.inlet?"Dn,e,w "+o.inlet+" dB":"",o.conditions].filter(Boolean).join(" · ")));
  }
  form.append(assumptions,grid("profile",[confirmField]));
  const stats=analysis.sheets?.overview?.tables?.find(t=>t.title==="Rechenfortschritt");
  if(stats)form.append(node("h3","Rechenfortschritt"),...stats.rows.map(r=>note(r.cells.join(" · "))));
  const unresolved=builds.filter(([,v])=>v.slab&&v.impactDelta==null&&changes["type:"+v.stamp]?.impactDelta==null);
  if(unresolved.length)form.append(note("Fußbodenaufbauten ergänzen unter Fachbelege › Bauteilaufbauten. Je Typ genügt ein belegtes ΔLw oder der Estrichaufbau."));
  const choices=builds.filter(([,v])=>v.options?.length&&!v.fromCAD&&!v.issue?.includes("CAD-Wand"));
  if(choices.length){
    form.append(node("h3","Produkte aus der Library"),note("Einmal je CAD-Aufbau zuordnen. Dicke, Rohdichteklasse und Schalldämmung folgen aus dem gewählten System."));
    for(const [id,v] of choices){
      const options=Object.fromEntries(v.options.map(o=>[o.id,o.name]));
      alert(id,v);
      const elem=input(id,["system",v.title,options]),pair=node("div",null,"so-fields");
      if(v.proposal)elem.querySelector("select").options[0].textContent="Vorschlag · "+v.proposal.name;
      pair.append(elem);
      if(changes[id]?.system)pair.append(input(id,["confirmed","Ausführung für diesen Aufbau bestätigt","check"]));
      else pair.append(note(v.options.map(o=>o.name+" · "+o.conditions).join(" / ")));
      form.append(pair);
      if(v.system)form.append(note("RDK "+v.system.rdk+" · Rw "+fmt(v.system.rw_db)+" dB · "+v.system.conditions));
      if(v.issues.some(t=>t.includes("Library")))form.append(note(v.issues.join(" · ")));
    }
  }
  const missingRooms=rooms.filter(([k,v])=>!v.cadUse||!v.cadUnit&&!v.access||changes[k]);
  const extra=node("details",null,"so-extras");
  extra.open=!!state.open;extra.ontoggle=()=>{if(extra.isConnected)state.open=extra.open};
  extra.append(node("summary","Ergänzende Fachbelege"+(missingRooms.length?" · "+missingRooms.length+" Raumzuordnungen":"")));
  const group=node("select"),picker=node("select"),area=node("div",null,"so-fields");
  group.setAttribute("aria-label","Fachbereich");picker.setAttribute("aria-label","Position");
  group.add(new Option("Fachbereich wählen",""));
  const map=new Map();
  for(const [key,name] of Object.entries({...groups,book:"Luftschall · Anschlussbelege"})){
    if(key==="profile")continue;
    const entries=key==="room"?missingRooms:key==="book"?rows.filter(r=>!r.c.missing.length||changes[r.c.id])
      .map(r=>[r.c.id,{title:r.title,stamp:r.c.stamp,case:r.c}]):all.filter(([id])=>id.startsWith(key+":"));
    if(entries.length){map.set(key,entries);group.add(new Option(name,key))}
  }
  group.value=map.has(state.group)?state.group:"";
  const entries=map.get(group.value)||[];
  for(const [id,v] of entries)picker.add(new Option(v.title,id));
  if(entries.some(([id])=>id===state.id))picker.value=state.id;
  group.onchange=()=>{state.group=group.value;state.id=null;state.open=true;refresh()};
  picker.onchange=()=>{state.id=picker.value;state.open=true;refresh()};
  extra.append(note("Nur bei zusätzlichen Nachweisen. Die Werte eines Aufbaus gelten für alle zugehörigen Bauteile."),group);
  if(picker.value){
    const id=picker.value,g=group.value,item=entries.find(([k])=>k===id)[1],v=changes[id]||{};
    const wall=analysis.results[id];
    let defs;
    if(g==="book"){
      const w=rows.find(r=>r.c.id===id);
      const wid="wall:"+w.f.walls[w.c.wall].id;
      if(wall.direct==null||changes[wid])area.append(input(wid,["rw","Rw Trennwand · dB",1]),input(wid,proof));
      defs=[["junction","Anschlussdetail"],proof,["additional","Zusatzwege · dB"],["improvement","ΔR direkt · dB",1],
        ["target","Vertragsziel · dB",1],["uncertainty","Abschlag · dB",1],["rule","Vorgabe und Quelle"],
        ...joints.filter(([key])=>v[key]!=null||wall.derived?.[key]==null&&wall.inputs?.[key]==null)];
    }else{
      defs=available(g,item,v);
      if(!["type","room","hall"].includes(g))defs.push(...extraFields);
    }
    extra.append(picker);
    if(v.model&&v.model!==model&&!item.carried)extra.append(node("p","Älterer Beleg · Zuordnung prüfen.","so-warning"));
    if(g==="type"&&item.slab){
      for(const line of item.lines.filter(t=>/Estrich|Steifigkeit|ΔLw|Fußboden|Dämmung|Schichtsumme/.test(t)))extra.append(note(line));
    }
    if(g==="hall")extra.append(note("Je Reihe sechs Werte von 125 bis 4.000 Hz, mit Leerzeichen getrennt."));
    if(g==="type"&&!item.slab){
      const simple=rows.filter(r=>"type:"+r.f.walls[r.c.wall].assembly===id&&!r.c.missing.length);
      if(simple.length){
        extra.append(note("Nur bei identischen Anschlüssen und gleicher Orientierung belegen. Die Angaben gelten für "+simple.length+" einfache Kontakte."));
        defs.push(["junction","Beleg der Stoßstellen"],...joints.filter(([key])=>simple.some(r=>analysis.results[r.c.id]?.derived?.[key]==null)));
      }
    }
    if(item.parent&&g!=="hall")actions.append(button("Weiterer Fall",()=>{
      state.id=additional(item);state.open=true;
    }));
    if(g==="plant")actions.append(button("Projekt-QS abrufen",async()=>{
      try{
        const {records}=await command("schallqs",{});
        if(!extra.isConnected)return;
        if(!records.length)extra.append(note("Keine zuordenbaren Einträge."));
        for(const row of records){
          const ref=[row.key,row.sequence,row.title,row.scope,"V"+row.revision,row.status].join(" · ");
          actions.append(button(ref,()=>edit(id,"quality",ref.slice(0,650))));
        }
      }catch(e){extra.append(note(e.message))}
    }));
    if(defs.length){
      for(const d of defs)area.append(input(id,d));
      if(g!=="type"||!changes[id]?.system||item.fromCAD)area.append(input(id,confirmField));
      extra.append(area);
    }else extra.append(note("Für diese Position sind keine weiteren Fachwerte erforderlich."));
  }
  form.append(extra);
  const status=node("section",null,"so-output");
  status.style.setProperty("--status",tones[items.profile.status]);
  status.append(node("strong",items.profile.issues.length?"Projektprofil noch unvollständig":"Projektprofil hinterlegt"),
    note("CAD "+model?.split("|")[0]+" · Library "+(analysis.catalog||"nicht verfügbar")));
  sheet.append(status);desk.replaceChildren(sheet);
  panel.replaceChildren(node("strong","Datenquellen"),note("Geometrie und Räume aus VECTOPLAN CAD"),note("Materialien und Kennwerte aus VECTOPLAN Library"),actions);
  if(active?.name){
    const next=[...form.elements].find(e=>e.name===active.name&&e.dataset.binding===active.dataset.binding);
    next?.focus({preventScroll:true});
    if(next?.type==="text")next.setSelectionRange(active.selectionStart,active.selectionEnd);
  }
}
