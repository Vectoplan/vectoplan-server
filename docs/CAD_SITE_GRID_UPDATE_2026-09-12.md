# Grundstück, Umgebungskarte, Bäume und gemeinsames Raster

Stand: 12.09.2026. Ergänzt `CAD_CORE_BRIDGE_ANALYSIS_2026-09-12.md`.

## Umsetzung

- CAD bestimmt den Ausschnitt ausschließlich aus den ausgewählten Polygonen/MultiPolygonen. Entfernte Nachbargrundstücke vergrößern ihn nicht. Der gestrichelte Rahmen beschreibt A4 bzw. A3 mit wählbarer Ausrichtung und Maßstab. Automatisch wird ein Standardmaßstab gewählt, der das Grundstück einschließlich 10 mm Papierrand umfasst. Ein zu kleiner manueller Maßstab wird am Rahmen kenntlich gemacht.
- Der Lageplan verwendet tatsächliche Modellgeometrie und Grundstückskonturen anstelle eines Rechtecks aus dem gesamten Modellumfang. Die Geometrie bleibt innerhalb ihres Planfensters. Gebäudebemaßungen werden weiterhin aus Bauwerksgeometrie bestimmt, unabhängig von Grundstücksmaßen.
- OpenLayer liefert die konfigurierte Kartenquelle über `/api/map/context-provider`; CAD liest sie über seinen eigenen Proxy. Ein öffentlicher Mapbox-Token ermöglicht den konfigurierten Stil, ansonsten bzw. bei Kachelfehlern greift der vorhandene OpenStreetMap-Ersatz. Die SVG-Maske spart ausgewählte Grundstücke einschließlich ihrer tatsächlichen Ringe aus; Löcher bleiben Umgebung. Anbieterangaben werden angezeigt. Es werden höchstens 80 sichtbare Kacheln angefordert, keine Umgebung vorab heruntergeladen. Zoomen und Verschieben behalten Modellknoten bei.
- Chunk ergänzt stabile Baumdarstellungsparameter aus ID und Art. Core erhält die Kronenmaße in echten Millimetern und die Baumzentren separat. CAD zeichnet gegliederte Kronen mit Stammsymbol, ohne den Durchmesser durch die geografische Ost-West-Skalierung zu verzerren. Editor verwendet gemeinsam genutzte Kronengeometrien für Laub-/Nadel-/Säulenformen; die Laubkrone besteht aus fünf Kronenteilen in einer einzigen Geometrie mit 240 Vertices. Pro 32-Einheiten-Gruppe und Kronenform bleiben es zwei InstancedMeshes. Position, Bodenkontakt, Baum-ID und Löschlogik bleiben erhalten.

## Bestandsgebäude bleiben maßgebend

Chunk gibt `groundFootprints`, `facadeSegments` und den vorhandenen `constructionGrid` in seinem kompakten Plankontext weiter. Core reicht diese unverändert als `parcel_grid_sources` an CAD durch.

CAD nutzt einen kleinen Adapter um dieselben Editor-Module `parcel_grid/geometry.ts` und `parcel_grid/building_reference.ts`. Es werden weder Gebäudeachsen aus SVG-Linien bestimmt noch vorhandene Gebäudeverträge überschrieben. Der Adapter verwendet die vorhandene Rangfolge nach Grundstücksüberschneidung, die validierte Gebäudereferenz, Fassadenbänder und die Ausschlussflächen aller betroffenen Gebäude. Alte Quellen ohne Vertrag verwenden denselben bereits vorhandenen Fallback.

Der WorldEdit-Controller wurde in dieser Änderung nicht bearbeitet. SHA-256 vor/nach der Arbeit identisch:
`FAC991A4F065232ED854DD9D5F46087CFAFCFEFC51DBCE2E1E5DCBCAFE8195EA`.

Der CAD-Fehler lag im Drag-Handler: Eine Änderung an einer gespeicherten Linie setzte zusätzlich `influenceMeters`, den Standardabstand aller nicht separat gespeicherten Linien. Jetzt wird ausschließlich der gewählte Guide aktualisiert. Null ist gültig; unveränderte Gesten schreiben nichts; Escape/Pointercancel stellt den Originalzustand wieder her. Erst beim Loslassen wird der gemeinsame Zustand an die bestehende Elternbrücke übertragen. Der historisch `depthMeters` genannte Vertragswert bleibt eine Rastereinheit wie im Editor. CAD projiziert dafür den Weltachsenvektor in seine metrische Ansicht, statt Bildschirmmillimeter mit Weltzellen gleichzusetzen.

Die Partition wird außerhalb des UI-Threads in einem Worker berechnet. Während einer Geste wird nur die aktive Hilfslinie mit ihrem Bereich dargestellt. Nach Loslassen wird die Partition aktualisiert. Veraltete Antworten werden verworfen; eine neue Anfrage ersetzt einen noch beschäftigten Worker. Rasterzellen werden in höchstens drei SVG-Pfaden zusammengefasst. Große Grundstücke verwenden das sichtbare Fenster; bei zu großer Zellzahl wird zum Heranzoomen aufgefordert.

## Reproduzierbare Prüfung

Im Editor-Service:

```powershell
npm run export:cad-parcel-grid
npm run test:cad-parcel-grid
npm run test:parcel-grid
npm run test:berlin-parcel-grid
npm run test:tree-scene
npm run typecheck
```

`export:cad-parcel-grid` erzeugt die beiden eingecheckten CAD-Dateien `parcel_grid_geometry.js` und `parcel_grid_worker.js`. Nach Änderungen am gemeinsamen Geometriekern muss dieser Export erneut laufen. Der Editor-Docker-Build benötigt keine benachbarten Serviceverzeichnisse.

Ergebnisse:

- CAD: 163 Python-Tests und 24 Untertests erfolgreich; JavaScript-Suite einschließlich Interaktions-/Geometrieprüfungen erfolgreich (zuletzt 20 Node-Testfälle).
- Core: bestehende Gesamtsuite 48 Tests erfolgreich; erweiterte Kontext-Suite anschließend 6 Tests erfolgreich, einschließlich Grundstücks-/Gebäudevertrag und metrischer Baumradien.
- Chunk: 9 gezielte Tests erfolgreich; ein vorhandener Test für Baumabbau mit eigener Integrationstestdatenbank wurde mangels aktivierter Wegwerfdatenbank übersprungen.
- OpenLayer: 6 Tests und 10 Untertests erfolgreich.
- Editor: 33 Geometrieprüfungen, 2 CAD-Adapterprüfungen, 3 Baumprüfungen sowie beide Audits mit 40 echten Berliner Grundstücken/Bestandsgebäuden erfolgreich; TypeScript und Produktionsbuild erfolgreich.
- Browser: geografisch ausgerichtete Umgebung mit ausgespartem Grundstück, Baumdarstellung, A4/A3 und Zoom geprüft. Einzelguide auf unbebautem Ausschnitt 3 → 9 bei sieben unveränderten Guides; am großen Bestandsgebäude 3 → 13 bei 33 unveränderten Guides. Fassadenraster und Gebäudeausschluss sichtbar. Baumabbau entfernt Stamm und Krone gemeinsam, der Nachbar bleibt erhalten.

Die Browser-Gesten liefen gegen isolierte lokale Fixtures aus lesend geladenem Berliner Plankontext. Die angemeldete Website-Sitzung des Nutzers war im Prüf-Browser nicht verfügbar. Es wurden keine Nutzergebäude oder gespeicherten Grundstücksgrenzen für die Prüfung geändert. CAD/Core/Chunk/Editor/OpenLayer wurden lokal gebaut und neu gestartet.

## Geltungsbereich

Der neue A4/A3-Rahmen steuert den Grundstücksausschnitt der Modellansicht. Die bestehende zusammengesetzte Planübersicht hat weiterhin ihre eigene A3-Vorlage. Diese Änderung ersetzt weder die vorhandene Exportpipeline noch macht sie aus den schematischen Ansichten automatisch Ausführungspläne. Importierte CAD-Bridge-Modelle behalten ihr eigenes Koordinatensystem und ihren eigenen Ansichtsrahmen.

Die Umgebungskarte ist ein geografisch ausgerichteter Rasterhintergrund; beim Ersatzanbieter kann der Stil von OpenLayers vektorieller Ersatzkarte abweichen. Die Bäume sind effiziente geometrische Darstellungen mit gegliederten Kronen, keine fotorealistischen Einzelblattmodelle.

