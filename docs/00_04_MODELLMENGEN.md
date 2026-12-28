# 00.04 · Modellmengen von CAD und Editor bis ins LV

Der Stand baut auf [00.02](00_02_MODELLVERTRAG.md) und [00.03](00_03_PROJEKTDURCHLAUF.md) auf. Eine Modellrevision, ein Mengenstand und ein bestätigter LV-Abgleich können unterschiedliche Versionsnummern haben. Die Versionsnummer der LV-Verknüpfung ändert sich auch beim Pausieren. Die Historie zeigt, welche Mengen tatsächlich übernommen wurden.

## Arbeitsweise im Projekt

1. Den Entwurf in CAD oder im Editor speichern. Im Baukosten-LV **Modellmengen übernehmen** öffnen und die Gruppen aufklappen. Bei freien Körpern und Importen das LV-Ziel selbst wählen. Die geometrische Menge allein legt weder ein Produkt noch einen Preis fest.
2. In der Einzelansicht Geschoss, Bauteilkennung, Herkunft und Einheit prüfen. Bei einer Instanzreihe bleibt jedes Mitglied einzeln nachvollziehbar. Die Oberfläche eines geschlossenen Körpers dient als Kontrollwert. Für die Abrechnung nach Volumen gilt das Körpervolumen. Eine einzelne ebene Fläche hat nur eine Seite im Aufmaß.
3. Meldet eine Gruppe **Überlagerung im CAD auflösen**, zeigt sie keine übernehmbare Summe. Die betroffenen Objektkennungen sind in der aufgeklappten Ansicht sichtbar. Die Lage korrigieren oder bei einem gemeinsamen Bauteil in CAD ausdrücklich vereinigen. Die neue Geometrie speichern und den Abgleich aktualisieren. Dauerhaft getrennte, sich nur berührende Körper dürfen beide zählen.
4. Eine neue Position entsteht erst durch Bestätigung. Bei einer späteren Überschneidung bleibt die zuletzt verknüpfte Menge geschützt. Eine veraltete Vorschau muss nach einem Modellwechsel erneut verglichen werden. Manuelle Einheitspreise und eine bewusste Pause bleiben erhalten. Siehe auch [LV-Betrieb](MODELLMENGEN_BETRIEB.md).

## Verantwortung und Datenfluss

| Herkunft | Regel |
|---|---|
| CAD und Editor | Beide schreiben denselben Entwurf. Die Position berücksichtigt Planmaßstab, Geschoss, Basishöhe und die Bearbeitung um den Mittelpunkt der Modellkontur. Die Geometrie einer Instanz enthält bereits ihre Anordnung. |
| Core | Liefert über `GET /api/v1/projects/by-app/<id>/quantities` die physikalischen Werte. `source.version = 2` erneuert den ETag auch bei unveränderter CAD-Revision. Der Stand enthält Core-, Chunk-Projekt-, Universums- und Weltbezug, Chunk-Fingerabdruck, Koordinatenrahmen und Importstand. |
| Chunk | Wiederholte Zellen eines Objekts geben einen Beitrag. Eine referenzierte CAD-Projektion ist kein zusätzliches Bauteil. Eine unabhängige Wand behält ihren eigenen Beitrag. Eine widersprüchliche Geometrie derselben ID verhindert einen unvollständigen Auszug. |
| Grundriss und Rezept | Wandmengen berücksichtigen die Vereinigung der Öffnungsabzüge. Ein technischer Stab mit Hüllmaß erhält daraus kein pauschales Stahlgewicht. Ein Gebäude- oder Rezeptanker erzeugt keine weitere Menge. |
| Fassade und Import | Die aktive Fassadenvariante behält den System- und Bauteilbezug. Importobjekte führen zusätzlich die Dokument-ID. Bei unklarer Transformation bleibt eine ungesicherte Volumenangabe aus. |
| LV | Prüft Einheit und Ziel, summiert Einzelbeiträge vor der Rundung und bewahrt in der Historie Messgröße, Referenzen, Modellstand und Preise. Die Projektauswahl verwendet Geschoss und lokalen Bauteilschlüssel. Ein Welt- oder Projektwechsel sperrt die bestehende Zuordnung. |

Die Mengenzeile führt `sourceKind` mit einem der Werte `manual`, `floor`, `recipe`, `facade`, `chunk` und `import`. Bei freien Geometrien bezeichnen `measureBasis` und `manualAssignment` die geometrische Grundlage und die nötige Zuordnung. `blocked`, `blockReason` und `overlaps` beschreiben die Sperre. Das LV verarbeitet gesperrte Beiträge auch bei explizitem Ziel nicht. Die bestehenden Zugriffsprüfungen, die LV-Transaktion für Projektdateien und die Preisbuchbindung bleiben erhalten. Zusätzliche Datenbanktabellen sind für 00.04 nicht erforderlich.

## Referenzen aus dem gemeinsamen Lauf

| Fall | Geprüftes Ergebnis |
|---|---|
| Sieben freie Geometrien aus 00.02 | Alle sieben IDs haben einen Messwert. Die senkrechte Fläche misst 4 m². Die vier Träger ergeben 4 × 0,2464 m³ = 0,9856 m³, im LV 0,986 m³. |
| Zwei Würfel | Je 1 m³ und 6 m² Oberfläche. Die Überschneidung von 0,5 m³ sperrt beide Beiträge. Die ausdrückliche CAD-Vereinigung ergibt in derselben LV-Position 1,500 m³. |
| Gebäude und Fenster | 18 m² brutto abzüglich 1,56 m² ergeben 16,44 m². Die erneute Fensteränderung im separaten Szenentest ergibt eine Öffnung von 1,32 m². |
| Projektion und native Zellen | Eine technische Glaswand mit 12 m² trotz Chunk-Projektion. Eine unabhängige Wand mit 6 m² trotz zweier belegter Zellen. |
| Fassade und Import | 10,8 m Pfosten der aktiven Fassade. Eine getrennte Bridge-Position mit 1 Stück, geometrischer Kontrollwert 1 m³. |
| Paralleländerung | Unveränderter Auszug liefert 304. Eine überholte Bestätigung liefert 409 und lässt das LV unverändert. |
| LV-Verlauf | Nach dem Trennen der Körper 2,000 m³. Nach Höhenänderung im Editor 2,500 m³. Erneuter Konflikt sperrt den Abgleich. Nach Pause und Bestätigung 3,000 m³, nach ausdrücklicher Vereinigung der ursprünglichen Würfel 1,500 m³. Der manuelle EP bleibt 60 €/m³. |
| Kostennachweis | Der gesonderte Wandfall prüft 27 m², 53 € direkte Kosten je m², 60 € Basis-EP, 72,60 € Angebots-EP, 1.960,20 € netto, X83/X84 und sechs PDF-Varianten. |

## Abnahme wiederholen

Im Serververzeichnis mit installierten Dienstabhängigkeiten, Node, den Editor-Entwicklungsabhängigkeiten und für den erweiterten Lauf Docker Compose sowie Playwright mit Chromium ausführen.

```powershell
python scripts/test_quantity_roundtrip.py --browser
python scripts/check_integration.py --quantities --compose --browser
```

Der [gemeinsame Test](../scripts/test_quantity_roundtrip.py) startet App, CAD, Editor, Core, Chunk, Filecloud, Library und LV lokal. Er liest das gespeicherte Modell über HTTP und prüft das ausgelieferte LV in Chromium. Der Test gibt die Identität des externen Anmeldedienstes vor. Die Test-App ermittelt die Berechtigungen aus der Projektmitgliedschaft. Die Chunk-Testdaten bestehen aus gespeicherten Befehlen und Ereignissen. Der Bridge-Fall startet mit einem vorbereiteten, bereits konvertierten Dokument. App, Chunk und Library verwenden reduzierte Testanwendungen mit den jeweiligen Dienstfunktionen. Der CAD-Browsertest läuft mit einem eigenen Hallenmodell.

## Grenzen und Übergabe an 00.05

Die [neue Geometrieprüfung](../services/vectoplan-core/src/construction/free_quantities.py) gilt für einzelne konvexe ebene Flächen und geschlossene konvexe freie Körper. Sie prüft Ebenheit, gültige Kanten und Orientierung, Volumen und Trennachsen. Sie vergleicht freie Körper untereinander und koplanare freie Flächen untereinander. Die Prüfung umfasst keine allgemeine Verschneidung zwischen Gewerken oder eine automatische Identifikation doppelter Fremdimporte. Offene, konkave, mehrdeutige oder zu komplexe Netze bleiben zur Prüfung offen. Der Auszug ist auf 512 Punkte und 1.024 Flächen je freiem Netz sowie 4.096 Flächeneinträge begrenzt. Bei Überschreitung des gemeinsamen Aufwandslimits für Überlagerungen wird der Abruf abgebrochen.

Für 00.05 stehen der lokale Integrationsstand und der wiederholbare Mengenlauf bereit. Bei Folgeänderungen den Auszug gegen die gespeicherte CAD-Revision und den Weltstand prüfen. Eine Änderung am Berechnungsverfahren braucht eine neue Kennung im Mengenstand. Der lokale Nachweis umfasst keine produktive Anmeldung, keinen PostgreSQL-Lasttest, keinen echten Converter-Lauf und keine externe Firmenablage.
