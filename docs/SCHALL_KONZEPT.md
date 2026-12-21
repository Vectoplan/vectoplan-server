# Vectoplan Schall im gemeinsamen CAD-Modell

**Architektur- und Fachkonzept · 17. Dezember 2026 · Entwurf**

[Entwicklungsfahrplan und Abnahmefälle](SCHALL_FAHRPLAN.md) · [Gemeinsamer Planungsbereich](PLANUNGSBEREICH.md) · [Gebäudestatik](../services/vectoplan-statik/docs/GEBAEUDESTATIK.md)

**Die Schallplanung beginnt mit zwei Räumen und der Trennfläche zwischen ihnen.** Ein eigener Dienst `vectoplan-schall` soll untersuchen, wie Schall direkt und über angrenzende Bauteile übertragen wird. Die Planer arbeiten im geöffneten CAD-Modell. Die App speichert die fachlichen Entscheidungen in einem versionierten Schallschutzheft.

Als Einstieg schlage ich den deutschen Wohnungsbau vor. Der erste Rechenfall umfasst Luftschall zwischen zwei nebeneinanderliegenden Räumen im Massivbau. Das erste nutzbare Ergebnis auf dem Weg dorthin ist eine überprüfbare Zuordnung der Räume, der Trennwand und ihrer Anschlüsse. Damit lässt sich früh am echten Projekt feststellen, ob die Daten für eine Berechnung reichen.

## 1. Vom Grundriss zur überprüfbaren Frage

Eine Wohnungstrennwand verläuft an einem Wohnzimmer entlang. Auf der anderen Seite liegen ein Schlafzimmer und ein Arbeitszimmer. Beide gehören zur Nachbarwohnung.

```text
            Wohnung A              Wohnung B
        ┌─────────────────┬──────────────────┐
        │                 │ B1 Schlafzimmer  │
        │                 │                  │
        │ A1 Wohnzimmer   ├──────────────────┤
        │                 │ B2 Arbeitszimmer │
        └─────────────────┴──────────────────┘
                          ↑
                  eine CAD-Wand W7
```

| Auswahl | Eigene Prüfposition | Was sich unterscheiden kann |
|---|---|---|
| A1 → B1 | P01 mit dem oberen Abschnitt von W7 im Grundriss | Länge der Trennfläche, Anschluss an die Außenwand, Nutzung |
| A1 → B2 | P02 mit dem unteren Abschnitt von W7 im Grundriss | Länge der Trennfläche, seitlicher Anschluss, Vorgabe |

**W7 darf mehrere Prüfpositionen tragen.** Ändert sich ihr Aufbau, betrifft das beide Positionen. Ändert sich nur das Schutzziel für B1, betrifft es P01. Die Skizze illustriert die Aufteilung. Eine T-Verbindung oder ein versetzter Raum kann die Grenzen des ersten Rechenverfahrens überschreiten. Die Position bleibt dann mit Begründung offen.

### So arbeitet der Planer

1. **Schall öffnen.** Die Auswahl in CAD bleibt erhalten. Bei einer Wand zeigt die Seitenleiste alle zugehörigen Raumpaare. Bei einem Raum zeigt sie dessen Nachbarn. Ohne Auswahl erscheint die Liste der noch ungeklärten Zuordnungen.
2. **Raumpaar wählen.** Ein Klick auf B1 hebt A1, B1 und nur die zugehörige Teilfläche von W7 hervor. Die Auswahl der beiden Räume liegt im Fachmodul. Das CAD kann weiterhin ein einzelnes Objekt fokussieren.
3. **Grundlagen prüfen.** Namen, Geschoss, Nutzungseinheit, lichte Höhe und Trennfläche sind sichtbar. Der Planer bestätigt Nutzung, Anforderung mit Quelle, Bauteilaufbauten und Anschlussarten. Fehlende Angaben führen direkt zur betroffenen Stelle.
4. **Übertragungswege prüfen.** Die Ansicht isoliert bei Bedarf das trennende Bauteil, den Fußboden, die obere Decke und die seitlichen Wände. Ein Klick auf einen Rechenweg markiert die beteiligten Flächen. Pfeile zeigen die Zuordnung schematisch.
5. **Entscheiden.** Die Ergebnisansicht zeigt die maßgebenden Beiträge, den Rechenwert, die anzuwendende Unsicherheit, den Vergleichswert, die Anforderung und die Reserve. Eine Variante kann etwa eine andere Anschlussausbildung prüfen. Änderungen bleiben im Heft. CAD wird dabei nicht verändert.
6. **Stand sichern.** Ein Entwurf darf offene Fragen enthalten. Eine Ausgabe benennt ihren Umfang und führt ungeprüfte Positionen gesondert auf. Ein geänderter CAD-Stand erfordert erneuten Abgleich.

## 2. Ausgangslage im untersuchten Arbeitsstand

Die folgende Tabelle beschreibt den lokalen Quellstand vom 17. Dezember einschließlich der noch nicht eingecheckten Dateien. Die weiteren Abschnitte beschreiben den Vorschlag. Die gemeinsame Dokumentation erfasst bereits die Energieansichten. Für die neuere Gebäudestatik geben die Fachdateien und das eigene Heft die genauere Auskunft.

| Bereich | Was aktuell vorhanden ist | Was Schall übernehmen kann |
|---|---|---|
| [Statik](../services/vectoplan-statik/frontend/workbench.js) | Eigene Gebäudeansichten mit Lastabtrag, Tragwerk, Dach, Kontakt und Prüffeldern. Das Berechnungsheft und die frühere Einzelprüfung bestehen nebeneinander. Der [Gebäudedienst](../services/vectoplan-statik/src/projects/building.py) verarbeitet ganze Modelle. | Wechsel zwischen Modell, Heft und Einzelvergleich, Auswahl aus beiden Richtungen, Entwurfsstatus und getrennte PDF-Ausgabe. Die statische Tragwirkung ist kein Filter für akustisch relevante Wände. |
| [App und Statikheft](../services/vectoplan-app/services/structural_book.py) | Unveränderliche Versionen in `structural_books` mit Geometrie, Änderungen und Bearbeitungsständen. Die App prüft die Core-Kennung und die gespeicherte Version. | Gleiches Versionsprinzip für ein eigenes Schallheft. Die Daten bleiben fachlich getrennt. |
| [Energie](../services/vectoplan-energie/frontend/energy-view.js) | Gebäudehülle mit lokaler U-Wert-Vorschau und Serverabgleich, Raumkategorien, Leitungsschema und Geschossfilter. [Das Ansichtsmodell](../services/vectoplan-energie/frontend/energy-model.js) arbeitet mit sichtbaren CAD-Objekten. | Bedienung, Raumkonturen, Legende, Fokus und Auswahl. Akustische Vorgaben brauchen belegte Quellen. Es gibt keine Beispielfärbung für fehlende Schalldämmwerte. |
| [Gemeinsame Oberfläche](../services/vectoplan-app/static/planning/workspace.js) | Fachmodule können über `mount` eigene Ansichten mit `sync`, `render`, `dirty`, `busy` und `destroy` anmelden. Der normale Positionsdialog bleibt nutzbar. | Die vorhandene Modulschnittstelle der Version 1 trägt die Schallansicht. |
| [CAD-Adapter](../services/vectoplan-cad/static/cad/js/planning_host.js) | `describe` liefert unter anderem Raumkonturen für die Ansicht. `geometry` liefert die [Bauteilgeometrie](../services/vectoplan-cad/static/cad/js/planning_geometry.js) für Statik. `field`, `locate` und `activeFloor` steuern Darstellung und Auswahl. | Beide Datenquellen in einem gemeinsamen, ansichtsunabhängigen CAD-Auszug zusammenführen. |
| [Schall](../services/vectoplan-schall/frontend/module.js) | Zwei Raumnamen, Quelle und zwei R′w-Werte. Der Browser bildet die Differenz. Die App speichert die Werte je CAD-Position in `planning_inputs`. Ein eigener Schall-Rechendienst fehlt. | Als „Dokumentierte Werte“ erhalten. Übernahme in ein Raumpaar nur nach bewusster Zuordnung. |

### Jüngste Erweiterungen im Quellcode

Beim Abgleich liefen Arbeiten an beiden Fächern. Die folgenden Bausteine sind im Quelltext erkennbar. Sie beschreiben den Entwicklungsstand. Die Einbindung der jeweils neuesten Version in ein laufendes CAD-Image ist damit noch offen.

- **Statik** ergänzt ein [Wandschalenmodell](../services/vectoplan-statik/src/solvers/wall_shell.py) mit Kontakt an Kopf und Fuß und [Querschnittsversuche](../services/vectoplan-statik/src/projects/section_study.py) bei festgehaltenen Schnittgrößen. Für Schall ist besonders die Darstellung einzelner Anschlüsse interessant. Eine statisch geschlossene Fuge belegt keine akustische Kopplung. Diesen Wert muss Schall gesondert bewerten.
- **Energie** bündelt die Eingaben für Bestands- und Neubauprojekte unter `energy-assessment/v1`. Der [neue Arbeitsbereich](../services/vectoplan-energie/frontend/energy-desk.js) nutzt `host.geometry()` und verbindet die Reiter „Einstellung“ und „Berechnungen“ mit dem 3D-Modell. Das [gemeinsame Feldschema](../services/vectoplan-energie/frontend/energy-schema.json) wird im Browser und vom [Rechenkern](../services/vectoplan-energie/src/calculations/assessment.py) genutzt. Die [Geometrieauswertung](../services/vectoplan-energie/frontend/energy-geometry.js) leitet Hüllflächen und Volumen ab. Der Server vergleicht im Bestand Ist- und Sollzustand, berechnet unter anderem Jahresbilanz und Heizlast und erstellt [PDF-Entwürfe](../services/vectoplan-energie/src/documents/planning_pdf.py).
- **Folgerung für Schall** ist ein gemeinsames Schema für Kenngrößen, Felder, Einheiten und zulässige Werte. Die App behält die Versionsführung nach dem Vorbild des Statikhefts. Ein einzelner flacher Eingabesatz wie bei der Energiebewertung würde die Beziehungen zwischen mehreren Räumen, Wandabschnitten und Anschlüssen nur unzureichend abbilden. Für Varianten zeigt Schall Ausgangs- und Planungszustand nebeneinander.

## 3. Aufgabenverteilung

```mermaid
flowchart LR
  CAD["CAD · Modell und Auswahl"] -->|Geometrie| UI["Schall · gemeinsames Modellfenster"]
  UI -->|Markierungen und Fokus| CAD
  UI <-->|Planungsbrücke| APP["App · Projekt und Rechte"]
  APP <-->|Modellkennung| CORE["Core"]
  APP <-->|Heftversionen| DB[("App-Datenbank")]
  APP <-->|Analyse und Bericht| S["vectoplan-schall"]
  S -->|bestätigter Export| FC["Filecloud"]
```

- **CAD** liefert räumliche Fakten und die Verbindung zu den Originalobjekten. Es verwaltet weiterhin Geometrie, Auswahl, Kamera und Änderungshistorie.
- **App** prüft dauerhafte Projektmitgliedschaft sowie Freigaben für CAD und Schall. Sie verwaltet Heft, Versionskonflikte, Bearbeiter und Zugriff auf die Projektablage. Der Browser erhält keine interne Dienstadresse.
- **Core** liefert über die [bestehende Revisionsabfrage](../services/vectoplan-core/routes/construction.py) die Modellkennung aus CAD-Revision und ETag. Eine passende Kennung bestätigt den Modellstand. Sie beweist für sich allein keine Übereinstimmung der vom Browser gelieferten Geometrie mit dem gespeicherten CAD-Original.
- **Schall** ist ein separat baubarer, zustandsloser Python-Dienst. Er prüft die Geometrie, bildet Raumpaare und Stoßstellen, wertet Fachangaben aus, berechnet Schallübertragung und erstellt Berichte. Weder Statik noch Energie müssen dafür erreichbar sein.
- **Library** kann später versionierte Aufbauten liefern. Der heutige [Materialwert `acoustic_rating_db`](../services/vectoplan-library/src/vplib/defaults/material_defaults.py) reicht ohne Kenngröße, Aufbau, Quelle und Anwendungsbereich nicht aus. Das Heft hält eine überprüfbare Kopie der verwendeten Daten fest.
- **Filecloud** verwaltet die ausgegebenen Dokumente über den [vorhandenen Systemschlüssel `schall`](../services/vectoplan-filecloud/src/filecloud/systems.py).

### Geplante Struktur des Dienstes

```text
vectoplan-schall/
  frontend/         module.js, sound-view.js, sound-field.js, sound-view.css
  routes/           schall.py und health.py
  src/contracts/    Versionen, Datentypen, Einheiten und Prüfregeln
  src/geometry/     Räume, Trennflächen, Öffnungen und Anschlüsse
  src/acoustics/    Übertragungswege, Luftschall und Bewertung
  src/catalog/      Quellen, Aufbauten und Anforderungsprofile
  src/reports/      Heft, Grundrissausschnitte und PDF
  tests/            CAD-Beispiele, Referenzfälle, API und Darstellung
  app.py, config.py, wsgi.py, requirements.txt, Dockerfile, project_files.json
```

Flask, Gunicorn, Python 3.12 und eine interne HTTP-Schnittstelle passen zur bestehenden Umgebung. Für das Schneiden und Prüfen von Polygonen bietet sich wie in Statik Shapely an. Der Dienst benötigt zunächst keine eigene Projektdatenbank, keinen öffentlichen Port und keinen zweiten Editor.

## 4. Welche Daten das CAD liefern soll

**Eine gemeinsame Erweiterung des CAD-Adapters** mit dem vorgeschlagenen Namen `host.buildingSnapshot()` liefert alle relevanten Geschosse des gewählten Gebäudes. Die bestehenden Aufrufe für Statik und Energie bleiben kompatibel. Die neue Funktion teilt sich die Auswertung der Bauteile mit `host.geometry()`. Sie ergänzt den Raumbezug und normiert die Einheiten, damit alle drei Fächer dieselben Bauteilgrenzen verwenden. Die Implementierung nutzt [`VPPlan.floor`, `wallSpecs`, `levels` und `openingLevels`](../services/vectoplan-cad/static/cad/automatic_plan.js) sowie die [Berechnung der lichten Raumkonturen](../services/vectoplan-cad/static/cad/js/studio_floor.js).

Dafür gibt es drei konkrete Gründe. Die Energieansicht filtert unsichtbare Teile und kann Höhen um einen Darstellungsabstand versetzen. Die Bauteilgeometrie enthält Wände, Öffnungsmaße und Decken. Die jüngste Erweiterung liefert dort auch Raumnamen, Nutzung und Bodenaufbau. Für die Zuordnung fehlen noch die vollständigen Raumkonturen und ihre Beziehungen zu den Bauteilen. Beide verwenden unterschiedliche Einheiten. Ein eigener Auszug trennt diese Darstellungsfragen von den physischen Maßen und erhält die Objektverweise.

| Bestandteil des Auszugs | Erforderliche Angaben |
|---|---|
| Kontext | Schemaversion, Gebäude-ID, Modellkennung, lokaler Ursprung, horizontale Achsen und Höhenbezug. Alle Längen an der Schnittstelle in mm. Umrechnung im Dienst einmalig in m. |
| Geschoss | Stabile Geschoss-ID, Höhenlage, Rohbauhöhe, Bodenaufbau und verfügbare lichte Höhe mit Herkunft. Eine Geschosshöhe bleibt als solche gekennzeichnet. |
| Raum | CAD-Verweis, Nutzungseinheit aus `owner` soweit vorhanden, Name, Nutzung, Außenring, Löcher, untere und obere Begrenzung. Räume, Flure und unaufgeteilte Nutzungseinheiten erhalten unterscheidbare Typen. |
| Wand | CAD-Verweis, Achse, tatsächliche Wandflächen oder rekonstruierbares Profil, Dicke, Unter- und Oberkante sowie Materialverweis. Auch nichttragende Wände berücksichtigen. |
| Decke | CAD-Verweis, Grundriss mit Aussparungen, Ober- und Unterkante, Dicke und Verknüpfung zu den angrenzenden Geschossen. |
| Öffnung | Eigener Verweis, Typ, zugehörige Wand, Lage längs der Wand sowie Unter- und Oberkante. Aussparungen und geschlossene Türen getrennt erfassen. |
| Datenqualität | Fehlende, geschätzte, entfernte, unzugeordnete oder ungeeignete Objekte mit Grund und betroffener Position. |

### Von der Geometrie zum Raumpaar

1. **Konturen prüfen.** Gebäude und Geschosse trennen. Koordinaten transformieren, Ringfehler und Überschneidungen melden. Keine Doppelzählung einer Nutzungseinheit und ihrer Einzelräume. Offene Grundrisse ohne nachgewiesene Trennung bleiben offen.
2. **Beide Wandseiten untersuchen.** Kandidaten räumlich eingrenzen. Die lichten Raumgrenzen auf die jeweilige Wandseite beziehen und entlang der Wand projizieren. So werden auch Räume erkannt, deren Konturen durch die Wanddicke voneinander entfernt sind. Eine Berührung am Eckpunkt genügt nicht.
3. **Teilflächen bilden.** Die gemeinsame Längenausdehnung beider Seiten mit den wirksamen Höhen schneiden. Bei einem Wechsel des Nachbarraums den Abschnitt teilen. Öffnungen auf diesen Abschnitt begrenzen und überlappende Ausschnitte nur einmal zählen. Bruttofläche, Öffnungen und verbleibende Fläche getrennt ausgeben.
4. **Anschlüsse auflösen.** Für jede Kante der Trennfläche die flankierenden Bauteile auf Sende- und Empfangsseite sowie die gemeinsame Anschlusslänge bestimmen. Eine geometrische Kreuzung ist ein Vorschlag. Durchbindung, Trennfuge oder Entkopplung brauchen fachliche Angaben.
5. **Zuordnungen bewerten.** Eindeutige Paarungen vorschlagen, konkurrierende Flächen markieren, fehlende Angaben benennen. Eine manuelle Auswahl korrigiert die Zuordnung im Heft. Geometriefehler werden in CAD behoben.
6. **Später auch vertikal prüfen.** Überlappungen der Räume benachbarter Geschosse mit der tatsächlichen Deckenfläche schneiden, Löcher abziehen und die Höhenlage prüfen. Dies schafft die Grundlage für vertikalen Luftschall und Trittschall.

### Identität und Änderungen

Der aktuelle Schlüssel `[Quellobjekt, Geschoss, Teil]` eignet sich für die Auswahl im jeweiligen Stand. Bezeichnungen wie `space3` und `wall7` können sich nach einem Umbau verschieben. Auch eine Raumteilung kann neue Teilkonturen erzeugen.

- Eine Prüfposition erhält beim Anlegen eine dauerhafte `caseId`. Sie verweist auf Sender, Empfänger, Richtung, Prüfart und die betroffenen Teilflächen. Die geometrische Nachbarschaft kann in beiden Richtungen verwendet werden.
- Verfügbare dauerhafte CAD-IDs haben Vorrang. Zusätzlich speichert das Heft Kontur, Höhenlage, Einheit, Nachbarschaft und die bisherigen Auswahlschlüssel. Bei einem Modellwechsel zeigt es passende Kandidaten und Unterschiede.
- Bei Teilung, Zusammenlegung, Umnummerierung oder Mehrdeutigkeit bleibt die Wiederzuordnung offen. Gleiche Namen oder Indizes reichen nie als alleiniger Beleg. Die Übernahme bestätigt der Planer.
- Jeder neue Core-Stand entwertet zunächst die aktuelle Bewertung. Das Heft zeigt betroffene und vermutlich unveränderte Fälle getrennt. Nach Bestätigung wird neu gerechnet. Geänderte Fachwerte entwerten alle davon abhängigen Fälle. Ein reiner Ansichtswechsel verändert keinen Rechenstand.

## 5. Fachlicher Rechenkern

### Drei getrennte Aussagen

| Funktion | Aussage | Voraussetzung |
|---|---|---|
| Dokumentierter Vergleich | „Der belegte R′w-Wert liegt 2 dB über der Vorgabe.“ | Gleiche Kenngröße, zugehöriger Beleg und passender Anwendungsfall. Keine eigene Prognose. |
| Prognose | „Für diese Geometrie und diese Anschlüsse ergibt sich ein berechneter Wert.“ | Vollständige Wege und geprüfte Eingangsdaten innerhalb des freigegebenen Rechenumfangs. Ein Sollwert kann noch fehlen. |
| Bewertung | „Das festgelegte Ziel wird rechnerisch erreicht oder verfehlt.“ | Gültige Prognose, bestätigte Anforderung und angewandte Bewertungsregeln einschließlich Unsicherheit. Die fachliche Freigabe wird gesondert dokumentiert. |

**Erster Rechenfall.** Zwei direkt benachbarte, rechteckige Räume gleicher Höhe mit einer geschlossenen einschaligen massiven Trennwand über die volle gemeinsame Breite. Die vier Anschlussbereiche und die angrenzenden massiven Bauteile müssen eindeutig zugeordnet und durch das gewählte Verfahren abgedeckt sein. Öffnungen in der Trennwand, gestaffelte Grundrisse, unklare Fugen, zusätzliche Übertragungswege oder ungeprüfte Bauweisen erhalten eine konkrete Einschränkung. Eine fehlende Flanke wird niemals stillschweigend mit null Übertragung angesetzt.

### Rechengang für den freigegebenen Fall

1. **Eingaben prüfen.** Für jedes Bauteil den Aufbau, die Kenngröße, die Quelle mit Ausgabe, die Anwendungsgrenzen und die Zuordnung zur Einbausituation prüfen. Zunächst belegte Bauteil- und Stoßstellenwerte eingeben. Später freigegebene Katalogverfahren ergänzen. Ein U-Wert, eine Schraffur oder die statische Materialklasse liefert keinen belastbaren Schallschutzwert.
2. **Wege berechnen.** Der direkte Weg Dd führt durch das Trennbauteil. An jedem der vier Anschlüsse folgen die Wege Ff, Fd und Df. Die Berechnung verwendet die jeweiligen Bauteilwerte, Anschlussdaten, Kopplungslängen, Bezugsflächen und zutreffenden Korrekturen. Im einfachen Referenzfall ergeben sich somit 13 Beiträge. [DIN EN ISO 12354-1](https://www.dinmedia.de/de/norm/din-en-iso-12354-1/268285074) und das [KS-Planungshandbuch, Kapitel 11, Abschnitt 5](https://www.ks-west.de/media/08_downloadcenter/planungshandbuch_auflage_8/planungshandbuch_kapitel_11_schallschutz_2025.pdf#page=23) erläutern die Grundlagen.
3. **Beiträge zusammenführen.** Aus den auf denselben Bezug gebrachten Wegdämmmaßen die linearen Übertragungsanteile bilden und summieren. Daraus folgt das bewertete Bau-Schalldämm-Maß R′w. Der Bauteilwert Rw allein beschreibt die Gesamtsituation nicht. Die Ansicht sortiert die Wege nach ihrem Anteil an der Summe.
4. **Anforderung anwenden.** Rechenwert, Unsicherheit, maßgebenden Vergleichswert, Ziel und Reserve getrennt ausweisen. Die positive Reserve bezeichnet die günstige Seite des jeweiligen Kriteriums. Regeln für Kennwert, Vergleichsrichtung und Rundung sind Bestandteil des gewählten Verfahrens.
5. **Ergebnis erklären.** Alle Beiträge erhalten Objektverweise, Eingabequellen und Zwischenschritte. Der Planer kann zwischen Rechenzeile und Modell wechseln. Eine Variante zeigt die Veränderung des Gesamtwerts und der dominierenden Wege bei identischem Modellstand.

### Normen und Freigabe

Für die Planung in Deutschland werden [DIN 4109-1](https://www.dinmedia.de/de/norm/din-4109-1/280079001) für Mindestanforderungen, [DIN 4109-2](https://www.dinmedia.de/de/norm/din-4109-2/280079769) für die Berechnung sowie [DIN 4109-31](https://www.dinmedia.de/de/norm/din-4109-31/254771027) und [DIN 4109-32](https://www.dinmedia.de/de/norm/din-4109-32/254672089) für den Massivbau berücksichtigt. Erhöhte Anforderungen nach [DIN 4109-5](https://www.dinmedia.de/de/norm/din-4109-5/321556575) und individuelle Projektziele sind getrennt auswählbar.

Das Heft dokumentiert Bundesland, maßgeblichen Projektzeitpunkt, vereinbarte Ziele, Anwendungsfall und konkrete Ausgaben. Die [Umsetzung der Technischen Baubestimmungen in den Ländern](https://www.dibt.de/de/wir-bieten/technische-baubestimmungen) wird projektbezogen geprüft. Ein [Norm-Entwurf wie DIN 4109-1 von September 2026](https://www.dinmedia.de/de/norm-entwurf/din-4109-1/403205998) ersetzt kein bestätigtes Projektprofil.

Die öffentlich zugänglichen Quellen dienen hier der fachlichen Einordnung. Vor Freigabe eines Verfahrens sind die vollständigen maßgebenden Texte, Nutzungsrechte für Daten, Rechenregeln, Vergleichsfälle und eine unabhängige bauakustische Prüfung erforderlich. Bis dahin kennzeichnet die Oberfläche berechnete Ergebnisse als **Vorberechnung**.

## 6. Schnittstelle, Schallheft und Betrieb

Die bestehende [Planungsbrücke](../services/vectoplan-app/static/js/chat/planning-bridge.js) nutzt weiterhin `POST /ui/project/<id>/planning/schall/<operation>`. Die [App-Route](../services/vectoplan-app/routes/projects_api.py) prüft Projekt, Rolle und Freigaben. Der [Planungsdienst der App](../services/vectoplan-app/services/planning.py) leitet ausschließlich zugelassene Operationen an den internen Dienst unter `/api/v1/schall/planning/` weiter.

| Operation der App | Vorgeschlagenes Verhalten |
|---|---|
| `open`, `revision` | Bestehende Rechte, Modellkennung und alte Eingaben liefern. Bei verfügbarer Erweiterung zusätzlich `scope.book` und die unterstützten Schallfunktionen melden. |
| `acoustics` | Neue, rein lesende Analyse mit Umfang „Geometrie“, „ein Paar“ oder „alle gewählten Paare“. Nur diese Vorschau darf abgebrochen oder bei ausbleibender Empfangsbestätigung einmal wiederholt werden. |
| `bookread` | Aktuellen Stand aus der App lesen, etwa nach einem parallelen Speichervorgang. |
| `booksave` | Schall validiert den Entwurf. Die App prüft die Modellkennung erneut und speichert eine neue Heftversion. Fachlich offene Fälle dürfen gespeichert werden, strukturell ungültige Daten werden abgelehnt. |
| `bookpdf` | Nur aus einer eindeutig bestimmten, aktuellen, gespeicherten Version erzeugen. Die App verwendet deren Inhalt und kontrolliert Abweichungen. Übertragung an Filecloud nur mit Schreibrecht und Projektfreigabe. |
| `save` | Bestehenden Einzelvergleich weiterhin separat in `planning_inputs` speichern. |

**Fachliche Daten.** Eine Anfrage umfasst Schemaversion, Modellkennung, Heftversion, Geometrie, Änderungen und die gewünschten Fälle. Projekt-ID, Bearbeiter und Zeit stammen aus der App. Die Antwort enthält identifizierbare Räume, Trennflächen, Fälle, Wege, Befunde mit Objektbezug, Berechnungsstand und Verfahrensversion. Fehlende Fachwerte liefern einen konkreten Befund wie „P01 · Anschluss oben · Stoßstellenwert fehlt“. Die übrigen Fälle bleiben nutzbar.

**Versionsführung.** Die vorgeschlagene App-Tabelle `acoustic_books` hält je Projekt und Version einen unveränderlichen Stand mit Geometrie, Zuordnungen, Anforderungen, Datenquellen, Eingaben, Verfahrensversion und Änderungsvermerken. Ein kanonischer Hash bindet Geometrie und Fachwerte an den Stand. Ein Hash ersetzt keine Quellenprüfung. Vorschauen bleiben flüchtig. Für eine spätere formale Ausgabe wird der verwendete Auszug zusätzlich serverseitig mit dem gespeicherten Modell abgeglichen. Bis dieser Abgleich verfügbar ist, wird die Herkunft „CAD-Client, Modellkennung geprüft“ im Bericht ausgewiesen.

**Konflikte und Fehler.** Ein veraltetes Heft oder Modell ergibt HTTP 409. Die Oberfläche behält den lokalen Entwurf und bietet einen Vergleich an. Ungültige Nutzdaten ergeben 422, fehlende Berechtigungen 403. Bei Ausfall des Dienstes bleiben das CAD und vorhandene Eingaben sichtbar. Eine verspätete Antwort wird nur bei passendem Projekt, Fach, Modell, Eingabestand und Auftrag angezeigt. Speichern und Export werden nie automatisch wiederholt.

**Darstellung.** Die Reiter heißen „3D-Modell“, „Berechnung“ und „Dokumentierte Werte“. Links liegen „Räume“, „Trennflächen“, „Übertragungswege“, „Prüfstatus“ und „Nur Geschoss“. Rechts stehen die ausgewählten Fälle mit den nächsten fehlenden Angaben. Eine feste Legende unterscheidet Auswahl und Ergebnis. Grau bedeutet ungeprüft oder veraltet, Orange offen, Rot verfehlt und Grün rechnerisch erreicht. Jede Markierung erhält einen Textstatus. Die Übersicht zählt auch offene Fälle und zeigt mehrere Ergebnisse an einer Wand getrennt an.

**Auslieferung.** Der [Generator](../scripts/sync_planning.py) nimmt die zusätzlichen Fachdateien auf. Die [App-Vorlage](../services/vectoplan-app/static/planning/assets.html) bindet das fachlich begrenzte Stylesheet ein. CAD liefert das erzeugte Paket aus. Für den neuen Container wird `VECTOPLAN_SCHALL_INTERNAL_URL` in der App konfiguriert. Eine Funktionsfreigabe ermöglicht die schrittweise Einführung. Bis zur Aktivierung bleibt der dokumentierte Vergleich verfügbar.

**Ausgabe.** Die PDF-Datei enthält Projekt, Modell- und Heftstand, Datenherkunft, Grundrissausschnitte, Fälle, Eingaben, Wege, Ergebnisse und Einschränkungen. Der [Filecloud-Leitfaden](PROJEKTDATEIEN.md) regelt die Ablage. Das Manifest verwendet `schall` und eine dauerhafte fachliche Berichts-ID pro Heft. Die Oberfläche meldet Download und bestätigte Ablage getrennt. Eine neue Berechnung oder ein Entwurf erzeugt keine Projektdatei.

**Nächste Entscheidung.** Der [Fahrplan](SCHALL_FAHRPLAN.md) beginnt mit einem kleinen CAD-Musterprojekt. Erst wenn die Teilflächen auch bei gedrehtem Gebäude, geänderter Sichtbarkeit und einem CAD-Umbau nachvollziehbar bleiben, wird die akustische Bewertung eingeschaltet.
