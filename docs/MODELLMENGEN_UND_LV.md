# Vom Gebäudemodell zur prüfbaren LV-Position

**Architekturvorschlag · 14. Dezember 2026 · VECTOPLAN**

## Was der Anwender erreichen soll

Ich wähle beim Zeichnen „Mauerwerk 24 cm, neu herstellen“. Nach dem Speichern ist im verknüpften Entwurfs-LV die passende Position vorhanden. Wenn ich eine Öffnung vergrößere, ändert sich die Menge. Beim Klick auf die Menge sehe ich die einzelnen Wände, die Öffnungen und den Rechenweg. In der Urkalkulation kann ich für dieses Projekt beispielsweise die Lohnzeit ändern. Bei der nächsten Modelländerung bleibt mein Ansatz erhalten.

**Empfehlung**

Core liefert einmal je bestätigtem Modellstand die messbaren Eigenschaften der Bauteile. Library verwaltet Materialien, Aufbauten, Leistungen, Kostenansätze und Kostenzuordnungen. LV wendet die vereinbarte Mengenregel an, bündelt Beiträge zu Positionen und hält den tatsächlich verwendeten Kalkulationsstand fest. Dafür genügen zunächst die vorhandenen Dienste.

Ein Baustoff kann für viele Leistungen verwendet werden. Umgekehrt enthält eine Leistung oft mehrere Baustoffe und Arbeitsschritte. In der Oberfläche gehört deshalb zum Material der Bereich **„Leistungen und Urkalkulation“**. Intern bekommt jede Leistung eine eigene, versionierte Vorlage. So können dieselben Ziegel je nach Wanddicke, Einbauart, Neubau oder Rückbau andere Ansätze haben.

## 1 · Durchgerechnetes Beispiel

Ein bewusst vereinfachter Testfall für eine gerade Wand im Erdgeschoss, mit einer eindeutigen Fensteröffnung und einer Beispielregel „jede Öffnung vollständig abziehen“. Alle Sätze sind fiktive Nettowerte. Die Regel ist keine Vorgabe für eine konkrete Ausschreibung.

| Größenart | Herleitung | Ergebnis |
|---|---|---:|
| Bezugsfläche, eine Wandseite | 10,00 m × 3,00 m | 30,000 m² |
| Fensteröffnung | 2,00 m × 1,50 m | 3,000 m² |
| Geometrische Nettofläche | 30,000 − 3,000 | 27,000 m² |
| Eingebautes Volumen | 27,000 m² × 0,24 m | 6,480 m³ |
| LV-Menge für Mauerwerk | Beispielregel auf die Bezugsfläche | 27,000 m² |
| Materialbedarf mit 5 % Verschnitt | 6,480 m³ × 1,05 | 6,804 m³ |
| Lohnbedarf bei 0,50 h/m² | 27,000 m² × 0,50 h/m² | 13,50 h |

**Urkalkulation der Leistung „Mauerwerk herstellen, 240 mm“**

| Zeile | Ansatz pro m² | Satz | Kosten pro m² |
|---|---:|---:|---:|
| Mauern | 0,5000 h | 50,00 €/h | 25,00 € |
| Baustoff einschließlich Verschnitt | 0,2520 m³ | 100,00 €/m³ | 25,20 € |
| Kleingerät | 0,1000 h | 28,00 €/h | 2,80 € |
| **Direkte Kosten** | | | **53,00 €** |

Der kalkulierte Vorschlag für den Basis-EP beträgt 53,00 €/m². Bei 0,60 h/m² als Projektabweichung steigt er auf 58,00 €/m². Ein bereits manuell festgelegter Basis-EP von 60,00 €/m² bleibt erhalten. Der Unterschied zum kalkulierten Wert wird sichtbar.

Für den Test besteht das gesamte LV aus dieser einen Position. Bei fest geplanten BGK von 162,00 €, 3 % Wagnis, 7 % Gewinn und 0 % AGK ergibt sich mit dem manuellen EP folgender Vergleich.

| Modellstand | Menge | Basis gesamt | BGK | Wagnis + Gewinn | Aufschlag je m² inkl. BGK | Angebots-EP | Nettoangebot |
|---|---:|---:|---:|---:|---:|---:|---:|
| 10 m Länge | 27 m² | 1.620,00 € | 162,00 € | 178,20 € | 12,60 € | 72,60 € | 1.960,20 € |
| 12 m Länge | 33 m² | 1.980,00 € | 162,00 € | 214,20 € | 11,40 € | 71,40 € | 2.356,20 € |

Der Aufschlag je m² sinkt, weil sich derselbe BGK-Betrag auf mehr Fläche verteilt. In einem echten LV verteilt die bestehende Funktion die BGK auf alle berücksichtigten Positionen. Eine einzelne geänderte Wand kann daher auch den Angebotspreis anderer Positionen ändern. Die Änderungsansicht muss die Gesamtwirkung anzeigen.

**Ein wichtiger Grenzfall**

Nimmt eine vertragliche Mengenregel im Beispiel die volle Fläche von 30 m² an, bleiben 6,480 m³ eingebaut und 6,804 m³ Bedarf. Beim rein flächenbezogenen Materialansatz ergeben sich dann 6,804 ÷ 30 = 0,2268 m³ je abrechenbarem m². Eine Multiplikation von 30 mit 0,2520 würde 7,560 m³ ergeben. Deshalb muss jede Kalkulationszeile festlegen, ob sie je LV-Einheit, nach physischem Bedarf oder als eigene Leistung gerechnet wird. Bei unterschiedlichen Abzugsregeln zuerst den absoluten Bedarf der Bauteile summieren und dann auf die LV-Menge beziehen. Bei Menge null eine Ausnahme melden. Rundungsdifferenzen transparent ausweisen.

## 2 · Befund im vorhandenen Code

Untersucht wurden der Arbeitsstand der Dienste und die mitgelieferten Standardpakete. Die Untersuchung umfasst lokale Funktionsproben mit künstlichen Daten. Sie trifft keine Aussage über zusätzliche Preislisten in laufenden Firmeninstanzen.

| Bereich | Was bereits vorhanden ist | Konsequenz für die Verbindung |
|---|---|---|
| [App und Projekteinbettung](../services/vectoplan-app/services/workspace_embed_service.py) · [Core-Projekt](../services/vectoplan-core/routes/projects.py) | Das LV erhält die öffentliche Projektkennung. Core kennt die Zuordnung zu Core-Projekt, Chunk-Projekt, Universe und World. Es gibt bereits `GET /api/v1/projects/by-app/<app_project_id>`. | Serverintern auflösen. Projektzugriff, Firma und Schreibrecht explizit prüfen. |
| [Editor-Inventar](../services/vectoplan-editor/src/library_inventory/mapper.py) · [Platzierung](../services/vectoplan-editor/src/frontend/runtime/world/chunk_service_source.ts) | Bibliotheksplatzierungen führen u. a. UID, Familie, Variante, Revision und semantische Angaben mit. Es gibt auch Ersatzwerte und Zellbefehle. | Pro Platzierungsweg die Vollständigkeit prüfen. Die Anzeige eines Materials im Inventar allein garantiert keine vollständige Zuordnung. |
| [CAD-Befehle](../services/vectoplan-cad/src/commands/service.py) · [Core-Übersetzung](../services/vectoplan-core/src/conversion/cad_to_chunk.py) | Native Bauteile werden als semantische Objekte mit Kontur, `modelGeometryMm`, Library-Kontext und Geschoss gespeichert. Öffnungen können Wandverweis und Brüstung führen. | Guter Ausgangspunkt für den ersten Wandtyp. Bezugslinie, Einbauseite und dauerhafte Verbindung zur Wand bis in die Auswertung transportieren. |
| [Chunk-Auszug](../services/vectoplan-chunk/routes/chunks.py) · [Core-Analyse](../services/vectoplan-core/src/construction/analysis.py) | Der kompakte Auszug enthält Bibliotheksidentität, Variablen, Geschoss, Objekt-ID und bei vorhandener Geometrie die Kontur. Die Analyse gruppiert Platzierungen, erkennt Rollen und kennzeichnet Unsicherheit. | Exakte Objektparameter ergänzen. Zellzahl, abgeleitete Element-ID und Bildschirmdarstellung eignen sich jeweils nur für Teilaufgaben. |
| [Gemeinsames CAD-Modell](../services/vectoplan-core/routes/construction.py) · [CAD-Speicherung](../services/vectoplan-cad/static/cad/js/studio_draft.js) · [Editor](../services/vectoplan-editor/src/frontend/scene/cad_project_scene.ts) | Editor und CAD teilen zusätzlich `cad-design-v1` mit `bodies[]`, Transformationen, Geschossen und `sceneLinks`. Freie Körper haben häufig nur `material_ref`. Die Modellrevision schützt paralleles Speichern. | Eigener Adapter für diesen Speicherweg. Verknüpfungen zu projizierten Objekten erzeugen keine zweite Menge. Transformationen genau einmal anwenden. |
| [Automatische Planung](../services/vectoplan-automatic-plan/src/planner.py) · [Geschossauswertung](../services/vectoplan-automatic-plan/shared/automatic_plan.js) · [Gebäudeanlage](../services/vectoplan-editor/routes/cad.py) | Ein Gebäudekörper kann pauschal `material_ref=concrete` tragen. `body.automatic` enthält Wände, Fenster, Türen, Kerne und mögliche Geschossabweichungen. Der Planer schätzt Kosten für den Variantenvergleich. | Vorlage je tatsächlicher Ebene auswerten. Gebäudehülle als Container ausschließen. Geschätzte Variantenkosten bleiben getrennt. |
| [Library-Identitäten](../services/vectoplan-library/models/creative_library.py) · [Materialien](../services/vectoplan-library/models/library_definitions.py) · [Taxonomie](../services/vectoplan-library/models/library_taxonomy.py) | Es gibt Paket-UID, Revisionen, Varianten, Materialdefinitionen mit Geltungsbereich sowie Domäne, Kategorie und Unterkategorie. | Für freigegebene Kostengruppen und die Zuordnung pro Leistung habe ich in den untersuchten Pfaden noch keinen vollständigen Vertrag gefunden. Klassifikation, Gewerk und Kostengruppe getrennt halten. |
| [Preisschema](../services/vectoplan-library/src/vplib/pricing_contract.py) · [Kalkulationsbausteine](../services/vectoplan-library/src/vplib/defaults/calculation_defaults.py) | `vplib.pricing.v1` deckt u. a. Stück, m, m², m³ und Packung ab. Das Paketformat kennt Variablen, Formeln, Mengen, Messlogik und Kostenfaktoren. | Vorhandene Definitionen und Validierung nutzen. Eine einfache Preisregel braucht eine eindeutige Bedeutung als Einkaufs- oder Leistungswert. |
| [LV-Bibliothekszugriff](../services/vectoplan-lv/src/library/placeholder.py) · [LV-Konzept, Abschnitt 19](../services/vectoplan-lv/README_vectoplan-lv.md) | Der Client ist ein deaktivierter Platzhalter. Das vorgesehene Konzept verlangt eine Kopie des übernommenen Preisstands im LV. | Einen echten, gebündelten Abruf ergänzen. Gespeicherte LVs bleiben bei Ausfall der Library lesbar. |
| [Positionsspeicherung](../services/vectoplan-lv/src/items/service.py) · [Urkalkulation](../services/vectoplan-lv/src/costing/service.py) | Kalkulationszeilen sind vorhanden. Die Übernahme in den EP ist explizit. Beim Ersetzen der Zeilen werden neue öffentliche Zeilen-IDs erzeugt. Manuelle Rechenzeilen können die Positionsmenge bestimmen. | Stabile Herkunft je Kostenzeile ergänzen. Je Feld genau eine führende Quelle festlegen. |
| [Aufschläge](../services/vectoplan-lv/src/controlling/allocation.py) · [PDF](../services/vectoplan-lv/src/reports/lv.py) · [GAEB](../services/vectoplan-lv/src/gaeb/service.py) · [Abrechnung](../services/vectoplan-lv/src/billing/serialization.py) | Angebot und X84 nutzen die zentrale Preisberechnung. In der Abrechnungsserialisierung wird der Positions-EP gelesen. BGK und Sätze hängen am LV-Dokument. | Bei Freigabe den gültigen Vertrags-EP und die Verteilung festhalten. Vor einer automatischen Abrechnung den verwendeten Preis über alle Wege abgleichen. |

### Drei konkrete Prüfungen

1. **Standardkatalog.** Für alle 54 Einträge des [Katalogs](../services/vectoplan-library/standard_library/v1/catalog.json) wurden die zugehörigen `commercial/pricing.json` ausgewertet. Alle 359 Regeln führen `status=incomplete`, aktuell durchgehend `per_m2`. Keines dieser 54 Verzeichnisse enthält einen `calculation`-Ordner. Die [240-mm-Variante](../services/vectoplan-library/standard_library/v1/packages/hochbau/waende/mauerwerkswaende/mauerwerkswand/variants/240_mm.json) enthält `material.type=brick`, `material.subtype=masonry_general`, Dicke 240 mm und eine Vorgabehöhe von 3.000 mm. Die [Preisdatei](../services/vectoplan-library/standard_library/v1/packages/hochbau/waende/mauerwerkswaende/mauerwerkswand/commercial/pricing.json) weist sechs unvollständige Varianten aus. Fehlende Kosten als „offen“ kennzeichnen.
2. **CAD → Chunk-Auszug → Core.** Lokal wurden `build_cad_chunk_command`, die kompaktierende Funktion `_compact_placement_semantics` und `build_construction_model` mit künstlichen Platzierungsdaten kombiniert. Eine 10.000 × 3.000 × 240 mm große Wand bei 1.000 mm Zellmaß ergab 33 belegte Zellen und ein erkanntes Element. Die Kontur war mit expliziter Referenz 10.000 mm lang, ohne diese Eingabe 10.240 mm. Der kompakte Modellkontext transportierte die ursprüngliche `modelGeometryMm` nicht. UID, Variante und Revision blieben erhalten. Ein Öffnungsbeispiel transportierte den Host-Verweis und die Brüstung. Diese Probe prüft Funktionen ohne Datenbank, Netz und echte CAD-Sitzung.
3. **Identität und Preise.** Bei gleicher simulierter Befehls- und Ereigniskennung änderte sich die `elementId` beim Wechsel von 10 auf 12 m oder der Bibliotheksrevision. Bei 10 auf 10,2 m und unverändertem Zellraster konnte sie gleich bleiben. Die Kennung ist weder ein dauerhafter Bauteilschlüssel noch ein vollständiger Geometrieabgleich. Die beiden Angebotsbeträge aus Abschnitt 1 wurden separat mit den vorhandenen LV-Funktionen `allocate_bgk` und `unit_surcharge` nachgerechnet.

## 3 · Architektur und Datenhoheit

```mermaid
flowchart TD
    A["Editor und CAD"] --> B["Gespeicherte Objekte in Chunk"]
    A --> C["Gemeinsames CAD-Modell in Core"]
    D["Automatic Plan"] -->|"übernommene Vorlage"| C
    I["Converter / IFC"] -->|"bestätigte Importobjekte"| E
    B --> E["Core · Bauteile und geometrische Messwerte"]
    C --> E
    L["Library · Material, Aufbau und Variante"] -->|"Auswahl beim Zeichnen"| A
    L --> F["Library · Leistung, Mengenregel, Kostenstand und Kostengruppe"]
    E -->|"Mengen mit Quellen"| G["LV · Beiträge zuordnen und zusammenfassen"]
    F -->|"freigegebene Kopie"| G
    G --> H["LV-Entwurf · Urkalkulation und Projektabweichungen"]
    H --> J["Basis-EP und zentrale BGK-Verteilung"]
    J --> K["Freigabestand, Angebot, PDF und GAEB"]
```

**Eine fachliche Quelle pro Bauteil.** Der Dienst, der eine Geometrie anzeigt, sagt noch nichts über deren Herkunft aus. Eine in CAD gezeichnete Wand kann als Chunk-Objekt vorliegen. Eine im Editor angelegte Grundrissvariante kann im CAD-Modell liegen. Zu jedem auszuwertenden Objekt gehören ein Ursprungsmodell, eine dauerhafte Kennung, eine Revision und der Status der Ausführung.

### Core liefert die geometrische Wahrheit

- **Native Modellobjekte** aus gespeicherten Wandbefehlen und geeigneten Editor-Platzierungen haben Vorrang. Den aufbereiteten Objektstand mit vollständiger Bezugslinie, Außenkante oder Achse, Wandseite, Höhe, Konturen einschließlich Löchern, Dicke und Öffnungsbeziehungen ausgeben. Die [bestehende CAD-Geometrie](../services/vectoplan-cad/static/cad/js/studio_geometry.js) als Vergleich für Tests nutzen. Ihre lokale Sicht enthält Ersatzhöhen, geometrische Host-Suche und eine reihenfolgeabhängige Zuordnung von Überlappungen.
- **Freie Körper** aus `cad-design-v1` nur mit einer bestätigten Bauteilrolle, Maßbasis und Leistungszuordnung auswerten. Ein eingefärbter Quader, eine Textur oder ein Dachnetz sind keine verlässliche Leistungsbeschreibung. Bei bestätigter Geometrie ohne Produkt darf die Menge bereits sichtbar sein, der Preis bleibt offen.
- **Automatische Grundrisse** aus `body.automatic` je `body.storeys.levelIds` auflösen. `overrides`, Bezugshöhen, Eingänge nur im EG, Brüstungen, Innen- und Außenwände sowie Öffnungen je Wand beachten. Die gemeinsame Auswertung in einen versionierten Bauteilauszug überführen. Aktuelle Darstellungsannahmen wie `rise − 200 mm` oder 150 mm Innenwandstärke vor Nutzung fachlich festlegen. Bei neuer Variante IDs überführen oder den Nutzer die Zuordnung bestätigen lassen. Die Array-Position `wall3` allein ist instabil.
- **Freie Voxel, erkannte Strukturen und Bestand** separat ausweisen. Getrennte Modellbereiche für Bestand, Neubau, Rückbau und temporäre Hilfsobjekte vorsehen. Gelände, Grundstücksraster, LOD2-Kontext, ausgeblendete Referenzkopien und Plan-Overlays liefern keine automatischen Neubaupositionen. Die Sichtbarkeit einer echten Wand darf ihre Menge niemals ändern. Eine gelöschte Entwurfswand entfällt, eine zum Rückbau markierte Bestandswand erzeugt bei Passung Rückbauleistungen.
- **Import** über [Converter / IFC](../services/vectoplan-converter/src/adapters/ifc.py) später mit Quelldokument, Version, externer Objekt-ID, Materialbeziehungen und expliziter Zuordnung integrieren. Bereits nativ ersetzte Importobjekte ausschließen. Bei gleicher Lage ohne bekannten Zusammenhang einen Prüfhinweis erzeugen. Fremdmengen zur Gegenprüfung kennzeichnen.
- **Andere Fachdienste** wie Statik und Energie können denselben Bauteilstand später nutzen. Sie dürfen für ihre Zwecke andere Flächen oder Bezugsachsen verwenden. Das LV bleibt für die ausgeschriebene Leistung zuständig. Ist-Kosten und Rechnungen bleiben eigene Geschäftsvorfälle.

### Identität und Änderungsnachweis

Pro Projekt eine stabile `componentId` für jede fachliche Instanz vergeben. Vorhandene `objectInstanceId` bzw. `body.id` mit Quelltyp und Modellkontext als Einstieg nutzen. Die CAD-Übersetzung bildet Objekt-IDs teils aus Befehls-IDs. Bei Bearbeitung die fachliche ID bewusst weiterführen, beim Kopieren eine neue erzeugen. Für generierte Instanzen Gebäude-ID, stabile Geschoss-ID und lokalen Bauteilschlüssel gemeinsam verwenden. Aufteilen und Vereinen mit Vorgängerbeziehungen protokollieren.

Getrennt dazu einen Inhaltsvergleich über normierte Geometrie, Transformation, Zuordnung, Einbausituation, Schichten, Host-Verbindungen und Status führen. Texturen, Sichtbarkeit und Kameraposition bleiben außen vor. Eine geänderte Öffnung macht auch die Mengen ihrer Wand und betroffenen Schichten ungültig. Eine Anschlussänderung kann Nachbarwände betreffen.

### Mengen sind fachlich verschieden

| Ebene | Beispielwerte | Führende Stelle |
|---|---|---|
| Geometrie | Länge an der definierten Bezugslinie, Brutto- und Nettoflächen je Seite, Volumen je Schicht, Öffnungen mit Breite, Höhe und Umfang | Core |
| Leistungsmenge | Abzugsregel, Übermessung, Laibungen, Anzahl, relevante Seite, Abgrenzung des Leistungsumfangs | Regelvorlage in Library, gewählte Fassung und Auswertung im LV |
| Ressourcenbedarf | Ziegel inklusive Verschnitt, Lohnstunden, Gerätezeit, Gebinderundung | Vorlage in Library, Projektansatz und Auswertung im LV |
| Aufmaß und Abrechnung | bestätigte Ausführung je Abrechnungszeitraum, Nachweis und Rechnungsstand | LV-Aufmaß und Abrechnung |

Core muss Einzelöffnungen und deren Schnitt mit der Wand liefern. Für die geometrische Fläche die ausgeschnittenen Flächen auf die Wand begrenzen und ihre Vereinigung abziehen. Für die Vertragsregel bleiben Lage, Einzelgrößen, Überschneidungen und Bezug je Schicht verfügbar. Nur eine Quadratmeterzahl würde eine spätere Neuberechnung verhindern.

Bei mehrschichtigen Wänden können Rohbau, Dämmung, Außenputz und Innenputz verschiedene Flächen haben. Öffnungen, Sockel, Laibungstiefen und Anschlüsse können sich unterscheiden. Angeschrägte, gebogene oder sich verschneidende Bauteile brauchen echte Flächen- bzw. Volumenberechnung. Bei fehlender Unterstützung bleibt das Bauteil in der Prüfliste. Die Produktformel aus Abschnitt 1 gilt für den geraden, gleichmäßig dicken Fall.

Abzugsgrenzen und Ausnahmen werden nach der vereinbarten Leistungsbeschreibung pro Gewerk und Regelfassung gewählt. Keine universelle Öffnungsgrenze in den Geometriecode einbauen. Jede Regel erhält einen Namen, eine Version, die benötigten Messwerte, ihre Einheit, eine Rundung und geprüfte Fälle. Erlaubte Operationen und Einheiten explizit definieren. Keine frei ausführbaren Programme in Paketdaten.

## 4 · Library als Kostenbibliothek

### Was ein Anwender pflegt

| Ebene | Beispiel | Wichtige Felder |
|---|---|---|
| Material / Produkt | Ziegel, Mörtel | Gültigkeitsbereich, Material-ID, ggf. Herstellerartikel, Basiseinheit, Liefer- und Umrechnungsdaten |
| Preisstand | Firmenpreisliste oder Projektpreis | Ressource, Nettopreis, Währung, Preisbasis, Menge je Gebinde, Region, Quelle, Gültigkeit und Freigabe |
| Bauteil / Aufbau | Mauerwerkswand 240 mm | Paket-UID, Variante, Revision, Schichten mit Dicke, Seite, Material und konstruktiver Funktion |
| Leistung | Mauerwerk herstellen | Stabile Leistungs-ID, Revision, Kurz- und Langtext, Einheit, zulässige Bauteile und Phasen, Mengenregel, Gewerk, Kostengruppe |
| Urkalkulation | Mauern, Ziegel, Gerät | Stabile Zeilenschlüssel, Kostenart, Ressource, Bedarfsbasis, Ansatz, Einheit, Satz, Verschnitt und Herkunft |
| Zuordnung | 240-mm-Variante im Neubau | Leistungen je Aufbau oder Schicht, Bedingung, Priorität, enthaltene und separat auszugebende Bestandteile |

Auf der Materialseite sieht der Anwender zusammengehörige Preise, passende Leistungen, deren editierbare Ansätze und den resultierenden Preis je Leistungseinheit. Ein neuer Preis erhält einen neuen Stand. Eine Preisänderung löst keine neue Geometrieversion aus. Systemdefinitionen, unternehmensinterne Einkaufspreise und projektgebundene Angebote brauchen getrennte Sichtrechte. Vertrauliche Sätze gehören weder in frei lesbare CAD-Daten noch in gemeinsam verteilte Pakete.

**Beispiel für die Zuordnung.** Die gleiche 24-cm-Wand kann eine Mauerwerksposition in m², eine Putzposition je beauftragter Seite in m² und eine Sturzposition in Stück liefern. Ein Fenster kann zugleich einen Abzug und eine eigene Einbauleistung erzeugen. Eine Regel je Leistungsumfang entscheidet, ob ein Bestandteil bereits enthalten ist. Das Material der Mauerwerksposition erscheint als Bedarfszeile. Eine zusätzliche abrechenbare Ziegelposition setzt einen getrennten Lieferumfang voraus.

**Kostengruppen.** Ein eigenes versioniertes Kostengruppensystem mit Codes, Bezeichnungen und Elternbeziehungen pflegen. Die passende Kostengruppe kann vom Einsatz als Innen- oder Außenwand abhängen. Standardzuordnung je Leistung und Einbausituation, übersteuerbar im Projekt. Die Gliederung nach Gewerk, die LV-Ordnungszahl und die Kostengruppe können unabhängig voneinander ausgewertet werden. Bei Aufteilung auf mehrere Gruppen müssen die Anteile zusammen 100 % ergeben. Direkte Kosten und Angebotssummen in Auswertungen getrennt ausweisen.

**Auswahlreihenfolge.** Bestätigte Projektzuordnung vor passender freigegebener Firmenvorlage vor freigegebenem Standard. Exakte Variante, Schichten, Bauzustand, Nutzung und Abrechnungseinheit prüfen. Bei mehreren gültigen Treffern gleicher Priorität oder nur allgemeinem Materialbegriff die Alternativen anzeigen. Eine bestätigte Auswahl kann für identische Fälle im Projekt wiederverwendet werden. Ein Katalogname oder die Farbe „Ziegelrot“ reichen nicht aus.

**Preisprüfung.** Gültigkeit, Steuerbasis, Währung und Einheit müssen zusammenpassen. Ein Preis pro Palette benötigt die Menge pro Palette. Ein m³-Preis darf nur mit bekannter Dicke bzw. bekanntem Volumen in einen Flächenansatz eingehen. Verbrauch, kaufmännischer Ansatz und Beschaffungsrundung trennen. Ganze Packungen nach dem Bündeln des Einkaufsbedarfs aufrunden. Eine alte pauschale Komplettleistung als solche markieren, bis ihre Einzelansätze bekannt sind. Offene Werte als fehlend behandeln, begründete kostenlose Beistellungen gesondert kennzeichnen.

## 5 · Automatische Übernahme in vectoplan-lv

### Einmal einrichten, danach die Ausnahmen bearbeiten

1. Im LV „Modell verbinden“ wählen und Modellumfang, Entwurfsvariante, Projektphase, Preisstand, Mengenregeln und Ziel-LV festlegen. Pro Verbindung die zu verwaltenden Titel oder Bereiche markieren. Vor dem ersten Abgleich bestehende Positionen und eventuelle Überschneidungen zeigen.
2. Beim Zeichnen Material und Aufbau auswählen. Für sichere Standardfälle die verknüpfte Leistung vorwählen. Im automatischen Grundriss mindestens ein Profil für Außenwände und eines für Innenwände sowie Ausnahmen pro Geschoss oder Bauteil anbieten. Die konkrete Zuordnung am Modell festhalten.
3. Nach einem bestätigten Speichervorgang das Modell im Hintergrund abgleichen. Nur vollständige, eindeutig zugeordnete Beiträge im aktiv verbundenen Entwurf automatisch übernehmen. Ungeklärte Bauteile mit Grund, fehlender Angabe und passender Aktion anzeigen. Der letzte vollständige Stand bleibt nachvollziehbar.
4. Eine LV-Position bündelt gleichartige Beiträge. Der Klick auf „27,000 m²“ öffnet den Mengennachweis mit Gebäude, Geschoss, Bauteil, Formel, Öffnungen und Mengenregel. Der Klick auf eine Wand hebt sie im Editor oder CAD hervor. Umgekehrt zeigt das Bauteil seine LV-Positionen.
5. Die rechte Urkalkulation zeigt die übernommenen Zeilen mit Herkunft, Preisdatum, Projektabweichung und Rückkehr zur Vorlage. Änderungen speichern wie heute automatisch im Projekt. „Als neue Firmenvorlage veröffentlichen“ ist eine eigene berechtigte Aktion. „Preise aktualisieren“ zeigt vor der Übernahme den Vergleich und die Auswirkungen auf das gesamte Angebot.

### Wie viele Positionen entstehen?

Eine Menge erhält je Bauteil, Schicht oder Seite und zugeordneter Leistung einen eindeutig adressierbaren **Mengenbeitrag**. Zehn fachlich gleiche Wände können so zehn Beiträge zu einer einzigen Position liefern. Ein Bauteil darf gleichzeitig zu verschiedenen, klar abgegrenzten Leistungen beitragen.

Der Gruppierungsschlüssel umfasst den vereinbarten LV-Bereich, die Leistung und ihre fachliche Spezifikation, Einheit, Ausführungsart, Vertragsregel und ggf. Los, Kostengruppe oder Geschoss. Verschiedene Qualitätsklassen, Wanddicken oder inkompatible Preisgrundlagen getrennt behandeln. Die Entscheidung „je Geschoss“ wird pro LV getroffen. Die Herkunft je Geschoss bleibt in jedem Fall erhalten. Titeltexte, sichtbare OZ, Preiswert und technische Revisionsnummer sind ungeeignet als alleinige Schlüssel. Die dauerhafte Verbindung zur Position überlebt Umnummerierungen.

Eine Wand mit geändertem Aufbau kann aus einer Gruppe austreten und in eine andere eintreten. Beide Änderungen gemeinsam buchen. Projektspezifische Anpassungen einer alten Leistung bei geänderter Spezifikation zur Überprüfung vorlegen. Bei Aufteilung, Zusammenführung und gelöschten Bauteilen die bisherige Herkunft behalten.

### Wer darf welchen Wert verändern?

| Ereignis | Empfohlenes Verhalten |
|---|---|
| Neue, eindeutige Leistung im automatischen Entwurf | Position, Menge, Texte und eingefrorene Urkalkulation anlegen. Basis-EP einmalig aus vollständigen direkten Kosten initialisieren, sofern das Ziel-LV dafür konfiguriert wurde. |
| Geometrie oder Öffnung geändert | Betroffene Beiträge und Ressourcenbedarf neu rechnen. Manuelle EP, Texte, lokale Ansätze und Projektpreise bewahren. Angebot einschließlich BGK neu berechnen. |
| Lohnansatz oder Satz im LV geändert | Projektabweichung je Kostenzeile und Feld speichern. Kalkulierten Vorschlag zeigen. EP nur über ausdrückliche Übernahme ändern. |
| Manuelle Änderung der Modellmenge | Differenz als nachvollziehbare Korrektur mit Grund führen oder Menge explizit lösen. Modellmenge und Abweichung bleiben getrennt sichtbar. Aktive manuelle Rechenzeilen bleiben geschützt. |
| Neue Library-Preise oder neue Kalkulationsvorlage | Gespeicherten Preisstand bewahren. Auf Anforderung alten Stand, neue Vorlage und Projektwert vergleichen. Nur unberührte Felder nach Bestätigung übernehmen. Konflikte und entfallene angepasste Zeilen vorlegen. |
| Material oder Einbauart unbekannt | Geometrisch gesicherte Messwerte ausweisen. Keine unbestätigte Leistung zuweisen. Bei gesicherter Leistung und fehlendem Satz kann eine Position ohne EP entstehen. Kalkulation sichtbar als unvollständig markieren. |
| Letztes Bauteil entfällt | Im vollständigen automatischen Entwurf Beitrag ausbuchen und reine Modellposition als entfallen ausweisen. Position mit lokalen Ergänzungen, Aufmaß oder anderen Verweisen zur Klärung stellen. Kein automatisches physisches Löschen. |
| Importiertes GAEB-LV, manuelle Position oder fremde Ausschreibung | Modellmenge als Vergleichsmenge zuordnen. Originalmenge, Text und OZ schützen. Übernahme nur explizit in einen geeigneten Entwurf. Keine parallelen Doppelpositionen erzeugen. |
| In Prüfung, freigegeben, vertraglich oder bereits abgerechnet | Differenzliste bzw. neue Entwurfsfassung oder Nachtragsvorschlag. Bestehende Preise, Mengen und Aufmaße bleiben erhalten. Für die Automatik ausschließlich `draft` zulassen, obwohl [is_mutable](../services/vectoplan-lv/models/lv_version.py) auch `in_review` umfasst. |

Bei einer einmal kalkulierten Position je Feld die Herkunft festhalten, etwa `model`, `library_snapshot` oder `manual`. Die Anwendung muss auch eine bewusst entfernte Vorlagenzeile und frei ergänzte Projektzeilen wiedererkennen. Dazu `recipeLineId`, stabilen lokalen Zeilenschlüssel und Basiswert unabhängig von der aktuellen DB-Zeilen-ID erhalten. Beim Speichern Client und Server gemeinsam anpassen, damit die Herkunft nach erneutem Öffnen erhalten bleibt.

### Verantwortliche Zahlen

- Die [LV-Position](../services/vectoplan-lv/models/lv_item.py) hält die resultierende Menge mit drei und den Basis-EP mit vier Nachkommastellen. Rohwerte mit höherer Genauigkeit halten, in SI-Einheiten normalisieren und erst nach der festgelegten Regel runden. Einheit und Herleitung mitführen. Mit Dezimalzahlen rechnen und Rundungsreste nachvollziehbar zuordnen.
- Die [Kostenzeilen](../services/vectoplan-lv/models/costing.py) für Lohn, Material, Gerät, Nachunternehmer und Sonstiges wiederverwenden. Fehlende Ansätze von echten Nullwerten unterscheiden. Für neue Vorlagen den bisherigen Zeilenzuschlag auf null setzen. Die zentralen BGK, AGK, Wagnis und Gewinn ausschließlich über die bestehende LV-Verteilung rechnen.
- Bei Freigabe den vollständigen Angebotsstand inklusive Sätzen, zugeteilten BGK, EP je Position, Rundungen, Summen, Preis- und Mengenquellen einfrieren. Für nachfolgende Abrechnung den vereinbarten Vertragsstand verwenden. Prüfen, ob ein manuell vereinbarter Preis bereits Aufschläge enthält. Doppelaufschläge verhindern.
- Modellmengen sind zunächst Planmengen. Aufmaßblätter, tatsächlich ausgeführte Mengen und Rechnungen haben ihren eigenen Freigabeweg. Ein Angebot enthält keine internen Firmenansätze. Eine unbepreiste Ausgabe enthält auch in Metadaten und Anhängen keine vertraulichen Kosten. Eine separat freigegebene Urkalkulation kann Herkunft und Stand ausweisen.

## 6 · Technischer Schnitt für die Umsetzung

Die folgenden Bezeichnungen sind Vorschläge für neue Datenverträge. Sie beschreiben keine bereits installierten Endpunkte.

| Eigentümer | Daten | Wesentlicher Inhalt |
|---|---|---|
| Core | `ModelQuantitySnapshot` | Projekt, World, Variante, CAD-Revision, Chunk-Fingerprint, aktive Importstände, Koordinatenrahmen, Umfang, Auswerterversion, Prüfsumme, Vollständigkeit |
| Core | `ComponentFacts` | Bauteil-ID, Vorgänger, Quelle, Geschoss, Phase, Rolle, Material- und Variantenbezug, Schichten, Host, Bezugsgeometrie, Messwerte, Qualität und offene Punkte |
| Library | `WorkItemRevision` und `RateBookRevision` | Leistung, Text, Einheit, Zuordnungsbedingungen, Kostengruppe, Regelversion, stabile Rezeptzeilen, Ressourcen und freigegebene Preisstände |
| LV | `ModelLink` und `SyncRun` | Zielversion und Bereich, Modus, Regel- und Preisbindung, letzter vollständiger Stand, Vergleich, Bearbeiter, Ergebnis und offene Konflikte |
| LV | `QuantityContribution` | Position, Bauteil, Schicht/Seite, Leistungszuordnung, Rohmaße, Abzüge mit Quellen, Ergebnis, Rundung, manueller Zu- oder Abschlag, Gültigkeitsstand |
| LV | `CalculationSnapshot` und Projektabweichungen | Referenzen und tatsächlich verwendete Werte, Herkunft je Feld, Basiswerte für Vergleiche, lokale Änderungen, EP-Modus, explizite Übernahmen |
| LV | Freigabestand | Version, eingefrorene Beiträge, Kalkulation, Angebotsverteilung und nachvollziehbare Zuordnung der Ausgaben |

### Beispiel für einen gespeicherten Mengenbeitrag

Angenommen, Wand W-17 und Fenster F-03 aus Abschnitt 1 sind im Modell eindeutig verbunden. Dann kann das LV den folgenden Nachweis zu einer Position anzeigen. Alle Kurzkennungen sind illustrative Beispielwerte. Die Datenbank referenziert zusätzlich den vollständigen Quellstand.

```json
{
  "componentId": "W-17",
  "storeyId": "EG",
  "snapshotId": "modell-42",
  "material": {
    "vplibUid": "e9a2596c-f6c5-5541-978b-3b2365284c1d",
    "variantId": "240_mm",
    "revisionHash": "beispiel-revision",
    "materialType": "brick"
  },
  "workItem": "mauerwerk-herstellen-240",
  "workRevision": "3",
  "measurementRule": "netto-vollabzug-v1",
  "referenceLengthMm": 10000,
  "heightMm": 3000,
  "thicknessMm": 240,
  "openings": [
    { "componentId": "F-03", "widthMm": 2000, "heightMm": 1500 }
  ],
  "grossAreaM2": "30.000",
  "netAreaM2": "27.000",
  "netVolumeM3": "6.480",
  "lvQuantity": { "value": "27.000", "unit": "m²" },
  "lvItemId": "position-91"
}
```

Wird W-17 verlängert, bleibt die Zuordnung zu `position-91` bestehen. Der neue Beitrag ersetzt den bisherigen im Entwurf und hält den vorherigen Stand in der Historie fest. Der gewählte Preisstand und die lokalen Änderungen hängen an der Kalkulation der Position. So benötigt der Mengennachweis keine vertraulichen Stundensätze.

### Reihenfolge eines Abgleichs

1. **Berechtigung und Ziel prüfen.** Projektkontext aus der App serverseitig bestätigen. Die [LV-Kontextfunktion](../services/vectoplan-lv/routes/context.py) besitzt einen Ersatzwert `1`. Dieser ist für die neue Integration unzulässig. Ohne bestätigten Mandanten, Projekt und Berechtigung abbrechen. Lese-, Kosten-, Schreib- und Veröffentlichungsrechte unterscheiden.
2. **Stand bündeln.** Bei bestätigter Änderung einen dauerhaften Auftrag vormerken und kurze Änderungsfolgen zusammenfassen. Bis Ereignisse bereitstehen, ist ein expliziter Abruf mit zusätzlicher Prüfung beim Öffnen sinnvoll. Regelmäßig verpasste Aktualisierungen abgleichen. Kein Browserfenster als Voraussetzung für die spätere Automatik.
3. **Vollständig lesen.** Core liest den gespeicherten CAD-Stand und die passenden Chunk-Objekte. Der [Chunk-Client](../services/vectoplan-core/src/clients/chunk_client.py) prüft bereits Seitenwechsel und Obergrenzen. Zusätzlich Übersicht, Detailseiten und Abschlussstand auf gleiche Revision, Umfang und Anzahl prüfen. Bei Wechsel wiederholen. Keine ungeprüften Client-Payloads, Ansichtsfilter oder Teilantworten als vollständiges Modell verarbeiten.
4. **Nachweis sichern.** `building-current` und `cad-design-v1` werden fortgeschrieben. Für einen belegbaren Stand den verwendeten Bauteilauszug samt Daten und Abhängigkeiten revisionsfest referenzieren oder speichern. Bei Vorschauen keine Projektdateien erzeugen. Den aktuellen, publizierenden Core-Erzeugungspfad dafür nicht ungeprüft verwenden.
5. **Gebündelt auflösen.** Eindeutige Paket-, Varianten- und Materialreferenzen gesammelt an Library geben. Historische Revisionen gezielt auflösen. Bei fehlender Revision keinen stillen Wechsel auf die jüngste Fassung. Preise nur im berechtigten LV-Kontext abrufen. Keine Netzaufrufe pro Zelle oder Kostenzeile.
6. **Vergleichen.** Beiträge, Positionen, Konflikte, Preisfolgen und Ausnahmen deterministisch berechnen. Technischen Ausfall, fehlende Berechtigung und unvollständiges Modell strikt von einem fachlich vollständig bestätigten leeren Modell unterscheiden. Bei zweifelhaften Zuordnungen betroffene Altbeiträge sperren und kennzeichnen. Ein fehlender Preis darf den Fortschritt unabhängiger Mengen nicht blockieren.
7. **Einmalig buchen.** Den erwarteten LV-Bearbeitungsstand, Quellenstand und die Rechte erneut prüfen. Eine Transaktion pro konsistentem Änderungssatz. Eindeutige Beitragsschlüssel und ein wiederholsicherer Auftrag aus Verbindung, Zielstand, Modell-, Regel- und Preisstand verhindern Duplikate. Bei parallelem Autosave Konflikt neu abgleichen. Ein älterer Auftrag darf keinen jüngeren Stand zurücksetzen.
8. **Ergebnis übergeben.** Änderungen und Ausnahmegründe protokollieren. [Filecloud-Regeln](PROJEKTDATEIEN.md) und [LV-Manifest](../services/vectoplan-lv/project_files.json) beachten. Vorhandene LV-Übertragungen laufen bereits über den Transaktionsabschluss. Ein neuer freigegebener Mengennachweis wäre eine eigene Dokumentart. Entwurfsvergleiche und Vorschauberechnungen bleiben außerhalb der Projektakte.

**Betrieb bei großen Projekten.** Zuerst eine nachvollziehbare vollständige Neuberechnung als Referenz implementieren. Danach nur geänderte Bauteile samt abhängigen Öffnungen, Anschlüssen und Gruppen rechnen. Für Tests das Ergebnis gegen die vollständige Berechnung vergleichen. Versionsgebundene Seiten und gruppierte Mengen pro Objekt vermeiden den Transport mehrfach identischer Konturen pro Zelle. Laufzeit, Anzahl gelesener Objekte, ungeklärte Zuordnungen, offene Preise und Alter des letzten vollständigen Stands sichtbar machen.

## 7 · Reihenfolge und Abnahme

| Schritt | Lieferbares Ergebnis | Bedingung für den nächsten Schritt |
|---|---|---|
| 1 · Vergleichslauf | Eine gespeicherte gerade Mauerwerkswand 240 mm, ein Geschoss, optional ein eindeutig zugeordnetes Rechteckfenster. Bericht über Quell-ID, Länge, Höhe, Dicke, Öffnung, m², m³ und Materialbezug. Kein Schreiben ins LV. | Zwei identische Läufe liefern dieselben Beiträge. Verlängern, Verschieben, Öffnung ändern und Löschen sind fachlich nachvollziehbar. |
| 2 · Eine vollständige Library-Leistung | Freigegebene Vorlage „Mauerwerk herstellen“ mit überprüftem Material, Kostenzeilen, Preisstand, Mengenregel und Kostengruppe. | Herkunft jedes Werts ist sichtbar. Fehlende Preise werden erkannt. Projektspezifische Anpassungen wirken nur im Projekt. |
| 3 · Geschützter Entwurf | Ausgewählter LV-Bereich mit automatischen Beiträgen, Aufschlüsselung, Abweichungen und Vergleich vor der ersten Übernahme. | Kein doppelter Ansatz, keine ungewollte Änderung von EP, GAEB, Aufmaß oder freigegebenen Ständen. |
| 4 · Zweiter Speicherweg | Automatische Grundrisse mit Geschossabweichungen, bestätigte freie Bauteile und weitere Editor-Platzierungen. | Dieselbe fachliche Testwand ergibt aus allen unterstützten Quellen die gleichen Mengen. Ein projiziertes oder verknüpftes Bauteil zählt genau einmal. |
| 5 · Ausbau | Mehrschichtige Wände, Putz, Dämmung, Decken, Böden, Dächer, Fenster, Rückbau und bestätigte Importobjekte. | Pro Typ eigener Prüfkatalog mit Maßeinheit, Leistungsgrenze, Materialbezug und Vertragsregel. |

### Mindesttests vor automatischem Schreiben

- Standardwand wie in Abschnitt 1, zweites identisches Bauteil mit eigener ID, erneuter Lauf und anschließende Entfernung eines Beitrags. Erwartete Mengenfolge 27 → 54 → 54 → 27 m².
- Gleiche Wand über Projektionsansicht und Ursprung geliefert. Trotz unterschiedlicher Darstellungen genau ein Beitrag. Wechsel der aktiven Etage, ausgeblendete Layer oder LOD ändern die Summe nicht.
- Änderung um 200 mm innerhalb desselben Rasters. Die Nettofläche steigt bei unverändertem Fenster um 0,600 m². Eine reine Verschiebung ohne geänderte Anschlüsse lässt die Menge unverändert.
- Zwei überlappende Öffnungen, Öffnung am Rand, falscher Host, Außen- und Innenputz, Eckstoß und unterschiedliche Wanddicken. Exakte Schnittmenge oder klarer Prüfgrund. Keine stillen Ersatzmaße.
- Automatischer Grundriss über drei Geschosse, nur im EG eine Eingangstür, im zweiten Geschoss eine Abweichung. Keine pauschale Verdreifachung, kein zusätzlicher Betonblock.
- Geänderte Kostensätze der Library bei lokaler Lohnabweichung, gelöschter Vorlagenzeile und manuellem EP. Historischer Stand reproduzierbar, neue Werte nur nach bestätigtem Vergleich.
- Ungültige Einheit, fehlender Satz, abgelaufener Preis, unbekannte Variante, Quelle mit Zelllimit, unterbrochene Verbindung, doppelte Nachricht, verspätetes Ergebnis und parallele Bearbeitung. Keine falsche Nullsumme und kein Datenverlust.
- Projekt- und Mandantenwechsel, unberechtigter Abruf, ungeprüfter Modellinhalt, gesperrte Version und laufende Abrechnung. Keine fremden Daten und kein automatisches Überschreiben.
- LV, PDF mit und ohne Preise, Urkalkulation und GAEB X84 mit dem freigegebenen Stand vergleichen. Summen und Rundungsreste müssen erklärbar sein. Preisfreie Ausgaben bleiben preisfrei.

### Fachliche Festlegungen vor dem Pilotbetrieb

Für den ersten echten Wandtyp einen Zeichnungsfall und ein manuell geprüftes Vergleichs-LV auswählen. Die maßgebliche Bezugslinie, Öffnungsregel, enthaltenen Leistungen, Kostengruppensystem, Gruppierung je Gewerk oder Geschoss und den freigegebenen Firmenpreisstand gemeinsam festhalten. Erst wenn der Vergleich den Rechenweg bis zum einzelnen Bauteil belegt, die automatische Übernahme für diesen Typ aktivieren.
