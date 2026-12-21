# Vectoplan: 2D-Authoring, Servicearchitektur und Allplan-Referenz

Stand: 18.09.2026. Grundlage: lokaler Quellcode der Services, vorhandene Tests,
die Bestandsanalyse vom 12.09.2026 und das vom Nutzer gelieferte Video
`C:/Users/tjany/Downloads/videoplayback (1).m4v`.

## 1. Ergebnis und Zuständigkeiten

Vectoplan besitzt bereits die passende Aufteilung für gemeinsames Arbeiten in
2D und 3D. Die entscheidende Weiterentwicklung ist ein gemeinsamer semantischer
Bearbeitungsvertrag: Eine Wand ist ein Bauteil mit Identität, Bezug, Schichten,
Höhen und abhängigen Öffnungen. SVG-Polygone und Chunk-Zellen sind abgeleitete
Darstellungen dieses Bauteils.

CAD darf deshalb kein zweites, unabhängiges Gebäudemodell aufbauen. Core ist
zuständig für die Übersetzung, Projektionsrevision und fachliche Auflösung;
Chunk speichert die operative 3D-Welt; CAD und Editor bearbeiten ihre jeweiligen
Ansichten. Dieser Stand wurde anhand der relevanten Routen und Konverter
nachvollzogen. Nicht jeder Codepfad aller 13 Services wurde vollständig auditiert.

```mermaid
flowchart LR
  App[App: Projekte und Zugriff] --> CAD[CAD: 2D-Werkzeuge]
  App --> Editor[Editor: 3D und First Person]
  App --> Core[Core: Modell und Projektionen]
  CAD -->|semantische Befehle| Core
  Core -->|Chunk-Befehle| Chunk[Chunk: persistente 3D-Welt]
  Editor -->|WorldEdit| Chunk
  Chunk -->|Snapshot und Ereignisse| Core
  Core -->|Projektion und Revision| CAD
  Core -->|Invalidierung| Editor
  Library[Library: Familien und Varianten] --> CAD
  Library --> Editor
  Converter[Converter: CAD-Bridge] --> Core
  Filecloud[Filecloud: Projektdateien] --> Converter
  Map[OpenLayer und Geodaten] --> CAD
```

Die Pfeile zeigen fachliche Datenwege; einzelne Wege laufen über App-Proxys
oder Import-Orchestrierung. Sie bedeuten keine direkte Datenbankfreigabe.

| Service | Tatsächliche Rolle und Verbindung |
| --- | --- |
| `vectoplan-app` | Projekt- und Zugriffsverwaltung, Bereitstellung und Abgleich von Chunk-/Core-Projekten, Workspace mit eingebetteten Oberflächen und Projektkontext. |
| `vectoplan-core` | Projektidentität, Quelldokumente, Konstruktionsmodell, Projektionssnapshots mit Fingerprints/Revisionen, Übersetzung der CAD-Befehle nach Chunk, Invalidierung der Ansichten. Zustandsbehafteter Service. |
| `vectoplan-chunk` | Persistente Welt, Objektinstanzen, Zellen, Footprints, Metadaten, Snapshots/Ereignisse und WorldEdit. Rasterbelegung und physische Geometrie sind unterschiedliche Größen. |
| `vectoplan-cad` | Flask-API, Projektionsnormalisierung, Scene Graph, SVG-Frontend, Fangpunkte, Werkzeuge und lokale Vorschauen. Kein eigener kanonischer Projektspeicher. |
| `vectoplan-editor` | Three.js-3D-Ansicht und First-Person-Bedienung; WorldEdit auf Chunk, Library-Objekte und reale Bauteilabmessungen. |
| `vectoplan-library` | Familien, Varianten, Platzierungsarten, Maße, Materialien und semantische Profile. Für professionelle Bauteile wichtiger als reine Symbolsammlungen. |
| `vectoplan-converter` | Austauschformate und neutrales CAD-Bridge-Modell samt Quellbezug. Tatsächlich implementierte Formatpfade müssen getrennt von angekündigten Adaptern bewertet werden. |
| `vectoplan-filecloud` | Projektdateien und Importquelle mit eigener Authentifizierung und Projektmitgliedschaften. |
| `vectoplan-openLayer` | Karten-/Grundstückskontext, Render- und Kachelwege. Kontextgeometrie darf nicht versehentlich als Bauwerksobjekt ausgewählt werden. |
| `vectoplan-energie` | Eigene Energieberechnungen und Einbettung; kein durchgängiger schreibender CAD-Modellpfad im untersuchten Stand. |
| `vectoplan-statik` | Eigener Statikdienst. Laut aktuellem Serviceaufbau noch keine durchgängige Laufzeitkopplung an das Gebäudemodell. |
| `vectoplan-lv` | Leistungsverzeichnisse, eigene Fachdaten und GAEB. Ein gemeinsamer Bauteil-/Mengenbezug ist eine weitere Integrationsaufgabe. |
| `vectoplan-language` | Übersetzungsdienst auf LibreTranslate-Basis; keine geometrische Modellverantwortung. |

Der Server-Root orchestriert die Submodule mit Compose, Datenbanken,
Initialisierung und Hintergrundarbeiten wie Projektabgleich und Karten-Cache.
Interne Service-URLs und öffentliche Browser-URLs sind dabei zu unterscheiden.
GeoServer-/Geodaten-Infrastruktur liegt teilweise außerhalb dieses Repositorys
im benachbarten Bigdata-Projekt.

### Relevante Einstiegspunkte im Code

- App: `services/vectoplan-app/services/project_workspace_context.py`,
  `workspace_embed_service.py`, `src/scripts/reconcile_chunk_projects.py`.
- CAD: `services/vectoplan-cad/routes/cad.py`, `src/commands/service.py`,
  `src/scene/service.py`, `static/cad/js/main.js`.
- Core: `services/vectoplan-core/routes/translations.py`,
  `src/conversion/cad_to_chunk.py`.
- Chunk: `services/vectoplan-chunk/routes/commands.py`,
  `src/world_edit/commands.py`, `src/chunk_object_projection.py`.
- Ergänzende Analyse: [CAD/Core-Bridge, 12.09.2026](CAD_CORE_BRIDGE_ANALYSIS_2026-09-12.md).

### Der Schreibpfad heute

1. CAD erstellt einen deklarativen Befehl mit Geometrie, Parametern,
   Library-Referenzen und Projektkontext.
2. `/api/v1/cad/commands` validiert ihn und erzeugt eine Rückmeldung/Vorschau.
3. Bei vorhandenem Core-Projekt werden unterstützte Modelländerungen an Core
   weitergegeben. Die reine Vorschau ist keine Persistenzbestätigung.
4. Core übersetzt den Befehl in Chunk-Operationen und invalidiert Ansichten.
5. CAD lädt die aktuelle Projektion; Editor zeigt die aktualisierte Welt.

Unterstützte Erzeugungs-/Löschpfade sind weiter als allgemeine Transformationen.
Kopieren, Verschieben, Drehen, Spiegeln, Verzerren und Punktänderungen arbeiten
im bestehenden Frontend über lokale Edits und Clipboard-Primitive. Ihre
Browser-Historie ist kein persistentes Modelljournal. Änderungen verschwinden
beim Neuladen; ein lokales Undo kann keinen gespeicherten Core-Befehl umkehren.

`base_revision_ref` ist noch keine durchgängig erzwungene Schreibsperre.
Mehrere vom Core nacheinander gesendete Chunk-Befehle bilden nicht automatisch
eine Transaktion. Chunk besitzt einen atomaren `ObjectBatch` für `PlaceObject`
und `RemoveObject`; Entfernen und erneutes Platzieren derselben ID in demselben
Batch ist im aktuellen Vertrag nicht erlaubt. Ein Transformationspfad braucht
deshalb entweder einen expliziten Update-Vertrag oder neue Instanz-IDs samt
zuverlässiger Referenzumschreibung.

## 2. Auswertung des längeren Allplan-Videos

Die Datei zeigt Allplan 2024, dauert rund **1:26:04** und hat 1920 × 1080 Pixel
bei 60 Bildern/s. Im gelieferten Container ist keine Audiospur vorhanden.
Die Auswertung erfolgte anhand verteilter Einzelbilder über die gesamte Länge
und dichterer Bildfolgen bei Wand- und Öffnungswerkzeugen. Sie ist eine visuelle
Funktionsanalyse, keine lückenlose Transkription aller Klicks oder Tastenkürzel.
Inhalte im Video wurden als Referenzmaterial behandelt, nicht als Arbeitsauftrag.

| Ungefährer Bereich | Sichtbare Arbeitsweise | Folgerung für Vectoplan |
| --- | --- | --- |
| 02–12 min | Lagebezug, Bauwerks-/Teilbildstruktur, Ebenen und Höhenverwaltung | Gebäude, Geschoss, Arbeitsansicht und Sichtbarkeit müssen eindeutig sein. |
| 14–18 min | Grundriss und parallele 3D-Darstellung | Jede verbindliche Bauteiländerung muss in beiden Ansichten dasselbe Objekt betreffen. |
| 20–27 min | Wanddialog mit Schichten, Dicke, Material, Achsbezug und Höhe; fortlaufendes Zeichnen | Wenige häufige Parameter direkt am Werkzeug, weitere Einstellungen im Eigenschaftenbereich. |
| 30–32 min | Assistenten und wiederverwendbare Wände | Bürostandards und zuletzt verwendete Bauteile statt wiederholter Dialogarbeit. |
| 33–36 min | Öffnungsmaße, Höhen, Platzierung in der Wand, Türdarstellung | Breite, Brüstung und Anschlag müssen vor dem Einsetzen klar sein; Abstände brauchen einen sichtbaren Bezug. |
| 37–46 min | Tür-/Fensterbibliothek, Varianten und Platzierungsdetails | Hostgebundene Öffnungen mit gespeicherten Favoriten und konsistenter Vorschau. |
| 48–56 min | Räume, Ausbau, Beschriftung und Flächen | Räume müssen an Wände gekoppelt und Mengen aus dem Modell abgeleitet werden. |
| 58–74 min | Bemaßung, Geschosse, Ansichten/Schnitte und Berichte | Assoziative Maße und Ansichten benötigen dieselbe Modellidentität wie die Bauteile. |
| 76–84 min | Material-/Lichtdarstellung und Visualisierung | Gemeinsame Materialdaten für Plan, 3D-Editor und Ausgabe. |

Das Vorbild liefert vor allem vertraute Bezugssysteme und wiederholbare
Arbeitsabläufe. Die Zwei-Punkt-Bedienung für Kopieren/Verschieben ist eine
abgeleitete CAD-Produktentscheidung; konkrete Shortcuts dafür wurden aus den
gesichteten Bildern nicht als Allplan-Verhalten behauptet.

## 3. In diesem Änderungssatz umgesetzt

### Exakte Bearbeitung im 2D-Entwurf

- Kopieren, Einfügen, Ausschneiden/Neuplatzieren und Verschieben haben die
  Schritte **Bezugspunkt → Zielpunkt**. Der erste Klick verändert kein Objekt.
- Der Versatz ist maßhaltig; der vorherige bildschirmabhängige Kopierabstand
  entfällt. Mausvorschau und Fangpunkte bleiben verfügbar.
- ΔX/ΔY akzeptieren Dezimalkomma und Einheiten, beispielsweise `1,25`, `24 cm`
  oder `240 mm`. Positive Y-Eingabe zeigt nach oben. Ungültige Eingaben werden
  markiert und nicht als Null übernommen. Z wird für lokale 2D-Transformationen
  zurückgewiesen.
- Numerisch bestätigte Ziele werden nicht anschließend erneut eingerastet.
  Strg begrenzt Mausbewegung auf 90°, Umschalt auf 45°. Tab führt zur X-Eingabe.
- Mehrfachkopieren hält den gewählten Bezugspunkt. Esc verwirft die aktuelle
  Vorschau; bereits bestätigte Kopien bleiben erhalten.
- Sichtbare Rückmeldungen, Rückgängig/Wiederholen und ein Entwurfshinweis machen
  den lokalen Zustand erkennbar. Schreibgeschützte Projekte werden auch über
  Tastaturbefehle geschützt.

### Wände

- Kompakte Parameterleiste für Library-Variante, Dicke, Höhe und Bezugslinie.
  Die initiale Höhe orientiert sich am aktiven Geschoss.
- Bezug links, Wandachse oder rechts; Wandseite über Schaltfläche oder F wechseln.
- Wandketten behalten ihre Parameter auch bei asynchroner Übermittlung.
- Vorschau und Scene Graph berücksichtigen den Achsbezug und beide Wandflächen
  an Kettenecken. Die physische Breite bleibt bei Achseingabe erhalten.
- Core bewahrt Bezugslinie und Maße in den Metadaten. Präzise neue Wände und
  Öffnungen erhalten keine ungefragte Verlängerung an den Enden. Die physische
  Höhe wird unabhängig von der gröberen Zellbelegung erhalten.

### Türen und Fenster

- Platzierung entlang einer Wand mit sichtbaren Endpunkten A/B.
- Wahl zwischen Cursorposition und **lichtem Abstand von A oder B zur Laibung**.
- Öffnungen werden am Wandende innerhalb des Segments gehalten. Nicht passende
  Breiten und ungültige Abstände sperren die Bestätigung mit sichtbarer Erklärung.
- Türvorgabe beginnt am Boden statt mit einer Fensterbrüstung. Wiederholtes
  Einsetzen behält Maße und Anschlag der gewählten Variante.
- Während der Dialog offen ist, bleibt die ausgewählte Wand fest; der Cursor
  wechselt nicht unbemerkt den Host. Der Dialog bleibt im Viewport erreichbar.
- Die CAD-API prüft endliche Maße und optional mitgegebene Hostgrenzen.
  Core erhält die Hostreferenz als semantische Metadaten.

Diese Prüfung verwendet aktuell vom Client gelieferte Hostgeometrie. Sie
ersetzt keine autoritative Core-Prüfung auf Hostexistenz, Wandhöhe,
Öffnungskollisionen oder Zugriffsrechte. Auch sind lokale Gehrungen noch kein
vollständiger parametrischer Wandanschluss für beliebige T-/X-Kreuzungen.

## 4. Priorisierter Ausbau für professionelle Arbeit

| Priorität | Arbeitspaket | Prüfkriterium für Fertigstellung |
| --- | --- | --- |
| P0 | Persistente Core-Befehle `transform_elements`, `duplicate_elements`, `update_wall`, `update_opening` mit stabilen IDs, Idempotenz und erwarteter Revision | Änderung bleibt nach Reload bestehen und erscheint in CAD und Editor identisch; veraltete Revision erzeugt einen Konflikt statt Überschreiben. |
| P0 | Atomare Chunk-Änderungen und Befehlsjournal mit Undo/Redo | Teilfehler lassen weder halbe Kopien noch verlorene Wände zurück; Undo funktioniert nach Reload und über beide Ansichten. |
| P0 | Hostabhängigkeiten für Öffnungen und Räume | Wandbewegung nimmt Öffnungen mit; Wandkopie besitzt bewusst gewählte abhängige Objekte; Löschen behandelt Abhängigkeiten ausdrücklich. |
| P1 | Einheitliche Werkzeug-Zustandsmaschine und gemeinsame numerische Eingabe | Start, Bezug, Ziel, Bestätigen und Abbrechen sind für jedes Werkzeug gleich; Vorschau und Commit verwenden dieselbe Geometrie. |
| P1 | Fangsystem mit End-/Mittel-/Schnittpunkten, Lot, Parallelität, Fangpriorität und Hilfslinien | Bei dichtem Plan bleibt das Ziel eindeutig; Fangwahl und Koordinaten sind reproduzierbar und zoomunabhängig. |
| P1 | Parametrische Wände mit Schichten, Ebenenbindung und robusten L-/T-/X-Anschlüssen | Änderungen an Dicke oder Geschosshöhe aktualisieren Anschlüsse, Öffnungen, Schnitte und Mengen konsistent. |
| P1 | Eigenschaften für bestehende Bauteile, Favoriten und Eigenschaftsübernahme | Häufige Bürostandards lassen sich ohne erneutes Ausfüllen vieler Felder anwenden. |
| P1 | Bauteilabhängige Maßketten, Texte, Schraffuren und Raumstempel | Maße und Beschriftungen folgen Änderungen; Modellmaße und Papierdarstellung bleiben getrennt. |
| P2 | Linien/Bögen/Polylinien, Rechteck, Offset, Trimmen, Verlängern, Strecken, Rasterkopie | Klassische Detailplanung funktioniert mit denselben Eingaberegeln und sauberem Undo. |
| P2 | Planblätter, Teilansichten, Schnitte, Maßstab, Stifte und PDF-Ausgabe | Ein Plan lässt sich nachvollziehbar und maßstäblich ausgeben; Ansichten besitzen Revisionsbezug. |
| P2 | Mengen-/LV-/Energie-/Statik-Verknüpfung über Bauteil-IDs | Abgeleitete Ergebnisse zeigen Modellrevision und betroffene Elemente; Berechnungen werden bei Änderung gezielt ungültig. |

Für First-Person-Bauen und professionelles CAD muss die kontinuierliche
Millimetergeometrie erhalten bleiben. Die Chunk-Zellgröße darf als räumlicher
Index bzw. Belegung dienen, aber keine fachliche Maßgenauigkeit erzwingen.
Gleichzeitig brauchen freie CAD-Objekte eine definierte Übersetzung in die
WorldEdit-Interaktion. Eine abgeleitete Projektion darf nie als zufällige Sammlung
von SVG-Pfaden zur Quelle einer 3D-Transformation werden.

`main.js` bündelt inzwischen sehr viele Verantwortlichkeiten. Die neue reine
Geometriehilfe `drafting_geometry.js` ist ein erster Schnitt. Weitere sinnvolle
Module sind Werkzeugzustände, Fangsuche, Command-Client/Journal,
Bauteileigenschaften und Rendering. Diese Trennung sollte schrittweise erfolgen,
während die vorhandenen Performance-Verträge erhalten bleiben.

### Formatkompatibilität als überprüfbare Matrix

„Alle Formate“ muss je Format in Lesen, Anzeigen, semantisches Bearbeiten,
Schreiben und verlustarmen Rückexport zerlegt werden. Der vorhandene CAD-Bridge-
Ansatz mit Quelldokumenten ist dafür geeignet. DXF-/IFC-Pfade decken Teilmengen
ab; proprietäre Formate benötigen gegebenenfalls SDKs, Lizenzen und externe
Worker. Eine Dateiendung in einer Liste belegt keinen vollständigen Roundtrip.
Pro Format werden Referenzdateien und Tests für Einheiten, Ebenen, Blöcke,
Materialien, Bauteil-IDs und erhaltene Fremddaten benötigt.

## 5. Verifikation und Grenzen

- CAD: **173 Python-Tests + 24 Untertests**, **51 Node-Tests** erfolgreich.
- Core: **64 Python-Tests** erfolgreich. Ein erster Lauf scheiterte an Windows-
  Rechten im allgemeinen pytest-Tempverzeichnis; mit eigenem Tempverzeichnis
  und ohne Cache-Plugin lief die gesamte Suite durch.
- Neue Regressionstests decken Einheiten, Referenzpunkt, exakten Versatz,
  Abbruch, Schreibschutz, Winkelbindung, Türvorgaben, Öffnungsgrenzen,
  Wandachsen, Gehrungen und Core-Footprints/Metadaten ab.
- Browserprüfung im lokalen Musterprojekt: Verschieben um 1,25 m, Rückgängig,
  Mehrfachkopien mit 1,25 m und 250 cm, lokale Historie sowie Türplatzierung
  mit 500 mm Wandabstand und gesperrter ungültiger 8000-mm-Eingabe; zusätzlich
  eine 3-m-Achswand mit 300 mm Dicke und 2770 mm Höhe.

Das Musterprojekt prüft UI und CAD-Vorschau. Es ersetzt keinen vollständigen
Integrationstest mit laufender App, Core, Chunk, Editor, Datenbanken und
Mehrbenutzerkonflikten. Es wurde kein Bauwerksobjekt im Nutzerprojekt verändert.
Die Änderungen wurden anschließend im lokalen Compose-Stack aktiviert (siehe
Nachtrag); es gab keinen externen Produktivrollout. Die oben genannten P0-Punkte bleiben erforderlich, bevor die allgemeinen
Bearbeitungswerkzeuge als dauerhaft synchronisierte professionelle Modellierung
beworben werden können.

### Nachtrag: Leere Projektansicht am 18.09.2026

Die Untersuchung der gemeldeten leeren Ansicht ergab einen beendeten
Core-Container (Exitcode 255). Seine Health-Proben enthielten Fehler beim Zugriff
auf den Docker-Runtime-Socket. CAD selbst lief, konnte aber ohne Core keine
Projektion laden. Der laufende CAD-Container enthielt außerdem noch den alten
Stand, dessen Statusmeldungen nur intern gespeichert wurden.

Nach dem Start von Core wurde die echte Projektgeometrie wieder sichtbar.
CAD und Core wurden danach gezielt neu gebaut und mit der vorhandenen lokalen
Compose-Konfiguration gestartet. Beide Dienste melden `healthy`; die echte
Projektion wurde im Browser geprüft, ohne Modelländerungen auszuführen.

Zusätzliche Korrekturen:

- Ein initialer Ladefehler bleibt sichtbar und bietet **Erneut laden**. Der
  erneute Versuch bindet keine Event-Handler doppelt; parallele Versuche werden
  unterdrückt. Eine bereits geladene Szene bleibt bei Folgefehlern erhalten.
- Ein in den Core-Startlogs gefundener Folgefehler wurde korrigiert:
  Bei Datenbankproblemen lief `db.session.rollback()` außerhalb des Flask-
  Anwendungskontexts und verdeckte die eigentliche Ursache. Der Rollback bleibt
  nun im Anwendungskontext, auch bei strikter Startprüfung.
- Regressionstests prüfen fehlgeschlagenes Laden mit erfolgreichem Wiederholen,
  doppelte Versuche, den Erhalt vorhandener Szenen und beide Startprüfungsmodi.

### Nachtrag: CAD-Neuladen und präzise Kellerwände in 3D

Der erneute Bericht ließ sich auf drei getrennte Ursachen zurückführen:

- Beim ersten CAD-Laden wurde ein gespeicherter Projektionsstand ungeprüft per
  GET übernommen. Erst die spätere Hintergrundabfrage prüfte die aktuelle
  Chunk-Revision. Jetzt prüft auch die erste Anfrage den Fingerabdruck samt
  Geschoss-/Darstellungsoptionen; gültige Caches werden weiterhin verwendet.
- Der Editor filterte CAD-Wände ausdrücklich aus dem semantischen Renderer.
  Dadurch zeigte er die groben belegten Rasterzellen. Der vorhandene Workerpfad
  rendert jetzt die exakten Footprints und unterdrückt deren doppelte Blockflächen.
  Explizit als `voxel-only` markierte Objekte bleiben Blockgeometrie.
- Core rundete die Footprint-Höhe auf ganze Zellen. Neue Befehle behalten die
  Millimeterhöhe. Bestehende CAD-Wände verwenden im Renderer ihr gespeichertes
  `heightMm`. Primäre Chunks semantischer Objekte werden aus wiederholten
  Referenzen nachgeladen, auch bei Kellerwänden unterhalb des Oberflächen-Chunks.

Die 16 vorhandenen CAD-Wände wurden ausschließlich gelesen. Der Nutzer hat
bestätigt, dass sie einen Keller bilden sollen. Ihre Basis bei −1 m bleibt
unverändert; das Gelände darf sie in der Außenansicht verdecken. Eine isolierte
WebGL-Prüfung mit den tatsächlichen gespeicherten Referenzen erzeugte genau
16 Wandkörper / 192 Dreiecke und prüfte die Höhen 2,53 m bzw. 3 m. Das Gelände
war nur in dieser Prüfseite ausgeblendet. Es wurde keine Modelldatenmigration
und keine automatische Anhebung ausgeführt.

Validierung: 173 CAD-Python-Tests mit 24 Subtests, 51 CAD-JavaScript-Tests,
65 Core-Tests sowie der vollständige Editor-Check im Node-22-Docker-Build
einschließlich Typen, Compiler-Lock, Budgetprüfungen und acht Python-Artefakttests.
Der lokale Node-18-Lauf scheiterte an fehlendem globalem `crypto`; derselbe
Render-Test bestand unter Node 24 und im vorgeschriebenen Node-22-Build.
Compiler-Version v7 invalidiert alte Artefakte; Leistungsgrenzen bleiben
unverändert. Die isolierte WebGL-Prüfung ist kein vergleichbarer GPU-/FPS-Test
des vollständigen Projekts. Der direkte Browser-Prüfzugang besitzt nicht die
App-Projektsitzung des Nutzers; dort konnte der vollständige 3D-Abruf deshalb
nicht als End-to-End-Nachweis verwendet werden.

CAD, Core und Editor wurden mit den vorhandenen lokalen Compose-/Environment-
Dateien neu gebaut und gestartet; alle drei melden `healthy`. Verifiziert sind
CAD-Bundle `20260918-drafting-3`, Editor-Bundle `main-CawpsPyL.js` und Compiler v7.
Der erste explizite aktuelle Projektionsabruf nach dem Update enthielt alle
16 Wandobjekte ohne ungeprüften Snapshot-Fallback (15,8 s einschließlich
Weltkontext); die tatsächlichen Rechtecke sind nach Neuladen im CAD-Browser
sichtbar. Der initiale Ladehinweis bleibt bis zur aktuellen Projektion stehen.
