# API

## Orientierung im Server-Repository

| Einstieg | Inhalt |
|---|---|
| [00.01 · Reproduzierbarer Integrationsstand](docs/00_01_INTEGRATION.md) | Quellstände, gemeinsame Prüfungen, Solver-Ausfall und Übergabe an 00.02 |
| [00.02 · Gemeinsames CAD-Modell](docs/00_02_MODELLVERTRAG.md) | Objektbezüge, Geschosse, Öffnungen und Berichte. Sechs Revisionen über CAD, Editor und Core mit Übergabe an 00.03 |
| [00.03 · Ein Projekt über sechs Dienste](docs/00_03_PROJEKTDURCHLAUF.md) | Projektzugriff, Wiederaufnahme und versionierte Filecloud-Zustellung mit Übergabe an 00.04 |
| [00.04 · Modellmengen bis ins LV](docs/00_04_MODELLMENGEN.md) | Geometrie, Herkunft, Überschneidungen und Freigabe mit Prüfwerten für 00.05 |
| [00.05 · District in CAD und Editor](docs/00_05_DISTRICT.md) | Brückenprüfung, begrenzte Variantensuche und bestätigte Studie im CAD-Modell mit Übergabe an 00.06 |
| [00.06 · Gebäudebezug von Grundriss und Fassade](docs/00_06_GEBAEUDEBEZUG.md) | Geschosse, Räume und Öffnungen, aktive Hülle, Zuordnungsprüfung und LV-Hinweise |
| [Systemstand und Übergabe an Chat 00](docs/CHAT_00_SYSTEMSTAND.md) | 18 Teilprojekte, 33 Compose-Dienste, Stand der Bereiche 01–05, Abhängigkeiten, Risiken, Prüfreihenfolge und Abnahmekriterien |
| [Integrationsprüfplan für Chat 00](docs/CHAT_00_PRUEFPLAN.md) | Ausführbare Checks, Sollwerte, Gegenproben und Vorlage für das Ergebnisprotokoll |
| [Variablen abgleichen](docs/CHAT_00_VARIABLEN.md) | [Compose-Zuordnungen](docs/CHAT_00_VARIABLEN.csv) und [Python-Fundstellen](docs/CHAT_00_LESER.csv) ohne Konfigurationswerte |
| [CAD · Modellieren 04.01–04.11](services/vectoplan-cad/docs/04_MODELLIEREN.md) | Werkzeugkarte, Dateien, Koordinaten, Modellprüfung, Speicherweg und Kontrollversuche |
| [Gemeinsamer Planungsbereich](docs/PLANUNGSBEREICH.md) | Zuständigkeiten von App, CAD und Fachmodulen sowie gemeinsam erzeugte Dateien |
| [Modellmengen und LV](docs/MODELLMENGEN_BETRIEB.md) | Gespeicherter Modellstand, Leistung, Zuordnung und Abgleich |

Der Systembericht ist eine datierte Bestandsaufnahme. Für die Orientierung in einem
vorhandenen System beginnen die Prüfungen mit `docker compose ps -a` und den
Versionsständen der Arbeitskopien. Ein Daten-Reset gehört **nicht** zur Prüfung.

[Projektdateien und Versionsverlauf](docs/PROJEKTDATEIEN.md) beschreibt die
Ablage in Filecloud und die Anbindung neuer Dienste und Dokumenttypen.

## Start und vollständiger lokaler Daten-Reset

Der vollständige Root-Start startet zuerst den Geo-Stack aus
`../vectoplan-bigdata` und danach Chunk, Library, Filecloud, OpenLayers und die
nachgelagerte Chunk-Reconciliation aus diesem Repository:

```powershell
python ..\..\start.py
```

Beim manuellen Start muss BigData-Geo zuerst bereit sein. Der Server-Stack
enthält GeoServer und GeoServer-Orchestrator nicht mehr selbst:

```powershell
docker compose -p vectoplan-bigdata -f ..\vectoplan-bigdata\docker-compose.yml up -d --build geoserver-orchestrator
docker compose up -d --build
```

Container zu entfernen löscht die benannten PostgreSQL-/Medien-Volumes nicht.
Ein **vollständiger lokaler Server-Reset mit unwiderruflichem Datenverlust** ist:

```powershell
docker compose down --volumes --remove-orphans
docker compose -p vectoplan-bigdata -f ..\vectoplan-bigdata\docker-compose.yml down --volumes
docker compose up -d --build
```

Vor dem Reset kann mit `docker volume ls` geprüft werden, welche
`vectoplan-server_*`-Volumes vorhanden sind. Ohne `--volumes` bleiben Projekte,
Chunk-Welten und Filecloud-Daten absichtlich erhalten.

## Technische Dokumentation

Die aktuelle System-, Service-, Betriebs- und Migrationsdokumentation liegt in
[`../vectoplan-bigdata/doku`](../vectoplan-bigdata/doku/README.md).

- [01 · Automatische Grundrissgenerierung bis Phase 3.7](services/vectoplan-automatic-plan/docs/floorplans/README.md) mit [Übergabe für Chat 00](services/vectoplan-automatic-plan/docs/floorplans/UEBERGABE_00.md), [Variablen und Schnittstellen](services/vectoplan-automatic-plan/docs/floorplans/SCHNITTSTELLEN_00.md) und [Prüfplan](services/vectoplan-automatic-plan/docs/floorplans/PRUEFPLAN_00.md)
- [Automatic District · Grundstück, Bebauung, Parken und Masterplanung](services/vectoplan-automatic-plan/docs/district/README.md) mit [Integrationsstand für Chat 00](services/vectoplan-automatic-plan/docs/district/UEBERGABE_00.md)
- [03 · Automatic Structure](services/vectoplan-automatic-plan/docs/structure/SYSTEMSTAND.md) mit [Daten und Zuständigkeiten](services/vectoplan-automatic-plan/docs/structure/SCHNITTSTELLEN_00.md) und [Prüfplan](services/vectoplan-automatic-plan/docs/structure/PRUEFPLAN_00.md)
- [04 · CAD-Modellieren bis 04.11](services/vectoplan-cad/docs/04_MODELLIEREN.md) mit [Systemstand und Verbindungen](docs/CHAT_00_SYSTEMSTAND.md) und [Integrationsprüfplan](docs/CHAT_00_PRUEFPLAN.md)
- [05 · Automatic Facade – Übergabe an 00 und Integrationsprüfungen](services/vectoplan-automatic-plan/docs/facade/UEBERGABE_00.md) · [Systemstand](services/vectoplan-automatic-plan/docs/facade/SYSTEMSTAND.md) · [Datenfluss und Variablen](services/vectoplan-automatic-plan/docs/facade/DATENFLUSS.md)
- [Grundstücksauswahl, Grundstücksraster und WorldEdit](services/vectoplan-editor/docs/PARCEL_GRID_AND_WORLDEDIT.md)
- [Parametrische Dächer und Polygonbereiche in CAD und WorldEdit](services/vectoplan-editor/docs/PARAMETRIC_ROOF_AND_POLYGON_AREAS.md)
- [Dynamische Geodaten-Overlays](services/vectoplan-chunk/docs/GEODATA_OVERLAYS.md)
- [Earth-Geländepipeline](services/vectoplan-chunk/docs/EARTH_DGM_PIPELINE.md)
- [CAD↔Chunk-Abbildungsvertrag](services/vectoplan-core/docs/CAD_CHUNK_MAPPING.md)
- [Construction Recognition](services/vectoplan-core/docs/CONSTRUCTION_RECOGNITION.md)
- [Portal, Workspace-Reiter und Veröffentlichungen](services/vectoplan-app/README.md)
- [Projektgebundene Dateien und Berechtigungen](services/vectoplan-filecloud/README.md)
- [CAD-Visualisierung, Render-Worker und Betrieb](services/vectoplan-visualization/README.md)

## Earth-Geländepipeline

Die vollständige Dokumentation des produktiven Weges von Webscraper und GeoServer-Orchestrator über den versionierten DGM-Cache bis zu Chunk-Service, Projektkarte und begehbarer 3D-Oberfläche liegt unter [`services/vectoplan-chunk/docs/EARTH_DGM_PIPELINE.md`](services/vectoplan-chunk/docs/EARTH_DGM_PIPELINE.md).


http://localhost:8080/
http://localhost:8088/dashboard/list/

http://localhost:8088/
