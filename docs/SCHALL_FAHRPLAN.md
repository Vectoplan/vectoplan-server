# Vectoplan Schall · Entwicklungsfahrplan

**Fortschreibung vom 19. Dezember 2026** · [Entwicklungsfahrplan für den DIN-Nachweis](SCHALL_DIN_FAHRPLAN.md) · [Normen, Anforderungen und Rechenwege](SCHALL_DIN_ANFORDERUNGEN.md)

Die neue Planung verwendet die CAD-Revisionen 82 und 422. Die nachfolgenden Abschnitte dokumentieren den ursprünglichen Aufbau und die Abnahme der Vorberechnung.

**Stand 17. Dezember 2026 · Technische Vorberechnung im Planungsbereich**

[Bedienung, Datenfluss und Betrieb](../services/vectoplan-schall/README.md)

Die CAD-Auswertung, das versionierte Heft, der eingeschränkte Rechenkern, Anschlussvarianten und die PDF-Ausgabe sind integriert. Der Dienst liest die gespeicherte Geometrie über die App direkt aus Core. Damit entfällt der im Entwurf geplante zusätzliche Browser-Snapshot. Die folgende Liste dient auch als Abnahmeplan.

In zwei Projekten ergab die Auswertung bei CAD-Revision 76 insgesamt 290 horizontale Kontakte und bei Revision 422 insgesamt 384. Davon erfüllen 0 bzw. 16 die Geometriebedingungen. In beiden Projekten fehlen belegte akustische Kennwerte. Die Geometrieauswertung allein erlaubt keine Aussage zum Schutzniveau.

Offen bleiben insbesondere der unabhängige fachliche Referenzvergleich, die manuelle Abnahme mit verschiedenen Projektrollen, die bestätigte Ablage im Projekt, die Zuordnungshistorie bei geteilten Fällen und eine projektspezifische Freigabeschaltung. Die ältere Einzelprüfung bleibt als Belegvergleich verfügbar.

[Architektur, Bedienung und fachliche Grenzen](SCHALL_KONZEPT.md)

**Erste Vorführung im Projekt**

Ein Planer wählt im echten CAD-Projekt eine Wohnungstrennwand. Schall zeigt auf beiden Seiten die richtigen Räume, trennt zwei angrenzende Nachbarräume in zwei Fälle und nennt die jeweils fehlenden Angaben. Ein Wechsel zu Energie und zurück erhält den CAD-Kontext. Der nächste vorführbare Stand berechnet einen vollständig belegten einfachen Fall.

## Reihenfolge

| Etappe | Vorführbares Ergebnis | Voraussetzung |
|---|---|---|
| 0 · Referenzprojekt | Bekannte Maße, erwartete Zuordnungen und fachlicher Vergleichsfall | Sofort möglich |
| 1 · CAD und Dienst | Anklickbare Räume und Teilflächen im gemeinsamen Modell | Geometriebeispiele aus 0 |
| 2 · Schallheft | Speichern, Wiederöffnen und Abgleichen nach CAD-Änderungen | Eindeutige Objekte aus 1 |
| 3 · Luftschall | Erklärbare Vorberechnung eines Raumpaars mit allen relevanten Wegen | Bestätigtes Verfahren und Vergleichsfall aus 0, Modell aus 1 |
| 4 · Projektprüfung | Mehrere Fälle, Varianten, Lückenliste und versionierter PDF-Entwurf | 2 und 3 zusammengeführt |
| 5 · Fachliche Freigabe | Dokumentierter Einsatzbereich mit geprüften Rechenfällen und Modellherkunft | Unabhängige Prüfung und Pilotprojekte |

Die Arbeit am Rechenkern kann mit festen Eingabedaten parallel zum Schallheft beginnen. Die erste Einsatzversion umfasst die Etappen 0 bis 3. Die Abnahmekriterien bestimmen die Reihenfolge. Eine belastbare Zeitschätzung wird nach dem Geometrieversuch und nach Sichtung der verfügbaren Referenzdaten möglich.

## 0 · Reale CAD-Projekte und fachliche Grundlagen

Die Integration verwendet die gespeicherten CAD-Projekte aus Core. Die folgenden Maße beschreiben ausschließlich mathematische Prüffälle für die Geometriefunktionen. Es werden keine Musterdateien angelegt.

| Fall | Geometrie | Erwartung |
|---|---|---|
| A · Standard | Zwei rechteckige Räume mit gemeinsamer Wand. Lichte Kontaktlänge 4,00 m, wirksame Höhe 2,50 m, keine Öffnung. | Ein Paar, 10,00 m² Trennfläche, vier Anschlussbereiche. |
| B · Geteilte Wand | Eine Seite aus A grenzt an zwei Räume. Kontaktlängen 2,40 m und 1,40 m, dazwischen 0,20 m Wandanschluss. | Zwei Fälle mit 6,00 und 3,50 m². Die verbleibenden 0,50 m² sind als Anschluss erkennbar. Keine Doppelzählung. |
| C · Tür | Fall A mit Tür 0,90 × 2,00 m innerhalb der Fläche. | 10,00 m² brutto, 1,80 m² Öffnung, 8,20 m² Restwand. Im ersten Rechenumfang bleibt der Fall offen. |
| D · Fehlerfall | Zwei Räume berühren sich nur an einer Ecke oder liegen in verschiedenen Gebäuden. | Kein gemeinsamer Wandabschnitt. |
| E · Umbau | Wand verschieben, Raum teilen, Teilnummern ändern und die CAD-Revision speichern. | Keine stillschweigende Übernahme der bisherigen Bestätigung. |

Für A zusätzlich einen unabhängigen, prüfbaren bauakustischen Referenzfall mit Aufbauten, Stoßstellenwerten, Wegen und Endergebnis beschaffen. Quellen, Anwendungsbereich und zulässige numerische Abweichungen vor der Implementierung festhalten. Die Geometriemaße allein reichen für diesen Rechentest nicht.

**Abnahme.** Grundriss und Solltabelle sind von Hand überprüfbar. Die fachliche Referenz ist unabhängig vom zu entwickelnden Dienst. Falls sie noch fehlt, können die Geometrie- und Speicherarbeiten fortgesetzt werden.

## 1 · Erstes durchgängiges Raumpaar

Die folgenden Arbeitspakete bilden den ersten Entwicklungsauftrag. Die Dateinamen neuer Komponenten sind Vorschläge.

| Reihenfolge | Ort | Arbeit |
|---|---|---|
| 1.1 | `vectoplan-schall` und [Compose](../docker-compose.yml) | Python-Dienst mit interner Erreichbarkeit, Gesundheitsprüfung und eigenem Docker-Build anlegen. Den heute lokalen Ordner bei der Auslieferung explizit mitführen. Ein separates Git-Repository ist eine eigene organisatorische Entscheidung. |
| 1.2 | [CAD-Adapter](../services/vectoplan-cad/static/cad/js/planning_host.js) und [Geometrie](../services/vectoplan-cad/static/cad/js/planning_geometry.js) | `buildingSnapshot()` ergänzen. Gemeinsame CAD-Funktionen nutzen, physische Höhen und Einheiten prüfen. Bestehende Datenformate für Statik und Energie beibehalten. |
| 1.3 | `vectoplan-schall/src/geometry` | Räume je Wandseite zuordnen, Abschnitte schneiden, Öffnungen und Anschlüsse auflösen. Für jeden Befund die betroffene Geometrie zurückgeben. |
| 1.4 | [App-Route](../services/vectoplan-app/routes/projects_api.py), [Planungsdienst](../services/vectoplan-app/services/planning.py) und [Brücke](../services/vectoplan-app/static/js/chat/planning-bridge.js) | `schall/acoustics` zulassen, Rechte und Modell prüfen, Vorschau abbrechbar machen. Die aktuelle Sonderbehandlung für `structure` in Brücke und [Workspace](../services/vectoplan-app/static/planning/workspace.js) berücksichtigen. |
| 1.5 | [Schallmodul](../services/vectoplan-schall/frontend/module.js) und [Generator](../scripts/sync_planning.py) | `mount`, Raumliste, Auswahl beider Raumseiten, Trennfläche, Legende und „Nur Geschoss“ umsetzen. Die alte Vergleichsfunktion bleibt erreichbar. Quellen und generierte Kopien zusammen ausliefern. |

**Abnahme.** Die Fälle A bis D funktionieren. Drehen und Verschieben des Gebäudes, ausgeblendete Geschosse sowie auseinandergezogene 3D-Ansichten verändern die berechneten Flächen nicht. Beim Verlassen von Schall verschwinden Fachmarkierungen. CAD-Daten, Kamera und Verlauf bleiben erhalten. Ohne verlässliche Geometrie erscheint ein begründeter Hinweis.

## 2 · Schallheft und Wiederzuordnung

- In der App `acoustic_books` mit eigener Versionsfolge pro Projekt anlegen. [Statikheft](../services/vectoplan-app/services/structural_book.py) als Vorlage für Zugriffsrechte, Versionen, Änderungsvermerke und die zweite Revisionsprüfung verwenden. Datenbankschema und Aktualisierung vorhandener Installationen testen.
- Nutzungseinheiten, Räume, Bauteilaufbauten, Anschlüsse und Prüfpositionen referenzieren. Ein gemeinsam genutzter Aufbau bleibt an einer Stelle änderbar. Abweichungen einzelner Fälle brauchen eine Begründung.
- Beim Wechsel des CAD-Stands alte und neue Zuordnungen nebeneinander anzeigen. Die Prüfposition behält ihre ID, wenn die Zuordnung bestätigt wird. Geteilte Fälle erhalten eigene IDs mit Verweis auf den Vorgänger.
- Frühere Werte aus `planning_inputs` als Belege anbieten. Nutzer ordnen sie ausdrücklich einer neuen Position zu. Ursprüngliche Eingaben erhalten.

**Abnahme.** Fall E zeigt betroffene Fälle. Ein zweiter Bearbeiter kann eine ältere Version nicht über die neuere schreiben. Leseberechtigte dürfen gespeicherte Fälle prüfen. Öffentliche Vorschauen und Demos erhalten keine Fachdaten. Ein abgebrochener Wechsel verliert keine Eingaben.

## 3 · Luftschall im Massivbau

1. Die Eingaben für Dd sowie Ff, Fd und Df je Anschluss mit Quelle und Gültigkeit modellieren. Die Berechnung der einzelnen Wege getrennt von ihrer Zusammenführung testen.
2. Auf das freigegebene Verfahren begrenzen. Ein fehlender Anschluss, eine ungeklärte Öffnung oder eine unpassende Kenngröße führt zu „offen“ mit direktem Sprung zur Eingabe.
3. Wegbeiträge, Prognose, Bewertungsregel und Reserve getrennt ausgeben. Ein Klick auf eine Zeile markiert die zugehörigen Objekte. Für die Ergebnisanzeige ausschließlich die passende Serverantwort verwenden.
4. Eine bekannte Referenz von einer zweiten fachkundigen Person gegenprüfen lassen. Bei einer Abweichung die Wege einzeln vergleichen. Eingabedaten und Verfahren bleiben versioniert.

**Isolierter Rechentest.** Bei einem synthetischen Direktweg von 60 dB und zwölf bereits gleichartig normierten Wegen von je 70 dB ergibt die energetische Zusammenführung rund 56,576 dB vor weiteren Bewertungsregeln. Der Test prüft die Summation. Der unabhängige Referenzfall prüft zusätzlich die Herleitung der Einzelwege. [Fachlicher Hintergrund zur Zusammenführung](https://www.ks-west.de/media/08_downloadcenter/planungshandbuch_auflage_8/planungshandbuch_kapitel_11_schallschutz_2025.pdf#page=23).

**Abnahme.** Der vollständige Fall stimmt innerhalb der zuvor vereinbarten Toleranzen mit der Referenz überein. Fehlende Werte verhindern eine positive Gesamtaussage. Das Heft unterscheidet belegte, berechnete und veraltete Werte.

## 4 · Mehrere Fälle und PDF-Entwurf

- Alle bestätigten Fälle desselben Stands prüfen. Fehlende Zuordnungen, nicht unterstützte Fälle und ungeprüfte Räume in der Übersicht mitzählen. Ein Geschossfilter verändert ausschließlich die Anzeige.
- Zwei Varianten einer Anschlussausbildung oder eines Aufbaus auf derselben Geometrie vergleichen. Für jede Variante neu rechnen. Bei Änderungen eines gemeinsamen Aufbaus alle betroffenen Paare markieren.
- PDF aus dem gespeicherten Stand erzeugen. Das Dokument enthält die untersuchten Bereiche, den Grundrissausschnitt mit Richtung, Quellen, Rechenschritte und offene Punkte. Entwurfsstatus sichtbar auf jeder Seite.
- In `vectoplan-schall/project_files.json` den Dokumenttyp für PDF unter `schall` registrieren. Die [bestehende Filecloud-Anbindung](PROJEKTDATEIEN.md) verwenden. Die App erteilt ein Projektticket ausschließlich beim berechtigten Export.

**Abnahme.** Bei abweichendem Stand wird der Export gestoppt. Eine geänderte Ausgabe desselben Hefts erzeugt eine Dokumentversion. Bei fehlender Ablagebestätigung meldet die Oberfläche den offenen Zustand. Abbruch, Doppelklick und verspätete Antworten erzeugen keine ungewollte Veröffentlichung.

## 5 · Pilotbetrieb und Freigabe

- Mindestens ein überschaubares Wohngebäude und ein Projekt mit mehreren Geschossen prüfen. Zeitbedarf, Datenmenge, Anzahl offener Fälle und Fehlzuordnungen erfassen. Grenzen für Anfragegröße und Rechenzeit anhand dieser Daten festlegen.
- Die Geometrie der freizugebenden Fälle mit dem gespeicherten CAD-Original serverseitig abgleichen. Herkunft, Regelstand und Vergleichsfälle dokumentieren. Jede unterstützte Konstruktionsart erhält eine eigene fachliche Freigabe.
- Mit einer Projektfreigabe einführen. Bei deaktivierter Funktion bleiben frühere Vergleiche und gespeicherte Heftstände zugänglich. Ein Ausfall des Schallservers darf CAD, Statik und Energie nicht blockieren.

**Abnahme.** Ein unabhängiger Prüfer kann eine Position anhand des gespeicherten Stands nachrechnen und im CAD wiederfinden. Die Ausgabe nennt ihren Geltungsbereich. Eine pauschale Gebäudefreigabe aus einzelnen erfolgreichen Paaren ist ausgeschlossen.

## Ausbau nach dem ersten belastbaren Anwendungsfall

| Priorität | Erweiterung | Zusätzliche Grundlage |
|---|---|---|
| 1 | Vertikaler Luftschall und danach Trittschall | Übereinanderliegende Räume, Deckenöffnungen, Bodenaufbau, Randanschlüsse und eigene Bewertungsrichtung. [DIN EN ISO 12354-2](https://www.dinmedia.de/de/norm/din-en-iso-12354-2/268285192) behandelt die Trittschalldämmung. |
| 2 | Mehrteilige Trennflächen, Türen und weitere Bauweisen | Eigene Bauteildaten, Anschlüsse und Referenzfälle, insbesondere für Holz- und Trockenbau. |
| 3 | Außenlärm und Fassaden | Raumweise Außenflächen, Fenster, Lüfter, Fassadenausrichtung und belastbare Außenlärmdaten. Mit Energie gemeinsam nutzbare Geometrie aus CAD beziehen. |
| 4 | Gebäudetechnik und Raumakustik | Eigene Schallquellen, Betriebszustände und Übertragungsmodelle. Die Nachhallzeit im Raum getrennt von der Übertragung zwischen Räumen betrachten. |

## Kontrollen bei jeder Auslieferung

Die App-, CAD-, Statik- und Energie-Tests bleiben als gemeinsame Regression erhalten. Hinzu kommen Schalltests für Geometrie, Berechnung, Rechte, Versionswechsel, Ansichten und PDF. Die Generatoren für Planung, Projektdateien und Aktivität mit `--check` prüfen. Im Browser ein freigegebenes Projekt mit Schreib- und Leserechten durchspielen. Dabei auch einen langsamen Dienst, einen Fachwechsel während der Vorschau und einen geänderten Core-Stand prüfen.
