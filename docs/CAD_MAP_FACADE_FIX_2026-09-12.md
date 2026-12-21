# CAD: Umgebungskarte, Blattrahmen und Fassadengriffe

## Änderungen

- Die CAD-CSP erlaubt Kartenbilder von `api.mapbox.com` und `tile.openstreetmap.org`. Die zuvor vorhandene Bildrichtlinie `img-src 'self' data:` blockierte beide Anbieter. Script- und Verbindungsrichtlinien bleiben auf den eigenen Ursprung begrenzt. Die SVG-Maske spart weiterhin die ausgewählten Grundstücke aus.
- Im Modell ist der A4/A3-Blattrahmen standardmäßig aus. Unter **Darstellung & Dateien → Planausschnitt → Blattrahmen im Modell anzeigen** lässt er sich einschalten. Papiermaße, Maßstab, Grundstückseinpassung und Planansicht bleiben verfügbar.
- CAD und WorldEdit erhalten Griffe für die vorhandenen Fassadenbänder. Die Griffe verändern ausschließlich deren Reichweite nach außen. Fassadenstart/-ende, Spaltenanzahl, validiertes Gebäuderaster, Gebäudeachsen und ausgeschlossene Gebäudegrundfläche bleiben verbindlich. Die erste Fassadenreihe bleibt erhalten; die Tiefe reicht von 1 bis 512 Rastereinheiten. Grundstücksgriffe erlauben weiterhin auch Tiefe 0.

## Gemeinsamer Datenweg

Die vorhandene `vectoplan-parcel-grid-state.v1`-Struktur speichert Fassadengriffe in `guides`, mit `parcelId: "building:<buildingId>"` und den unveränderten Fassadenendpunkten in WGS84. Der historische Feldname `depthMeters` bleibt kompatibel; wie beim vorhandenen WorldEdit-Raster beschreibt der Wert Schritte im kanonischen Weltraster.

`lod2BuildingFacadeBands` löst die individuelle Tiefe anhand von Gebäude-ID und Endpunkten auf. Eine Toleranz von 0,02 Weltzellen deckt den WGS84-Rundlauf ab. Sowohl CAD-Worker als auch WorldEdit verwenden diese Funktion. Die Referenzgewinnung aus `constructionGrid` und der eigentliche Partitionierungsalgorithmus wurden nicht geändert.

Die App-Brücke bewahrt nun bis zu 256 Griffe, Tiefen bis 512, Tiefe 0 für Grundstücksgriffe und `activeGuideKey`. Vorher wurden Werte auf 1–6 gekürzt, maximal 64 Griffe übertragen und der aktive Griff verworfen. Der Editor-Normalisierer akzeptiert die Gebäude-Namensräume bei ausgewähltem Grundstück; wirksam werden ausschließlich Griffe mit tatsächlich passender Gebäudefassade.

## Prüfung

- CAD: 164 Python-Tests und 24 Subtests bestanden; JS-Interaktionsprüfungen und zusätzlicher Fassaden-Preview-Test bestanden.
- Editor: Typecheck, Produktionsbuild, 33 Rastertests, 6 Tests der Grundstücksnormalisierung, CAD-Adapterprüfungen sowie zwei Audits mit 40 realen Berliner Grundstücken/Gebäuden bestanden.
- Zusätzliche Adapterprüfung: einzelne Fassade verlängert sich, andere Fassade bleibt auf einer Reihe; validierter Zweier-Rasterabstand, Ursprung, Achsen, Spalten und Gebäudeausschluss bleiben erhalten. Flächenbilanz bleibt vollständig.
- App: JS-Rundlauf mit 100 Griffen einschließlich Tiefe 0, Tiefe 99 und aktivem Fassadengriff bestanden.
- Browser: schreibfreie Ansicht mit realen Core-Geometrien und den tatsächlichen Flask-Sicherheitsheadern. OSM-Karte sichtbar, Grundstück ausgespart, Blattrahmen initial unsichtbar und optional einschaltbar. Ziehen einer Fassade änderte genau einen Griff von 1 auf 27; die anderen Fassaden- und Grundstücksgriffe blieben unverändert. Anschließende Neuberechnung zeigt die verlängerten Fassadenreihen.

Die Browserprüfung verändert keine gespeicherten Projektmodelle. Ein vollständiger interaktiver 3D-Rundlauf in der angemeldeten Benutzersitzung wurde nicht automatisiert; gemeinsame Geometrie und Zustandstransport sind durch die genannten Tests geprüft.

## Nachtrag: drei Kacheln mit OSM-403-Fehlergrafik

Der nächste Screenshot zeigte gültige PNG-Bilder mit der Aufschrift „403 / Access blocked“. Zusätzlich zur früher korrigierten CSP unterdrückte `Referrer-Policy: same-origin` den Herkunftsheader für externe Kartenanfragen. Das widerspricht der [OSM-Kachelrichtlinie](https://operations.osmfoundation.org/policies/tiles/), die für Browseranfragen einen Referer verlangt. Die konkrete serverseitige Entscheidung für die drei einzelnen Requests ist aus dem Screenshot nicht auslesbar.

Die CAD-Antwort und der Kartenlader verwenden jetzt `strict-origin-when-cross-origin`: Externe Anbieter erhalten ausschließlich den Seitenursprung, keine Projektparameter. Kacheln werden per CORS-Fetch auf einen erfolgreichen HTTP-Status geprüft und erst danach als Blob-Bild angezeigt. 403/429 werden nicht automatisch erneut angefragt und Fehlergrafiken gelangen nicht in die Zeichnung. Die CSP erlaubt die zwei bereits verwendeten Kartenursprünge nun auch für Fetch sowie Blob-Bilder für die geprüften Bilddaten.

Der Lader begrenzt gleichzeitige Anfragen auf sechs, lädt nur den sichtbaren Ausschnitt, bricht überholte Anfragen ab und hält bis zu 96 Bild-URLs im Speicher. Der Browser-HTTP-Cache bleibt maßgeblich; es gibt weder Cache-Busting noch No-Cache-Anfrageheader. Verdrängte Blob-URLs werden freigegeben.

Validierung: 164 Python-Tests und 24 Subtests sowie 25 JS-Tests bestanden. Neue Fälle prüfen 403-PNG-Ablehnung vor dem Lesen des Bildkörpers, Referer-/Cache-Einstellungen, Wiederverwendung geladener Kacheln, begrenzte Parallelität, Abbruch und Speicherfreigabe. Im Browser mit echten Flask-Sicherheitsheadern waren alle neun Kacheln des sichtbaren Ausschnitts erfolgreich geladen; keine Kartenfehlermeldung.
