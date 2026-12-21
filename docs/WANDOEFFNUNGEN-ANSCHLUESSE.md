# Wandöffnungen und Schallübertragung

Schall 2.10 · 20.12.2026 · [Bedienung der Library](PLANUNGSBEREICH.md#bauteilaufbauten) · [Vergleichsstand 2.9](BAUTEILAUFBAUTEN-PRUEFUNG.md)

## Zuerst Außenwand 1 in CAD 422 prüfen

In jedem der vier Baukörper reicht auf der ersten modellierten Ebene (6. OG) eine Tür und im 7., 8. und 9. OG jeweils ein Fenster **37,5 mm über das nutzbare Wandende** hinaus. Betroffen sind 16 Öffnungen. CAD und Statik berechnen dieselbe Abweichung. Wandanschluss, Achse, Öffnungsmaße und Lage im CAD prüfen. Das System verschiebt oder verkleinert keine Öffnung. Ein Verschieben um den genannten Betrag allein belegt weder Auflager noch Tragfähigkeit.

In CAD die Wand oder Öffnung wählen. In Schall zeigt **Prüfstatus** die Konflikte rot. **Berechnungen → Modellprüfung** nennt Position, Geschoss und Abweichung, auch im PDF. Die Prüfung umfasst die Lage auf der Achse, die zugeschnittenen Wandkörper einschließlich Unterbrechungen, die Höhe und Überschneidungen von Türen und Fenstern in derselben Wand. Die Toleranz beträgt 2 mm. Sturz, Mindestpfeiler und konstruktive Randabstände sind gesondert nachzuweisen.

## Gespeicherte Projekte

| Größe | [CAD 113](http://localhost:8200/editor/project=prj_4277423202a1477596dbc648/schallschutz) | [CAD 422](http://localhost:8200/editor/project=prj_e49aae498f1e4309bbc75544/schallschutz) |
|---|---:|---:|
| Schallheft | 5 | 0 |
| Türen / Fenster | 92 / 104 | 196 / 268 |
| Plausible / geprüfte Öffnungen | 196 / 196 | 448 / 464 |
| Vollständige Luftschallprognosen an Decken / Richtungen | 84 / 180 | 0 / 312 |
| Davon Dn,w / R′w | 72 / 12 | 0 / 0 |
| Berechnete Wandflankenwege ohne Gesamtwert | 1.008 | 624 |
| Berechnete Deckenflankenwege ohne Gesamtwert | 1.584 | 720 |
| Vollständige Wandprognosen / Abschnitte | 0 / 238 | 0 / 464 |
| Offene Positionen einschließlich Wandabschnitte | 461 | 863 |

Beide Hefte wurden automatisch neu berechnet und gespeichert. CAD-Revisionen, Eingaben und Zuordnungen blieben erhalten. In Heft 5 sind S9 und T1,2 für Schall hinterlegt. S-Pz 240 ist dort ein Produktvorschlag. In CAD 422 sind die Außenwand mit 365 mm und die Innenwand mit 115 mm noch keinem eindeutigen Produkt zugeordnet. Die beiden Projekte besitzen keine dauerhaften Library-Bindungen im CAD. Die Anzahl offener Positionen enthält ganze Prüffälle, etwa die gemeinsame Luft- und Trittschallprüfung. Eine vollständige Luftschallrechnung allein schließt den Prüffall nicht ab.

## Vergleich mit zugeordneten Library-Aufbauten

Für jedes Projekt wurden acht Typen aus der realen CAD-Geometrie über den Library-Dienst versioniert und über den CAD-Adapter im Arbeitsspeicher gebunden. Die Transaktionen wurden zurückgerollt. Verwendet wurden unter anderem S9 365, T1,2 115, S-Pz 175 und 240 sowie Stahlbeton. Die Auswahl ist eine Vergleichsvariante. Für die tatsächliche Ausführung sind Produkte und Anschlussbedingungen zu bestätigen.

| Ergebnis der Vergleichsrechnung | CAD 113 | CAD 422 |
|---|---:|---:|
| S-Pz 240 mit 245 mm Einbindung in S9 365 | 14 | 16 |
| T1,2 115 an S9 365 ohne passenden Prüfbericht | 42 | 96 |
| S9 an 200-mm-Stahlbetondecke, gezählt je Richtung und Randsegment | 228 | 432 |
| Vollständige Luftschallprognosen an Decken | 84 | 192 |
| Vollständige Wandprognosen | 0 | 32 |
| Offene Positionen einschließlich Wandabschnitte | 461 | 797 |

In CAD 422 betreffen die 32 Wandprognosen W10.1 und W10.2. Auf der ersten modellierten Ebene des ersten Baukörpers ergeben sich in der Variante R′w von 55,26 und 56,87 dB. Die Ergebnisse enthalten keinerlei Freigabe. Bei der Übernahme in CAD 113 erhalten die beiden bisher in Schall zugeordneten Wandtypen neue Kennungen. Die bisherigen beiden Bestätigungen sind dann neu zu prüfen.

## Rechenansatz und Grenzen

* Der Dienst schneidet jede Öffnung auf die jeweilige Raumseite zu und zieht die Vereinigungsfläche einmal ab. An Decken zählt nur die Unterbrechung am tatsächlichen Anschluss. In CAD 113 bleiben an einer Außenwand von 3,5675 m nach Abzug von 1,2600 m noch 2,3075 m Kopplungslänge. Eine Öffnung direkt im Wandstoß oder eine nicht auswertbare Restfläche sperrt den automatischen Ansatz. [Schlagmann, S. 87–88](https://www.schlagmann.de/media/upload/service/download/BaulicherSchallschutz.pdf#page=87)
* Der [S9 365](https://www.schlagmann.de/media/upload/service/datenblaetter/Planziegel-aussen/S9.pdf) wird mit dem Produktwert von 52,2 dB geführt. Für die Stoßstelle sind 825 kg/m³ und Putzmassen von innen 15 und außen 18 kg/m² angesetzt. Daraus folgen 334,125 kg/m² als Planungsannahme. [Massenansatz, S. 51–52](https://www.schlagmann.de/media/upload/service/download/BaulicherSchallschutz.pdf#page=51)
* Der CAD-Wandkörper bestimmt die Einbindetiefe. Bei 245 mm Einbindung und 120 mm Restwand wird ein starrer T-Stoß ohne pauschalen Einbindebonus angenommen. Bei stumpf angeschlossener S-Pz 240 wird Ff mit der Lochsteinkorrektur und gegebenenfalls der Flächenkorrektur angesetzt. Der Mindestwert wird je Weg geprüft. [Rechenregeln, S. 65–67](https://www.schlagmann.de/media/upload/service/download/BaulicherSchallschutz.pdf#page=65) und [Ausführungen, S. 80–81](https://www.schlagmann.de/media/upload/service/download/BaulicherSchallschutz.pdf#page=80)
* Symmetrische Prüfwerte erfordern K Ff, K Fd = K Df, Quelle, Geltungsbereich und Bestätigung für alle passenden Anschlüsse der betreffenden Version. Es lag kein solcher projektbezogener Prüfbericht vor. Die automatische Rechnung übernimmt keine freien Zuschläge. Einseitige T-Stöße, versetzte Flanken und unklare Teilflächen bleiben zu untersuchen.

## Verbleibende Aufgaben

1. Die 16 Öffnungen in CAD 422 und die Basis des Teilmodells prüfen. Die Statik-Vorberechnung meldet dort außerdem acht Drucküberschreitungen und vier auffällige Bodenplatten. In CAD 113 sind sechs Geschossdecken und die Bodenplatte bei der Biegung auffällig. Diese Meldungen erfordern eine Tragwerksprüfung.
2. Tatsächliche Produkte, Verfüllung, Putz und Anschlussausführungen bestätigen. Für T1,2 an S9 fehlen symmetrische Prüfwerte. Bei abweichenden oder richtungsabhängigen Anschlüssen ist ein gesonderter Ansatz erforderlich.
3. In CAD 113 den veralteten Profilstand prüfen, in CAD 422 das Profil ergänzen. Für beide Projekte Nutzungen, Einheiten, Stichtag, Fußbodenaufbau, Unterdecke und Tragwerksbezug für den Trittschall klären.

Geprüft wurden alle 702 Wandabschnitte mit umgekehrten Flankenachsen und vertauschter Übertragungsrichtung, die Deckenwege in beiden Richtungen, die CAD- und Statikdiagnosen sowie die PDF-Ausgabe der beiden Vergleichsrechnungen. Der Editor wurde in Chrome mit realen CAD-Typen und lokaler Validierung geprüft. Die Versionierung im Dienst wurde separat mit Rücknahme der Testtransaktionen geprüft.
