# Vectoplan Schall · Normen und fachliche Anforderungen

**Fachliche Grundlage zum [Entwicklungsfahrplan](SCHALL_DIN_FAHRPLAN.md) · 19. Dezember 2026**

Ein belastbarer Prüfauftrag braucht einen bestimmten Raum oder ein Raumpaar, eine konkrete Nutzung, einen Übertragungsweg und eine anwendbare Regel. Erst dann steht fest, welche Größe die Software berechnen und in welcher Richtung sie vergleichen soll. Dieses Dokument beschreibt die fachlichen Regeln für die Entwicklung. Für einen Projektnachweis sind die maßgebenden Volltexte, die tatsächlichen Konstruktionen und eine fachliche Prüfung erforderlich.

## 1. Unterlagen und Ausgabestand

Alle neun Ausgangsdateien wurden lokal ausgewertet, einschließlich Texterkennung für vier bildbasierte Dokumente und Sichtprüfung relevanter Tabellen und Formeln. Die beiden Fassungen von Beiblatt 2 haben auf allen 16 Seiten übereinstimmenden Text und gerenderte Seitenbilder. Damit liegen acht unterschiedliche Dokumente vor. Die folgenden Seitenangaben zählen ab der ersten PDF-Seite. Die Dateilinks setzen das Laufwerk J voraus.

| Lokale Unterlage | Inhalt und Fundstellen | Konsequenz für Vectoplan |
|---|---|---|
| [DIN 4109, November 1989](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%204109%20-%20Schallschutz%20Hochbau/DIN%204109.pdf) · 28 S. | S. 2–8 Gebäudenutzung und Luft-/Trittschall, S. 8–12 Anlagen und besonders laute Räume, S. 12–16 Außenbauteile, S. 16–20 Eignung und Ausführung, danach Begriffe und Messung | [Zurückgezogen](https://www.dinmedia.de/de/norm/din-4109/1495545). Historische Beurteilungen separat halten. Alte Lärmpegelbereiche und Grenzwerte nicht als Vorgabe für heutige Projekte vorbelegen. |
| [Beiblatt 1, November 1989](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%204109%20-%20Schallschutz%20Hochbau/DIN%204109%20bbl%201.pdf) · 62 S. | S. 3–17 Massen, Schalen, Decken und Flankenkorrekturen, S. 18–24 Trittschall, S. 24–48 Skelett- und Holzbau, ab S. 49 Anlagen und Außenbauteile, S. 58–59 Mischbauteile | [Zurückgezogen](https://www.dinmedia.de/de/technische-regel/din-4109-beiblatt-1/1495898). Für Bayern kann ein abgegrenzter alternativer Massivbauweg infrage kommen, siehe Abschnitt 2. |
| [Beiblatt 2, November 1989](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%204109%20-%20Schallschutz%20Hochbau/DIN%204109%20Bbl%202.pdf) und [zweite Datei](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%204109%20-%20Schallschutz%20Hochbau/DIN%204109%20Beiblatt%202.pdf) · jeweils 16 S. | S. 2–10 Ausführungsdetails, Fugen, Körperschallbrücken, Installationen. S. 11–14 erhöhte Ziele zwischen Einheiten sowie Empfehlungen im eigenen Bereich | [Zurückgezogen](https://www.dinmedia.de/de/technische-regel/din-4109-beiblatt-2/1496097). Hinweise in Baustellenprüfungen übersetzen. Alte Empfehlungen, Mindestschutz und vertragliche Zusagen getrennt erfassen. |
| [DIN 18005-1, Juli 2002](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%2018005%20-%20Schallschutz%20im%20St%C3%A4dtebau/DIN18005-1.pdf) · 21 S. | S. 3–9 Emission, Ausbreitung und Immission, S. 10–13 Städtebau, Anordnung, Abstände und Abschirmung, S. 14–20 Quellenarten und Abschätzungen | [DIN 18005:2023-07](https://www.dinmedia.de/de/norm/din-18005/363829655) ersetzt die Fassung. [Beiblatt 1:2023-07](https://www.dinmedia.de/de/technische-regel/din-18005-beiblatt-1/363838936) mit Orientierungswerten fehlt lokal. Historische Diagramme nicht als aktuelle Prognose verwenden. |
| [DIN 18041, Mai 2004](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%2018041%20-%20H%C3%B6rsamkeit%20in%20R%C3%A4umen/DIN%2018041.pdf) · 39 S. | S. 4–9 Anwendungsbereich und Begriffe, S. 10–18 Kommunikation, Nachhall und Geometrie, danach Planungshinweise und Anhänge | Durch die Ausgabe 2016 ersetzt. Alte Nutzungszuordnung und Sollkurven nur bei klar vereinbartem historischem Bezug. |
| [Ecophon-Zusammenfassung zur Fassung 2004](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%2018041%20-%20H%C3%B6rsamkeit%20in%20R%C3%A4umen/DIN%2018041%20Zusammenfassung.pdf) · 4 S. | S. 1–3 erläutern die damalige Zielwertbestimmung, S. 4 die Bedämpfung für kurze Distanzen | Herstellerinformation. Als Bedienhilfe für das Verständnis der alten Ausgabe einordnen. Keine eigenständige Regelquelle. |
| [DIN 18041, März 2016](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%2018041%20-%20H%C3%B6rsamkeit%20in%20R%C3%A4umen/DIN_18041_2016.pdf) · 45 S. | S. 5 Umfang, S. 10–16 Gruppen und Bewertung, S. 16–21 Raumgestaltung, S. 22–24 normativer Anhang A, S. 25–44 ergänzende Hinweise und Absorptionsbeispiele | [Aktuelle Ausgabe im DIN-Katalog](https://www.dinmedia.de/de/norm/din-18041/245356770). Grundlage für Hörsamkeit. Gruppe A und B getrennt umsetzen. |
| [DIN EN 12354-6, April 2004](file:///J:/03_Bauleiter/B%C3%BCcher/Normen/Schallschutz/DIN%20EN%2012354%20-%20Bauakustik/DIN_EN_12354-6.pdf) · 28 S. | PDF-S. 6–11 Grundlagen, Größen, Modell und Grenzen, S. 15–19 Materialien und Objekte, S. 20–25 Sondergeometrien, S. 26–27 Kontrollrechnung | [Im DIN-Katalog aktuell](https://www.dinmedia.de/de/norm/din-en-12354-6/65234673). Berechnet Absorption und Nachhall im Raum. Die Übertragung in Nachbarräume braucht andere Verfahren. |

## 2. Welches Regelwerk darf ein Projekt verwenden?

Beide ausgelesenen Projekte führen **Bayern** als Region. Das reicht zur Vorauswahl. Verfahrensart, maßgebender Stichtag, Gebäudetyp, Nutzung, Altbau- oder Neubausituation, eventuelle Festsetzungen und vertraglicher Schallschutz sind pro Projekt zu bestätigen.

Die [Bekanntmachung BayMBl. 2025 Nr. 480, Nr. 3 und 4](https://www.verkuendung-bayern.de/baymbl/2025-480) führt die BayTB November 2025 zum 20.11.2025 ein. Bei vor diesem Datum eingeleitetem Verfahren, rechtzeitiger Vorlage bei der Gemeinde oder früherem Baubeginn eines verfahrensfreien Vorhabens kann die dort genannte Vorgängerfassung in Betracht kommen. Die Auswahl ist mit Nachweis und Begründung zu speichern. Vor jeder Freigabe den Landesstand erneut prüfen. Die [MVV TB des DIBt](https://www.dibt.de/de/wir-bieten/technische-baubestimmungen/) ist die Grundlage für die Länder. Auch die [Musterfassung 2026/1](https://www.dibt.de/fileadmin/dibt-website/Dokumente/Referat/P5/Technische_Bestimmungen/MVVTB_2026-1.pdf#page=67) aktualisiert ein bayerisches Projekt nicht automatisch.

**Fehlende oder gesondert zu beschaffende Arbeitsgrundlagen** nach [BayTB November 2025, A 5.2 und Anlagen A 5.2/1 bis /3, PDF-S. 66–68](https://www.stmb.bayern.de/assets/stmi/buw/baurechtundtechnik/baytb-november-2025.pdf#page=66). In den neun Dateien fehlt die folgende moderne Nachweiskette. Für diese Analyse wurden zusätzlich die verlinkten Normeninformationen, öffentlich einsehbare Abschnitte und die Landesregel ausgewertet.

| Aufgabe | Maßgeblicher Bezug für das vorgeschlagene Bayern-Profil | Umsetzung |
|---|---|---|
| Mindestschutz und Prognose | [DIN 4109-1:2018-01](https://www.dinmedia.de/de/norm/din-4109-1/280079001), [DIN 4109-2:2018-01](https://www.dinmedia.de/de/norm/din-4109-2/280079769) | Zuerst Anforderung wählen, danach das dazu passende Rechenverfahren. Die [Entwürfe zu Teil 1](https://www.dinmedia.de/de/norm-entwurf/din-4109-1/403205998) und [Teil 2](https://www.dinmedia.de/de/norm-entwurf/din-4109-2/404553828) vom September 2026 getrennt beobachten. |
| Bauteildaten | [Teil 31](https://www.dinmedia.de/de/norm/din-4109-31/254771027) Rahmen, [32](https://www.dinmedia.de/de/norm/din-4109-32/254672089) Massivbau, [33](https://www.dinmedia.de/de/norm/din-4109-33/254672248) Holz-, Leicht- und Trockenbau, [34](https://www.dinmedia.de/de/norm/din-4109-34/254672288) Vorsatzkonstruktionen, [35](https://www.dinmedia.de/de/norm/din-4109-35/254672326) Elemente und [36](https://www.dinmedia.de/de/norm/din-4109-36/254672365) technische Anlagen, jeweils 2016-07 | Ergänzungen [34/A1](https://www.dinmedia.de/de/norm/din-4109-34-a1/310447697) und [35/A1](https://www.dinmedia.de/de/norm/din-4109-35-a1/310446136) von 2019-12 mitführen. [Teil 35:2026-10](https://www.dinmedia.de/de/norm/din-4109-35/404487077) hat im Katalog die älteren Dokumente ersetzt. Für die genannte Landesfassung deren datierte Bezüge erhalten. |
| Prüfung am Bau | Bei den Messfällen der genannten BayTB [DIN 4109-4:2016-07](https://www.dinmedia.de/de/norm/din-4109-4/254672403). Im Handel bereits [DIN 4109-4:2025-11](https://www.dinmedia.de/de/norm/din-4109-4/394794098) | Prüfauftrag, anerkannte Prüfstelle, Objekt, Messzustand, Bericht und Auswertung separat dokumentieren. Eine Prognose schließt eine Messpflicht nicht ab. |
| Höherer Schutz | [DIN 4109-5:2020-08](https://www.dinmedia.de/de/norm/din-4109-5/321556575) und konkrete Vereinbarung | Zusätzliche Zielspur je Bauteil. Keine pauschale Verschiebung aller dB-Werte. Teil 5 verschärft den Außenlärmschutz gegenüber Teil 1 nicht allgemein. |
| Vertiefende Modelle | DIN EN ISO 12354 [Teil 1](https://www.dinmedia.de/de/norm/din-en-iso-12354-1/268285074), [Teil 2](https://www.dinmedia.de/de/norm/din-en-iso-12354-2/268285192) und [Teil 3](https://www.dinmedia.de/de/norm/din-en-iso-12354-3/268285210) | Fachliche Vertiefung für Luftschall, Trittschall und Außenbauteile. Jeweils die vom gewählten Nachweisverfahren verlangten Fassungen prüfen. |

**Sonderweg Beiblatt 1.** Die [BayTB, Anlage A 5.2/2](https://www.stmb.bayern.de/assets/stmi/buw/baurechtundtechnik/baytb-november-2025.pdf#page=67) eröffnen ihn für Massivbauteile. Bei Lochsteinen ist die Eignung nach Teil 32 Abschnitt 4.1.4.2.1 vorab zu belegen. Massive Treppen sind ausgenommen. Bei der modernen Kette schließen die genannten bayerischen Bestimmungen bestimmte informative Anhänge aus, darunter B–D aus Teil 2. Im Beiblatt arbeiten Massivbaurechnungen unter anderem mit flächenbezogener Masse, tabellierten Rechenwerten und Korrekturen für die Flanken. Bei Trittschall kommen Rohdecke und Verbesserung durch den Aufbau zusammen. Vorhaltemaße, Korrekturen und Rundung sind verfahrensspezifisch. Ein bereits korrigierter Rechenwert darf nie als direkter Prüfstandswert in die moderne Wegesumme eingehen.

**Regeldatensatz.** Jeder Eintrag benötigt Ausgabe, Land, Gültigkeit, Abschnitt, Tabelle, Zeile, Fußnoten, Regelart, Voraussetzungen, Ausnahmen, Zielgröße, Einheit, Vergleichsrichtung, Sicherheits- und Rundungsverfahren sowie Freigabestatus. Normtexte und Tabellen nur im geklärten Nutzungsumfang als Produktdaten übernehmen. Im Projekt die angewandte Zeile mit Quellenverweis und begründetem Ergebnis speichern.

## 3. Bauakustik zwischen Räumen

### 3.1 Welche Anforderung gilt?

1. Gebäude und Bauteilsituation bestimmen. Mehrfamilienhaus und gemischte Nutzung, Doppel- und Reihenhaus, Beherbergung, medizinische Einrichtungen und Schulen haben eigene Fallgruppen. Besonders laute Räume zusätzlich klassifizieren. Für jede Richtung Sender, Empfänger, Einheit, Aufenthaltszweck und Schutzziel prüfen.
2. Empfangsraum beurteilen. Eine geschlossene Nebenraumküche und eine als Aufenthaltsraum geplante Wohnküche können zu unterschiedlichen Entscheidungen führen. Die Qualität der trennenden Konstruktion ist auch an Nebenräumen zu kontrollieren. Für einen Flur als Quelle, einen Sanitärraum über einem Schlafraum oder eine Schachtverbindung reicht eine Auswertung des Raumnamens nicht. [DIN 4109-1, Abschnitt 1](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-Anlage-DIN-4109-1.pdf#page=5)
3. Den Prüfgegenstand bestimmen. Ein Bauteilkennwert Rw, ein Bauwert R′w einschließlich Flanken, eine Norm-Schallpegeldifferenz Dn,w und ein Trittschallpegel L′n,w haben unterschiedliche Bezugsgrößen. Eine Messung von DnT,w mit Bezug auf die Nachhallzeit darf nicht in ein Dn,w-Feld.
4. Eine Entscheidung je Ziel ausgeben. Mögliche Zustände sind **anwendbar**, **ausgeschlossen mit Begründung**, **Nutzung ungeklärt**, **Verfahren fehlt**, **Eingaben fehlen**, **veraltet** und erst danach **erfüllt** oder **verfehlt**. Messung und fachliche Freigabe bleiben eigene Zustände. Ein ausgenommener Empfänger kann weiterhin als Sender oder Flanke relevant sein.

**Auswahl für die ersten Abnahmetests.** Die Werte sind an die jeweilige Situation der 2018er Ausgabe gebunden. Die Tabelle ist kein pauschales Profil für jedes Wohngebäude. Quellen sind [DIN 4109-1, Abschnitte 4 und 5.1, Tabellen 1 und 2](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-Anlage-DIN-4109-1.pdf#page=11) sowie [Teil 2, Abschnitt 5](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=50).

| Prüfsituation bei bestätigter Anwendung | Ziel | Was die Software unterscheiden muss |
|---|---|---|
| Wohnungstrennwand, Tabelle 2 Z. 13 | mindestens 53 dB | R′w oder Dn,w nach gemeinsamer Trennfläche. Bei fremden Arbeitsräumen Nutzungen prüfen. |
| Wohnungstrenndecke, Z. 2 | Luftschall mindestens 54 dB, Trittschall höchstens 50 dB im Regelfall | Zwei getrennte Bewertungen. Fußnoten a/b unter anderem für angegebene Bestandsänderungen und Teil-33-Neubaukonstruktionen mit 53 dB prüfen. |
| Treppenläufe und Podeste, Z. 12 | L′n,w höchstens 53 dB nach dieser DIN-Zeile | Anschluss, Gebäudefall, Landesregel und zu schützende Räume prüfen. Für massive Treppen in der beschriebenen BayTB kein Beiblatt-1-Weg. |
| Zugang vom gemeinsamen Erschließungsbereich, Z. 18/19 | Tür Rw mindestens 27 dB bei geschlossenem Vorflur, 37 dB bei unmittelbarem Zugang zum dort erfassten Aufenthaltsraum | Tür im betriebsfertigen Zustand, Türziel, umlaufende Dichtung, Bodenspalt, Einbaufuge und Wandregel einschließlich schmaler Wandstücke getrennt prüfen. |
| Eigenes Schutzbedürfnis oder vereinbarter erhöhter Schutz | Vertrags- bzw. verfahrensabhängig | Vertrag, vereinbarte Ausgabe, betroffene Bauteile und Ausnahmen getrennt vom öffentlich-rechtlichen Mindestziel auswerten. |

### 3.2 Luftschall rechnen

**Fläche und Kennzahl zuerst.** Die gemeinsame Trennfläche Ss ist aus der tatsächlichen Raumbeziehung nach den Flächendefinitionen des Verfahrens zu bestimmen. Bruttofläche, lichte Kontaktfläche, Öffnungsanteile, Nettofläche und verwendete Bezugsfläche bleiben unterscheidbar. Bei mehreren Abschnitten Überlappungen, Winkel und getrennte Bauteile prüfen. Ein kurzer Wandrest kann Teil eines größeren Trennbauteils sein.

| Bedingung für die betreffende Luftschallprüfung | Berechnungsweg |
|---|---|
| Ss ≥ 10 m² | R′w nach den zulässigen direkten und indirekten Wegen bewerten. Der Grenzfall 10,000 m² gehört hierher. |
| 0 < Ss < 10 m² | Bei anwendbarem R′w-Verfahren in Dn,w überführen. **Dn,w = R′w − 10 lg(Ss / 10 m²)**. Der zugehörige Anforderungswert bleibt zahlenmäßig erhalten. Fläche vor der Fallauswahl nicht auf ganze Quadratmeter runden. |
| Ohne gemeinsame Fläche, z. B. diagonal | Eigene Übertragungswege über gemeinsame Anschlüsse suchen und passende normierte Flankenbeiträge energetisch zusammenführen. Fehlende Geometrie ist von einem belegten Diagonalfall zu unterscheiden. Eine Fläche von null darf niemals in den Logarithmus eingehen. |

[DIN 4109-1, Abschnitt 4](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-Anlage-DIN-4109-1.pdf#page=11) und [DIN 4109-2, Abschnitt 4.2.1.2, Gleichungen 2 und 3](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=17). Bei den Küchen in Revision 422 ergäbe sich bei bestätigter Ss = 6,766405 m² rechnerisch eine Differenz von **+1,70 dB** zwischen Dn,w und R′w. Dies ist allein der geometrische Umrechnungsterm. Schutzbedürftigkeit, Wand- und Anschlusswerte sind offen.

**Wegerechnung im einschaligen Massivbau.** Die derzeitige Vorberechnung erfasst den Sonderfall ohne Vorsatzkonstruktion. D und d stehen für das Trennbauteil, F und f für eine Flanke, jeweils auf Sender- und Empfangsseite. Für einen typischen vierseitigen Anschluss entstehen Dd und viermal Ff, Fd, Df. Die tatsächliche Zahl der relevanten Wege folgt aus dem Aufbau. Zusätzliche Schallnebenwege müssen sichtbar bleiben.

- Direktweg aus dem anwendbaren Rw des Grundbauteils und ggf. der regelgerecht kombinierten Verbesserung ΔRDd,w bilden. Bei zwei Schalen die Kombinationsvorschrift prüfen.
- Pro Flankenweg im zulässigen Massivbaumodell gilt als Rechenstruktur **Rij,w = (Ri,w + Rj,w)/2 + ΔRij,w + Kij + 10 lg[Ss/(l₀ · lij)]**, mit l₀ = 1 m. Benötigt werden die beiden Bauarten, die tatsächliche gemeinsame Anschlusslänge lij, die Verbindung und der Weg. Kij ist vom Stoßtyp, der Richtung, den Bauteilen und ggf. Entkopplungen abhängig. Messwerte und abgeleitete Eingänge müssen denselben Bauzustand beschreiben.
- Bei gleich bezogenen Beiträgen **R′w = −10 lg(Σ 10^(−Rweg/10))**. Fehlende Beiträge offenlassen. Ein Anteil in Prozent bezieht sich auf die übertragene Energie. Bei zusätzlichen Kanälen, Fugen oder Elementen zuerst deren Bezugsgrößen umrechnen.
- Für Versätze die fortgesetzte Trennwand als mögliche dominante Flanke aufnehmen. Bei kleinen Versätzen T- und Kreuzstoß prüfen. Abschnitt 6.6 diskutiert 0,5 m als Orientierung, keine universelle Umschaltung. Bei abgewinkelten Teilen die effektive Fläche begründen. Getrennte Aufbauten am gleichen Anschluss können getrennte Wege erfordern.
- Zweischalige Haustrennwände, Holz- und Trockenbau erhalten eigene Modelle mit Fugenführung, Fundament/Keller, Schalenkopplung, Hohlraum, flankierender Konstruktion und passenden Prüf- oder Katalogwerten. Für durchlaufende leichte Flanken sind die passenden normierten Flankendaten zu erfassen.

Quellen für die Umsetzung sind [DIN 4109-2, Abschnitt 4.2](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=15), [Abschnitte 6.2–6.6](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=54) und das [KS-Planungshandbuch, Kapitel 11](https://www.ks-west.de/media/08_downloadcenter/planungshandbuch_auflage_8/planungshandbuch_kapitel_11_schallschutz_2025.pdf#page=26).

### 3.3 Trittschall und Sicherheit

Die Anregung erfolgt auf einer begehbaren Fläche. Zunächst Boden, Decke, Richtung und alle erreichbaren Schutzräume bestimmen. Dazu gehören je nach Situation auch versetzte, seitlich angrenzende oder höher liegende Räume. Bei einem direkt übereinanderliegenden Paar mit geeigneter massiver Rohdecke lautet das Grundmodell **L′n,w = Ln,eq,0,w − ΔLw + K**. Der Rohdeckenwert, die Minderung durch die Auflage und die Flankenkorrektur brauchen eigene Quellen. K hängt unter anderem von Massen und Unterdecke ab. Andere Anordnungen, leichte Decken, Balkone, Podeste und Treppen gesondert berechnen. [DIN 4109-2, Abschnitt 4.3](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=27)

Zu erfassen sind Rohdeckenart und Masse, Estrichart und -masse, Dämmlage mit dynamischer Steifigkeit, Verlegeart, Unterdecke, feste und austauschbare Beläge, Randstreifen, Durchdringungen und Schallbrücken. Leicht austauschbare Beläge für den Wohnungsnachweis nach [Teil 1, Abschnitt 4](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-Anlage-DIN-4109-1.pdf#page=11) aus der anrechenbaren Verbesserung herausnehmen.

**Sicherheitskonzept im vereinfachten Regelfall** nach [DIN 4109-2, Abschnitte 5.2 und 5.3](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=50). Für die dort erfasste Luftschallübertragung typischerweise 2 dB abziehen, für die genannten Türen 5 dB abziehen, für die erfassten Trittschallfälle 3 dB addieren. Regelbezug und Anwendungsbereich je Fall speichern. Bei Anlagen und anderen Kennwerten keinen dieser Werte ungeprüft wiederverwenden.

Die Wegerechnung intern präzise führen. Berechnetes Ergebnis und sicherheitskorrigiertes Ergebnis nach der anzuwendenden Regel auf 0,1 dB führen. Der Vergleich erfolgt vor einer etwaigen Anzeige auf ganze dB. Bei Untergrenzen ist die Reserve Vergleichswert minus Ziel, bei Obergrenzen Ziel minus Vergleichswert. **52,9 dB verfehlen 53,0 dB.** Eingabewert, Berechnung, Sicherheitsbeiwert und Endwert müssen einzeln prüfbar sein.

## 4. Außenlärm und technische Anlagen

### 4.1 Vom Lageplan zum Fenster

**Städtebauliche Beurteilung.** Pro Immissionsort Lage, Höhe, Bezugssystem, Gebietsart, Planungsstand und Zeitfenster führen. Straße, Schiene, Gewerbe, Freizeit und weitere Quellen mit ihrem jeweiligen Beurteilungsverfahren erfassen. Lage und Höhe der Schirme, Gelände, Reflexionen, Baukörper, Baulücken, ruhige Seiten und Freisitze gehören zum Szenario. Bei Änderungen der Stellung eines Gebäudes kann auch die Belastung anderer Gebäude wechseln.

Die Orientierungswerte des [Beiblatts 1 zu DIN 18005:2023-07](https://www.dinmedia.de/de/technische-regel/din-18005-beiblatt-1/363838936) sind nach Quellenart und Zeitraum zu vergleichen. Beispielsweise sind für ein allgemeines Wohngebiet bei Verkehr tags/nachts 55/45 dB(A) und bei Gewerbe 55/40 dB(A) als Orientierungswerte dokumentiert. [Anwendungsbeispiel der Stadt Weilheim an der Teck, S. 14](https://www.weilheim-teck.de/fileadmin/Dateien/Dateien/Downloads/Rosenloh/2023-07-17/Anlage_A-10.pdf#page=14). Eine Abweichung erfordert planerische Einordnung. Daraus folgt noch kein Fensterkennwert. Bebauungsplan, behördliche Festsetzungen und fachgesetzliche Grenz- bzw. Richtwerte separat erfassen.

**Gebäudenachweis.** Zuerst ein belastbares Gutachten oder geprüfte Pegel je Fassadenabschnitt und Geschoss anbinden. Eingabe unterscheiden nach Beurteilungspegel, bereits korrigiertem maßgeblichem Außenlärmpegel La und alter Gebietsklasse. Je Quelle festhalten, welche Zeit-, Richtungs- oder Fassadenkorrekturen enthalten sind. Für den Nachtfall bei Straßenverkehr und schlafbezogener Nutzung die Differenz Tag minus Nacht prüfen. Bei weniger als 10 dB wird im betreffenden Verfahren der Nachtpegel um 10 dB gewichtet. Bei der Überlagerung gilt der 3-dB-Zuschlag nur einmal für den Gesamtpegel. Schon fertige La-Werte nicht erneut beaufschlagen. [DIN 4109-2, Abschnitt 4.4.5](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=46)

- Je Raum Außenwand, Fenster, Tür, Dach, Fugen, Rollladenkasten, Lüfter und sonstige Elemente flächentreu aufteilen. Orientierungen und unterschiedliche Belastungen erhalten. Die Grundfläche SG und die gesamte vom Raum begrenzte Außenfläche Ss müssen aus demselben Stand stammen.
- Ziel für den einschlägigen Fall aus **La − KRaumart** ableiten. Je nach Raumart gelten eigene Korrektur- und Mindestwerte. Für einen Wohnaufenthaltsraum typischerweise La minus 30 dB, mindestens 30 dB. Bei der Berechnung den Flächenterm **KAL = 10 lg[Ss/(0,8 · SG)]** einmal auf der Anforderungsseite ansetzen. [Teil 1, Abschnitt 7](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-Anlage-DIN-4109-1.pdf#page=18) und [Teil 2, Abschnitt 4.4](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-DIN-4109-2.pdf#page=37)
- Bei gleich belasteten Flächenelementen beschreibt **Σ (Si/Ss) · 10^(−Ri,w/10)** den direkten Transmissionsanteil. Kleine Elemente mit Dn,e,w auf ihre Bezugsfläche normieren. Fugen, Einbausituation, Dach und erforderliche Flanken nach eigenem Verfahren ergänzen. Erst danach den gesamten Übertragungsanteil mit −10 lg in dB umrechnen. Die Betriebsstellung der Lüftung festlegen.
- Das bayerische Profil vom November 2025 verlangt eine Prüfung auf einschlägige Festsetzungen im Bebauungsplan und nennt Auslöser ab La = 61 dB(A) für die dort erfassten Räume beziehungsweise 66 dB(A) für Büros. Die Fälle **erforderlich ≥ 50 dB** für die Messprüfung und **> 50 dB** für die behördliche Festlegung auseinanderhalten. La > 80 dB(A) ebenfalls gesondert prüfen. [BayTB A 5.2/1 Nr. 1, 3 und 5](https://www.stmb.bayern.de/assets/stmi/buw/baurechtundtechnik/baytb-november-2025.pdf#page=67)

### 4.2 Anlagen und Gewerbe

Für jede Quelle Quelleinheit, Typ, Betriebszustände, Zeitprofil, Luft- und Körperschallwege, Einbauort, Befestigung, Entkopplung, Schacht, Durchdringung, Leitungsnetz und Empfänger angeben. Abwasser und Wasser, Aufzug, Lüftung, Heizung, Garage, Gaststätte und sonstiger Betrieb getrennt betrachten. Anregung, Geräte-Schallleistung und Schalldruck im Empfangsraum sind verschiedene Größen. Eine reine Geräteangabe ermöglicht keine verlässliche Raumprognose.

Bei den einschlägigen technischen Anlagen in fremden Bereichen nennt [DIN 4109-1, Tabelle 9](https://plauamsee.de/wp-content/uploads/2025/06/15-09-2023-Anlage-DIN-4109-1.pdf#page=23) für Wohn-/Schlafräume bzw. Unterrichts-/Arbeitsräume 30 bzw. 35 dB als Obergrenzen des dort bezeichneten LAF,max,n. Betriebsgeräusche und Verbraucherbetätigung unterscheiden. Bei Gewerbe Tag/Nacht, Beurteilungs- und Spitzenpegel getrennt prüfen. Eigene, nicht vom Nutzer beeinflussbare Raumlufttechnik erhält eine eigene Prüfung nach Tabelle 10. Die vom Landesprofil verlangte Bezugsgröße explizit festhalten.

Für Sanitärinstallationen die Detailplanung, benannte Bauleitung und Teilabnahme vor dem Schließen dokumentieren. Besonders laute Räume und messpflichtige Situationen nach [BayTB A 5.2/1 Nr. 2–3](https://www.stmb.bayern.de/assets/stmi/buw/baurechtundtechnik/baytb-november-2025.pdf#page=67) ausweisen. Bei fehlendem Prognosemodell entsteht ein Prüfauftrag mit erforderlichen Unterlagen und ggf. Messauftrag. Ein ungeprüfter Pegel erhält keine Zielbewertung.

## 5. Raumakustik und Hörsamkeit

**Einordnung nach der lokalen DIN 18041:2016-03, S. 5 und 10–16.** Sie behandelt vor allem die Sprachkommunikation in geeigneten Räumen bis etwa 5.000 m³, bei Sport- und Schwimmhallen bis 30.000 m³. Wohnungen und Wohnräume sind ausgenommen. Spezialräume wie Konzertsäle und Studios liegen außerhalb des regulären Anwendungsbereichs. Daher erhält eine im Wohnungsmodell gefundene Küche keinen automatischen DIN-18041-Nachweis. Eine physikalische Zusatzrechnung kann separat erfolgen.

### 5.1 Gruppe A · Kommunikation über mittlere und große Entfernung

Die Nutzungsentscheidung umfasst Sprechsituation, Inklusion, Mehrfachnutzung und relevante Besetzungen. Für die Gleichungen auf S. 12 sei x = lg(V / 1 m³). Tₛₒₗₗ ist in Sekunden angegeben.

| Nutzung | Berechnung | Abgrenzung für das Programm |
|---|---|---|
| A1 Musik | 0,45 x + 0,07 | 30 bis unter 1.000 m³ |
| A2 Vortrag | 0,37 x − 0,14 | 50 bis unter 5.000 m³ |
| A3 Unterricht, Kommunikation oder inklusiver Vortrag | 0,32 x − 0,17 | Ab 30 m³. Bei Unterricht den bis 1.000 m³ beschriebenen Bereich von inklusivem Vortrag bis unter 5.000 m³ unterscheiden. |
| A4 Inklusiver Unterricht und Kommunikation | 0,26 x − 0,14 | 30 bis unter 500 m³ |
| A5 Sport | 0,75 x − 1,00 unter 10.000 m³, darüber einschließlich der Grenze 2,00 s | Ab 200 m³ innerhalb des Anwendungsbereichs. Hallenteile und Gesamthalle prüfen. |

Für A1–A4 die Oktaven 125, 250, 500, 1.000, 2.000 und 4.000 Hz bewerten. Der zulässige Quotient T/Tₛₒₗₗ liegt gemäß Bild 2 bei 125 Hz zwischen 0,65 und 1,45, von 250 bis 2.000 Hz zwischen 0,80 und 1,20 und bei 4.000 Hz zwischen 0,65 und 1,20. A5 verwendet 250 bis 2.000 Hz mit ±20 %. Den Sollwert und die Nachhallzeiten nach S. 12 und Anhang A mathematisch auf zwei Nachkommastellen runden. Jedes relevante Band einzeln ausweisen.

Planungszustand mit 80 % der Regelbesetzung sowie relevante geringere Belegungen anlegen. Möblierung und Personen zusammenpassend modellieren. Leere und besetzte Messungen unterscheiden. Bei zulässigem Diffusfeld kann eine unbesetzte Messung je Oktave nach Anhang A.3 mit **Tbes = Tleer / (1 + Tleer · ΔAPersonen / (0,16 · V))** umgerechnet werden. ΔA ist der zusätzliche Beitrag gegenüber dem Messzustand. Bereits besetzte Bestuhlung darf keine zweite Personenkorrektur erhalten. Nachhall allein erfasst Störpegel, frühe Reflexionen, Echo, Beschallung und Barrierefreiheit nicht vollständig. Hierfür sind zusätzliche Planungsprüfungen vorzusehen.

### 5.2 Gruppe B · Kommunikation über geringe Entfernung

Die Bewertung betrifft eine **Empfehlung** zur Absorptionsfläche pro Volumen. Für B1 ist kein Zahlenziel vorgesehen. Für B2 bis B5 nimmt der Bedarf von kurzem Aufenthalt bis zu besonders lärmsensiblen Nutzungen zu. Verkehrsflächen in Bildungseinrichtungen, Büros und Speiseräume nach tatsächlicher Nutzung differenzieren. Bei Mehrfachnutzung die höhere einschlägige Empfehlung prüfen.

Je Oktave bei 250, 500, 1.000 und 2.000 Hz **ohne Personen** A/V in m⁻¹ berechnen. Für die mittlere lichte Höhe h kann V geteilt durch Nettogrundfläche verwendet werden. Bis einschließlich 2,50 m gelten für B2 bis B5 der Reihe nach 0,15 / 0,20 / 0,25 / 0,30 m⁻¹ als Orientierungswerte. Darüber gilt gemäß Tabelle 3 auf S. 16 der Ansatz **1 / (c + 4,69 · lg(h / 1 m))** mit c = 4,80 / 3,13 / 2,13 / 1,47 in derselben Reihenfolge. Je Band die fehlende äquivalente Absorptionsfläche in m² ausweisen. Für eine Maßnahme zählt der Zugewinn gegenüber der ersetzten Oberfläche.

### 5.3 Rechenkern nach DIN EN 12354-6:2004-04

Grundlage sind PDF-S. 8–11, Gleichungen 1–5, und DIN 18041:2016, Anhang A. Je Frequenzband sind die sichtbaren Oberflächen Si, ihr Absorptionsgrad αi, Einzelobjekte, belegte Anordnungsflächen Sk, Volumina und Klimabedingungen erforderlich. Aufbau, Montageabstand und Prüfzeugnis der Absorber mitführen. Ein Einzahlwert αw oder ein Schalldämm-Maß Rw kann ein Absorptionsspektrum nicht ersetzen.

1. Leeres Innenvolumen V und Objektvolumenanteil Ψ = Σ VObjekt / V bestimmen. Einzelobjekte und als Anordnung erfasste Gruppen getrennt bilanzieren.
2. **A(f) = Σ αi(f) Si + Σ AObjekt(f) + Σ αk(f) Sk + 4 m(f) V (1 − Ψ)** in m². Bei flächenbezogenen Anordnungen die zugrunde gelegte Fläche wirklich abgrenzen. Die Luftdämpfung m in Np/m ist klima- und frequenzabhängig. Eine Vernachlässigung ausdrücklich begründen.
3. **T(f) = 55,3 · V · (1 − Ψ) / (c₀ · A(f))** in Sekunden. Die Schallgeschwindigkeit c₀ in m/s dokumentieren. A ≤ 0, fehlende Bänder, unplausible Volumina oder Doppelansätze blockieren das Ergebnis.
4. Vor einer belastbaren T-Aussage die Diffusfeldannahme prüfen. Anhaltswerte sind ein Verhältnis der Raumabmessungen bis 5, Unterschiede der Absorption nach Richtungen bis etwa Faktor 3 unter Beachtung der Streuung sowie Ψ < 0,2. Bei stark einseitiger Absorption, gekoppelten Volumina oder Sondergeometrien das vereinfachte Modell kennzeichnen und eine geeignete erweiterte Methode verlangen. Die Absorptionsbilanz kann weiterhin nutzbar sein.

**Kontrollrechnung aus Anhang E, PDF-S. 26–27.** Bei 1.000 Hz ergeben die dort angegebenen Zwischenwerte für den leeren Raum 0,16 × 29,75 / 2,26 ≈ 2,1 s. Mit Objekten ergeben sich etwa 0,9 s. Beim einseitigen Absorber liefert das vereinfachte Modell rund 0,5 s, das erweiterte Beispiel rund 0,9 s. Dieser dritte Fall testet vor allem die Warnung vor ungeeigneter Modellwahl. Das ist eine veröffentlichte Kontrollrechnung und kein Messwert aus einem Vectoplan-Projekt.

## 6. Was vor einer Freigabe offen bleibt

Die neun Unterlagen enthalten weder vollständige aktuelle Bauteildaten für die konkreten Projekte noch einen bestätigten bauakustischen Vergleichsfall für deren Konstruktionen. Die verlinkten Abschnitte ersetzen keine vollständige Prüfung aller Tabellen, Fußnoten und Randfälle. Für die Umsetzung sind je unterstützter Bauart die tatsächlich verwendeten Normausgaben, Produkt- und Anschlussnachweise sowie eine unabhängige Gegenrechnung zu dokumentieren. Referenzrechnungen, Planungsprognosen und Messungen sind drei getrennte Belegarten.

[Zum Entwicklungsfahrplan mit Ist-Stand und Abnahmekriterien](SCHALL_DIN_FAHRPLAN.md)
