# Gemeinsames Kartendesign in OpenLayer, Editor und CAD

## Ursache und Datenweg

CAD fragte bisher nur den statischen Kartenanbieter über `/map/context-provider` ab. Dieser Weg kannte weder die gespeicherte Hell-/Dunkel-Auswahl noch den OpenFreeMap-Stil von OpenLayer. Dadurch zeigte CAD OSM, während die Kartenansicht bereits die helle OpenFreeMap-Vorlage verwendete.

CAD verwendet jetzt denselben Browser-Renderer wie die 3D-Umgebung des Editors: OpenLayer `/map/terrain`. OpenLayer bleibt für die Auswahl, die Provider-Reihenfolge und das Rendern der Vorlagen zuständig. Sein bestehender Schlüssel `vectoplan-openlayer:map-design` bleibt maßgeblich. Die Speicherung bleibt wie bisher auf den Browser und den OpenLayer-Ursprung bezogen; es wurde keine neue konto- oder projektweite Speicherung eingeführt.

Der Renderer liefert gerenderte Kacheln über `vectoplan-terrain-map.v1`. Änderungen in der Kartenansicht erreichen die Renderer über das Storage-Ereignis. Beim Öffnen liest der Renderer die gespeicherte Vorlage. CAD verwirft bei einer neuen Design-Revision ausschließlich seine Kartenbilder und lädt die sichtbaren Kacheln neu. Kamera, CAD-Modell und Raster werden dabei nicht verändert. Die SVG-Maske spart weiterhin die ausgewählten Grundstücke aus.

## Umsetzung und Betrieb

- Der vorhandene TypeScript-Client `vectoplan-editor/src/frontend/scene/terrain_map_bridge.ts` wird mit `npm run export:cad-map-bridge` aus dem Editor-Verzeichnis nach `vectoplan-cad/static/cad/js/terrain_map_bridge.js` exportiert. Keine zweite Implementierung des Kartenstils in CAD.
- Der Client unterstützt nun optionale Abbruchsignale. OpenLayer entfernt abgebrochene Aufträge aus seiner Render-Warteschlange. CAD begrenzt Render-Aufträge auf vier gleichzeitig; der bestehende Cache hält maximal 96 Bild-URLs und gibt verdrängte Bilder frei.
- CAD behält den HTTP-geprüften Rasterlader für den OSM-Rückfall. Fehlerantworten wie 403/429 werden weiterhin vor dem Lesen des Bildkörpers abgefangen.
- `VECTOPLAN_CAD_OPENLAYER_PUBLIC_URL` bezeichnet die für den Browser erreichbare OpenLayer-Adresse; standardmäßig wird `OPENLAYER_PUBLIC_URL` beziehungsweise `http://localhost:5190` verwendet. Sie muss denselben Ursprung wie die Kartenansicht verwenden. Interne Docker-Adressen sind hierfür ungeeignet.
- Die CAD-CSP erlaubt den konfigurierten Renderer-Ursprung als Frame. Für die lokale Entwicklung wird die bestehende Normalisierung zwischen `localhost`, `127.0.0.1` und `[::1]` übernommen. Nachrichten werden weiterhin auf Ursprung, Absender, Vertrag und Design-Revision geprüft.
- Die Quellenangabe folgt dem tatsächlich aktiven Anbieter: Mapbox, OpenFreeMap/OpenMapTiles oder OSM.

## Validierung

- CAD: 165 Python-Tests mit 24 Subtests sowie 30 JavaScript-Tests bestanden. Neue Fälle prüfen gemeinsamen Ursprung, fremde Nachrichten, Design-Revisionen, Abbruch, Ausfall und unveränderte Kamera/Modellreferenzen.
- Editor: TypeScript-Prüfung und sieben Kartenprojektionsprüfungen bestanden. OpenLayer: drei gezielte Python-Tests sowie 24 Basemap-Tests bestanden.
- Browserprüfung mit realen Core-Geometrien in einer schreibfreien CAD-Testansicht und den tatsächlichen Flask-Sicherheitsheadern: Hell und Dunkel jeweils mit neun vollständig geladenen Kacheln. Wechsel über die echte OpenLayer-Auswahl wurde live übernommen; die CAD-ViewBox blieb beim kontrollierten Umschalten identisch. Neuladen mit gespeicherter dunkler Vorlage zeigte wieder Dunkel. Grundstücksmaske visuell geprüft und ursprüngliche helle Einstellung anschließend wiederhergestellt.
- Docker-Builds von CAD, Editor und OpenLayer erfolgreich; alle drei aktualisierten lokalen Dienste sind gesund. Projektmodelle wurden bei der Browserprüfung nicht verändert. Ein zusätzlicher interaktiver 3D-Rundlauf war nicht Teil dieser Browserprüfung.
