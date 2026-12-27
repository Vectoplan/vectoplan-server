# 00.05 · District in CAD und Editor

## Bedienung

1. Im geöffneten Projekt **Bebauungsplanung → District · Quartier prüfen** wählen. Das Fenster nennt die aktuelle Modellrevision. Eine gespeicherte Studie öffnet sich mit einer erneuten Prüfung ihrer Originaldaten.
2. Für den Referenzfall den Inhalt von [bridge-garage.json](../services/vectoplan-automatic-plan/tests/district/fixtures/bridge-garage.json) einfügen und **Prüfen** wählen. Das Geschossmenü wechselt zwischen den Umrissen. Gesperrte Teile sind orange markiert. Die Prüfung eines fremden Revisionsstands ist als solche gekennzeichnet.
3. **Beispiel für kleine Suche** setzt eine bearbeitbare Vorlage mit aktueller Basisrevision ein. Maße in lokalen Millimetern angeben. **Varianten suchen** erzeugt Vorschläge ohne Vorauswahl. Ein Klick zeigt einen Vorschlag. **Zurück** und **Wiederholen** ändern die Auswahl. Schließen verwirft die Vorschau.
4. **Auswahl als Studie speichern** ersetzt die aktive Studie des Projekts nach einer unabhängigen Nachmessung. Dazu müssen Schreibrecht, Revision und vollständiges Ergebnis passen. Die bisherige Studie und die normalen Modelländerungen sind über den Modellverlauf nachvollziehbar. Bei einem Konflikt den neuen Projektstand laden und auf dieser Basis erneut suchen.
5. Dasselbe Projekt im anderen Client öffnen und die Studie prüfen. Bei offener Dateiablage den Zustellstatus nach [00.03](00_03_PROJEKTDURCHLAUF.md) beachten.

## Vertrag und Zuständigkeit

Die bisherigen Proxys unter `/api/v1/cad/automation/plan/variants` und `/editor/api/cad/automation/plan/variants` leiten den unveränderten JSON-Inhalt an `POST /api/v1/variants` weiter. Zugangsdaten bleiben beim jeweiligen Dienst. Der [Dispatcher](../services/vectoplan-automatic-plan/routes/generation.py) unterscheidet `vp-district/1` von den bestehenden Site-, Grundriss- und Fassadenformaten. Der [District-Adapter](../services/vectoplan-automatic-plan/routes/district.py) ruft bei `check` nur die Prüfung und die Hüllanalyse auf. Beide Operationen sind schreibfrei.

| Feld | Bedeutung |
| --- | --- |
| `runId`, `baseRevision`, `frameId` | Kennung des Laufs, Ausgangsrevision und lokaler Raumbezug. Die gespeicherte Basis bleibt auch nach einer anderen Projektänderung erhalten. |
| `geometry`, `balance`, `parking`, `checks` | Originaler Fachbericht. `ok` bestätigt den Rechenlauf. Ein Konflikt bleibt `failed`, ein fehlender Nachweis bleibt `open`. |
| `parts[]` | Zuordnung von Teil-ID zu Gebäude, Nutzung, Ebenen, Herkunft und Sperre. Die IDs bleiben im gewählten Modell unverändert. |
| `envelope.totals`, `envelope.contacts[]` | Hüllbilanz und Kontaktflächen mit ihrer eigenen ID, Teil- und Geschossbezügen sowie Sperren. |
| `model.districtStudy` im CAD-Modell | Vollständiger `vp-district/1`-Prüfeingang der gewählten Variante einschließlich Modell-ID, Frame, Grundstück, Regeln, Stellplatzziel, Höhen und Ringen. Beim Laden wird keine Suche wiederholt. |

Für die synchrone Suche gelten höchstens 300 Kandidaten, drei Varianten, zwei Lose, zwei Programme und zwölf Geschosse. Erlaubt sind `box`, `bar`, `L`, `U`, `court` und `T`. Die Masterplanung, gekoppelte Optimierungen und vertiefte Parkierungsstudien bleiben außerhalb dieses Wegs. Das Erreichen des Suchbudgets ist im Dialog sichtbar. Anfragen bis 96 KiB und Antworten bis 4 MiB werden unterstützt. Doppelte JSON-Schlüssel, unbekannte Versionen oder Operationen und unzulässige Eingaben liefern Fehler mit Code und Pfad. Größenüberschreitungen ergeben HTTP 413, Vertragsfehler 422, belegte Rechenplätze 429 und fehlende Erreichbarkeit am Proxy 503. Die Antworten sind mit `no-store` gekennzeichnet.

Der [gemeinsame Dialog](../services/vectoplan-automatic-plan/shared/district/dialog.js) verwirft überholte Ergebnisse. Der Client prüft die gewählte Variante mit dem bestehenden District-Leser, vergleicht die vollständige Nachmessung und nutzt den jeweiligen Modellbefehl. CAD prüft eine neue Studie nochmals serverseitig. Core schützt die Revision und lehnt das versehentliche Weglassen einer vorhandenen Studie durch ältere Clients, gesperrte Teile bei Ersetzung und veraltete Änderungen mit HTTP 409 ab. Ein ausdrückliches Zurücknehmen in CAD kann die Studie auf `null` setzen.

Die Auswahl nutzt das vorhandene CAD-Dokument und seine Zustellung an Filecloud. Vorschläge, Suchstatistiken, Kontakte und Prüfberichte werden bei Bedarf neu berechnet. Die Studie erzeugt keine separaten Dokumente, CAD-Einzelkörper, Chunk-Objekte oder LV-Positionen. Eine reine Farb- oder Schraffuränderung im Editor bewahrt die geometrische Bauteilzuordnung. Geometrieänderungen bleiben prüfpflichtig.

## Prüfwerte und Wiederholung

| Brücke mit Tiefgarage | Gemeinsames Ergebnis |
| --- | --- |
| EG, OG 1, OG 2, OG 3 | 720, 768, 720, 720 m², zusammen 2.928 m² |
| Projektion oberirdisch, unterirdisch und Überlappung | 768, 880 und 468 m², gemeinsam 1.180 m² |
| Hülle | 2.220 m² Außenfläche, zwei gesperrte Kontakte zu je 18 m², 48 m² Untersicht und 768 m² Dach |
| Teilung | `DIVISION_CUTS_PART` am gesperrten Teil `bridge` in `og1` |
| Rampe | `RAMP_CLEARANCE` bei 18.000 mm mit 1.550 statt 2.100 mm. `RAMP_MANOEUVRE` bleibt offen. |

```powershell
python scripts/test_district_roundtrip.py --browser
python scripts/check_integration.py --district --compose --browser
```

Der [Integrationstest](../scripts/test_district_roundtrip.py) startet App, Automatic Plan, CAD, Editor, Core, Chunk, Filecloud, Library und LV lokal. Die Anmeldung und die Daten sind Testdaten. Chromium lädt beide ausgelieferten Dialoge in einem kleinen Testfenster mit den echten Planungsrouten. Der separate HTTP-Test nutzt die Projektberechtigungen und prüft die Hofvariante mit Loch, Editor-Farbänderung, Variantenwechsel, Versionskonflikt, CAD-Speicherlogik, erneutes Öffnen und fünf bestätigte Dateiversionen. Die LV-Vorschau enthält ausschließlich die gemessenen Bestandsobjekte. Der Test umfasst keine produktive Anmeldung, vollständige 3D-Arbeitssitzung oder Lastmessung. Die Compose-Prüfung validiert die Konfiguration.

## Übergabe an 00.06

Als Verknüpfung stehen Frame, Modell-, Gebäude-, Teil- und Geschoss-ID, Höhen und Ringe mit Löchern zur Verfügung. Beim nächsten Schritt die Identität eines Wirts über Änderungen und Variantenwechsel prüfen. Die Zuordnung zu Grundriss, Räumen, Portalen und aktiver Hülle sowie deren Versionierung ist noch offen. Die Hüllanalyse aus 00.05 liefert Prüfwerte. Die Freigabe von Mengen folgt weiterhin [00.04](00_04_MODELLMENGEN.md). Große Studien benötigen den geplanten Ausführungsweg aus 00.09.
