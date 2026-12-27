# Chat 00 · Systemstand und Übergabe aus CAD-Modellieren

**Lokaler Stand vom 25. Dezember 2026** · [Server-README](../README.md) · [Werkzeugkarte und Technik 04](../services/vectoplan-cad/docs/04_MODELLIEREN.md) · [Variablenabgleich](CHAT_00_VARIABLEN.md) · [Integrationsprüfplan](CHAT_00_PRUEFPLAN.md)

> **Nachtrag 00.01** · Die unten dokumentierten Abweichungen sind Ausgangsbefunde der Übergabe. Den neuen Stand für Generatoren, Leser, Konfiguration und Prüfungen beschreibt [00.01 · Reproduzierbarer Integrationsstand](00_01_INTEGRATION.md).

## 1. Entscheidungslage

Die Entwicklung in **04 – Modellieren** ruht nach 04.11. Die elf Pakete sind in der untersuchten CAD-Arbeitskopie vorhanden. Das ausgelieferte CAD lässt sich im Musterbetrieb testen. Für eine gemeinsame Abnahme fehlen ein reproduzierbarer Quellstand über die Submodule, zwei Abgleiche generierter Dateien und der Nachweis eines vollständigen Projektwegs über mehrere Dienste.

| Beobachtung | Belastbare Aussage | Offen für 00 |
|---|---|---|
| Server `363116b`, CAD `13614f0` | HEAD-Kurzstände bei der Aufnahme. Der Arbeitsbaum enthält weitere Änderungen und neue Dateien. | Für jedes Repo HEAD, Diff, unversionierte Dateien und tatsächlich verwendetes Image gemeinsam erfassen. Ein Checkout allein rekonstruiert diesen Stand nicht. |
| [Haupt-Compose](../docker-compose.yml) | 33 aufgelöste Dienste. `docker compose config --quiet` erfolgreich. [18 Submodule](../.gitmodules) liegen unter `services/`. | Vollständigen Startweg, Netzwerke, Secrets, weitere Stacks und Profile in der Zielumgebung prüfen. |
| `docker compose ps -a` im Projekt `vectoplan-server` um 10:42 Uhr Ortszeit, UTC+1 | Ein Eintrag, `vectoplan-cad` lief gesund auf `127.0.0.1:5104 → 5000`. Container `vectoplan-server-vectoplan-cad-1`, Image-ID beginnt mit `60296cbfb2db`. | Für die übrigen 32 Definitionen gab es in diesem Projekt keinen Laufzeitnachweis. Separat betriebene Stacks sind damit nicht beurteilt. |
| CAD über HTTP | [Bereitschaft](http://127.0.0.1:5104/health/ready) erfolgreich, [Würfelseite](http://127.0.0.1:5104/cad?sample=1&design=1&view=3d) HTTP 200. 50 ausgewählte Skripte und Styles aus dem Modellierumfeld stimmen nach Zeilenendennormalisierung mit dem Arbeitsbaum überein. | Der weitere Vergleich zeigt einen abweichenden Grundrissstand. |
| CAD-Image gegen Arbeitsbaum | 188 von 190 verglichenen Dateien gleich. `static/cad/automatic_plan.js` und dessen Einbindung in `templates/cad/index.html` weichen ab. | Laufend `routes5-facade6`, lokal `routes7-facade6`. Vor gemeinsamer Abnahme von 01 und 04 den abgestimmten Stand bauen und erneut per HTTP prüfen. |
| CAD-Tests | 211 Python-Tests im isolierten Image bestanden. 329 Node-Tests im Arbeitsbaum bestanden. Die elf Modellier-Szenarien wurden bei der Umsetzung einzeln im Browser geprüft. | Kein neuer vollständiger Browserlauf aller übrigen Szenarien und keine dienstübergreifende Freigabe. |
| Server-Tests | Drei Tests über `unittest discover`. Editor-Deployment und Filecloud-Katalog bestanden. Planungstest meldet `planning_assets.html`. | Gesonderter Abgleich der Projektszene mit dem Editor meldet außerdem `cad_profiles.ts`. |
| Editor-Generator | TypeScript 6.0.2 mit der Editor-Konfiguration und 253 Projektdateien. In `cad_profiles.ts` im Arbeitsbaum null Diagnosen, für den aktuell generierten Text im Speicher zweimal `TS2304` für `root`. | Vor der Synchronisation den fehlenden Bezug auf die Instanzfunktion lösen. Der Vergleich prüfte nur diese Datei im Projektkontext, keinen vollständigen Editor-Build. |
| Direkter Vergleich der bestehenden Leser | Standardkörper beidseitig lesbar. Die senkrechte Einzelfläche wird vom Editor-Leser abgewiesen. Bei vier kreisförmig angeordneten Trägern liefert der CAD-Leser vier `array_member`-Felder und der Editor-Leser keines. | Aktueller Integrationsfehler auf Funktionsebene. Die Auswirkung auf einen echten Projektstand und einen späteren Speichervorgang muss im Verbund geprüft werden. |

**Wichtig für parallel arbeitende Teams.** Schon vor der redaktionellen Änderung waren unter anderem `.env.example`, `docker-compose.yml`, `scripts/sync_planning.py` und 16 Submodul-Arbeitsbäume verändert. Ein kleines `m` am Submodul ist ein Hinweis auf lokale Änderungen. Im Teilprojekt selbst auf neue Dateien prüfen. Vor einem gemeinsamen Build weder pauschal Arbeitsstände zurücksetzen noch die Submodule blind auf die referenzierten Commits bringen. Bei der Dokumentationsrunde wurden keine generierten Ziele aktualisiert, keine Dienste neu gebaut oder neu gestartet und keine Systemvariablen verändert.

## 2. Wegweiser durch die Repositories

- **Koordination.** `vectoplan-server` enthält die Compose-Dateien, [.env.example](../.env.example), [gemeinsame Skripte](../scripts/), [Vertragstests](../tests/), [Projektdatei-Client](../project_files/client.py) und diese Dokumentation. `services/` enthält separat versionierte Dienst-Repositories. Änderungen dort im jeweiligen Repo sichern und anschließend die zusammengehörigen Submodulstände im Server referenzieren.
- **Start.** Laut [Server-README](../README.md) koordiniert `../../start.py` den lokalen Gesamtstart mit dem Geo-Stack aus `../vectoplan-bigdata`. GeoServer und Orchestrator gehören zum Nachbarprojekt. `docker-compose.editor.yml` beschreibt einen kleineren [Editor-Entwicklungsstack](../docker-compose.editor.yml) mit eigenen Annahmen. Vor einem Vergleich festhalten, welcher Startweg benutzt wurde.
- **Weitere Systeme.** Nachbarprojekte wie `../vectoplan-auth`, `../vectoplan-client`, `../vectoplan-platform`, `../vectoplan-accounting` und `../vectoplan-architektur` sind keine der 33 Definitionen. Konten, Sitzung, externe Worker, Geo- oder Wiki-Dienste bei Bedarf am konkreten Übergang prüfen. Ihr Laufzeitstand ist hier offen.
- **Orientierung im Dienst.** Viele Dienste verwenden `app.py` für den Anwendungsaufbau, `config.py` für Einstellungen, `routes/` für Eingänge, `src/` bzw. `services/` für fachliche Verarbeitung, `tests/` für Verträge und `Dockerfile` für die Laufzeit. QS und Schall haben abweichende Einstiegspunkte. Beim Editor zusätzlich die TypeScript-Quellen prüfen.
- **Gemeinsame Planung.** [PLANUNGSBEREICH.md](PLANUNGSBEREICH.md) beschreibt das gemeinsame Fenster und die Modulgrenzen. [CAD_FAHRPLAN.md](CAD_FAHRPLAN.md) ist ein technischer Entwurf vom 12. Dezember. Die [CAD-Übergabe](../services/vectoplan-cad/docs/04_MODELLIEREN.md) ordnet die realisierten Werkzeugpakete zu. Frühere Analysen bleiben historische Quellen.

### Die 18 Teilprojekte

Die Spalte „Prüfpunkt“ benennt die für 00 relevante Grenze. Sie bedeutet weder einen festgestellten Defekt noch eine erfolgreiche Laufzeitprüfung des betreffenden Dienstes. Pfade innerhalb einer Zeile sind relativ zum verlinkten Repo.

| Teilprojekt | Wo beginnen und was ist vorhanden? | Prüfpunkt für 00 |
|---|---|---|
| [App](../services/vectoplan-app/) | `services/workspace_embed_service.py` für Arbeitsbereich und Zugriff, `routes/projects_api.py` und `services/planning.py` für Projekt und Planung, `static/js/chat/` für Kommunikation, `static/planning/` für gemeinsame Bedienung. | Öffentliche Projekt-ID und Core-Zuordnung, Bearbeitungsrecht, Einbettung, Aktualisierung anderer Ansichten, Projektwechsel ohne alte Daten. |
| [Automatic Plan](../services/vectoplan-automatic-plan/README.md) | `routes/generation.py` verteilt Varianten nach Schema. `src/`, `shared/`, `tests/` und `docs/` enthalten unterschiedliche Rechenkerne, Browserteile und Referenzfälle. | Verfügbarkeit jedes Schemas, Transportgrenzen, Ergebnisalter, eindeutige Rückübernahme. Lokale Module einzeln einordnen. |
| [CAD](../services/vectoplan-cad/docs/04_MODELLIEREN.md) | `routes/cad.py`, `src/core/client.py`, `src/model_boolean.py`, `templates/cad/index.html`, `static/cad/js/` und `tools/`. Plan, Entwurf, 3D-Bearbeitung, Modellprüfung und gemeinsame Fachansicht. | Welcher Befehl verändert nur die Vorschau, den Entwurf oder die gemeinsame Welt? Verknüpfungen, Rechte und Revision nach dem Speichern kontrollieren. |
| [Chunk](../services/vectoplan-chunk/) | `routes/` und `src/` für Welt, Zellen und Bearbeitung. [Geodaten-Overlays](../services/vectoplan-chunk/docs/GEODATA_OVERLAYS.md) dokumentieren die Kartenseite. | Welt-ID, Raster, Import, Geodatenstand und erneutes Laden. Freie CAD-Körper bei Mengen nicht zusätzlich als Weltbauteile zählen. |
| [Converter](../services/vectoplan-converter/README.md) | `routes/`, `src/` und `workers/`. Import, Normalisierung und Export, CAD-Bridge-Modelle für Core. Native Werkzeuge und Plan2D-Worker haben eigene Laufzeitvoraussetzungen. | Einheiten, Layer, Kennungen, externe Programme und Fehlerpfad eines nicht unterstützten Formats. Ein erreichbarer HTTP-Dienst bestätigt keinen nativen Worker. |
| [Core](../services/vectoplan-core/) | [routes/construction.py](../services/vectoplan-core/routes/construction.py) für Entwurfsrevisionen und Mengen, `src/construction/` für fachliche Auswertung. Verbindung zu Projekten, Importen und Chunk. | Korrekte Projektauflösung, konkurrierende Schreibvorgänge, gleiche Daten nach Reload, eindeutiger Mengenstand. |
| [Editor](../services/vectoplan-editor/) | `routes/cad.py`, `src/frontend/scene/cad_project_scene.ts`, `cad_profiles.ts`, `src/frontend/render/editor_viewport.ts` und `src/frontend/world_edit/`. 3D-Welt und gemeinsame Entwurfsszene. | Eigener Build, gemeinsame Geometrie, Änderung in beiden Richtungen. Vertikale Flächen und gekoppelte Reihen sind konkrete Risikofälle. |
| [Energie](../services/vectoplan-energie/) | `frontend/energy-view.js`, `routes/energie.py` und `src/calculations/envelope.py` für Gebäudehülle und Bauteilwerte. | Schichten, Materialversion und Vollständigkeit prüfen. Die Anzeige eines U-Werts ist kein Nachweis einer vollständigen Gebäudebilanz. |
| [Filecloud](../services/vectoplan-filecloud/) | `src/filecloud/systems.py`, `routes/` und `src/`. Projektakte, fachlich gebundene Dateien, Versionen und Prüfabläufe. | Projektberechtigung, stabile fachliche ID, Wiederholung, Reihenfolge und Teilfehler. Zugriff über die Benutzeridentität gesondert testen. |
| [Language](../services/vectoplan-language/README.md) | `app.py`, `config.py`, `routes/`. Gemeinsame Übersetzung vor LibreTranslate. | Sprachcookie, Quellsprache, Modellverfügbarkeit und Zeitlimit. Fachwerte, Formeln, Kennungen und Zahlenformate unverändert lassen. |
| [Library](../services/vectoplan-library/) | `frontend/assembly-*.js`, `src/library/services/assemblies.py`, `routes/library_definition_routes.py` und [LV-Ziele](../services/vectoplan-library/routes/lv_targets.json). Materialien, Varianten, Aufbauten, Leistungen. | Stabile IDs und Versionen zwischen CAD, Energie, Statik, Schall und LV. Bei Ersatzkatalog im Client Verbindungsfehler erkennen. |
| [LV](../services/vectoplan-lv/) | `src/lvs/`, `src/lvs/templates/` und `routes/`. [Modellmengen, Kalkulation und Abgleich](MODELLMENGEN_BETRIEB.md). | Richtige Einheit und Bauphase, kein Doppelansatz, Erhalt manueller Änderungen. Veröffentlichung nach Transaktionsabschluss genau einmal auslösen. |
| [Mail](../services/vectoplan-mail/README.md) | `app.py`, `routes/`, `services/`. Gemeinsame Projektpostfächer, interner SMTP-Eingang und Ablage in Filecloud. | Im isolierten Test EML-Zuordnung und Anhänge prüfen. Keine echten Empfänger in Integrationsfällen verwenden. |
| [OpenLayer](../services/vectoplan-openLayer/) | `app.py`, `routes/`, `src/` sowie `static/`. Compose-Name `openlayer`. Standort, Grundstück und Kartenansicht mit externem Geodatenbezug. | Projektstandort gegen Demoposition prüfen. Karte, Grundstück, Orientierung, Welt und Modell nicht gegeneinander doppelt verschieben. |
| [QS](../services/vectoplan-qs/app.py) | Einstieg in `app.py`. Authentifizierter App-Zugang, Anfragen an LV, Library, Filecloud und externes Fachwiki. [Materialbedarf und Freigaben](MATERIALBEDARF_UND_QS.md). | Rollen und Fachstatus, Dokumentbezug, Ausfall von Wiki oder Produktquelle. Eine bestandene Netzprüfung gibt kein Material frei. |
| [Schall](../services/vectoplan-schall/README.md) | `app.py`, `frontend/sound-view.js`, `src/`. In der App zusätzlich `services/acoustic_book.py`. Zusammenspiel von Räumen, Anschlüssen und Schallheft. | Berechnung nur für belegte Eingaben und unterstützte Fälle bewerten. Gespeicherten Heftstand und PDF vergleichen. Docker-Build benötigt CAD-Quellen als zusätzlichen Kontext. |
| [Statik](../services/vectoplan-statik/) | `routes/statik.py`, `src/projects/planning.py` und `src/reports/`. Bestätigte Positionen, Berechnungen, PDF und SAF. | Modellrevision, Lasten, Ersatzsystem und erneute Prüfung nach Änderungen. Das lokale Tragwerksmodul 03 und dieser Fachdienst haben unterschiedliche Aufgaben. |
| [Visualization](../services/vectoplan-visualization/README.md) | `routes/`, `src/`, `scripts/`. Auftragsverwaltung und Datenbank. In CAD `studio_visual.js` und `src/visualization` als Einstieg. | Berechtigungen, Materialbezug, Worker-Annahme, Ergebnis und Dateiablage gesondert nachweisen. Der Auftragseingang belegt noch kein fertiges Bild. |

## 3. Compose und Betrieb

Die 18 fachlichen Hauptdienste werden durch acht Datenbanken, vier Initialisierungsjobs, die App/Chunk-Reconciliation, den Kartenworker und LibreTranslate ergänzt. `depends_on` beschreibt Startbedingungen. Aufrufe zur Laufzeit, Browsernavigation und Build-Abhängigkeiten stehen darüber hinaus im Code.

- **Port** zeigt den bei der Aufnahme aufgelösten Host-Port vor dem Container-Port. „intern“ bedeutet ohne hier veröffentlichten Port. Diese Angabe sagt nichts über den laufenden Status aus.
- **H** bedeutet `service_healthy`, **E** bedeutet `service_completed_successfully`, **S** bedeutet `service_started`. In der Spalte „wartet auf“ ist `vectoplan-` abgekürzt. Ein erfolgreich beendeter Initialisierungsjob ist erwartbar.
- **N** steht für die projektinterne Bridge `vectoplan-net`. **G** steht für `vectoplan-shared`, extern standardmäßig `vectoplan-shared-net`. **X** steht für `vectoplan`, extern standardmäßig `vectoplan-scraper-network`.
- **Env** zählt die Zuweisungen des Haupt-Compose nach Vererbung. Ein Wert 0 lässt interne Defaults aus dem Image zu. Healthchecks können im Dockerfile liegen, beispielsweise bei [Automatic Plan](../services/vectoplan-automatic-plan/Dockerfile), [Schall](../services/vectoplan-schall/Dockerfile) und [Converter](../services/vectoplan-converter/Dockerfile).

| Dienst | Port | Wartet auf | Netze | Env |
|---|---|---|---|---:|
| `openlayer` | 5190:8090 | – | X, N, G | 26 |
| `vectoplan-app` | 5103:8000 | app-db (H), library (H), chunk (H), lv (S), cad (S), core (S) | X, N, G | 176 |
| `vectoplan-app-db` | 15435:5432 | – | N | 4 |
| `vectoplan-app-reconcile-chunk` | – | app (H), chunk (H) | N, G | 176 |
| `vectoplan-automatic-plan` | intern 5000 | – | N | 0 |
| `vectoplan-cad` | 5104:5000 | automatic-plan (H), core (H), library (H) | N, G | 43 |
| `vectoplan-chunk` | 5102:5000 | chunk-db (H), chunk-init (E) | X, N, G | 137 |
| `vectoplan-chunk-db` | 15433:5432 | – | N | 4 |
| `vectoplan-chunk-init` | – | chunk-db (H) | N | 146 |
| `vectoplan-converter` | intern 5000 | – | N | 4 |
| `vectoplan-core` | 5106:5000 | core-db (H), core-init (E), chunk (H) | N, G | 46 |
| `vectoplan-core-db` | 15437:5432 | – | N | 4 |
| `vectoplan-core-init` | – | core-db (H) | N | 45 |
| `vectoplan-editor` | 5100:5000 | library (H), chunk (H), cad (H) | N, G | 118 |
| `vectoplan-energie` | 5108:5000 | – | N, G | 35 |
| `vectoplan-filecloud` | 5107:5000 | filecloud-db (H) | N, G | 51 |
| `vectoplan-filecloud-db` | 15439:5432 | – | N | 4 |
| `vectoplan-language` | intern 8000 | libretranslate (H) | N | 30 |
| `vectoplan-library` | 5101:5000 | library-db (H) | N, G | 119 |
| `vectoplan-library-db` | 15432:5432 | – | N | 4 |
| `vectoplan-libretranslate` | intern 5000 | libretranslate-init (E) | N | 17 |
| `vectoplan-libretranslate-init` | – | – | N | 0 |
| `vectoplan-lv` | 5105:5000 | lv-db (H), lv-init (E) | N, G | 50 |
| `vectoplan-lv-db` | 15436:5432 | – | N | 4 |
| `vectoplan-lv-init` | – | lv-db (H) | N | 50 |
| `vectoplan-mail` | intern 5000, 8025 | mail-db (H) | N | 9 |
| `vectoplan-mail-db` | intern 5432 | – | N | 3 |
| `vectoplan-map-cache-worker` | – | core (H) | N | 44 |
| `vectoplan-qs` | intern 5000 | – | N, G | 8 |
| `vectoplan-schall` | intern 5000 | – | N | 2 |
| `vectoplan-statik` | 5111:5000 | – | N, G | 30 |
| `vectoplan-visualization` | 5112:5000 | visualization-db (H) | N | 4 |
| `vectoplan-visualization-db` | intern 5432 | – | N | 3 |

**Folgen für den Betrieb.** Core wartet auf Chunk. CAD wartet auf Core, Library und Automatic Plan. Der Editor wartet auf CAD, Chunk und Library. Die App verlangt für CAD, Core und LV nur den gestarteten Zustand. Eine bereits sichtbare App kann daher auf eine noch nicht fachlich verfügbare Funktion treffen. Für die spätere Projektabstimmung läuft `vectoplan-app/src/scripts/reconcile_chunk_projects.py` als gesonderter Job. Der frühere gezielte Start von CAD ohne Abhängigkeiten erklärt, warum das Muster funktionieren kann, obwohl die übrigen Container im Projekt fehlen.

### Schnelle Leseprüfung aus dem Server-Root

```powershell
git status --short
git submodule status
git -C services/vectoplan-cad status --short
docker compose config --quiet
docker compose config --services
docker compose ps -a
docker compose images
Invoke-RestMethod -Uri 'http://127.0.0.1:5104/health/ready'
```

Bei abweichender Portbelegung die tatsächliche Adresse verwenden. Die Konfiguration nur gefiltert dokumentieren. Eine vollständige interpolierte Ausgabe kann vertrauliche Werte enthalten. Für die Zusammenführung [Host- und Zielnamen](CHAT_00_VARIABLEN.csv), [Python-Fundstellen](CHAT_00_LESER.csv) und [methodische Grenzen](CHAT_00_VARIABLEN.md) zusammen verwenden.

## 4. Die Arbeitsbereiche 01 bis 05 zusammenführen

Die Nummern bezeichnen fachliche Entwicklungsstränge mit unterschiedlichen Reifegraden. Sie entsprechen weder fünf getrennten Containern noch fünf Versionen desselben Schemas. Die folgenden Stände von 01, 02, 03 und 05 stammen aus ihren lokalen Fachunterlagen und dem Routenvergleich. Ihre Testreihen wurden im Rahmen dieser 04-Übergabe nicht erneut ausgeführt.

| Bereich | Aktueller Stand im Arbeitsbaum | Konsequenz für die Integration |
|---|---|---|
| [01 · Grundriss](../services/vectoplan-automatic-plan/docs/floorplans/SYSTEMSTAND.md) | Dokumentiert bis Phase 3.7. 36 Kategorien und 320 Nutzungsprofile, Raumprogramm, Erschließung, Möbelplatzierung und Bemessung ausgewählter Bauteile. | `vp-plan/1`, `vp-room-program/1` und `vp-room-placement/1` getrennt prüfen. Grundrissvarianten in `vp-floor/1` mit Bezug zum ursprünglichen Umriss zurückführen. Verbleibende Engpässe und fachliche Prüfungen sichtbar lassen. |
| [02 · District](../services/vectoplan-automatic-plan/docs/district/UEBERGABE_00.md) | D4.8. Lokales Python-Modul und Studio für Prüfen, Erzeugen und Masterplan. [Datenvertrag](../services/vectoplan-automatic-plan/docs/district/DATENVERTRAEGE.md) und [Beispiele](../services/vectoplan-automatic-plan/tests/district/fixtures/). | `vp-district/1` kann lokal über `run_district` verarbeitet werden. Der gemeinsame Variantenendpunkt hat derzeit keinen eigenen Dispatch für dieses Schema. Laut 02 wird der Auftrag dort mit 422 beantwortet. `vp-site/1` ist ein eigener Bestandsweg. |
| [03 · Automatic Structure](../services/vectoplan-automatic-plan/docs/structure/SYSTEMSTAND.md) | Phase 4.4.6, Datenmodell `vp-structure/1`, Fachkatalog 0.3. [Modell und Studien](../services/vectoplan-automatic-plan/shared/structure/) trennen Entwurf, Auftrag, Varianten und Befunde. | [Schnittstellen](../services/vectoplan-automatic-plan/docs/structure/SCHNITTSTELLEN_00.md) und [Prüfplan](../services/vectoplan-automatic-plan/docs/structure/PRUEFPLAN_00.md) beachten. Lokale Bewertungsobjekte besitzen Funktionen und Referenzen. Vereinbaren, welche normalisierten Daten eine Projektänderung ergeben. |
| [04 · Modellieren](../services/vectoplan-cad/docs/04_MODELLIEREN.md) | 04.01–04.11. Auswahl, Fang, Maßeingabe, Transformieren, Körper, Extrusion, Körperoperationen, Netze, Anordnungen, Messen und Reparatur. | Entwurf `vectoplan-cad-model/1`, getrennte Weltbefehle und ausdrückliche Vorschau. Die Bearbeitung eines freien Körpers liefert nicht automatisch ein vollständiges Gebäude mit Öffnungen, Nutzung und Lastabtragung. |
| [05 · Fassade](../services/vectoplan-automatic-plan/docs/facade/UEBERGABE_00.md) | 05.13b. `vp-facade/1`, systemabhängige Varianten und aktiver Fassadenstand. [Datenfluss](../services/vectoplan-automatic-plan/docs/facade/DATENFLUSS.md) und [Systemstand](../services/vectoplan-automatic-plan/docs/facade/SYSTEMSTAND.md). | Varianten vergleichen, einen Stand bestätigen und denselben Stand in CAD, Editor, Core-Mengen und LV nachweisen. Beim Wechsel der Hülle die Primärstruktur schützen. Eine direkte Python-Analyse eines District-Modells belegt keinen identischen HTTP-Aufruf. |

### Tatsächliche Schnittstellen

| Weg | Aufruf oder Datei | Bedeutung |
|---|---|---|
| CAD → Automatic Plan | `POST /api/v1/cad/automation/plan/variants` → `POST /api/v1/variants` | CAD reicht die zulässige Anfrage an das konfigurierte interne Ziel weiter. Schema und Operation entscheiden über die fachliche Verarbeitung. |
| Editor → Automatic Plan | `POST /editor/api/cad/automation/plan/variants` → gleicher interner Endpunkt | Eigener Proxy und eigene Konfiguration. Beide Zeicheneditoren mit identischen Eingaben prüfen. |
| CAD → Geometrie im CAD-Prozess | `POST /api/v1/cad/model/boolean` | Vorschau für `minus`, `union`, `intersect`, `split`, `hollow` und `collision`. 3 MiB Eingang. Ergebnisse bleiben bis zur Übernahme lokal. |
| Browser → CAD → Core | `GET/PUT /api/v1/cad/core/projects/<project_id>/cad-model` → `/api/v1/projects/<project_id>/cad-model` | Projektgebundener Entwurf mit optimistischer Revision. `project_id` ist hier die Core-Projekt-ID. |
| Editor → Projektszene | `GET/POST /editor/api/cad/projects/<project_id>/worlds/<world_id>/scene` | Projekt- und Weltkontext auflösen. [Editor-Route](../services/vectoplan-editor/routes/cad.py) und [Szenenclient](../services/vectoplan-editor/src/frontend/scene/cad_project_scene.ts) zusammen prüfen. |
| CAD → gemeinsame Welt | `POST /api/v1/cad/commands` | Bei Modelländerung mit Core-Projekt nur unterstützte Befehle weiterreichen. `accepted`, `stateful_storage` und `dispatch` im Ergebnis prüfen. |
| LV → gespeicherte Mengen | `GET /api/v1/projects/by-app/<app_id>/quantities` im Core | Interner lesender Weg mit Dienstzugang. `?domain=1` für Profil, `?revision=1` für Standabfrage. Öffentliche Projektzuordnung und Messstand kontrollieren. |
| CAD → Projektakte | `POST /api/v1/cad/project-files` bzw. bestätigter Modellstand → `POST /api/v1/project-files` in Filecloud | Aktuelle Projektberechtigung und stabile fachliche ID. Getrennte Ergebnisse je Datei. |
| CAD → Visualisierung | `GET/POST /api/v1/cad/core/projects/<project_id>/visualization/<operation>` | [Weiterleitung](../services/vectoplan-cad/src/visualization.py) an zugelassene Ziele. POST erfordert Schreibzugriff. |
| CAD → Katalog | `/library/materials`, `/library/catalog`, `/library/recipes` jeweils unter `/api/v1/cad` | Materialien, Katalog und Rezepte unterscheiden. Reale IDs mit den im Entwurf gespeicherten Werten vergleichen. |

Der [Variantenverteiler](../services/vectoplan-automatic-plan/routes/generation.py) unterscheidet mehrere bestehende Schemata. Der CAD-Proxy prüft 98.304 Byte Eingang, bis 4 MiB JSON-Antwort und nutzt 12 Sekunden Timeout. Neben der Fachvalidierung sind `413`, `429` und fehlende Erreichbarkeit eigene Testfälle. Der Solver begrenzt parallele Arbeit pro Prozess. Einen größeren lokalen District-Auftrag nicht ungeprüft durch denselben Kanal schicken. 00 muss zwischen einem passend begrenzten synchronen Vertrag und einer gesonderten Verarbeitung entscheiden. Dies ist eine offene Architekturentscheidung.

### Gemeinsame Begriffe vor einer Vereinheitlichung

Die Tabelle ist eine **Zuordnung vorhandener Bedeutungen und ein Vorschlag für Prüfregeln**. Sie führt keine neuen Pflichtfelder ein.

| Begriff | Bestehende Namen und Herkunft | Gemeinsame Regel für 00 |
|---|---|---|
| Projekt | App-ID, `projectPublicId`, `coreProjectId`, `app_project_id` und Dienstkontext | Zuordnung aus dem autorisierten Projekt beziehen. Die im Browser sichtbare ID ist kein Zugriffsbeleg. Bei Testdaten unterschiedliche IDs verwenden. |
| Welt | `chunk_project_id`, `chunk_world_id`, ggf. `chunk_universe_id` | Nur die zugeordnete Welt verwenden. Fehlende Hälfte einer Zuordnung ausdrücklich melden. Keine beliebige Welt als Ersatz behandeln. |
| Entwurf | `cad-design-v1`, `vectoplan-cad-model/1`, `revision`, `changeId` | Schlüssel, Nutzdatenformat, Schreibstand und Änderungskennung getrennt speichern. Veraltete Schreibvorgänge abweisen. |
| Rechnerauftrag | `schema`, `operation`, `runId`, `requestId`, `baseRevision` | Nur für unterstützte Schemata verwenden. Ein Rechenlauf kann überholt sein. Ergebnis vor der Übernahme an den aktuellen Stand zurückbinden. |
| Geometrie | `frame.id`, `frameId`, `originXZ`, `northXZ`, `unit`, `sourceUnit`, `up` | Ursprung, Nordrichtung und Höhenbezug je Übergang dokumentieren. Lokale mm und Render-Meter genau einmal umrechnen. X/Z horizontal, Y aufwärts. |
| Gebäude und Teil | `buildingId`, `parts[].id`, `ownerId`, `levelId`, `levels[].y`, `storey` | Ebene immer mit ihrem Eigentümer auflösen. Zwei gleich hohe Ebenen müssen nicht dasselbe Geschoss bezeichnen. |
| Entwurfselement | `bodies[].id`, `primitive_ref`, `sourceId`, `feature.scope`, `feature.key`, `array_member`, `roof_link` | Beziehungen explizit mitführen. Bei Kopie neue Identitäten vergeben, bei erneuter Anzeige und bestätigter Änderung die vorhandenen stabil halten. |
| Fachbezug | `revisions.form`, `structureHash`, `record.basis`, `scene.basis`, `inventory.revision` | Bedeutung und Lebensdauer des jeweiligen Fachmoduls beachten. Ein übereinstimmender Strukturwert ist keine Freigabe durch den Statikdienst. |
| Mengenstand | CAD-Revision, Welt-Fingerabdruck, Koordinatenrahmen, Importmanifest, Beitrags-Hash, Gesamt-ETag | Bei Quelländerungen neu prüfen. Geänderte Geometrie, geändertes Produkt und geänderte Leistung können verschiedene Folgeaktionen erfordern. |
| Datei | Dienst, `kind`, `object`, ggf. `sequence` und Inhalt | Wiederholungen demselben Objekt zuordnen. Dateiname und Firmenpfad sind keine fachlichen Primärschlüssel. |

**Beispiel für einen gemeinsamen Koordinatentest.** Im [Referenzfall aus 03](../services/vectoplan-automatic-plan/docs/structure/SCHNITTSTELLEN_00.md) liegt der Gebäudeursprung bei `[10000,500,20000]` mm, der Teil relativ dazu bei `[3000,200,-1000]`. Der Teilursprung im Projekt ist `[13000,700,19000]`. Die teilbezogene Ebene mit lokaler Höhe 3.600 mm liegt auf 4.300 mm. Mit Gebäudebezug wären es 4.100 mm. Den Fall zusätzlich mit verdrehter Nordrichtung durch CAD und Editor zurückführen. Eine Differenz von 200 mm weist hier unmittelbar auf die falsche Bezugsebene hin.

### Empfohlener Ablauf bei Änderungen zwischen 01–05

1. Im Projekt die gesicherte Modellrevision, Quelle der Geometrie, den Koordinatenrahmen und betroffene Gebäude festhalten. Für eine Variante mit lokalen Identitäten die Zuordnung zum Projekt explizit mitführen.
2. Die jeweilige Fachanfrage aus diesem Stand erzeugen. Einen später eintreffenden älteren Lauf weder in das falsche Gebäude noch in eine neuere Auswahl übernehmen.
3. Ergebnis zunächst als Vorschlag darstellen. Bei 02 neben den Baukörpern auch Teilung, Freiflächen, Erschließung, Bindungen und offene Konflikte prüfen. Bei 03 Ebenen, Auflagerabsichten und Prüfflächen getrennt übernehmen. Bei 05 aktive Variante und Gebäudebindung nachweisen.
4. Eine vom Benutzer bestätigte Änderung als zusammengehörigen Modellschritt ausführen. Die vorhandene Schreibprüfung von Core verwenden. Bei Konflikt zuerst den eigenen Stand erhalten und die neuere Revision laden.
5. Betroffene abhängige Ergebnisse kennzeichnen und neu berechnen. Beispiele sind Öffnungen nach Grundrissänderung, Auflager nach Formänderung, Fassadenbezug nach neuer Geschosshöhe sowie Mengen nach Materialwechsel. Es ist noch zu vereinbaren, welche Übergänge automatisch laufen.
6. In der zweiten Ansicht denselben Stand einlesen. Geometrie, IDs und abhängige Daten vergleichen. Erst danach die fachlichen Ergebnisse, Ablage und Kosten auf demselben Referenzprojekt abnehmen.

## 5. Drei verschiedene Schreibwege und die nachgelagerten Systeme

### A. Entwurf in CAD oder Editor

Die App ermittelt die Projektzuordnung und gibt für vier Stunden einen projektgebundenen Nachweis im Fragment `cad_access` aus. CAD liest und schreibt mit `X-CAD-Access`. `ro` erlaubt den Leseweg, `rw` wird für PUT benötigt. App und CAD brauchen den passenden internen Core-Schlüssel. Der Browser erhält den befristeten Nachweis. In Testprotokollen nur Modus, Ergebnis und Ablaufverhalten festhalten.

[studio_draft.js](../services/vectoplan-cad/static/cad/js/studio_draft.js) kennt lokalen und verbundenen Stand. Der Browser puffert ausstehende Änderungen, und der Server erhält die erwartete Revision mit dem Modell. Im Core-Snapshot gelten 8 MiB und 5.000 Körper als Obergrenzen. Ein wiederholter identischer Schreibversuch auf der direkt folgenden Revision kann bestätigt werden. Ein fremder neuerer Stand führt zum Konflikt. Das Signal `vectoplan:cad-model-changed` und erneutes Lesen aktualisieren andere Ansichten. Nach dem Wechsel in den Editor die Identität und Geometrie vergleichen, einschließlich der Rückübernahme nach CAD.

Bei `403` Projektzuordnung, Berechtigungsmodus, Ablauf, Uhrzeit und Schlüsselzuordnung prüfen. Bei `409` zunächst die eigene lokale Änderung sichern. Bei `413` Größe des konkreten Endpunkts feststellen. Bei `422` die fachliche Meldung des jeweiligen Vertrags lesen. Eine Konfliktsicherung des Entwurfs und ein wiederverwendbares relatives Muster haben verschiedene Zwecke.

### B. Gemeinsame Welt, Grundriss und Import

Für Weltbefehle liegt die fachliche Prüfung in CAD und die Weitergabe an Core im separaten Command-Weg. Eine lokale Zeichenaktion kann ohne persistierten Weltbefehl enden. Bei echten Änderungen den Rückgabestatus, das Weltobjekt nach Reload und die zugehörige Projektion in der anderen Ansicht prüfen. CAD-Bridge-Importe werden mit Dokument-ID, Transformation und Herkunft in Core geführt. Für die Orientierung siehe [CAD und Core-Bridge](CAD_CORE_BRIDGE_ANALYSIS_2026-09-12.md) und die aktuelle [CAD-Route](../services/vectoplan-cad/routes/cad.py).

### C. Projektdatei und Versionierung

Der bestätigte CAD-Modellstand kann als `design` mit Core-Revision und berechtigtem Projektkontext an Filecloud gehen. Zusätzliche Ausgaben sind u. a. PDF, DXF, OBJ, Modell-JSON, Muster und PNG. Die Bestätigung der Core-Revision allein sagt nichts über die erfolgreiche Dateiübernahme. Im Projekt die Ablage mit Dokumentart, Objekt-ID und Version gegenprüfen. Bei mehreren Dokumenten jeden Eintrag auswerten.

Es gelten [AGENTS.md](../AGENTS.md) und [PROJEKTDATEIEN.md](PROJEKTDATEIEN.md). Vor Erweiterungen das lokale `project_files.json` prüfen. Neue Dokumentarten im Manifest des erzeugenden Dienstes anlegen, die gemeinsame Übergabe in `project_files/client.py` pflegen. Die Firmenablage und Versionierung gehören zu Filecloud. Vorschauen, Hilfsnetze, Messpunkte, Arbeitsspeicher und Caches bleiben außerhalb der Akte. Bei bestehenden LV-Modellen stellt der Transaktionsabschluss die Änderung in die Warteschlange. Ein zweiter Versand im Endpunkt erzeugt ein Doppelrisiko. Beim Vergabeimport bleiben Archiv- und Prüfsummenkontrollen eigenständig.

### D. Aus dem bestätigten Modell in LV und QS

Core bildet für die Mengen einen Stand aus Entwurfsrevision, Welt, Chunk-Fingerabdruck, Koordinatenrahmen und Importmanifest. Je nach Inhalt kommen Versionskennungen für Feature-, Geschoss- und Fassadenmessung hinzu. Aktuell führt der Code bei einschlägigen Quellen `featureTakeoff=2`, `floorTakeoff=2` und `facadeTakeoff=3`. Die Antwort kann `source`, `etag`, `complete`, `rows` und `issues` enthalten. Ein unveränderter ETag kann `304` ergeben. Inkonsistenzen während der Ermittlung können `409 model_changed` ergeben. Fehlende Grundlagen können `422 incomplete_model` auslösen. Keine Teilmenge als vollständigen Nullstand übernehmen.

Im [LV-Betrieb](MODELLMENGEN_BETRIEB.md) werden gleichartige Bauteile gruppiert und dann einem Titel oder einer Leistung mit passender Einheit zugeordnet. Abzug von Öffnungen, Nettofläche, physischer Bedarf und vertragliche Menge getrennt betrachten. Die Anzeige bei einer lokalen CAD-Netzprüfung ist kein Ersatz für [fachliche Mengenermittlung](MODELLMENGEN_UND_LV.md). Nach bestätigter Verknüpfung kann der Abgleich automatisch laufen. Änderungen an Preisen und Ausnahmen, Pausen und die Trennung von Baukosten- und Planungs-LV prüfen. Aus den Materialansätzen folgen [Bedarf und QS](MATERIALBEDARF_UND_QS.md). Die Freigabe gehört zu ihrem Fachprozess.

### E. Gemeinsam genutzte Fachansicht

App, CAD, Statik, Energie und Schall teilen das Planungsfenster. Der eigenständige 3D-Editor hat seine eigene Szene. Den Wechsel mit aktiver Selektion, Obergeschoss und geänderter Kamera testen. Fachwerte werden ausdrücklich gespeichert. Vorschauergebnisse und Beispielwerte getrennt behandeln. Wenn sich Modell, Material oder Last ändern, den zugehörigen Prüfstand erneut bewerten. [Bauteilaufbauten](BAUTEILAUFBAUTEN-PRUEFUNG.md), [Wandöffnungen und Anschlüsse](WANDOEFFNUNGEN-ANSCHLUESSE.md) und [gemeinsame Planung](PLANUNGSBEREICH.md) bilden die vertiefenden Referenzen.

## 6. Synchronisation der getrennten Docker-Builds

**Arbeitsbaum und Auslieferung getrennt prüfen.** Für das bestehende CAD-Image `60296cbfb2db` und die Arbeitskopie wurden `.js`, `.css`, `.html` und `.py` unter `templates/`, `static/cad/`, `src/` und `routes/` sowie `app.py`, `config.py`, `project_files.py` und `requirements.txt` nach Vereinheitlichung der Zeilenenden verglichen. Beide Seiten enthielten in dieser Auswahl 190 Dateien. Die Abweichung in `index.html` betrifft den Versionsparameter von `automatic_plan.js`. Das Skript selbst hat im Arbeitsbaum unter anderem `flowFields` für Personenströme, Kapazitäten und Flurdimensionierung. Diese Funktion fehlte in der ausgelieferten Datei. Ein HTTP-Abruf bestätigte den älteren Parameter und den unterschiedlichen Skriptinhalt. Das ist eine Auslieferungsdifferenz trotz erfolgreichem `sync_clients.py --check` im Arbeitsbaum. Das Image wurde für die Übergabe nicht ersetzt.

| Richtung und maßgebliche Quelle | Mechanismus | Ergebnis der Aufnahme |
|---|---|---|
| App `static/planning/`, App-Ladevorlage, Fachmodule `frontend/module.js` und Library-Daten → CAD sowie ausgewählte Definitionen für Statik und Schall | [sync_planning.py](../scripts/sync_planning.py) | **Abweichung** in `services/vectoplan-cad/templates/cad/planning_assets.html`. Versionsparameter bei `studio.css` im Ziel `parts7`, aus der Quelle `cadviews1`. |
| CAD `studio_mesh.js`, `studio_design.js`, `studio_solar.js` und `studio_roof.js` → Editor `src/frontend/scene/cad_profiles.ts` | [sync_project_scene.py](../services/vectoplan-cad/tools/sync_project_scene.py) | **Abweichung** bei senkrechten Einzelflächen und der Übernahme von `array_member` im Entwurf. |
| Dienstmanifeste und `project_files/client.py` → Filecloud-Katalog und Client-Kopien | [sync_project_files.py](../scripts/sync_project_files.py) | `--check` bestanden. |
| App `static/js/chat/activity.js` → `static/workspace_activity.js` in CAD, Editor, OpenLayer, Filecloud und LV | [sync_activity.py](../scripts/sync_activity.py) | `--check` bestanden. |
| Editor `src/frontend/render/editor_viewport.ts` → CAD `static/cad/vendor/editor_viewport.js` | [sync_editor_viewport.py](../services/vectoplan-cad/tools/sync_editor_viewport.py) | `--check` bestanden. |
| Editor `src/frontend/world_edit/systems/stair/flight.ts` → CAD `static/cad/vendor/editor_stairs.js` | [sync_editor_stairs.py](../services/vectoplan-cad/tools/sync_editor_stairs.py) | `--check` bestanden. Das Skript vergleicht den Header mit dem Hash des verwendeten Quellabschnitts. |
| Editor `src/frontend/world_edit/systems/solar/layout.ts` → CAD `static/cad/vendor/editor_solar.js` | [sync_editor_solar.mjs](../services/vectoplan-cad/tools/sync_editor_solar.mjs) | `--check` bestanden. Benötigt esbuild aus dem Editor oder `ESBUILD_PATH`. |
| Automatic Plan `shared/` → ausgewählte Browserdateien unter CAD `static/cad/` und Editor `static/` | [sync_clients.py](../services/vectoplan-automatic-plan/tools/sync_clients.py) | `--check` bestanden. Enthält unter anderem Grundriss, Zeichnen, District-Messung und Fassadenmodule. |
| Automatic Plan `src/facade/` und Produktkataloge → gemeinsame Referenzen und Core `src/construction/` | [sync_facade.py](../services/vectoplan-automatic-plan/tools/sync_facade.py) | `--check` mit passender Python-3.12-Umgebung und Node bestanden. Der Vergleich umfasst Aufmaß, Hülle, Flächen und Referenzdaten. |
| Grundrissdaten → Katalog und Ausstattungsmatrix | [build_floor_catalog.py](../services/vectoplan-automatic-plan/tools/build_floor_catalog.py) und [build_furnishing_matrix.py](../services/vectoplan-automatic-plan/tools/build_furnishing_matrix.py) | Beide `--check` bestanden. 36 Kategorien, 220 Untertypen, 320 Profile, 960 Referenzstudien. |

Damit bestanden neun der elf einzeln ausgeführten Abgleiche. Der Server-Vertragstest für das Planungsmodul ruft denselben Planungsabgleich nochmals auf. Sein Fehler ist bereits in den beiden Abweichungen enthalten. Der Katalogabgleich zeigt die Übereinstimmung der abgeleiteten Dateien. Die fachliche Eignung jedes einzelnen Profils ist separat zu bewerten.

**Einordnung zum ersten Fehler.** Der ermittelte Unterschied betrifft den URL-Parameter für das Stylesheet. Daraus allein lässt sich kein fachlicher Geometriefehler ableiten. Die App-Quelle und den Versionswechsel mit dem Team abstimmen. Hinterher die gemeinsame Ansicht mit bereits gefülltem Browsercache und in einem frischen Kontext prüfen.

**Reproduzierte Unterschiede der bestehenden Leser.** Die aktuelle CAD-Quelle behandelt eine einzelne senkrechte Fläche mit Rolle `area` besonders, weil ihre Projektion nur eine Linie ergibt. Zusätzlich verwendet der Entwurfsleser bei Weltkoordinaten `root.CadArray.readMember` für die Zuordnung einer Anordnung. Im Editor-Ziel fehlen beide Änderungen. Für den Vergleich wurde die bestehende [cad_profiles.ts](../services/vectoplan-editor/src/frontend/scene/cad_profiles.ts) mit TypeScript im Speicher nach JavaScript übersetzt. Deren `readPattern` und der [CAD-Reader](../services/vectoplan-cad/static/cad/js/studio_design.js) erhielten getrennte JSON-Kopien derselben Eingabe mit dem zweiten Argument `true` wie beim Lesen von Entwürfen.

| Testeingabe | CAD | Bestehender Editor-Leser |
|---|---|---|
| Standardkörper aus `CadDesign.defaults` mit Mittelpunkt `[0,0]` und Höhe 2.000 mm | Ein Körper | Ein Körper |
| Rolle `area`, `vertices` gleich `[[0,0,0],[2000,0,0],[2000,2000,0],[0,2000,0]]`, `faces` gleich `[[0,1,2,3]]` | Eine Fläche | Lesefehler |
| Vier gekoppelte Träger radial nach dem Fall in [model_array.test.cjs](../services/vectoplan-cad/tests/model_array.test.cjs), Gruppe `design_beam0`, Sockel 2.690 mm | Vier Körper, vier Verknüpfungen | Vier Körper, null Verknüpfungen im Lesergebnis |

Der Vergleich belegt eine Abweichung im Reader. Er sagt noch nicht, ob die gesamte Szene scheitert, ob ein Aufrufer den Fehler abfängt oder ob beim Speichern tatsächlich Daten verloren gehen. Deshalb die vollständigen Fälle M06 und M07 im [Prüfplan](CHAT_00_PRUEFPLAN.md) durchführen. Ein Musterimport mit dem zweiten Argument `false` wäre hier ein ungeeigneter Test, weil er Beziehungen zu fremden Objekten bewusst ausschließt.

**Reproduzierter Fehler im Generatorergebnis.** Für einen schreibfreien Vergleich wurde der Solltext aus [sync_project_scene.py](../services/vectoplan-cad/tools/sync_project_scene.py) nur im Arbeitsspeicher gebildet. Im Compiler-Host von TypeScript 6.0.2 wurde für den zweiten Durchgang ausschließlich die Leseantwort für `src/frontend/scene/cad_profiles.ts` durch den Solltext ersetzt. Beide Durchgänge verwendeten die [Editor-tsconfig](../services/vectoplan-editor/tsconfig.json). Die vorhandene Datei lieferte null syntaktische und semantische Diagnosen. Der Solltext lieferte in den damaligen Zeilen 476 und 477 jeweils `TS2304 Cannot find name 'root'`. Der erzeugte Ausschnitt hat die Browserumgebung aus CAD nicht zur Verfügung.

**Empfohlene Korrektur für die Integration.** Die Prüfung von `array_member` mit dem zuständigen CAD-Team als eigenständig verwendbare Lesefunktion bereitstellen und im Generator samt Abhängigkeiten einbinden. Alternativ einen expliziten Reader an den gemeinsamen Entwurfsleser übergeben. Eine bloße Typdeklaration für `root` oder das Weglassen der Instanzdaten würde die Funktion im Editor nicht sicherstellen. Anschließend den Generator und den vollständigen Editor-Check ausführen sowie M06 und M07 aus dem Prüfplan in beiden Clients nachweisen.

**Reihenfolge für 00.** Quellstände abstimmen, Generator und Ziel im Diff vergleichen, fehlende Abhängigkeiten an der Quelle oder am Generator klären, Änderungen koordiniert erzeugen, Checks erneut ausführen und die betroffenen Builds gemeinsam prüfen. Automatisch erzeugte Dateien nicht einzeln korrigieren. Anleitungen und genaue Befehle stehen im [Prüfplan](CHAT_00_PRUEFPLAN.md).

## 7. Technische Bewertung und Prioritäten

| Priorität | Was trägt bereits? | Schwäche und nächster Nachweis |
|---|---|---|
| P0 · Reproduzierbarkeit | Klare Submodule und getrennte Build-Kontexte. | Lokale Neuerungen reichen über die referenzierten Commits hinaus. Jede notwendige Datei im richtigen Repo sichern und die Kombination aus einer separaten sauberen Arbeitskopie reproduzieren. |
| P0 · Gemeinsame Geometrie | Gemeinsame Reader und Synchronisationsprüfungen machen Unterschiede sichtbar. | Beide Abweichungen bereinigen. Senkrechte Fläche und Reihe zwischen CAD und Editor lesen, ändern, zurückschreiben und vergleichen. |
| P0 · Projekt und Rechte | Getrennte Zugriffsmodi, optimistische Konfliktprüfung, lokale Sicherung und stabile Dateiidentität. | Im beobachteten Compose-Projekt lief nur CAD. App-Zugriff, unterschiedliche Projekt-IDs, Konflikt, Offline-Rückkehr und Filecloud-Version real nachweisen. |
| P1 · Systemkonfiguration | Gemeinsame YAML-Blöcke und wiederverwendbare Prozesskonfiguration. | Viele Aliasse, feste Adressen und teils implizite Defaults. [Variablenabgleich](CHAT_00_VARIABLEN.md) auf Host, Container und Code anwenden. |
| P1 · Geometrie und Fachbezug | Inspektion, kontrollierte Vorschau und zahlreiche analytische Referenzfälle. | Reparatur und direkte Netzänderung haben Grenzen. Konstruktive Beziehungen, Öffnungen und Verweise nach freien Änderungen prüfen. |
| P1 · Verbund 01–05 | Fachliche Datenmodelle, Prüffälle und spezialisierte Rechenwege sind vorhanden. | `vp-district/1` fehlt im gemeinsamen Dispatcher. Der Übergang 03 zur gespeicherten Projektänderung ist offen. Zuerst kleine Fälle mit stabilen IDs und Rückweg lösen. |
| P1 · Mengen und Ablage | Modellstand, ETag, Dateiversion und fachliche Zuordnungen sind getrennt. | Doppelte Beiträge aus Hülle, Etagen, Importen und Welt sowie verlorene Benutzerzuordnungen sind gezielte Negativtests. |
| P2 · Leistung und Betrieb | Geometriegrenzen und beschränkte Parallelität begrenzen einzelne Aufträge. | Zeit- und Speicherbedarf für große Projekte, Parallelität, Fehlermeldungen, unterstützte Browser und Render-Worker unter definierten Bedingungen messen. |

**Empfehlung für die erste gemeinsame Freigabe.** Ein autorisiertes Testprojekt, zwei Rollen, eine Welt und zwei Clients verwenden. Zuerst eine kleine Änderung am Modell mit überprüfbarer Revision bis in die zweite Ansicht, die Datei und eine LV-Position verfolgen. Danach die Fachpfade und die offenen Verträge einzeln zuschalten. Der [Prüfplan](CHAT_00_PRUEFPLAN.md) legt die erwarteten Ergebnisse und die erforderlichen Nachweise fest.
