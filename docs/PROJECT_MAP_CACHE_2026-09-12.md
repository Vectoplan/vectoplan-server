# OpenFreeMap: dauerhafter Projektkartenspeicher

## Verhalten

Mapbox ist für Designkarten deaktiviert, auch bei vorhandenen Zugangsdaten. OpenLayer, CAD und die 3D-Kartentexturen verwenden weiterhin dieselbe Hell-/Dunkel-Auswahl, jetzt mit OpenFreeMap als primärem Anbieter. Andere Dienste wie eine vorhandene Adresssuche wurden nicht verändert. Der bestehende OSM-Ausfallpfad wird nicht im Hintergrund heruntergeladen.

Für ein Projekt wird in der Core-Datenbank ein Kartenpaket angelegt. Es enthält den Ausschnitt um die gespeicherten Grundstücke mit zunächst 600 Metern Umgebung. Falls noch kein CAD-Projektionsstand existiert, verwendet Core die Projektkoordinate beziehungsweise den bereits vorhandenen geografischen Chunk-Bezugsrahmen. Die App übergibt die Projektkoordinate bei der Core-Provisionierung; neue Projekte werden dort in die Warteschlange aufgenommen. Bestehende Projekte werden beim ersten Öffnen einer Kartenansicht aufgenommen.

OpenFreeMap liefert Vektorkacheln, ergänzt um Übersichtsbilder, Stile, Symbole und Schriftzeichen. Der beim Test verwendete [offizielle TileJSON-Datensatz](https://tiles.openfreemap.org/planet) besitzt native Zoomstufen 0–14. Diese werden vollständig für den Ausschnitt einschließlich eines Randes für Beschriftungen geladen. OpenLayer stellt höhere Zoomstufen bis 22 aus den gespeicherten Vektordetails dar; CAD und 3D behalten ihre vorhandene Darstellungsgrenze 19. Das verhindert redundante Downloads und die exponentielle Speicherung praktisch identischer Bilder. Die gerenderten CAD-/3D-PNGs werden weiterhin im Arbeitsspeicher erzeugt und zwischengespeichert; die dauerhaft gespeicherte Quelle sind Vektorkacheln und zugehörige Kartenressourcen, keine PNG-Pyramide pro Design.

OpenFreeMap beschreibt die Bereitstellung statischer Vektorkacheln und die Möglichkeit zum eigenen Hosting auf seiner [Projektseite](https://openfreemap.org/). Die Integration folgt dem [offiziellen OpenLayers-Beispiel](https://openfreemap.org/quick_start/). `ol-mapbox-style` ist dabei der Name der offenen Stilbibliothek und keine Verbindung zum Mapbox-Dienst.

## Datenweg

1. OpenLayer identifiziert das Projekt über dessen App-ID. CAD reicht die Core-ID und der Editor die Chunk-Projekt-ID an `/map/terrain` weiter. Core löst alle drei IDs auf denselben Projektdatensatz auf.
2. OpenLayer ruft über einen begrenzten internen Proxy die Core-Kartenendpunkte auf. Zugangsdaten bleiben auf dem Server; der Proxy kann ausschließlich die definierten öffentlichen Kartenressourcen und deren Ladefortschritt abrufen.
3. Core speichert einen festen Stand der beiden Stile und des Quell-Datensatzes. Alle Quellen-, Symbol- und Schrift-URLs werden auf den Projektspeicher umgeschrieben.
4. Sichtbare, noch fehlende Daten werden sofort angefordert und gespeichert. Der separate Dienst `vectoplan-map-cache-worker` füllt die übrige Warteschlange schrittweise, auch wenn der Browser geschlossen wird.
5. Fertige Ressourcen werden direkt aus PostgreSQL ausgeliefert. Identische URLs werden projektübergreifend nur einmal gespeichert und heruntergeladen; Zuordnungstabellen halten die Projektzugehörigkeit fest. Ein Wechsel zwischen Hell und Dunkel verwendet dieselben Vektorkacheln.

Neue Tabellen: `project_maps` (Ausschnitt/Manifest/Auftragszustand), `map_resources` (Binärinhalt, Prüfsumme, MIME-Typ, Downloadzustand) und `project_map_resources` (Projektzuordnung). Die neuen Tabellen wurden mit dem vorhandenen `scripts/bootstrap_db.py` angelegt.

Download-Sperren liegen in der Datenbank und verhindern doppelte Abrufe durch verschiedene Web-/Worker-Prozesse. Abgelaufene Sperren werden übernommen; Fehler werden mit wachsendem Abstand erneut versucht. HTTP-Fehler, HTML-Antworten und übergroße Ressourcen werden nicht als fertige Kacheln gespeichert. Der Downloader akzeptiert ausschließlich definierte HTTPS-Pfade von `tiles.openfreemap.org`, folgt keinen Weiterleitungen und lädt höchstens 12 MiB pro Ressource.

Der vorbereitete Ausschnitt bleibt ein fester Projektstand. Verschieben der Karte außerhalb dieses Bereichs ist möglich und verwendet dort den Live-Anbieter, ohne das Paket unbeschränkt zu erweitern. Eine spätere Änderung der Grundstücksauswahl oder Projektposition erweitert einen bereits fertigen Paketstand derzeit nicht automatisch; eine Versionierungs-/Aktualisierungsoberfläche ist noch nicht Bestandteil dieser Änderung. Die bestehenden CAD-/Rasterdaten werden nicht verändert.

## Betrieb

- `VECTOPLAN_CORE_MAP_CACHE_MARGIN_METERS`: Umgebung um Grundstücke/Projektkoordinate, Standard 600.
- `VECTOPLAN_CORE_MAP_CACHE_MAX_TILES`: Obergrenze für vorbereitete Quellkacheln, Standard 5000. Eine Überschreitung führt zu einem auswertbaren Auftragsfehler, nicht zu einer still gekürzten Zoom-Pyramide.
- `VECTOPLAN_CORE_MAP_CACHE_DOWNLOAD_INTERVAL_MS`: Pause zwischen Hintergrunddownloads, Standard 250 ms; ein Worker lädt nacheinander. Sichtbare Anfragen haben ihren eigenen Abrufpfad.
- OpenLayer benötigt `VECTOPLAN_CORE_INTERNAL_URL` und den internen Core-Schlüssel. Docker Compose stellt beide bereit.
- Unter **Kartendesign** erscheint der Speicherfortschritt. Der Status ist außerdem über `/api/map/projects/<projekt-id>/status` verfügbar. Nach vollständigem Laden beendet die Oberfläche ihre Statusabfragen.

Fertige Daten werden nicht bei jedem Öffnen gegen die API geprüft. Stil und Quellversion bleiben dadurch reproduzierbar. Projektzuordnungen besitzen Löschkaskaden; gemeinsam verwendete Quellressourcen werden durch Projektlöschung nicht automatisch entfernt. Eine separate Bereinigung unreferenzierter Ressourcen kann später ergänzt werden.

## Prüfung am Berliner Projekt

- 201 Ressourcen vollständig in PostgreSQL gespeichert, 59.407.315 Bytes Nutzdaten, keine fehlgeschlagenen Ressourcen.
- 28 echte Datenbankabrufe mit in diesem Prüfprozess gesperrtem Downloadpfad: beide Stile, Symbole und jeweils eine Kachel jeder nativen Zoomstufe beider Quellen. Alle erfolgreich; keine zusätzlichen Downloadversuche.
- OpenLayer zeigt den Fortschritt und anschließend „Projektkarte gespeichert“. Hell und Dunkel bleiben verfügbar.
- Schreibfreie CAD-Prüfansicht mit echten Core-Geometrien, aktuellen Assets und tatsächlichen Flask-Sicherheitsheadern: 24 von 24 sichtbaren Kacheln geladen, Designwechsel übernommen, keine Browserfehler. Die gleiche Projekt-ID wird an den gemeinsamen Renderer übergeben. Ein zusätzlicher interaktiver 3D-Rundlauf wurde nicht automatisiert.
- Core: vollständige Suite mit 57 erfolgreichen Tests, davon acht gezielte Speichertests. CAD: 165 Python-Tests, 24 Subtests und 30 JavaScript-Tests erfolgreich. OpenLayer: neun gezielte Python-Tests mit zehn Subtests sowie 24 Basemap-JavaScript-Tests erfolgreich. Editor: TypeScript-Prüfung, Produktionsbuild und neun Kartenprüfungen erfolgreich. App: Core-Provisionierungsprüfung erfolgreich.

Die API-Sperre galt nur für den separaten Prüfprozess; die Dienste des Benutzers wurden dafür nicht vom Netz getrennt. Datenbankpersistenz ist von einem Browser-Cache unabhängig. Die vorhandenen JavaScript-Bibliotheken und sonstigen Geodaten-Dienste sind nicht Teil dieses Kartenpakets.
