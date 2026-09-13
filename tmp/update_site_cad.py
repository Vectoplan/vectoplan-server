from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
path=root/'services/vectoplan-cad/static/cad/js/main.js'
s=path.read_text(encoding='utf-8')
helpers=(root/'tmp/site_cad_functions.js').read_text(encoding='utf-8')
functions=re.findall(r'  (?:async )?function \w+\([\s\S]*?\n  }',helpers)
for function in functions:
    name=re.search(r'function (\w+)',function)[1]
    pattern=r'  (?:async )?function '+name+r'\([\s\S]*?\n  }'
    if re.search(pattern,s): s=re.sub(pattern,lambda m:function,s,count=1)
    else: s=s.replace('  function renderPlan() {',function+'\n\n  function renderPlan() {',1)
start=s.index('    const bounds = viewport.model_view_box_mm;',s.index('  function renderPlan()'))
end=s.index('    const displayPrimitives',start)
s=s[:start]+'''    const frame=sitePaperFrame();
    if(frame) {
      svg.append(svgEl("rect",{x:frame.x,y:frame.y,width:frame.width,height:frame.height,class:"model-frame"}));
      svg.append(svgEl("text",{x:frame.x,y:frame.y-800,class:"model-frame-label"},
        `${frame.format} · 1:${frame.scale} · ${frame.fits?"GRUNDSTÜCKSAUSSCHNITT":"GRUNDSTÜCK ÜBERSCHREITET DAS BLATT"}`));
    }
''' + s[end:]
s=s.replace('    renderParcelContext(defs);','    renderMapBackground(defs);\n    renderParcelContext(defs);',1)
s=s.replace('    renderEditPlacementPreview();','    renderParcelGridHandles();\n    renderEditPlacementPreview();',1)
s=s.replace('  function planOverviewBounds(viewport = currentViewport()) {','  function planOverviewBounds(viewport = currentViewport()) {\n    const selected=parcelContextBounds();\n    if(selected) return selected;',1)
s=s.replace('    state.input = input;\n    loadDoorConfigurations(input);','    state.input = input;\n    if(!state.parcelSelection?.projectCoordinate && input.parcel_selection?.projectCoordinate) state.parcelSelection=normalizeParcelSelection(input.parcel_selection);\n    loadDoorConfigurations(input);',1)
s=s.replace('      state.cameraSettleTimer = 0;\n      scheduleInteractionRender();','      state.cameraSettleTimer = 0;\n      updateMapTiles();\n      requestParcelPartition();\n      scheduleInteractionRender();',1)
s=s.replace('depthMeters: Math.max(1, Math.min(512, Math.round(Number(guide?.depthMeters ?? guide?.depth_meters) || 3))),','depthMeters: Math.max(0, Math.min(512, Math.round(Number(guide?.depthMeters ?? guide?.depth_meters ?? 3)))),')
s=s.replace('      initialDepthMeters: Number(target.dataset.depthMeters) || 3,','      initialDepthMeters: Number(target.dataset.depthMeters) || 0,\n      maximumDepth: Number(target.dataset.maximumDepth) || 512,\n      originalGridState: cloneValue(state.parcelSelection.parcelGridState),')
s=s.replace('    const deltaMillimetres = (point.x - drag.startPoint[0]) * drag.inward[0]\n      + (point.y - drag.startPoint[1]) * drag.inward[1];\n    const depthMeters = Math.max(1, Math.min(512, Math.round(drag.initialDepthMeters + deltaMillimetres / 1000)));', '''    const deltaDepth=((point.x-drag.startPoint[0])*drag.inward[0]+(point.y-drag.startPoint[1])*drag.inward[1])
      / Math.max(1,drag.inward[0]**2+drag.inward[1]**2);
    const depthMeters=VectoplanParcelGrid.snapParcelGridDragDepth({initialDepth:drag.initialDepthMeters,
      initialPointerDepth:0,pointerDepth:deltaDepth,minimumDepth:0,maximumDepth:drag.maximumDepth});
    if(depthMeters===drag.lastDepth) return true;
    drag.lastDepth=depthMeters;''')
s=s.replace('      influenceMeters: depthMeters,','      influenceMeters: current.influenceMeters,',1)
start=s.index('  function updateParcelGridDrag(');end=s.index('  function finishParcelGridDrag(',start)
s=s[:start]+s[start:end].replace('    renderPlan();','    scheduleInteractionRender();')+s[end:]
s=s.replace('    state.parcelGridDrag = null;\n    publishParcelGridState();','''    state.parcelGridDrag = null;
    if(svg.hasPointerCapture?.(event.pointerId)) svg.releasePointerCapture?.(event.pointerId);
    if(event.type==='pointercancel') {
      state.parcelSelection.parcelGridState=drag.originalGridState;
      scheduleInteractionRender();return true;
    }
    if(drag.lastDepth == null || drag.lastDepth===drag.initialDepthMeters) {scheduleInteractionRender();return true;}
    state.parcelPartitionSignature='';
    requestParcelPartition();
    publishParcelGridState();''',1)
s=s.replace('    if (event.repeat || state.roomSubmissionPending || state.roofSubmissionPending) return true;','''    if (event.repeat || state.roomSubmissionPending || state.roofSubmissionPending) return true;
    if(state.parcelGridDrag) {
      finishParcelGridDrag({pointerId:state.parcelGridDrag.pointerId,type:'pointercancel'});
      return true;
    }''',1)
s=s.replace('      geometry.segments_mm = (source.segments_mm || []).map((segment) => segment.map(modelPointToNorthUp));','''      geometry.segments_mm = (source.segments_mm || []).map((segment) => segment.map(modelPointToNorthUp));
      if(source.tree_instances) geometry.tree_instances=source.tree_instances.map(tree=>({...tree,center_mm:modelPointToNorthUp(tree.center_mm)}));''',1)
s=s.replace('  function renderPrimitive(primitive) {','  function renderPrimitive(primitive) {\n    if(primitive.geometry?.tree_instances) return renderTreeSymbols(primitive);',1)
path.write_text(s,encoding='utf-8')
