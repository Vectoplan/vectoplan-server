# Gemeinsamer Planungsbereich

Die App öffnet den Planungsbereich für angemeldete, dauerhafte Projektmitglieder eines konfigurierten Projekts. CAD, Statik, Energie und Schall teilen ein Modellfenster. Geschoss, Auswahl, Kamera, CAD-Verlauf und lokale Entwürfe bleiben im selben CAD-Prozess im Browser. Die separate 3D-Welt behält ihren eigenen geladenen Editor.

## Zuständigkeiten

| Aufgabe | Maßgebliche Dateien relativ zu services |
| --- | --- |
| Kopfzeile, Ansichtswechsel, Objektliste, Eigenschaften und Skalierung | `vectoplan-app/static/planning/studio.html`, `base.css`, `workspace.css` |
| Fachwerkzeuge platzieren, Felder, Status, Druck und Eingabezustand | `vectoplan-app/static/planning/workspace.js` |
| Projektwechsel und Kommunikation mit dem CAD-Fenster | `vectoplan-app/static/js/chat/main.js`, `planning-bridge.js` |
| Freigaben, Standvergleich, Daten und Aufrufe der Fachdienste | `vectoplan-app/routes/projects_api.py`, `services/planning.py`, `models/planning.py` |
| Befehle und Geometrie des CAD | `vectoplan-cad/templates/cad/commands.html`, `static/cad/js/studio.js`, `planning_host.js`, `studio_view.js` |
| Felddefinitionen, Fachbezeichnungen, Eingabe- und Ergebnisregeln | `vectoplan-{cad,statik,energie,schall}/frontend/module.js` |
| Modellkennung mit CAD-Revision, Welt, Koordinatenrahmen und Importen | `vectoplan-core/routes/construction.py` |
| Statik, Prüfprotokoll, PDF und SAF | `vectoplan-statik/routes/statik.py`, `src/projects/planning.py`, `src/reports/planning.py`, `src/reports/renderer.py` |
| Schall, CAD-Auszug, Luftschall und PDF | `vectoplan-app/services/acoustic_book.py`, `vectoplan-schall/frontend/sound-view.js`, `vectoplan-schall/src` |
| Energieansichten im Editor-Modellfenster | `vectoplan-energie/frontend/energy-view.js`, `energy-model.js`, `energy-view.css` |
| Aufbauten und Projektversionen | `vectoplan-library/frontend/assembly-editor.js`, `assembly-bindings.js`, `src/library/services/assemblies.py`, `routes/library_definition_routes.py`, `vectoplan-app/services/assemblies.py` |
| U-Wert und Schichtwiderstände | `vectoplan-energie/routes/energie.py`, `src/calculations/envelope.py` |

### Gemeinsames Design ändern

Im Verzeichnis `vectoplan-server` die App-Quellen oder das betreffende Fachmodul bearbeiten. Danach den gemeinsamen Stand erzeugen und prüfen.

```powershell
py -3.12 -B scripts/sync_planning.py
py -3.12 -B scripts/sync_planning.py --check
node --test services/vectoplan-app/tests/planning_bridge.test.cjs
node --test services/vectoplan-energie/tests/energy_view.test.mjs
```

Der Generator bündelt die Dateien für den isolierten Docker-Build des CAD und erzeugt eine inhaltsabhängige Versionskennung. Die Kopien unter `vectoplan-cad/static/planning`, `templates/cad/studio.html` und `templates/cad/planning_assets.html` werden mit ausgeliefert. Direkt dort gemachte Änderungen würden beim nächsten Generieren überschrieben. Nach Änderungen an der Oberfläche das CAD-Image neu bauen. Änderungen an App-Routen, Projektsteuerung oder Fachservern erfordern zusätzlich das betreffende Image. In den getrennten Git-Repositories die Quellen und generierten Dateien gemeinsam ausliefern.

Ein Modul der Version 1 liefert eine feste Kennung, Reiter, Vorschlagswerte, Feldgruppen und eine Ergebnisdarstellung. Das Modul darf keine fremden Fenster, Zugangsdaten oder Service-URLs anfordern. Neue Bereiche müssen in der App-Navigation, der für den Browser zugelassenen Modulliste, der serverseitigen Freigabe und dem Generator registriert werden. Die App rendert Fachtexte als Text. Zugriff auf das CAD erfolgt über die Funktionen des Adapters.

## Bauteilaufbauten

In CAD, Statik, Energie und Schall öffnet **Aufbauten** die Projektbibliothek. Bei schmaler Ansicht trägt die Schaltfläche nur das Schichtsymbol.

1. Gebäude und Bauteiltyp wählen. Die Liste zeigt die Zahl der zuordenbaren Bauteile und die aktuell verwendete CAD-Version des Aufbaus. Eine Zuordnung gilt für die passenden Geschosse des gewählten Gebäudes oder aller Gebäude.
2. Wandsystem wählen oder Schichten erfassen. Bei Wänden von innen nach außen arbeiten, bei Decken von oben nach unten. Der Bodenaufbau steht vor dem Rohbau. Die Schichtdicken müssen die beiden CAD-Maße getrennt treffen. Perimeterdämmung aus dem Fundament bleibt separat.
3. Eigene Kennwerte mit Quelle eintragen. Das Feld **Wichte** erwartet kN/m³, die Rohdichte kg/m³. Eine Rohdichteklasse ersetzt keinen dieser Werte. Bei einem Wandsystem die Bedingungen zu Füllung und Putz beachten.
   Für POROTON S9 mit 365 mm erscheint **Schallübertragung · Anschlussdetails**. Der Dienst unterscheidet den Anschluss einer S-Pz 240 mit 245 mm Einbindung, den stumpfen Anschluss und die 200-mm-Stahlbetondecke. Der stumpfe Anschluss der T1,2 mit 115 mm erfordert einen Prüfbericht. Ein Prüfwertsatz gilt für beide Übertragungsrichtungen und alle geometrisch passenden Anschlüsse dieser Aufbauversion. K Ff und den gemeinsamen Wert K Fd = K Df nur bei belegter Symmetrie eintragen. Dokument, Ausführung und Geltung angeben und vor dem Speichern bestätigen.
4. **Version speichern** schreibt eine unveränderliche Revision in die Library. **Als Variante** beginnt eine eigene Versionsfolge. Bei konkurrierenden Änderungen weist die Library den älteren Bearbeitungsstand zurück.
5. **In CAD übernehmen** schreibt die gewählte Version mit ihren Kennwerten in den regulären CAD-Verlauf. **Zuordnung lösen** entfernt diese Verknüpfung im gewählten Bereich. Beide Änderungen durchlaufen den CAD-Abgleich mit Core. Eine neue Library-Version ändert bisherige CAD-Stände erst nach erneuter Übernahme.

Der Abgleich unterstützt Wände, Bodenplatten, Geschoss- und Abschlussdecken automatisch geplanter Gebäude. Freie Körper und Dächer werden hier nicht zugeordnet. Die Typkennung umfasst Funktion, Materialfamilie, Tragfunktion, Rohbaudicke und Bodenaufbauhöhe. Die Zuordnung wird bei jeder Modelländerung erneut gegen diese Merkmale geprüft. Eigene CAD-Schichtlisten und lokale Akustiksysteme haben Vorrang.

| Bereich | Verarbeitung |
| --- | --- |
| Statik | Im CAD-Lastmodus mit automatischer Ziegelauswahl gelten bei passendem Produktstand Wichte, Rohdichteklasse und charakteristische Mauerwerksdruckfestigkeit der Library. E folgt dem Kurzzeitansatz oder der eigenen Vorgabe. Bei unbekannten Aufbauten bleibt die Druckprüfung offen. Für Ausbau G zählen vollständige Schichtgewichte. |
| Energie | Die Schichtfolge liefert Widerstände und bei vollständiger Wärmeleitfähigkeit den U-Wert. Die Übernahme in die Bilanz folgt der vorhandenen CAD-Verknüpfung für Ist und Soll. |
| Schall | Die Berechnung ermittelt T- und Kreuzstöße anhand der beiden Raumgrenzen und der Wandfortsetzung. Die Schallwege zeigen je Anschluss Form und Einschränkungen. Die Rechenblätter trennen die geometrische Zuordnung von den tatsächlich ansetzbaren Kij-Werten. |

Für Bodenplatten und Geschossdecken öffnet **Aus CAD-Höhe aufbauen** einen bearbeitbaren Vorschlag. Die Resthöhe nach Belag, Estrich und Trittschalldämmung ergibt die Ausgleichsschicht. Der Vorschlag setzt hierfür 20–150 mm an. Außerhalb dieses Bereichs bleibt die Schichtfolge frei zu erfassen. Der Schallbericht zeigt den Vorschlag als Vergleich. Für die Berechnung zählt die übernommene Version oder eine belegte Projektvorgabe. Beim schwimmenden Aufbau muss genau eine durchgehende Dämmlage als Feder wirken. Die Perimeterdämmung unter der Bodenplatte kommt einmalig aus dem CAD-Fundament. Ihre Wärmeleitfähigkeit ist als Planungsansatz gekennzeichnet.

Die Datei `vectoplan-library/src/library/definitions/data/assembly_design.v1.json` enthält die Festigkeiten und den Bodenaufbau. Änderungen benötigen einen neuen Revisionsstand und `python scripts/sync_planning.py`. Der Abgleich erzeugt auch den Produktkatalog für den Statikserver und den Bodenvergleich für Schall. Die Statik prüft Produktkennung, Revision, Funktion, Dicke, Familie und Wichte. Bestehende Zuordnungen ohne passende Revision müssen nach Prüfung neu versioniert und in CAD übernommen werden. [Ergebnisse und Grenzen der Projektprüfung](BAUTEILAUFBAUTEN-PRUEFUNG.md)

Die App prüft Projektzugriff und Schreibrecht für `assemblylist` und `assemblysave`. Die Library speichert die Versionen in `project_assemblies` ab Migration `75b1e4d905fc`. Der gemeinsame Browsercode wird über `scripts/sync_planning.py` verteilt. Der CAD-Adapter und der serverseitige Schallauszug verwenden dieselbe Zuordnungslogik. Änderungen daran benötigen einen neuen CAD- und Schall-Build.

## Daten und Grenzen

1. Die App bezieht die geprüfte CAD-Adresse über den bestehenden Embed-Endpunkt. Ein Antwortkanal ist nur für das aktuelle Fenster, dessen Ursprung, das aktuelle Projekt und das aktive Fach vorgesehen.
2. Core liefert mit `GET /api/v1/projects/by-app/<id>/quantities?revision=1` über die interne Schnittstelle den Modellstand. Der Wechsel zwischen zwei Ansichten desselben Gebäudes ändert die Kennung nicht. Bei einer geänderten Projektion fragt die App den gemeinsamen Stand erneut ab.
3. `planning_inputs` speichert pro Projekt, Fach und Position jeweils den letzten Satz von Eingaben, die Versionsnummer, die Modellkennung, den Bearbeiter, den Zeitpunkt und bei Statik eine begrenzte Konturskizze. Die Position besteht aus Objektkennung, Geschoss und Teilkennung. Versionskonflikte ergeben HTTP 409. Bei Modelländerungen müssen Zuordnung und Annahmen neu geprüft werden. Historische Ausgabedateien verwaltet Filecloud.
4. Bearbeitung und Export erfordern Schreibrechte. Betrachter können gespeicherte Eingaben einsehen und nachrechnen. Öffentliche Vorschauen und Demo-Zugänge erhalten keine Fachdaten. Die Fachansicht sperrt die CAD-Werkzeuge. Nur eine ausdrücklich bestätigte, geometrisch eindeutige Plattendicke darf in ein unverformtes, eigenständiges CAD-Deckenobjekt übernommen werden. Dann gelten CAD-Verlauf, Entwurfssicherung und die bestehende Core-Versionsprüfung.
5. Die Fachwerte werden ausdrücklich gespeichert. Berechnungsergebnisse sind vorübergehend. **Alle prüfen** berechnet die bestätigten gespeicherten Statikpositionen des aktuellen Stands neu. Nicht zugeordnete, unsichtbare und ungeprüfte Bauteile dürfen aus ihrer Farbe nicht als ausreichend abgeleitet werden. Geänderte Geometrie, Material und Lasten erfordern eine erneute Berechnung.
6. **PDF** erzeugt die aktuelle Position, **Positionen-PDF** fasst bis zu 24 bestätigte, gespeicherte Positionen desselben Modellstands nach Geschoss und Bezeichnung mit PDF-Lesezeichen zusammen. Die Bestätigung zeigt ausgelassene ältere und unbestätigte Positionen. Skizzen stammen aus sichtbaren Konturen beim Speichern. Bei fehlender Kontur entfällt der Grundriss. **SAF** exportiert ein Einzelmodell. Der Browser meldet gesondert, wenn die Projektablage den Export nicht bestätigt hat.

### Abgedeckte Fachfunktionen

- Statik verwendet das ausdrücklich festgelegte Ersatzsystem. Holz-Einfeldträger unterstützen die vorhandenen Einzelprüfungen für Biegung, Schub und Verformung unter Gleichlasten. Die vierseitig gelenkig gelagerte Rechteckplatte liefert Schnittgrößen und Verformung. Bewehrung und Tragfähigkeit bleiben offen. Eigengewicht wird separat angesetzt. Die weiteren ständigen Lasten und Nutzlasten sind vom Bearbeiter zu bestätigen. Lastpfeile sind schematisch. Es gibt keine automatische Lastweiterleitung für das Gesamtgebäude. Jede Ausgabe bedarf fachlicher Prüfung.
- Energie startet im Reiter **3D-Modell**. **Gebäudehülle** zeigt die U-Werte der aktuellen Positionen. Vollständige Schichten aktualisieren die Vorschau sofort. Der Energiedienst prüft die gewählte Position automatisch. Die Legende erlaubt eine abschaltbare Beispielfärbung für fehlende Werte. Beispielwerte werden nie als Projektdaten gespeichert. Unvollständige oder veraltete Eingaben bleiben grau. Die Berechnung umfasst bis zu drei homogene Schichten je Bauteil. Eine Gebäudebilanz ist nicht enthalten.
- **Räume** ordnet die CAD-Konturen nach Bezeichnung und Nutzung ein. **Leitungen** zeigt ein aus den Räumen abgeleitetes Schema mit transparenter Gebäudehülle. **Nur Leitungen** trennt die Geschosse für den Überblick. Die Vorschau berücksichtigt vorhandene Angaben zur Fußbodenheizung. Fehlen diese, nimmt sie beheizte Flächen außer Verkehrs- und Nebenräumen an. Die Verläufe sind keine hydraulische Auslegung. **Nur Geschoss** beschränkt die Darstellung auf das aktive Geschoss. Tab 2 und Tab 3 sind Platzhalter.
- [Schall](../services/vectoplan-schall/README.md) ermittelt benachbarte Räume im bestätigten CAD-Modell und berechnet bei belegten Eingaben den horizontalen Luftschall für einfache Massivbauanschlüsse. Änderungen lösen eine erneute Vorschau aus. Das versionierte Schallheft und der frühere Belegvergleich bleiben getrennt.
- Die alte Statik-Referenzoberfläche ist gezielt über `/statik?referenz=1` erreichbar. Der reguläre Start lädt kein Referenzprojekt. Für eine Diagnose kann die App mit `?planning=legacy` auf die bisherigen getrennten Ansichten zurückgestellt werden. Deren Beispieldaten sind keine Projektberechnung.

## Technische Abnahme

In jedem betroffenen Dienst die Python-Tests im jeweiligen Dienstverzeichnis mit dessen Abhängigkeiten ausführen. Für CAD und App zusätzlich die Node-Tests unter `tests` ausführen. Vor der Auslieferung die Prüfungen `sync_planning.py --check`, `sync_project_files.py --check`, `sync_activity.py --check` und die CAD-Prüfungen für Projektmodell und Editor-Viewport ausführen.

Im Browser ein konfiguriertes Projekt öffnen, Bauteil auswählen und zwischen CAD, Statik, Energie und Schall wechseln. Geschoss und Auswahl müssen erhalten bleiben. Die Gegenprobe mit einem Betrachter, ein zweiter Bearbeiter mit älterem Stand, ein Wechsel bei ungesicherten Fachwerten und eine neue CAD-Revision decken die wesentlichen Konfliktfälle ab. Abschließend PDF, Sammelbericht und SAF auf Projektbezug, Positionen, Rechenstand und Ablage kontrollieren.
