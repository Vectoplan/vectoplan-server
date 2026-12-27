# 00.03 · Ein Projekt über sechs Dienste

Der Prüfstand basiert auf [00.02](00_02_MODELLVERTRAG.md). Die neue Integrationsprüfung verwendet ein gespeichertes App-Projekt mit einem Eigentümer und einem lesenden Mitglied. Die Dienste laufen lokal über HTTP mit getrennten Datenbanken. Der Test gibt die Identität des externen Anmeldedienstes vor. Die App ermittelt die Zugriffsrechte aus der Projektmitgliedschaft.

## Modell und Berechtigungen

| Dienst | Aufgabe und Grenze |
|---|---|
| App | Liest die Projektrolle, erstellt die bestehenden CAD- und Editor-Zugänge und gibt bei Schreibzugriff ein zusätzliches zweckgebundenes Filecloud-Ticket im URL-Fragment aus. Die Firma stammt aus dem Projekt. |
| Editor | Tauscht das App-Ticket gegen ein projektspezifisches HttpOnly-Cookie. Prüft Projekt, Welt und Befehlsrecht. Gibt nur die bestätigten Projektbezüge, die CAD-Berechtigung und beim Schreiben das gesonderte Filecloud-Ticket an CAD weiter. |
| CAD | Prüft die projektgebundene Lese- oder Schreibberechtigung. Sendet Modell und Bezüge an Core. CAD bleibt für beide Clients der einzige Herausgeber von `vectoplan-cad/design` mit der Core-Projekt-ID als Objekt-ID. |
| Core | Vergleicht die mitgegebenen App-, Chunk- und Welt-IDs mit der Zuordnung des Core-Projekts. Speichert Revision und offenen Auftrag im selben Datenbankabschluss. Der interne Zugriff auf den nächsten Auftrag und die Quittierung verlangen die CAD-Dienstkennung und den konfigurierten Schlüssel. |
| Chunk | Liefert über die echte Platzierungsroute auch bei Einzelzellen ohne Grundfläche die Instanz-ID einer ausdrücklich gekennzeichneten CAD-Projektion. |
| Filecloud | Verifiziert das App-Ticket. Es gilt für ein einzelnes CAD-Projektmodell mit passender Objekt-ID und positiver Quellrevision. Es kann weder eine Browser-Sitzung eröffnen noch andere Dokumentarten oder Ordner freigeben. |

Der externe CAD-Zugang gilt wie bisher vier Stunden. Das Ablageticket gilt maximal 15 Minuten. Es wird nur bei Schreibzugriff und bestätigter Identität ausgestellt. Für direkte CAD-Zugriffe bleibt der bestehende berechtigte Sitzungsweg verfügbar. Auf dem Editor-Weg werden keine Editor-Cookies, Bearer- oder Dienstschlüssel als Filecloud-Berechtigung weitergereicht. Ein abgelaufenes Ablageticket erfordert das erneute Öffnen über die App und einen Wiederholungsversuch. Ohne bestätigte Unternehmenszuordnung kann Filecloud die Datei zurückweisen.

## Ausfall und Wiederaufnahme

1. CAD wählt beim Core-Modellaufruf die Zustellung über `delivery=1`. Ein bestätigtes PUT legt die Modellkopie und ihren Fingerabdruck in `cad_deliveries` ab. Pro Core-Projekt und Revision gibt es maximal einen Auftrag. Zugangsdaten gehören weder in diese Tabelle noch in den lokalen CAD-Entwurf.
2. CAD liest den ältesten offenen Stand aus Core, erstellt das Dokument über den gemeinsamen Projektdatei-Client und übergibt die Revisionsnummer als Sequenz. Eine erfolgreiche Antwort muss auch die passende Prüfsumme enthalten.
3. Core entfernt nur den passenden quittierten Eintrag. Geht die Antwort verloren, kann derselbe Inhalt erneut eintreffen. Der bestehende Versionsschutz in Filecloud verhindert die doppelte Dateiänderung.
4. Eine fehlende Berechtigung oder ein Zustellfehler lässt die gespeicherte Core-Revision und den offenen Auftrag bestehen. Beide Clients zeigen die offene Ablage. Der ETag des Editors berücksichtigt eine Änderung des Zustellstatus auch bei gleichbleibender Modellrevision.
5. Schreibberechtigte können über die Anzeige erneut zustellen. CAD verwendet `POST …/cad-model/delivery`, der Editor den Befehl `retryDelivery` mit aktueller Revision. Eine erneute Zustellung erzeugt keine neue Modellrevision. Auch der nächste berechtigte Speichervorgang arbeitet den Rückstand ab. Pro Aufruf werden höchstens acht Einträge verarbeitet, in aufsteigender Reihenfolge. Es gibt keinen unbeaufsichtigten Hintergrundversand mit gespeicherten Nutzerzugängen.

Ein lokaler CAD-Entwurf vor einem erfolgreichen PUT ist von einem offenen Filecloud-Auftrag nach dem PUT zu unterscheiden. Bei Netzwerkunterbrechung kann der Browser den vorgemerkten Stand beim Online-Ereignis senden. Ist zwischenzeitlich eine andere Revision gespeichert, bleibt der eigene Entwurf zur Sicherung im Browser erhalten. Bei expliziter Zugriffsverweigerung wird ein zwischengespeicherter Stand nicht als zugängliches Projekt geöffnet.

## Betrieb und Migration

Vor der Umstellung muss Core die zusätzliche Tabelle `cad_deliveries` besitzen. Bei aktiver automatischer Schemaerstellung wird sie beim Start angelegt. Bei manueller Schemaverwaltung legt das bestehende `python scripts/bootstrap_db.py` aus dem Core-Verzeichnis fehlende Tabellen an. Zuerst Core, Filecloud und Chunk bereitstellen, dann CAD, Editor und App gemeinsam aktualisieren. Die neuen Aufträge entstehen ab der Umstellung. Historische Revisionen werden nicht nachträglich veröffentlicht.

App und Filecloud benötigen dasselbe konfigurierte `VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET`. Die vorhandenen CAD/Core- und Editor-Zugangsschlüssel bleiben erforderlich. Die Firmenablage und ihr Ziel werden ausschließlich in Filecloud konfiguriert. Für längere Ausfälle den Umfang der offenen Einträge beobachten. Die Tabelle enthält pro ausstehender Revision eine vollständige Modellkopie.

## Abnahme wiederholen

Im Server-Verzeichnis mit eingerichteten Dienstabhängigkeiten und Node ausführen. Für den erweiterten Lauf werden zusätzlich die installierten Editor-Entwicklungsabhängigkeiten, Docker Compose und Playwright mit Chromium benötigt.

```powershell
python scripts/test_project_roundtrip.py
python scripts/check_integration.py --project --compose --browser
```

Der [gemeinsame Test](../scripts/test_project_roundtrip.py) verwendet getrennte IDs für App-Projekt, Core-Projekt, Chunk-Projekt, Universum und Welt. Er startet sechs Prozesse mit freien lokalen Ports. Für App und Chunk werden die produktiven Berechtigungs- und Workspace-Funktionen bzw. die Platzierungsroute in einer Testanwendung verwendet. Der Test legt ein echtes Chunk-Ereignis an und bildet PostgreSQL-JSON-Funktionen in SQLite nach. Die übrigen vier Dienste verwenden ihre App-Factories. Der [Offline-Test](../tests/project_offline.cjs) führt das CAD-Entwurfsmodul mit simuliertem Browser-Speicher und echten HTTP-Anfragen aus.

| Prüfung | Beobachtung |
|---|---|
| Identität | Lesendes Mitglied kann öffnen. Schreibversuche, fremde Welt, falsches App-Projekt und abgelaufener CAD-Zugang werden abgewiesen. Für ein anderes Chunk-Projekt fehlt die Sitzung, was 401 ergibt. |
| Revision 1 | CAD legt den Entwurf an. Der Editor öffnet dieselbe Wand. Die Weltprojektion und das CAD-Bauteil ergeben genau eine Wand mit 12 m². |
| Revision 2 | Der Editor speichert bei Filecloud-Ausfall. CAD und Editor sehen die offene Ablage. Nach verlorener Quittung und erneuter Zustellung existiert genau eine passende Version. |
| Revision 3 | Zwei parallele HTTP-Änderungen auf derselben Basis ergeben einen Erfolg und einen Konflikt mit 409. |
| Revisionen 4 und 5 | Ohne Ablageberechtigung stehen beide Änderungen an. CAD stellt sie mit gültigem Ticket in korrekter Reihenfolge zu. |
| Revisionen 6 und 7 | Die lokale CAD-Änderung wird nach Rückkehr gespeichert. Bei der nächsten Offline-Änderung kommt der Editor zuvor. Der lokale Konflikt überschreibt die Serverfassung nicht. Filecloud enthält sieben Versionen einschließlich der aktuellen Fassung. |
| Fehlergrenzen | Eigene Tests prüfen den Transaktionsabbruch, wiederholte oder falsche Quittungen, abgelaufene Tickets, unzulässige Dokumentarten und den Ausschluss einer Filecloud-Sitzung. |

## Übergabe an 00.04

Die 12-m²-Wand belegt die eindeutige Mengenherkunft einer expliziten Projektion. Für die freien Netze aus 00.02 stehen weiterhin sieben Prüfhinweise aus. Die sieben Hinweise betreffen zwei Würfel, eine senkrechte Fläche und vier Träger. Bei der nächsten Stufe sind insbesondere überlappende Teilkörper, manuelle Körper, technische Rezeptteile, Grundrisse, Fassaden, Import und der jeweilige Ursprung der Fachmengen getrennt zu prüfen. Der lokale Durchlauf deckt keine Live-Anmeldung, keinen PostgreSQL-Lasttest und keine Synchronisierung in ein externes Firmenverzeichnis ab.
