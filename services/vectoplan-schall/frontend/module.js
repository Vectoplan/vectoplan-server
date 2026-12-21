import {mount} from "./sound-view.js?v=__PLANNING_VERSION__";
// Keep the independent, documented comparison for previous single-position records.
export default {
  id:"schall",version:1,hideSite:true,mount:ctx=>ctx.scope.book && ctx.host.floorPoint ? mount(ctx) : undefined,title:"Schall",calculate:"Werte vergleichen",tabs:["Raumpaar","Ergebnis"],
  defaults() { return {}; },
  groups() {
    return [{note:"Luftschall zwischen zwei Räumen. Nur dokumentierte Werte derselben Kenngröße vergleichen.",
      fields:[["source","Senderaum","text"],["receiver","Empfangsraum","text"],["document","Quelle","text"],
        ["target","R′w Soll","dB"],["actual","R′w belegt","dB"]]}];
  },
  local(f) {
    if (f.source.trim()===f.receiver.trim()) throw new Error("Unterschiedliche Räume auswählen.");
    return {delta:f.actual-f.target};
  },
  result({delta}) {
    return {tone:delta<0?"fail":"info",title:delta<0?"Zielwert unterschritten":"Zielwert erreicht",
      headline:"Differenz "+delta.toLocaleString("de-DE")+" dB",
      note:"Vergleich der eingegebenen Werte. Akustische Berechnung und Nachweis offen.",rows:[]};
  }
};
