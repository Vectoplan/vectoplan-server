  function parcelContextBounds() {
    if (state.input?.document?.plan_profile?.asset_kind === "cad_bridge") return null;
    return VectoplanSiteContext.bounds((state.parcelSelection?.parcels || [])
      .flatMap(parcel => parcelModelPolygons(parcel).flat(2)));
  }

  function sitePaperFrame() {
    return VectoplanSiteContext.paperFrame(parcelContextBounds(), state.paperFormat || "A4",
      state.paperOrientation || "auto", state.paperScale || "auto");
  }

  function viewportCamera(viewport) {
    const frame=sitePaperFrame();
    return cameraForBounds(frame || focusedProjectionBounds(viewport) || northUpBounds(viewport?.model_view_box_mm), frame?1.15:1.2);
  }

  function displayPointToLonLat(point) {
    const origin = state.parcelSelection?.projectCoordinate;
    if (!origin) return null;
    const anchor = lonLatToModelMm(origin.longitude, origin.latitude);
    const degree = wgs84MetresPerDegree(origin.latitude);
    return [origin.longitude + (point[0]-anchor[0])/(degree.longitude*1000),
      origin.latitude - (point[1]-anchor[1])/(degree.latitude*1000)];
  }

  async function loadMapProvider() {
    try {
      const result = await fetchJson(`${routePrefix}/map/context-provider`);
      state.mapProvider = result.provider;
      state.mapFallback = result.fallback;
      renderPlan();
    } catch (error) {
      const status=document.getElementById("cad-map-status");
      if(status) status.textContent="Umgebungskarte momentan nicht erreichbar.";
    }
  }

  function renderMapBackground(defs) {
    const selection=state.parcelSelection;
    const enabled=state.showContextMap !== false && selection?.parcels?.length && selection.projectCoordinate
      && !state.planOverview && state.input?.document?.plan_profile?.asset_kind !== "cad_bridge";
    const attribution=document.getElementById("cad-map-attribution");
    if(attribution) attribution.hidden=!enabled || !state.mapProvider;
    if(!enabled || !state.mapProvider) return;
    const mask=svgEl("mask",{id:"cad-context-map-mask",maskUnits:"userSpaceOnUse",maskContentUnits:"userSpaceOnUse"});
    mask.append(svgEl("rect",{class:"context-map-mask-extent",fill:"white"}));
    selection.parcels.forEach(parcel=>mask.append(svgEl("path",{d:parcelPathData(parcel),fill:"black","fill-rule":"evenodd"})));
    defs.append(mask);
    state.mapGroup=svgEl("g",{class:"cad-context-map",mask:"url(#cad-context-map-mask)","pointer-events":"none"});
    svg.append(state.mapGroup);
    updateMapTiles();
  }

  function updateMapTiles() {
    const group=state.mapGroup,camera=state.camera;
    if(!group?.isConnected || !camera || !state.mapProvider || state.planOverview) return;
    const nw=displayPointToLonLat([camera.x,camera.y]),se=displayPointToLonLat([camera.x+camera.width,camera.y+camera.height]);
    if(!nw || !se) return;
    const extent=svg.querySelector(".context-map-mask-extent"),mask=svg.querySelector("#cad-context-map-mask");
    for(const node of [extent,mask]) if(node) Object.entries(camera).forEach(([key,value])=>node.setAttribute(key,String(value)));
    const provider=state.mapProvider;
    const tiles=VectoplanSiteContext.tilesForViewport([nw[0],se[1],se[0],nw[1]],svg.clientWidth,provider.maxZoom || 19);
    const alive=new Set();
    const current=new Map([...group.children].map(node=>[node.dataset.tile,node]));
    tiles.forEach(tile=>{
      const key=`${provider.id}:${tile.z}:${tile.x}:${tile.y}`;alive.add(key);
      if(current.has(key)) return;
      const [west,south,east,north]=tile.bounds;
      const start=lonLatToModelMm(west,north),end=lonLatToModelMm(east,south);
      const url=provider.tileUrl.replaceAll("{z}",tile.z).replaceAll("{x}",tile.x).replaceAll("{y}",tile.y);
      const node=svgEl("image",{href:url,x:start[0],y:start[1],width:end[0]-start[0]+.1,height:end[1]-start[1]+.1,
        preserveAspectRatio:"none","data-tile":key});
      node.addEventListener("error",()=>{
        if(state.mapFallback && state.mapProvider.id!==state.mapFallback.id) {
          state.mapProvider=state.mapFallback;updateMapTiles();
        } else {
          const status=document.getElementById("cad-map-status");if(status) status.textContent="Einige Kartenkacheln sind momentan nicht verfügbar.";
        }
      },{once:true});
      group.append(node);
    });
    current.forEach((node,key)=>{if(!alive.has(key))node.remove();});
    const attribution=document.getElementById("cad-map-attribution");
    if(attribution) { attribution.textContent=state.mapProvider.attribution.label;attribution.href=state.mapProvider.attribution.url; }
  }

  function parcelGridGuideKey(parcelId, start, end) {
    return VectoplanParcelGrid.parcelGridGuideIdentity(parcelId, start, end);
  }

  function parcelGridCellSize() {
    const frame=state.input?.coordinate_frame || {};
    return Number(frame.modelCellSizeMm) || Number(frame.metersPerCell)*1000 || 1000;
  }

  function parcelGridModel() {
    const selection=state.parcelSelection,cell=parcelGridCellSize();
    if(!selection?.projectCoordinate) return {parcels:[],guides:[]};
    const parcels=[],guides=[];
    selection.parcels.forEach(parcel=>{
      parcelPolygons(parcel).forEach(raw=>{
        const rings=raw.map(r=>r.map(p=>lonLatToWorldModelMm(p[0],p[1])).filter(Boolean).map(p=>p.map(v=>v/cell)));
        parcels.push({parcelId:parcel.parcelId,rings});
        raw.forEach((rawRing,ringIndex)=>{
          const ring=[...rings[ringIndex]],geo=[...rawRing];
          if(geo.length>1 && sameLonLat(geo[0],geo.at(-1))) {ring.pop();geo.pop();}
          if(ring.length<3) return;
          const orientation=signedRingArea(ring)>=0?1:-1;
          ring.forEach((start,i)=>{
            const end=ring[(i+1)%ring.length],dx=end[0]-start[0],dy=end[1]-start[1],length=Math.hypot(dx,dy);
            if(length<.05) return;
            const sign=ringIndex===0?orientation:-orientation;
            const inward=[-dy/length*sign,dx/length*sign],rawStart=geo[i],rawEnd=geo[(i+1)%geo.length];
            const outside=[(start[0]+end[0])/2-inward[0]*.2,(start[1]+end[1])/2-inward[1]*.2].map(v=>v*cell);
            if(selection.parcels.some(other=>other!==parcel&&pointInParcelModel(outside,other))) return;
            const stored=persistedGuide(parcel.parcelId,rawStart,rawEnd);
            const depth=stored?.depthMeters ?? selection.parcelGridState?.influenceMeters ?? 3;
            guides.push({id:[start,end].map(p=>p.map(v=>v.toFixed(6)).join(':')).sort().join('|'),
              key:parcelGridGuideKey(parcel.parcelId,rawStart,rawEnd),parcelId:parcel.parcelId,
              start,end,inward,length,depth,boundaryKind:"parcel",rawStart,rawEnd,
              maximumDepth:VectoplanParcelGrid.resolveParcelGridMaximumDepth({points:rings.flat(),start,inward,minimumDepth:64,maximumDepth:512,paddingCells:8})});
          });
        });
      });
    });
    return {parcels,guides};
  }

  function renderParcelContext(defs) {
    if (state.input?.document?.plan_profile?.asset_kind === "cad_bridge") return;
    const selection=state.parcelSelection;
    if(!selection?.projectCoordinate) return;
    const group=svgEl("g",{class:"parcel-context","aria-label":"Flurstücksgrenzen"});
    selection.adjacentParcels.forEach(parcel=>group.append(svgEl("path",{d:parcelPathData(parcel),class:"parcel-boundary parcel-boundary-adjacent","fill-rule":"evenodd"})));
    const clip=svgEl("clipPath",{id:"cad-selected-parcels-clip"});
    selection.parcels.forEach(parcel=>{
      const d=parcelPathData(parcel);
      clip.append(svgEl("path",{d,"clip-rule":"evenodd"}));
      group.append(svgEl("path",{d,class:"parcel-boundary parcel-boundary-selected","fill-rule":"evenodd"}));
    });
    defs.append(clip);svg.append(group);
    state.parcelGridLayer=svgEl("g",{class:"cad-parcel-partition","clip-path":"url(#cad-selected-parcels-clip)","pointer-events":"none"});
    svg.append(state.parcelGridLayer);
    if(state.activeTool==='parcel-grid') { renderParcelPartition();requestParcelPartition(); }
  }

  function requestParcelPartition() {
    if(state.activeTool!=="parcel-grid" || state.parcelGridDrag || !state.parcelSelection?.parcels?.length) return;
    const model=parcelGridModel(),cell=parcelGridCellSize(),camera=state.camera;
    const visiblePoints=[[camera.x,camera.y],[camera.x+camera.width,camera.y+camera.height]].map(northUpPointToModel).map(p=>p.map(v=>v/cell));
    const input={parcels:model.parcels,boundarySegments:model.guides,objectRefs:state.input?.parcel_grid_sources || [],visiblePoints};
    const signature=JSON.stringify(input);
    if(signature===state.parcelPartitionSignature) return;
    state.parcelPartitionSignature=signature;
    if(!state.parcelGridWorker) {
      state.parcelGridWorker=new Worker(app.dataset.parcelGridWorker);
      state.parcelGridWorker.onmessage=event=>{
        if(event.data.id!==state.parcelPartitionSequence || state.parcelGridDrag) return;
        state.parcelPartition=event.data.result || null;
        const status=document.getElementById("cad-grid-status");
        if(status) status.textContent=event.data.error?"Raster konnte nicht berechnet werden.":event.data.result?.status==="zoom-required"?
          "Für einzelne Rasterzellen näher heranzoomen.":event.data.result?.reference?
          "Bestandsraster · Gebäudeachsen und Fassaden bleiben verbindlich.":"Grundstücksraster · Jede Innenlinie ist einzeln einstellbar.";
        renderParcelPartition();scheduleInteractionRender();
      };
    }
    state.parcelGridWorker.postMessage({id:state.parcelPartitionSequence=(state.parcelPartitionSequence || 0)+1,input});
  }

  function renderParcelPartition() {
    const group=state.parcelGridLayer;if(!group?.isConnected) return;
    group.replaceChildren();
    if(state.activeTool!=="parcel-grid") return;
    const paths={straight:[],slanted:[],facade:[]},cell=parcelGridCellSize();
    (state.parcelPartition?.cells || []).forEach(item=>{
      const points=item.polygon.map(p=>modelPointToNorthUp(p.map(v=>v*cell)));
      const bucket=item.boundaryKind==='building-facade'?'facade':item.zone.startsWith('slanted')?'slanted':'straight';
      paths[bucket].push(points.map((p,i)=>`${i?'L':'M'}${p.join(' ')}`).join(' ')+' Z');
    });
    Object.entries(paths).forEach(([kind,items])=>{if(items.length)group.append(svgEl('path',{d:items.join(' '),class:`parcel-partition-${kind}`}));});
  }

  function renderParcelGridHandles() {
    if(state.activeTool!=="parcel-grid") return;
    const cell=parcelGridCellSize(),unit=state.camera.width/Math.max(1,svg.clientWidth);
    const guideGroup=svgEl("g",{class:"parcel-grid-handles"});
    for(const guide of parcelGridModel().guides) {
      const start=modelPointToNorthUp(guide.start.map(v=>v*cell)),end=modelPointToNorthUp(guide.end.map(v=>v*cell));
      const displaced=modelPointToNorthUp(guide.start.map((v,i)=>(v+guide.inward[i])*cell));
      const vector=[displaced[0]-start[0],displaced[1]-start[1]];
      const a=start.map((v,i)=>v+vector[i]*guide.depth),b=end.map((v,i)=>v+vector[i]*guide.depth);
      const active=guide.key===state.parcelSelection.parcelGridState?.activeGuideKey;
      const attributes={"data-parcel-grid-guide-key":guide.key,"data-parcel-id":guide.parcelId,
        "data-start-lon":guide.rawStart[0],"data-start-lat":guide.rawStart[1],"data-end-lon":guide.rawEnd[0],"data-end-lat":guide.rawEnd[1],
        "data-inward-x":vector[0],"data-inward-y":vector[1],"data-depth-meters":guide.depth,"data-maximum-depth":guide.maximumDepth};
      guideGroup.append(svgEl("line",{...attributes,x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:`parcel-grid-guide${active?' is-active':''}`}));
      const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
      guideGroup.append(svgEl("circle",{...attributes,cx:x,cy:y,r:5*unit,class:`parcel-grid-handle${active?' is-active':''}`}));
      if(active) guideGroup.append(svgEl("text",{x:x+10*unit,y:y-10*unit,'font-size':12*unit,class:"parcel-grid-depth-label"},`${guide.depth} Rastereinheiten`));
      if(state.parcelGridDrag?.guideKey===guide.key) {
        guideGroup.append(svgEl("path",{d:[start,end,b,a].map((p,i)=>`${i?'L':'M'}${p.join(' ')}`).join(' ')+' Z',class:"parcel-grid-drag-zone","clip-path":"url(#cad-selected-parcels-clip)"}));
      }
    }
    interactionLayer().append(guideGroup);
  }

  function renderTreeSymbols(primitive) {
    const group=svgEl('g',{class:'primitive primitive-context-trees','data-layer':primitive.layer_ref,'data-context-only':'true'});
    if(!state.visibleLayers.has(primitive.layer_ref)) group.classList.add('layer-hidden');
    const crowns=[],details=[],trunks=[];
    for(const tree of primitive.geometry.tree_instances) {
      const [x,y]=tree.center_mm,r=tree.radius_mm,seed=(tree.variation || 0)*Math.PI*2;
      crowns.push(VectoplanSiteContext.treeOutline(x,y,r,seed,tree.crown_form==='conifer'));
      details.push(VectoplanSiteContext.treeOutline(x-r*.08,y-r*.06,r*.67,seed+1,false));
      const t=Math.min(r*.1,Math.max(60,tree.trunk_radius_mm || 150));
      trunks.push(`M ${x-t} ${y} h ${2*t} M ${x} ${y-t} v ${2*t}`);
    }
    group.append(svgEl('path',{d:crowns.join(' '),class:'tree-plan-crown'}),
      svgEl('path',{d:details.join(' '),class:'tree-plan-detail'}),svgEl('path',{d:trunks.join(' '),class:'tree-plan-trunk'}));
    return group;
  }
