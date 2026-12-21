# VECTOPLAN Mail

Flask-Dienst für gemeinsame Projektpostfächer mit PostgreSQL, einem internen SMTP-Eingang und Filecloud-Ablage. Die App liefert die Oberfläche über `/ui/project/<project_id>/mail`. Im Intranet öffnet `/editor/project=<project_id>/mail` das Postfach.

## Einrichtung im Projekt

1. Unter **Mail → Einstellungen** wählen Personen mit Organisationsverwaltung und Projektschreibrecht den Anbieter. Bei persönlichen Projekten übernimmt das die Projekteigentümerin oder der Projekteigentümer.
2. **VECTOPLAN-Mailserver** aktiviert die Postfächer der Organisation auf dem gemeinsamen VECTOPLAN-Server. Die Postfächer verwenden kurze, eindeutige Namen auf der Basisdomain, zum Beispiel `bim-zkb@vectoplan.test`. Mit der lokalen Vorgabe `vectoplan.test` ist der Versand auf eingerichtete Projektpostfächer beschränkt.
3. **SMTP und IMAP** verbindet ein dediziertes Sammelpostfach. Der Dienst testet zuerst beide TLS-Anmeldungen. Beim Anbieter müssen die Projektadressen als Absender zugelassen sein und eingehende Mails im Sammelpostfach landen. Der Anbieter muss den tatsächlichen Empfänger im ersten `Delivered-To`-Header verlässlich setzen. Sichtbare An- und Kopiefelder bestimmen die Projektzuordnung nicht.
4. Eine neue Domain gilt für alle Projektadressen der Organisation. Die Historie bleibt im Postfach. Der bisherige Anbieterzugang wird bei erfolgreichem Wechsel ersetzt. Ein erneuter Wechsel erfordert die Zugangsdaten.

Projektmitglieder mit Leserecht können lesen und Originale herunterladen. Schreibberechtigte dürfen senden, antworten, importieren und kategorisieren. Öffentliche Ansichten und Demos haben keinen Zugriff.

## Schreiben und Ablegen

**Neue E-Mail** öffnet den Editor. In An und Cc lassen sich zusammen bis zu 50 Empfänger mit Komma oder Semikolon trennen. Doppelte Adressen werden nur einmal berücksichtigt. Der Editor versendet Klartext und eine formatierte Fassung mit einfachen Text- und Listenformaten. Eingefügter Text übernimmt keine fremden Formatierungen. Weiterleiten übernimmt den Text, Anhänge können separat hinzugefügt werden.

Unbekannte Adressen landen in **Unsortiert**. Filecloud nutzt dafür den bisherigen Schlüssel `allgemein` und die oberste Ebene des Schriftverkehrs. In der Leseansicht stehen zwei getrennte Auswahlen zur Verfügung.

- **Nachricht** ändert allein die Ablage dieser E-Mail.
- **Absender** speichert die Zuordnung für diese Adresse im aktuellen Projekt. Sie gilt für neue und bisher unsortierte Eingänge. **Keine Zuordnung** entfernt die Regel und lässt die bestehende Ablage unverändert. Beim EML-Import hat eine ausdrücklich gewählte Kategorie Vorrang.

## Betrieb

- Beim Projektanlegen reserviert die App die Adresse. Der erste Postfachzugriff wiederholt eine fehlgeschlagene Reservierung. Ein Projektname wie Schillerbrücke erhält den lokalen Teil `schillerbruecke`. Gleichnamige Projekte erhalten einen eindeutigen Zusatz. Eine spätere Umbenennung lässt die Adresse stabil. `init-db` ergänzt die Kurznamen für vorhandene Postfächer. Die bisherigen VECTOPLAN-Adressen bleiben während des VECTOPLAN-Betriebs empfangsbereit. Bereits eingerichtete externe Domains behalten ihre bisherigen Adressen.
- VECTOPLAN stellt Organisationen virtuelle Postfächer in derselben Dienstinstanz bereit. Die Oberfläche dient als Mailclient. Der interne SMTP-Empfänger akzeptiert nur registrierte aktive VECTOPLAN-Adressen. Er leitet fremde Empfänger nicht weiter.
- Der Dienst hört intern auf HTTP-Port 5000 und SMTP-Port 8025. **Port 8025 bleibt intern.** Für echte Zustellung muss ein vorgeschalteter Mailserver die Basisdomain und für alte Adressen auch die bisherigen Organisationsdomains entgegennehmen und an den Dienst zustellen. Die Installation benötigt eine kontrollierte Basisdomain, passende DNS-Einträge und einen freigegebenen Versandrelay. Der vorgelagerte Mailserver übernimmt TLS, Nachrichtenprüfung und Zustellregeln.
- `VECTOPLAN_MAIL_DOMAIN` legt die Basisdomain fest. `VECTOPLAN_MAIL_RELAY_HOST`, `VECTOPLAN_MAIL_RELAY_PORT`, `VECTOPLAN_MAIL_RELAY_USER` und `VECTOPLAN_MAIL_RELAY_PASSWORD` konfigurieren den Versand des VECTOPLAN-Servers. Bei Umstellung von der Testdomain den Server in den Organisationseinstellungen erneut aktivieren.
- Beim externen Anbieter stehen SMTP mit STARTTLS auf 587 oder implizitem TLS auf 465 und IMAP mit TLS auf 993 zur Verfügung. Beim Öffnen und bei Aktualisierung mit Schreibrecht ruft der Dienst bis zu 20 passende Mails pro Abruf ab. Eine sichtbare, nicht bearbeitete erste Postfachseite prüft jede Minute. Das IMAP-Postfach wird schreibgeschützt geöffnet.
- Die EML-Grenze liegt bei 7 MiB. Eine ausgehende Nachricht kann einen Anhang bis 5 MiB enthalten. Bei empfangenen Nachrichten zeigt die Ansicht Klartext. Das Original enthält alle empfangenen Anhänge. Fehlgeschlagene oder unbestätigte Versandversuche müssen geprüft werden, bevor die Nachricht neu versendet wird.
- Im JANY-Intranet erzeugt die Laufzeit getrennte Schlüssel aus dem lokalen Dienstgeheimnis. Im eigenständigen Compose-Betrieb `VECTOPLAN_MAIL_SECRET` für die App und den Maildienst sowie einen separaten `VECTOPLAN_MAIL_ENCRYPTION_KEY` mit jeweils mindestens 32 Zeichen und ein eigenes URL-kompatibles `VECTOPLAN_MAIL_DB_PASSWORD` setzen. Datenbank und Schlüssel getrennt sichern. Nach einem Verlust des Verschlüsselungsschlüssels müssen die externen Zugänge neu eingerichtet werden.
- Die Datenbank enthält die Nachrichten und Originaldateien. Externe Zugangsdaten werden verschlüsselt gespeichert. Die App prüft die Projektrolle bei jeder Anfrage, signiert den Kontext und stellt temporäre Filecloud-Tickets bereit. Berechtigungen werden nicht in der Ablagewarteschlange gespeichert.
- Gesendete Mails und Importe werden direkt der Filecloud übergeben. Neue Eingänge warten bei geschlossenem Postfach auf den nächsten schreibberechtigten Zugriff. Ein Kategorienwechsel verschiebt das verwaltete Original. Offene Übernahmen lassen sich mit **Ablage wiederholen** erneut anstoßen. Siehe [Projektdateien](../../docs/PROJEKTDATEIEN.md).

## Prüfung

Mit installierten Abhängigkeiten und pytest im Dienstverzeichnis `python -m pytest -q tests` ausführen. Im Serververzeichnis prüft `python scripts/sync_project_files.py --check` den Katalog. `python scripts/test_project_mail.py` testet die App-Übergabe, EML-Ablage und Kategorieänderung über lokale HTTP-Verbindungen mit den Abhängigkeiten von Mail und Filecloud.
