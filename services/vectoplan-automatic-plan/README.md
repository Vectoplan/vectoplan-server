# Vectoplan Automatic Plan

Der Dienst berechnet je Variante ein Regelgeschoss. Die gemeinsame Gebäudedefinition im CAD-Modell enthält den Entwurf als `body.automatic` und die Geschossanzahl und Höhe in `body.storeys`. Der Flask-Dienst speichert keine Projekte.

## Bedienung

1. Im Linien-Brush eine zusammenhängende Gebäudelinie zeichnen. Tiefe, Geschosse und Geschosshöhe einstellen. Für den ersten Versuch eignet sich eine gerade Linie von 42 m mit 14 m Tiefe.
2. Im Bereich **Automatischer Grundriss** Nutzung, Ziel-, Mindest- und Höchstfläche wählen. Die Vorschläge werden nach einer kurzen Eingabepause aktualisiert. Eine Variante anklicken und die Gebäudelinie mit **Fertig** abschließen.
3. Das Gebäude auswählen und über **Fenster und Türen** Geschoss und Öffnung einstellen. Die Stellung bleibt pro Geschoss erhalten. Das Löschen des Hauses entfernt auch sein verknüpftes Dach. Manuell gelöste Dächer bleiben erhalten.

## Quartier

Eine Fläche oder Straßenlinie zeichnen. Bei vorhandener Grundstücksgrenze kann jede anschließende Kante mit einem Klick übernommen werden. **Ganze Grenze übernehmen** verwendet beim nächsten Klick auf eine Kante den kompletten Ring. **Esc** schließt einen gültigen Umriss ab.

**Auto** prüft für die erzeugten Anordnungen bis zu 30 Geschosse und 120 m Gebäudehöhe. Der Dialog trägt die Geschosszahl der gewählten Variante ein. Eine eigene Eingabe schaltet Auto aus. Die Auswahl bevorzugt vollständig versorgte Entwürfe mit vielen Wohnungen. Pro Einzelhaus wird eine Wohnung angesetzt. Die Suche vergleicht eine begrenzte Menge von Anordnungen und liefert keinen mathematischen Nachweis des globalen Maximums.

Ohne Teilung können Wohnanlagen längere, zusammenhängende Gebäudelinien erhalten. **Offen** begrenzt die Länge auf 50 m einschließlich Außenwänden nach [§ 22 BauNVO](https://www.gesetze-im-internet.de/baunvo/__22.html). **Zusammenhängend** bevorzugt längere Baukörper innerhalb der äußeren Abstände. Ob an einer äußeren Grundstücksgrenze angebaut werden darf oder muss, ist örtlich zu klären.

Die Entwurfsparameter liegen in [site_rules.py](src/site_rules.py). Die Anfrage `vp-site-rules/1` liefert die Profile, Reihenfolge und Wertebereiche. Bei `vp-site/1` werden die gewählten Werte als `rules` übergeben. Flächen beziehen sich bei Teilung auf die einzelnen Lose, sonst bei einer Flächenzeichnung auf das gesamte Polygon. Die Kennzahlen und die Zonengeometrie am Umriss dokumentieren den Entwurfsstand beim Erstellen. Spätere Änderungen an einzelnen Häusern berechnen das Quartier nicht automatisch neu.

- **Dichte** startet mit den [Orientierungswerten des § 17 BauNVO](https://www.gesetze-im-internet.de/baunvo/__17.html). Für WA bleibt die BMZ zunächst frei. Die GRZ II zählt die Vereinigung der Flächen einschließlich Zufahrten und unterirdischer Flächen nach dem Ansatz aus [§ 19 BauNVO](https://www.gesetze-im-internet.de/baunvo/__19.html). Für [GFZ](https://www.gesetze-im-internet.de/baunvo/__20.html) und [BMZ](https://www.gesetze-im-internet.de/baunvo/__21.html) gelten alle modellierten Regelgeschosse als Vollgeschosse. Der DG-Anteil an der Baumasse ist ein einstellbarer Näherungswert.
- **Abstände** verwenden für Satteldächer die größere der modellierten Wand- und Giebelseiten nach [Art. 6 BayBO](https://www.gesetze-bayern.de/Content/Document/BayBO-6). Der Sonderfall nach Abs. 5a ist manuell zu wählen. Gelände, örtliche Satzungen, Vorbauten und Ausnahmen sind gesondert zu prüfen.
- **Stellplätze** verwenden als Richtwert die [Anlage zur bayerischen GaStellV, Nr. 1.1](https://www.gesetze-bayern.de/Content/Document/BayGaV-ANL_1). Die Auswahl bietet zwei Plätze je Wohnung, 0,5 bei Mietwohnungen mit Bindung nach dem BayWoFG oder einen eigenen Wert für die kommunale Regelung. Maßgeblich sind [Art. 47 BayBO](https://www.gesetze-bayern.de/Content/Document/BayBO-47) und die örtliche Satzung. Für andere Bundesländer ist der örtliche Ansatz zu wählen. Der Bedarf wird pro Berechnungsgrundstück aufgerundet. Die gemeinsame Vorlage `siteTemplate` liefert die Wohnungszahl für Vorschau und Gebäude. Bei fehlenden Plätzen erscheint ein Hinweis. Die Tiefgarage ist eine Flächenreserve mit Rampenvorschlag und einer rechnerischen Kapazität pro Ebene. Kurvenradien, Anschlüsse und Befahrbarkeit gesondert prüfen.
- **Straßenbezug** hat bei einer gezeichneten Straßenachse Vorrang. Bei Flächen fragt der Dienst `public:strassendaten` per WFS in einem lokalen Ausschnitt ab. Die Adresse ist über `VECTOPLAN_STREETS_WFS` konfigurierbar. Ohne verwertbare Daten dient der äußere Rand als angenommene Straßenfront. Interne Teilungsgrenzen gelten nicht als Zufahrt. Die Quelle bleibt am Umriss gespeichert. Die Lage ergibt sich aus dem ersten Eckpunkt in Längen- und Breitengraden sowie dem Maßstab des Projektrasters in `metresPerDegree`.

## Geschosse und Bauteile

Die Raumaufteilung reserviert einen offenen Flur am Eingang, sucht eine freie Außenwand für das Bad und kann dort ein zusätzliches Fenster vorsehen. Bei ungünstigem Zuschnitt kann ein innenliegendes Bad verbleiben, in diesem Fall enthält die Antwort einen Hinweis. Im Einzelhaus bleibt der Übergang vom Eingang zur privaten Treppe offen.

In **2D** zeigt die Geschossauswahl oben rechts den Grundriss und die Kennzahlen der gewählten Ebene. Zusätzliche Referenzen lassen sich für den aktuellen Grundriss manuell einblenden. Beim Geschosswechsel werden sie wieder ausgeblendet. In **3D** bleibt der gesamte Baukörper mit Dach sichtbar. Die geteilte Ansicht zeigt beides gleichzeitig. In der Szenensammlung das Gebäude auswählen und **Bauteile** aufklappen. Die Gruppen enthalten Räume, Treppen und Aufzüge, Türen, Wände, Fenster, Balkone, Geschossplatten und Gründung. Die Bauteile lassen sich per Liste oder durch erneutes Anklicken im aktiven Geschoss hervorheben.

Die Zuordnung steht in `body.storeys.levelIds`, beginnend beim Bezugsgeschoss. Bestehende Ebenen oberhalb werden in Höhenreihenfolge wiederverwendet. Fehlende Obergeschosse werden ergänzt. Die 3D-Höhe richtet sich nach der Geschosshöhe des Liniengebäudes. Bestehende Projektbezugshöhen bleiben erhalten und können davon abweichen. Wohnungen erhalten nach Möglichkeit separate Bereiche für Wohnen, Schlafen, Küche und Bad/WC. Die Felder `rooms`, `roomWalls` und `roomDoors` ergänzen die Wohnungskontur. Kleine oder verwinkelte Einheiten können eine offene Küche oder eine vereinfachte Aufteilung erhalten. Die Raumflächen beziehen sich auf die Wandachsen. Bauteile werden aus der verknüpften Vorlage abgeleitet und mit Gebäude, Geschoss und lokalem Bauteilschlüssel adressiert. Änderungen erfolgen über die Vorlage.

Der Dienst prüft an beiden Flurenden, ob sich die letzte Tür zur Gebäudemitte oder auf eine Stirnwand verlegen lässt. Er ordnet nutzbare Endbereiche den angrenzenden Einheiten zu. Kernzugänge, Flurknicke und ein erreichbarer Hauseingang bleiben bestehen. `metrics.reclaimed` bezeichnet die je Ebene zurückgewonnene Brutto-Flurfläche. Wandflächen und geänderte Aufteilungen bewirken, dass die Nettofläche um einen anderen Betrag steigen kann. Bestehende Entwürfe behalten ihren Zuschnitt bis zur erneuten Variantenberechnung und Übernahme.

## Schnittstellen

- Internes HTTP mit Flask und Gunicorn. `GET /health/live`, `GET /health/ready` und `POST /api/v1/variants`. Der Dienst benötigt keinen öffentlichen Host-Port.
- CAD leitet `POST /api/v1/cad/automation/plan/variants` weiter. Der Editor nutzt `POST /editor/api/cad/automation/plan/variants`.
- Ein vollständiges Beispiel steht in [rectangle.json](tests/fixtures/rectangle.json). `vp-plan/1` enthält den Umriss `ring`, optional die Achse `path`, Parameter `options` und optionale Vergleiche `examples`. Die Clients verschieben den ersten Eckpunkt nach (0,0). Alle X/Z-Koordinaten und Längen sind in mm. Flächenziele sind in m². Bei fehlender Achse probiert der Dienst einen geraden Schnitt entlang des Baukörpers.
- `cores=0` bedeutet automatische Platzierung. `lifts=-1` aktiviert die Schätzung, `0` deaktiviert Aufzüge. Ein positiver Wert setzt ihre Gesamtanzahl. `pins` gibt Positionen in Prozent an. Das Schema unterstützt Innenringe, die neue WorldEdit-Linie erwartet einen einzigen Umriss ohne Innenhof.
- Die Antwort enthält `requestId` als Hash der Eingabe, `elapsedMs` für die Berechnung und `variants` mit bis zu drei `vp-floor/1`-Vorlagen. Jede enthält Polygone, zugeordnete Öffnungen, Wände, Kerne, Wege und Kennzahlen. `422` weist auf unpassende Parameter oder Geometrie hin. `413` begrenzt die Eingabe auf 96 KiB. Bei `429` ist die Berechnung ausgelastet.
- Der Variantenexport beinhaltet Eingabe und Alternativen ohne Lernvergleiche. Der Gebäudeexport enthält Vorlage, Geschossdaten und den Bericht `vp-estimate/1`. Das ist eine JSON-Schnittstelle für weitere Auswertungen. Es findet keine automatische Übermittlung an Energie, Statik oder LV statt.

## Rechenverfahren und Grenzen

Shapely legt Flure entlang der Achse an, prüft Kernpositionen und teilt die Restflächen entlang der Gebäudeflügel. OR-Tools CP-SAT nähert die Verteilung der Zielgrößen an. Einheiten benötigen Flur- und Fassadenkontakt. Gemeinsame Wandsegmente tragen Türen und Fenster. Die automatische Eingangswahl vergleicht mögliche Außenwandöffnungen nach Flurweg zu den Treppen. Linienanfang und Linienende lassen sich manuell vorgeben. NetworkX ermittelt die geschätzte Entfernung von der Einheitentür zum nächsten Kern bzw. zum Eingang bei fehlenden Kernen.

Die Kernzahl orientiert sich an Länge, Fläche und erwarteter Anzahl der Einheiten. Die automatischen Aufzüge verwenden zusätzlich die angenommene Belegung aller Geschosse. Die Startwerte von 65 m Achslänge, 1.300 m² oder 16 Einheiten je Kern und 95 Personen je Aufzug sind frei gewählte Entwurfsparameter. Treppen und Schächte belegen schematisch 4,60 × 2,35 m und 2,15 × 2,35 m. Die Vorgaben sind keine baurechtlichen Grenzwerte.

Die Auswertung beschreibt Einheiten und ihre Erschließung. Die Zimmeraufteilung folgt der Wahl der Wohnungsgrenzen. Die Flächen der Einheiten berücksichtigen die Außenwände und die ursprünglichen Trennwände. Die zusätzlichen Zimmerwände sind in diesen Flächen noch enthalten. Minima, Maxima und Mix sind Entwurfsziele. Abweichungen sind möglich. Stark gegliederte Konturen können ohne verwertbaren Vorschlag bleiben. Die Kosten dienen dem Variantenvergleich. Fensterfläche und Fassadenverlust sind grobe Indikatoren. Für Tageslicht, Energie, Rettungswege, Aufzugskapazität und Barrierefreiheit sind eigene Fachprüfungen erforderlich.

Die Suche prüft ein Zeitbudget zwischen Kandidaten und beendet sie mit vorhandenen Ergebnissen nach etwa drei Sekunden. Nach sechs Sekunden ohne Ergebnis wird beim nächsten Kandidaten abgebrochen. Die Clients halten sechs Anfragen im Arbeitsspeicher, verwerfen veraltete Antworten und verwenden Geometriedaten identischer Geschosse erneut.

## Lernen und optionaler Modellvergleich

**Aus meiner Wahl lokal lernen** speichert auf Wunsch bis zu 32 Paare aus Kennzahlen im Browser. Bei aktivierter Option erhält der Dienst die Zahlenpaare und passt die Rangfolge im Arbeitsspeicher per regularisierter Regression und Ähnlichkeitsvergleich an. Die Vergleiche lassen sich im Dialog löschen.

Das separate Werkzeug [floora_compare.py](tools/floora_compare.py) prüft Vorschläge für mehrgeschossige Wohnhäuser ohne Innenhof. Der Vergleich kann mit der mitgelieferten Beispielausgabe offline reproduziert werden. Für eigene Inferenz werden zusätzlich PyTorch, Transformers, der Tokenizer aus [AutodeskAILab/FLOORA](https://github.com/AutodeskAILab/floora) im Python-Pfad und ein lokales Verzeichnis `FLOORA_PATH` mit [FLOORA 0.6B](https://huggingface.co/ADSKAILab/floora-0.6b) benötigt. Das Werkzeug prüft die SHA-256-Prüfsumme der Gewichte. Es validiert Überdeckungen und vergleicht Flächen und Anzahlen. Es schreibt keine KI-Ergebnisse ins Projekt. Die Gewichte gehören nicht ins Container-Image.

## Entwicklung und Tests

Python 3.12 mit den Paketen aus `requirements.txt` und für die Tests zusätzlich pytest verwenden. Die Dateien in `shared/` sind die gemeinsame Quelle beider Browser-Clients. Nach Änderungen `python tools/sync_clients.py` ausführen und beide Clients neu bauen.

```sh
python -m pytest -q
python tools/sync_clients.py --check
python tools/floora_compare.py tests/fixtures/rectangle.json --replay tests/fixtures/floora_42x14.txt
python tools/smoke.py
python tools/smoke.py --browser
```

Der letzte Test benötigt zusätzlich Playwright mit Chromium. Beide Smoke-Tests erwarten laufende Dienste auf den lokalen Ports 8104 und 8100. Die Optionen `--cad` und `--editor` ändern die Basisadressen. Der Browser verwendet ausschließlich das CAD-Beispiel in einem neuen Kontext.
