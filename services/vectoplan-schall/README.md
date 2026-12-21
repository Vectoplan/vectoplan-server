# Vectoplan Schall im gemeinsamen CAD

## Automatik ab Schall 2.7

Schall wertet den gespeicherten CAD-Stand mit dem Akustikkatalog und dem zum Projekt gehörenden Statikheft aus. Die Übersicht trennt den aktiven Prüfumfang, offene Bedarfsentscheidungen und begründete Ausschlüsse. Ein Teilweg liefert keine Erfüllungsaussage. Alle Eingaben bleiben im Kapitel „Variablen“.

1. Die Konturprüfung ordnet Wandfortsetzungen vor der Suche nach offenen Flanken zu. Bei mehreren Abschnitten bleiben die einzelnen Nettoflächen erhalten. Die Abschlussdecke kommt aus der letzten CAD-Geschosshöhe.
2. CAD kann ein Wandsystem über `acoustic_material_ref` oder über `options.acousticSystems` nach Rolle und Dicke (Schlüssel aus Rolle, Unterstrich und Millimetern) zuordnen. Die Eingabe in Schall bindet ein Produkt je Aufbau. Nur eindeutige SPZ-Kandidaten für Wohnungs- und Treppenraumwände gehen ohne Auswahl als Vorschlag in die Vorberechnung ein. Generische Ziegel erhalten keinen pauschalen Dämmwert.
3. Die Berechnung verwendet für geeignete symmetrische, starre Massivanschlüsse das Massenverhältnis, die Kopplungslänge und die beteiligten Flächen. Grundlagen sind DIN 4109-32 Abschnitt 5.2.4.1 und DIN 4109-2 Gleichung 17. Fehlende Wege, Öffnungen und Sonderstöße verhindern den automatischen Gesamtwert. Entkopplungen, Stumpfstöße, Vorsatzschalen und Hochlochziegel mit besonderen Stoßstellendaten erfordern eigene Belege.
4. Der Senderboden folgt der Richtung. Die Estrichprognose nach DIN 4109-34 Gl. 3 gilt für geeigneten schwimmenden Zement- oder Calciumsulfatestrich mit 60 bis 160 kg/m² und 6 bis 50 MN/m³. CAD-Schichten verwenden `acoustic_role` mit `cement_screed`, `calcium_sulphate_screed` oder `impact`, Dicke, Rohdichte und `dynamic_stiffness_mn_m3` oder die konkrete Dämmstoffreferenz. Bei Sonderaufbauten ΔLw belegen.
5. Für K müssen die massiven Flanken, deren Massen und die Unterdecke bekannt sein. Für den Vorschlag zum Wandtragwerk müssen Statikheft, CAD-Revision, Wand-IDs und Dicken übereinstimmen. Bei gemischtem Tragwerk, Entkopplung oder fehlender Beurteilung bleibt die manuelle Fachprüfung erforderlich.
6. „Bedarf klären“ bezeichnet mögliche Sonder- und Vertragsfälle. Diese bleiben in den Tabellen und im Eingaberegister erhalten. „Innerhalb der Wohnungen“ aktiviert die wohnungsinternen Prüfungen. Belastbare Fachentscheidungen sind separat zu dokumentieren.
7. Türfunktion und Öffnungen stammen aus CAD. Produktbereiche, Prüfwerte, Anschlussarten und Betriebsdaten ersetzen keine Einbauwerte oder Pegel im Empfangsraum. Einheitliche, belegte Tür- und Fensterwerte lassen sich projektweit angeben.
8. CAD, Library und gespeicherte Statikversion lösen die Aktualisierung aus. Schall behält den letzten erfolgreichen Stand in Slot 0 bis zum erfolgreichen Abschluss. Versionsarchive bleiben unverändert. Identische Raum- und Typbindungen werden anhand ihrer Prüfsummen übernommen. Ältere Hefte ohne passende Prüfsumme müssen einmal überprüft werden.

Schall übernimmt das gespeicherte CAD-Modell aus Core und führt ein projektbezogenes Prüfregister. **Alle Ergebnisse sind Vorberechnungen.** Der [Anforderungskatalog](../../docs/SCHALL_DIN_ANFORDERUNGEN.md) enthält Quellen, Anwendungsgrenzen und noch benötigte Unterlagen.

## Einstieg im realen Projekt

**3D-Modell** startet in **Schallwege** mit allen Gebäuden und Geschossen. Die transparente CAD-Hülle, die Wohnungstrennwände und die Treppenraumwände bleiben als Orientierung stehen. Der Pfeil zeigt den gewählten Weg schematisch. Die Raumzuordnung und das Vorliegen eines vollständigen rechnerischen Nachweises werden getrennt angezeigt. Die Symbolleiste wechselt zwischen Schallwegen, Räumen, Trennflächen, Decken und Prüfstatus. **Nur Geschoss** isoliert die aktive Ebene und blendet auch verknüpfte Dächer aus. Bei Decken zeigt **Nur Raumpaar** die beiden beteiligten Räume mit der Trenndecke. **Berechnungen** zeigt ein durchgehendes Heft mit mitlaufenden Lesezeichen. Nur das erste Blatt **Variablen** enthält Eingaben. Die übrigen Kapitel zeigen Formeln und Erläuterungen über den Ergebnistabellen. Wiederkehrende Hinweise stehen einmal je Kürzel unter der Tabelle. Identische offene Aufgaben für Treppen und Anlagen werden geschossübergreifend zusammengefasst. Ein abweichender Eintrag erhält wieder eine eigene Zeile. Bei einer Berechnung markiert die Ansicht die aktualisierten Ergebnisse und kehrt anschließend zur Eingabe zurück. Scrollen und weitere Eingaben beenden die automatische Führung. Archiv, Projekt-QS und weitere Fälle sind über die Eigenschaften des Variablenblatts erreichbar.

1. **Schall → Berechnungen → Variablen** öffnen. Bauweise, Nutzung und Baustoffe stammen aus dem gespeicherten CAD-Modell und der Library. Bei ausschließlich als Wohngebäude definierten Baukörpern mit mehreren CAD-Einheiten pro Grundriss wird der Gebäudefall vorgeschlagen. Das Regelprofil, der Verfahrensstichtag und die vertraglichen Ziele bleiben Projektentscheidungen.
2. **Raumnutzung** zeigt die aus eindeutigen CAD-Namen zugeordneten Funktionen. Der gemeinsame Flur ist von der wohnungsinternen Erschließung getrennt. „Küche“ wird als Arbeitsküche, „Wohnen / Küche“ als Wohnküche und „Kind“ als Schlafnutzung angesetzt. Die Zuordnungen je Geschoss können im Projektprofil gemeinsam bestätigt werden. Unbekannte Nutzungen bleiben offen. Abweichungen im CAD korrigieren.
3. **Variablen → Produkte aus der Library** enthält passende Systeme je CAD-Aufbau. Fehlende Ausführungsbedingungen, Schichtaufbauten und Anschlussbelege einmal je passendem Typ prüfen. Vorhandene Einzelbelege bleiben erhalten. Unter **Ergänzende Fachbelege** lassen sich für eine ausgewählte Position zusätzliche, nicht aus dem Modell bestimmbare Werte dokumentieren. Weitere Betriebszustände und Immissionsorte bleiben getrennte Fälle.
4. **Prüfstatus** zeigt die Plausibilität der Räume, Wand- und Deckenkontakte unabhängig von den Schallschutzzielen. Geprüft werden Maße, Flächenbilanzen, Raum- und Einheitenbezug, Überdeckung, Materialbezug und Sonderfälle wie Reststücke unter 50 mm. Versätze oder offene Flanken können die vereinfachte Berechnung ausschließen, obwohl die Geometrie plausibel ist. Der Prüfbericht benennt die betroffenen Positionen. Eine plausible Geometrie ist keine fachliche Freigabe.
5. Die Ausgabe enthält das vollständige Register mit beiden Deckenrichtungen. Die separat gespeicherten älteren Einzelbelege sind im Kapitel **Belegvergleich** einsehbar. Sie gehören nicht zum versionierten Rechenstand der PDF.

## Positionsplan

**Berechnungen → Luftschall · Wände** öffnet einen Plan je Gebäude und Geschoss. Die Ausrichtung folgt den Außenwandachsen. Die beiden Maßlinien beziehen sich auf das Achsmaß. Die CAD-Koordinaten und die Berechnungsgeometrie bleiben unverändert.

- Die Wandnummer, die Kontaktlinie oder die Position in der Tabelle wählen. Ein weiterer Klick auf dieselbe Wandnummer wechselt zum nächsten Abschnitt. Grundriss und Schrägbild zeigen das gewählte Raumpaar, die Trennfläche und die Übertragungsrichtung.
- Die Seitenleiste wechselt das Geschoss. Bei Geschossdecken wechselt ein Klick auf den Sender in der Tabelle die räumliche Darstellung des jeweiligen Kontakts und seiner Richtung.
- Raumstempel zeigen Einheit und Raumname. Falls der Name nicht in die Kontur passt, wird eine Kurzkennung mit Legende verwendet. Die PDF setzt für jedes Gebäude und Geschoss einen eigenen Positionsplan mit Schrägbild und den zugehörigen Tabellen. Das Schrägbild bevorzugt berechnete Wandabschnitte, dann Kontakte zwischen Einheiten und schließlich die größte Nettofläche. Die Tabellen erfassen alle Abschnitte. Die Hinweise W-H sind geschossübergreifend nummeriert.

## Treppenraum und Geschossdecken

Unter **Trennflächen** erscheinen die SPZ-Abschnitte zwischen Wohnungen und Gemeinschaftsflächen. Die Geometrie verwendet die CAD-Raumkonturen, die geschossbezogenen Wohnungskennungen, Gemeinschaftsflure und den Treppenumriss des Kerns ohne Aufzugsschacht. Der Treppenraumquerschnitt je Geschoss dient der horizontalen Zuordnung. Der offene Treppenraum erhält keine fiktiven Geschossdecken. Wohnungseingangstüren haben eine eigene Prüfung.

**Decken** zeigt je Kontakt die Schnittfläche beider Räume mit der tatsächlichen Decke einschließlich Aussparungen. Die beiden Richtungen besitzen unabhängige Eingaben, Quellen und Ergebnisse. Luftschall wird über die je Richtung belegten Wege berechnet. Beim Trittschall im Massivbau gilt für die direkte Übertragung nach unten die Flankenkorrektur K. Aufwärts ist der angeregte Boden im unteren Raum mit der Lagekorrektur KT maßgebend. Grundlage sind [DIN 4109-2:2018-01, Abschnitte 4.3.2.1.1 und 4.3.2.1.2](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=28). Vor einer Bewertung sind Tragwerk, Aufbau, Anschlussbedingungen und Nutzung zu bestätigen. Bei einer Maisonette die geschossübergreifende Zuordnung gesondert prüfen.

## Baustoffe und Aufbauten

Der App-Dienst ruft über `VECTOPLAN_LIBRARY_INTERNAL_URL` den Katalog `/api/v1/vplib/definitions/acoustic-materials` ab. Dichteangaben aus konkreten CAD-Materialreferenzen und Schichten liefern Planungswerte. Rohdichteklasse, homogene Rohdichte und flächenbezogene Masse sind getrennte Größen.

Bei einer SPZ-Schraffur bleibt der Hersteller offen. Unter **Variablen** bietet die Library passende Dicken aus dem [Datenblatt S-Pz](https://www.schlagmann.de/media/upload/service/datenblaetter/Schallschutz/S-Pz.pdf) an. Für nicht tragende Installationswände gibt es eine gesonderte [Pz-I-Variante](https://www.schlagmann.de/media/upload/service/datenblaetter/Schallschutz/Pz-I.pdf). Ein Produkt darf nur bei übereinstimmendem Aufbau einschließlich Füllung und Putz übernommen werden. Rw beschreibt den Direktweg. Für R′w bleiben Raumbezug, Flanken und Anschlüsse erforderlich.

Die Zuordnung der Materialfamilien liegt in der versionierten Library. Eine generische Schraffur liefert höchstens einen Planungsansatz. Für homogene Betonrohbauteile wird aus der flächenbezogenen Masse Rw ermittelt, bei Platten zusätzlich der äquivalente Rohdeckenpegel. Verfahren und Massenbereiche siehe [Baulicher Schallschutz nach DIN 4109](https://www.wienerberger.de/content/dam/wienerberger/germany/marketing/documents-magazines/instructions-guidelines/wall/DE_MKT_DOC_POR_Baulicher_Schallschutz.pdf). Die Bodenplatte übernimmt die Dicke aus der CAD-Gründungsgeometrie. Auflagen, Flanken und Anschlüsse sind eigene Beiträge. Planungswerte allein lösen keine positive Bewertung aus.

## Aktualisierung und Speicherung

- Die App liest nach Projekt- und Rechteprüfung die Modellkennung aus Core. Beim Öffnen enthält die Antwort bereits das zuletzt vollständig gespeicherte Ergebnis. Beim bestätigten CAD-Wechsel bleibt der vorherige Stand sichtbar, die alte Bewertung ist gesperrt. Die 3D-Überlagerung erscheint nur bei passender Revision.
- Der Hintergrundprozess `services.acoustic_refresh` prüft auch bei geschlossener Ansicht die aktiven realen Projekte. Zwischen zwei Durchläufen liegen 20 Sekunden. Rechenzeit und Verbindungsaufbau kommen hinzu. Er vergleicht Modell, Heftversion, Rechenversion und die Kennung der Library-Daten. Änderungen am Produktkatalog erfordern eine erneute fachliche Bestätigung der Produktzuordnung. Keine Bearbeitung des CAD-Modells, des Hefts oder der Filecloud durch diesen Prozess.
- Die App hält in `acoustic_results` pro Projekt einen laufenden Ergebnisstand in Slot 0. Der vollständige komprimierte Datensatz enthält Geometrie, Register, Ergebnisse und Quellenbezüge. Erst eine vollständige erfolgreiche Antwort zum erneut geprüften Modell und zur aktuellen Heftversion ersetzt den bisherigen Stand. Projektzeilensperre und Versionskontrolle schützen vor verspäteten Antworten. Ein Ausfall lässt den alten Stand bestehen. Beim nächsten Durchlauf erfolgt ein neuer Versuch.
- Änderungen an Fachwerten starten eine Vorschau und nach einer Eingabepause die automatische Speicherung. Eine weitere Speicheraktion ist nicht erforderlich. Die App speichert je Heftversion in `acoustic_books` CAD-Eingang, Geometriekennung, Fachwerte, Bearbeiter und Zeitpunkt. Der gleich nummerierte positive Slot enthält das eingefrorene Ergebnis. **Archiv** dient der Einsicht. Fehler und Versionskonflikte werden angezeigt. Vor dem Neuladen ungesicherte Eingaben prüfen.
- **PDF ausgeben** in der Seitenleiste der Berechnungen erzeugt aus der gespeicherten Version den Entwurf und übergibt ihn per Projektticket an Filecloud. Modell, Version, Verfahren und Geometrie müssen passen. Wenn ein neues CAD-Modell oder ein früheres Heft noch keinen zugehörigen Ergebnisstand hat, sichert die App diesen vor dem Export automatisch. Ein nicht bestätigter Ablagestatus wird angezeigt.
- Bei neuen Abmessungen rechnet der Dienst mit erkennbar zuordenbaren Fachwerten vorläufig weiter. Neue CAD-Stände verlangen erneute Bestätigung. CAD-Teilkennungen können nach Neusortierungen oder Teilungen eine andere Bedeutung erhalten. Verwaiste Eingaben und Archiv kontrollieren. Bei neuen Typen keine automatische Übernahme von Fachwerten allein anhand von Materialnamen.

## Umfang der acht Etappen

| Bereich | Rechenstand und Grenzen |
|---|---|
| 1 · Prüfbedarf | CAD-Räume, wirksame Kontaktlänge, Brutto-, Öffnungs- und Nettoflächen, beide Richtungen und zusammengehörige Wandabschnitte. Toleranz der Zuordnung 3 mm, Mindestkante 25 mm. Abschnitte unter 50 mm verlangen eine Anschlussprüfung. |
| 2 · Aufbau | CAD-Schichten, Wand- und Plattentypen sowie projektgebundene Belege. Homogene Masse aus Dicke und bestätigter Dichte ist ein Hinweis. Kennwerte und Stoßstellendämmung erfordern Nachweise. Keine automatische Ableitung akustischer Daten aus thermischen Eigenschaften. |
| 3 · Luftschall | Einfache geschlossene, einschalige Massivwand mit vier erkannten Anschlüssen. Dd, je Ff, Fd und Df sowie zusätzliche belegte Wege werden energetisch summiert. Unter 10 m² Umrechnung in Dn,w vor dem Vergleich. Die übrige Polygonform allein sperrt den Fall nicht. Die unabhängige Gegenrechnung am realen Aufbau steht aus. |
| 4 · Geschosskontakte | Schnitt der benachbarten Raumkonturen im selben Baukörper mit der tatsächlichen Deckenfläche. Direktes massives Deckenmodell mit belegtem Rohdeckenpegel, anrechenbarer Minderung und Korrektur. Luftschall über belegte Wege. Treppen, Podeste, Außenflächen und Nebenrichtungen erfordern eine separate Pegelprognose. Versätze und Durchbrüche bleiben Sonderfälle. |
| 5 · Zugänge und Sonderbauteile | Tür und Wand getrennt, direktes Mischmaß als Zusatzinformation. Mehrteilige, leichte und mehrschalige Konstruktionen sind mit extern belegten gleich bezogenen Wegen auswertbar. Kein eigenständiger Produkt- oder Anschlussrechner für diese Bauweisen. Ecknähe bis 600 mm kennzeichnet nur mögliche diagonale Verbindungen. |
| 6 · Außenlärm | Orientierung im allgemeinen Wohngebiet getrennt von der Raumhülle. Fertiger Gesamtpegel oder eine Straßenquelle. Gemeinsame Einbauwerte je Flächenart, Lüfter und Nebenwege mit Flächenkorrektur. Oberer Abschluss als horizontale Fläche kontrollieren. Externe Gutachten bei mehreren Quellen, unterschiedlicher Ausrichtung oder komplexem Dach erforderlich. |
| 7 · Haustechnik | Raumbezogene Betriebs- und Messwerte, Teilabnahme, Entkopplungen und Messbericht. Über **Projekt-QS abrufen** ist ein bestehender QS-Stand verknüpfbar. Der gespeicherte Verweis ist eine Momentaufnahme. Freigabe und Mängelverwaltung verbleiben in der QS. |
| 8 · Hörsamkeit | Oktavwerte von 125 bis 4.000 Hz, Raumvolumen, Oberflächen, Objekte, Luftdämpfung und Belegung. A-Gruppen mit Nachhallzeit und Modellwarnungen, B-Gruppen mit A/V-Empfehlungen ohne Personen. Die erkannte Öffnungsfläche wird automatisch verwendet. Abweichungen begründen und Absorptionsspektren fachlich ergänzen. Keine automatische Anwendung auf Wohnräume. |

Die Geometrie stammt aus automatischen CAD-Grundrissen. Freie Körper und mehrdeutige Zuordnungen erfordern gesonderte Bearbeitung. Eine vollständige bauakustische Prüfung und die Freigabe durch die zuständige Fachperson bleiben erforderlich.

## Betrieb und Prüfung

Der interne Dienst hat keinen öffentlichen Port. Die Jany-Laufzeit setzt den gemeinsamen Dienstschlüssel für App und Schall. Bei separatem Compose-Betrieb `VECTOPLAN_SCHALL_KEY` sicher für beide Dienste konfigurieren. Die Bereitschaftsprüfung `/health/ready` verlangt den Schlüssel und prüft das Laden der CAD-Bibliotheken. Der Build benötigt den zusätzlichen Kontext `cad_source` aus der Compose-Datei.

Nach Änderungen an den verwendeten CAD-Bibliotheken CAD und Schall gemeinsam neu bauen. Nach Änderungen im Fachfrontend zuerst `scripts/sync_planning.py` ausführen und CAD neu bauen. Für Änderungen am Dokumentmanifest `scripts/sync_project_files.py` verwenden. Der App-Server enthält Rechteprüfung, Anbindung an Core und Heftspeicher.

Prüfungen im Verzeichnis `vectoplan-server` mit installierten Dienstabhängigkeiten, pytest und Node.js ausführen.

```powershell
py -3.12 -B scripts/sync_planning.py --check
py -3.12 -B scripts/sync_project_files.py --check
py -3.12 -B scripts/sync_activity.py --check
node --test services/vectoplan-app/tests/planning_bridge.test.cjs services/vectoplan-cad/tests/planning_host.test.cjs
Push-Location services/vectoplan-schall
py -3.12 -B -m pytest -q
Pop-Location
Push-Location services/vectoplan-app
py -3.12 -B -m pytest -q tests/test_planning.py
Pop-Location
```

[Entwicklungsfahrplan und offene Abnahme](../../docs/SCHALL_FAHRPLAN.md) · [Planungsbereich](../../docs/PLANUNGSBEREICH.md) · [Projektablage](../../docs/PROJEKTDATEIEN.md)
