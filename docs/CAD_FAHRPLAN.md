# Vectoplan CAD · Fahrplan für Konstruktion in 2D und 3D

**Planungsstand 12. Dezember 2026 · Technischer Entwurf · Schwerpunkt CAD und Core**

Eine Wand im Grundriss zeichnen, ihre Höhe in 3D ziehen, im Editor ein Fenster einsetzen und nach dem Neuladen in allen drei Ansichten dieselbe Wand wiederfinden. Das ist der erste vollständige Arbeitsablauf, an dem wir die Architektur messen. Der zweite ist ein frei geformter Balkon, den man als Vorlage speichert und im Editor mehrfach platziert.

Die folgenden Arbeitspakete sind Vorschläge. Der Abschnitt „Ausgangslage“ beschreibt den untersuchten Quellstand. Neue Dateinamen, Schnittstellen, Grenzwerte und Bedienkürzel sind Entwurfsentscheidungen. Die Reihenfolge orientiert sich an nachweisbaren Ergebnissen. Termine werden nach dem ersten durchgängigen Versuch geschätzt.

## Orientierung

**Ergänzung vom 25. Dezember 2026.** Für den realisierten Arbeitsbereich gilt die
[Entwicklungsübergabe Modellieren 04.01–04.11](../services/vectoplan-cad/docs/04_MODELLIEREN.md).
Die Nummern dieser Werkzeugpakete sind unabhängig von der Gliederung dieses
Entwurfs. Der [Systemstand für Chat 00](CHAT_00_SYSTEMSTAND.md) trennt vorhandene
Funktionen, geprüfte Abläufe und offene Integration.

- [Produkt und Ausgangslage](#1-produkt-und-ausgangslage)
- [Reihenfolge und Freigaben](#2-reihenfolge-und-freigaben)
- [Ein Musterprojekt mit überprüfbaren Maßen](#3-ein-musterprojekt-mit-überprüfbaren-maßen)
- [Arbeitsfläche und Bedienung](#4-arbeitsfläche-und-bedienung)
- [Zeichnen und Modellieren](#5-zeichnen-und-modellieren)
- [Datenmodell und Zuständigkeiten](#6-datenmodell-und-zuständigkeiten)
- [Schreibweg über Core und Chunk](#7-schreibweg-über-core-und-chunk)
- [Materialien, Bauteile und Gebäudevorlagen](#8-materialien-bauteile-und-gebäudevorlagen)
- [Kompatibilität und BIM](#9-kompatibilität-und-bim)
- [Arbeitspakete in Ausführungsreihenfolge](#10-arbeitspakete-in-ausführungsreihenfolge)
- [Tests, Leistung und Einführung](#11-tests-leistung-und-einführung)
- [Erste Änderung und offene Entscheidungen](#12-erste-änderung-und-offene-entscheidungen)

## 1. Produkt und Ausgangslage

### Produktentscheidung

**CAD bekommt eine optionale 3D-Modellierung.** Der Grundriss bleibt der Standard. Wer ausschließlich in 2D arbeitet, kann auch künftig sämtliche bisherigen WorldEdit-Werkzeuge nutzen. Der Editor bleibt die begehbare Welt mit Inventar, direkter Platzierung, Pinseln und wenigen kontextbezogenen Einstellungen. Beide Oberflächen dürfen dasselbe Bauteil ändern, sofern sie die jeweilige Operation unterstützen.

| Nutzerabsicht | In CAD | Im Editor | Gemeinsames Ergebnis |
|---|---|---|---|
| Eine Wand setzen | Achse oder Außenkante, Maße, Schichten | Linie ziehen, Vorlage wählen | Wand mit tatsächlicher Dicke und stabiler ID |
| Fenster ändern | Abstand, Brüstung, Öffnungsmaß eingeben | Wand treffen, Fenster setzen oder verschieben | Öffnung mit Bezug zur Wand und eigenem Fenster |
| Freie Form entwerfen | Profil zeichnen, extrudieren, Ausschnitt setzen | Gespeicherte Form aus dem Inventar platzieren | Versionierte Form mit editierbaren Parametern |
| Gebäude variieren | Regeln, Anschlüsse und erlaubte Werte definieren | Pfad, Geschosse und Materialvariante wählen | Einzelne bearbeitbare Bauteile mit Vorlagenbezug |
| Detail zeichnen | Linie, Schraffur oder Text im Plan | Keine zusätzliche Geometrie | Zeichnungsinhalt mit Ansichtsbezug |

### Was wir weiterverwenden

| Bereich | Beobachtung im Bestand | Konsequenz für die Planung |
|---|---|---|
| CAD | [Flask-Routen](../services/vectoplan-cad/routes/cad.py), [Szenenaufbau](../services/vectoplan-cad/src/scene/service.py) und [SVG-Oberfläche](../services/vectoplan-cad/static/cad/js/main.js) funktionieren bereits zusammen. In der zentralen JS-Datei liegen über 8.500 Zeilen. | Schrittweise Module herauslösen. SVG, Planmodus, Grundstück, Kartenebenen und Fanglogik zunächst behalten. |
| Werkzeuge | [Befehle](../services/vectoplan-cad/src/commands/service.py) und [Core-Übersetzung](../services/vectoplan-core/src/conversion/cad_to_chunk.py) unterstützen einen Teil der Änderungen. Verschieben, Kopieren und deren Verlauf sind weitgehend lokal. CAD kennt `update_room`, Core lehnt es ab. Im [JSON-Schema](../services/vectoplan-cad/src/contracts/cad_command.schema.json) fehlt `delete_selection`. | Zuerst eine maschinenprüfbare Liste der Fähigkeiten und verständliche Speicherzustände einführen. |
| Core | Die [Route für CAD-Befehle](../services/vectoplan-core/routes/translations.py) sendet mehrere Chunk-Befehle nacheinander. [Projektions- und Konstruktionsstände](../services/vectoplan-core/models/core_project.py) werden gespeichert. | Ein Projektionsstand hängt von Filtern und Geschoss ab. Für konkurrierende Modelländerungen separate Objektversionen prüfen. |
| Chunk | [Objektbefehle](../services/vectoplan-chunk/routes/commands.py) unterstützen Stapel und Statusabfragen. Ein normales bestehendes Objekt darf bei erneutem `PlaceObject` seine belegten Zellen nicht wechseln. Für bestimmte reine Metadatenobjekte gelten Ausnahmen. `ObjectBatch` weist Löschen und erneutes Setzen derselben ID ab. | Eine Wand über eine Zellgrenze zu verschieben erfordert einen neuen atomaren Aktualisierungspfad. |
| Editor | Der [Linien-Brush](../services/vectoplan-editor/src/frontend/world_edit/systems/line_brush/building_programs.ts) kennt Vorlagen und Materialplätze. Die [Dachberechnung](../services/vectoplan-editor/docs/PARAMETRIC_ROOF_AND_POLYGON_AREAS.md) ist ein Vorbild für gemeinsame Modellparameter. | Gleiche Eingaben und Berechnungen in beiden Oberflächen testen. Direkte Blockbearbeitung erhalten. |
| Library | [Material-IDs](../services/vectoplan-library/src/library/definitions/data/materials.v1.json) und [parametrische Paketbestandteile](../services/vectoplan-library/tests/test_parametric_geometry_contract.py) existieren. CAD bestimmt einige Wandschraffuren über Namensmuster. | ID und Version bis in Vorschau, Schnitt und Editor transportieren. Namensauswertung nur als gekennzeichnete Altbestandsregel nutzen. |
| Austausch | [CAD-Export](../services/vectoplan-cad/src/exports/service.py) quittiert gültige Aufträge ohne Datei. Der [IFC-Geometrieexport](../services/vectoplan-converter/src/adapters/ifc_export.py) erzeugt generische Referenzobjekte. | Ausgabestatus von tatsächlich erzeugten Dateien abhängig machen. Einen eigenen Export aus dem fachlichen Modell vorsehen. |

Vertiefung zum Ausgangsstand liefern die [Authoring-Analyse](CAD_AUTHORING_ANALYSIS_2026-09-18.md), die [CAD/Core-Analyse](CAD_CORE_BRIDGE_ANALYSIS_2026-09-12.md) und die [Bauteilerkennung](../services/vectoplan-core/docs/CONSTRUCTION_RECOGNITION.md). Bei Abweichungen zwischen älteren Zielbeschreibungen und dem Code gilt das getestete Verhalten.

## 2. Reihenfolge und Freigaben

| Schritt | Sichtbares Ergebnis | Voraussetzung für den nächsten Schritt |
|---|---|---|
| M0 · Bestand absichern | Verlässliche Anzeige „lokal“, „gespeichert“ oder „nicht verfügbar“ | Befehle und Versionen beider Seiten sind verglichen. Ein Musterprojekt ist reproduzierbar. |
| M1 · CAD-Arbeitsfläche | Einheitliche Werkzeugführung, Direkteingabe, maßgenaue 2D-Vorschau | Bestehende WorldEdit-, Karten- und Planabläufe bleiben verwendbar. |
| M2 · Gemeinsame Ansicht | Dieselbe Wand in 2D und 3D auswählen, messen und als Entwurf ändern | Beide Ansichten lesen dieselben Maße und verwerfen dieselbe Vorschau. |
| M3 · Verbindliche Änderung | Wand mit Öffnung über eine Chunk-Grenze verschieben, zurücknehmen und neu laden | Konflikt, Verbindungsabbruch und Teilfehler sind getestet. |
| M4 · Bauteil und Material | Fenster aus beiden Oberflächen bearbeiten, Schichten und Oberflächen wählen | Der vollständige Musterfall aus Abschnitt 3 besteht inklusive Editor und Materialrevision. |
| M5 · Freie Formen | Eigenen Balkon mit Ausschnitt modellieren und wieder bearbeiten | 2D-Schnitt, 3D-Körper und Editor stimmen nach Neuladen überein. |
| M6 · Vorlagen | Eine eigene Baugruppe in CAD definieren und per WorldEdit platzieren | Lokale Varianten überleben eine Aktualisierung der Vorlage. |
| M7 · Pläne und Austausch | Maßstäblicher Plan, IFC-Testprojekt und nachvollziehbare Mengen | Ausgabe unabhängig eingelesen, Verluste ausgewiesen, Modell unverändert. |

**Erste nutzbare Freigabe nach M4.** Die 3D-Ansicht wird bereits in M2 ausprobiert. M3 öffnet den Schreibweg zunächst nur für das isolierte Musterprojekt. Ein experimenteller Geometriekern, neue Microservices und ein Komplettumbau des Editors sind dafür entbehrlich. Die Zuordnung zu BIM wird ab M0 mitgeführt, damit die nötigen Daten früh im Modell stehen.

## 3. Ein Musterprojekt mit überprüfbaren Maßen

Als durchgängiges Beispiel dient ein separates Testprojekt „Haus A“. Alle Maße sind fiktive Testdaten in Millimetern. Das Projekt enthält zunächst eine einzelne gerade Außenwand ohne Anschlusszuschläge. Für den Messvergleich sind Laibungsbekleidung, Fugen und Fensterrahmen von der Wandmenge ausgenommen.

| Merkmal | Sollwert |
|---|---|
| Wand W-01, EG | Länge 5.200 mm, Höhe 2.770 mm, gerade Außenkante als feste Bezugslinie |
| Aufbau von innen nach außen | 15 mm Innenputz + 240 mm Mauerwerk + 160 mm Dämmung + 15 mm Außenputz = 430 mm |
| Öffnung O-01 | Linke Kante 1.200 mm ab Wandanfang, Breite 1.200 mm, Brüstung 900 mm, Höhe 1.350 mm |
| Fenster F-01 | Füllt O-01. Öffnung und Fenster haben getrennte IDs. Abstand rechts 2.800 mm, Rest über Öffnung 520 mm. |
| Schnitt | Bei 1.000 mm über Wandfuß schneidet die Ebene das Fenster. Bei 2.400 mm liegt eine geschlossene Wand vor. |
| Kontrollwerte | Brutto 14,404 m², Öffnung 1,620 m², Netto 12,784 m², Wandvolumen 5,49712 m³ |

### Vorführung zur Abnahme von M4

1. In der bisherigen 2D-Ansicht mit `5,2 m` und `277 cm` zeichnen. Wand über die Außenkante ausrichten und Aufbau wählen. 3D einblenden. Auswahl, Länge und Höhe stimmen überein.
2. Im Editor das Fenster an der Wand einsetzen. In CAD erscheinen die Öffnung und ihr Wandbezug. Die beiden Schnitthöhen aus der Tabelle prüfen. Das Fenster darf keine geschlossene Wandfläche überdecken.
3. In 3D die Oberkante auf 3.000 mm ziehen und per Tastatur bestätigen. Im Grundriss die Öffnung auf 1.500 mm Abstand vom Anfang setzen. Die rechte Restlänge wird 2.500 mm. Ein ungültiger Abstand von 4.500 mm zeigt den Fehler vor dem Speichern.
4. Die gesamte Wand um 300 mm quer zur Achse über eine vorbereitete Chunk-Grenze verschieben. W-01, O-01 und F-01 behalten ihre IDs. Die alte Belegung verschwindet, fremde Zellen und Gelände bleiben erhalten.
5. Die Dämmung auf 180 mm erhöhen. Der Aufbau ist jetzt 450 mm dick. Die Außenkante bleibt fest, die Innenkante wandert 20 mm. Nur die sichtbare Putzfarbe wechseln. Dieser zweite Schritt ändert die Mengen nicht.
6. Einen zweiten Browser mit veraltetem Stand speichern lassen. Er erhält einen Konflikt mit betroffenen Elementen. Den aktuellen Stand laden und eine neue Vorschau anbieten.
7. Mit der aktuellen Version rückgängig machen, wiederholen und beide Anwendungen neu laden. In 2D, CAD-3D und Editor stimmen IDs, Maßwerte, Lage, Material und letzte bestätigte Version überein. Den Versuch anschließend mit einer gedrehten Kellerwand wiederholen.

## 4. Arbeitsfläche und Bedienung

### Ein Arbeitsplatz, mehrere Ansichten

Die **Arbeitsaufgabe** bestimmt die Werkzeuge. Die **Ansicht** bestimmt, wie man das Objekt betrachtet. Dadurch kann man auch beim Erstellen einer Vorlage kurz in den Grundriss wechseln, ohne den Bearbeitungszustand zu verlieren.

```text
Haus A / EG      Modell · Bauteile · Plan       2D | Geteilt | 3D     Gespeichert
┌───────────────┬─────────────────────┬─────────────────────┬──────────────────┐
│ Auswählen     │ Grundriss           │ Axonometrie         │ Außenwand W-01   │
│ Zeichnen      │ Schnitt +1,00 m     │ Arbeitsebene EG     │ Bezug Außenkante │
│ Bearbeiten    │                     │                     │ Länge   5.200 mm │
│ Formen        │     Maßketten       │   Höhenlinie        │ Höhe    2.770 mm │
│ WorldEdit     │     Wand + Fenster  │   Wand + Fenster    │ Aufbau    430 mm │
│ Bibliothek    │                     │                     │ Öffnungen      1 │
├───────────────┴─────────────────────┴─────────────────────┴──────────────────┤
│ Verschieben · Zielpunkt wählen     ΔX 300 mm   ΔZ 0 mm    Eingabe ↵   Esc    │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Oben** stehen Projekt, Geschoss, Aufgabe, Ansicht, Undo/Redo und Speicherstatus. „Modell“ öffnet die vertraute 2D-Ansicht. „Bauteile“ isoliert eine Family oder Baugruppe mit Einfügepunkt und Testparametern. „Plan“ verwendet die bestehende Planübersicht und später Blattmaßstab und Druck.
- **Links** stehen Werkzeuge mit lesbarem Namen und einem aufklappbaren Satz verwandter Funktionen. Häufige Aktionen bleiben mit einem Klick erreichbar. WorldEdit behält seine eigenen Befehle und Vorgaben. Die gerade gewählte Aktion zeigt ihre nächsten Schritte direkt am Arbeitsbereich.
- **Mitte** nutzt in der geteilten Ansicht zunächst zwei gleich breite Bereiche mit verschiebbarer Trennlinie. Auswahl, Geschoss, Vorschau und Änderungen sind gemeinsam. Zoom, Kamera, Schnittebene und sichtbare Hilfen sind pro Ansicht getrennt. „Auswahl zeigen“ fokussiert bei Bedarf beide Kameras.
- **Rechts** zeigt der Inspektor zuerst Maße, Bezug und Material. Abhängigkeiten, Variantendaten, Mengen und BIM folgen aufklappbar. Bei Mehrfachauswahl werden nur gemeinsame Eigenschaften angeboten. Abweichende Werte erscheinen als „Verschieden“.
- **Unten** stehen Aktion, numerische Eingabe, Koordinaten, Fangziel und Fehler. Die letzte vollständige Zeichnung bleibt bei Ladefehlern sichtbar. Ein fehlgeschlagener Schreibvorgang behält den Entwurf zur Korrektur.

### Gestaltung und Anpassung

| Situation | Verhalten |
|---|---|
| Breiter Desktop | Beide Zeichenbereiche sichtbar, Werkzeugleiste und Inspektor einklappbar. Richtwerte für den ersten Entwurf sind 48 px für die schmale Werkzeugleiste und 288 px für Eigenschaften. |
| Enges eingebettetes Fenster | Maßgeblich ist die Breite im App-Frame. Unter 360 px nutzbarer Breite je Ansicht auf Einzelfenster mit schnellem Wechsel umstellen. Auswahl und getrennte Kameras merken. |
| Touch und Stift | Vergrößerte Griffe, Zwei-Finger-Navigation und explizite Bestätigung. Jede Aktion ist ohne Hover und Mitteltaste erreichbar. |
| Helles und dunkles Thema | Ruhige Flächen, dezentes Raster nur auf Wunsch. Druckfarben und Schraffuren folgen dem Planstil. Auswahl mit Kontur und Griffen, Vorschau gestrichelt, Konflikt mit Symbol und Text. |
| Tastatur | Sichtbarer Fokus, Werkzeugnamen und konfigurierbare Kürzel. Eingabefelder haben Vorrang. Fokus und Tastaturkommandos bleiben im aktiven App-Frame. |

### Eine Eingabelogik für alle Werkzeuge

1. Objekt oder Werkzeug wählen. Bei Bedarf Bezugspunkt, Ebene und Achse festlegen.
2. Zeiger bewegen. Eine lokale Vorschau markiert betroffene Bauteile und mitbewegte Abhängigkeiten. Die letzte bestätigte Geometrie bleibt bis zum Abschluss verfügbar.
3. Einen Wert direkt tippen. `1,25`, `1.25 m`, `125 cm` und `1250 mm` ergeben im Längenfeld mit Standard m denselben Wert. Eingestellte Einheit immer am Feld zeigen. In einem mm-Feld bedeutet `1250` genau 1.250 mm. Koordinaten über einzelne Felder eingeben.
4. Enter bestätigt den angezeigten Wert. Ein vollständiger Arbeitsschritt erzeugt genau einen logischen Befehl. Esc bricht eine laufende Vorschau ohne Schreibzugriff ab. Bei Wandketten bleiben bereits bestätigte Segmente bestehen.
5. Nach Bestätigung „Wird gespeichert“ anzeigen. Bei unklarer Antwort „Status wird geprüft“. Gespeicherte, rein lokale und schreibgeschützte Objekte bleiben erkennbar. Ein gesendeter Befehl lässt sich über seinen Status auflösen.

**Tastaturbelegung.** Nach Abgleich mit den heutigen Kürzeln schlagen wir G zum Verschieben, R zum Drehen und E zum Extrudieren im Formmodus vor. X/Y/Z binden die aktive Achse. Tab wechselt das Zahlenfeld während einer Eingabe. In Textfeldern und außerhalb des Werkzeugs bleibt die native Tastaturnavigation erhalten. Bestehende Belegungen wie F für Wandseite und Umschalt für Winkelbindung bewahren. Jeder Befehl hat einen sichtbaren Menüeintrag.

**Fangregeln** bevorzugen explizit gesetzte Bezugspunkte, Endpunkte, Schnittpunkte, Mittelpunkte, Lot, nächste Kante und anschließend das optionale Raster. Die Treffertoleranz wird in Bildschirmpixeln gemessen, die Position auf der exakten Modellgeometrie berechnet. Bei überlagerten Zielen kann man die Kandidaten durchschalten. Karte und Nachbarflurstücke sind nur im ausdrücklich gewählten Kontext fangbar.

## 5. Zeichnen und Modellieren

### Werkzeugumfang aufbauen

| Modus | Erste Werkzeuge | Ausbau und Bedienregel |
|---|---|---|
| Objekt | Auswahlfenster, Verschieben, Drehen, Kopie mit Bezugspunkt | Spiegeln, Reihe, entlang eines Pfads verteilen. Mitkopierte Öffnungen erhalten neue IDs und zeigen auf die neue Wand. |
| Skizze | Linie, Rechteck, geschlossene Polylinie, Parallelversatz, Hilfsachse | Bogen, Kreis, Trimmen, Verlängern, tangentialer Anschluss, Abstands- und Winkelbedingungen. Widersprüche direkt am betroffenen Maß zeigen. |
| Bauteil | Wandachse, Außen- und Innenkante, Höhe, Fensterposition, Brüstung | L-, T- und X-Anschluss, Schichtprioritäten, geneigte Oberkante, Wand bis Dach, Geschossbezug. Bauteilhöhe und Geschosshöhe bleiben getrennt. |
| Form | Punkte, Kanten und Flächen auswählen, Profil schließen, Fläche extrudieren, Ausschnitt | Kantenversatz, Fase, Rundung, Rotation eines Profils, Profil entlang Pfad, Vereinigen und Schneiden. Operationen einzeln aktivieren, sobald sie wieder geöffnet und geändert werden können. |
| Plan | Maßkette, Raumstempel, Schnittmarke, Layer, Maßstab | Assoziative Bemaßung, Details, Teilansichten, Plankopf, PDF. Modelländerungen markieren betroffene Ansichten zur Neuberechnung. |
| WorldEdit | Bestehende Befehle in CAD und Editor bewahren | Gemeinsame Parameter für Polygon, Pfad, Geschosse, Dach und Materialrollen. Gleiche Referenzfälle je Befehl für beide Oberflächen. |

### Drei Wege zur Geometrie

**Blockwelt.** Frei gesetzte Zellen und bestehende Brush-Ergebnisse bleiben bearbeitbar. Core kann daraus Bauteile vorschlagen. Unsichere Erkennungen tragen Herkunft, Konfidenz und einen Prüfhinweis. Die Umwandlung einer Zellgruppe in eine parametrische Wand erfordert eine Vorschau und eine ausdrückliche Bestätigung.

**Parametrisches Bauteil.** Eine Wand besitzt Bezugslinie, Höhen, Schichten, Anschlüsse und abhängige Öffnungen. Zieht man ihre Oberseite, ändert sich die Höhe. Zieht man die Stirnseite, ändert sich die Länge. Beim Verkürzen über ein Fenster hinaus markiert CAD die Kollision und bietet Versetzen oder Abbrechen an. Eingefügte Objekte bleiben nachvollziehbar.

**Freie Form.** Eine geschlossene Kontur auf einer Arbeitsebene und eine Extrusionsdistanz ergeben einen Körper. Der Benutzer kann sich zunächst auf die Form konzentrieren und später Rolle, Material und Anschlüsse zuweisen. Ein frei modellierter Körper erhält nur nach Prüfung die Eigenschaften einer fachlichen Wand oder Decke. Falls ein Eingriff einen parametrischen Zusammenhang zerstört, bietet CAD eine unabhängige Kopie mit klarer Liste der entfallenden Beziehungen an.

### Zweiter Referenzfall · Balkon B-01

1. Im Grundriss das L-Profil in mm mit den Punkten `(0,0) (3600,0) (3600,1200) (2200,1200) (2200,1800) (0,1800)` schließen. Fläche 5,64 m². An einer Gebäudekante ein lokales Koordinatensystem festlegen.
2. In 3D um 180 mm extrudieren. Ein rechteckiger Durchbruch von 400 × 300 mm liegt mit der unteren linken Ecke bei (500,500). Verbleibende Fläche 5,52 m² und Volumen 0,9936 m³.
3. Der Oberseite einen Belag als Oberfläche zuweisen. Einen Belag mit eigener Dicke bei Bedarf als zusätzliche Schicht modellieren. Die Profilkante von 3.600 auf 4.000 mm verlängern. Die Öffnung bleibt an ihr lokales Bezugssystem gebunden.
4. Eine Kopie spiegeln, die Oberseite und den Einfügepunkt kontrollieren. Danach den Durchbruch am Original entfernen. Die unabhängige Kopie behält ihn.
5. Als Baugruppe mit den Parametern Breite, Tiefe, Dicke und Belag speichern. Im Editor mit vorgeschlagenen Abmessungen platzieren. Die Umrisskontur und der Durchbruch bleiben bei erneutem Öffnen in CAD editierbar.

### Geometrieberechnung

- Für M1 bis M4 genügen vorhandene Wand- und Polygonberechnungen mit gemeinsam geprüften Regeln für Öffnungen und Schichten. Die Vorschau darf lokal schnell reagieren. Der Server validiert den Befehl erneut und liefert das verbindliche Ergebnis.
- In M5 zunächst ein kleines, versionsgebundenes Geometriemodul für Profile, Innenringe, Extrusion und planare Schnitte einsetzen. Im Entwurf werden Eingabeskizze, Bezugsebene und geordnete Operationen gespeichert. Abgeleitete Dreiecksnetze können jederzeit neu aufgebaut werden.
- Flächen und Kanten über ihren Ursprung referenzieren, etwa Außenkante der Skizze und Schritt „Extrusion“. Eine Dreiecksnummer ist nach Neuberechnung instabil. Bei Mehrdeutigkeit die betroffene Zuordnung zur Reparatur anzeigen. Keinen Belag still auf eine benachbarte Fläche übertragen.
- Erst für komplexe boolesche Operationen, Fasen und Rundungen einen Vergleich mit einem Volumenkern wie Open CASCADE durchführen. Prüfkörper sind B-01, tangierende Aussparung, dünne Schicht und fast parallele Schnitte. Bewertet werden Maßhaltigkeit, Fehlermeldungen, reproduzierbare Ergebnisse, Laufzeit, Speicher, Paketgröße und Betrieb im Container.
- Ein eigener Geometriedienst kommt infrage, wenn Messungen oder unabhängige Skalierung ihn begründen. Bis dahin bleibt die Berechnung als internes Modul austauschbar. Der bestehende Dachrechner behält seinen öffentlichen Zugang für den Editor. Bei Auslagerung wird dieselbe Berechnung über einen kompatiblen Adapter bereitgestellt.

## 6. Datenmodell und Zuständigkeiten

### Entscheidung für die erste Ausbaustufe

**Core definiert die fachlichen Regeln und koordiniert Änderungen. Chunk bleibt zunächst der verbindliche Speicher der platzierten Weltobjekte.** Die exakte Objektbeschreibung wird zusammen mit der räumlichen Belegung bestätigt. Das vermeidet zwei voneinander unabhängige Schreibvorgänge für dieselbe Wand. Core verwaltet Zuordnungen, Bearbeitungsaufträge und wiederherstellbare Ansichtsstände. Dieser Vorschlag nutzt den aktuellen CAD-zu-Chunk-Pfad. Er erfordert eine Erweiterung von Chunk um Versionen, Beziehungen und atomare Änderungen.

| Baustein | Verantwortung | Begrenzung |
|---|---|---|
| App | Projektzugriff, Benutzerkontext, Einbettung, Verknüpfung von App-, Core- und Welt-ID | Ein im Browser gesetzter Schreibmodus allein erteilt keine Berechtigung. |
| CAD | Werkzeugzustand, Auswahl, Entwurf, 2D-Szene und 3D-Ansicht | Keine unabhängige Datenbankkopie des Bauwerks. |
| Core | Bauteilregeln, Abhängigkeiten, Einheiten, Befehlsplanung, Konflikte, Projektionen | Abgeleitete Ansichten dürfen neueres Objektwissen niemals überschreiben. |
| Chunk | Objektversion, exakte Beschreibung, Zellbesitz, Referenzen, bestätigter Änderungsbeleg | Fremde Zellen und Gelände müssen beim Umsetzen erhalten bleiben. |
| Editor | Weltbegehung, einfache WorldEdit-Aktionen und Platzierung | Änderungen an verwalteten Bauteilen gehen über denselben fachlichen Befehl wie in CAD. |
| Library | Versionierte Typen, Varianten, Materialdaten und Vorlagen | Ein Update des Katalogs verändert bestehende Projekte nur über eine gewählte Aktualisierung. |
| Converter | Übersetzung eines festgelegten Modellstands in Austauschformate | Abweichungen und unvollständige Abbildungen werden protokolliert. |

```mermaid
flowchart LR
    A["CAD · Grundriss und 3D"] -->|Bauteilbefehl| C["Core · Prüfung und Änderungsplan"]
    E["Editor · WorldEdit"] -->|Bauteilbefehl| C
    E -->|freie Zellen| H["Chunk · Objekte und Welt"]
    L["Library · Versionen"] --> C
    C -->|ein atomarer Auftrag| H
    H -->|Beleg und Objektstand| C
    C -->|Projektion und Geometrie| A
    C -->|geänderte Bereiche| E
    H -->|Welt und Objektreferenzen| E
    C -->|freigegebener Modellstand| V["Converter · IFC"]
```

### Was ein Objekt behalten muss

| Daten | Festlegung |
|---|---|
| Identität | Dauerhafte `element_id` innerhalb des Projekts. Für bereits platzierte eindeutige Objekte die bestehende `objectInstanceId` weiterführen. Mapping für Altbestand explizit speichern. Keine ID aus Position, Bildschirmgrafik oder Listenindex ableiten. |
| Herkunft | Quelle CAD, Editor, bestätigte Erkennung oder Import mit Quellreferenz. Bei Vorlagen Typ, Version, Instanz und stabiler Schlüssel je Bestandteil. |
| Version | Monoton steigende Objektversion. Änderungen an Beziehungen erhöhen auch die Version des betroffenen Elternobjekts. Modellstand, Ansichtsrevision und Library-Version bleiben unterscheidbar. |
| Konstruktion | Typ, lokales Koordinatensystem, Basis- und Oberkante, Parameter, Skizzen, Operationen und Anker. Millimeter und Winkelkonvention werden im Vertrag benannt. |
| Beziehungen | Wand enthält Öffnung. Öffnung wird von Fenster gefüllt. Geschoss trägt Wand. Die Öffnung speichert Abstand zur gewählten Bezugskante, Breite, Brüstung und Höhe. |
| Material | Verweis auf eine feste Version und gespeicherte aufgelöste Werte für Aufbau, Darstellung und technische Daten. Änderungen können auf eine einzelne Instanz begrenzt werden. |
| Darstellung | Getrennte, neu erzeugbare Geometrien für Plan, detailliertes 3D und Ferndarstellung. Alle tragen Objekt-ID und Quellversion. |
| Austausch | Stabile externe Zuordnungen, Rolle, Klassifikation, zugrunde liegende Einheiten und nachvollziehbare Umwandlungen. |

Größere Geometrien werden nur am primären Objekt oder als unveränderliche, über einen Inhalts-Hash adressierte Ressource abgelegt. Weitere Chunks halten kompakte Verweise. Bei ausgelagerten Ressourcen muss der Inhalt vor dem Commit lesbar sein. Verwaiste Ressourcen lassen sich nach einer Schutzfrist bereinigen. Ein zentraler Modellbestand in Core wäre eine spätere, eigenständig zu beschließende Migration mit nur einem aktiven Schreibpfad.

### Koordinaten und Genauigkeit

- In CAD beschreibt die horizontale Ebene die Weltachsen X und Z. Y ist die Höhe. Neue 3D-Nachrichten verwenden benannte Komponenten und einen expliziten Koordinatenrahmen. Bestehende Punktpaare behalten ihre vereinbarte Bedeutung. Bei einer lotrechten Arbeitsebene werden Ursprung, zwei Basisvektoren und Normale mitgegeben.
- Exakte Geschosshöhe und Fußpunkt in mm getrennt von Zellindex und Anker speichern. Die vorhandene Regel `base_y = storey_base_y + 1` für die Platzierung über der Auflage bleibt im Altadapter. Das Raster darf eine 2.770-mm-Wand weder erhöhen noch auf ein ganzes Geschoss verschieben.
- Kartennord, Projektnord, lokale Modellkoordinaten, Bildschirm und Papiermaßstab werden an benannten Übergängen umgerechnet. Das bestehende North-up-Verhalten und der separate lokale Rahmen von CAD-Bridge-Importen haben je eigene Tests.
- Intern während der Konstruktion mit voller Rechengenauigkeit arbeiten. Rundung für die Anzeige folgt der Benutzereinstellung. Direkte Ganzmillimeter-Eingaben müssen nach erneutem Laden exakt erhalten sein. Als anfängliches Prüfkriterium für lokale Transformationen gelten höchstens 0,1 mm Abweichung nach Hin- und Rückrechnung im Musterprojekt. Georeferenzierung erhält eigene, separat gemessene Toleranzen.
- Große Weltpositionen für das Rendering um einen nahen Ursprung verschieben. Die Modellkoordinaten bleiben unverändert. Bildschirmfang, geometrische Verschmelzungstoleranz und Fertigungstoleranz sind getrennte Größen.

## 7. Schreibweg über Core und Chunk

### Bestehende Routen kompatibel erweitern

Den Einstieg `POST /api/v1/cad/commands` und die Weitergabe an `POST /api/v1/projects/<id>/commands/cad` zunächst beibehalten. In Core eine gemeinsame Funktion für Modellbefehle schaffen, die später auch der Editor über seinen Projektadapter aufrufen kann. Das bestehende CAD-Format 0.2 bleibt für den bisherigen Umfang lesbar. Neue Werkzeugaktionen benötigen explizit ausgehandelte Fähigkeiten.

**Beispiel für einen vorgeschlagenen Änderungsauftrag** nach Projektauflösung in Core, vor der Umsetzung in Chunk. Die abhängigen Objektversionen stammen aus dem geladenen Bearbeitungsstand. Die Beispiel-ID wird im echten Client pro Benutzeraktion neu erzeugt und bei Wiederholung beibehalten.

```json
{
  "contract_version": "vectoplan-model-command/0.2",
  "client_command_id": "cmd-example-72",
  "command": "transform_elements",
  "targets": ["W-01"],
  "expected_versions": {"W-01": 8, "O-01": 3, "F-01": 2},
  "parameters": {
    "operation": "translate",
    "frame": "project",
    "delta_mm": {"x": 0, "y": 0, "z": 300},
    "dependents": "move_with_host"
  }
}
```

Der Server ermittelt die vollständige Abhängigkeitsmenge selbst. Eine fehlende oder unerwartete Abhängigkeit löst eine neue Vorschau aus. Ein alter Client kann keinen unvollständigen Änderungsplan erzwingen.

### Ablauf und Fehlerfälle

1. CAD erzeugt den Entwurf und prüft einfache Grenzen. Die App liefert den autorisierten Projektkontext. Die beteiligten Services prüfen Schreibrecht, Projekt und Welt serverseitig. Ein Nur-Lesen-Zugang bleibt auch bei direkt gesendetem Befehl schreibgeschützt.
2. Core prüft die unterstützte Vertragsversion, IDs, Maße, Abhängigkeiten und Library-Versionen. Aus W-01, O-01 und F-01 entsteht ein gemeinsamer Änderungsplan mit alter und neuer Belegung. Ein Konflikt enthält die betroffenen IDs und aktuellen Versionen.
3. Chunk verarbeitet einen neuen atomaren Befehl, vorläufig `UpdateObjectBatch`. Dieser sperrt betroffene Objekte und alte sowie neue Zellbereiche in deterministischer Reihenfolge, kontrolliert Versionen, Eigentümer, Belegungsgrenzen und Kollisionen erneut und aktualisiert Referenzen, Geometrie, Indizes und Quittung in einer Transaktion. Jeder Fehler rollt den gesamten Schritt zurück. Beim Fenster gehört die primäre Wandbelegung der Wand. Die Öffnung ist ein Abzug, kein konkurrierender Vollblock.
4. Der Auftragsschlüssel umfasst Projekt, Welt und Befehls-ID. Dieselbe ID mit gleichem normalisiertem Inhalt liefert das vorige Ergebnis. Dieselbe ID mit verändertem Inhalt wird zurückgewiesen. Die Quittung enthält neue Versionen, betroffene IDs, alte und neue Chunk-Bereiche sowie die für Rücknahme nötigen Angaben.
5. Bei Antwortverlust fragt Core den vorhandenen Chunk-Statusweg `GET …/worlds/<world_id>/commands/<command_id>` ab. `unconfirmed` bleibt offen. Wiederholungen verwenden dieselbe ID. Nach einem Neustart gleicht Core offene Aufträge mit den dauerhaft gespeicherten Belegen ab. Bei dauerhaft unklarem Status bleibt der Vorgang sichtbar.
6. Erst nach Bestätigung aktualisiert Core seine Projektionen und meldet veränderte Bereiche an den Editor. Ein ausgefallener Benachrichtigungskanal wird erneut versucht. Ein erneuter Abruf mit Fingerprint und Versionen gleicht verpasste Ereignisse aus. Ein verspäteter älterer Stand darf eine neuere Ansicht nicht ersetzen.
7. Rückgängig erzeugt einen Gegenbefehl mit erwarteten aktuellen Versionen. Wiederholen ist ebenfalls eine neue Änderung. Bei zwischenzeitlichen Fremdänderungen sieht der Benutzer die betroffenen Bauteile. Die lokale Vorschauhistorie bleibt getrennt vom dauerhaften Befehlsjournal. Nur berechtigte Nutzer dürfen einen Vorgang rückgängig machen.

| Vorschlag für die Rückmeldung | Verhalten der Oberfläche |
|---|---|
| 200 mit `committed` | Bestätigte Objektstände übernehmen, neue Projektion laden, Auswahl erhalten. |
| 202 mit `pending` | Auftrag und Statusabfrage sichtbar halten. Keine doppelte Platzierung. Bestehende 0.2-Antworten nach `accepted` und `dispatch` auswerten. |
| 403 oder schreibgeschützt | Schreibaktion stoppen, Ursache anzeigen, Zeichnung weiter anzeigen. |
| 409 mit Konfliktdaten | Aktuelle Werte und eigenen Entwurf vergleichen, bewusst neu anwenden oder verwerfen. |
| 422 mit Feld und Grund | Ungültige Geometrie oder fachliche Regel am Werkzeug erklären. Keine automatische Wiederholung. |
| 5xx oder Zeitüberschreitung | Status ermitteln, im Zweifel denselben Auftrag erneut prüfen. Eine bereits bestätigte Änderung bleibt bestätigt. |

### Gemeinsame Regeln für WorldEdit

- **Freie Blöcke** bleiben im schnellen direkten Chunk-Pfad. Der Server prüft auch dort, ob eine Zelle zu einem geschützten Modellobjekt gehört.
- **Bauteil getroffen** bietet im Editor wenige passende Aktionen wie Fenster einsetzen, Höhe ändern, Oberfläche streichen oder ganzes Bauteil entfernen. Komplexe Änderungen öffnen CAD mit Projekt, Geschoss und Objekt-ID.
- **Block aus einer Wand herausnehmen** erzeugt zunächst eine Vorschau für eine lokale Aussparung. Bei mehrdeutigem Treffer muss der Nutzer den betroffenen Körper wählen. Bei unzulässigem Eingriff bleibt das Modell erhalten. Eine freie Blockkopie ist eine ausdrückliche Alternative mit Hinweis auf verlorene Bauteilbezüge.
- **Gemischte Auswahl** aus Zellen und Objekten wird vor dem Speichern auf vollständige atomare Unterstützung geprüft. Bis gemischte Befehle verfügbar sind, die Auswahl trennen lassen. Keine teilweise ausgeführte Löschung.
- **Weltänderungen durch alte Clients** dürfen geschützte Objekte auch über ältere Wege nicht beschädigen. Die Schutzprüfung in Chunk ist Voraussetzung für die erste gemeinsame Schreibfreigabe.

## 8. Materialien, Bauteile und Gebäudevorlagen

### Drei getrennte Entscheidungen im Inspektor

| Einstellung | Beispiel | Was neu berechnet wird |
|---|---|---|
| Baustoff einer Schicht | Mauerwerk durch einen freigegebenen anderen Baustoff ersetzen | Technische Daten, Schraffur, ggf. abgeleitete Werte und Mengen nach Material |
| Schichtaufbau | 160 mm Dämmung auf 180 mm erhöhen | Dicke, Innenkante, Anschlüsse, Öffnungslaibungen, Flächen und Volumen |
| Erscheinungsbild | Außenputz in einem anderen Farbton | Darstellung und gegebenenfalls Oberflächenauswertung. Kernvolumen und Materialkennwerte bleiben gleich. |

Jeder Eintrag referenziert eine stabile Material-ID und Katalogversion. Technische Kennwerte brauchen Wert, Einheit, Quelle, Gültigkeitsbereich und Versionsstand. Fehlende Werte bleiben „unbekannt“. Ein grauer Platzhalter liefert keinen erfundenen Wärmeleitwert. 2D-Muster, 3D-Textur, Texturmaßstab und Drehrichtung sind Darstellungsdaten desselben Materials.

Im Inspektor zeigt eine kleine Schnittvorschau die Reihenfolge von innen nach außen mit Dicken und Bezugslinie. Die Summe bestimmt die Wanddicke. Bei Eingabe einer neuen Gesamtdicke muss genau eine freigegebene variable Schicht gewählt sein, sonst öffnet sich die Schichtliste. „Nur dieses Bauteil“, „Ausgewählte Bauteile“ und „Neue Typversion“ haben getrennte Auswirkungen. Vor einer Typaktualisierung zeigt CAD die Zahl betroffener Instanzen und abweichende Einzelwerte.

### Material durch alle Services verfolgen

1. Library liefert Definition, Version, zulässige Rollen, Darstellung und zugehörige Varianten. Den bisherigen [CAD-Katalogadapter](../services/vectoplan-cad/src/library/client.py) so erweitern, dass diese Angaben beim Normalisieren erhalten bleiben.
2. CAD löst eine Vorschau aus dem gewählten Aufbau auf. Core prüft die Referenzen und hält die verwendeten Werte im Objektstand fest. Der vorhandene Fallback-Katalog ist als solcher erkennbar. Ungeprüfte Platzhalter werden nicht unbemerkt produktive Materialien.
3. Chunk überträgt kompakte Referenzen im Objekt. Der [Editor](../services/vectoplan-editor/src/frontend/render/material_appearance_registry.ts) unterscheidet beim Zwischenspeichern mindestens Materialversion, Variante und konkrete Oberflächenzuweisung. Zwei Fenster desselben Typs dürfen verschiedene Farben haben.
4. Schnitt, Modell und Stückliste verwenden dieselben Schicht-IDs. Bei fehlender Textur bleibt die Konstruktion erhalten. Die Oberfläche zeigt eine Ersatzfarbe und kennzeichnet das fehlende Asset.

### Vom Einzelteil zum Gebäudeprogramm

- **Family** definiert lokale Achsen, Einfügepunkt, Maße, zulässige Parameter, Materialplätze, Anschlüsse und Regeln. Eine Variante legt konkrete Standardwerte fest. Eine platzierte Instanz kann erlaubte Werte überschreiben.
- **Baugruppe** verbindet mehrere Teile. Beim Fenster steuert die lichte Breite die passenden Rahmen- und Glasabmessungen. Die Baugruppe prüft, ob die verbleibende Fläche positiv ist. Eine Vorschau testet minimale, typische und maximale zulässige Werte.
- **Gebäudevorlage** kombiniert Grundriss, Geschosse und wiederverwendbare Gruppen. Dach, Außenwand und Decke beziehen sich auf dieselbe Kontur. Vorlagen verwenden deklarative Regeln mit Einheiten, zulässigen Abhängigkeiten und begrenzter Auswertung. Zyklische oder unvollständige Regeln werden vor der Veröffentlichung gemeldet.
- **Gebäudeprogramm** nimmt einen WorldEdit-Pfad oder ein Polygon entgegen. Der bestehende Linien-Brush bekommt zunächst genau eine selbst erstellte Vorlage für eine Reihenhauszeile. Im Editor wählt man nur Vorlage, Pfad, Geschosse und Materialvariante. Erweiterte Regeln liegen in CAD.

**Regeneration ohne Verlust eigener Änderungen.** Jeder erzeugte Bestandteil erhält einen stabilen Schlüssel aus der Vorlage und seiner Instanz, unabhängig von seiner Listenposition. Für die Neuberechnung vergleicht Core bisherigen Vorlagenstand, neuen Vorlagenstand und individuelle Änderungen. Unberührte Teile werden aktualisiert, eigene Werte bleiben erhalten. Entfällt ein individuell bearbeiteter Balkon, kann man ihn freistellen, zuordnen oder bewusst entfernen. Erst eine bestätigte Differenzliste wird gespeichert. Für sehr große Gruppen vorab die Chunk-Grenzen prüfen und Aufträge oberhalb der sicheren Größe vorerst ablehnen.

## 9. Kompatibilität und BIM

### Verhalten nach Herkunft

| Inhalt | CAD 2D | CAD 3D | Editor | Austausch und Erhalt |
|---|---|---|---|---|
| Freie Rasterzellen | Abgeleitete Kontur mit Herkunft | Blockdarstellung | Direkt baubar | Nur bestätigte Bauteile fachlich zuordnen |
| Bestehende CAD-Wand | Vorhandene Maße und Bezugslinie | Exakte Geometrie, falls verfügbar | Präzise Nahdarstellung | Fehlende Schichten als unbekannt kennzeichnen |
| Neues Bauteil mit Öffnung | Schnitt, Achse, Maße, Symbol | Änderbarer Körper mit echtem Ausschnitt | Platzieren, Material, einfache Änderungen | Rolle, stabile ID, Beziehungen, Material und Geometrie |
| Freier Volumenkörper | Schnitt und Projektion | Skizze und Operationsfolge | Platzieren, bewegen, freigegebene Parameter | Geometrie plus bestätigte Klasse oder dokumentierte Ersatzdarstellung |
| Parametrisches Dach | Vorhandene Dachwerkzeuge | Flächen und bearbeitbare Griffe | Bisheriges Dachwerkzeug | Eingaben und Berechnungsversion erhalten |
| Anmerkung, Maß oder Hilfslinie | Ansichts- oder Blattbezug | Optionales Overlay | Keine Blockbelegung | Nur an vereinbarte Planformate übergeben |
| Import aus CAD-Bridge | Schreibgeschützte Referenz | Vorschau bei vorhandener Geometrie | Erst nach bestätigter Übernahme | Originaldatei, Einheiten, Bezug und Quell-ID erhalten |
| Unbekannte neuere Objektversion | Letzte kompatible Ansicht mit Hinweis | Ersatzdarstellung mit Hinweis | Schreibschutz für dieses Objekt | Rohdaten erhalten, keine verlustbehaftete Neuspeicherung |

### BIM früh mitdenken

1. **Ab M0** eine Zuordnungstabelle für Bauteil-ID, Projekt, Gebäude, Geschoss, Typ, Instanz, Material und Beziehungen pflegen. Bei Export stabile IFC-GlobalIds pro Objekt abbilden. Beim Kopieren neue IDs, bei Lageänderung bestehende IDs verwenden.
2. **Ab M3** einen schreibgeschützten Exportstand aus bestätigten Objektversionen zusammenstellen. Export und Mengen beziehen sich auf denselben Stand. Eine zwischenzeitliche Änderung kennzeichnet das Ergebnis als älter. Ein halbfertiger Entwurf bleibt ausgeschlossen.
3. **Ab M4** einen kleinen IFC-Test mit W-01, O-01 und F-01 vorziehen. Die Wand wird als `IfcWall`, die Aussparung als `IfcOpeningElement` und das eingesetzte Fenster als `IfcWindow` abgebildet. Die Beziehungen folgen dem [buildingSMART-Modell für Öffnungen](https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/IfcOpeningElement.htm). Die [Anordnung der Materialschichten](https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/IfcMaterialLayerSetUsage.htm) muss zur Bezugslinie und Gesamtdicke passen.
4. **In M7** Zielversion und unterstützte Empfänger mit einer echten Beispieldatei festlegen. Als ersten Kandidaten IFC4 prüfen, passend zum vorhandenen Referenzexport. Die verlinkten Begriffsdefinitionen stammen aus IFC 4.3. Den tatsächlich gewählten Vertrag gesondert gegen sein Schema testen. Für ein nicht unterstütztes Sonderteil eine erkennbare Ersatzdarstellung mit Verlustbericht anbieten.
5. **Nachweis** durch erneutes Einlesen und einen unabhängigen Betrachter. Anzahl und Klassen, Öffnungsbeziehung, Schichtreihenfolge, drei Kontrollmaße, Einheiten, Geschoss, Lage und IDs vergleichen. Nach Verschieben erneut exportieren. Gleiche Instanz behält die ID. Ein erfolgreicher Dateiexport garantiert keine übertragbare parametrische Bearbeitung im Zielprogramm.

Für PDF prüfen wir eine 5.200-mm-Strecke bei 1∶50 als 104 mm auf dem Blatt, unabhängig vom Browserzoom. DXF bekommt einen eigenen Referenzfall für Einheiten, Layer, Linien, Bögen und Texte. DWG bleibt gesondert ausgewiesen, bis ein getesteter Adapter tatsächlich Dateien erzeugt. LV, Energie und Statik lesen freigegebene Bauteilstände mit Quellen und Einheiten. Ergebnisse betroffener Fachberechnungen werden bei relevanten Änderungen als veraltet markiert.

## 10. Arbeitspakete in Ausführungsreihenfolge

Jede Zeile beschreibt einen einzeln prüfbaren Änderungsschritt. Die Kürzel dienen zur Zuordnung von Tests, Änderungen und offenen Fragen. Alle Kästchen sind zu Beginn offen.

### M0 · Ausgangsstand und Verträge

- [ ] **00.1 · Ausgangsläufe dokumentieren.** CAD-Python- und Node-Tests, Core-Befehlstests und die relevanten Chunk-Tests je Repository ausführen. Versionen und lokale Änderungen festhalten. Bestehende Funktionen in einem isolierten Testprojekt vorführen. Testdaten nie aus einem persönlichen Nutzerprojekt verändern.
- [ ] **00.2 · Fähigkeiten abgleichen.** Schema, Python-Befehlsliste, Bootstrap, UI-Aktionen und Core-Übersetzung maschinell vergleichen. Zwischen `local`, `shared`, `read_only` und `unsupported` unterscheiden. `delete_selection` samt Zielvalidierung im Schema abdecken. `update_room` für verbundene Projekte bis zur Implementierung sichtbar sperren. Im Musterbetrieb klar lokal kennzeichnen.
- [ ] **00.3 · Messfälle anlegen.** Haus A, gedrehte Kellerwand, Altobjekt mit Zellbelegung, reines Zellmodell, Dach und dokumentbasierter Import. Für jeden Fall Geometrie, IDs und erwartete Wirkung pro Ansicht versionieren.
- [ ] **00.4 · Fehler weiterreichen.** Die pauschale Umwandlung von Core-Fehlern in 502 schrittweise ersetzen. Ablehnung, Versionskonflikt und Wiederholbarkeit testen. Ein fachlich abgelehnter Befehl erzeugt genau eine Anfrage.

### M1 · Bedienung und präzises 2D

- [ ] **01.1 · Kleine Modulgrenzen schaffen.** In `static/cad/js/` zunächst Auswahl, Werkzeugzustand, Eingabe und Befehlsversand über schmale Schnittstellen aus `main.js` lösen. Vorhandene [Zeichengeometrie](../services/vectoplan-cad/static/cad/js/drafting_geometry.js) und [Platzierungslogik](../services/vectoplan-cad/static/cad/js/edit_placement_geometry.js) nutzen. Bestehende Einstiegspunkte und Tastaturtests erhalten.
- [ ] **01.2 · Arbeitsfläche aufbauen.** [Template](../services/vectoplan-cad/templates/cad/index.html), Werkzeugleiste, Inspektor, Status und Bereich für Ansichten. Alle neuen Texte über die vorhandene Übersetzungslogik führen. Optionen ohne verfügbare Funktion ausblenden oder mit konkretem Grund deaktivieren.
- [ ] **01.3 · Ein Werkzeug vollständig umstellen.** Wand zeichnen, Seite wechseln, Kette fortsetzen, orthogonal oder mit Winkel eingeben, mit Esc abbrechen. Danach Verschieben, Kopieren und Öffnung auf dieselbe Eingabeführung umstellen.
- [ ] **01.4 · Präzision nachweisen.** Nah beieinanderliegende Fangpunkte, gespiegelte Wand, Zoom während Eingabe, m/cm/mm, kleine und große Koordinaten, Nordausrichtung sowie Fehlversuch während Hintergrundaktualisierung prüfen.

### M2 · 3D im CAD-Arbeitsplatz

- [ ] **02.1 · Modellansicht ergänzen.** Core liefert für das aktive Geschoss eine kompakte Beschreibung mit Objekt-ID, Version, Kontur, Höhen, Öffnungen und Materialbezug. Die 2D-Projektion bleibt kompatibel. Sind Daten unvollständig, Ersatzdarstellung und Grund zeigen.
- [ ] **02.2 · 3D gezielt laden.** Three.js als lokale, fest versionierte Abhängigkeit erst bei Bedarf laden. Einen kleinen reproduzierbaren Build im CAD-Container vorsehen. Keine Editor-Anwendung in CAD einbetten. Die bisherige Content-Security-Policy und den Start ohne 3D-Abhängigkeit prüfen.
- [ ] **02.3 · Kamera und Auswahl.** Orthografische Ansicht, Perspektive, Orbit um die Auswahl, Pan, Zoom, Draufsicht und Schnitt. In beiden Richtungen über Objekt-IDs auswählen. Ein geteilter Entwurf, zwei unabhängige Kameras. Ein Wechsel des Geschosses verwirft veraltete Ladeergebnisse.
- [ ] **02.4 · 3D-Griff für Wandhöhe.** Zunächst lokal ziehen, exakt eintippen und abbrechen. In 2D ändern sich Höhenangabe und Schnittdarstellung, falls die Schnittebene betroffen ist. Im Nur-Lesen-Modus sind allein Navigation, Auswahl und Messung aktiv.

### M3 · Schreibweg und dauerhaftes Bearbeiten

- [ ] **03.1 · Schreibvertrag festlegen.** Objektversionen, IDs, Befehlsschlüssel, Rechte, Status, Fehler und Abhängigkeiten mit gemeinsamem Testdatensatz in CAD, Core und Chunk prüfen. Die bestehende Schnittstelle für alte Befehle weiterhin testen.
- [ ] **03.2 · Chunk erweitern.** Neuen Aktualisierungspfad neben [bestehender Stapellogik](../services/vectoplan-chunk/tests/test_object_batch.py) implementieren. Belegung innerhalb einer Zelle, Wechsel über Zell- und Chunk-Grenzen, negatives Y, Kollision, Rollback und doppelte Zustellung prüfen. Schutz auch für direkte Zellbefehle testen.
- [ ] **03.3 · Core koordiniert.** Einen Befehlsplaner zwischen [Route](../services/vectoplan-core/routes/translations.py), [Übersetzer](../services/vectoplan-core/src/conversion/cad_to_chunk.py) und [Chunk-Client](../services/vectoplan-core/src/clients/chunk_client.py) einsetzen. Zuerst Wandhöhe, dann Translation mit abhängigen Objekten, anschließend Raumbezeichnung. Bei Ausfall nach dem Commit über den Statusweg wieder anknüpfen.
- [ ] **03.4 · CAD anschließen.** Neue Befehle nur bei gemeldeter Unterstützung aktivieren. Temporäre Vorschau gegen bestätigte IDs austauschen. Bei Ablehnung bleiben Entwurf und Fehler sichtbar. Lokalen Verlauf und Projektjournal getrennt darstellen.
- [ ] **03.5 · Wiederholen und weitere Befehle.** Gegenbefehle, Kopie mit ID-Zuordnung, Drehung, Spiegelung und Löschung mit Abhängigkeiten umsetzen. Eine gespiegelte Tür erhält eine fachlich geprüfte Anschlagrichtung. Maßketten folgen ihren Referenzen. Durch veraltete Bezüge ungültige Maße markieren.

### M4 · Bauteile, Material und Editor

- [ ] **04.1 · Bezug und Öffnungen.** Öffnung als Kind der Wand, Fenster als Füllung modellieren. Brüstung, Abstand vom Anfang oder Ende, Wandrichtung und zulässige Grenzen prüfen. Schnittlinie, Laibung und Durchblick für Haus A vergleichen.
- [ ] **04.2 · Materialaufbau.** Die vier Schichten aus Haus A über Library, Core und Chunk sichtbar machen. Eigenschaften pro Typ und Instanz trennen. 2D-Schraffuren, 3D-Flächen, Materialwechsel und erste Mengen testen.
- [ ] **04.3 · WorldEdit integrieren.** Eine Fensterplatzierung und eine Oberflächenänderung im Editor auslösen. Über Core bestätigen und in beiden CAD-Ansichten verfolgen. Einen unzulässigen Blockeingriff am geschützten Objekt mit verständlicher Rückmeldung abweisen.
- [ ] **04.4 · Erste gemeinsame Freigabe.** Alle sieben Schritte aus Abschnitt 3, Neustart nach verloren gegangener Antwort, Altprojekt und erster IFC-Modelltest. Erst danach weitere Objekttypen freigeben. L-, T- und X-Anschlüsse einzeln mit Schichtregeln ergänzen.

### M5 bis M7 · Ausbau nach dem ersten durchgängigen Projekt

- [ ] **05.1 · Skizze und Extrusion.** Ebenenwahl, Punkt- und Kantenmodus, geschlossener Umriss, Innenring, Extrusionsgriff und numerische Distanz. Selbstschnitt, Nullkante und außerhalb liegenden Durchbruch am verursachenden Segment anzeigen.
- [ ] **05.2 · Änderbare Form.** Operationsliste mit Reihenfolge, Versionsstand und Fehlerposition. Profiländerungen berechnen nur abhängige Schritte neu. Beim Fehlschlag bleibt die letzte gültige Form sichtbar. Balkon B-01 einschließlich Editor und Speicherung abnehmen.
- [ ] **05.3 · Erweiterte Modellierung.** Geometriekern vergleichen, danach Vereinigung, Differenz, Schnittmenge, Fase, Rundung und Pfadprofile einzeln nach Abnahmetest freigeben. Freies Verziehen eines Netzes nur mit expliziter Konvertierung einplanen.
- [ ] **06.1 · Bauteilwerkstatt.** Aus Auswahl eine neue Family erstellen, Ursprung und Anschlüsse setzen, Parameter sowie Materialplätze freigeben. Vorschau mit Grenzwerten, private Speicherung in der Library, neue Version statt Überschreiben veröffentlichter Vorlagen.
- [ ] **06.2 · Inventar und Gebäudeprogramm.** Fenster, Balkon und anschließend Reihenhaus als abgestufte Beispiele. Drei Häuser erzeugen, mittleres Haus individuell ändern, Pfad verlängern und Vorlagenversion wechseln. Kontrollieren, dass die Anpassung erhalten bleibt.
- [ ] **07.1 · Pläne und Ausgaben.** Ansichten mit Modellrevision, Schnittlage und Maßstab an ein Blatt binden. PDF und DXF erst bei vorhandenem, lesbarem Ergebnis freigeben. IFC-Modelltest aus M4 um Gebäude, Geschosse, weitere Typen und Verlustbericht erweitern.
- [ ] **07.2 · Fachservices.** Mengen nach Schicht und Geschoss bereitstellen. LV, Energie und Statik erhalten für ihren Zweck geeignete, versionierte Informationen mit dokumentierten Lücken. Eine fehlende technische Eigenschaft darf kein scheinbar gültiges Rechenergebnis erzeugen.

## 11. Tests, Leistung und Einführung

### Pflichtfälle je betroffener Änderung

| Prüffall | Erwartung | Einstieg |
|---|---|---|
| 2D-Zeichnen, Referenz, Winkel, Einheiten | Identischer Wert bei Klick, Direkteingabe und erneutem Laden | [Zeichentests](../services/vectoplan-cad/tests/drafting_workflow.test.cjs) und [Wandfang](../services/vectoplan-cad/tests/wall_snap_geometry.test.cjs) |
| Erste Projektion fehlschlägt, danach erneut laden | Kein scheinbar leeres Projekt, vorhandene Szene bleibt erhalten | [Workspace-Tests](../services/vectoplan-cad/tests/workspace_loading.test.cjs) und [Core-Client](../services/vectoplan-cad/tests/test_core_client.py) |
| Geometrie von CAD nach Chunk und zurück | IDs, echte Dicke, Höhe, Öffnung und Ausrichtung bleiben erhalten | [Core-Befehle](../services/vectoplan-core/tests/test_cad_commands.py) und [Geometrie](../services/vectoplan-core/tests/test_cad_drafting_geometry.py) |
| Kollision im letzten Teil eines Stapels | Kein Objekt, kein Index und keine Zelle bleibt teilweise verändert | [ObjectBatch](../services/vectoplan-chunk/tests/test_object_batch.py) und [Persistenz](../services/vectoplan-chunk/tests/test_semantic_object_persistence_integration.py) |
| Zwei Anwender oder zweimal dieselbe Anfrage | Konflikt bei fremder Version, exakt ein Ergebnis für denselben Auftrag | Neuer Integrationstest mit zwei Sitzungen, verlorenem HTTP-Ergebnis und Neustart von Core |
| Laden über eine Chunk-Grenze oder nach Cacheverdrängung | Genau eine sichtbare Wand je Objekt, kein doppelter Blockkörper, korrektes Auswählen | [Semantische Referenzen](../services/vectoplan-editor/tests/semantic_object_refs.test.ts) und [Rendervertrag](../services/vectoplan-editor/docs/render-architecture.md) |
| Material oder Vorlage ändert sich | Existierendes Projekt bleibt reproduzierbar, gewählte Aktualisierung erhält Einzeländerungen | [Library-Test](../services/vectoplan-library/tests/test_parametric_geometry_contract.py) und [Brush-Tests](../services/vectoplan-editor/tests/line_brush_building_programs.test.ts) |
| Ausgabe und ältere Clients | Einlesbare Datei mit Ergebnisbericht, alte Ansichten beschädigen keine neuen Eigenschaften | Testimport und freigegebene Beispiele je Version |

Die folgenden Befehle gelten aus dem jeweiligen Serviceverzeichnis in einer vorbereiteten Entwicklungsumgebung. Die Repositories haben gleichnamige Python-Module. Testläufe in getrennten Prozessen ausführen. Für Datenbanktests ausschließlich eine eigene verwerfbare Datenbank verwenden. Die [Core-Testeinrichtung](../services/vectoplan-core/tests/conftest.py) entfernt und erstellt Tabellen. Chunk-Integrationstests benötigen zusätzlich ihre explizite Testfreigabe. Übersprungene Fälle separat ausweisen.

```powershell
# vectoplan-cad
python -B -m pytest -q -p no:cacheprovider
$cadTests = Get-ChildItem -Path .\tests -Filter '*.test.cjs' -File | ForEach-Object { $_.FullName }
node --test @cadTests

# vectoplan-core mit isolierter Testdatenbank
python -B -m pytest -q -p no:cacheprovider tests/test_cad_commands.py tests/test_cad_drafting_geometry.py tests/test_projection_safety.py

# vectoplan-chunk mit isolierter Testdatenbank
python -B -m pytest -q -p no:cacheprovider tests/test_object_batch.py tests/test_object_cell_ownership.py tests/test_semantic_object_persistence_integration.py

# vectoplan-editor nach Änderungen am Frontend
npm run check
```

In der ersten Bestandsaufnahme bestanden 173 Python- und 51 Node-Tests im CAD-Service. Das ist eine Ausgangsmessung. Die neue Integration braucht eigene End-to-End-Fälle über App, CAD, Core, Chunk und Editor mit echter Persistenz. Ein Test mit simuliertem Core weist ausschließlich das Verhalten des CAD-Clients nach.

### Interaktive Leistung

- M0 misst zuerst die bestehende Grundrissansicht. Dann dieselben Projekte bei ausgeschalteter, geteilter und alleiniger 3D-Ansicht vergleichen. Szenarien sind Haus A, ein Testgeschoss mit 1.000 Elementen und eine größere Szene mit 10.000 Elementen. Projektstand, Browser, GPU, Auflösung und kalten oder warmen Cache angeben.
- Vorläufiges Ziel für das Testgeschoss ist eine sichtbare lokale Reaktion beim Ziehen innerhalb von 50 ms für 95 Prozent der Eingaben. Zusätzlich Bildzeiten p95 und p99, langsamstes Bild, Heap, Geometriespeicher, Anzahl Netzaufrufe und Zeit bis zur aktuellen Projektion erfassen. Nach erster Messung Ziele und Testhardware festhalten.
- Zeigerbewegung, Pan und Zoom lösen keinen Modellschreibzugriff aus. Nur betroffene Objekte neu berechnen. Teure Arbeiten bündeln oder abbrechen, überholte Ergebnisse anhand von Projekt, Version und Anforderungsnummer verwerfen. Nach zehn Projektwechseln dürfen Ressourcen alter Ansichten nicht kontinuierlich anwachsen.
- Im Editor gelten die [Leistungsregeln](../services/vectoplan-editor/AGENTS.md). Vor Änderungen die Renderarchitektur lesen. Teure Berechnungen in den vorhandenen Workerpfaden halten. Bei betroffenen Compiler-Abhängigkeiten die Compilerversion gezielt erhöhen, dann `npm run performance:accept-compiler` und `npm run check` ausführen. Leistungsgrenzen und Messbedingungen im Änderungsbericht angeben.

### Einführung in sicheren Schritten

1. **Nur lesen.** Versionen und Fähigkeiten melden. Alte Projekte mit bisherigem und neuem Leser vergleichen. Weder beim Öffnen noch beim Rendern Daten migrieren. Vor einer späteren Migration den betroffenen Datenbestand sichern und Wiederherstellung an einer Kopie prüfen.
2. **Neue Ansicht optional aktivieren.** Getrennte Schalter für CAD-Arbeitsfläche, 3D, gemeinsame Objektänderungen, Materialaufbau und freie Formen. Die Oberfläche zeigt nur die Schnittmenge der Fähigkeiten von Client, Core, Chunk und Projektrolle.
3. **Schreibweg im Musterprojekt.** Erst Chunk mit rückwärtskompatiblen Datenfeldern und Schutzregeln, dann Core, anschließend CAD und Editor ausrollen. Bestehende Create-Befehle testen. Neue Änderungen nur nach Versionsprüfung zulassen.
4. **Ausweitung pro Projekt.** Beim ersten Bearbeiten eines Altobjekts eine Zuordnung anzeigen. Falls eine eindeutige ID, die Lage oder der Materialaufbau unsicher ist, bleibt der Bestand lesbar und die Bestätigung offen. Alte Nutzerdaten werden nicht durch Öffnen des Projekts umgeschrieben.
5. **Rückfall.** Neue Schreibaktionen deaktivieren, bereits gesendete Aufträge über Quittungen auflösen und die alte 2D-Ansicht anbieten. Neue Objektdaten und Schutzregeln bleiben lesbar. Ein Altclient darf ihnen unbekannte Felder nicht beim Speichern entfernen. Bei fehlerhafter Migration den geprüften Wiederherstellungsplan anwenden.

### Wann ein Arbeitspaket fertig ist

Der zugehörige Ablauf ist in einem Musterprojekt reproduzierbar. Fehlerfälle, Abbruch, Auswahl nach erneutem Laden und mindestens ein vorhandener WorldEdit-Ablauf sind geprüft. Geänderte Verträge liegen mit Beispiel und Regressionstest vor. Der Änderungsbericht nennt beteiligte Repositories, aktivierte Funktionen, ausgelassene Tests und den Rückweg. Bei Serviceänderungen werden zuerst die Änderungen in den jeweiligen Submodulen und anschließend die zusammengehörigen Revisionen des übergeordneten Stands dokumentiert.

## 12. Erste Änderung und offene Entscheidungen

**Der nächste Entwicklungsschritt ist 00.1–00.2.** Das erste kleine Ergebnis ist eine verlässliche Anzeige direkt am Werkzeug, ob eine Aktion in diesem Projekt gespeichert werden kann. Das vermindert heute schon Missverständnisse und liefert die Grundlage für neue 3D-Werkzeuge.

1. Bestehenden CAD-Stand einschließlich lokaler Dateien für Zeichenwerkzeuge und Tests sichern und die Testausgangslage reproduzieren. CAD und Core sind eigenständige Git-Arbeitsstände. Fremde Änderungen separat erhalten.
2. Aus [CAD-Befehlen](../services/vectoplan-cad/src/commands/service.py), [Bootstrap](../services/vectoplan-cad/src/projection/service.py), Schema und Core-Übersetzung eine gemeinsame Testmatrix erzeugen. Das erste Beispiel umfasst `create_wall`, `update_room`, `delete_selection`, `create_line` und `update_roof`.
3. Nur die beiden konkret nachgewiesenen Abweichungen korrigieren. Löschen im Schema ergänzen. Das Umbenennen eines Raums in einem verknüpften Projekt bis zur echten Unterstützung sperren und den Grund am Feld anzeigen. Lokales Zeichnen und Raumänderungen im Musterfall erhalten.
4. Mit verbundenem Projekt, Musterprojekt, schreibgeschütztem Import und nicht erreichbarem Core prüfen. Ein gesperrtes Werkzeug sendet keinen Schreibbefehl. Ein nur lokaler Entwurf zeigt keinen Speichererfolg. Vorhandene Wand- und Dachabläufe bleiben grün.

| Entscheidung | Voreinstellung für den Versuch | Woran wir sie überprüfen |
|---|---|---|
| Sofortige 3D-Ansicht beim Start | 2D zuerst, optionale geteilte Ansicht | Startaufwand, Platz im eingebetteten Fenster, Wechselzeit |
| Präzises Objekt trifft Blockwerkzeug | Vorschau für Aussparung, bei Mehrdeutigkeit Auswahl verlangen | Keine unbeabsichtigte Umwandlung oder doppelte Wand in beiden Ansichten |
| Lage der Modellwahrheit | Core führt fachlich, Chunk bestätigt platziertes Objekt samt Belegung | Atomarität, Revisionen, Abfragezeit, Wiederherstellung nach Ausfall |
| Komplexer Geometriekern | Entscheidung nach B-01 und den Grenzfällen in M5 | Genauigkeit, Fehlverhalten, Laufzeit und Betriebsaufwand |
| Umfang der BIM-Freigabe | Wand, Öffnung, Fenster und Schichten zuerst | Ein unabhängiger Empfänger erkennt Klassen, Beziehungen und Maße |

**Leitfrage für jede Erweiterung** ist, ob der Nutzer sein Objekt morgen in der jeweils anderen Ansicht noch versteht, unverändert wiederfindet und mit den vorgesehenen Werkzeugen weiterbearbeiten kann.
