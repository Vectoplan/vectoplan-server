# CAD, WorldEdit und CAD Bridge: Bestandsanalyse und Änderungen

Stand: 12. September 2026. Grundlage sind Quellcode, Konfiguration und Schnittstellen aller 13 Verzeichnisse unter `services/`, die vorhandenen Tests sowie das laufende Berliner Projekt aus dem Screenshot. Die vertiefte Laufzeitprüfung betrifft CAD, Core, Chunk und Converter. Andere Fachservices wurden strukturell geprüft, nicht vollständig fachlich getestet.

## 1. Ergebnis für die Architektur

Die im Auftrag „Bright“ genannte Austauschdatei existiert bereits als **`.cadbridge`** im Converter. Ihr Modellvertrag heißt **`cad-bridge-model/0.1`**. Ein weiteres Dateiformat namens Bright würde dieselben Aufgaben doppelt lösen.

CAD ist serverseitig zustandslos und liest Core-Projektionen. Core speichert Projekte, importierte Dokumente und versionierte Projektionen. Für die gebauten 3D-Objekte ist derzeit allerdings **Chunk der dauerhafte Modellspeicher**; Core leitet daraus ein Konstruktionsmodell ab. Der gewünschte Zustand „Core verwaltet alle fachlichen Bauteile und Chunk/CAD sind daraus abgeleitete Ansichten“ ist noch kein durchgängig implementierter Vertrag.

```mermaid
flowchart LR
  App[App: Projekt und Berechtigungen] --> Editor[Editor: 3D und WorldEdit]
  App --> CAD[CAD: 2D-Arbeitsfläche]
  Editor -->|Commands, ObjectBatch| Chunk[(Chunk: Objekte, Zellen, Metadaten)]
  Library[Library: Familien und reale Maße] --> Editor
  Chunk -->|Placements und Weltkontext| Core[(Core: Dokumente und Projektionen)]
  Core -->|cad-projection| CAD
  CAD -->|semantische CAD-Commands| Core
  Core -->|PlaceObject / RemoveObject| Chunk
  Core -->|Invalidierung| Editor
  Native[IFC / DXF / native Quellen] --> Converter[Converter]
  Converter -->|validiertes cad-bridge-model| Core
  Core -.->|expliziter Chunk-Plan, noch ohne Ausführung| Chunk
  Geo[OpenLayer / Geodaten] --> App
  Geo --> Chunk
```

Die gestrichelte Verbindung ist absichtlich als noch nicht ausführender Importpfad gekennzeichnet. Der bestehende CAD-Command-Pfad darüber schreibt dagegen bereits nach Chunk.

## 2. Die 13 Services

| Service | Aufgabe und Zusammenhang |
| --- | --- |
| `vectoplan-app` | Projektverwaltung, Zugriffsrechte, stabile Projekt-IDs und Zuordnung der Service-Projekte; bindet Arbeitsflächen ein und übergibt Projekt-/Grundstückskontext. |
| `vectoplan-editor` | 3D-Oberfläche mit Three.js, WorldEdit-Systemen, Werkzeugzuständen, Vorschauen, Multiplayer und Chunk-Kommunikation. Enthält außerdem eine eigene Converter-Review. |
| `vectoplan-chunk` | Persistente Welt, Chunk-Daten und Objektinstanzen mit belegten Zellen, Footprints und semantischen Metadaten. Verarbeitet Commands, Objektbatches und Weltkontext. |
| `vectoplan-core` | Projektzuordnung, Importquellen, Konstruktionsanalyse, 2D-Projektionen und Revisionen. Übersetzt den vorhandenen semantischen CAD-Command-Teilumfang in Chunk-Commands. |
| `vectoplan-cad` | Zustandsloser Flask-Dienst mit Scene-Normalisierung und SVG-Oberfläche. Lokale Entwürfe/Undo im Browser sind teilweise noch nicht dauerhaft synchronisierte Modelländerungen. |
| `vectoplan-converter` | Import-/Exportadapter, native Quelldateien, `.cadbridge`-Pakete, validiertes neutrales Modell und Konvertierungsjobs. Nun intern an Core angebunden. |
| `vectoplan-openLayer` | Karten-/Geodaten, räumlich begrenzte Abfragen und Grundstücksbezug. Geografischer Bezug und lokales Bauraster müssen ausdrücklich transformiert werden. |
| `vectoplan-library` | Bauteilfamilien, Varianten, reale Abmessungen und technische Darstellungsprofile. Die im Editor verwendete Katalog-/Inventarstruktur liefert fachliche Bedeutung zusätzlich zur Voxelbelegung. |
| `vectoplan-filecloud` | Projektdateien und Ingest-Schnittstellen. Der neue Core-Import verwendet zunächst den vorhandenen Core-Dokumentspeicher; automatische Filecloud-Eingangssynchronisierung ist nicht ergänzt. |
| `vectoplan-lv` | Eigenständige Leistungsverzeichnis-, Mengen- und GAEB-Verträge mit eigener Persistenz. Kein Bestandteil jedes CAD-Renderdurchlaufs. |
| `vectoplan-energie` | Fachberechnungen und Einbettung von Modellansichten. Keine zentrale Modellschreibschicht für Core. |
| `vectoplan-statik` | Eigenständige Berechnungsdomäne. Eine durchgehende Laufzeitkopplung an den hier untersuchten Modelländerungspfad ist noch nicht vorhanden. |
| `vectoplan-language` | Übersetzungsdienst über LibreTranslate; gehört nicht in die Geometrie-/Interaktionspipeline. |

## 3. Was WorldEdit tatsächlich speichert

Einstiegspunkte sind [Systemregistry](../services/vectoplan-editor/src/frontend/world_edit/systems/registry.ts), [Werkzeugverträge](../services/vectoplan-editor/src/frontend/world_edit/systems/contracts.ts) und die jeweiligen Systemverzeichnisse. Dazu gehören Auswahl, Raum, Treppe, Paint, Sculpt, Grundstück, Grundstücksraster, Messen, Copy/Paste, Cut/Paste, Tentacle, Dach und Geschoss. Polygon-, Solar- und Linienbrush-Module liefern zusätzliche Geometrie und Bedienlogik; nicht jedes Modul ist ein eigenständiges Registry-Werkzeug.

### Linienbrush und Gebäude

Der [Linienbrush](../services/vectoplan-editor/src/frontend/world_edit/systems/line_brush/README.md) ist deutlich mehr als eine Reihe von Würfeln. Er enthält Pfadgeometrie, Gebäudeaufteilung, Construction Grid, Geschosszuordnung, Dach-/Wandableitung, Vorschau und Wiedererkennung bestehender Bauten. Ein Gebäude kann als zusammengehörige Parent-/Child-Objekte mit Wänden, Decken, Geschossen und Dachteilen entstehen.

Chunk speichert `WorldObjectInstance`-Daten mit `occupiedCells`, Footprint, Library-Bezug und Metadaten. `ObjectBatch` unterstützt atomare Gruppen von `PlaceObject`/`RemoveObject`; er ist kein beliebiger Batch für alle Command-Arten. Renderprofile wie `construction-grid` und `voxel-only` steuern die 3D-Darstellung. Fachliche Originalgeometrie und sichtbare Rasterbelegung sind unterschiedliche Informationen und müssen gemeinsam erhalten bleiben.

### Dächer

Dächer bewahren die polygonale Kontur sowie `roofRequest`, `roofParameters` und `roofCalculation`. Der Editor kann die vorhandene Dachberechnung des CAD-Diensts verwenden; das Ergebnis wird in 3D ausgewertet. Core übernimmt diese Informationen in die semantische Konstruktion und in `roof.*`-Variablen der Projektion.

Ein Dach darf deshalb beim Rückweg nicht aus den gerenderten SVG-Kanten neu erraten werden. Änderungen müssen sich auf die ursprüngliche Objekt-ID, Dachparameter und Berechnung beziehen. Der bestehende `create_roof`-/`update_roof`-Pfad enthält diese Grundlage bereits. Die CAD-Synchronisierung des Dach-Einstellungsfeldes wurde in dieser Änderung vor einen zuvor blockierenden frühen Rücksprung verschoben.

### Chunk → Core → CAD

1. Core fragt zunächst eine Zusammenfassung der selbst gebauten Placements ab.
2. Ist deren Fingerprint unverändert, wird die gespeicherte Projektion verwendet.
3. Andernfalls lädt Core die Placements seitenweise, analysiert sie in [analysis.py](../services/vectoplan-core/src/construction/analysis.py) und projiziert die Konstruktion in [construction_to_2d.py](../services/vectoplan-core/src/conversion/construction_to_2d.py).
4. LoD2, Straßen, Bäume und andere Kontextgeometrie werden über den bereits vorhandenen Weltkontextpfad separat als kompakte, nicht bearbeitbare Planobjekte ergänzt. Grundstücksmasken begrenzen den fachlichen Ausschnitt.
5. Core persistiert `ProjectionSnapshot` mit Fingerprint, ETag, Revision und Statistik. CAD normalisiert diesen Vertrag zum Scene-Graph und zeichnet ihn.

### CAD → Core → Chunk

Die Route `POST /api/v1/projects/<projectId>/commands/cad` existierte bereits und schreibt tatsächlich nach Chunk. Der Code in [cad_to_chunk.py](../services/vectoplan-core/src/conversion/cad_to_chunk.py) unterstützt einen begrenzten Satz von Erstellungs-, Dach- und Löschbefehlen. Core meldet die Änderung an den Editor zurück. Nicht alle im CAD sichtbaren Bearbeitungsaktionen sind damit gleichbedeutend mit dauerhaft synchronisierten Änderungen. Die ältere README-Aussage, Core führe überhaupt keine CAD-Manipulationsbefehle aus, war veraltet und wurde korrigiert.

## 4. Gefundene Ursachen und umgesetzte Korrekturen

| Befund | Änderung |
| --- | --- |
| Auswahlmodus kehrt vor der Aktualisierung des Fadenkreuzes zurück; gleichzeitig ist der native Cursor verborgen. | Auswahl aktualisiert die Cursorposition und zeichnet das Fadenkreuz. |
| Mausbewegungen zeichnen das komplette SVG neu, einschließlich Tausender möglicher Geometriesegmente. | Eigene SVG-Gruppe für interaktive Overlays; Aktualisierung höchstens einmal je Animationsframe. Das Modell bleibt bei Zeigerbewegungen bestehen. |
| Pan/Zoom plant einen vollständigen Neuaufbau der Zeichnung. | Kamera aktualisiert `viewBox`, Arbeitsfläche und Overlay; vorhandene Modellknoten bleiben erhalten. |
| Schnell aufeinanderfolgende Mausradereignisse verwenden die noch nicht gerenderte Bildschirmtransformation. | Mausanker wird aus dem aktuellen Kamerazustand berechnet; Pixel-, Zeilen- und Seiten-Deltas werden normalisiert. |
| Objektfang expandiert auch nicht bearbeitbare Kontextnetze. | Kontext wird vor teurer Geometrieaufbereitung ausgeschlossen. Grundstücks-/Kartengeometrie bleibt sichtbar; allgemeiner Objektfang auf dieser Kontextgeometrie ist damit nicht aktiv. |
| Hintergrundantworten können neuere Ansichten ersetzen oder eine laufende Bearbeitung unterbrechen. | Anfragesequenzen, Interaktionsprüfung und Import-Ladesperre; neue Szene wird erst nach erfolgreichem Preview übernommen. Verspätete Geschoss-Overlays werden verworfen. |
| Hintergrundaktualisierung setzt Layer und Auswahl zurück. | Sichtbarkeit und Auswahl werden beim Aktualisieren erhalten. |
| Fehlender Geschoss-Cache lädt zunächst das Standardgeschoss. | Nur der angefragte gespeicherte Geschosszustand darf sofort angezeigt werden. Sonst wird genau die gewünschte Projektion berechnet. |
| Unveränderte Projektionen werden trotzdem vollständig übertragen und aus der Datenbank deserialisiert. | `knownFingerprint` liefert `notModified: true` ohne Geometrie; das große JSON-Feld wird beim Cachevergleich verzögert geladen. |
| Zwei Placement-Seiten können aus verschiedenen Weltrevisionen stammen. | Fingerprints werden zwischen Seiten sowie zwischen Zusammenfassung und Daten geprüft. Bei Konflikt bleibt die alte vollständige Ansicht stehen; der nächste Poll versucht erneut. |
| Große explizite 2D→Chunk-Mappings können vor dem Commandlimit riesige Zellmengen anlegen. | Grenzen werden vor Rasterdurchlauf bzw. Rechteckallokation und während der Footprintbildung geprüft. |

Unter **„Darstellung & Dateien“** gibt es Zoom hinein/heraus, Gesamtansicht, Fadenkreuz, stärkere Linien und einzelne Layer. Layerwechsel blenden vorhandene Knoten ein/aus. Im selben Feld liegen der Core-Import und die Auswahl gespeicherter CAD-Bridge-Dokumente.

## 5. Neue Verbindung Converter → Core → CAD

### Vertrags- und Datenhaltung

Der neue Converter-Endpunkt `POST /api/v1/bridge/models` akzeptiert ein `.cadbridge`-Paket oder ein JSON-Modell. Pakete durchlaufen den vorhandenen Paketleser mit Manifest-/Hashprüfung, Shards und Ressourcenlimits. JSON durchläuft die bestehende Modellvalidierung. Core enthält keinen zweiten Paketparser.

Core speichert die Originalbytes, SHA-256, Dokument-ID, vollständiges neutrales Modell und eine explizite Platzierung. Gleiche Quelle plus gleiche Platzierung im selben Projekt wird wiederverwendet. Dokumentlisten liefern das große Modell nicht mit. Die Projektion wird gespeichert und bei unveränderten Eingaben ohne erneute Geometrieberechnung wiederverwendet.

Unterstützte Planrepräsentationen: Linien, Polylinien, indizierte Kanten, Kreise/Bögen in der unterstützten Ebene, Texte und Mesh-Kanten. Gemeinsame koplanare Dreiecksdiagonalen werden entfernt. Optional schneidet `cutElevationMm` Mesh-Dreiecke horizontal. Das ist eine geometrische Schnittableitung, noch kein vollständiger BIM-Grundriss mit Materialschraffuren und Öffnungsregeln. Nicht unterstützte Repräsentationen bleiben im Modell erhalten und werden als Warnung ausgewiesen.

**Koordinaten:** Bridge verwendet Meter, Z nach oben und ein rechtshändiges lokales System. Der Adapter verwendet Millimeter und bildet `[x,y,z]` auf Core-Welt `[x,z,-y]` ab. `originMm` enthält Welt-X/Y/Z; `rotationDegrees` dreht die Platzierung. Die unabhängige Importansicht verwendet keine automatische Grundstückstransformation. CRS, Projektnord und Georeferenzierung müssen vor einer räumlichen Zusammenführung ausdrücklich zugeordnet werden.

### Core-Endpunkte

Alle Pfade beginnen mit `/api/v1/projects/<projectId>` und verwenden die bestehende Serviceauthentifizierung.

| Methode und Pfad | Funktion |
| --- | --- |
| `POST /imports/bridge` | Multipart `file`, optional `transform` als JSON; validieren und dauerhaft speichern. |
| `GET /imports/bridge` | Gespeicherte Bridge-Dokumente auflisten. |
| `GET /imports/<documentId>/projection` | Gespeicherte/abgeleitete Standardprojektion für CAD. |
| `POST /imports/<documentId>/bridge-projection` | Projektion mit `options`, beispielsweise `cutElevationMm`. |
| `GET /imports/<documentId>/bridge-model` | Vollständiges unverändertes neutrales Modell und Platzierung. |
| `GET /imports/<documentId>/source` | Originaldatei byteidentisch herunterladen. |
| `POST /imports/<documentId>/chunk-plan` | Explizite Line-/Polyline-Zuordnung in einen begrenzten Dry-Run-Plan übersetzen. |

`chunk-plan` verlangt den aktuellen `sourceFingerprint` und ein `mappings`-Objekt nach Bridge-Element-ID. Eine Zuordnung muss `enabled: true`, `blockTypeId`, `baseWorldY` und `heightMm` enthalten. Veraltete Fingerprints liefern HTTP 409. Unbekannte IDs, ungeeignete Geometrie und übergroße Raster werden abgelehnt. Mesh-Kanten werden nicht automatisch als Wände interpretiert. Der Endpunkt führt keine Chunk-Schreiboperation aus.

CAD vermittelt Upload und Liste über seine bestehenden Core-Verbindungen. Ein importiertes Modell öffnet zunächst als schreibgeschützte Ansicht; über „3D-Projekt“ geht es zurück zur Bauwerksprojektion. Die ursprüngliche Schreibberechtigung wird dabei wiederhergestellt. Der Converter ist nun als interner Dienst einschließlich persistentem Volume in der Compose-Datei registriert; Core erhält URL und API-Schlüssel über Konfiguration.

## 6. Messungen und Verifikation

Einzelmessungen im lokalen Docker-System, keine statistischen Benchmarks:

| Chunk-Abfrage | Dauer | Antwortgröße |
| --- | ---: | ---: |
| Placement-Zusammenfassung | 0,29 s | 533 Bytes |
| Alle 3.575 Placements | 6,24 s | 5.622.283 Bytes |
| Weltkontext mit 47 Objekten | 1,99 s | 304.178 Bytes |

Diese Werte erklären, warum ein vollständiger Modelldurchlauf nicht an Mausbewegungen gekoppelt sein darf. Eine durchgehend niedrigere Serverlatenz oder stabile 60 FPS für beliebig große Projekte wurde nicht nachgewiesen. Der Weltkontext wird weiterhin abgefragt; dies bleibt ein Ansatzpunkt für weitere Optimierung.

Durchgeführt:

- **CAD:** 162 Python-Tests plus 24 Subtests erfolgreich; **12 Node-Testeinträge** erfolgreich. Darunter Cursorbewegung ohne Modellrendering, Frame-Zusammenfassung, 40 Zoomereignisse vor dem nächsten Paint, Kontextausschluss, verspätete Preview-Antwort und Rückkehr aus dem Importmodus.
- **Core:** 48 Tests erfolgreich. Darunter Einheiten/Achsen, Mesh-Schnitt, Importwiederverwendung, Originalbytes, Projektzuordnung, Cache ohne erneute Geometrieberechnung, Revisionskonflikte und Ablehnung extrem großer Raster vor ihrer Allokation.
- **Converter:** 5 gezielte API-/Bridge-Tests erfolgreich. Dies ist kein vollständiger Lauf der großen Converter-Testsuite.
- **Browser am Projekt aus dem Screenshot:** 68 Modellobjekte vor/nach Zoom; sichtbares Fadenkreuz; Kamerabreite nach zwei Zoomschritten von ca. 572.883 auf 414.338 mm; Layer „Bäume“ und Linienkontrast bedienbar; keine Konsolenfehler beim geprüften Ablauf.
- **Echte Serviceübergabe:** synthetische DXF-Linie → laufender Converter → `.cadbridge` → isoliertes Core-Testprojekt → laufender CAD-Preview. Originalbytes identisch, ein CAD-Objekt, 15 geplante Chunk-Commands, **keine Chunk-Schreibzugriffe**. Gemessen etwa 0,81 s. Der Test erzeugt einen synthetischen Converter-Job; Core-Datenbank und Importdateien sind temporär. Wiederholbar über [verify_bridge_handoff.py](../services/vectoplan-core/scripts/verify_bridge_handoff.py).
- Aktualisierte CAD-/Core-Container und neuer Converter wurden lokal gestartet und als gesund geprüft. Bestehende Benutzerbauten wurden nicht für den Test verändert.

## 7. Was für das vollständige Ziel noch fehlt

1. **Core als fachlicher Modellbesitzer:** Stabile Bauteil-IDs und Objektversionen über Chunk, Core, Bridge und CAD; ein Core-Änderungsjournal mit Konfliktprüfung und zuverlässiger Ereignisauslieferung. Projektionen und Chunk-Raster sollten daraus reproduzierbar ableitbar sein. Aktuell bleibt die 3D-Persistenz in Chunk.
2. **Vollständiges parametrisches Bearbeiten:** Die vorhandenen Dach-/Linienbrush-Parameter sollten über einen gemeinsamen Eigenschaftsvertrag in 2D und 3D bearbeitet werden. Lokale CAD-Aktionen müssen entweder persistierte semantische Commands werden oder ausdrücklich als lokale Entwürfe erscheinen. Das neue Darstellungsfeld ersetzt noch keinen vollständigen Bauteilinspektor.
3. **Bridge → bearbeitbare 3D-Objekte:** IFC-/Bridge-Bauteile mit Typ, Geschoss, Material, Öffnungen und Platzierung in semantische Chunk-Objekte übersetzen; Änderungen atomar und revisionsgebunden ausführen. Der neue Linien-Mapping-Plan ist dafür ein begrenzter Einstieg, noch kein vollständiger IFC-Importer in die Bauwelt.
4. **Bearbeitete Modelle zurück exportieren:** Original-Restore und Export eines bearbeiteten Modells sind verschiedene Fähigkeiten. Änderungen im Core müssen in ein neues Bridge-Modell zurückgeschrieben werden. Für native Allplan-/DWG-/andere proprietäre Ausgabe bleiben passende Herstelleradapter und reale Zielprogrammtests erforderlich. Die jetzige Verbindung verspricht keinen verlustfreien Roundtrip bearbeiteter Modelle.
5. **Serverlatenz und große Gebiete:** Delta-/Revisionsabfragen für Weltkontext, kompakte Objekt-Metadaten statt Wiederholung pro Zelle, räumlicher Ausschnitt je Ansicht und abgeleitete Projektionen je Objekt/Geschoss. Bei sehr vielen SVG-Pfaden zusätzlich räumlicher Index und Sichtbarkeitsbegrenzung; Canvas/WebGL erst anhand eines realen Browserprofils entscheiden.
6. **Ansichts- und Qualitätsregeln:** Eindeutige Cacheidentität aus Projekt, Grundstück, Geschoss, Schnitt, Revisionsstand und Darstellung; vollständige Schnitt-/Sichtbarkeitsregeln, Schraffuren, Maßketten, Blatt-/Plotprofile und fachlich geprüfte Planexporte. Die Korrektur des falschen Geschoss-Fallbacks allein deckt diese Regeln nicht vollständig ab.

Vorhandene uncommittete Änderungen waren bereits bei Arbeitsbeginn in mehreren Services vorhanden. Sie wurden beibehalten; die hier beschriebenen Ergänzungen bauen darauf auf. Es wurde kein Commit und kein Push erstellt.
