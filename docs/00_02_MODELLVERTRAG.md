# 00.02 · Gemeinsames CAD-Modell

Stand 25. Dezember 2026. Grundlage ist [00.01](00_01_INTEGRATION.md). Der lokale Server-Branch `integration/00.02` legt die zugehörigen Dienstversionen über seine Submodulverweise fest.

## Welche Daten sind verbindlich?

Core speichert das bearbeitbare `vectoplan-cad-model/1` mit einer Revision pro Core-Projekt. CAD liest und schreibt über `/api/v1/cad/core/projects/<core_id>/cad-model`. Der Editor lädt über `/editor/api/cad/projects/<project_id>/worlds/<world_id>/scene` den benötigten Ausschnitt. Bei einem Befehl lädt sein Server den vollständigen Stand aus CAD, prüft die Revision, ändert die betroffenen Einträge und sendet das gesamte Modell an CAD zurück. Der Browser-Ausschnitt enthält beispielsweise keine vollständige Liste der Schnitte. Er eignet sich daher nicht als Ersatz für das gespeicherte Modell.

| Thema | Verbindliche Regel |
|---|---|
| Identität | Die ID eines vorhandenen Körpers bleibt beim Ordnen, Laden und Bearbeiten erhalten. Für Körper und Instanzgruppen gelten 1 bis 180 Zeichen aus ASCII-Buchstaben, Ziffern, Unterstrich, Punkt, Doppelpunkt und Bindestrich. Neue Kopien bekommen eigene IDs. Eine ungültige ID führt zu einem Fehler. Vor einer Übernahme älterer Fremddaten mit anderen Zeichen ist eine konsistente Zuordnung aller Referenzen nötig. |
| Instanzen | `array_member.group` verweist auf den Ursprung. Der Index ist pro Gruppe eindeutig. Der Master mit Index 0 trägt die Anordnung. Achsen, Händigkeit, Index und Kopplung bleiben erhalten. Die interaktive Profiländerung einer gekoppelten Reihe erfolgt in CAD. Der Editor blockiert die isolierte Änderung ihrer Form mit 409. Ein einzelnes gelöschtes Ursprungselement wird nicht durch einen zufälligen Nachfolger ersetzt. |
| Koordinaten | Geometrie in mm mit horizontalem X/Z und vertikalem Y. `planScale` bildet die horizontalen Achsen auf die Planebene ab, im Referenzprojekt mit `[1,-1]`. Drehwinkel in Grad um die Mitte der Planbegrenzung. Erst skalieren, dann scheren, drehen und verschieben. `translateY` meint die zweite Planachse. Der Editor rechnet zur Darstellung in Meter um und addiert eine Grundzelle von 1 m. Diese Zelle wird nie gespeichert. |
| Geschosse | Die absolute Unterkante ergibt sich aus `elevationMm + preview_base_mm`. Beim einfach gestützten Dach gilt das Basisgeschoss des Trägers. Die Unterkante ergibt sich relativ dazu aus Trägerbasis plus Höhe bis zur obersten Decke minus `bearing_mm` (Standard 0). Ein zusätzliches Zwischengeschoss verschiebt bestehende Einzelzuordnungen nicht. Quartiers- und Volumenkörper behalten ihre Höhenzuordnung. |
| Boden | `storeys.floorBuildUps[i]` in mm hat Vorrang vor dem Projektgeschoss, auch bei 0. Ein fehlender Wert oder `null` erbt den Aufbau. Die verwendbare Höhe ist durch die im Plan verbleibende lichte Höhe begrenzt. Die Stärke der Bodenplatte `baseThicknessMm` bleibt separat erhalten. |
| Öffnungen | Maßgeblich sind Gebäude-ID, Geschoss, die dort wirksame Grundrissvariante und deren Wandindex. Eine Geschossvariante ersetzt die Grunddaten auf den zugeordneten Ebenen. Eine aktive Öffnung an einer fehlenden oder entfernten Wand ist ungültig. Eine eigene, für jede spätere Umordnung stabile Fenster-UUID ist in diesem Schema nicht vorgesehen. |
| Manuelle Bearbeitung | Änderungen im Projekt bleiben an der Original-ID. Die Geschossvariante bleibt erhalten, ebenso manuelle Öffnungsmaße, Annotationen und unabhängige Körper. Vorhandene Sperren, fixierte Rezeptteile und Konflikte bei der Neuberechnung bleiben wirksam. Die bloße Anzeige, eine Bewegung des ganzen Gebäudes oder das Öffnen eines Flügels verändern die bewertete Grundrissgeometrie nicht. Lageabhängige Quartiersstudien werden getrennt behandelt. |
| Berichte | Für gemessene Pläne mit `measureVersion=1` entwerten Änderungen an Geometrie, Geschosszahl, Höhe oder wirksamem Bodenaufbau die alte Bewertung. Beide Clients setzen `metrics.stale`, entfernen `metrics.cost`, `score`, `features`, `buildingMetrics` und `programReport`. Geometrie und gemessene Flächen bleiben verfügbar. Ein neuer Solverstand kann eine neue Bewertung liefern. Der Editor verwirft bei einer Geometrieänderung unverändert mitgesendete Altbewertungen. Ein vollständiges Rückgängigmachen kann den passenden früheren Stand wiederherstellen. |
| Revision | Ein veralteter gültiger Schreibversuch liefert 409. Die identische Wiederholung mit gleicher `changeId` unmittelbar nach Erfolg erzeugt keine weitere Revision. Core weist widersprüchliche Bezüge vor dem Schreiben mit 422 zurück. Alte Minimalstände ohne Geschosskatalog werden weiter unterstützt. |

Die [CAD-Quelle](../services/vectoplan-cad/static/cad/js/studio_design.js) und der [Instanzleser](../services/vectoplan-cad/static/cad/js/model_array.js) speisen den [Generator](../services/vectoplan-cad/tools/sync_project_scene.py). Er erzeugt den Editor-Leser inklusive `CadArray`. Für die CSS-Version gilt die [App-Vorlage](../services/vectoplan-app/static/planning/assets.html) mit `studio-0411`. Die gemeinsame Prüfung kontrolliert beide Generatoren. Im CAD-Template haben die geänderten Skripte eigene neue Versionskennungen für den Browsercache.

## Wiederholbare Abnahme

Vom Server-Verzeichnis aus mit eingerichteten Python-Abhängigkeiten der beteiligten Dienste und installierten Editor-Entwicklungsabhängigkeiten ausführen. Geprüft mit Python 3.12 und Node 24. Für den erweiterten Lauf werden zusätzlich Playwright und Chromium benötigt.

```powershell
node --test tests/project_scene.test.cjs
python scripts/test_scene_roundtrip.py
python scripts/check_integration.py --scene --browser
```

Der [HTTP-Test](../scripts/test_scene_roundtrip.py) startet Core, CAD und Editor lokal auf freien Ports. Core verwendet SQLite im Arbeitsspeicher. Das Skript setzt den App-Projektkontext für ein Testprojekt. CAD prüft das signierte Ticket, Core den Dienstschlüssel. Der [Client-Test](../tests/scene_roundtrip.cjs) verwendet den CAD-Entwurf, die echte Editor-Szene und den CAD-Planleser. Der zusätzliche Chromium-Test prüft die CAD-Oberfläche mit einem separaten Hallenmodell.

| Revision | Aktion | Kontrollwert |
|---|---|---|
| 1 | CAD speichert das Referenzprojekt zweimal mit derselben Änderungs-ID. | Eine Revision, 90° gedrehter Baukörper, negative Koordinaten, Unterkante 3.525 mm, eine Öffnung von 1,56 m². |
| 2 | Der Editor bewegt das Gebäude um +300, +250 und −400 mm in X, Y und Z. | Unterkante 3.775 mm, Bewertung weiterhin gültig. Ein alter Änderungsbefehl scheitert mit 409. |
| 3 | Der Editor erhöht den Bodenaufbau von 170 auf 220 mm. | Alte Bewertung in beiden Clients entwertet. Eine feste Fensterhöhe bleibt bestehen. |
| 4 | CAD öffnet und speichert das Modell erneut. | Alle vier gekoppelten Instanzen und die Netztopologie bleiben erhalten. Sechs ungültige Schreibversuche verändern Revision 4 nicht. |
| 5 | CAD stellt den vollständigen früheren Stand mit 170 mm wieder her. | Bewertung und zugehörige Geometrie stimmen wieder überein. |
| 6 | CAD ändert das manuelle Fenster auf dem betroffenen Geschoss von 1.300 auf 1.100 mm Höhe. | Der Editor liest dieselbe Variante. Core zählt ein Fenster an derselben Wand mit 1,32 m². Die alte Bewertung ist entwertet. |

Geometrische Referenzen sind 1 m³ Volumen und 6 m² Oberfläche pro Würfel, 1,5 m³ Vereinigung, 0,5 m³ Schnitt und eine senkrechte Fläche von 4 m². Das Volumen stammt aus CAD, die Oberfläche aus dessen triangulierten Flächen und die booleschen Ergebnisse aus dem CAD-HTTP-Endpunkt. Ein 304 bestätigt die unveränderte Editor-Szene. Die Gegenproben mit 422 betreffen doppelte Körper-ID, doppelten Instanzindex, ungültigen Achsenrahmen, unbekanntes Geschoss, fehlende Wand und einen Planmaßstab von null.

## Übergabe

**00.03** übernimmt den echten App-Zugang mit zwei Rollen, die Chunk- und Weltbindung, gleichzeitiges Bearbeiten, Offline-Rückkehr und die Zustellung an Filecloud bei Erfolg und Ausfall. Im Test von 00.02 werden keine Benutzer-Cookies an Filecloud gesendet. Die Datenbank und die laufenden Container bleiben von der Prüfung unberührt.

**00.04** übernimmt die Mengenfreigabe. Core meldet in jeder Revision exakt sieben zu prüfende freie Geometrien. Das sind die beiden Würfel, die senkrechte Fläche und die vier Träger. Das Fenster und seine Wand werden bereits ausgewertet. Der Test prüft die IDs der sieben Hinweise ausdrücklich. Die geometrische Vereinigung der Würfel im CAD-Test ist keine automatische Vereinigung im Mengenauszug.
