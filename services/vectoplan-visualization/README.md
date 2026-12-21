# VECTOPLAN Visualisierung

## Eine Aufnahme erstellen

1. Im Intranet ein Projekt mit Schreibzugriff öffnen und im CAD auf **Visualisieren** wechseln. **Foto** öffnet den Renderbereich. Kamera im großen Vorschaufenster ausrichten, Format und Qualität wählen, dann **Foto rendern**. Das Bild basiert auf dem aktuellen Blick und einem eingefrorenen Stand der sichtbaren 3D-Geometrie. Ein isoliertes PNG enthält dafür zu wenig Information.
2. Unter **Szene** die Projektion, Brennweite, Kamerahöhe und vertikale Korrektur einstellen. Bei **Wie im Viewer** bleibt das Seitenverhältnis erhalten. Bei einem anderen Format verändert sich der seitliche Bildausschnitt.
3. **Licht** steuert die Sonne und die Helligkeit. Bei vorhandenem Standort kann die Sonne näherungsweise aus Datum, Browser-Ortszeit und Projektstandort berechnet werden. **Leuchte am Blickziel** erzeugt ein Punktlicht. Position und Höhe anschließend unter **Bibliothek** bearbeiten. Die Farbtemperatur ist angenähert.
4. Unter **Umgebung** Dach, Himmel und Boden wählen. Die sieben Himmelsbilder, Drehung und Licht wirken schon im Viewer. Bei einer Draufsicht liegt der Himmel außerhalb des Bilds. Für einen sichtbaren Horizont unter **Szene** die **Augenhöhe** wählen. Die Karte kann zur Orientierung eingeblendet werden. **Projektgelände laden** setzt eine Earth-Welt mit vorbereitetem Chunk-Höhenraster und passendem CAD-Koordinatengitter voraus. Die Höhen sind relativ zum Geländeanker. Für andere Projekte bleibt der Boden eben. Kartenkacheln und Beschriftungen sind vom Export ausgenommen.
5. Unter **Material** eine Fläche im 3D-Bild anklicken. Die blaue Markierung zeigt die Auswahl. Oberfläche wählen und Farbton, Rauheit, Texturmaßstab und Drehung anpassen. Die Auswahl umfasst die gleich ausgerichteten Teilflächen in derselben Ebene des Bauteils oder der Planungszone. Bei automatischen Gebäuden gilt sie pro Geschoss. **Fläche zurücksetzen** oder **Alle Oberflächen zurücksetzen** stellt die CAD-Oberflächen wieder her. Beim Wechsel der Arbeitsbereiche werden die Zuordnungen für unveränderte Geometrie im Tab wiederhergestellt. **Effekte** bietet u. a. Innenraum-Belichtung, Tiefenschärfe, Wärme und Kontrast. Die Browseransicht zeigt die Kamera und Vorschau-Schatten. Die vollständige Beleuchtung, Oberflächen und Effekte entstehen in Cycles.
6. Über **Neue Kamera** bis zu 16 Ansichten aufnehmen. **Aktualisieren** ersetzt die markierte Kamera durch den aktuellen Blick. Für mehrere Bilder unter **Ausgabe → Bildserie** Kameras anhaken und mit den Pfeilen sortieren. Jede Aufnahme speichert Perspektive und Sonnenstand. Bei einem gewählten Lichtstil wie Nacht oder Sonnenaufgang gilt die aktuelle Beleuchtung für die ganze Serie. Szene, Himmel, Effekte und Qualität gelten gemeinsam. Die Serie überträgt die Geometrie einmal und besitzt einzelne, im Verlauf wieder aufrufbare Ergebnisse. Für **Film** zwei bis 16 Kameras mit derselben Projektion verwenden. Das Licht gilt für den ganzen Film. Weich, linear oder Schnitt wählen. Die Ausgabe ist H.264 in MP4 mit 24, 30 oder 60 Bildern pro Sekunde und 1 bis 60 Sekunden Laufzeit. **360°** verwendet die Kameraposition und Blickrichtung mit waagerechtem Horizont. Eine Perspektive in Augenhöhe eignet sich gut. Die Ausgabe ist ein 2:1-Kugelpanorama als PNG.
7. Die blaue Schaltfläche überträgt die Szene. Während der Berechnung sind Fortschritt, erste Vorschau und Abbruch verfügbar. Das Schließen des Panels beendet den Auftrag nicht. Die letzten 30 Aufträge des Projekts stehen im Renderverlauf. Fertige Bilder und Filme lassen sich direkt ansehen und herunterladen. Das Panorama lässt sich mit Ziehen und Mausrad oder den Pfeiltasten und Plus/Minus erkunden.
8. Erst **In Filecloud speichern** veröffentlicht das Ergebnis in der Projektakte. Das CAD-Gateway löst die App-Projekt-ID über Core auf. Filecloud prüft die aktuelle Berechtigung und versioniert nach Dokumentart und Aufnahme-ID. Eine neu angelegte Kamera erhält eine neue ID.

**Sitzung und Projekt.** Zusätzliche Objekte, Leuchten, Kamera-Merkpunkte und Renderparameter gelten im geöffneten Tab. Vor dem Neuladen die gewünschten Aufträge absenden. Sie bleiben im Dienst erhalten. Das CAD-Modell wird durch das Rendern nicht verändert. Vor dem Schließen des Editors weiterhin die CAD-Änderungen wie gewohnt speichern.

### Renderstile

Unter **Ausgabe → Stil ändern** oder **Effekte** zeigt die Galerie vierzehn Varianten am selben Beispielhaus. Die große Vorschau verwendet die eigene Szene. **Eigener Stil** holt die zuletzt manuell angepassten Licht- und Farbwerte im Tab zurück. Die Perspektive bleibt beim Stilwechsel erhalten.

- **Realistisch**, **Innenraum RT**, **Tageslicht**, **Sonnenaufgang**, **Dämmerung**, **Nacht** und **Bedeckt** setzen zusammenpassende Vorgaben für Licht, Himmel und Oberflächen. Innenraum RT hebt die Belichtung an und rechnet mit mindestens acht Lichtreflexionen. Alle finalen Stile verwenden Cycles.
- **Entwurfsskizze**, **Farbskizze**, **Aquarell** und **Skizze + Foto** nutzen das aktuelle Licht. Die Strichstärke und bei der Kombination der Skizzenanteil stehen unter **Effekte**. Für Bleistiftzeichnungen entfallen die einzelnen Grashalme. Die Striche entstehen aus dem gerenderten Bild und sind keine bemaßten CAD-Linien.
- Im Tab **Licht** lassen sich Schattenstärke, Glasspiegelung und Innenlicht anpassen. Das Glas reflektiert in der Vorschau ein gemeinsames Umgebungsbild mit den platzierten Objekten. Für die endgültige Ausgabe verfolgt Cycles die Strahlen pro Scheibe. Innenlicht nutzt bei automatisch geplanten Gebäuden bis zu 128 aus den Fenstern abgeleitete Lichtpositionen. Die Vorschau vereinfacht das mit bis zu vier Punktlichtern und warmer Glastönung. Bei 0 % bleiben nur die manuell gesetzten Leuchten.

### Qualität und Grenzen

| Profil | Lange Kante | Max. Samples | Max. Reflexionen |
| --- | ---: | ---: | ---: |
| Entwurf | 1280 px | 16 | 5 |
| Full HD | 1920 px | 64 | 6 |
| 4K | 3840 px | 256 | 10 |
| 8K | 7680 px | 512 | 12 |

Bei 16:9 ergibt Full HD 1920 × 1080. Mit Entwurf beginnen und vor langen Filmen einen kurzen Test berechnen. Die Speichergrenzen der GPU hängen von Geometrie, Texturen und Ausgabe ab. Ein Film ist auf 12 Milliarden Pixel über alle Frames begrenzt. Der Worker hält bis zur Kodierung einzelne PNGs im lokalen temporären Verzeichnis. Ein langer Film benötigt entsprechend viel Platz. Zeitlimit für den Blender-Prozess standardmäßig sechs Stunden.

Die Szene ist eine statische GLB-Datei mit eingebetteten Daten. **Bibliothek** akzeptiert lokale GLB-Dateien und das erste geeignete GLB eines ZIP-/VPLIB-Pakets bis 64 MiB. Alternativ stehen die freigegebenen Systemmodelle aus VECTOPLAN Library zur Verfügung. Die Library liefert 16 Baumarten und Varianten sowie 20 weitere Modelle direkt aus `render_assets`. Zu jedem GLB gehört eine gleichnamige JSON-Datei mit Maßen in Metern, Typ, Kategorie, Bezugspunkt und vorgeschlagenem Abstand. Baumdaten enthalten zusätzlich Art, Wuchsform, Kronendurchmesser und einen Skalierungsbereich. Die Suche findet auch die botanischen Namen. Die Maße beschreiben das Modell im Maßstab 1, der Pflanzabstand ist eine Gestaltungshilfe. Die weiteren Symbole öffnen den Dateiimport.

Mit **Einzeln** ein Modell wählen und auf die Platzierungsfläche klicken. Mit **Linie** zuerst den Abstand in Metern einstellen, dann Anfang und Ende anklicken. Die Vorschau zeigt bis zu 64 Modelle. Die Reihe bleibt eine Gruppe. **Auswählen** aktiviert die Auswahl im Bild. Mit den Feldern lassen sich Position, Größe und Drehung bearbeiten. **Versetzen** übernimmt die Position des nächsten Klicks. Esc beendet die Platzierung. Im nächsten Schritt schließt Esc das Werkzeug oder das Renderfenster.

### Außenanlagen

Die sichtbaren Planungsflächen der Grundstücksstudie liefern Grünflächen, Stellplätze mit Pflaster und Markierung, Zufahrten, Garagen mit Tor, Rampen und Tiefgaragen. Im Register **Himmel** steuert **Außenanlagen** die Sichtbarkeit. In **Umgebung** oder bei gewähltem **Rasen** unter **Material** stehen sechs Rasentypen bereit. Höhe, Dichte, Biegung, Halmbreite und Variation gelten gemeinsam für alle Rasenflächen der Szene. Die Farbe lässt sich über **Material** je Fläche ändern. Die perspektivische Vorschau zeigt Halme in Kameranähe. Cycles verteilt sie beim Rendern auch auf den geplanten Grünflächen. Beim allgemeinen Rasenboden kommen in der Nähe niedriger Kameras außerhalb der Modellflächen ebenfalls Halme hinzu. In der Ferne bleibt es bei der Textur. Der Wert 0 bei Höhe oder Dichte deaktiviert die Halme. **Bibliothek → Grünflächen bepflanzen** verteilt Bäume und Sträucher als entfernbare Gruppe. Die Auswahl der Pflanzen erfolgt innerhalb der Grünflächen mit Abstand zu deren Rändern. Bei sehr schmalen Flächen kann eine manuelle Platzierung nötig sein.

Alle Worker benötigen das Verzeichnis [assets](assets/README.md) aus demselben Quellstand für die HDR-Himmel und die Oberflächentexturen.

## Architektur

- Das Intranet nutzt den vorhandenen CAD-Einbettungsweg. Die Vorschau läuft mit dem Three.js-Viewport von vectoplan-editor. In vectoplan-cad erzeugt `static/cad/js/render_scene.js` aus den Modellflächen, ihren Weltmatrizen und Präsentationsobjekten ein GLB in Metern. `render_controls.js` sendet Kamera, Revision, Licht, Objektursprung und Ausgabeparameter getrennt. Das Gateway unter `/api/v1/cad/core/projects/<id>/visualization/` prüft die projektgebundene CAD-Berechtigung. Für Schreiboperationen ist `rw` erforderlich.
- Flask nimmt unter `/api/v1/scenes` und `/api/v1/renders` Daten und Aufträge an. Die API hat eigene Docker-Volumes für PostgreSQL und die Dateien in `/data`. Derselbe GLB-Inhalt wird pro Projekt anhand des SHA-256-Hashs wiederverwendet. `src/contracts.py` prüft die Daten vor der Aufnahme. Das Schema legt der Dienst beim Start an.
- Ein separater Python-Prozess holt den nächsten Auftrag ab und startet Blender im Hintergrund mit dem mitgelieferten Skript, deaktivierter automatischer Skriptausführung und einem temporären Verzeichnis je Auftrag. Cycles berechnet Lichttransport, Schatten, Reflexionen und Transmission mit adaptivem Sampling, Entrauschung und AgX. Der Worker erstellt die Vorschau, verarbeitet die Farbkorrektur und kodiert Filme.
- Für mehrere GPUs je einen Worker mit eigener Geräteauswahl starten. PostgreSQL sperrt beim Abruf die jeweilige Zeile mit `FOR UPDATE SKIP LOCKED`. Die Worker verlängern ihre Zuteilung über Statusmeldungen. Nach 120 Sekunden ohne Rückmeldung kann ein anderer Worker übernehmen. Nach drei abgelaufenen Zuteilungen endet der Auftrag mit Fehler. Ein Abbruch entzieht dem Worker den Schreibzugriff auf diesen Auftrag. Die Verteilung erfolgt pro Auftrag, ein einzelner Film bleibt bei einem Worker.
- Maximal 128 MiB je Szene, 128 temporäre Szenen und 16 aktive Aufträge pro Projekt. Maximal 256 MiB je Ergebnis und 64 MiB zur Filecloud-Übergabe. Laufende Worker lösen beim Start und dann stündlich die Bereinigung aus. Abgeschlossene, fehlgeschlagene und abgebrochene Aufträge sowie ungenutzte Szenen werden nach sieben Tagen entfernt. Veröffentlichte Projektdateien bleiben in Filecloud.
- Es werden keine Benutzerzugangsdaten in der Renderwarteschlange gespeichert. Die API sollte ausschließlich im internen Netz erreichbar sein. Nur vertrauenswürdige Worker anmelden. Diese erhalten Projektdaten für die Berechnung. Für externe Rechner einen verschlüsselten Transport über ein geschütztes Netz einrichten.

## Windows mit dem integrierten JANY-Start

Benötigt werden Python 3.12, Docker, Blender 5.2 und für den Standard-Worker eine OptiX-fähige NVIDIA-GPU. Der Launcher findet Blender über `BLENDER_BIN`, den Suchpfad oder den Windows-Installationspfad von Blender 5.2. Die Installation richtet die Python-Umgebung unter `%LOCALAPPDATA%\VECTOPLAN\Render` ein und aktiviert den Start für diese Arbeitskopie.

Im Verzeichnis `services/vectoplan-server/services/vectoplan-visualization` ausführen.

```powershell
py -3.12 scripts/local_worker.py install
py -3.12 scripts/local_worker.py start
py -3.12 scripts/local_worker.py status
py -3.12 scripts/local_worker.py stop
```

Die Befehle sind einzelne Aktionen. `status` zeigt auch den Pfad zum Worker-Protokoll. `stop` fordert das Beenden nach dem laufenden Auftrag an. Die Root-Skripte `py -3.12 start.py --only server` und `py -3.12 stop.py --only server` binden den installierten Worker unter Windows ein. Für einen reinen Serverstart die bereits vorhandenen Abhängigkeiten des Stacks berücksichtigen. Der integrierte Start leitet die Dienstschlüssel aus der lokalen JANY-Konfiguration ab. Der Standard-Port ist 5112 plus JANY-Portversatz, lokal also [8112](http://127.0.0.1:8112/health/ready).

### Getrennter Betrieb und weitere Geräte

Beim direkten Einsatz von `../../docker-compose.yml` vor dem Start unabhängige Zufallswerte für `VISUALIZATION_CAD_SECRET`, `VISUALIZATION_WORKER_SECRET`, `VISUALIZATION_LIBRARY_SECRET` und `VISUALIZATION_DB_PASSWORD` setzen, z. B. jeweils 32 zufällige Bytes in Hex. Der Standard-Port ist dann 5112 auf localhost. Die API meldet ohne konfigurierte CAD- und Worker-Schlüssel keine Bereitschaft. Web- und Worker-Abhängigkeiten sind in getrennten Dateien erfasst.

Für einen zweiten Worker aus demselben Quellstand nur den Worker-Schlüssel über dessen Umgebung bereitstellen. URL, Backend, Gerätenummer und Name sind konfigurierbar. Folgendes Beispiel nutzt einen lokalen Zugang zum Dienst.

```powershell
python -m pip install -r requirements-worker.txt
python scripts/render_worker.py --url http://127.0.0.1:8112 --device OPTIX --gpu 0 --name workstation
```

Weitere Optionen sind `--blender`, `--once` und `--timeout` in Sekunden. CUDA, HIP, METAL, ONEAPI und CPU sind auswählbar. Auf dem Entwicklungsrechner wurde OptiX getestet.

## Tests

In einer eigenen Testumgebung die API- und Worker-Abhängigkeiten sowie pytest installieren. Der PostgreSQL-Test läuft im integrierten API-Container in einem temporären Schema. Der Filecloud-Test benötigt zusätzlich die Testabhängigkeiten von vectoplan-filecloud und verwendet eigene Datenbanken. Er prüft die HTTP-Übergabe und zwei Versionen je Ausgabeformat. Er schreibt keine Dateien in ein Benutzerprojekt.

```powershell
python -m pytest -q tests/test_api.py
python tests/filecloud_smoke.py
Get-Content tests/postgres_smoke.py -Raw | docker exec -i jany-intranet-server-server-vectoplan-visualization-1 python -
python ../../scripts/sync_project_files.py --check
```

Für den lokalen Browsertest werden Chrome, Playwright, die CAD-Abhängigkeiten und Blender benötigt. Die Ports 18551 und 18552 müssen frei sein. Die Tests erzeugen ein isoliertes Musterprojekt mit eigener API und starten einen Worker. Mit `--model` kann alternativ ein CAD-Modell als JSON über die Standardeingabe geliefert werden. Mit `--series` beim Foto werden zwei verschiedene Ergebnisse abgerufen. Für ein Modell mit Grünflächen prüft `--plant` den Einbau der Systemmodelle, `--eye` die Ansicht aus Augenhöhe. Der Zusatz `--layers` beim Testfoto prüft den Import eines GLB-Modells, ein synthetisches Höhenraster und ein Punktlicht einschließlich Rendering. Die Umgebungsvariable `RENDER_TEST_QUALITY` überschreibt die Testqualität mit `draft`, `standard`, `high` oder `ultra`.

```powershell
New-Item -ItemType Directory -Force "$env:TEMP\vectoplan-render-test"
foreach ($mode in "photo","pano","film") {
    python tests/smoke_render.py $mode "$env:TEMP\vectoplan-render-test"
}
```
