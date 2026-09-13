# F8-Korrelation: zweite Aufnahme vom 05.09.2026

Quelle: `tmp/editor-f8-perf_ce8b33f775b14caf.json`. Read-only ausgewertet; keine Projektmutationen oder Produktivänderungen.

## Ergebnis

Die Aufnahme zeigt sowohl lange CPU-Aufgaben **zwischen** regulären Frames als auch zwei echte GPU-Wartephasen. WorldEdit war in allen 205 Frames inaktiv. Eine WorldEdit-/Hotbar-Optimierung ist aus dieser Aufnahme nicht begründbar.

Gesamt: 13,66 FPS; Frame-Median 40 ms; p95 280,2 ms; Maximum 533,4 ms. Geladene Chunks 1098→1203, gerenderte Chunks 1005→1031, Meshes 2953→3008. CPU pro regulärem Frame durchschnittlich 31,749 ms. RenderSubmit Median 21 ms, Maximum 46,4 ms.

## CPU-Pausen korrekt zugeordnet

`frame.atMs` ist der rAF-Zeitstempel, **nicht** der tatsächliche Callback-Beginn. Für die Zuordnung wurden `timing.callbackStartedAtMs` und das CPU-Ende (`callbackStartedAtMs + cpuTotalMs`) verwendet. 24 von 25 Browser-Longtasks liegen vollständig außerhalb dieser CPU-Intervalle. Nur eine 60-ms-Longtask überlappt einen regulären Callback (52,2 ms Überlappung).

| Browser-Longtask (Start–Ende, ms) | Dauer | Anschließender tatsächlicher Callback | Reguläres RenderSubmit danach |
| --- | ---: | ---: | ---: |
| 159060,9–159556,9 | 496 ms | 159558,1 | 18,3 ms |
| 149789,7–150158,7 | 369 ms | 150160,5 | 20,8 ms |
| 157629,5–157940,5 | 311 ms | 157941,5 | 24,2 ms |
| 150440,4–150744,4 | 304 ms | 150746,1 | 22,5 ms |
| 156468,6–156772,6 | 304 ms | 156773,9 | 20,7 ms |

Die längste Pause führt zum 533,4-ms-Frameabstand: Der Callback mit altem rAF-Zeitstempel 159056,1 beginnt tatsächlich erst 159558,1, also 502 ms verspätet. Während der Pause bleiben Meshes 3003, Geometrien 5287 und Texturen 89 konstant; die geladenen Chunks steigen 1182→1194. Im Intervall bzw. an seiner gerundeten Endgrenze liegen sechs Registry-Scans von zusammen 176,6 ms. Diese Messungen erklären einen belegten Teil, jedoch nicht die gesamte 496-ms-Aufgabe.

Sieben der acht Overlay-Syncs sind praktisch deckungsgleich mit eigenen Longtasks (185,8; 128,3; 191,5; 149,5; 157,9; 122,4; 160,6 ms). Weitere lange Aufgaben haben im vorhandenen Capture keine feinere Funktionszuordnung. Tastatur-Handler liegen maximal bei 3,1 ms; hohe Input-Event-Dauern sind überwiegend Queue-/Darstellungswartezeiten.

## GPU-Ausreißer

121 gültige Queries: Median 23,924 ms, p95 37,222 ms, Maximum 275,018 ms. 82 Abfragen wurden ausgelassen, zwei verworfen. Ohne die beiden größten Werte liegt der Mittelwert der übrigen 119 Messungen bei 24,470 ms. GPU-Messungen sind daher eine Stichprobe, keine vollständige Attribution aller 205 Frames.

| GPU-Frame (`frameAtMs`) | GPU-Zeit | CPU-RenderSubmit | CPU-Ende | Nächster Callback | Folgender rAF-Abstand |
| --- | ---: | ---: | ---: | ---: | ---: |
| 152241,5 | 275,018 ms | 32,3 ms | 152323,1 | 152555,4 | 293,5 ms |
| 154241,9 | 232,218 ms | 17,6 ms | 154293,7 | 154498,7 | 253,3 ms |

Zwischen dem jeweiligen CPU-Ende und dem folgenden Callback liegt **keine** aufgezeichnete Browser-Longtask. Diese beiden Pausen passen zu GPU-/Präsentationswartezeit. Unmittelbar vorher werden kleine Worker-Ergebnisse installiert: vier Meshes mit 37 Quads bzw. zwei Meshes mit zwei Quads. Das ist eine Korrelation und beweist keine Shaderkompilierung oder Upload-Ursache; deren Zeiten werden bisher nicht einzeln erfasst. Im ersten Fall bleibt der Shadow-/Environment-Zähler konstant; im zweiten erhöht sich die Zahl der Shadowcaster 375→388 und der Terrain-Change-Zähler 81→82, der Environment-Refresh-Zähler bleibt 28.

Gemessener Adapter: ANGLE/D3D11 auf NVIDIA GeForce RTX 3070; Drawing Buffer 1817×808, PixelRatio 0,9, Antialiasing aus. Der hohe GPU-Grundaufwand und die zwei Ausreißer bestehen zusätzlich zu den CPU-Pausen.

## Konkrete verbleibende Messlücke

`scene_runtime.ts` hat neben dem gemessenen rAF-Renderpfad einen synchronen `renderOnce`-Pfad. Dieser ruft `updateTargeting`, Environment-/Avatar-Updates, `renderGeographicScene` und `renderStoreFrame` auf, ohne F8-Phasen/GPU-Query und ohne laufenden Renderloop als Ausschlussbedingung. Aufrufer sind u.a. Chunk-Queue-Abschluss, `scheduleCommandChunkRender`, vollständiger Refresh und Dirty-Reload.

Darum entlasten die obigen Intervalle den **gemessenen regulären** Renderpfad, schließen zusätzliches Rendering oder Uploads aus `renderOnce` aber nicht aus. Eine gezielte Messung dieses Pfads mit Aufrufgrund wäre der nächste belastbare Schritt. Aus der Aufnahme allein sind Shaderkompilierung, Buffer-Upload und übrige ungemessene Callback-Arbeit nicht voneinander trennbar.

## Einordnung der ersten Aufnahme

Die zuvor diskutierten 309 ms von `hotbar-library-selection:message-received` sind `Date.now() - selection_started_at_epoch_ms`, also Ende-zu-Ende-Latenz, keine Handler-CPU-Zeit. Slotwahl 0,3 ms, iframe-Arbeit vor Dispatch 0,3 ms, ACK-Abgleich 0 ms. Zeitgleich liegt eine 308-ms-Longtask bei 59276,2–59584,2 vor; dort wird WorldEdit aktiviert. Ohne feinere Aktivierungsphasen lässt sich deren interner Aufwand nicht weiter sicher zuordnen.
