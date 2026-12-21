# Projektdateien im VECTOPLAN-Server

Bei neuen Speicherfunktionen und Exporten zuerst [docs/PROJEKTDATEIEN.md](docs/PROJEKTDATEIEN.md)
und die lokale `project_files.json` des Dienstes lesen. Die Firmenablage und
Versionierung liegen in Filecloud. Im Fachdienst keine Firmenpfade hinterlegen.

- Änderungen an bereits erfassten LV-Modellen gelangen über den Transaktionsabschluss
  in die Warteschlange. Kein zweiter Aufruf im jeweiligen Endpunkt.
- Für weitere Dokumentarten das Manifest des erzeugenden Dienstes ergänzen.
  Einen vorhandenen Systemschlüssel verwenden oder ein eigenes Ziel deklarieren.
  Beim bestätigten Speichern eine dauerhafte fachliche ID und den gespeicherten
  Inhalt übergeben. Projekt-ID und Berechtigung aus dem Projektkontext beziehen.
- Ansichten, Vorschauberechnungen, Arbeitsspeicher, interne Caches und temporäre
  Dateien bleiben außerhalb der Projektakte. Der Vergabeimport behält seine
  gesonderte Prüfung des Archivs und der Prüfsummen.
- Der gemeinsame Python-Client liegt in `project_files/client.py`.
  `python scripts/sync_project_files.py` aktualisiert aus den Manifesten den
  Katalog und die Kopien für die einzelnen Docker-Builds. Der Test mit
  `--check` meldet Unterschiede. Keine Einzelkorrekturen an generierten Kopien.
- Mit `python scripts/test_project_files.py` lässt sich die Übergabe zwischen
  LV, CAD und Filecloud lokal prüfen. Weitere Hinweise zu Tests und Migration
  stehen im Leitfaden.
