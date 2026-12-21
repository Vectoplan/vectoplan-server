# Projektdateien und Versionsverlauf

Eine Datei gehört zu einem Projekt, einem Dienst, einem Dokumenttyp und einem
fachlichen Objekt. Die ID des Objekts bleibt über alle Speichervorgänge stabil.
Filecloud speichert die Verknüpfung zur Datei in `file_publications`.
Eine Umbenennung in Windows oder Filecloud ändert diese Zuordnung nicht.

## Zuständigkeiten

| Dienst | Auslöser | Ergebnis |
| --- | --- | --- |
| App | Erfolgreiches Anlegen oder Ändern über die Projekt-API | Projektstammdaten als JSON |
| Mail | Versand, Empfang oder EML-Import | Original mit Anhängen als EML in Schriftverkehr, kategorisiert nach Bauherr, Planer, Nachunternehmer, Behörden, Protokolle oder Allgemein |
| Vergabe | Bestätigte Übernahme aus dem Vergabeportal | Geprüfte Originale und Herkunft im Ziel Vergabe |
| LV | Speichern von Dokument, Position, Kosten, Abrechnung oder Anfrage | LV als JSON, mit Positionen zusätzlich GAEB X83, Urkalkulation, Abrechnung, Aufmaß und Anfragen als JSON |
| LV | PDF-Ausgabe aus dem gespeicherten Stand | LV, Urkalkulation oder Angebot als PDF |
| CAD | Speichern der sichtbaren Zeichnung | Geometrie im DXF-Format, Modellstand als JSON und bei aktiver 3D-Ansicht OBJ |
| CAD | Muster oder Ansicht speichern | Muster als JSON, Ansicht als PNG |
| CAD mit Core-Speicherfunktion | Bestätigtes Speichern eines Projektmodells | Modell als JSON mit Core-Revisionsnummer |
| Core | Projektbezogener CAD-Import oder neues Gebäudemodell aus Chunk | Quelldatei oder Modellstand |
| Statik | Projektbezogene Berichtsausgabe | PDF oder SAF-Arbeitsmappe |
| Schall | PDF aus dem gespeicherten Schallheft mit aktuellem Modellstand | Berechnungsentwurf mit der Heftversion als Sequenz und der Objektkennung `planning:acoustics` |
| Energie | Erzeugen eines Berichtsentwurfs im Energiedienst | JSON-Daten oder PDF-Entwürfe aus dem gespeicherten Stand der Energieplanung |
| Converter | Erfolgreiche projektbezogene Konvertierung | Unterstütztes Zielformat bis 64 MiB |
| Library und OpenLayer | Projektbezogener Download über POST | VPLIB-Paket oder Kartenausschnitt |
| Editor und Chunk | Gespeicherter Modellstand über Core | Gemeinsames Gebäudemodell, keine einzelnen Render- oder Zelloperationen |
| Language | Interne Übersetzungen | Kein eigenes Projektdokument |

Ohne Projektkontext oder gültige Schreibrechte erfolgt keine Übernahme.
Interne Dienstschlüssel reichen für die Ablage nicht aus. Core und Converter
benötigen zusätzlich eine Benutzersitzung oder ein Filecloud-Zugriffsticket.
Beim CAD-Bridge-Import gibt CAD diese Anmeldedaten nur an den konfigurierten
Core-Dienst weiter. Core ermittelt die Projekt-ID aus seiner Projektzuordnung.
Die reinen Vorschauansichten in der App sind keine Speicherfunktionen.
Im LV sendet die Oberfläche bei der PDF-Vorschau `?preview=1`. Erst beim
Download bestätigt sie den angezeigten Inhalt mit einer signierten Prüfsumme.
Diese Bestätigung gilt eine Stunde für das jeweilige Projekt und LV.
Ein direkter Aufruf der PDF-Ausgabe ohne Vorschauparameter gilt als Export.
Externe Dienste, die nur Metadaten von Anhängen besitzen, liefern diese als
Verweise. Eine Binärdatei lässt sich nur übernehmen, wenn ihre Bytes vorliegen.

## Einen Dienst anbinden

Im Verzeichnis `services/vectoplan-<dienst>` eine `project_files.json` anlegen.
Als Beispiel dient ein Prüfbericht, der standardmäßig bei den Nachweisen landet.

```json
{
  "targets": {
    "pruefung": {"label": "Prüfberichte", "path": "03_Bautechnische Nachweise"}
  },
  "documents": {
    "bericht": {"system": "pruefung", "label": "Prüfbericht", "extensions": [".pdf"]}
  }
}
```

Der Block `targets` ist optional. Für einen bestehenden Zielordner genügt
beispielsweise `"system": "nachweise"`. Ein neu deklarierter Schlüssel erscheint
automatisch in der Spalte **Verknüpfung**. Der Pfad bezeichnet die logische
Rolle der VECTOPLAN-Vorlage. Bei einer eigenen Firmenstruktur ordnet die
Firmenverwaltung fehlende Ziele über die Oberfläche zu.

Nach dem Speichern im Fachdienst den bestätigten Stand übergeben.

```python
from project_files import publish_response

return publish_response(response, "bericht", bericht.public_id,
                        "Prüfbericht.pdf", pdf_bytes, project=project.public_id)
```

Der Aufruf gehört in den erfolgreichen POST-, PUT- oder PATCH-Pfad.
Bei mehreren Berichten pro Projekt eindeutige Dateinamen vergeben.
Keinen Zeitstempel oder Inhalts-Hash als Objekt-ID verwenden.
Bei geordneten Quellrevisionen `document(..., sequence=revision)` und
`deliver(project_id, documents)` nutzen. Die API liefert pro Datei einen
Status oder einen Konflikt. Die erste Übergabe legt die Datei an, gleiche
Bytes erzeugen keine weitere Version. Eine ältere Quellrevision oder
anderer Inhalt bei gleicher Revision wird abgewiesen.

Der Client sendet an `POST /api/v1/project-files` maximal 32 Dokumente je
Anfrage. Der Server prüft den Projektzugriff anhand der vorhandenen
Anmeldung, eines kurzlebigen Zugriffstickets oder eines autorisierten
API-Schlüssels. Die fachliche Quellenangabe dient der Zuordnung, sie
ersetzt keine Autorisierung. Es werden keine Anmeldedaten in der
Warteschlange gespeichert. Die interne URL wird über
`VECTOPLAN_FILECLOUD_INTERNAL_URL` konfiguriert. Vorgabe im Docker-Netz
ist `http://vectoplan-filecloud:5000`.

## Versions- und Konfliktverhalten

Unter **Verknüpfung → Version** finden berechtigte Nutzer die gespeicherten
Stände zum Download. Die Datenbank enthält die aktuelle Datei und je
Änderung den vorherigen Inhalt. Für alte Dateien beginnt der Verlauf mit
dem beim ersten Überschreiben vorhandenen Stand. Ein historischer Download
überschreibt den aktuellen Stand nicht. Versionsdaten sind Teil der
Filecloud-Datensicherung. Speicherbedarf für vollständige Vorversionen
einplanen. Es erfolgt keine automatische Löschung.

Beim Wechsel des Ablageziels wird eine vom Dienst verwaltete Datei bei der
nächsten Übergabe neu zugeordnet. Manuell verschobene Dateien bleiben an
ihrem Ort. Ein gleichnamiges fremdes Dokument, eine extern bearbeitete
Datei oder ein fehlendes Ablageziel führen zu einem Konflikt. Den externen
Stand vor einer fachlichen Entscheidung sichern. Vergabeoriginale behalten
ihren geprüften Verzeichnispfad. Die Übernahme startet nur nach Auswahl
der Ausschreibung.

Die LV-Warteschlange wird in derselben Datenbanktransaktion wie die
fachlichen Änderungen gespeichert. Bestätigte PDF-Ausgaben erhalten einen
eigenen Eintrag. Bis zu 24 Einträge werden nach dem Speichern oder über
**Ausstehende Ablage erneut versuchen** im PDF-Dialog übermittelt. Der Hinweis auf offene Einträge
erscheint auch nach erneutem Öffnen. Bei einem Konflikt zuerst die
Verknüpfung und den externen Dateistand prüfen.
Andere Exporte melden das Ergebnis im Antwortheader
`X-Vectoplan-Filecloud` oder in der CAD-Antwort. Bei einer Störung diese
Exporte erneut ausführen. Die Übergabe aktualisiert die Projektakte.
Ein externer Dateiinhalt ändert keine Berechnungsdaten oder CAD-Objekte.

## Build und Test

1. Im Serververzeichnis mit ausgecheckten Diensten
   `python scripts/sync_project_files.py` ausführen.
   Für unabhängige Docker-Kontexte werden der Katalog in Filecloud und die
   jeweiligen Dienstmodule aus einer Quelle erzeugt. Generierte Dateien mitliefern.
2. `python scripts/sync_project_files.py --check` prüft Zielnamen, Standardpfade
   und generierte Dateien. `python scripts/test_project_files.py` testet die
   Übergabe über Loopback mit Testdaten. Dafür die Python-Abhängigkeiten
   von Filecloud, Core, CAD und LV installieren. Der Test verwendet temporäre
   Datenbanken, eine Testsitzung und einen bereits geprüften Bridge-Datensatz.
   Er speichert zwei Modellrevisionen über die Core-API und prüft, dass
   die internen Dienstschlüssel Filecloud nicht erreichen.
3. In LV die Alembic-Migration mit `flask --app app:create_app db upgrade`
   einspielen. Bei Filecloud legt die reguläre Schemainitialisierung
   `file_versions` und `file_publications` an. Bei deaktivierter
   Schemainitialisierung vor dem Start über `db.create_all()` anlegen.
4. Filecloud und die betroffenen Dienste aktualisieren. Bei einem neuen
   Dienst auch den normalen Dienst-Build und die Projektanmeldung einrichten.
   Die Freigabe und das Projektverzeichnis bleiben in Filecloud konfiguriert.


## Projektpost

Der Maildienst übergibt die unveränderten EML-Daten als Dokumenttyp `message`. Die ID der Nachricht bleibt bei einem Kategorienwechsel erhalten. Das Manifest enthält die erlaubten Kategoriezuordnungen. Filecloud bestimmt daraus das Ablageziel und berücksichtigt die Firmenvorlage. Jede neue Zuordnung erhöht die Quellrevision. Bei identischen Originaldaten bleibt die Dateiversion erhalten.

Ausgehende Nachrichten und Importe werden direkt übergeben. Neue Eingänge warten bei geschlossenem Postfach auf einen berechtigten Projektzugriff. Die App stellt dazu ein kurzlebiges Ticket aus. Der Dienst bearbeitet offene Übergaben beim Öffnen, Aktualisieren und bei sichtbarem Postfach regelmäßig in kleinen Stapeln. Die Aktion **Ablage wiederholen** verschickt keine Nachricht erneut. Der Test `python scripts/test_project_mail.py` verwendet temporäre In-Memory-Datenbanken für beide Dienste und lokale HTTP-Verbindungen.
