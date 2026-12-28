# Chat 00 · Prüfplan für den gemeinsamen Systemstand

**Übergabe vom 25. Dezember 2026** · [Systemstand](CHAT_00_SYSTEMSTAND.md) · [Variablen](CHAT_00_VARIABLEN.md) · [Modellieren 04](../services/vectoplan-cad/docs/04_MODELLIEREN.md)

> **Nachtrag 00.01** · Die unten dokumentierten Abweichungen sind Ausgangsbefunde der Übergabe. Den neuen Stand für Generatoren, Leser, Konfiguration und Prüfungen beschreibt [00.01 · Reproduzierbarer Integrationsstand](00_01_INTEGRATION.md).

Der Plan beschreibt die nächste Integrationsrunde. Die tatsächlich durchgeführten Prüfungen und ihre Grenzen stehen im [Systemstand](CHAT_00_SYSTEMSTAND.md#1-entscheidungslage). Die folgenden Sollwerte und Testaufträge allein sind kein Ausführungsprotokoll.

## 1. Ausgangslage festhalten

1. Für Server und jedes beteiligte Teilprojekt Commit, lokale Abweichungen, neue Dateien und Image-ID festhalten. Darauf achten, dass neu erstellte Skripte und Testdaten in einem zweiten Checkout vorhanden wären. Erst quellenübergreifend abgestimmte Stände gemeinsam bauen.
2. Projektname, Startweg, Netzwerk, verwendete Compose-Dateien, öffentliche Adressen und interne Zielnamen dokumentieren. Mit der [Variablentabelle](CHAT_00_VARIABLEN.csv) vom Ziel zur Eingabe, dann über die [Leser](CHAT_00_LESER.csv) in den Code gehen. Keine Rohwerte vertraulicher Konfigurationen in Protokolle übernehmen.
3. Ein getrenntes Testprojekt mit zwei berechtigten Rollen und ein zweites Projekt als Gegenprobe verwenden. Unterschiedliche App-, Core- und Weltkennungen wählen. Vor vorhandenen Bestandsdaten ein separates Testmodell bevorzugen. Keine Datenbank- oder Volume-Löschung für den Test.
4. Eine kleine Referenzzeichnung und einen größeren Lastfall vorbereiten. Im kleinen Fall Erdgeschoss, Obergeschoss, verschobenen Ursprung, Wand mit Öffnung, Würfel, freie Fläche und drei gekoppelte Elemente verwenden. Ein bekanntes Material mit überprüfbarer Einheit und eine manuelle LV-Zuordnung dokumentieren.
5. Als Nachweis je Schritt Testfall, Uhrzeit, Version, Rolle, Ausgangsrevision, Aktion, erwartete und beobachtete Werte, Ergebnisrevision und Link zum bereinigten Protokoll festhalten. Getrennte Ergebnisse für **bestanden**, **abweichend**, **blockiert** und **offen** verwenden.

## 2. Statische Abgleiche vor gemeinsamen Builds

Aus dem Server-Root mit Python 3.12 und Node. Für den Solarexport werden zusätzlich die passenden Editor-Abhängigkeiten benötigt. Für die Automatic-Plan-Abgleiche die [Abhängigkeiten des Dienstes](../services/vectoplan-automatic-plan/requirements.txt) verwenden. Der Fassadenabgleich benötigt die passende Shapely-Version. Jeder Aufruf hat einen eigenen Rückgabecode. In PowerShell nach einem Fehler den Rückgabecode des betreffenden Befehls festhalten, da der nächste erfolgreiche Prozess ihn überschreiben kann.

```powershell
git status --short
git submodule status
docker compose config --quiet
docker compose config --services
docker compose ps -a
python -B -m unittest discover -s tests -v
python -B scripts/sync_planning.py --check
python -B scripts/sync_project_files.py --check
python -B scripts/sync_activity.py --check
python -B services/vectoplan-cad/tools/sync_project_scene.py --check
python -B services/vectoplan-cad/tools/sync_editor_stairs.py --check
python -B services/vectoplan-cad/tools/sync_editor_viewport.py --check
node services/vectoplan-cad/tools/sync_editor_solar.mjs --check
python -B services/vectoplan-automatic-plan/tools/sync_clients.py --check
python -B services/vectoplan-automatic-plan/tools/sync_facade.py --check
python -B -X utf8 services/vectoplan-automatic-plan/tools/build_floor_catalog.py --check
python -B -X utf8 services/vectoplan-automatic-plan/tools/build_furnishing_matrix.py --check
```

| Fall | Vorgehen | Erwartung |
|---|---|---|
| S01 · Startkonfiguration | Dienstliste mit der Tabelle im Systemstand vergleichen. Abweichenden Projekt- oder Dateinamen klären. | Kein fehlender Pflichtwert, öffentliche und interne Adressen nachvollziehbar. |
| S02 · Planungsdateien | Quelle `vectoplan-app/static/planning/assets.html` und CAD-Ziel `templates/cad/planning_assets.html` vergleichen. | Nach Abstimmung identische Generierung. Aktuell `parts7` im Ziel und `cadviews1` im Soll für `studio.css`. |
| S03 · Editor-Profile | CAD-Reader und aus ihm erzeugtes `cad_profiles.ts` für senkrechte Fläche und `array_member` vergleichen. | Gemeinsame Leseregel, auflösbare Symbole, erfolgreicher Editor-Check und verlustfreier Rückweg. Beim Solltext aktuell zweimal `TS2304` für `root`. |
| S04 · Ableitungen | Übrige neun Prüfungen unabhängig auswerten. | Projektdateien, Aktivitätsadapter, Treppe, Viewport, PV, gemeinsame Browserdateien, Fassade, Katalog und Ausstattungsmatrix passend. Bei Abweichung die Quelle prüfen. |
| S05 · Reproduzierbarkeit | Nach abgestimmter Korrektur aus einer zweiten sauberen Arbeitskopie wiederholen. | Kein fehlender Bestandteil aus lokalen, bisher unversionierten Dateien. Keine nachträgliche Handänderung an generierten Kopien. |

Die Prüfoption `--check` belässt die Ziele im vorhandenen Zustand. Der Aufruf ohne diese Option kann Dateien in **anderen Submodulen** schreiben. In der Zusammenführung zuerst zuständige Quellen festlegen, erwartete Ziele sichern und den resultierenden Diff vollständig prüfen.

## 3. Lokale Testreihen

### CAD und Editor

```powershell
Push-Location services/vectoplan-cad
try {
    python -B -m pytest -p no:cacheprovider -q tests
    $suites = (Get-ChildItem -LiteralPath tests -Filter '*.test.cjs').FullName
    node --test $suites
    python -B tools/studio_smoke.py http://127.0.0.1:5104
} finally {
    Pop-Location
}
```

Für den Browserlauf einen lokalen Musterbetrieb, Playwright und Chromium verwenden. Der Browserlauf umfasst zusätzliche Fälle über die elf Modellierfunktionen hinaus. Python-Tests brauchen die CAD-Bibliotheken einschließlich des Geometriepakets. Die bisherigen 211 und 329 sind Vergleichswerte des dokumentierten Stands. Bei zusätzlichen Tests zählt der konkrete Bericht.

Im Editor mit den zum Arbeitsstand passenden Abhängigkeiten prüfen. Die folgenden Skripte sind in [package.json](../services/vectoplan-editor/package.json) angegeben. Abhängig vom Skript entstehen lokale Testartefakte.

```powershell
Push-Location services/vectoplan-editor
try {
    npm run typecheck
    npm run test:cad-conversion-scene
    npm run test:world-edit-systems
    npm run test:cad-parcel-grid
    npm run check
} finally {
    Pop-Location
}
```

### Direkter Vergleich der Entwurfsleser zu M06 und M07

Im Verzeichnis `services/vectoplan-cad` in PowerShell ausführen. Voraussetzung sind Node und die zum Editor gehörenden TypeScript-Abhängigkeiten. Der Vergleich nutzt den lokalen Quellstand und benötigt keinen laufenden Dienst. Der getestete Editor-Reader ist in diesem Stand eine eigenständige Datei. Falls der Generator später externe Imports erhält, den Reader über den dann vorgesehenen Editor-Build laden.

```powershell
@'
const ts = require("../vectoplan-editor/node_modules/typescript");
const fs = require("node:fs");
const M = require("./static/cad/js/studio_mesh.js");
const D = require("./static/cad/js/studio_design.js");
const A = require("./static/cad/js/model_array.js");
const path = "../vectoplan-editor/src/frontend/scene/cad_profiles.ts";
const source = fs.readFileSync(path, "utf8");
const out = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}
}).outputText;
const E = {};
require("node:vm").runInNewContext(out, {exports: E});
const body = {...D.defaults, center_mm:[0,0], height_mm:2000, preview_base_mm:0};
const area = {...body, role:"area", mesh_mm:{
  vertices:[[0,0,0],[2000,0,0],[2000,2000,0],[0,2000,0]], faces:[[0,1,2,3]]
}};
const ring = [[-1,-1],[1,-1],[1,1],[-1,1]];
const levels = [0,320].map(y => ring.map(([i,j]) => [i*100,y,j*1925]));
const src = A.source(M.fromLevels(levels),2690);
const s = {...A.defaults(src),master:src.size.slice(),separate:{},op:"radial",count:4};
const radial = A.build([src],s).members.map(({result,frame,index}) => ({
  ...body,height_mm:320,preview_base_mm:2690,
  mesh_mm:M.map(result,p => M.sub(p,[0,2690,0])),
  array_member:{group:"design_beam0",frame,index,linked:true,
    ...(!index ? {layout:A.layout(s)} : {})}
}));
for (const [name,mod] of [["CAD",D],["Editor",E]]) {
  for (const [kind,bodies] of [["body",[body]],["area",[area]],["radial",radial]]) {
    try {
      const data = {format:"vectoplan-cad-pattern/1",unit:"mm",bodies};
      const items = mod.readPattern(JSON.parse(JSON.stringify(data)),true);
      console.log(name,kind,items.length,items.filter(p => p.array_member).length);
    } catch (e) {
      console.log(name,kind,"Lesefehler",e.message);
    }
  }
}
'@ | node
```

Die beiden Zahlen nennen die Anzahl gelesener Objekte und die Zahl der enthaltenen `array_member`-Felder. Beide Leser sollen für `body` und `area` je `1 0` sowie für `radial` jeweils `4 4` liefern. Beim dokumentierten Editor-Stand ergibt `area` einen Lesefehler und `radial` den Wert `4 0`. Der Vergleich zeigt das Ergebnis an und setzt bei abweichenden Werten keinen automatischen Fehlercode. Die Typprüfung des Generatorergebnisses und der spätere Projektversuch sind weitere Prüfungen.

### Dienstübergreifende Prüfprogramme

Diese Skripte starten eigene lokale Testprozesse mit synthetischen Daten und benötigen die Python-Abhängigkeiten mehrerer Dienste. In einer getrennten Testumgebung aus dem Server-Root ausführen. In dieser Dokumentationsrunde wurden sie als Testquellen gelesen. Es liegt kein neuer Ausführungsnachweis vor.

```powershell
python -B scripts/test_model_quantities.py
python -B scripts/test_project_files.py
python -B scripts/test_project_mail.py
python -B scripts/test_qs.py
```

| Skript | Konkreter Prüfwert aus dem vorhandenen Test |
|---|---|
| [Modellmengen](../scripts/test_model_quantities.py) | Synthetische Wand mit Öffnung, 27 m² und 6,48 m³. Beim dort definierten Kalkulationsfall 1.960,20 Gesamtbetrag und 72,60 Einheitspreis. Preisfreie GAEB-Ausgabe getrennt kontrollieren. |
| [Projektdateien](../scripts/test_project_files.py) | CAD-Entwurf und Modell in Version 2, Mesh in Version 1, ursprünglicher Modellinhalt weiterhin abrufbar. Plan, CAD-Bridge, LV, GAEB und PDF im vorgesehenen Zusammenhang. |
| [Projektpost](../scripts/test_project_mail.py) | Synthetische EML wieder lesbar, richtige Projektzuordnung und Kategorie. Fachsequenz und Dateiversion getrennt prüfen. |
| [QS](../scripts/test_qs.py) | Testbedarf 77,5, keine Preisweitergabe im Bedarf. Ohne Bearbeitungsrecht 403, veralteter Stand und doppelter Antrag 409. Zweites Projekt ohne Zugriff auf fremde Vorgänge. |

## 4. Betrieb und Rechte im echten Testverbund

Für den gemeinsamen Durchlauf die vorgesehenen Startwege aus dem [Server-README](../README.md) verwenden. Externe Netze und ggf. BigData-Geo zuerst prüfen. Jobs nach ihrer Aufgabe bewerten. Eine erfolgreich beendete Initialisierung darf nicht mit einem abgebrochenen Dauerprozess verwechselt werden. Für die Funktionsprüfung muss der betroffene Dienst aus seinem tatsächlichen Aufrufer erreichbar sein.

| Fall | Aktion | Erwartung und Beleg |
|---|---|---|
| B01 · Laufzeit | Compose-Status, Healthchecks, DB-Bereitschaft, Initialisierungen, Worker und Reconciliation kontrollieren. | Für jeden benötigten Dienst Name, Image, Status und Ergebnis eines fachlichen Aufrufs. Startup-Fehler und ausgelassene Stacks ausdrücklich kennzeichnen. |
| B02 · Öffentliche und interne Route | App im Browser, CAD über die App, Material über CAD, Varianten über beide Clients öffnen. Den Versionsparameter und Inhalt von `automatic_plan.js` gegen die abgestimmte Quelle prüfen. | Auflösbare öffentliche Adressen, Docker-DNS im internen Netz, passende Browser-Origin. Ausgelieferte Skripte einschließlich der Einstellungen für Personenströme aktuell. Herkunft der Daten auch bei Ersatzkatalog verifizieren. |
| B03 · Leserecht | Projekt mit Leserecht öffnen und gespeicherten Stand abrufen. Geschützten Schreibversuch als Gegenprobe ausführen. | Leseweg verfügbar, schreibender Modellzugriff abgewiesen. Keine neue Revision und keine Datei. |
| B04 · Schreibrecht | Dasselbe Projekt über die App mit Bearbeitungsrecht öffnen und einmal speichern. | Das richtige Core-Projekt erhält den bestätigten Stand. Die zugehörige Datei landet nur im berechtigten öffentlichen Projekt. |
| B05 · Zugang abgelaufen | Abgelaufenen Testzugang und danach über die App erneuerten Zugang vergleichen. | Vor Erneuerung geschützter Modellzugriff abgewiesen. Eigene ausstehende Änderung bleibt nachvollziehbar. |
| B06 · Projektwechsel | Zwischen zwei Testprojekten wechseln. Auch einen noch laufenden Rechenauftrag einbeziehen. | Keine fremde Auswahl, kein alter Variantenstand und kein Zugriff auf Unterlagen des jeweils anderen Projekts. |
| B07 · Fremdsystem | Externe Karte, Wiki und Render-Worker in der dafür vorgesehenen Testumgebung einzeln prüfen. | Erreichbarkeit, Berechtigung und tatsächliche Antwort je Strecke dokumentiert. Ein fehlender optionaler Dienst erzeugt keinen vorgetäuschten Erfolg. |

## 5. Durchgängiger Modellversuch

**Vorbefund zu M06 und M07.** Der direkte Vergleich der Reader hat die Abweichungen bereits bestätigt. [Eingabe und Ergebnis](CHAT_00_SYSTEMSTAND.md#6-synchronisation-der-getrennten-docker-builds) für die senkrechte Fläche und vier radiale Träger zuerst wiederholen. Darauf aufbauend die folgenden Fälle einschließlich der Speicherung in beiden Clients prüfen.

| Fall | Handlung | Erwartetes Ergebnis |
|---|---|---|
| M01 · Referenz | Würfel mit 2 m Kantenlänge laden, prüfen, Deckfläche entfernen. | Vorher 24 m² und 8 m³. Danach 20 m², vier offene Kanten und kein freigegebenes Volumen. |
| M02 · Abbruch | Reparatur vorschauen, vorher vergleichen, abbrechen. | Keine Änderung der Körperzahl oder gespeicherten Revision allein durch die Vorschau. Original bleibt offen. |
| M03 · Übernehmen | Reparieren, Undo, Redo und anschließend erneut öffnen. | Geschlossener Körper, 8 m³. Lokale Historie und dauerhafte Revision getrennt beobachten. |
| M04 · Paarvergleich | Zwei 2-m-Würfel um 3 m, 2 m und 1 m entlang X gegeneinander versetzen. | Lücke 1 m, dann Berührung ohne Volumen, zuletzt 4 m³ Schnitt. Bei `collision` ohne Schnitt leere Ergebnisliste. |
| M05 · Arbeitsrahmen | Mit verschobener Grundstückslage, gedrehter Nordrichtung und Obergeschoss an schräger Fläche arbeiten. | Kein zusätzlicher Versatz nach Speichern, Export oder Rückweg. [Bezugsebenen aus 03](../services/vectoplan-automatic-plan/docs/structure/SCHNITTSTELLEN_00.md) mit 4.300 mm Teilhöhe und 4.100 mm Gebäudehöhe vergleichen. |
| M06 · Vertikale Fläche | Einzelne senkrechte Fläche mit Rolle `area` in geeignetem Modell anlegen. Entwurf in Editor lesen, erlaubte Nachbaränderung speichern und in CAD erneut öffnen. | Fläche bleibt erhalten. Kein Fehler aufgrund des linienförmigen Fußabdrucks. Form, Bezug und ID identisch. |
| M07 · Anordnung | Drei gekoppelte Körper, eine unabhängige Kopie und ein Muster erstellen. Über den Editor zurückschreiben. | `array_member` im Entwurf konsistent. Die freie Kopie und der Musterimport übernehmen keine unbeabsichtigte Fremdkopplung. |
| M08 · Beziehungen | Dach mit Auflage, Glasfläche, gesperrte Gruppe und an ein Feature gebundenes Element prüfen. | Geschützte Elemente lassen sich nicht durch Reparatur entkoppeln. Nach zulässiger Netzänderung stimmen Glasflächen und Gruppenzugehörigkeit. |
| M09 · Konflikt | Zwei Clients öffnen dieselbe Revision. Ersten speichern, im zweiten einen abweichenden alten Stand einreichen. | `409` bei tatsächlicher Kollision der Schreibstände. Neuerer Stand bleibt erhalten. Lokale JSON-Sicherung und Neuladen geprüft. |
| M10 · Wiederholung | Identisches Modell mit identischer `changeId` und ursprünglicher Basis nach verloren gegangener Bestätigung erneut einreichen. | Bei unverändertem direktem Folgestand dieselbe bestätigte Revision. Keine zweite Dateiversion für eine identische Wiederholung erwarten und gesondert prüfen. |
| M11 · Unterbrechung | Im isolierten Test den Zugang zu Core unterbrechen, lokal ändern, dann Verbindung wiederherstellen. | Browserstatus erklärt den ausstehenden Stand. Erneute Übertragung oder Konflikt bleibt nachvollziehbar, kein stilles Überschreiben. |
| M12 · Bestehende Bedienung | Während einer laufenden Prüfung wechseln, anschließend Planen, Visualisieren, Statik, Energie, Schall und die separate Editor-Szene verwenden. | Prüfmarken und Tastaturbindung aufgeräumt. Vorhandene Befehle, Auswahl, Kamera, Geschoss, Darstellung und Fachfelder funktionieren im vorgesehenen Bereich. |
| M13 · Sichtbarkeit | Körper A nur über die Ansicht ausblenden. Körper B verschieben und speichern. Danach im zweiten Client erneut lesen. | A ist weiterhin im Entwurf und hat dieselbe ID. B hat die bestätigte Lage. Temporäres Verbergen hat keine Löschwirkung. |
| M14 · Schnelle Änderungen | Während der Übertragung einer ersten Änderung eine zweite vornehmen. Danach neu laden und beide Änderungen prüfen. | Der neuere Stand geht bei Bestätigung der ersten Anfrage nicht verloren. Die Zahl der lokalen Befehle kann von der Zahl der Revisionen abweichen. |

## 6. Fachliche Übergänge von 01 bis 05

| Fall | Eingabe und Weg | Abnahmekriterium |
|---|---|---|
| F01 · Grundriss | [Rechteckfall](../services/vectoplan-automatic-plan/tests/fixtures/rectangle.json) durch CAD- und Editor-Proxy senden. Danach Raumprogramm und Möbelplatzierung nach dem [Prüfplan von 01](../services/vectoplan-automatic-plan/docs/floorplans/PRUEFPLAN_00.md) getrennt prüfen. | Abmessungen, Innenräume, Öffnungen und Varianten stimmen. Lokalen Ursprung beim Einfügen einmal zurücksetzen. `programReport.stage`, `buildingRoutes.target` und `checksPending` auswerten. |
| F02 · District | [Brückenfall](../services/vectoplan-automatic-plan/tests/district/fixtures/bridge-garage.json) zuerst mit dem lokalen Kern prüfen. Gemeinsamen Variantenweg gesondert untersuchen. | Der heutige fehlende Dispatch ist zu dokumentieren. Nach Integration müssen Brückengeschoss, Durchfahrt, Teilflächen, Erschließung, Parkbezug und IDs in beiden Clients nach dem erneuten Öffnen vorhanden sein. |
| F03 · Tragwerk | [Prüfplan von 03](../services/vectoplan-automatic-plan/docs/structure/PRUEFPLAN_00.md), insbesondere unterschiedliche Ebeneneigentümer, Öffnungen, Varianten und Auflagerkonflikte. | Gleiche Eingabe und gleicher Katalog ergeben den gleichen Befund. Bewertungsauftrag und bestätigte Modellentscheidung getrennt nachweisbar. Keine automatische statische Freigabe. |
| F04 · Rückbearbeitung | Baukörper aus dem Fachkontext in CAD in einem zulässigen Schritt ändern. Unzulässigen Eingriff in geschützte Teile separat versuchen. | Änderungen bleiben zuordenbar. Abhängige Berechnungen werden erneuert oder als veraltet behandelt. Keine still verlorene ursprüngliche Bindung. |
| F05 · Fassade | [Fassadenübergabe](../services/vectoplan-automatic-plan/docs/facade/UEBERGABE_00.md) verwenden. Zwei Varianten vergleichen, eine bestätigen und im anderen Client lesen. | Nur die aktive Hülle zählt in der regulären Projektmenge. Struktur und unabhängige Gebäude bleiben erhalten. Referenz- und Mengenstand nach Produktwechsel vergleichen. |
| F06 · Überholte Antwort | Anfrage starten, danach Auswahl, Gebäude, Revision oder Raumprogramm verändern. | Frühere Antwort kann keinen neueren Stand überschreiben. Fehlende Zuordnung wird als offene Entscheidung behandelt. |
| F07 · Transportgrenzen | Für den Variantenproxy eine zu große Eingabe, unpassende Geometrie, parallele Aufträge und fehlenden Solver im Test simulieren. | `413`, fachliches `422`, Überlast `429` und fehlende Erreichbarkeit unterscheidbar. Keine Speicherung eines leeren Ersatzmodells. |

## 7. Vom Projekt zur Leistung und zurück

| Fall | Handlung | Abnahmekriterium |
|---|---|---|
| P01 · Welt | Wand und Öffnung über unterstützte Weltbefehle erzeugen, Projektion erneut abrufen. | Operation tatsächlich persistiert. Wand, Öffnung, Etage und Weltzuordnung in CAD und Editor nachvollziehbar. |
| P02 · Import | CAD-Bridge-Testmodell mit bekannter Einheit und Transformation über Converter und Core bereitstellen. | Richtige Größe, Position, Orientierung und Berechtigung. Importansicht und eigener Entwurf bleiben unterscheidbar. |
| P03 · Menge | Aktuellen Stand, identischen Stand und Änderung während der Abfrage testen. | Vollständige Zeilen und Hinweise, unveränderter ETag bzw. `304`, bei konkurrierender Änderung Abbruch und Wiederholung. Keine halbfertige Mengenübernahme. |
| P04 · LV | Position zuordnen, Preis manuell ändern, erneut aus CAD abgleichen und anschließend pausieren. | Richtige Einheit, Änderungen und Ausschlüsse erhalten, Pause respektiert. Baukosten und Honorar getrennt. Rücksprung zum richtigen CAD-Bauteil und Geschoss. |
| P05 · Datei | Modell speichern, erneut speichern, Vorversion öffnen, Datei umbenennen und weitere Version erzeugen. Danach Dateidienst-Ausfall in isoliertem Test prüfen. | Stabile Objektbindung. Core-Erfolg und Filecloud-Ergebnis einzeln bewertet. Keine zusätzlichen Veröffentlichungen durch Vorschauen oder Lesebefehle. |
| P06 · Fachplanung | Aufbauschichten und Geometrie ändern. Statikprüfung, Energieansicht und Schallheft erneut aufrufen. | Veraltete Angaben erkennbar. Gleicher bestätigter Modellbezug, keine Beispielwerte im Projekt, saubere Zuordnung von PDF und SAF. |
| P07 · QS und Mail | Materialbedarf, Freigabeantrag, Rollenwechsel, Ablagedokument und synthetische Projektpost prüfen. | Keine fremden Projektdaten oder vertraulichen Kosten im Bedarf. Richtige Version, Anhänge und Kategorie. Test ohne externen Mailversand. |
| P08 · Umgebung | Projekt mit Grundstück, Projekt ohne Grundstück und Muster vergleichen. | Korrekte Lage und Rücktransformation. Kartenkacheln und reine Umgebung nicht als Entwurfskörper oder Mengenbeitrag zählen. |
| P09 · Rendering | Berechtigten Testauftrag anlegen und über Worker bis zum Ergebnis verfolgen. Getrennt ohne Schreibberechtigung prüfen. | Auftrag, Worker-Verarbeitung, Materialzugriff und Ausgabe nachweisbar. Keine Auftragserstellung mit reinem Lesezugang. |
| P10 · Sprache und Bedienung | Zweite Sprache, Dezimalkomma und Punkt, kompakte Fenster, Zoom und Rückkehr in den deutschen Arbeitsbereich testen. | Maschinenlesbare IDs und Einheiten bleiben konsistent. Keine verstellten Maße, verdeckten Aktionen oder verloren gegangenen Eingaben. |

## 8. Last, Fehlerfall und Freigabe

Vom kleinen Modell über einen realistischen Entwurf bis zu großen Netzen schrittweise steigern. Für jede Stufe Körper, Punkte, Flächen, Dreiecke, Anfragengröße, Antwortgröße, Browser, Hardware, Speicher, Laufzeiten und parallele Nutzer festhalten. Kaltstart und Wiederholung getrennt messen. Timeout, fachliche Ablehnung, Speicherdruck und Verlust der 3D-Unterstützung getrennt bewerten. Akzeptable Laufzeiten anhand einer gemeinsamen Referenzumgebung festlegen. Es liegen hierfür noch keine belastbaren Grenzwerte aus der Übergabe vor.

**Vorgeschlagene Freigabereihenfolge**

1. Quellstand und Startkonfiguration reproduzierbar, gemeinsame Kopien abgeglichen, betroffene Builds und Tests erfolgreich.
2. Projekt- und Rollenwechsel, CAD-Schreiben, Editor-Rückweg, Konflikt und Wiederanlauf belegt. Keine unbemerkten Datenverluste und keine projektfremden Zugriffe.
3. Je freizugebendem Fachweg ein prüfbarer Referenzfall samt Negativfall. Fehlende Adapter bleiben ausdrücklich außerhalb einer bestätigten Freigabe.
4. Mengen, Ablage und abhängige Fachwerte stammen aus dem dokumentierten Stand. Abweichungen erhalten Zuständige, Auswirkungen und einen konkreten Wiederholungstest.
5. Bei Rücknahme zuerst neue Schreibvorgänge für den betroffenen Test beenden, Protokolle und ungesicherte Entwürfe erhalten. Die zusammengehörige vorherige Kombination aus Quellständen, Konfiguration und Images verwenden. Bei geändertem Datenschema vorher die Rückwärtsverträglichkeit prüfen. Keine pauschale Löschung von Projekt- oder Medienvolumes.

### Vorlage für das Ergebnisprotokoll

| Fall | Arbeitsstand / Image | Projektalias und Rolle | Startrevision | Aktion und Soll | Beobachtung / Endrevision | Nachweis ohne Geheimnisse | Status / Zuständig |
|---|---|---|---|---|---|---|---|
| M06 | offen | offen | offen | Senkrechte Fläche nach Editor-Rückweg erhalten | offen | offen | offen |
| M07 | offen | offen | offen | Anordnung nach erneutem Laden gekoppelt | offen | offen | offen |
| F02 | offen | offen | offen | Brückenfall in beiden Clients erhalten | offen | offen | offen |
| P05 | offen | offen | offen | Core-Stand und Dateiversion bestätigt | offen | offen | offen |

Die Beispielzeilen sind Platzhalter für die gemeinsame Ausführung. Prüffälle bei Bedarf ergänzen. Ein nicht erreichbarer Dienst ist ein dokumentierter Blocker des betreffenden Falls. Andere unabhängige Fälle können weiter geprüft werden.
