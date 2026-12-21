# Bauteilaufbauten im Projektvergleich

**Aktueller Stand** · [Wandöffnungen und Schallübertragung ab Schall 2.10](WANDOEFFNUNGEN-ANSCHLUESSE.md)

Die folgenden Ergebnisse dokumentieren den früheren Vergleich mit Schall 2.9.

20.12.2026 · Schall 2.9 · Library 2026-12-20.1 · [Bedienung](PLANUNGSBEREICH.md#bauteilaufbauten)

**Zuerst CAD 422 prüfen.** Bei allen vier Baukörpern endet die statisch nutzbare Kontaktachse von Außenwand 1 jeweils 37,5 mm vor dem Ende einer Öffnung. Betroffen sind vier Türen und zwölf Fenster. Die erste Ebene heißt im CAD „6. Obergeschoss“ und bildet im übergebenen Teilmodell die Basis. Die Lage der Öffnungen, den Anschluss, die Geschosszuordnung und das tatsächliche Auflager unter den vier Bodenplatten prüfen. Der Statikdienst meldet den Konflikt am Wandende und kürzt die Öffnungen nicht automatisch.

## Prüfstände und Aussagegrenzen

| Größe | [CAD 113](http://localhost:8200/editor/project=prj_4277423202a1477596dbc648/schallschutz) | [CAD 422](http://localhost:8200/editor/project=prj_e49aae498f1e4309bbc75544/schallschutz) |
|---|---:|---:|
| Gebäude / Geschosse insgesamt | 1 / 7 | 4 / 16 |
| CAD-Wände / Bodenplatten / Geschossdecken / Abschlussdecken | 280 / 1 / 6 / 1 | 576 / 4 / 12 / 4 |
| Schallheft / nicht zugeordnete Eingaben im gespeicherten Stand | 5 / 0 | 0 / 0 |
| Offene Schallpositionen, inklusive Wandabschnitten | 461 | 863 |
| Offene Wandabschnitte / Deckenrichtungen | 91 / 180 | 128 / 312 |
| Offene Schallpositionen nach Testzuordnung | 461 | 861 |

Die App hat die Schallhefte zu den unveränderten Core-Revisionen neu gerechnet und gespeichert. Die bestätigten Zuordnungen T1,2 und S9 in Heft 5 blieben erhalten. Der Profilstand in diesem Heft ist veraltet. Bei CAD 422 fehlt das Profil. Die Zahl offener Positionen enthält fachliche Abklärungen. Bedarfsklärungen und veraltete Eingaben sind getrennte Status.

Für die Vergleichsvariante wurden je acht reale CAD-Typen in einer zurückgerollten Library-Transaktion versioniert und über den CAD-Adapter im Arbeitsspeicher gebunden. Geprüft wurden die erneute Serialisierung, Versionskonflikte, fehlerhafte Dicken, das Lösen der Bindung, die Chrome-Oberfläche, die drei Fachrechnungen und die Schall-PDFs. Die Arbeitsstände enthalten keine dauerhafte Testzuordnung. Eine Freigabe und ein Speichervorgang aus einer angemeldeten Benutzersitzung bis zur Projektablage waren kein Teil des Tests.

**Bei Übernahme in CAD 113** erzeugt die Umstellung der beiden bereits im Schallheft belegten Wandtypen auf Library-Versionen neue Typkennungen. Die zwei bisherigen Eingaben erscheinen dann als nicht zugeordnet. Die Produktwerte kommen danach aus CAD. Die alten Bestätigungen gehen nicht automatisch auf neue Typen über.

## Stoßstellen und Schallwege

| Beobachtung im gespeicherten Modell | CAD 113 | CAD 422 |
|---|---:|---:|
| Wandabschnitte / betrachtete seitliche Enden | 238 / 476 | 464 / 928 |
| T mit beidseitigen Flanken / Kreuz | 126 / 0 | 256 / 64 |
| Einseitige T-Anschlüsse / ungeklärte Enden | 217 / 133 | 384 / 224 |
| Seitliche Enden mit Kij für drei starre Wege | 7 | 16 |
| Wand-Flankenwege vor / nach der Änderung | 924 / 945 | 576 / 624 |
| Deckenrichtungen mit vollständig zugeordnetem Rand vorher / jetzt | 72 / 84 | 144 / 192 |
| Decken-Flankenwege vorher / jetzt | 504 / 1.152 | 360 / 576 |
| Wand- / Decken-Flankenwege in der Vergleichsvariante | 945 / 1.152 | 1.872 / 2.016 |

Gezählt werden die Enden jedes Wandabschnitts. Ein Kreuz kann dadurch mehrfach erscheinen. W10.1 und W10.2 in CAD 422 treffen am selben Kreuz auf W26 und W36. Die Öffnung in einer der Flanken verhindert dort die automatische Berechnung. Am anderen Ende von W10.2 erkennt der Dienst die beiden getrennten Treppenraumwände als T-Stoß. Der Test mit umgekehrten Flankenachsen und vertauschter Übertragungsrichtung umfasste alle 702 Wandabschnitte.

Die Rechnung prüft Raumkanten, Achsen, Wandfortsetzung, Höhe und Öffnungen. Für die automatischen starren Ansätze müssen die Flanken symmetrisch und hinreichend belegt sein. Insgesamt betreffen Öffnungen in den Flanken 338 seitliche Enden. Weiterhin benötigt werden Anschlussdetails für einseitige Stöße, unterbrochene Flächen, Fenster- und Türanschlüsse sowie produktbezogene Werte für hochwärmedämmende Außenwände. Siehe [Schlagmann, Baulicher Schallschutz](https://www.schlagmann.de/media/upload/service/download/BaulicherSchallschutz.pdf#page=67).

**Kein vollständiger automatischer Luftschall-Gesamtwert** entsteht in den geprüften Wand- und Deckenkontakten. Fehlende Wege werden weder zu null gesetzt noch in eine positive Bewertung umgedeutet. Für Trittschall fehlen insbesondere die Bestätigung starrer Anschlüsse, Flankenmassen und Unterdecken für K sowie der zum CAD-Stand passende Tragwerksbezug für KT. In keinem der Projekte war ein Statikheft gespeichert. Raumnutzungen, Schutzziele und Stichtag bleiben fachlich zu bestätigen.

## Bodenaufbauten der Vergleichsvariante

| Schicht von oben | 160 mm | 170 mm |
|---|---:|---:|
| Holzbelag | 10 mm | 10 mm |
| Zementestrich | 60 mm | 60 mm |
| Floorrock Acoustic CP3 | 30 mm | 30 mm |
| EPS 032 als Ausgleich | 60 mm | 70 mm |
| Ausbau G ohne Rohbau | 1,419 kN/m² | 1,421 kN/m² |

Die CAD-Höhen sind belegt. Materialwahl und Schichtfolge sind veränderbare Vorschläge. Der Rohbau folgt separat mit 200 mm Geschossdecke oder 250 mm Bodenplatte. Der Ansatz setzt eine einzige durchgehende wirksame Feder, geeigneten Lastausgleich und eine schallbrückenfreie Ausführung voraus. Für die Last ist die CP3-Dichte mit 130 kg/m³ als Planungsannahme angesetzt. Die [Produktangaben zu CP3](https://www.rockwool.com/de/floorrock-acoustic-cp3/) und der [Anwendungsbereich des Estrichansatzes](https://www.schlagmann.de/media/upload/service/download/BaulicherSchallschutz.pdf#page=40) sind vor Verwendung mit der vorgesehenen Ausführung abzugleichen.

Aus 120 kg/m² Estrichmasse und 19 MN/m³ dynamischer Steifigkeit ergibt sich eine prognostizierte Verbesserung von 29,7 dB. Bei zugeordnetem Aufbau wurde sie für alle 492 Richtungen aus dem jeweiligen Senderboden übernommen. Sie ist kein resultierender Trittschallpegel. Die Energieprüfung hatte für alle 23 Böden vollständige Schichtwiderstände. Mit XPS 032 als gekennzeichneter Annahme unter der Bodenplatte ergeben sich Schicht-U-Werte von rund 0,139 und 0,145 W/(m²K) für CAD 113 bzw. 422. Die erdberührte Gesamtsituation ist separat zu bewerten.

## Mauerwerksstatik

| Produkt laut Herstellerdaten | fₖ in MPa | Wichte in kN/m³ | E als Kurzzeitansatz in MPa |
|---|---:|---:|---:|
| [S-Pz 175, 240 und 300, Klasse 8](https://www.schlagmann.de/media/upload/service/datenblaetter/Schallschutz/S-Pz.pdf) | 4,4 | 20 | 4.840 |
| [T1,2 mit 115 mm](https://www.schlagmann.de/media/upload/service/datenblaetter/Planziegel-innen/T1-2.pdf) | 4,7 | 13 | 5.170 |
| [S9 mit 365 mm](https://www.schlagmann.de/media/upload/service/datenblaetter/Planziegel-aussen/S9.pdf) | 6,8 | 10 | 7.480 |

Die S-Pz-Füllung trägt zum Gewicht bei. Für den Druckwiderstand zählt allein der Ziegelkörper. E wird mit [1.100 × fₖ als Rechenansatz für Ziegelmauerwerk](https://www.ziegel.de/sites/default/files/2024-06/Erbebensicher_bauen_2024_Web__1.pdf#page=37) gebildet. Eigene E-Vorgaben haben Vorrang. Die nichttragenden 115-mm-Wände erhalten keinen Drucknachweis.

Das gekoppelte Modell umfasst die automatisch geplanten Wände und Platten bei festen CAD-Dicken. Es nutzt die vorhandenen Lastansätze, einschließlich der Ersatzlast auf der Abschlussdecke. Separat modellierte Dachtragwerke, örtliche Lastfestlegungen und eine fachliche Freigabe fehlen. Der erste Lauf nutzte die Einzelkombination, der zweite die GZT- und GZG-Lastfallhülle.

| Ergebnis der Auswertung | CAD 113 | CAD 422 |
|---|---:|---:|
| Tragende Wände mit produktbezogener Auswertung | 112 | 192 |
| Ungültige Außenwände | 0 | 16 |
| Einzelkombination · lokaler Druckvergleich überschritten | 0 | 8 |
| Lastfallhülle · lokaler Druckvergleich überschritten | 8 | 8 |
| Lastfallhülle · Wandpositionen mit überschrittenem Pfeilerwiderstand | 17 | 16 |
| Biegeprüfung auffällig | 6 Geschossdecken und 1 Bodenplatte | 4 Bodenplatten |
| Rastervergleich / Hülle vollständig | ja / ja | nein / nein |

Die lokalen Kontaktspitzen und die Pfeilerprüfung betreffen teilweise dieselben Wände und dürfen nicht addiert werden. CAD 422 ist aufgrund der fehlerhaften Auflagergeometrie nur als Diagnose verwertbar. Vor einer Materialentscheidung müssen Geometrie, Lasten, tatsächliche Ziegel, Mörtel, Auflager und Randbedingungen bestätigt und die Berechnung wiederholt werden.

### Wandpositionen mit rechnerischer Überschreitung im Pfeilervergleich

Die Tabellen zeigen die größte Ausnutzung je Wandposition über alle ausgewerteten Pfeiler, Schnitte und Lastkombinationen. Ein Strich bedeutet, dass an dieser Stelle keine Überschreitung ausgewiesen ist.

**CAD 113**

| Position | EG | 1. OG | 2. OG | 3. OG |
|---|---:|---:|---:|---:|
| Außenwand 6 · S9 | 111,7 % | – | – | – |
| Innenwand 1 · S-Pz 240 | 140,4 % | 111,0 % | – | – |
| Innenwand 12 · S-Pz 175 | 161,2 % | 134,5 % | 109,2 % | – |
| Innenwand 16 · S-Pz 240 | 126,2 % | 105,9 % | – | – |
| Innenwand 17 · S-Pz 240 | 108,4 % | 106,8 % | – | – |
| Innenwand 21 · S-Pz 175 | 177,2 % | 155,6 % | 129,8 % | 101,5 % |
| Innenwand 22 · S-Pz 175 | 183,4 % | 136,4 % | 103,5 % | – |

**CAD 422 · unvollständiges Tragmodell**

Die vier Baukörper liefern für die folgenden Positionen jeweils die gleichen vorläufigen Werte. Nach Korrektur von Außenwand 1 ist eine Neuberechnung erforderlich.

| Position | 6. OG | 7. OG |
|---|---:|---:|
| Innenwand 2 · S-Pz 175 | 122,7 % | – |
| Innenwand 7 · S-Pz 175 | 113,5 % | – |
| Innenwand 8 · S-Pz 175 | 177,8 % | 108,9 % |
