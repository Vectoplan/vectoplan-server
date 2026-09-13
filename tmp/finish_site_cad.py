from pathlib import Path
import json
root=Path(__file__).resolve().parent.parent
cad=root/'services/vectoplan-cad'
p=cad/'static/cad/js/main.js'
s=p.read_text(encoding='utf-8')
start=s.index('  function renderPlanSitePlan(')
end=s.index('\n  function renderBuildingSchematic',start)
s=s[:start]+'''  function renderPlanSitePlan(group, rect) {
    const bounds = parcelContextBounds() || planOverviewBounds();
    if (!bounds) {
      group.append(svgEl("text", {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, class: "plan-placeholder"}, "Grundstück noch nicht gewählt"));
      return;
    }
    const pad = Math.max(bounds.width, bounds.height) * .08;
    const layer = svgEl("svg", {x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      viewBox: `${bounds.x-pad} ${bounds.y-pad} ${bounds.width+2*pad} ${bounds.height+2*pad}`,
      overflow: "hidden", "pointer-events": "none", class: "plan-site-viewport"});
    visibleViewportPrimitives(currentViewport())
      .map(primitive => northUpPrimitive(primitiveWithPointGeometry(primitive)))
      .filter(primitive => state.visibleLayers.has(primitive.layer_ref))
      .sort((a,b) => (renderStyleOrder[a.style_ref] ?? 50) - (renderStyleOrder[b.style_ref] ?? 50))
      .forEach(primitive => layer.append(renderPrimitive(primitive)));
    (state.parcelSelection?.parcels || []).forEach(parcel => layer.append(svgEl("path", {
      d: parcelPathData(parcel), class: "plan-selected-parcel", "fill-rule": "evenodd"})));
    group.append(layer,
      svgEl("circle", {cx: rect.x + rect.width - 720, cy: rect.y + 700, r: 360, class: "plan-north-circle"}),
      svgEl("path", {d: `M ${rect.x + rect.width - 720} ${rect.y + 250} L ${rect.x + rect.width - 900} ${rect.y + 880} L ${rect.x + rect.width - 720} ${rect.y + 760} L ${rect.x + rect.width - 540} ${rect.y + 880} Z`, class: "plan-north-symbol"}),
      svgEl("text", {x: rect.x + rect.width - 720, y: rect.y + 150, class: "plan-north-arrow"}, "N"));
  }
''' + s[end:]
# Bound the plan's actual geometry to its allocated sheet slot. Dimensions
# still measure the building, independently of parcel/paper framing.
s=s.replace('    group.append(layer);\n  }\n\n  function renderPlanSitePlan', '''    const clipped = svgEl("svg", {x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      viewBox: `${rect.x} ${rect.y} ${rect.width} ${rect.height}`, overflow: "hidden"});
    clipped.append(layer);group.append(clipped);
  }

  function renderPlanSitePlan''',1)
# Updating a map mask is O(1), separate from loading tiles after the gesture.
s=s.replace('    renderInteractionOverlay();\n  }\n\n  function scheduleCameraRender', '''    updateMapMaskExtent();
    renderInteractionOverlay();
  }

  function scheduleCameraRender''',1)
s=s.replace('    const extent=svg.querySelector(".context-map-mask-extent"),mask=svg.querySelector("#cad-context-map-mask");\n    for(const node of [extent,mask]) if(node) Object.entries(camera).forEach(([key,value])=>node.setAttribute(key,String(value)));','    updateMapMaskExtent();',1)
idx=s.index('  function updateMapTiles()')
s=s[:idx]+'''  function updateMapMaskExtent() {
    if(!state.mapGroup?.isConnected || !state.camera) return;
    for(const node of [svg.querySelector(".context-map-mask-extent"),svg.querySelector("#cad-context-map-mask")]) {
      if(node) Object.entries(state.camera).forEach(([key,value])=>node.setAttribute(key,String(value)));
    }
  }

'''+s[idx:]
p.write_text(s,encoding='utf-8')
for p in [cad/'templates/cad/index.html',cad/'tests/test_app.py']:
    p.write_text(p.read_text(encoding='utf-8').replace('20260912-interaction-bridge-1','20260912-site-2'),encoding='utf-8')
p=root/'services/vectoplan-editor/package.json'
pkg=json.loads(p.read_text(encoding='utf-8'))
pkg['scripts']['export:cad-parcel-grid']='esbuild src/frontend/world_edit/systems/parcel_grid/cad_controls.ts --bundle --format=iife --global-name=VectoplanParcelGrid --outfile=../vectoplan-cad/static/cad/js/parcel_grid_geometry.js && esbuild src/frontend/world_edit/systems/parcel_grid/cad_worker.ts --bundle --minify --format=iife --outfile=../vectoplan-cad/static/cad/js/parcel_grid_worker.js'
pkg['scripts']['test:cad-parcel-grid']='esbuild tests/cad_parcel_grid.test.ts --bundle --platform=node --format=cjs --outfile=.tmp-tests/cad-parcel-grid.test.cjs && node --test .tmp-tests/cad-parcel-grid.test.cjs'
p.write_text(json.dumps(pkg,indent=2)+'\n',encoding='utf-8')
