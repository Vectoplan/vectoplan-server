# 00.06 · Gebäudebezug von Grundriss und Fassade

## Zuständigkeiten

Automatic Plan erzeugt Grundrisse und Fassadenvarianten. CAD und Editor übernehmen die bestätigte Auswahl in das bestehende CAD-Modell. Core prüft die Bezüge, entscheidet über die Modellrevision und misst die aktive Hülle. Die Zustellung an Filecloud, der Ausschluss von CAD-Projektionen in Chunk und der Abgleich im LV nutzen die Wege aus [00.03](00_03_PROJEKTDURCHLAUF.md) und [00.04](00_04_MODELLMENGEN.md). Eine [District-Studie](00_05_DISTRICT.md) bleibt ein eigener Prüfauftrag. Es gibt keine zusätzliche Ablage für Varianten oder berechnete Berichte.

## Bezugssystem

| Bezug | Herkunft und Bedeutung |
| --- | --- |
| Gebäude | `vp-building-link/1` verbindet die physische CAD-ID `hostId` mit dem Projektgeschoss `storeyId`. Ein technischer Wirt hat zusätzlich einen eindeutigen Rezeptanker mit `scope` und `revision`. |
| Grundriss | Der lokale Umriss bezieht sich auf den ersten Modellpunkt. Die Kantenfolge muss zyklisch übereinstimmen, die Umlaufrichtung darf wechseln. Der Geschossindex löst zuerst eine abweichende Geschossdefinition und dann die allgemeine Ebene auf. |
| Raum | `plan/<Wirt>/<Geschoss>/space<i>` bezeichnet den ursprünglichen Raum. Teilflächen haben eigene Mengen-IDs und teilen sich den Raumbezug. Nur die erste Teilfläche führt die Möbelanzahl. `room<i>` bezeichnet eine ungeteilte Einheit ohne eigene Raumaufteilung. |
| Öffnung | `portalId` gilt innerhalb eines Wirts, beispielsweise `L1-door3`. Der Wandbezug steht in `boundaryId`, die Raumbezüge in `roomId` und gegebenenfalls `targetRoomId`. Treppenpodestfenster und entfernte Öffnungen folgen derselben Auswahl wie die Wohnfassade. |
| Hülle | Die kompakte Fläche bewahrt ihre ID und lokale Ebene. Bei Wohnfassaden verbindet `portalIds` jeden Ausschnitt in Reihenfolge mit dem Öffnungsverzeichnis. Core prüft Lage und Abmessungen und ordnet die Hülle über die Geschosshöhe den Projektgeschossen zu. Bei technischen Fassaden bezeichnet `storeyId` das Aufstellgeschoss und `levelId` die lokale Ebene des Entwurfs. |

Die Raum- und Öffnungsnummern beziehen sich auf die gespeicherte Grundrissfassung. Bei einer neuen Aufteilung ist die Zuordnung erneut zu prüfen. Die automatische Wiederübernahme einer manuellen Möblierung verlangt denselben Raum, Zuschnitt, Entwurf und dieselbe Ausgangsbelegung aller zusammengefassten Geschosse.

## Speichern und Prüfen

- Das bestehende Feld `linework[].study.rules.facadeDesign` enthält weiterhin `vp-facade-edit/1`. Neue Bestätigungen erhalten den versionierten Bezug im jeweiligen `binding`. Die äußere Modellrevision schützt konkurrierende Schreibvorgänge.
- Beim Systemwechsel ändert sich nur die Auswahl am betroffenen Gebäude. Basis, Ursprung, Wirt, Fassadenfelder, Eingang, Ausnahmen beider Systeme und gemeinsame Fixierungen werden vor der Annahme der Änderung geprüft. Unzulässige Eingaben liefern HTTP 422. Veraltete Schreibvorgänge liefern HTTP 409.
- Ältere Buchstände bleiben im ursprünglichen Text erhalten, solange sie unverändert sind. Eine bereits messbare ältere Szene verwendet ihre bisherige Zuordnung. Ohne verwertbare Szene muss die Auswahl im Vergleich neu bestätigt werden. Ein älterer Client darf den vorhandenen Stand an einem weiterbestehenden Umriss nicht unbemerkt löschen.
- Geänderte oder mehrdeutige Wirte unterbrechen die Zuordnung. CAD und Editor melden den Prüffall. Core lässt die betroffene Hülle im Aufmaß aus. Übrige Gebäude bleiben auswertbar. Bei unvollständiger Möblierung oder veralteter Fachauswertung bleiben belastbare Mengen verfügbar. Grundriss, Mengenauszug und LV kennzeichnen die offenen Punkte. Dies ist keine Freigabe zur fachlichen Ausführung.
- Für komplexe Grundrisse mit Möblierung hat der Solver bis zu 23 Sekunden Rechenbudget vor den abschließenden Schritten. Die Proxys warten standardmäßig 30 Sekunden. Anpassungen erfolgen über `VECTOPLAN_CAD_AUTOMATION_TIMEOUT_SECONDS` oder gezielt über `VECTOPLAN_EDITOR_CAD_AUTOMATION_TIMEOUT_SECONDS`.

## Wiederholbare Prüfung

```powershell
python scripts/test_building_roundtrip.py --browser
python scripts/check_integration.py --buildings --compose --browser
```

Der erste Lauf verwendet lokale HTTP-Testdienste mit temporären Datenbanken, den Bibliotheks-Testserver und die ausgelieferten Skripte beider Clients. Chromium prüft die LV-Hinweise. Der zweite Lauf umfasst zusätzlich die Prüfungen 00.01 bis 00.05, die Fassaden-Clienttests, die generierten Dateien, den Modellvergleich und die Compose-Konfiguration. Der Test startet keinen produktiven Docker-Verbund.

| Referenzfall | Erwartung |
| --- | --- |
| Möbliertes Mischhaus mit Teilversatz | 3 Geschosse, 35 Räume einschließlich Verkehrsflächen, 11 ungeteilte Einheiten, 154 Öffnungen. Ein angrenzender Flügel in der Fassadenberechnung teilt nur die Nordseite des ersten Obergeschosses. Die 13 freien Hüllflächen behalten die Bezüge zu den Öffnungen. |
| District und Fassadenanalyse | Der zusätzliche Fall mit höhenversetztem Anschluss hat 12 m² Kontaktfläche. Die gesperrte Kante mit Eingangsbezug bleibt bei erneuter Analyse eindeutig. Die bestätigte District-Eingabe wird nach dem Laden erneut geprüft. |
| Zwei Bürogebäude | A → B → Rückgängig → Wiederholen per Modellbefehlen und erneutes Lesen über CAD, Editor und Filecloud. Körper, Ausnahmen am Nachbargebäude und übrige Mengen bleiben gleich. |
| Fehlerfälle | Ungültige Basis, Wirt, Fixierung, Öffnungs-ID oder Möbelzuordnung erzeugen keine neue Modellversion. Beim Tausch der Wirte mit unverändertem Fassadenstand werden nur die beiden strittigen Hüllen ausgeschlossen. Die Wohnfassade und native Chunk-Mengen bleiben erhalten. |

## Übergabe an 00.07

Für die lesende Structure-Studie können Projekt- und Modellrevision, Wirt, Rezeptrevision, Projektgeschoss und lokale Ebene als Herkunft dienen. Die Studie muss zwischen einem belastbaren Bauteil und einem offenen Zuordnungsfall unterscheiden. Die Normalisierung der Tragwerksstudie und die Zuordnung der Referenzfälle C1 und T01 gehören zu 00.07.
