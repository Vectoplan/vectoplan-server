# Vectoplan Schall · Entwicklungsfahrplan für den DIN-Nachweis

**Stand 19. Dezember 2026 · Planung, kein freigegebenes Nachweisverfahren**

[Normen, Anforderungen und Rechenwege](SCHALL_DIN_ANFORDERUNGEN.md) · [Bestehende technische Vorberechnung](../services/vectoplan-schall/README.md) · [Gemeinsamer Planungsbereich](PLANUNGSBEREICH.md)

## Umsetzungsstand am 19. Dezember 2026

**Schall 2.1** ergänzt die acht Bereiche im [Prüfregister](../services/vectoplan-schall/README.md). Der nachfolgende Fahrplan dokumentiert die ursprüngliche Bestandsaufnahme und die fachlichen Abnahmekriterien. Für die Bedienung und den aktuellen Funktionsumfang gilt die verlinkte Dienstbeschreibung.

| Geprüfter CAD-Stand | Räume | Wandabschnitte | Raumpaare | Zwischen Einheiten | Vertikale Kontakte | Einfache Wandfälle |
|---|---:|---:|---:|---:|---:|---:|
| Projekt 23 · 422 | 208 | 384 | 256 | 32 | 156 | 32 |
| Projekt 24 · 83 | 150 | 290 | 191 | 40 | 139 | 0 |

- **Geometrie** · Die lokale Prüfung ersetzt den bisherigen globalen Rechteckfilter. Bei den 32 einfachen Fällen in Revision 422 wurden die Kontaktlängen und der Abstand der Wandachsen zu beiden Raumkonturen an drei Stellen je Abschnitt gegengeprüft. 16 Fälle liegen unter 10 m², 16 darüber. Die kleine Trennfläche von rund 6,7664 m² ergibt eine geometrische Umrechnung von +1,70 dB. Das ist noch kein Dämmwert.
- **Sonderfälle** · In Revision 83 haben 20 Paare zwischen Einheiten mehrere Abschnitte. Fehlende Endanschlüsse und Versätze bleiben ausgewiesen. Die Etappen 4 bis 8 enthalten abgegrenzte Verfahren und die Erfassung externer Belege. Ein eigenständiges allgemeines Berechnungsverfahren für komplexe Flanken, Leichtbau, Schachtausbreitung und Außenlärmausbreitung steht aus.
- **Änderungskontrolle** · Bei einer Höhenänderung im Speicher änderten sich am ersten untersuchten Baukörper 96 beziehungsweise 290 Wandflächen. Die Änderung eines CAD-Fensters wirkte sich auf vier beziehungsweise acht Raumhüllen aus. Die Öffnungsdifferenz stimmte mit der Änderung der Innenflächenbilanz überein. Es wurden weder Modellstände zurückgeschrieben noch fiktive Akustikdaten in den Projekten angelegt.
- **Ergebnissicherung** · Beim Öffnen und bei CAD-Änderungen steht der letzte gespeicherte Stand zur Verfügung. Ein App-Prozess aktualisiert ihn auch bei geschlossener Fachansicht. Die versionierten Fachhefte und die interne Ergebnisablage sind vom veröffentlichten PDF getrennt.
- **Ausstehende Abnahme** · Für beide Realprojekte fehlen akustische Produkt- und Anschlusswerte sowie bestätigte Nutzungen. Die unabhängige dB-Gegenrechnung, die Beurteilung der Sonderfälle und die fachliche Freigabe bleiben offen. Die Anzahl offener Registereinträge beschreibt den Prüfbedarf und ist keine Mängelzahl.

## 1. Was wir zuerst bauen sollten

**Erstes Entwicklungsziel ist ein prüfbares Raumpaar zwischen zwei Wohnungen.** Als Pilot eignet sich ein Kontakt Wohnen/Wohnen mit rund 10,92 m² aus Revision 422, sobald Nutzung, Geometrie und Aufbau bestätigt sind. Beide Raumkonturen sind polygonal. Der bestehende Dienst sperrt die Rechnung deshalb. Die 16 derzeit geometrisch zugelassenen Fälle sind sämtlich Küche/Küche. Für sie fehlen sowohl die Entscheidung über die Schutzbedürftigkeit als auch die automatische Behandlung kleiner Trennflächen.

Der erste nutzbare Zwischenstand ist bereits vor der dB-Rechnung wertvoll. Der Planer klickt auf eine Trennwand und sieht alle zugeordneten Räume, die gemeinsame Fläche, offene Flanken, den vorgesehenen Kennwert, den Grund für die Anforderung und die noch fehlenden Belege. Ein CAD-Umbau aktualisiert diese Übersicht automatisch.

**Reihenfolge der ersten drei Arbeitspakete**

1. Aus Wandabschnitten vollständige Raumbeziehungen bilden und Nutzung, Schutzbedarf sowie Kennzahl auswählen.
2. Gemeinsame Bauteilaufbauten und belastbare akustische Kennwerte anschließen. Parallel die Anschlüsse realer polygonaler Räume auflösen.
3. Einen bestätigten Wohnraumfall vom gespeicherten CAD-Stand bis zur unabhängigen Gegenrechnung durchspielen. Danach vertikale Übertragung, Trittschall und weitere Nachweisarten ergänzen.

## 2. Bestandsaufnahme im laufenden System

Die App hat die zwei vorhandenen Nicht-Demo-Projekte über die bestehende Schallvorschau und Core lesend ausgewertet. Das erste Projekt wechselte während der Analyse von Revision 79 auf 82. Die Tabelle verwendet die nach dem Wechsel erneut abgerufenen Revisionen **82 und 422**. Beide Projekte nennen Bayern. Es wurden weder CAD-Daten gespeichert noch Hefte oder Veröffentlichungen angelegt.

| Erhobene Größe | Revision 82 | Revision 422 |
|---|---:|---:|
| Gebäude mit automatischem Grundriss | 1 | 4 |
| Ausgewertete Geschosse über alle Gebäude | 10 | 16 |
| Raumeinträge einschließlich Fluren | 150 | 208 |
| Horizontale Kontaktabschnitte | 290 | 384 |
| Eindeutige ungeordnete Raumpaare im selben Gebäude und Geschoss | 191 | 256 |
| Abschnitte mit Türöffnung | 110 | 160 |
| Abschnitte zwischen verschiedenen CAD-Einheiten | 60 | 32 |
| Zugehörige eindeutige Paare zwischen CAD-Einheiten | 40 | 32 |
| Davon Paare mit zwei Abschnitten | 20 | 0 |
| Geometrisch akzeptierte Abschnitte im bisherigen Rechenkern | 0 | 16 |
| Gespeicherte Schallhefte / vorhandene dB-Prognosen | 0 / 0 | 0 / 0 |

**Die 674 horizontalen Abschnitte gehören zu 447 Raumpaaren.** Davon liegen 72 Paare zwischen verschiedenen CAD-Einheiten. Die Gruppierung verwendet Gebäude, Geschoss und das ungeordnete Paar aus beiden Räumen. Sie dient der Bestandsaufnahme. Weder die Zahl der schutzbedürftigen Richtungen noch die Zahl vollständiger Nachweise steht damit fest. Vertikale, diagonale, Außen- und Anlagenfälle fehlen hier vollständig.

| Beobachtung | Folgerung für die Entwicklung |
|---|---|
| Revision 82 hat zwischen Einheiten 59 von 60 Abschnitten mit Versatz, 49 mit nicht rechteckigem Raum und 60 mit ungeklärter Endflanke. Gründe können sich überschneiden. | Raumkonturen und Anschlusskanten getrennt behandeln. Bei Versatz die Wandfortsetzung als mögliche Flanke prüfen. Ein pauschales Entfernen der Rechteckprüfung würde die Flanken nicht lösen. |
| Zehn Abschnitte zwischen Einheiten sind kürzer als 5 cm, teils etwa 42 mm. Bei 20 Raumpaaren sind je zwei verschiedene Wände beteiligt. | Kurze Reststücke im CAD markieren. Toleranzfehler, Ecke, zweite Teilfläche und legitime Flanke unterscheiden. Weder still löschen noch blind summieren. |
| Revision 422 hat 16 Paare Wohnen/Wohnen mit je 10,918 m². Einziger gemeldeter Geometriegrund ist die Raumform. | Hier lässt sich der Nutzen der erweiterten Geometrie anhand eines klar abgegrenzten Problems prüfen. Identische Maße allein erlauben keine Übertragung einer Freigabe. |
| Die 16 Küchenpaare liegen je bei 6,766 m². Der bisherige Dialog vergleicht ausschließlich R′w. | Küchenfunktion ausdrücklich bestätigen. Für einschlägige kleine Trennflächen Dn,w bewerten. Eine reine Nebenraumküche kann zu einem anderen Prüfauftrag führen. [Fachregeln Abschnitt 3](SCHALL_DIN_ANFORDERUNGEN.md#3-bauakustik-zwischen-räumen) |
| Die untersuchten Trennwände zwischen Einheiten zeigen 240 mm und die Schraffur SPZ. Die gefundenen Materialreferenzen sitzen auf Körpern. | Wandtyp, Produkt, Füllung, Rohdichte, Putz und Anschluss müssen identifiziert werden. Maß und Schraffur liefern weder ein belastbares Rw noch Kij. |
| Zwischen den Einheiten haben beide Projekte bei diesen Abschnitten keine Türöffnung. Im Gesamtbestand sind es zusammen 270 Türabschnitte. | Türfälle sind ein eigenes Arbeitspaket. Für den ersten Wohnungswandfall sind Polygon, Versatz und Kennwerte vorrangig. |

## 3. Was vorhanden ist und welche Schnittstellen fehlen

| Bereich | Vorhanden und wiederverwendbar | Konkrete Lücke |
|---|---|---|
| [App und Core](../services/vectoplan-app/services/acoustic_book.py) | Projektzuordnung, Rechte, gespeichertes Modell, Revision, Konfliktprüfung, serverseitiger Aufruf | Regelstand, fachliche Nutzung, Aufbauten, Gutachten und Belege als gemeinsam geprüften Eingabestand beziehen. |
| [CAD-Auszug](../services/vectoplan-schall/src/extract.cjs) und [Geometrie](../services/vectoplan-schall/src/geometry.py) | Physische Geschosse, Raumringe, Wände, Öffnungen, Bodenaufbau, Deckenprüfung und Teilflächen für automatische Grundrisse | Verlässliche Objektidentität bei Umbau, zusammenhängende Raumpaare, 3D-Raumhülle, vertikale und diagonale Beziehungen, freie bzw. importierte Körper, abgewinkelte und versetzte Flanken. |
| [CAD-Adapter](../services/vectoplan-cad/static/cad/js/planning_geometry.js) und [Energie](../services/vectoplan-energie/frontend/energy-assemblies.js) | Optionen für Material, Schichtaufbauten, Bodenlagen, Dicke, Rohdichte, Quellen und Modellbezug | Dieselbe physische Konstruktion serverseitig identifizieren. Projektvarianten und unbestätigte thermische Annahmen abgrenzen. Ein U-Wert ist kein akustischer Eingang. |
| [Statik](../services/vectoplan-app/services/structural_book.py) und [Rechenprotokoll](../services/vectoplan-statik/src/projects/calculation_record.py) | Versionsstände, Bindungen und Eingabekennungen. Hinweise zu Materialannahmen, auch bei SPZ | Tragfunktion und Bauteilkontinuität als Hinweise übernehmen. Eine statisch angenommene Steinsorte oder ein tragendes Bauteil belegt keine akustische Stoßstelle. |
| [Library](../services/vectoplan-library/src/library/definitions/data/variables.v1.json) | Allgemeines Merkmal `acoustic.sound_reduction_db`, auch in [Variantenprofilen](../services/vectoplan-library/src/library/definitions/data/variant_profiles.v1.json) | Akustische Kennzahl, Einbaubedingung, Frequenzen, Produktbezug und Quelle typisieren. Bestehende unklassifizierte dB-Felder bleiben bis zur Prüfung unzugeordnet. |
| [Rechenkern](../services/vectoplan-schall/src/acoustics.py) | Direktweg und zwölf Flankenwege im einfachen Massivbau, energetische Addition, Anteile, Eingabeprüfung und manuelles Ziel | Regelwahl, Dn,w, normbezogene Sicherheits- und Rundungsverfahren, wirksame Zusatzschichten, weitere Bauweisen und andere Prüfarten. |
| [Ansicht](../services/vectoplan-schall/frontend/sound-view.js) und [3D-Feld](../services/vectoplan-schall/frontend/sound-field.js) | Auswählen, Filtern, Richtungswechsel, Variante, schematische Wege, alte Belege, Vorschau bei neuem CAD-Stand | Vollständigkeitsübersicht nach Schutzräumen und Prüfrichtungen, Normfundstelle, Bearbeitung gemeinsamer Aufbauten, Vergleich vor/nach Umbau. |
| [Heft](../services/vectoplan-app/models/planning.py), [PDF](../services/vectoplan-schall/src/report.py) und [Projektablage](PROJEKTDATEIEN.md) | Eigene Versionsfolge mit CAD-Eingang, Geometriekennung und Fachwerten, PDF-Entwurf und Projektticket | Rechenverfahren, Regelversion, verwendete Datenblattversionen und Ergebnisstand dauerhaft sichern. Frühere Entscheidung ohne Neuberechnung mit späterem Programmstand lesbar halten. |

**Zuständigkeiten.** CAD und Core bleiben führend für physische Objekte und Geometrie. Die Library verwaltet identifizierte Produkte und Kennwerte mit Herkunft. Die App verbindet Projekt, Berechtigungen und freigegebene Stände. Schall entscheidet über Anwendbarkeit, Übertragungswege und Ergebnis. Energie und Statik können geprüfte Informationen derselben Konstruktion nutzen. Ein fachlicher Entwurf ändert den gemeinsamen Aufbau erst nach ausdrücklicher Übernahme im dafür zuständigen System.

## 4. Mindestdaten und automatische Aktualisierung

| Datensatz | Benötigte Angaben | Verantwortlich |
|---|---|---|
| Projektregel | Land, Verfahrensart und -datum, Baujahr/Änderung, Nutzungsart, Vertragsziel, Bauleitplanung, Normausgaben, gewählte Ausnahmen | App und Schall |
| Raum | Stabile ID, Gebäude, Ebene, Kontur und Löcher, Höhen, lichte Raumhülle, Nettogrundfläche, Volumen, Einheit, tatsächliche Nutzung, Schutzbedarf pro Prüfart, Belegung | CAD und fachliche Bestätigung |
| Baukonstruktion | Bauteil-ID und Seite, Aufbauversion, Schichtfolge, Dicke, Rohdichte, Systemart, Putz/Schalen, Trennfuge, baupraktischer Einbau, Öffnungen und Durchdringungen | CAD, Library und Projekt |
| Kennwert | Größe und Einheit, Einzelwert oder Frequenzreihe, Labor/Bau/Rechenwert, Mess- oder Ableitungsverfahren, Quelle mit Seitenangabe, Produkt- und Einbaugrenzen, Gültigkeit | Library und Schall |
| Raumbeziehung | Gerichtetes Paar, zusammengehörige Teilflächen, anrechenbare Fläche, Kanten, Kopplungslängen, Stoßtyp, Unterbrechungen, Entkopplungen, Nebenwege | Schall aus Core |
| Prüfung | Kennzahl, Soll, Vergleichsrichtung, Sicherheitsregel, Rechenschritte, Anteile, Reserve, Ausschlussgründe, Belege und Prüfer | Schall und App |
| Außen- und Anlagenquelle | Lage, Empfänger, Höhe, Bezugspegel, Zeitraum, Szenario, Gutachten, Betriebs- und Montagezustand | Projektunterlagen und Schall |

Die automatische Neuberechnung darf keiner Eingabe eine neue Bedeutung geben. Ein neues Ergebnis erhält die Kennungen von Modell, Bauteilaufbauten, Fachheft, Regelversion, Berechnungsverfahren und externen Belegen. Die aktuelle Vorschau reagiert auf bestätigte CAD-Stände beim Öffnen und bei aktiver Ansicht. Als Ausbau soll die App auch bei geschlossener Ansicht geänderte Abhängigkeiten kennzeichnen. Beim nächsten Öffnen oder vor jeder Ausgabe muss der Stand geprüft sein.

| Ereignis | Erwartetes Verhalten |
|---|---|
| Neue Höhe, verschobene Wand oder geänderte Öffnung | Betroffene Raumbeziehungen, Flanken, Raumvolumen, Fassaden und Absorptionsflächen neu bestimmen. Bei Schwellenwechsel auch die Kennzahl neu wählen. |
| Raumteilung, Zusammenlegung, neu sortierte Objekte | Vorgänger und Nachfolger zeigen, mehrdeutige Zuordnungen bestätigen lassen. Kein automatischer Transfer allein durch gleiche Listenposition, gleiche Fläche oder Namen. |
| Geänderte Raumnutzung, Vertrag oder Regelversion | Prüfpflicht und Anforderungen in beiden Richtungen neu ermitteln. Bereits dokumentierte Ausschlüsse wieder öffnen, wenn ihr Grund entfällt. |
| Neue Aufbauversion, anderes Produkt oder Anschlussdetail | Alle direkt und flankierend abhängigen Fälle markieren. Bestehende Projekte erst nach bewusster Übernahme einer neuen Bibliotheksversion neu bewerten. |
| Änderung an Lageplan, Geräuschquelle oder Gutachten | Betroffene Fassaden und Räume kennzeichnen. Ein veraltetes externes Gutachten bleibt offen, bis neue Pegel vorliegen. |
| Nur Kamera, Farbe, Geschossfilter oder geöffnete Fachansicht geändert | Keinen fachlichen Neuberechnungsbedarf erzeugen. Ausgeblendete Räume bleiben Teil der Vollständigkeitsprüfung. |
| Neuer Stand während einer laufenden Anfrage | Überholte Antwort verwerfen. Konflikt beim Speichern oder Export melden. Bis zur neuen Prüfung keine alte positive Bewertung als aktuell anzeigen. |

## 5. Umsetzungsreihenfolge und Abnahme

Die Pakete beschreiben neue Arbeit. Die bestehende Vorberechnung bleibt verfügbar und eindeutig als Entwurf gekennzeichnet. Die fachlichen Bedingungen stehen im [Anforderungskatalog](SCHALL_DIN_ANFORDERUNGEN.md). Die Reihenfolge orientiert sich an den beiden realen Wohnprojekten.

### Etappe 1 · Prüfbedarf und CAD-Modell

| Paket | Umsetzen | Abnahme |
|---|---|---|
| 1.1 Projekt und Regeln | Bayern als Vorschlag aus dem Projekt. Stichtag, Gebäudefall, Mindest- und Vertragsziel bestätigen. Regelversion, abweichende Landesvorgaben, Fundstelle und Fußnote speichern. | Ein fehlender Stichtag hält die endgültige Regelwahl offen. Ein neues Normdokument verändert keine frühere Heftversion. |
| 1.2 Raumregister | Nutzung je Raum und Einheit bestätigen. Nebenraum, Aufenthaltsraum, Wohnküche, Gemeinschaftsfläche sowie Sondernutzungen unterscheiden. Sender- und Empfangsrolle pro Prüfart führen. | Die 16 Küchenpaare in Revision 422 erhalten eine begründete Einstufung oder einen offenen Prüfauftrag. „Küche“ allein entscheidet nichts. |
| 1.3 Raumbeziehungen | Wandabschnitte gruppieren, Raumseiten und Öffnungen nachverfolgen. Brutto-, Netto- und wirksame Fläche getrennt ausweisen. Kurze Abschnitte mit dem Grundriss verknüpfen. | Bei den geprüften Ständen sind 40 und 32 einheitenübergreifende Paare aus den vorhandenen Segmenten nachvollziehbar. Abweichungen nach Bereinigung erhalten eine Ursache und einen CAD-Verweis. |
| 1.4 Fachliche Auswahl | Unter 10 m² Dn,w, ab 10 m² im einschlägigen Fall R′w wählen. Diagonalfall, fehlende Geometrie, fehlende Belege und fachlich ausgeschlossener Fall erhalten unterschiedliche Gründe. | In den Listen und im PDF stehen Kennzahl und Begründung. Ein manueller R′w-Vergleich kann keinen Dn,w-Nachweis abschließen. |

**Ergebnis.** Ein prüfbares Verzeichnis aller erkannten Raumbeziehungen mit einem Sprung zur offenen Eingabe oder zum CAD-Detail. Auch noch nicht untersuchte Übertragungsarten erscheinen als offen.

### Etappe 2 · Akustische Konstruktionen und echte Anschlüsse

| Paket | Umsetzen | Abnahme |
|---|---|---|
| 2.1 Gemeinsamer Aufbau | Vorhandene CAD-Schichtinformationen serverseitig verfügbar machen. Aufbau-ID, Version, Seiten und projektbezogene Abweichungen ergänzen. Fachwerte von thermischen und statischen Annahmen trennen. | Bei allen 92 einheitenübergreifenden Abschnitten sind die 240 mm und SPZ als geometrischer Hinweis sichtbar. Kein daraus erfundener Kennwert. |
| 2.2 Bauteil- und Stoßstellendaten | Produkt, Nachweis, Massendaten, Bauart, geeigneten Rw, ΔR, Kij und Grenzen der Ableitung erfassen. Wiederkehrende Aufbauten einmal zuweisen. Sonderfälle wie Lochstein ausdrücklich behandeln. | Der Planer kann von jedem verwendeten Wert bis zur Quelle navigieren. Unbelegte oder außerhalb des Anwendungsbereichs liegende Daten verhindern eine positive Zielaussage. |
| 2.3 Polygonale Räume | Die lokale Trennkante, ihre beiden Enden sowie Boden und Decke untersuchen. Nicht rechteckige Grundrisse außerhalb der Trennzone differenziert bewerten. | Für die 16 Wohnraumkontakte in Revision 422 ist die globale Raumform allein kein Ausschlussgrund mehr. Jede verbliebene Sperre nennt den konkreten betroffenen Anschluss. |
| 2.4 Versatz und Teilflächen | Fortsetzung der Trennwand, T- und Kreuzstöße, Knicke und getrennte Flanken modellieren. Die bestehenden 3 mm Zuordnungstoleranz und 25 mm Mindestkante als technische Parameter testen. | In Revision 82 die 20 Paare mit zwei Abschnitten und zehn kurzen Abschnitte zwischen Einheiten einzeln nachvollziehen. Fachlich unklare Fälle bleiben zur Prüfung markiert. |

Pakete 2.1 und 2.2 können bereits während Etappe 1 beginnen. Die Festlegung von Werten und Verbindungstypen erfolgt anhand der realen Bauteilunterlagen.

### Etappe 3 · Erster belastbarer Luftschallfall

1. **Verfahren wählen.** Einfachen einschaligen Massivbau mit belegtem Anwendungsbereich zuerst umsetzen. Abweichende Konstruktionen erhalten einen eigenen Verfahrensstatus. Eine optionale historische Berechnung bleibt vollständig getrennt.
2. **Wege aufbauen.** Direktweg, tatsächliche Flanken, Kopplungslängen und ggf. zusätzliche indirekte Übertragung erfassen. Die Zahl 13 ist ein erwartetes Ergebnis für einen bestimmten Aufbau. Der Rechenkern darf sie nicht als allgemeine Vollständigkeitsgarantie verwenden.
3. **Ziel bewerten.** Prognose, Bezugsflächenumrechnung, Sicherheitsbeiwert, Rundung, Vergleichsrichtung und Reserve separat darstellen. Ein Klick auf einen Weg hebt die beteiligten Bauteile hervor.
4. **Stand sichern.** Den Eingabestand mit allen Abhängigkeiten, Ergebnis, Rechenversion, Quellen und verantwortlicher Prüfung versionieren. PDF mit Lage, Richtung, Wegen, offenen Punkten und Abdeckungsumfang erzeugen.
5. **Gegenprüfen.** Für ein reales Wohnraumpaar aus Revision 422 die gemeinsame Fläche und jede beteiligte Flanke im Plan kontrollieren. Unabhängige Berechnung mit genau denselben Aufbauten und Randbedingungen beiziehen. Einzelwege und Endwert vergleichen. Falls der Aufbau nicht zum Verfahren passt, bleibt dieser konkrete Fall offen.

**Abnahme.** Die zuständige Fachperson kann jede Eingabe, jeden Rechenschritt und die Entscheidung reproduzieren. Der Vergleich stimmt bei den fachlich vorgeschriebenen Rundungsstufen mit der Referenz überein. Modelländerungen nehmen die frühere Freigabe zurück, sobald sich ihre Grundlagen ändern.

### Etappen 4 bis 8 · Ausbau nach dem ersten Wohnraumfall

| Paket | Voraussetzung und Umfang | Prüfkriterium |
|---|---|---|
| 4.1 Vertikaler Luftschall | Raumhüllen geschossübergreifend in physischen Koordinaten schneiden. Deckenteilflächen, Durchbrüche, Schächte, Treppenöffnungen, versetzte und diagonale Situationen auflösen. | Deckenöffnung wird nur einmal abgezogen. Übereinanderliegende Räume anderer Gebäude erzeugen keinen Kontakt. Eine auseinandergezogene 3D-Ansicht verändert keine Fläche. |
| 4.2 Trittschall | Rohdecke, Estrich, Dämmung, Randanschluss, Unterdecke und flankierende Massen. Zuerst direkte massive Decken, danach Nebenrichtungen, Podeste, Treppen und Außenflächen. | Luft- und Trittschall erhalten getrennte Aussagen. Ein höherer Trittschallpegel verschlechtert die Reserve. Nicht anrechenbare Bodenbeläge verbessern kein Ergebnis. |
| 5 Öffnungen und Bauweisen | Hausflure, Vorflure, Türen, Fugen, Schachtanschlüsse, mehrschalige Trennwände. Danach getrennte Verfahren für leichte Konstruktionen. | Eine Türöffnung führt zur passenden Tür- und Wandprüfung. Ein Wechsel der Erschließung ändert die notwendige Türqualität. Keine Anwendung des Massivbauverfahrens auf ungeprüfte Leichtbauwände. |
| 6 Städtebau und Außenbauteile | Gutachten und Festsetzungen mit Lage, Fassade, Höhe, Tag/Nacht und Richtung einlesen. Fenster, Dach, Fugen und Lüfter je Raum zuordnen. Eigene Ausbreitungsprognosen erst nach Prüfung des Quellenverfahrens. | Städtebaulicher Orientierungswert und bauliches Dämmziel getrennt. Fensteränderung aktualisiert das Gesamtbauteil. Eine neue Gebäudestellung kennzeichnet betroffene Pegeldaten als prüfbedürftig. |
| 7 Technische Anlagen und Ausführung | Quellen, Betriebszustände und Schallwege mit Installationsdetails verbinden. Prüfaufträge, Teilabnahmen, Messpflicht und Mängel in die [bestehende Qualitätssicherung](MATERIALBEDARF_UND_QS.md) einordnen. | Vor Schließen der Installationen offene Kontrollen anzeigen. Erst ein zutreffender Beleg schließt eine erforderliche Messung. |
| 8 Hörsamkeit | Für tatsächlich geeignete Räume Nutzung A/B, Innenflächen, Volumina, Absorptionsspektren, Möblierung, Klima und Belegung erfassen. Abhängigkeit von der Raumhülle aus 4.1. | Gruppe A wird frequenzweise, Gruppe B als A/V-Empfehlung ohne Personen ausgewertet. Für Wohnräume keine automatische DIN-18041-Aussage. Grenzen des Diffusfeldmodells ausgeben. |

Die Etappen 6 und 8 lassen sich vorziehen, sobald ein geeignetes Projekt mit den erforderlichen Eingangsdaten vorliegt. Für die zwei untersuchten Wohnprojekte haben die Etappen 1 bis 4 den unmittelbarsten Nutzen.

## 6. Prüfliste vor jeder fachlichen Freigabe

| Fall | Nachweisbares Sollverhalten |
|---|---|
| Wechsel der Nutzung bei unveränderter Geometrie | Küche und Wohnküche lösen unterschiedliche Prüfentscheidungen aus. Der technische Bauteilcheck bleibt erhalten. |
| Schwellenwert | 9,999 m² und 10,000 m² führen im betreffenden Verfahren zu verschiedenen Kennzahlen. Keine Rundung vor der Auswahl. Keine Division durch null bei diagonaler Übertragung. |
| Höhen- oder Wandänderung | CAD-Revision, wirksame Fläche und Kopplungslängen aktualisieren sich. Änderungen an mehreren Teilflächen erscheinen in allen betroffenen Paaren. |
| Teilung und Zusammenlegung | Alte Werte bleiben nachvollziehbar. Der neue Fall zeigt Vorgänger, neue Bauteile und Änderungen. Keine automatische Bestätigung bei Mehrdeutigkeit. |
| Anschluss oder Beleg fehlt | Keine stillen Nullwerte. Fehlender Weg, fehlender Prüfbericht und ungeklärte Produktgültigkeit sind unterschiedliche Gründe. |
| Grenzvergleich | 52,9 dB erfüllen eine Untergrenze von 53,0 dB nicht. Exakte Gleichheit erfüllt eine inklusive Grenze. Beim Trittschall ist der Vergleich umgekehrt. |
| Geräuschquelle oder externer Beleg geändert | Betroffene Räume sind auch bei unverändertem CAD neu zu bewerten. Eine bereits korrigierte Pegelangabe erhält keinen doppelten Zuschlag. |
| Raumakustik | Anhang E der DIN EN 12354-6 als Rechenkontrolle nutzen. Einseitige Absorption löst die Modellwarnung trotz plausibler kurzer Nachhallzeit aus. |
| Rechte, Parallelbearbeitung und Bericht | Betrachter können lesen. Ein älterer Stand überschreibt keinen neueren. Ein laufender CAD-Wechsel kann keine veraltete Bewertung veröffentlichen. Die PDF-Ablage ist wiederholbar und eine neue Version nachvollziehbar. |

Die realen Projekte dienen der lesenden Bestands- und Geometrieprüfung. Änderungen für Regressionstests erfolgen in flüchtigen Kopien. Für die Abnahme sind keine Musterprojekte oder fingierten Baustoffe erforderlich. Kontrollwerte für mathematische Grenzfälle gehören in automatisierte Tests.

## 7. Benötigte Projektunterlagen für den ersten Nachweis

- **Projektleitung** bestätigt Verfahren und Stichtag, Nutzungseinheiten, tatsächliche Raumfunktionen, vereinbarte Schutzziele und vorhandene Gutachten.
- **Planung und Ausführung** liefern für die ausgewählte Wohnungstrennwand den realen Aufbau einschließlich Stein/Produkt, Füllung, Putz, Anschlüssen und den Schichten von Boden und Decke.
- **Bauakustik** prüft Kennwerte und Anwendungsgrenzen, bewertet Stoßstellen und liefert eine unabhängige Gegenrechnung samt Randbedingungen.
- **Entwicklung** hält fehlende Angaben als offene Aufgaben sichtbar. Sie führt keine fachliche Freigabe allein aufgrund geometrischer Eignung oder eines bestandenen Softwaretests durch.

Für Etappe 1 sind diese Unterlagen keine technische Startbedingung. Für ein belastbares dB-Ergebnis werden sie benötigt. Die erste Freigabe gilt ausschließlich für die geprüfte Konstruktionsart und Nachweissituation.
