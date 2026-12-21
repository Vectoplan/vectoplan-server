# Lokale Texturen und Himmel

Die folgenden externen Texturen und vier fotografischen Himmel sind CC0. Quellen und Lizenzhinweise stehen bei [Poly Haven](https://polyhaven.com/license) und [ambientCG](https://docs.ambientcg.com/license/). Der Worker liest sie lokal. Für CAD liegen verkleinerte, für den Bildschirm aufbereitete Vorschauen unter `vectoplan-cad/static/cad/landscape`. Die GLB-Modelle und ihre Vorschaubilder stammen separat aus `vectoplan-library/scripts/build_render_models.py` und `vectoplan-cad/tools/render_model_thumbnails.py`.

## Eigene Himmel und Stilbilder

`scripts/build_skies.cjs` erzeugt die zusätzlichen HDR-Himmel `dawn`, `twilight` und `night` sowie ihre lokalen CAD-Vorschauen mit Node und sharp. Cycles zeichnet die Sterne winkelabhängig. Das Beispielhaus für den Stilwähler stammt aus `scripts/style_study.py`. Mit der Python-Umgebung des Workers, Node und Blender lassen sich die WebP-Karten über `python scripts/build_style_cards.py` erneut berechnen. Optional kann der Pfad zur Blender-Anwendung als Argument angegeben werden. Die Lichtwerte kommen aus `vectoplan-cad/static/cad/js/render_profiles.js`.

## Himmelsbilder

360°-Panoramen in 2K, Radiance HDR, für die Weltbeleuchtung und als Hintergrund.

| Datei ohne .hdr | Quelle |
| --- | --- |
| `clear` | [kloppenheim_06_puresky](https://polyhaven.com/a/kloppenheim_06_puresky) |
| `cloudy` | [kloofendal_48d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) |
| `overcast` | [overcast_soil_puresky](https://polyhaven.com/a/overcast_soil_puresky) |
| `dusk` | [qwantani_dusk_2_puresky](https://polyhaven.com/a/qwantani_dusk_2_puresky) |

## Materialien

Jeweils 1K JPG mit den Kanälen `_diff` (Farbe, sRGB), `_nor_gl` (OpenGL-Normale) und `_rough` (Rauheit). Bei ambientCG entsprechen diese Color, NormalGL und Roughness.

| Dateipräfix | Quelle |
| --- | --- |
| `grass` | [Grass001](https://ambientcg.com/view?id=Grass001) |
| `asphalt` | [asphalt_02](https://polyhaven.com/a/asphalt_02) |
| `pavers` | [pavement_03](https://polyhaven.com/a/pavement_03) |
| `plaster` | [Plaster001](https://ambientcg.com/view?id=Plaster001) |
| `roof` | [RoofingTiles006](https://ambientcg.com/view?id=RoofingTiles006) |
| `gravel` | [gravelly_sand](https://polyhaven.com/a/gravelly_sand) |
| `concrete` | [concrete_floor_02](https://polyhaven.com/a/concrete_floor_02) |
