# 00.01 · Reproduzierbarer Integrationsstand

Stand 25. Dezember 2026. Diese Seite ergänzt den [Ausgangsbefund](CHAT_00_SYSTEMSTAND.md) und den [Prüfplan](CHAT_00_PRUEFPLAN.md). Der nächste fachliche Schritt ist 00.02.

## Welche Version gehört zusammen?

Die lokalen Sicherungen heißen `snapshot/00.01` für die übergebenen Änderungen und `integration/00.01` für den geprüften Stand. Die Submodulverweise im jeweiligen Server-Commit legen die Versionen aller 18 Dienste fest. Die Branches sind lokal. Eine andere Maschine benötigt auch die zugehörigen Dienst-Commits. Die Versionsnamen bezeichnen keine veröffentlichte Version.

- Der Ausgangspunkt des Servers ist `363116b`. Die erste Sicherung einschließlich der lokalen Übergaben ist `5ec7a05`. Die zweite Sicherung enthält die Änderungen aus 00.01.
- In einer eigenen Arbeitskopie müssen die Referenzen unter `git ls-tree HEAD:services` mit den jeweiligen Ergebnissen von `git -C services/<dienst> rev-parse HEAD` übereinstimmen. Änderungen eines Dienstes zuerst dort sichern und im Anschluss den zugehörigen Git-Verweis im Server aktualisieren.
- Generierte Dateien stammen aus ihren zentralen Quellen. Die Prüfungen laufen mit `--check`. Die manuellen Bearbeitungspunkte sind [App-Assets](../services/vectoplan-app/static/planning/assets.html), [CAD-Reader-Generator](../services/vectoplan-cad/tools/sync_project_scene.py) und [CAD-Instanzprüfung](../services/vectoplan-cad/static/cad/js/model_array.js). Die erzeugten Kopien bleiben in den separaten Build-Kontexten.
- Bei den neuen Sicherungen wurden keine lokalen Umgebungsdateien oder Debug-Logs hinzugefügt. Der Editor-Integrationsbranch führt die installierten Pakete in `node_modules` außerhalb des Git-Index. Die ursprüngliche Historie bleibt erhalten. Linux-Entrypoints, geprüfte DXF-Textbeispiele und der Raster2Seq-Patch haben nun festgelegte LF-Zeilenenden. Binärdaten behalten ihren Byteinhalt.

## Prüfablauf in einer separaten Arbeitskopie

Vom Server-Root arbeiten. Python 3.12 mit pytest und den Testabhängigkeiten von CAD, Editor und Automatic Plan verwenden. Für die Browserprüfung sind Playwright und Chromium nötig. `VP_CHROMIUM` kann eine vorhandene Chromium-Installation auswählen. Benötigt werden außerdem Git und eine vom Editor unterstützte Node-Version. Geprüft wurde mit Node 24.13.0.

1. Im frischen Checkout unter `services/vectoplan-editor` zuerst `npm ci --include=dev` und danach `npm run check` ausführen. Dies baut den Browserclient und prüft die Budgetgrenzen. Bei gefülltem Cache ist `npm ci --include=dev --offline` möglich. Der Altbestand enthielt eine unvollständige Installation ohne `meshoptimizer`. Der Docker-Build verwendet bereits die Lockdatei. Den Befehl für die Neuinstallation in einer separaten Kopie ausführen, da npm bestehende Abhängigkeiten ersetzt.
2. Im Server-Root die gemeinsame Prüfung mit den erreichbaren Editor-Abhängigkeiten starten. Die Reportdatei außerhalb der Arbeitskopie ablegen. Die Compose-Prüfung löst ausschließlich die Konfiguration auf, mit Testadressen, Beispielumgebung und Platzhalter für die Pflichtvariable.
3. In der zweiten Arbeitskopie die vorherige Reportdatei zum Vergleich verwenden. Bei unterschiedlichen Versionen oder Inhalten nennt der Befehl die betroffenen Dateien und endet mit Fehlerstatus.

```powershell
python -B scripts/check_integration.py --compose --report ../stand-00-01.json
# Im zweiten Server-Checkout mit demselben übergeordneten Ordner
python -B scripts/check_integration.py --compose --browser --compare ../stand-00-01.json
```

Ohne Docker-CLI kann die Python- und Browserprüfung ohne `--compose` laufen. Ohne `--browser` entfällt der zusätzliche WebGL-Ablauf. Der Editor-Vollbuild wird bewusst separat gestartet. Die Prüfungen sollen bereits erzeugte Ableitungen vergleichen und sie nicht vor dem Vergleich überschreiben.

## Was die Freigabeprüfung abdeckt

| Teil | Sollverhalten |
|---|---|
| Ableitungen | Elf Prüfungen für Planung, Projektdateien, Aktivitäten, Projektleser, Treppen, Viewport, Solar, Automatik-Clients, Fassadenmessung, Katalog und Einrichtungsmatrix. |
| Leser | TypeScript ohne Ausgabe. [Drei Vergleichstests](../tests/project_scene.test.cjs) lesen den Standardkörper, die senkrechte 2 × 2 m Fläche und die radiale Viererreihe einschließlich aller Instanzbezüge. Ein ungültiges Bezugssystem wird in beiden Lesern abgewiesen. |
| Sammlung | Automatic Plan verwendet den pytest-Importmodus `importlib`. Damit kollidieren die beiden Dateien `test_balance.py` nicht. Mit den Browserabhängigkeiten wurden 1.589 Fälle gesammelt. Die Sammlung ist kein vollständiger Testlauf. |
| Plattform | [Konfigurationsprobe](../scripts/test_automatic_plan.py) startet den echten Solver auf einem zufälligen Loopback-Port. CAD und Editor starten in eigenen Python-Prozessen, lesen ihre jeweilige Umgebungsvariable und verwenden ihre realen Flask-Routen. Die Anfrage zum Solver geht über HTTP. |
| Ausfall | Mit laufendem Solver liefern beide Proxys HTTP 200, die gleiche Katalogversion und alle 320 Profile. Nach dem Beenden des Testservers liefern beide HTTP 503 mit negativem Ergebnis. CAD selbst bleibt bereit. |
| Browser | [Hallentest](../services/vectoplan-automatic-plan/tools/smoke_form.py) berücksichtigt die Werkzeugleiste und öffnet die aktuell eingeklappten Bereiche für Instanzen, Gebäudeteile und Drehung. Er prüft Sichtbarkeit, Auswahl, Rückgängig, Wiederholen, Neuladen und den Tragwerksexport. |
| Artefakte | Vergleich von Automatik-Skriptversion, Katalog, Einrichtungsmatrix, Planungshülle, Lesercode, Vite-Manifest, seinen JS- und CSS-Einträgen und vorhandenen Gzip-Kopien. Komprimierte Dateien werden gegen ihr Original geprüft. |
| Converter | Alle 14 mitgelieferten Referenzdateien und die gesperrte Patchversion werden bytegenau mit den vorhandenen Prüfsummen verglichen. 167 öffentliche Downloads, 120 Cache-Einträge und 11 private Referenzen gehören nicht zum mitgelieferten Korpus. Sie erfordern eine gesonderte Abnahme. |

Die beiden Zielvariablen sind `VECTOPLAN_CAD_AUTOMATIC_PLAN_INTERNAL_URL` und `VECTOPLAN_EDITOR_AUTOMATIC_PLAN_INTERNAL_URL`. Der gemeinsame Standard ist `http://vectoplan-automatic-plan:5000`. Der Editor-Einzelverbund enthält keinen eigenen Solver. Hier eine aus diesem Netz erreichbare Adresse verwenden. Die [Variablenübersicht](CHAT_00_VARIABLEN.md) beschreibt den Unterschied zwischen Hosteingaben und Namen im Prozess.

## Übergabe an 00.02

Der readerseitige Unterschied für die senkrechte Fläche und die vier Instanzen ist in den isolierten Gegenproben behoben. Die nächste Prüfung muss dieselben Objekte mit dauerhaften IDs, Geschossbezug und einer Öffnung über CAD → Editor → CAD speichern und wieder öffnen. Die Kopplung aller vier Instanzen, die unveränderte Geometrie fremder Elemente, die Behandlung manueller Änderungen und die Entwertung von Fachberichten sind zu prüfen. Das ist eine eigene Abnahme.

Diese Stufe belegt weder einen gemeinsam gestarteten Produktionsverbund noch die Ablage einer Editor-Änderung in Filecloud. Die Registrierungen für District und Structure, die Mengenabweichung bei überlappenden Teilkörpern und der Statik-Rahmen gehören in die nachfolgenden Arbeitspakete.
