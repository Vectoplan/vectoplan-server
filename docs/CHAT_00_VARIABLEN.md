# Chat 00 · Variablen im Serververbund abgleichen

Stand des Arbeitsbaums vom 25. Dezember 2026. Zuordnung für [docker-compose.yml](../docker-compose.yml) im Server-Root. Der [Systembericht](CHAT_00_SYSTEMSTAND.md) erklärt Dienste, Datenwege und Abnahme. Hier geht es um die Frage, **welcher Eingabename beim Start welchen Prozess unter welchem Namen erreicht**.

## Wie man die Tabellen benutzt

1. In [CHAT_00_VARIABLEN.csv](CHAT_00_VARIABLEN.csv) nach Dienst oder Ziel filtern. Bei `Environment` ist `Ziel` der Name im Container. `Compose_Eingaben` enthält die Namen, die Compose auf dem Host auswertet. Eine Zeile kann mehrere Dienste betreffen. Die Felder mit „Beispiel“ vergleichen ausschließlich mit [.env.example](../.env.example).
2. Im YAML die vollständige Zuweisung lesen. Bei mehreren Eingaben steht ` | ` für die Reihenfolge im Ausdruck. Das kann eine verschachtelte Ersatzbelegung oder die Zusammensetzung eines Wertes sein. `fest` hat keine erkannte Interpolation, `fallback` enthält einen Ersatzwert, `pflicht` eine Validierung mit `:?`. Gleiche Namen und gleiche Art sagen nichts über die Gleichheit der Werte aus.
3. `Dienstfeld` beschreibt z. B. Port, Logging oder Healthcheck außerhalb des Container-Environment. `Compose` umfasst die globalen Namen für Projekt und Netzwerke. `Nur Vorlage` ist ein Name aus der Root-Vorlage ohne erkannten Platzhalter im Haupt-Compose. Vor einer Löschung weitere Startwege, Skripte und externe Nutzer prüfen.
4. In [CHAT_00_LESER.csv](CHAT_00_LESER.csv) nach dem **Zielnamen** und Dienst filtern. Die Pfade führen in die Python-Quellen. Prüfen, ob ein Standardwert greift, ein anderer Prozess die Variable setzt oder der Fallback im Code anders heißt. Auch ein leer gesetzter Name kann das Verhalten ändern.
5. Mit der tatsächlich benutzten Startkonfiguration in geschützter Umgebung abgleichen. Im Prüfbericht reichen Quellname, Zielname, Dienst, gesetzt/leer/fehlt und Ergebnis des Verbindungstests. Keine Token, Cookies, Passwörter, Rohkonfigurationen oder signierten URLs einfügen.

Beispiel für eine Fehlersuche bei `403` beim Speichern in CAD. Der direkte CAD-Prozess liest `VECTOPLAN_CAD_CORE_SERVICE_API_KEY`. Im Haupt-Compose kommt der Wert aus `VECTOPLAN_CORE_INTERNAL_API_KEY`. Genau dieselbe Eingabe speist die App unter einem dritten Namen. Einen alleinstehenden Wert unter dem CAD-Zielnamen in der Root-Umgebung zu setzen ändert diese Zuordnung nicht.

## Bestandsaufnahme und Grenzen

| Größe | Ergebnis |
|---|---:|
| Compose-Dienste einschließlich Jobs und Datenbanken | 33 |
| Environment-Zuweisungen über alle Dienste nach YAML-Vererbung | 1.397 |
| Gruppierte Environment-Zeilen | 712 |
| Davon mit Ersatzwert / fest / mit Pflichtprüfung | 600 / 110 / 2 |
| Gruppierte Dienstfelder außerhalb des Environment | 106 |
| Globale Eingaben | 3 |
| Verschiedene erkannte Host-Eingaben im Haupt-Compose | 669 |
| Verschiedene gesetzte Namen in der Root-Vorlage | 548 |
| In beiden | 367 |
| Nur im Haupt-Compose | 302 |
| Nur in der Vorlage | 181 |
| Datenzeilen der Variablen-CSV inklusive dieser 181 | 1.002 |

Die 302 Namen sind **keine Liste von 302 Startfehlern**. Viele nutzen Defaults. Umgekehrt bedeutet ein Eintrag im Beispiel weder eine aktive Belegung noch den Nachweis, dass der Zielprozess ihn auswertet. Die einzige erkannte Pflicht-Eingabe per `:?` ist `VECTOPLAN_PRODUCTION_PUBLICATION_SERVICE_TOKEN`. Sie erreicht über die App-Vorlage `REALITY_PREVIEW_GEOSERVER_SERVICE_TOKEN` und über die Chunk-Vorlage `VECTOPLAN_CHUNK_GEODATA_SERVICE_TOKEN`, einschließlich der zugehörigen Jobs. Die Auswertung des gesamten Compose-Dokuments kann schon vor dem Start eines einzelnen Dienstes scheitern.

### Zuordnungen mit Folgewirkung

| Host-Eingabe oder Konfiguration | Wirksame Ziele / Prüfung |
|---|---|
| `VECTOPLAN_SERVER_PROJECT_NAME` | Compose-Projekt. Vor dem Vergleich den tatsächlichen Projektnamen und die verwendeten `-f`-Dateien festhalten. Andere Namen können getrennte Container und Volumes ergeben. |
| `VECTOPLAN_SHARED_NETWORK`, `VECTOPLAN_SCRAPER_NETWORK` | Externe Netze `vectoplan-shared` und `vectoplan`. Vorab Namen, Existenz und Mitgliedschaft von Quell- und Zieldienst prüfen. |
| `VECTOPLAN_HOST_BIND` und dienstbezogene `*_PUBLIC_PORT` | Veröffentlichung auf dem Host. Änderungen ziehen nicht automatisch die Browser-URLs oder die internen Dienst-URLs nach. |
| `VECTOPLAN_CORE_INTERNAL_API_KEY` | Core, Core-Init, Kartenworker und OpenLayer unter gleichem Namen. App und Reconciliation erhalten `VECTOPLAN_APP_CORE_SERVICE_API_KEY`, CAD erhält `VECTOPLAN_CAD_CORE_SERVICE_API_KEY`. Library, LV und LV-Init erhalten `VECTOPLAN_MODEL_KEY`. Alle Verbraucher bei Rotation gemeinsam prüfen. |
| `VECTOPLAN_CAD_INTERNAL_URL` | App und Reconciliation direkt, Energie als `VECTOPLAN_ENERGIE_CAD_INTERNAL_URL`. Bei geändertem Ziel auch `VECTOPLAN_EDITOR_CAD_SERVICE_INTERNAL_URL` und `VECTOPLAN_STATIK_CAD_INTERNAL_URL` prüfen. Letztere ist im Haupt-Compose standardmäßig leer. |
| `VECTOPLAN_CAD_PUBLIC_URL` | App, Reconciliation, CAD und Energie. Im Browser auflösbar, richtige Origin und Port für die Sitzung. `VECTOPLAN_CAD_ROUTE` in der App, `VECTOPLAN_ENERGIE_CAD_ROUTE` in Energie und der API-Präfix in CAD sind getrennt. |
| `VECTOPLAN_LIBRARY_PUBLIC_URL` | Wird in CAD zu `VECTOPLAN_CAD_LIBRARY_PUBLIC_URL`. Im Editor ist `VECTOPLAN_LIBRARY_PUBLIC_BASE_URL` mit Rückfall auf die öffentliche Library-Adresse vorgesehen. |
| `VECTOPLAN_CAD_OPENLAYER_INTERNAL_URL`, `VECTOPLAN_CAD_OPENLAYER_PUBLIC_URL` | CAD-spezifische Eingabe vor `OPENLAYER_INTERNAL_URL` bzw. `OPENLAYER_PUBLIC_URL`. Interne API und eingebettete Karte separat prüfen. |
| `MAPBOX_ACCESS_TOKEN`, `VECTOPLAN_MAPBOX_TOKEN`, `MAPBOX_TOKEN` | Reihenfolge der Ersatzbelegungen in App, Reconciliation und OpenLayer beachten. Bei mehreren alten Einträgen die wirksame Quelle prüfen. |
| `VISUALIZATION_CAD_SECRET`, `VISUALIZATION_LIBRARY_SECRET`, `VISUALIZATION_WORKER_SECRET` | Getrennte Vertrauensbeziehungen zwischen CAD und Visualization, CAD und Library sowie dem Worker und dem Auftragsdienst. Getrennt verwalten. |
| `VECTOPLAN_FILECLOUD_INTERNAL_URL` | Unter anderem an App, Mail, QS und Schall weitergereicht. Visualization hat eine feste Zuweisung. Der generierte CAD-Client liest diesen Namen, im CAD-Environment des Haupt-Compose fehlt die explizite Weitergabe. |
| `APP_LANGS`, `APP_DEFAULT_LANG`, `APP_LANG_COOKIE_NAME`, `APP_I18N_*`, `TR_SVC_BASE_URL`, `TR_SVC_TIMEOUT_SEC` | Gemeinsame Sprachkonfiguration. App, Fachdienst und Language gegeneinander prüfen, einschließlich langsamer oder fehlender Übersetzung. |
| `TZ`, `LOG_LEVEL`, `VECTOPLAN_LOG_MAX_SIZE`, `VECTOPLAN_LOG_MAX_FILE` | Anwendungszeit, Prozessprotokoll und Docker-Logrotation getrennt prüfen. Dienstspezifische Log-Level können abweichen. |

### CAD im Haupt-Compose

Die 43 Zielnamen im CAD-Environment schließen gemeinsame Python- und Sprachvariablen ein. Die [lokale CAD-Vorlage](../services/vectoplan-cad/.env.example) enthält zehn Namen. Für den direkten Start zusätzlich [config.py](../services/vectoplan-cad/config.py), Startskript und [Dockerfile](../services/vectoplan-cad/Dockerfile) prüfen. Die folgenden Angaben sind Entwicklungsdefaults des Compose-Dokuments. Sie belegen keine aktuelle Belegung.

| Gruppe | Ziel in CAD | Standard / Bedeutung |
|---|---|---|
| Prozess | `VECTOPLAN_CAD_CONFIG`, `VECTOPLAN_CAD_LOG_LEVEL` | `development`, `INFO` |
| Bindung | `VECTOPLAN_CAD_HOST`, `VECTOPLAN_CAD_PORT` | Im Compose fest `0.0.0.0` und `5000`. Host standardmäßig lokal auf `5104`. |
| Oberfläche | `VECTOPLAN_CAD_PUBLIC_URL`, `VECTOPLAN_CAD_ROUTE_PREFIX` | `http://localhost:5104` und `/api/v1/cad`. Browserseite üblicherweise `/cad`. |
| Testverhalten | `VECTOPLAN_CAD_MOCK_MODE`, `VECTOPLAN_CAD_STRICT_STARTUP` | `true` und `false`. Musterstart und Bereitschaft allein belegen keine Anbindung. |
| Core | `VECTOPLAN_CAD_CORE_INTERNAL_URL`, `VECTOPLAN_CAD_CORE_PUBLIC_URL`, `VECTOPLAN_CAD_CORE_TIMEOUT_SECONDS` | `http://vectoplan-core:5000`, `http://localhost:5106`, 45 s. Schlüsselzuordnung siehe oben. |
| Varianten | `VECTOPLAN_CAD_AUTOMATIC_PLAN_INTERNAL_URL` | `http://vectoplan-automatic-plan:5000`. Separates Timeout im CAD-Proxy. |
| Karte | `VECTOPLAN_CAD_OPENLAYER_INTERNAL_URL`, `VECTOPLAN_CAD_OPENLAYER_PUBLIC_URL` | `http://openlayer:8090` und `http://localhost:5190` nach den beiden Rückfallstufen. |
| Katalog | `VECTOPLAN_CAD_LIBRARY_INTERNAL_URL`, `VECTOPLAN_CAD_LIBRARY_PUBLIC_URL` | `http://vectoplan-library:5000` und `http://localhost:5101` |
| Inventar | `VECTOPLAN_CAD_LIBRARY_INVENTORY_PATH`, `VECTOPLAN_CAD_LIBRARY_SERVICE_API_KEY`, `VECTOPLAN_CAD_LIBRARY_TIMEOUT_SECONDS` | `/api/v1/vplib/creative-library/inventory`, gesonderter Dienstzugang, 15 s. Auf lokale Ersatzdaten achten. |
| Rendering | `VISUALIZATION_INTERNAL_URL` | Im Compose fest `http://vectoplan-visualization:5000`. Die beiden geteilten Geheimnisse siehe oben. |
| Laufzeit | `VECTOPLAN_CAD_WORKERS`, `VECTOPLAN_CAD_THREADS`, `VECTOPLAN_CAD_TIMEOUT` | 2 Worker, 2 Threads, 120 s. Bei schweren Netzen Antwortzeit, Speicher und gleichzeitige Aufträge messen. |
| Healthcheck | `VECTOPLAN_CAD_HEALTH_INTERVAL`, `VECTOPLAN_CAD_HEALTH_TIMEOUT`, `VECTOPLAN_CAD_HEALTH_RETRIES`, `VECTOPLAN_CAD_HEALTH_START_PERIOD` | Steuern die Prüfung durch Docker außerhalb des CAD-Environment. |

**Prüflücke bei Filecloud.** [project_files/client.py](../project_files/client.py) verwendet bei fehlender Konfiguration `http://vectoplan-filecloud:5000`. Auch `VECTOPLAN_AUTH_SESSION_COOKIE_NAME` und `VECTOPLAN_AUTH_CLIENT_IDENTITY_COOKIE_NAME` werden dort bei Bedarf gelesen. Diese Namen sind im CAD-Block nicht explizit durchgereicht. Individuelle Ziele oder Cookie-Namen daher mit einer echten Testablage prüfen. Einen erfolgreichen Core-Speichervorgang und die Antwort zur Datei separat protokollieren. Korrekturen am gemeinsamen Client gehören in die Quelle und den Synchronisationslauf.

**Editor ab 00.01** · Beide Compose-Dateien setzen `VECTOPLAN_EDITOR_AUTOMATIC_PLAN_INTERNAL_URL`. Der [Editor](../services/vectoplan-editor/config.py) übernimmt den Wert beim Start. Standard ist `http://vectoplan-automatic-plan:5000`. Im separaten Editor-Verbund muss der Dienst unter der gewählten Adresse erreichbar sein. [Die lokale Prüfung](../scripts/test_automatic_plan.py) verwendet eine abweichende Adresse und testet den Ausfall. Der Pfad zum gespeicherten Entwurf verwendet weiterhin `/api/v1/cad`. Das Zeitlimit von zwölf Sekunden für die Varianten ist unabhängig vom CAD-Automationstimeout.

## Wer liest die Namen im Code?

Die zweite CSV enthält 739 statische Fundstellen, zusammengefasst 665 Paare aus Hauptdienst und gelesenem Namen. Davon kommen 290 im jeweiligen Compose-Environment vor. Für 375 gibt es dort keine gleichnamige Zuweisung. Dies sind **Prüfkandidaten**. Beim Converter liegen viele Fundstellen in separat ausgeführten Workern. Weitere Gründe sind Defaults, generierte Clients, alternative Namen und lokale Startwege.

| Dienst | Environment-Ziele | Python-Namen | Davon gleichnamig im Environment | Davon ohne gleichnamiges Ziel |
|---|---:|---:|---:|---:|
| `vectoplan-app` | 176 | 137 | 47 | 90 |
| `vectoplan-automatic-plan` | 0 | 1 | 0 | 1 |
| `vectoplan-cad` | 43 | 26 | 22 | 4 |
| `vectoplan-chunk` | 137 | 29 | 18 | 11 |
| `vectoplan-converter` | 4 | 152 | 4 | 148 |
| `vectoplan-core` | 46 | 35 | 26 | 9 |
| `vectoplan-editor` | 119 | 13 | 9 | 4 |
| `vectoplan-energie` | 35 | 25 | 18 | 7 |
| `vectoplan-filecloud` | 51 | 44 | 35 | 9 |
| `vectoplan-language` | 30 | 52 | 15 | 37 |
| `vectoplan-library` | 119 | 43 | 23 | 20 |
| `vectoplan-lv` | 50 | 38 | 30 | 8 |
| `vectoplan-mail` | 9 | 11 | 9 | 2 |
| `openlayer` | 26 | 24 | 12 | 12 |
| `vectoplan-qs` | 8 | 5 | 3 | 2 |
| `vectoplan-schall` | 2 | 4 | 2 | 2 |
| `vectoplan-statik` | 30 | 19 | 13 | 6 |
| `vectoplan-visualization` | 4 | 7 | 4 | 3 |

In CAD sind die vier Namen ohne direktes Ziel `OPENLAYER_PUBLIC_URL` als Alternative im Code und die drei oben genannten Client-Namen. Eine Suche nur nach `os.getenv` würde z. B. das über eine Hilfsfunktion gelesene `VECTOPLAN_CAD_MOCK_MODE` übersehen. Umgekehrt liest häufig der Entrypoint Variablen wie `VECTOPLAN_CAD_WORKERS`. Fehlende Python-Fundstellen sind kein Löschkriterium.

## Vorgehen für eine Zusammenführung

1. **Bestand sichern.** Arbeitsbaum, Submodule, Compose-Dateien in Reihenfolge, aktive Profile, Projektnamen, Netzwerk und Datum festhalten. Bestehende Änderungen je Team zuordnen. Produktive Werte im vorgesehenen Geheimnisspeicher belassen.
2. **Pro Ziel einen Verantwortlichen festlegen.** Beispielsweise verantwortet Core den internen Dienstzugang, die App die ausgestellten Projektrechte und CAD die Auswertung des Nachweises. Ports, öffentliche URLs, Container-DNS, Browserpfade und Berechtigungen getrennt erfassen.
3. **Pro Variante entscheiden.** Gehören die Namen zum gleichen Zweck, einen führenden Host-Namen und dokumentierte Alt-Namen mit definierter Priorität wählen. Verschiedene Zwecke wie Benutzersitzung, Core-Zugang, Renderauftrag und Dateiablage getrennt halten. Alte Namen erst nach Verbrauchertests entfernen.
4. **Tatsächliche Wirkung testen.** In einer Testumgebung jeweils eine Adresse oder einen Port abweichend vom Standard konfigurieren. Sowohl im Browser als auch aus dem Quellcontainer das erwartete Ziel prüfen. Bei Tokens einen berechtigten und einen abgewiesenen Vorgang vergleichen. Für `ro` ein erfolgreiches Lesen und einen abgewiesenen Schreibversuch nachweisen.
5. **Konfiguration versionieren.** Vorlage, Compose-Zuweisung, Prozesskonfiguration, Startweg und Tests in einer abgestimmten Änderung aktualisieren. Root-Compose und [Editor-Entwicklungsstack](../docker-compose.editor.yml) gesondert vergleichen. Für den Rückweg die vorige Konfiguration und die zugehörigen Image-Stände verfügbar halten.
6. **Mit Ergebnis abschließen.** Je Kette Eingabename, Verbraucher, Testfall, Ergebnis, Nachweis und Restabweichung aufnehmen. Ein erfolgreicher Containerstart allein genügt für keinen der fachlichen Tests im [Systembericht](CHAT_00_SYSTEMSTAND.md).

### So lassen sich die Bestandslisten erneuern

Beide Dateien sind **datierte Momentaufnahmen**. Die Erhebung hat keine Klartextwerte aus einer privaten `.env` in die Tabellen übernommen. Bei geänderten Startdateien die Zahlen neu bestimmen.

- Haupt-Compose als YAML mit aufgelösten Ankern lesen. Je `services.*.environment` nach Ziel, geordneten Eingaben und Art gruppieren und die Dienstliste anhängen. Außerhalb von `environment` je Dienstfeld und eindeutigem Platzhalter eine Zuordnung bilden. Global noch nicht verbuchte Eingaben ergänzen.
- Suchmuster für Eingaben im Text `(?<!\$)\$\{(\w+)`. Damit sind einfache und verschachtelte Ausdrücke erfasst, doppelt maskierte Container-Variablen ausgenommen. Keine Auswertung von Shell-Logik. Für die Vorlage nur aktive Zuweisungen mit optionalem `export` zählen. Die Mengen beider Namenslisten schneiden und differenzieren.
- Für die Leser-CSV Python-Quellen je Submodul statisch mit `ast` durchsuchen. Erfasst sind literale Großbuchstaben-Namen bei `os.getenv`, `getenv`, `os.environ.get`, `environ.get` und lesenden Indexzugriffen auf `environ`. Hinzu kommen lokale Hilfsfunktionen, die ihr erstes Argument so weiterreichen. Pfad und Zeile verweisen auf den Aufruf. `openlayer` ist der Compose-Name von `vectoplan-openLayer`.
- Die Zuordnung gilt für den jeweiligen Hauptdienst, auch wenn im selben Repo weiterer Worker-Code liegt. Tests, Skript- und Toolordner, Frontend, statische Inhalte, Migrationen, Fremdpakete, virtuelle Umgebungen und Build-Ordner sind ausgenommen. Dynamisch zusammengesetzte Namen, weitere Wrapper, Shell, Dockerfile, Browsercode, externe Stacks und aktuell laufende Prozesse separat untersuchen. Kandidaten vor Änderungen am angegebenen Pfad bestätigen.
- Mit `docker compose config --quiet`, `docker compose config --services` und `docker compose ps -a` Form, Dienstenamen und Laufzeit vergleichen. Für Berichte aus der aufgelösten Konfiguration nur ausdrücklich ausgewählte Metadaten wie Namen, Zählwerte oder Ports ausgeben. Die Tabellen sind UTF-8-CSV mit Komma und doppelten Anführungszeichen.
