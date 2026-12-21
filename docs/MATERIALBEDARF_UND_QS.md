# Materialbedarf und Freigaben

## Von der Kalkulation zur Baustelle

1. Im Projekt das LV öffnen und eine Position auswählen. Unter **Urkalkulation → Material → Produkt & Hersteller zuordnen** ein veröffentlichtes oder genehmigtes Library-Produkt suchen oder die Angaben frei erfassen. Der Artikel der Kostenzeile bleibt als eigener Kalkulationsschlüssel erhalten. In der Modellanbindung lässt sich das Produkt auch an der Leistungszeile hinterlegen.
2. Materialansatz je Positionseinheit und dazugehörige Materialeinheit eintragen. 25 m² mit einem Ansatz von 3,1 kg/m² ergeben beispielsweise 77,5 kg. Der Ansatz einer Modellleistung enthält bereits die dort berechnete Zugabe. Ein Preis ist zur Ermittlung des Bedarfs entbehrlich.
3. **Materialbedarf** im LV oder **QS** in der Projektleiste öffnen. QS bleibt wie das LV im VECTOPLAN-Editor. Die direkte Projektadresse lautet `/editor/project=<Projekt-ID>/qs`. Die QS lädt das ausgewählte LV beim Öffnen, beim Wechsel und über **Aktualisieren**. Die Auswahl beschränkt sich auf einen LV-Stand, damit Angebots- und Vertragskopien nicht gleichzeitig zählen. Verwendet wird der aktuelle Entwurf, ersatzweise der aktuelle Vertragsstand. Archivierte LVs und entfernte Positionen sind ausgenommen.
4. Über **+ Material** oder **+ Konzept** einen Bauabschnitt angeben. Ein Material kann mehrere Positionen umfassen. Für eine Vorlage im Fachwiki **Ins Projekt übernehmen** wählen und in der Server-App das Projekt auswählen. In QS kann man auch direkt aus der Library, über einen Wiki-Pfad oder frei einen Entwurf erstellen. Beim Übernehmen aus dem Wiki öffnet sich die Projektauswahl im Dialog. Im Editor den Materialbezug oder einzelne LV-Positionen auswählen. Unter **Weitere Unterlagen verknüpfen** lassen sich bis zu fünf weitere Dokumente mit dem Entwurf speichern.
5. Die tatsächliche Einreichung dokumentieren. Berechtigte Projektverwalter tragen die Entscheidung mit dem Nachweis ein. Eine Statusänderung verschickt keine Nachricht. Änderungen an der Ausführung erhalten einen neuen Stand im Entwurf. Die vorherige Entscheidung bleibt im Verlauf.

## Fachwiki und verknüpfte Unterlagen

Die Übersicht unter `/wiki` zeigt die veröffentlichten deutschen Dokumente. Über **Wiki.js öffnen** gelangt man zur bisherigen Wiki-Oberfläche. Redaktionelle Änderungen erfolgen weiterhin in Wiki.js mit den dortigen Rechten. Vorhandene Seiten und Adressen bleiben erhalten.

| Dokumentart | Beispielpfad | Optionales Schlagwort für bestehende Seiten |
| --- | --- | --- |
| Fachbeitrag | `baupraxis` | `typ-beitrag` |
| Ausführungskonzept | `konzepte/pcc-einbau` | `typ-konzept` |
| Verarbeitungsanleitung | `anleitungen/verarbeitung` | `typ-anleitung` |
| Technisches Datenblatt | `datenblaetter/baustoff` | `typ-datenblatt` |
| Produkt | `produkte/baustoff` | `typ-produkt` |

Das Schlagwort für die Dokumentart hat Vorrang vor dem Pfad. Mit `vorlage` kennzeichnet die Redaktion ein Muster. Ein gemeinsames Schlagwort wie `thema-pcc` oder `gewerk-abdichtung` verbindet die Unterlagen. Auf der Artikelseite erscheint dann **Zugehörige Dokumente**. QS sortiert Treffer nach Gewerk, gemeinsamen Schlagworten, `produkt-<Library-UID>`, `hersteller-<Hersteller-UID>` und dem direkt hinterlegten Wiki-Pfad nach vorne. IDs kleinschreiben, Leerzeichen mit Bindestrichen ersetzen und Umlaute ausschreiben. Zuordnungen werden erst beim Speichern des Entwurfs verbindlich.

Die mitgelieferten fünf Vorlagen dienen der Erfassung. Sie enthalten keine Herstellerwerte oder fachlichen Freigaben. Die Redaktion legt konkrete Dokumente unter eigenen Pfaden an. Projektangaben gehören in den Entwurf in QS. Wiki-Quellen werden mit ihrem damaligen Inhalt und Änderungszeitpunkt gespeichert. Bei Änderungen zwischen Auswahl und Speichern muss die betroffene Quelle erneut geladen werden.

## Mengenermittlung

Die Reihenfolge zur Bestimmung des Gewerks ist die explizite Angabe in der Materialzeile, das Gewerk der verknüpften Leistung und schließlich der übergeordnete LV-Titel, auch bei dazwischenliegendem Abschnitt. Fehlt die Zuordnung, erscheint der Bedarf unter **Ohne Gewerk**.

Die Gruppierung hält Gewerk, Produktidentität, Hersteller, Artikel, Wiki-Bezug und Einheit auseinander. Die Berechnung verwendet Dezimalzahlen. Fehlende Faktoren, Einheiten oder Mengen lassen den Gesamtwert offen. Bekannte Teilmengen werden gesondert angezeigt. Null ist ein gültiger Wert. Es gibt keine automatische Umrechnung zwischen Gebinden, kg, m² oder m³. Positionen ohne Materialansatz werden zur Prüfung aufgelistet. Ein Hersteller wird niemals aus einem Positionstext geraten.

## Dienste und Rechte

- Die Server-App lädt im Arbeitsbereich über `/ui/project/<public_id>/qs` den internen Dienst `vectoplan-qs`. Sie prüft Mitgliedschaft und Rechte pro Aufruf und signiert Projekt, Rolle und Nutzdaten. Der Browser erhält keine Dienstschlüssel. Öffentliche Ansichten und Demoprojekte haben keinen Zugang.
- LV liefert über `/v1/qs/materials` eine preisfreie Auswertung. Die Library liefert über `/api/v1/material-products` aktive sichtbare Produkte mit Herstellerkennung. Ein optionaler `metadata.wiki_path` ist der deutsche Seitenpfad ohne Sprachpräfix.
- Der Wiki-Orchestrator liefert unter `/api/v1/qs/pages` nur veröffentlichte deutsche Seiten. QS speichert die Quelle mit Artikel-ID, Änderungsdatum und Inhalt getrennt vom Projekttext. Die Verbindung zum Wiki ist lesend.
- Die Freigabelogik liegt im QS-Dienst. Filecloud hält den aktuellen QS-Eintrag, die unveränderlichen fachlichen Stände und die Excel-Übersicht. Die Schnittstelle `/api/v1/quality/workflow` prüft zusätzlich zur Dienstberechtigung das projektbezogene Filecloud-Ticket. Bereits vorhandene Filecloud-Einträge werden als Bestand angezeigt. Änderungen daran erfolgen über den bisherigen Filecloud-Weg.
- Ein bestätigter Stand wird über den gemeinsamen Projektdatei-Client als versionierte JSON-Datei unter dem Ablageziel **Qualitätssicherung** veröffentlicht. Bei einem Konflikt bleibt der fachliche Eintrag erhalten. Im Eintrag **Ablage erneut versuchen** wählen. Nur ein abgelegter Stand kann weiterbearbeitet werden.
- Ein geänderter Materialbedarf wird beim erneuten Abruf gekennzeichnet. Bei einer geänderten Produktidentität entsteht eine andere Materialgruppe. Der bestehende Nachweis bleibt im Freigabeverzeichnis.

## Betrieb und Prüfung

Der JANY-Starter leitet die drei dienstspezifischen Schlüssel für Gateway, Datenzugriff und Wiki aus der Installation ab. Bei getrennten Compose-Installationen dafür `VECTOPLAN_QS_GATEWAY` in App und QS, `VECTOPLAN_QS_SECRET` in QS, LV, Library und Filecloud und `VECTOPLAN_QS_WIKI_KEY` in QS und Wiki-Orchestrator setzen. Jeweils unabhängige Zufallswerte mit mindestens 32 Zeichen verwenden. Dann die internen Dienstadressen, die öffentliche Server-App-URL (`VECTOPLAN_APP_PUBLIC_URL`), die Plattform-URL (`VECTOPLAN_PLATFORM_PUBLIC_URL`) und die Wiki-URL konfigurieren.

Die LV-Migration `ea97cf182310` ergänzt eine optionale JSON-Spalte. Filecloud ergänzt beim Schema-Start die Tabelle `quality_events`. Es ist keine eigene QS-Datenbank nötig.

Aus dem Serververzeichnis mit installierten Testabhängigkeiten der Dienste ausführen.

```sh
python scripts/sync_project_files.py --check
python scripts/test_qs.py
```

Der zweite Test startet kurzzeitig lokale HTTP-Dienste mit getrennten Testdatenbanken. Er prüft die Berechnung, die Projektgrenzen, die Ablage, konkurrierende Stände und einen vollständigen Freigabeverlauf. Die Tests unter `services/vectoplan-qs/tests` prüfen zusätzlich den Wiki-Import und den Schutz gegen veraltete Auswertungen.
