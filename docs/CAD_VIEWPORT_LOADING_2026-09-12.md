# CAD: kontinuierliche Karte und begrenztes Grundstücksumfeld

## Ursache

Beim Wechsel der Kartenzoomstufe wurden vorhandene SVG-Bilder sofort entfernt. Neue Bilder entstanden in einer seriellen OpenLayers-Exportwarteschlange, jeweils mit einem separaten 768 × 768 Renderdurchlauf für eine 256 × 256 Kachel. Westliche Kacheln wurden vor der Bildschirmmitte angefordert. Beim Scrollen blieben deshalb große weiße Flächen.

Der gespeicherte Weltkontext enthält Geodaten aus vier festen 512-Zellen-Bereichen am unveränderlichen Weltursprung. In Berlin entspricht eine Längengradzelle wegen der geografischen Breite weniger Bodenentfernung als eine Breitengradzelle. Dieser feste Bereich erzeugte den schmalen Streifen. Vollständige, ausgewählte Nachbarpolygone ragten darüber hinaus. Außerdem endeten WFS-Ergebnisse bislang nach der ersten Seite mit maximal 2.000 Flurstücken.

## Kartenladen

- `site_context.js`: zuerst grobe Abdeckung drei Zoomstufen unter den Details, mit zusätzlicher Umgebung; Detailanforderungen beginnen in der Mitte.
- `map_tile_layer.js`: fertige Eltern-/Kindkacheln bleiben geografisch positioniert, bis Ersatzbilder tatsächlich dekodiert wurden. Sichtbare Vorschauen schützen ihre Blob-URLs vor der LRU-Freigabe. Veraltete, unfertige Anfragen werden verworfen.
- `main.js`: Kamerabewegung bleibt unmittelbar; Exporte werden nach der Bewegung gebündelt. Ein Neuaufbau der CAD-Geometrie erhält die Kartengruppe. Ausschalten der Karte/Wechsel in die Planansicht löst den Darstellungszustand sauber auf.
- OpenLayer `terrain-renderer.js`: ein 2 × 2 Metatile mit 128 Pixel Rand erzeugt vier Nachbarkacheln. Maximal 128 RGBA-Kacheln (32 MiB) bleiben im Renderer. Nachrichten übertragen Kopien der Puffer. Designwechsel leeren den Cache und behalten die bisherige Revisionsprüfung.
- Die bestehende OpenFreeMap-Projektablage in Core und ihre Hintergrundpipeline bleiben die Datenquelle. Die Änderung betrifft den Browserexport dieser gespeicherten Vektordaten.

## Flurgrenzen: fester Projektumkreis, maximal 1.000

Die nachträgliche Anforderung des Nutzers ersetzt das Nachladen von Flurstücken nach Bildschirmkacheln. Die Hintergrundkarte bleibt vom sichtbaren Ausschnitt abhängig; Flurdaten werden ausschließlich in einem festen Umkreis von 400 Metern um die gemeinsame Grundstücks-/Projektkoordinate abgefragt, entsprechend der bestehenden OpenLayer-Logik.

1. CAD: `GET /api/v1/cad/core/projects/<id>/context/parcels?lon=<lon>&lat=<lat>`.
2. Core: `GET /api/v1/projects/<id>/context/parcels?lon=<lon>&lat=<lat>` ermittelt die Projekt-/Weltbindung und übersetzt in CAD-Millimeter.
3. Chunk: `GET /projects/<id>/worlds/<world>/map/parcels?lon=<lon>&lat=<lat>` lädt eine begrenzte WFS-Ergebnismenge. Es gibt keine Zoom-, Radius- oder Limit-Erweiterung durch den Client.

WFS `count` ist ein Gesamtbudget von höchstens 1.000 Flurstücken. `numberMatched` löst keine weiteren Seitenabfragen aus. Auch projektbezogene Overlay-Konfigurationen können das Flurstückslimit nicht erhöhen. Ein zusätzlicher Kreisfilter entspricht OpenLayers Bodenentfernung und berücksichtigt Polygonlöcher sowie kreuzende Kanten. Die vier bisherigen Weltkontext-Abfragen laden keine zusätzlichen Flurstücksgrenzen mehr; Straßen, Bäume und Gebäude bleiben erhalten.

CAD hält genau einen Grundstücksumkreis in der Darstellung. Kamerabewegungen lösen keine neue Anfrage und keinen erneuten Pfadaufbau aus. Bis zu vier abgeschlossene Standorte werden wiederverwendet; bei Standortwechseln werden alte und neue Bestände nicht zusammengemischt. Alte Flurstücksgeometrie aus Projektsnapshots wird nicht zusätzlich gerendert. Ausgewählte Grundstücke und ihre vorhandenen Raster- und Fassadengriffe behalten ihre eigene Darstellung.

Die Koordinatenumrechnung verwendet unverändert den Earth-Frame der Projektwelt. Die Projektkoordinate ist das Abfragezentrum, nicht der Ursprung des Modells. Originalsegmente werden an die geografische Umgebung geschnitten, ohne künstliche Randlinien zu erzeugen. Fehlerantworten werden nicht als erfolgreiche Daten zwischengespeichert; ein weiterer Versuch ist nach 15 Sekunden bei einer Ansichtsaktualisierung möglich.

## OpenLayer: weniger wiederholte Arbeit

- Kartenbewegungen starten eine laufende Abfrage für denselben Standort nicht erneut. Das verhindert Abbruch-/Neustartschleifen während des schrittweisen Ladens.
- Die Zoomzahl ist aus der Identität der Standortabfrage entfernt. Vollständig geladene Geometrie bleibt beim vorübergehenden Ausblenden unterhalb der Mindestzoomstufe im Speicher.
- Der Flurstückskatalog wird einmal nach Abschluss der Datenpakete übertragen. Unveränderte Kataloge werden nicht erneut gesendet. Dadurch entfallen wiederholte Nachbarschaftsberechnungen, Broadcasts und Speichervorgänge im übergeordneten Editor.
- Linien- und Beschriftungsstile werden pro Feature und Revision wiederverwendet. Feature-Änderungen und neue Stilpakete invalidieren den Cache.
- Automatische Grundstücksauswahl serialisiert nur den ermittelten Kandidaten. Ein früher Hydrationsversuch ohne Flurdaten beendet die Auswahl nicht mehr vorzeitig.
- Auch beim schrittweisen Anhängen ist die Gesamtmenge auf 1.000 begrenzt, einschließlich unerwartet übergroßer Antworten.

## Verifikation der Begrenzung

- CAD: 165 Python-Tests + 24 Untertests; 36 JavaScript-Tests.
- Core: 60 Python-Tests, einschließlich schreibgeschützter Standortabfrage und unveränderlicher Koordinatenumrechnung.
- Chunk: 28 gezielte Tests für WFS-Gesamtbudget, Kreisfilter, ungültige Koordinaten, Ausschluss zusätzlicher Plan-Flurdaten, Weltkontext und Projektzugriff.
- OpenLayer: 32 Python-Tests + 10 Untertests; 30 JavaScript-Tests. Abgedeckt sind parallele Kartenbewegungen während des Ladens, Standortwechsel, kumulative Obergrenze, Stilwiederverwendung und verspätete Grundstücksauswahl.
- Live-Vergleich Berlin (13.4037789, 52.5200908): CAD und OpenLayer jeweils **187 Flurstücke**, maximal 1.000, 400-Meter-Umkreis. Chunk-Abfrage mit Kreisfilter: 0,679 s beim ersten Lesen, 0,035 s bei Wiederholung; 1.352 ausgegebene Segmente, keine Quellenfehler.
- Browserprüfung mit schreibgeschützter CAD-Projektkopie: fünf schnelle Zoomschritte nach außen, dabei unverändert ein Flurstücksumkreis und genau eine Grenzanfrage insgesamt. Die Kopie verwendet eine leicht abweichende Grundstückskoordinate und enthält 182 Flurstücke; neun fertige Kartenbilder, keine fehlgeschlagenen Bilder und weiterhin 34 Grundstücksgriffe.
- OpenLayer mit finalem Assetstand `20260912-parcels-3`: automatische Grundstücksmarkierung und Zoomwechsel erfolgreich, keine Browserfehler in der abschließenden Prüfung. Die zuvor bekannten Nullwert-Warnungen des externen Kartenstils sind von dieser Korrektur unabhängig.
- Lokale Dienste neu gebaut und gestartet. Keine Änderungen am Datenbankschema oder an Gebäuden/Rasterregeln.
