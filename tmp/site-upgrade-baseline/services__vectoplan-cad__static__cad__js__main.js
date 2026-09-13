(() => {
  "use strict";

  const app = document.querySelector(".cad-app");
  const routePrefix = app.dataset.routePrefix || "/api/v1/cad";
  const svg = document.getElementById("plan-svg");
  const ns = "http://www.w3.org/2000/svg";
  const query = new URLSearchParams(window.location.search);
  const SHARED_MODEL_POLL_INTERVAL_MS = 8000;
  const INTERACTION_QUIET_WINDOW_MS = 2200;
  const projectContext = {
    coreProjectId: query.get("core_project_id") || "",
    projectPublicId: query.get("project_public_id") || query.get("app_project_public_id") || "",
    readOnly: ["1", "true", "yes", "on"].includes((query.get("read_only") || "").toLowerCase()),
    sampleRequested: query.get("sample") === "1",
  };

  const state = {
    input: null,
    activeImportDocumentId: "",
    bridgeDocuments: [],
    layerControlsSignature: "",
    scene: null,
    bootstrap: null,
    activeSheetRef: null,
    activeViewportRef: null,
    selectedPrimitive: null,
    selectedPrimitiveRefs: new Set(),
    selectionDrag: null,
    activeTool: "select",
    visibleLayers: new Set(),
    knownLayers: new Set(),
    drawStart: null,
    drawCurrent: null,
    drawPointerRaw: null,
    wallChainStart: null,
    wallChainSegmentCount: 0,
    roomDraftPoints: [],
    roomSubmissionPending: false,
    roofDraftPoints: [],
    roofDraftClosed: false,
    roofSubmissionPending: false,
    openingHostPreview: null,
    pendingOpeningPlacement: null,
    openingPlacementConfiguration: {
      widthMm: 1000, heightMm: 1250, sillHeightMm: 1000,
      floorMode: "sill", operation: "fixed", hingeSide: "left", swingSide: "positive",
    },
    pendingStairDraft: null,
    stairConfiguration: {
      stairType: "straight", widthMm: 1000, treadCount: 15,
      startSide: "bottom", endSide: "top", direction: "up",
    },
    coordinateInput: {reference: null, target: null, elevationMm: 0, locked: false},
    measurementMode: "length",
    measurementDraftPoints: [],
    measurementResults: [],
    measurementSequence: 0,
    roomLabelEditPrimitive: null,
    commands: [],
    redoCommands: [],
    commandSequence: 0,
    camera: null,
    baseCameraWidth: null,
    pan: null,
    touchPoints: new Map(),
    pinch: null,
    spacePressed: false,
    shiftPressed: false,
    ctrlPressed: false,
    renderScheduled: false,
    interactionRenderScheduled: false,
    interactionLayer: null,
    pointerClient: null,
    cameraRenderScheduled: false,
    cameraSettleTimer: 0,
    parcelSelection: null,
    projectInputLoaded: false,
    projectionLoadSequence: 0,
    lastProjectionParcelSignature: "",
    parcelReloadTimer: 0,
    libraryCatalog: null,
    libraryItems: [],
    selectedLibraryItem: null,
    selectedLibraryVariant: null,
    libraryFilter: "all",
    libraryQuery: "",
    worldSelection: null,
    sharedModelFingerprint: "",
    sharedModelPollBusy: false,
    sharedModelPollTimer: 0,
    workspaceVisible: true,
    lastInteractionAt: 0,
    parcelGridDrag: null,
    cursorPoint: null,
    lastPointerModel: null,
    drawSessionId: 0,
    drawCommandQueue: Promise.resolve(),
    pendingDrawSegments: new Map(),
    building: null,
    buildingStorageKey: "",
    loadedProjectionStoreyId: "",
    elementEdits: new Map(),
    localCopies: [],
    hiddenElementRefs: new Set(),
    clipboard: null,
    editPlacement: null,
    editSequence: 0,
    pointGeometryOverrides: new Map(),
    pointEditMode: false,
    pointDrag: null,
    optimisticElements: new Map(),
    doorConfigurations: new Map(),
    doorConfigurationStorageKey: "",
    snapTarget: null,
    pointTrackingAnchors: [],
    pointTrackingCandidate: null,
    pointTrackingTimer: 0,
    alignmentGuide: null,
    planOverview: false,
    planOverviewPreviousCamera: null,
    planRules: null,
    planPhase: "design",
    planContent: "overview",
    planViewSelection: "all",
    automaticDimensionResults: new Map(),
    automaticSections: new Map(),
    automaticDimensionPending: false,
    storeySceneCache: new Map(),
    storeyOverlayLoads: new Map(),
    modelMutationPending: false,
  };

  const buildingTypes = new Set([
    "residential", "apartment", "industrial", "office", "public",
    "civil", "bridge", "tunnel", "engineering", "infrastructure", "landscape", "other",
  ]);

  const fallbackPlanRules = {
    contract_version: "cad-plan-rules/0.1",
    content_order: ["floor_plans", "site_plan", "elevations", "sections", "longitudinal_section", "cross_sections", "alignment_plan", "drainage_plan", "formwork_plan", "reinforcement_plan", "details", "title_block"],
    content_labels: {
      floor_plans: "Grundrisse", elevations: "Ansichten", sections: "Schnitte",
      title_block: "Plankopf", site_plan: "Lageplan", alignment_plan: "Trassierungsplan",
      longitudinal_section: "Längsschnitt", cross_sections: "Querschnitte",
      drainage_plan: "Entwässerungs- und Leitungsplan", formwork_plan: "Schalplan",
      reinforcement_plan: "Bewehrungsplan", details: "Details",
    },
    phases: {
      design: {label: "Entwurfsplan", summary: "Entwurfsdarstellungen mit Hauptmaßen.", dimensioning: "exterior"},
      permit: {label: "Eingabeplan", summary: "Genehmigungsrelevante Darstellungen mit Haupt- und Öffnungsmaßen.", dimensioning: "exterior_and_openings"},
      execution: {label: "Ausführungsplan", summary: "Vollständige Außen-, Innen- und Öffnungsbemaßung.", dimensioning: "complete"},
    },
    profiles: {
      residential: {label: "Wohngebäude", profile: "building", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
      apartment: {label: "Mehrfamilienhaus", profile: "building", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
      industrial: {label: "Industriegebäude", profile: "building", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
      office: {label: "Bürogebäude", profile: "building", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
      public: {label: "Öffentliches Gebäude", profile: "building", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
      civil: {label: "Tiefbau", domain: "tiefbau", profile: "infrastructure", required: ["site_plan", "alignment_plan", "longitudinal_section", "cross_sections", "drainage_plan", "details", "title_block"]},
      engineering: {label: "Ingenieurbau", domain: "ingenieurbau", profile: "engineering", required: ["floor_plans", "elevations", "sections", "formwork_plan", "reinforcement_plan", "details", "title_block"]},
      bridge: {label: "Brücke", profile: "bridge", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"], aliases: {floor_plans: "Draufsicht", elevations: "Längsansichten", sections: "Regelquerschnitte", site_plan: "Übersichtslageplan"}},
      tunnel: {label: "Tunnel", profile: "tunnel", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"], aliases: {floor_plans: "Trassierungsgrundriss", elevations: "Längsschnitt", sections: "Tunnelquerschnitte"}},
      infrastructure: {label: "Infrastrukturbauwerk", profile: "infrastructure", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
      landscape: {label: "Freianlage", profile: "landscape", required: ["floor_plans", "sections", "title_block", "site_plan"]},
      other: {label: "Sonstiges Bauwerk", profile: "generic", required: ["floor_plans", "elevations", "sections", "title_block", "site_plan"]},
    },
  };

  const toolConfig = {
    select: {label: "Auswahl", hint: "Element anklicken, um seine semantischen Referenzen zu prüfen."},
    selection: {label: "WorldEdit-Auswahl", hint: "Zwei Eckpunkte aufziehen. Der Bereich wird für Räume und weitere WorldEdit-Operationen gespeichert."},
    wall: {label: "Wand", command: "create_wall", hint: "Punkte nacheinander setzen. Strg hält 90°, Umschalt 45°. ESC beendet den Wandzug."},
    opening: {label: "Öffnung", command: "create_opening", hint: "Maus über eine Wand führen und klicken. Fenster und Türen werden ausschließlich wandgebunden eingesetzt."},
    library: {label: "Library-Bauteil", command: "place_library_object", hint: "Start- und Endpunkt wählen. Umschalttaste halten: 45°-Raster."},
    room: {label: "Raum", command: "create_room", hint: "Raumkontur Punkt für Punkt zeichnen. Ab drei Punkten den ersten Punkt anklicken oder ESC drücken, um den Raum zu schließen."},
    roof: {label: "Dach", command: "create_roof", hint: "Dachfläche Punkt für Punkt zeichnen. Ersten Punkt erneut anklicken oder ESC drücken; Dachhaut, Sparren und Pfetten werden parametrisch berechnet."},
    line: {label: "Linie", command: "create_line", hint: "Zwei Punkte auf der Modellfläche wählen, um eine lokale Linie zu erzeugen."},
    dimension: {label: "Messen", command: "create_dimension", hint: "Messart wählen: Strecke mit zwei Punkten oder Fläche per Klick in einen geschlossenen Bereich."},
    section: {label: "Schnitt", command: "create_section_marker", hint: "Zwei Punkte wählen, um im Erdgeschoss eine Schnittmarke A–A anzulegen."},
    "parcel-grid": {label: "Grundstücksraster", hint: "Hellblaue Innenlinie ziehen, um das schräge Grenzraster je Grundstück zu verschieben."},
  };

  const renderStyleOrder = {
    "context-streets": -6, "context-buildings": -5, "context-planning": -4,
    "context-roofs": -3, "context-parcels": -2, "context-trees": -1,
    slab: 5,
    roof: 8,
    room: 10,
    structure: 15,
    component: 16,
    beam: 20,
    column: 22,
    "wall-cut": 30,
    stair: 35,
    opening: 40,
    window: 42,
    door: 44,
    unresolved: 60,
    line: 70,
    dimension: 80,
    annotation: 90,
    "room-label": 92,
  };

  function svgEl(name, attrs = {}, text = null) {
    const node = document.createElementNS(ns, name);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value !== null && value !== undefined) node.setAttribute(key, String(value));
    });
    if (text !== null) node.textContent = text;
    return node;
  }

  function cloneValue(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function selectedPrimitiveCount() {
    return state.selectedPrimitiveRefs.size || (state.selectedPrimitive ? 1 : 0);
  }

  function isPrimitiveSelected(primitiveRef) {
    return state.selectedPrimitiveRefs.has(primitiveRef)
      || (state.selectedPrimitive?.primitive_ref === primitiveRef && state.selectedPrimitiveRefs.size === 0);
  }

  function clearPrimitiveSelection() {
    state.selectedPrimitive = null;
    state.selectedPrimitiveRefs.clear();
    state.selectionDrag = null;
  }

  function setPrimitiveSelection(primitive, refs = null) {
    state.selectedPrimitive = isEditablePrimitive(primitive) ? primitive : null;
    state.selectedPrimitiveRefs = new Set(
      [...(refs || (primitive?.primitive_ref ? [primitive.primitive_ref] : []))]
        .filter((ref) => isEditablePrimitive(sourcePrimitiveForRef(ref))),
    );
  }

  function isEditablePrimitive(primitive) {
    return Boolean(primitive && primitive.selectable !== false && !primitive.metadata?.context_only);
  }

  function togglePrimitiveSelection(primitive, additive = false) {
    if (!primitive?.primitive_ref || !isEditablePrimitive(primitive)) return;
    const refs = additive ? new Set(state.selectedPrimitiveRefs) : new Set();
    if (additive && refs.has(primitive.primitive_ref)) refs.delete(primitive.primitive_ref);
    else refs.add(primitive.primitive_ref);
    const primary = refs.has(primitive.primitive_ref)
      ? primitive
      : sourcePrimitiveForRef([...refs].at(-1));
    const displayPrimary = primary === primitive
      ? primary
      : primary ? northUpPrimitive(primitiveWithPointGeometry(primary)) : null;
    setPrimitiveSelection(displayPrimary, refs);
  }

  function normalizeGridRotation(value) {
    let result = Number.isFinite(Number(value)) ? Number(value) : 0;
    while (result >= 90) result -= 180;
    while (result < -90) result += 180;
    return Math.abs(result) < 1e-8 ? 0 : result;
  }

  function normalizeParcelList(value, maximum = 64) {
    return (Array.isArray(value) ? value : []).slice(0, maximum).map((entry) => {
      const item = entry && typeof entry === "object" ? entry : {};
      const geometry = item.geometry && typeof item.geometry === "object" ? item.geometry : {};
      const parcelId = String(item.parcelId || item.parcel_id || item.id || "").trim();
      if (!parcelId || !["Polygon", "MultiPolygon"].includes(String(geometry.type || ""))) return null;
      return {
        parcelId,
        datasetId: String(item.datasetId || item.dataset_id || "flurstuecke"),
        geometry,
        properties: item.properties && typeof item.properties === "object" ? item.properties : {},
      };
    }).filter(Boolean);
  }

  function normalizeParcelSelection(value) {
    const root = value && typeof value === "object" ? value : {};
    const source = root.detail || root.selection || root.last_map_selection || root;
    const coordinate = source.projectCoordinate || source.project_coordinate || {};
    const longitude = Number(coordinate.longitude ?? coordinate.lon ?? coordinate.lng);
    const latitude = Number(coordinate.latitude ?? coordinate.lat);
    const incomingProjectId = String(source.projectPublicId || source.project_public_id || "").trim();
    const rawGridState = source.parcelGridState || source.parcel_grid_state || {};
    const rawGuides = Array.isArray(rawGridState.guides) ? rawGridState.guides : [];
    const parcelGridState = String(rawGridState.schemaVersion || rawGridState.schema_version || "") === "vectoplan-parcel-grid-state.v1"
      ? {
          schemaVersion: "vectoplan-parcel-grid-state.v1",
          mode: String(rawGridState.mode || "boundary") === "setback" ? "setback" : "boundary",
          setbackMeters: Math.max(0, Math.min(20, Number(rawGridState.setbackMeters ?? rawGridState.setback_meters) || 0)),
          influenceMeters: Math.max(1, Math.min(512, Math.round(Number(rawGridState.influenceMeters ?? rawGridState.influence_meters) || 3))),
          activeParcelId: String(rawGridState.activeParcelId || rawGridState.active_parcel_id || "") || null,
          activeGuideKey: String(rawGridState.activeGuideKey || rawGridState.active_guide_key || "") || null,
          guides: rawGuides.map((guide) => {
            const start = guide?.startLonLat || guide?.start_lon_lat || [];
            const end = guide?.endLonLat || guide?.end_lon_lat || [];
            const values = [Number(start[0]), Number(start[1]), Number(end[0]), Number(end[1])];
            const parcelId = String(guide?.parcelId || guide?.parcel_id || "");
            if (!parcelId || !values.every(Number.isFinite)) return null;
            return {
              parcelId,
              startLonLat: values.slice(0, 2),
              endLonLat: values.slice(2, 4),
              depthMeters: Math.max(1, Math.min(512, Math.round(Number(guide?.depthMeters ?? guide?.depth_meters) || 3))),
            };
          }).filter(Boolean).slice(0, 256),
        }
      : null;
    if (projectContext.projectPublicId && incomingProjectId && incomingProjectId !== projectContext.projectPublicId) return null;
    return {
      projectPublicId: projectContext.projectPublicId || incomingProjectId,
      coordinateSpace: "wgs84",
      // Boundary cells belong to the selected parcel when their centre is
      // inside. Requiring all four corners made rotated walls and openings
      // disappear along parcel edges.
      coveragePolicy: "cell-center",
      revision: Number.isFinite(Number(source.revision)) ? Number(source.revision) : 0,
      projectCoordinate: Number.isFinite(longitude) && Number.isFinite(latitude)
        ? {longitude, latitude}
        : null,
      gridRotationDegrees: normalizeGridRotation(source.gridRotationDegrees ?? source.grid_rotation_degrees),
      parcels: normalizeParcelList(source.parcels || source.features, 64),
      adjacentParcels: normalizeParcelList(source.adjacentParcels || source.adjacent_parcels, 128),
      parcelGridState,
    };
  }

  function parcelSelectionSignature(selection = state.parcelSelection) {
    if (!selection) return "none";
    return JSON.stringify({
      projectPublicId: selection.projectPublicId,
      revision: selection.revision,
      coordinate: selection.projectCoordinate,
      gridRotationDegrees: selection.gridRotationDegrees,
      parcelGridState: selection.parcelGridState,
      parcels: selection.parcels.map((parcel) => parcel.parcelId).sort(),
    });
  }

  function parcelPolygons(parcel) {
    const geometry = parcel?.geometry || {};
    if (geometry.type === "Polygon") return [geometry.coordinates || []];
    return geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)
      ? geometry.coordinates
      : [];
  }

  function exactCoordinateFrame() {
    const frame = state.input?.coordinate_frame || state.input?.coordinateFrame;
    const origin = frame?.storageOrigin;
    const width = Number(frame?.worldWidthCells);
    const height = Number(frame?.worldHeightCells);
    const centralMeridian = Number(frame?.centralMeridianDegrees);
    const originX = Number(origin?.x);
    const originZ = Number(origin?.z);
    const cellSizeMm = Number(frame?.modelCellSizeMm || (Number(frame?.metersPerCell) * 1000));
    if (frame?.schemaVersion !== "vectoplan-earth-grid-frame.v1"
      || frame?.horizontalMapping !== "vectoplan-periodic-equirectangular"
      || !Number.isFinite(width) || width <= 0
      || !Number.isFinite(height) || height <= 0
      || !Number.isFinite(centralMeridian)
      || !Number.isFinite(originX) || !Number.isFinite(originZ)
      || !Number.isFinite(cellSizeMm) || cellSizeMm <= 0) return null;
    return {width, height, centralMeridian, originX, originZ, cellSizeMm};
  }

  function activeStoreyParameters() {
    const profile = state.input?.document?.plan_profile || {};
    const frame = state.input?.coordinate_frame || state.input?.coordinateFrame || {};
    const cellSizeMm = Number(frame.modelCellSizeMm || (Number(frame.metersPerCell) * 1000)) || 1000;
    const activeStorey = state.building?.storeys?.find((storey) => storey.id === state.building.activeStoreyId) || null;
    const elevationMm = Number(activeStorey?.elevationMm ?? profile.storey_elevation_mm);
    const storeyBaseY = Number.isFinite(elevationMm) ? Math.floor(elevationMm / cellSizeMm) : 0;
    return {
      // Storey elevation describes the supporting floor/terrain plane. CAD
      // building blocks start one voxel above it so terrain is never replaced.
      base_y: storeyBaseY + 1,
      storey_base_y: storeyBaseY,
      storey_id: String(activeStorey?.id || profile.storey_id || "ground_floor"),
      storey_name: String(activeStorey?.name || profile.storey_name || "Erdgeschoss"),
      storey_height_mm: Math.max(100, Number(activeStorey?.heightMm || profile.storey_height_mm) || defaultStoreyHeightMm(activeStorey)),
      building_type: String(state.building?.buildingType || "residential"),
      roof_type: String(state.building?.roofType || "gable"),
    };
  }

  function centeredPeriodic(value, width) {
    return ((((value + width / 2) % width) + width) % width) - width / 2;
  }

  function wgs84MetresPerDegree(latitude) {
    const radians = Number(latitude) * Math.PI / 180;
    const semiMajorAxis = 6378137;
    const eccentricitySquared = 6.69437999014e-3;
    const sinLatitude = Math.sin(radians);
    const denominator = Math.sqrt(1 - eccentricitySquared * sinLatitude * sinLatitude);
    const primeVerticalRadius = semiMajorAxis / denominator;
    const meridionalRadius = semiMajorAxis * (1 - eccentricitySquared) / (denominator ** 3);
    return {
      latitude: Math.PI / 180 * meridionalRadius,
      longitude: Math.max(1, Math.PI / 180 * primeVerticalRadius * Math.cos(radians)),
    };
  }

  function lonLatToExactWorldModelMm(longitude, latitude) {
    const frame = exactCoordinateFrame();
    const lon = Number(longitude);
    const lat = Number(latitude);
    if (!frame || !Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    const longitudeDelta = centeredPeriodic(lon - frame.centralMeridian, 360);
    const gridX = longitudeDelta / 360 * frame.width;
    const gridZ = lat / 180 * frame.height;
    const localX = centeredPeriodic(gridX - frame.originX, frame.width);
    const localZ = gridZ - frame.originZ;
    return [localX * frame.cellSizeMm, localZ * frame.cellSizeMm];
  }

  function metricEarthGridDisplayFrame() {
    const frame = exactCoordinateFrame();
    const origin = state.parcelSelection?.projectCoordinate;
    if (!frame || !origin) return null;
    const anchor = lonLatToExactWorldModelMm(origin.longitude, origin.latitude);
    if (!anchor) return null;
    const metresPerDegree = wgs84MetresPerDegree(origin.latitude);
    const gridMmPerDegreeLongitude = frame.width / 360 * frame.cellSizeMm;
    const gridMmPerDegreeLatitude = frame.height / 180 * frame.cellSizeMm;
    const scaleX = metresPerDegree.longitude * 1000 / gridMmPerDegreeLongitude;
    const scaleZ = metresPerDegree.latitude * 1000 / gridMmPerDegreeLatitude;
    if (![scaleX, scaleZ].every((value) => Number.isFinite(value) && value > 0)) return null;
    return {anchorX: anchor[0], anchorZ: anchor[1], scaleX, scaleZ};
  }

  function worldModelPointToMetricDisplay(point) {
    const x = Number(point?.[0]);
    const z = Number(point?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return [0, 0];
    const display = metricEarthGridDisplayFrame();
    if (!display) return [x, z];
    return [
      display.anchorX + (x - display.anchorX) * display.scaleX,
      display.anchorZ + (z - display.anchorZ) * display.scaleZ,
    ];
  }

  function metricDisplayPointToWorldModel(point) {
    const east = Number(point?.[0]);
    const north = Number(point?.[1]);
    if (!Number.isFinite(east) || !Number.isFinite(north)) return [0, 0];
    const display = metricEarthGridDisplayFrame();
    if (!display) return [east, north];
    return [
      display.anchorX + (east - display.anchorX) / display.scaleX,
      display.anchorZ + (north - display.anchorZ) / display.scaleZ,
    ];
  }

  function lonLatToMetricWorldModelMm(longitude, latitude) {
    const selection = state.parcelSelection;
    const origin = selection?.projectCoordinate;
    const lon = Number(longitude);
    const lat = Number(latitude);
    if (!origin || !Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    // The immutable earth-grid frame is used only to retain the storage-origin
    // offset. Distances themselves are calculated in a local metric tangent
    // plane. Treating longitude and latitude as equally sized degrees stretches
    // east/west geometry by about 1/cos(latitude), which is ~62% in Berlin.
    const frameAnchor = lonLatToExactWorldModelMm(origin.longitude, origin.latitude) || [0, 0];
    const metresPerDegree = wgs84MetresPerDegree(origin.latitude);
    const longitudeDelta = centeredPeriodic(lon - Number(origin.longitude), 360);
    const east = longitudeDelta * metresPerDegree.longitude;
    const north = (lat - Number(origin.latitude)) * metresPerDegree.latitude;
    return [frameAnchor[0] + east * 1000, frameAnchor[1] + north * 1000];
  }

  function lonLatToModelMm(longitude, latitude) {
    // First align with the exact chunk/3D Earth grid, then apply the same local
    // WGS84 metric display correction as every construction primitive. This
    // keeps parcel and model coincident without the equirectangular east/west
    // stretching visible at Berlin's latitude.
    const exact = lonLatToExactWorldModelMm(longitude, latitude);
    if (exact) return modelPointToNorthUp(exact);
    const legacyMetric = lonLatToMetricWorldModelMm(longitude, latitude);
    return legacyMetric ? [legacyMetric[0], -legacyMetric[1]] : null;
  }

  function lonLatToWorldModelMm(longitude, latitude) {
    return lonLatToExactWorldModelMm(longitude, latitude)
      || lonLatToMetricWorldModelMm(longitude, latitude);
  }

  function parcelModelPolygons(parcel) {
    return parcelPolygons(parcel).map((polygon) => (Array.isArray(polygon) ? polygon : [])
      .map((ring) => (Array.isArray(ring) ? ring : [])
        .map((coordinate) => lonLatToModelMm(coordinate?.[0], coordinate?.[1]))
        .filter(Boolean))
      .filter((ring) => ring.length >= 3))
      .filter((polygon) => polygon.length > 0);
  }

  function parcelWorldModelPolygons(parcel) {
    return parcelPolygons(parcel).map((polygon) => (Array.isArray(polygon) ? polygon : [])
      .map((ring) => (Array.isArray(ring) ? ring : [])
        .map((coordinate) => lonLatToWorldModelMm(coordinate?.[0], coordinate?.[1]))
        .filter(Boolean))
      .filter((ring) => ring.length >= 3))
      .filter((polygon) => polygon.length > 0);
  }

  function pointInRing(point, ring) {
    let inside = false;
    let previous = ring[ring.length - 1];
    for (const current of ring) {
      if ((current[1] > point[1]) !== (previous[1] > point[1])) {
        const crossing = ((previous[0] - current[0]) * (point[1] - current[1])
          / (previous[1] - current[1])) + current[0];
        if (point[0] < crossing) inside = !inside;
      }
      previous = current;
    }
    return inside;
  }

  function pointInParcelModel(point, parcel) {
    return parcelWorldModelPolygons(parcel).some((polygon) => pointInRing(point, polygon[0])
      && !polygon.slice(1).some((hole) => pointInRing(point, hole)));
  }

  function isTransientMeasurementPrimitive(primitive) {
    const metadata = primitive?.metadata || {};
    const label = String(metadata.label || "").toLowerCase();
    return primitive?.style_ref === "dimension"
      && (metadata.source === "local_cad_command" || label.includes("lokale maßkette") || label.includes("lokale masskette"));
  }

  function visibleViewportPrimitives(viewport) {
    // The Core projection is already masked against the selected parcels.
    // A second client-side centre-point test incorrectly removed complete
    // semantic walls, doors and slabs that cross a parcel boundary.
    const activeStoreyId = state.building?.activeStoreyId || state.loadedProjectionStoreyId;
    const visibleIds = visibleStoreyIds();
    const localCopies = state.localCopies
      .filter((entry) => entry.viewportRef === viewport?.viewport_ref)
      .map((entry) => entry.primitive);
    const sources = [...(viewport?.primitives || []), ...localCopies].map((primitive) => ({
      primitive,
      fallbackStoreyId: state.loadedProjectionStoreyId || activeStoreyId,
    }));
    state.storeySceneCache.forEach((cached, storeyId) => {
      if (!storeyId || storeyId === state.loadedProjectionStoreyId || !visibleIds.has(storeyId)) return;
      const cachedSheet = cached.scene?.sheets?.[0];
      const cachedViewport = cachedSheet?.viewports?.find((entry) => entry.kind === "floor_plan") || cachedSheet?.viewports?.[0];
      (cachedViewport?.primitives || []).filter((primitive) => !primitive.metadata?.context_only)
        .forEach((primitive) => sources.push({primitive, fallbackStoreyId: storeyId}));
    });
    return sources.map(({primitive, fallbackStoreyId}) => {
      if (primitive.metadata?.context_only) return primitive;
      const primitiveStoreyId = String(
        primitive.metadata?.storey_id
        || primitive.metadata?.storeyId
        || primitive.metadata?.parameters?.storey_id
        || fallbackStoreyId
        || "",
      );
      return {
        ...primitive,
        metadata: {
          ...(primitive.metadata || {}),
          storey_id: primitiveStoreyId,
          storey_display_mode: storeyDisplayMode(primitiveStoreyId),
        },
      };
    }).filter((primitive) => {
      if (primitive.metadata?.context_only) return true;
      if (state.hiddenElementRefs.has(primitive.primitive_ref)) return false;
      if (isTransientMeasurementPrimitive(primitive)) return false;
      const primitiveStoreyId = String(
        primitive.metadata?.storey_id
        || primitive.metadata?.storeyId
        || primitive.metadata?.parameters?.storey_id
        || "",
      );
      if (primitiveStoreyId) return visibleIds.has(primitiveStoreyId);
      return !activeStoreyId || activeStoreyId === state.loadedProjectionStoreyId;
    });
  }

  function primitiveWithPointGeometry(primitive) {
    const geometry = state.pointGeometryOverrides.get(primitive?.primitive_ref);
    return geometry ? {...primitive, geometry: cloneValue(geometry)} : primitive;
  }

  function parcelContextBounds() {
    if (state.input?.document?.plan_profile?.asset_kind === "cad_bridge") return null;
    const parcels = [
      ...(state.parcelSelection?.parcels || []),
      ...(state.parcelSelection?.adjacentParcels || []),
    ];
    const points = parcels.flatMap((parcel) => parcelModelPolygons(parcel).flat(2));
    if (!points.length) return null;
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    return {
      x: Math.min(...xs), y: Math.min(...ys),
      width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
      height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
    };
  }

  function parcelPathData(parcel) {
    return parcelModelPolygons(parcel).map((polygon) => polygon.map((ring) => ring
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point[0]} ${point[1]}`)
      .join(" ") + " Z").join(" ")).join(" ");
  }

  function parcelGridGuideKey(parcelId, start, end) {
    // Keep this byte-for-byte compatible with the 3D editor's
    // parcelGridGuideIdentity contract so the active guide survives the
    // CAD -> app -> editor synchronization round-trip.
    const token = (point) => `${Number(point[0]).toFixed(8)}:${Number(point[1]).toFixed(8)}`;
    const endpoints = [token(start), token(end)].sort();
    return `${parcelId}:${endpoints[0]}|${endpoints[1]}`;
  }

  function sameLonLat(first, second) {
    return Array.isArray(first) && Array.isArray(second)
      && Math.abs(Number(first[0]) - Number(second[0])) < 1e-7
      && Math.abs(Number(first[1]) - Number(second[1])) < 1e-7;
  }

  function persistedGuide(parcelId, start, end) {
    return (state.parcelSelection?.parcelGridState?.guides || []).find((guide) => (
      guide.parcelId === parcelId
      && ((sameLonLat(guide.startLonLat, start) && sameLonLat(guide.endLonLat, end))
        || (sameLonLat(guide.startLonLat, end) && sameLonLat(guide.endLonLat, start)))
    )) || null;
  }

  function signedRingArea(ring) {
    let area = 0;
    for (let index = 0; index < ring.length; index += 1) {
      const current = ring[index];
      const next = ring[(index + 1) % ring.length];
      area += current[0] * next[1] - next[0] * current[1];
    }
    return area / 2;
  }

  function renderParcelContext(defs) {
    if (state.input?.document?.plan_profile?.asset_kind === "cad_bridge") return;
    const selection = state.parcelSelection;
    if (!selection?.projectCoordinate) return;
    const group = svgEl("g", {class: "parcel-context", "aria-label": "Flurstuecksgrenzen"});
    selection.adjacentParcels.forEach((parcel) => {
      const d = parcelPathData(parcel);
      if (d) group.append(svgEl("path", {d, class: "parcel-boundary parcel-boundary-adjacent", "fill-rule": "evenodd"}));
    });
    selection.parcels.forEach((parcel) => {
      const d = parcelPathData(parcel);
      if (!d) return;
      const patternId = `parcel-grid-${String(parcel.parcelId).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
      const clipId = `${patternId}-clip`;
      const clip = svgEl("clipPath", {id: clipId});
      clip.append(svgEl("path", {d, "fill-rule": "evenodd", "clip-rule": "evenodd"}));
      defs.append(clip);
      const pattern = svgEl("pattern", {
        id: patternId,
        width: 1000,
        height: 1000,
        patternUnits: "userSpaceOnUse",
        patternTransform: `rotate(${-selection.gridRotationDegrees})`,
      });
      pattern.append(svgEl("path", {d: "M 0 0 H 1000 M 0 0 V 1000", class: "parcel-grid-line"}));
      defs.append(pattern);
      group.append(svgEl("path", {
        d,
        class: "parcel-grid-surface",
        fill: `url(#${patternId})`,
        "fill-rule": "evenodd",
      }));

      const rawPolygons = parcelPolygons(parcel);
      const modelPolygons = parcelModelPolygons(parcel);
      rawPolygons.forEach((rawPolygon, polygonIndex) => {
        const rawRing = Array.isArray(rawPolygon?.[0]) ? [...rawPolygon[0]] : [];
        const modelRing = Array.isArray(modelPolygons?.[polygonIndex]?.[0]) ? [...modelPolygons[polygonIndex][0]] : [];
        if (rawRing.length > 1 && sameLonLat(rawRing[0], rawRing[rawRing.length - 1])) rawRing.pop();
        if (modelRing.length > 1 && Math.hypot(modelRing[0][0] - modelRing[modelRing.length - 1][0], modelRing[0][1] - modelRing[modelRing.length - 1][1]) < 0.001) modelRing.pop();
        if (rawRing.length !== modelRing.length || modelRing.length < 3) return;
        const orientation = signedRingArea(modelRing) >= 0 ? 1 : -1;
        for (let index = 0; index < modelRing.length; index += 1) {
          const start = modelRing[index];
          const end = modelRing[(index + 1) % modelRing.length];
          const rawStart = rawRing[index];
          const rawEnd = rawRing[(index + 1) % rawRing.length];
          const dx = end[0] - start[0];
          const dy = end[1] - start[1];
          const length = Math.hypot(dx, dy);
          if (length < 1) continue;
          const inward = orientation > 0 ? [-dy / length, dx / length] : [dy / length, -dx / length];
          const stored = persistedGuide(parcel.parcelId, rawStart, rawEnd);
          const depthMeters = stored?.depthMeters || selection.parcelGridState?.influenceMeters || 3;
          const offset = depthMeters * 1000;
          const guideKey = parcelGridGuideKey(parcel.parcelId, rawStart, rawEnd);
          const stripEndStart = [start[0] + inward[0] * offset, start[1] + inward[1] * offset];
          const stripEndEnd = [end[0] + inward[0] * offset, end[1] + inward[1] * offset];
          group.append(svgEl("polygon", {
            points: [start, end, stripEndEnd, stripEndStart].map((point) => point.join(",")).join(" "),
            class: "parcel-grid-boundary-strip",
            "clip-path": `url(#${clipId})`,
          }));
          const boundaryGrid = svgEl("g", {class: "parcel-grid-boundary-cells", "clip-path": `url(#${clipId})`});
          const depthRows = Math.min(128, Math.max(1, Math.ceil(depthMeters)));
          for (let row = 0; row <= depthRows; row += 1) {
            const rowOffset = Math.min(offset, row * offset / depthRows);
            boundaryGrid.append(svgEl("line", {
              x1: start[0] + inward[0] * rowOffset,
              y1: start[1] + inward[1] * rowOffset,
              x2: end[0] + inward[0] * rowOffset,
              y2: end[1] + inward[1] * rowOffset,
              class: "parcel-grid-boundary-cell",
            }));
          }
          const segmentColumns = Math.min(256, Math.max(1, Math.ceil(length / 1000)));
          for (let column = 0; column <= segmentColumns; column += 1) {
            const along = column / segmentColumns;
            const basePoint = [start[0] + dx * along, start[1] + dy * along];
            boundaryGrid.append(svgEl("line", {
              x1: basePoint[0],
              y1: basePoint[1],
              x2: basePoint[0] + inward[0] * offset,
              y2: basePoint[1] + inward[1] * offset,
              class: "parcel-grid-boundary-cell",
            }));
          }
          group.append(boundaryGrid);
          group.append(svgEl("line", {
            x1: stripEndStart[0],
            y1: stripEndStart[1],
            x2: stripEndEnd[0],
            y2: stripEndEnd[1],
            class: `parcel-grid-guide${selection.parcelGridState?.activeGuideKey === guideKey ? " is-active" : ""}`,
            "data-parcel-grid-guide-key": guideKey,
            "data-parcel-id": parcel.parcelId,
            "data-start-lon": rawStart[0],
            "data-start-lat": rawStart[1],
            "data-end-lon": rawEnd[0],
            "data-end-lat": rawEnd[1],
            "data-inward-x": inward[0],
            "data-inward-y": inward[1],
            "data-depth-meters": depthMeters,
          }));
        }
      });
      group.append(svgEl("path", {d, class: "parcel-boundary parcel-boundary-selected", "fill-rule": "evenodd"}));
    });
    if (group.childNodes.length) svg.append(group);
  }

  function showMessage(message, timeout = 3400) {
    // Der Status bleibt für Diagnostik verfügbar, überlagert den Zeichenbereich aber nicht mehr.
    app.dataset.lastStatus = String(message || "");
    window.clearTimeout(showMessage.timer);
    showMessage.timer = window.setTimeout(() => { delete app.dataset.lastStatus; }, timeout);
  }

  function buildingDraftStorageKey(input = state.input) {
    const projectRef = projectContext.coreProjectId
      || projectContext.projectPublicId
      || input?.document?.project_ref
      || "sample";
    return `vectoplan-cad-building.v3:${projectRef}`;
  }

  const defaultStoreyHeightsMm = Object.freeze({
    ground: 2770,
    upper: 2645,
    basement: 2530,
    attic: 1250,
  });

  function buildingStoreyType(storey = {}) {
    const descriptor = `${storey.id || ""} ${storey.name || ""}`.toLowerCase();
    if (/dach|attic/.test(descriptor)) return "attic";
    if (/keller|basement/.test(descriptor) || Number(storey.elevationMm) < 0) return "basement";
    if (/ober|upper/.test(descriptor)) return "upper";
    if (/ground|erdgeschoss/.test(descriptor) || Math.abs(Number(storey.elevationMm) || 0) < 1) return "ground";
    return "upper";
  }

  function defaultStoreyHeightMm(storey = {}) {
    return defaultStoreyHeightsMm[buildingStoreyType(storey)] || defaultStoreyHeightsMm.upper;
  }

  function normalizeStoreyHeightMm(value, storey = {}) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric >= 100) return Math.round(numeric);
    return defaultStoreyHeightMm(storey);
  }

  function formatStoreyHeightMeters(storey) {
    const separator = storey?.heightDecimalSeparator === "." ? "." : ",";
    const fixed = (Math.max(100, Number(storey?.heightMm) || defaultStoreyHeightMm(storey)) / 1000).toFixed(3);
    const [whole, rawFraction] = fixed.split(".");
    let fraction = rawFraction;
    while (fraction.length > 2 && fraction.endsWith("0")) fraction = fraction.slice(0, -1);
    return `${whole}${separator}${fraction}`;
  }

  function parseStoreyHeightMeters(value) {
    const normalized = String(value || "").trim().replace(/\s+/g, "");
    if (!/^\d+(?:[.,]\d{1,3})?$/.test(normalized)) return null;
    const meters = Number(normalized.replace(",", "."));
    if (!Number.isFinite(meters) || meters < 0.1 || meters > 100) return null;
    return Math.round(meters * 1000);
  }

  function defaultBuildingDraft(input) {
    const profile = input?.document?.plan_profile || {};
    const projectedBuilding = input?.building && typeof input.building === "object" ? input.building : {};
    const storeyId = String(profile.storey_id || "ground_floor");
    const elevationMm = Number(profile.storey_elevation_mm);
    const assetKind = String(profile.asset_kind || "").toLowerCase();
    const explicitStoreyName = String(profile.storey_name || "").trim();
    const inferredName = explicitStoreyName
      || (storeyId.includes("basement") || storeyId.includes("keller") ? "1. Kellergeschoss"
        : storeyId.includes("attic") || storeyId.includes("dach") ? "Dachgeschoss"
        : storeyId.includes("upper") || storeyId.includes("storey-02") ? "1. Obergeschoss"
          : "Erdgeschoss");
    const projectedStoreys = (Array.isArray(projectedBuilding.storeys) ? projectedBuilding.storeys : [])
      .map((storey) => {
        const projectedStorey = {
          id: String(storey.storey_id || storey.storeyId || ""),
          name: String(storey.name || storey.storey_id || "Geschoss"),
          elevationMm: Number(storey.elevation_mm ?? storey.elevationMm) || 0,
          source: String(storey.source || "projection"),
          heightDecimalSeparator: storey.heightDecimalSeparator === "." ? "." : ",",
          displayMode: String(storey.storey_id || storey.storeyId || "") === storeyId ? "red" : "white",
        };
        projectedStorey.heightMm = normalizeStoreyHeightMm(storey.raw_height_mm ?? storey.height_mm, projectedStorey);
        return projectedStorey;
      })
      .filter((storey) => storey.id);
    return {
      contractVersion: "vectoplan-building-draft/0.1",
      buildingType: buildingTypes.has(projectedBuilding.building_type)
        ? projectedBuilding.building_type
        : assetKind.includes("industrie") ? "industrial" : assetKind.includes("wohn") ? "residential" : "residential",
      roofType: ["flat", "gable", "hipped", "pent", "mansard", "other"].includes(projectedBuilding.roof_type)
        ? projectedBuilding.roof_type
        : String(profile.roof_type || "gable"),
      activeStoreyId: storeyId,
      storeys: projectedStoreys.length ? projectedStoreys : [{
        id: storeyId,
        name: inferredName,
        elevationMm: Number.isFinite(elevationMm) ? elevationMm : 0,
        heightMm: defaultStoreyHeightMm({id: storeyId, name: inferredName, elevationMm}),
        heightDecimalSeparator: ",",
        displayMode: "red",
        source: "projection",
      }],
    };
  }

  function normalizeBuildingDraft(value, input) {
    const fallback = defaultBuildingDraft(input);
    const source = value && typeof value === "object" ? value : {};
    const storeys = (Array.isArray(source.storeys) ? source.storeys : fallback.storeys)
      .map((entry, index) => {
        const id = String(entry?.id || entry?.storeyId || `storey_${index + 1}`).trim();
        const elevationMm = Number(entry?.elevationMm ?? entry?.elevation_mm);
        const heightMm = Number(entry?.heightMm ?? entry?.height_mm);
        if (!id) return null;
        const storey = {
          id,
          name: String(entry?.name || `Geschoss ${index + 1}`),
          elevationMm: Number.isFinite(elevationMm) ? elevationMm : index * 3000,
          heightDecimalSeparator: entry?.heightDecimalSeparator === "." ? "." : ",",
          displayMode: ["red", "yellow", "gray", "white"].includes(entry?.displayMode) ? entry.displayMode : "white",
          source: String(entry?.source || "local"),
        };
        storey.heightMm = normalizeStoreyHeightMm(heightMm, storey);
        return storey;
      })
      .filter(Boolean);
    const projectionStorey = fallback.storeys[0];
    if (!storeys.some((storey) => storey.id === projectionStorey.id)) storeys.push(projectionStorey);
    const activeStoreyId = storeys.some((storey) => storey.id === source.activeStoreyId)
      ? source.activeStoreyId
      : projectionStorey.id;
    storeys.forEach((storey) => {
      if (storey.id === activeStoreyId) storey.displayMode = "red";
      else if (storey.displayMode === "red") storey.displayMode = "yellow";
    });
    return {
      contractVersion: "vectoplan-building-draft/0.1",
      buildingType: buildingTypes.has(source.buildingType) ? source.buildingType : fallback.buildingType,
      roofType: ["flat", "gable", "hipped", "pent", "mansard", "other"].includes(source.roofType) ? source.roofType : fallback.roofType,
      activeStoreyId,
      storeys,
    };
  }

  function storeyDisplayMode(storeyId) {
    const storey = state.building?.storeys?.find((entry) => entry.id === storeyId);
    return storey?.displayMode || (storeyId === state.building?.activeStoreyId ? "red" : "white");
  }

  function visibleStoreyIds() {
    return new Set((state.building?.storeys || [])
      .filter((storey) => ["red", "yellow", "gray"].includes(storey.displayMode))
      .map((storey) => storey.id));
  }

  function loadBuildingDraft(input) {
    const key = buildingDraftStorageKey(input);
    const profile = input?.document?.plan_profile || {};
    state.loadedProjectionStoreyId = String(profile.storey_id || "ground_floor");
    if (state.building && state.buildingStorageKey === key) {
      state.building = normalizeBuildingDraft(state.building, input);
      renderBuildingPanel();
      return;
    }
    let stored = null;
    try {
      stored = JSON.parse(window.localStorage.getItem(key) || "null");
    } catch (_error) {}
    state.buildingStorageKey = key;
    state.building = normalizeBuildingDraft(stored, input);
    renderBuildingPanel();
  }

  function activeBuildingStorey() {
    return state.building?.storeys?.find((storey) => storey.id === state.building.activeStoreyId) || null;
  }

  function storedBuildingDraft(input = state.input) {
    try {
      const stored = JSON.parse(window.localStorage.getItem(buildingDraftStorageKey(input)) || "null");
      return stored && typeof stored === "object" ? stored : null;
    } catch (_error) {
      return null;
    }
  }

  function semanticProjectionRequest(storeyId, draft = state.building || storedBuildingDraft()) {
    const storeys = (Array.isArray(draft?.storeys) ? draft.storeys : [])
      .map((storey) => ({
        storeyId: String(storey?.id || storey?.storeyId || "").trim(),
        name: String(storey?.name || storey?.id || storey?.storeyId || "Geschoss"),
        elevationMm: Number(storey?.elevationMm ?? storey?.elevation_mm) || 0,
        heightMm: Math.max(100, Number(storey?.heightMm ?? storey?.height_mm) || defaultStoreyHeightMm(storey)),
      }))
      .filter((storey) => storey.storeyId);
    const requestedStoreyId = String(storeyId || draft?.activeStoreyId || "").trim();
    const keySuffix = (requestedStoreyId || "default").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
    return {
      projectionKey: `semantic-floor-plan-v3-${keySuffix}`,
      options: {
        viewKind: "floor_plan",
        representationMode: "semantic-construction",
        includeWorldContext: true,
        ...(requestedStoreyId ? {storeyId: requestedStoreyId} : {}),
        ...(storeys.length ? {storeys} : {}),
      },
      parcelSelection: state.parcelSelection,
    };
  }

  function recalculateStoreyElevations() {
    const storeys = state.building?.storeys || [];
    if (!storeys.length) return;
    const ground = storeys.find((storey) => Math.abs(storey.elevationMm) < 1)
      || [...storeys].sort((left, right) => Math.abs(left.elevationMm) - Math.abs(right.elevationMm))[0];
    ground.elevationMm = 0;
    let nextElevation = ground.heightMm;
    storeys
      .filter((storey) => storey !== ground && storey.elevationMm >= 0)
      .sort((left, right) => left.elevationMm - right.elevationMm)
      .forEach((storey) => {
        storey.elevationMm = nextElevation;
        nextElevation += storey.heightMm;
      });
    let lowerElevation = 0;
    storeys
      .filter((storey) => storey !== ground && storey.elevationMm < 0)
      .sort((left, right) => right.elevationMm - left.elevationMm)
      .forEach((storey) => {
        lowerElevation -= storey.heightMm;
        storey.elevationMm = lowerElevation;
      });
  }

  function publishBuildingDraft() {
    if (!state.building) return;
    try {
      window.localStorage.setItem(state.buildingStorageKey, JSON.stringify(state.building));
    } catch (_error) {}
    const detail = {
      contract_version: "vectoplan-building-draft/0.1",
      core_project_id: projectContext.coreProjectId,
      project_public_id: projectContext.projectPublicId,
      building_type: state.building.buildingType,
      roof_type: state.building.roofType,
      active_storey_id: state.building.activeStoreyId,
      storeys: state.building.storeys.map((storey) => ({
        storey_id: storey.id,
        name: storey.name,
        elevation_mm: storey.elevationMm,
        raw_height_mm: storey.heightMm,
        display_mode: storey.displayMode,
      })),
    };
    window.dispatchEvent(new CustomEvent("vectoplan-cad:building-structure", {detail}));
    if (window.parent !== window) window.parent.postMessage({
      type: "vectoplan-cad:building-structure",
      kind: "vectoplan-cad:building-structure",
      source: "vectoplan-cad",
      detail,
    }, "*");
  }

  function buildingStoreyKind(storey) {
    return {
      ground: "Erdgeschoss",
      upper: "Obergeschoss",
      basement: "Kellergeschoss",
      attic: "Dachgeschoss",
    }[buildingStoreyType(storey)];
  }

  function renderBuildingPanel() {
    const building = state.building;
    const list = document.getElementById("building-storeys");
    if (!building || !list) return;
    const active = activeBuildingStorey() || building.storeys[0];
    document.getElementById("current-storey-kind").textContent = buildingStoreyKind(active);
    document.getElementById("current-storey-name").textContent = active.name;
    document.getElementById("current-storey-height").textContent = `${formatStoreyHeightMeters(active)} m`;
    const buildingType = document.getElementById("building-type");
    const roofType = document.getElementById("roof-type");
    if (buildingType) buildingType.value = building.buildingType;
    if (roofType) roofType.value = building.roofType;
    list.replaceChildren();
    [...building.storeys].sort((left, right) => right.elevationMm - left.elevationMm).forEach((storey) => {
      const row = document.createElement("div");
      row.className = "building-storey";
      row.classList.add(`is-mode-${storey.displayMode}`);
      const select = document.createElement("button");
      select.type = "button";
      select.className = "building-storey__select";
      select.textContent = storey.displayMode === "red" ? "●" : storey.displayMode === "yellow" ? "◐" : storey.displayMode === "gray" ? "●" : "○";
      select.title = storey.displayMode === "red"
        ? `${storey.name}: aktiv, bearbeitbar und persistent`
        : storey.displayMode === "yellow"
          ? `${storey.name}: bearbeitbare Referenz; Klick = weiß/aus, Umschalt+Klick = rot`
          : storey.displayMode === "gray"
            ? `${storey.name}: nur Ansicht; Klick = gelb, Umschalt+Klick = rot`
            : `${storey.name}: ausgeblendet; Klick = grau, Umschalt+Klick = rot`;
      select.setAttribute("aria-label", select.title);
      select.addEventListener("click", (event) => cycleBuildingStoreyMode(storey.id, {activate: event.shiftKey}));
      const name = document.createElement("input");
      name.type = "text";
      name.className = "building-storey__name";
      name.value = storey.name;
      name.setAttribute("aria-label", "Geschossname");
      name.disabled = ["gray", "white"].includes(storey.displayMode);
      name.addEventListener("change", () => {
        storey.name = name.value.trim() || storey.name;
        publishBuildingDraft();
        renderBuildingPanel();
      });
      const heightWrap = document.createElement("label");
      heightWrap.className = "building-storey__height";
      const height = document.createElement("input");
      height.type = "text";
      height.inputMode = "decimal";
      height.autocomplete = "off";
      height.value = formatStoreyHeightMeters(storey);
      height.setAttribute("aria-label", `Rohhöhe ${storey.name} in Metern`);
      height.disabled = ["gray", "white"].includes(storey.displayMode);
      height.addEventListener("change", () => {
        const parsedHeightMm = parseStoreyHeightMeters(height.value);
        if (parsedHeightMm === null) {
          height.value = formatStoreyHeightMeters(storey);
          showMessage("Bitte die Geschosshöhe in Metern eingeben, zum Beispiel 2,77 oder 2.77.");
          return;
        }
        storey.heightDecimalSeparator = height.value.includes(".") ? "." : height.value.includes(",") ? "," : storey.heightDecimalSeparator;
        storey.heightMm = parsedHeightMm;
        recalculateStoreyElevations();
        publishBuildingDraft();
        renderBuildingPanel();
      });
      heightWrap.append(height, Object.assign(document.createElement("small"), {textContent: "m"}));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "building-storey__remove";
      remove.textContent = "×";
      remove.title = `${storey.name} entfernen`;
      remove.disabled = building.storeys.length <= 1 || ["gray", "white"].includes(storey.displayMode);
      remove.addEventListener("click", () => removeBuildingStorey(storey.id));
      row.append(select, name, heightWrap, remove);
      list.append(row);
    });
    syncPlanWorkspacePanel();
  }

  function selectBuildingStorey(storeyId) {
    if (!state.building?.storeys.some((storey) => storey.id === storeyId)) return;
    state.building.storeys.forEach((storey) => {
      if (storey.id === storeyId) storey.displayMode = "red";
      else if (storey.displayMode === "red") storey.displayMode = "yellow";
    });
    state.building.activeStoreyId = storeyId;
    clearPrimitiveSelection();
    publishBuildingDraft();
    renderAll();
    renderBuildingPanel();
    const active = activeBuildingStorey();
    if (projectContext.coreProjectId) {
      loadProjectInput({storeyId, preserveCamera: true, preserveHistory: true, preserveViewState: true}).catch(handleError);
    }
    showMessage(`${active?.name || "Geschoss"} ist jetzt das aktive Konstruktionsgeschoss.`);
  }

  function cycleBuildingStoreyMode(storeyId, options = {}) {
    const storey = state.building?.storeys?.find((entry) => entry.id === storeyId);
    if (!storey) return;
    if (options.activate && storey.displayMode !== "red") {
      selectBuildingStorey(storeyId);
      return;
    }
    if (storey.displayMode === "white") {
      storey.displayMode = "gray";
      publishBuildingDraft();
      renderBuildingPanel();
      renderAll();
      ensureStoreyOverlay(storeyId).catch(handleError);
      showMessage(`${storey.name} ist grau: sichtbar, aber nicht bearbeitbar.`);
      return;
    }
    if (storey.displayMode === "gray") {
      storey.displayMode = "yellow";
      publishBuildingDraft();
      renderBuildingPanel();
      renderAll();
      ensureStoreyOverlay(storeyId).catch(handleError);
      showMessage(`${storey.name} ist gelb: auswählbare Referenz; neue Elemente werden weiterhin im roten Geschoss gespeichert.`);
      return;
    }
    if (storey.displayMode === "yellow") {
      storey.displayMode = "white";
      if (state.selectedPrimitive && String(state.selectedPrimitive.metadata?.storey_id || "") === storeyId) clearPrimitiveSelection();
      publishBuildingDraft();
      renderBuildingPanel();
      renderAll();
      showMessage(`${storey.name} ist weiß und damit vollständig ausgeblendet.`);
      return;
    }
    showMessage("Das rote aktive Geschoss muss immer eingeschaltet bleiben. Umschalt+Klick auf ein anderes Geschoss aktiviert dieses rot.");
  }

  function addBuildingStorey(kind) {
    const building = state.building;
    if (!building) return;
    const isBasement = kind === "basement";
    const isAttic = kind === "attic";
    const related = building.storeys.filter((storey) => buildingStoreyType(storey) === kind);
    const number = related.length + 1;
    const idBase = isBasement ? "basement" : isAttic ? "attic" : "upper_floor";
    let id = `${idBase}_${number}`;
    let suffix = number;
    while (building.storeys.some((storey) => storey.id === id)) id = `${idBase}_${++suffix}`;
    const heightMm = defaultStoreyHeightsMm[isBasement ? "basement" : isAttic ? "attic" : "upper"];
    const elevationMm = isBasement
      ? Math.min(...building.storeys.map((storey) => storey.elevationMm), 0) - heightMm
      : Math.max(...building.storeys.map((storey) => storey.elevationMm + storey.heightMm), 0);
    building.storeys.push({
      id,
      name: isBasement ? `${number}. Kellergeschoss` : isAttic ? (number === 1 ? "Dachgeschoss" : `${number}. Dachgeschoss`) : `${number}. Obergeschoss`,
      elevationMm,
      heightMm,
      heightDecimalSeparator: ",",
      displayMode: "red",
      source: "local",
    });
    building.storeys.forEach((storey) => {
      if (storey.id !== id && storey.displayMode === "red") storey.displayMode = "yellow";
    });
    recalculateStoreyElevations();
    building.activeStoreyId = id;
    clearPrimitiveSelection();
    publishBuildingDraft();
    renderAll();
    renderBuildingPanel();
    showMessage(`${activeBuildingStorey().name} hinzugefügt und aktiviert.`);
  }

  function removeBuildingStorey(storeyId) {
    const building = state.building;
    if (!building || building.storeys.length <= 1) return;
    const removed = building.storeys.find((storey) => storey.id === storeyId);
    building.storeys = building.storeys.filter((storey) => storey.id !== storeyId);
    recalculateStoreyElevations();
    if (building.activeStoreyId === storeyId) {
      building.activeStoreyId = [...building.storeys].sort((left, right) => Math.abs(left.elevationMm) - Math.abs(right.elevationMm))[0].id;
    }
    publishBuildingDraft();
    renderAll();
    renderBuildingPanel();
    showMessage(`${removed?.name || "Geschoss"} entfernt.`);
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, options);
    let data;
    try {
      data = await response.json();
    } catch (_error) {
      const error = new Error(`Ungültige Serverantwort (HTTP ${response.status})`);
      error.status = response.status;
      throw error;
    }
    if (!response.ok) {
      const details = Array.isArray(data.errors) ? data.errors.join(" · ") : null;
      const nestedError = data.error && typeof data.error === "object"
        ? (data.error.message || data.error.code)
        : null;
      const errorCode = typeof data.error === "string" ? data.error : null;
      const error = new Error(details || data.message || nestedError || errorCode || `HTTP ${response.status}`);
      error.status = response.status;
      error.code = errorCode || "";
      throw error;
    }
    return data;
  }

  function isRetryableCommandError(error) {
    const status = Number(error?.status) || 0;
    return status === 0 || [408, 425, 429, 500, 502, 503, 504].includes(status);
  }

  async function dispatchCadCommandRequest(payload) {
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await fetchJson(`${routePrefix}/commands`, {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify(payload),
        });
      } catch (error) {
        lastError = error;
        if (!isRetryableCommandError(error) || attempt === 4) throw error;
        await new Promise((resolve) => window.setTimeout(resolve, Math.min(1200, 150 * (2 ** attempt))));
      }
    }
    throw lastError;
  }

  function currentSceneSheet() {
    return state.scene?.sheets?.find((sheet) => sheet.sheet_ref === state.activeSheetRef) || null;
  }

  function currentViewport() {
    const sheet = currentSceneSheet();
    return sheet?.viewports?.find((viewport) => viewport.viewport_ref === state.activeViewportRef)
      || sheet?.viewports?.find((viewport) => viewport.kind === "floor_plan")
      || null;
  }

  function groundFloorViewport(sheet = currentSceneSheet()) {
    return sheet?.viewports?.find((viewport) => viewport.kind === "floor_plan")
      || sheet?.viewports?.find((viewport) => viewport.kind !== "legend")
      || null;
  }

  async function loadBootstrap() {
    state.bootstrap = await fetchJson(`${routePrefix}/bootstrap`);
  }

  async function loadPlanRules() {
    try {
      const rules = await fetchJson(`${routePrefix}/plan-rules`);
      state.planRules = rules?.contract_version === "cad-plan-rules/0.1" ? rules : fallbackPlanRules;
    } catch (error) {
      state.planRules = fallbackPlanRules;
      console.warn("Planregeln konnten nicht geladen werden; lokale Regeln werden verwendet", error);
    }
    syncPlanWorkspacePanel();
  }

  async function loadLibraryCatalog() {
    const status = document.getElementById("library-status");
    try {
      const catalog = await fetchJson(`${routePrefix}/library/catalog`);
      state.libraryCatalog = catalog;
      state.libraryItems = Array.isArray(catalog.items) ? catalog.items : [];
      if (status) status.textContent = `${state.libraryItems.length} freigegebene Library-Elemente · nur diese sind platzierbar`;
      renderLibraryFilters();
      renderLibraryGrid();
      syncQuickToolButtons();
    } catch (error) {
      state.libraryCatalog = null;
      state.libraryItems = [];
      if (status) status.textContent = "Creative Library nicht erreichbar · Modelländerungen sind gesperrt";
      renderLibraryFilters();
      renderLibraryGrid();
      syncQuickToolButtons();
      console.warn("Creative Library konnte nicht geladen werden", error);
    }
  }

  function libraryFilterLabel(value) {
    return {all: "Alle", linear: "Wände & Schichten", opening: "Fenster & Türen", object: "Bauteile", room: "Räume"}[value] || value;
  }

  function renderLibraryFilters() {
    const container = document.getElementById("library-filters");
    if (!container) return;
    container.replaceChildren();
    ["all", "linear", "opening", "object", "room"].forEach((filter) => {
      const count = filter === "all" ? state.libraryItems.length : state.libraryItems.filter((item) => item.placement_kind === filter).length;
      if (!count && filter !== "all") return;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${libraryFilterLabel(filter)} ${count}`;
      button.classList.toggle("is-active", state.libraryFilter === filter);
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(state.libraryFilter === filter));
      button.addEventListener("click", () => {
        state.libraryFilter = filter;
        renderLibraryFilters();
        renderLibraryGrid();
      });
      container.append(button);
    });
  }

  function visibleLibraryItems() {
    const queryText = state.libraryQuery.trim().toLowerCase();
    return state.libraryItems.filter((item) => {
      if (state.libraryFilter !== "all" && item.placement_kind !== state.libraryFilter) return false;
      if (!queryText) return true;
      return [item.label, item.description, item.family_ref, item.category, item.subcategory]
        .some((value) => String(value || "").toLowerCase().includes(queryText));
    });
  }

  function libraryIcon(item) {
    if (item.placement_kind === "room") return "R";
    if (item.placement_kind === "opening") return String(item.label || "Ö").toLowerCase().includes("fenster") ? "F" : "T";
    if (item.placement_kind === "linear") return "W";
    return String(item.label || "B").replace(/[^A-Za-zÄÖÜäöü]/g, "").slice(0, 2).toUpperCase() || "B";
  }

  function renderLibraryGrid() {
    const grid = document.getElementById("library-grid");
    if (!grid) return;
    grid.replaceChildren();
    const items = visibleLibraryItems();
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = state.libraryItems.length ? "Keine passenden Library-Elemente." : "Keine Library-Elemente verfügbar.";
      grid.append(empty);
      return;
    }
    items.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cad-library-card";
      button.classList.toggle("is-selected", state.selectedLibraryItem?.family_ref === item.family_ref);
      const icon = document.createElement("span");
      icon.className = "cad-library-card__icon";
      icon.textContent = libraryIcon(item);
      const copy = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = item.label;
      const detail = document.createElement("small");
      detail.textContent = item.placement_kind === "room" ? "WorldEdit · Energiezone" : `${item.domain || "Library"} · ${(item.variants || []).length} Varianten`;
      copy.append(title, detail);
      button.append(icon, copy);
      button.title = item.description || item.label;
      button.addEventListener("click", () => selectLibraryItem(item));
      grid.append(button);
    });
  }

  function selectLibraryItem(item) {
    state.selectedLibraryItem = item;
    const variants = Array.isArray(item.variants) ? item.variants : [];
    state.selectedLibraryVariant = variants.find((variant) => variant.variant_ref === item.variant_ref || variant.is_default) || variants[0] || null;
    const tool = item.placement_kind === "room" ? "room"
      : item.placement_kind === "opening" ? "opening"
        : item.placement_kind === "linear" ? "wall"
          : "library";
    syncLibrarySelectionUi();
    renderLibraryGrid();
    selectTool(tool);
    const panel = document.getElementById("library-panel");
    if (panel) panel.hidden = true;
    showMessage(`${item.label} aus der Creative Library ausgewählt.`);
  }

  function quickToolKindForItem(item) {
    if (!item) return "";
    const text = [item.label, item.family_ref, item.category, item.subcategory].join(" ").toLowerCase();
    if (text.includes("treppe") || text.includes("stair")) return "stair";
    if (item.family_ref === "world-edit.room" || item.world_edit_tool === "room") return "room";
    if (item.placement_kind === "opening") {
      return text.includes("fenster") || text.includes("window") ? "window" : "door";
    }
    if (item.placement_kind === "linear") return "wall";
    return "";
  }

  function quickLibraryItem(kind) {
    const preferredFamily = {
      wall: "vp.hochbau.waende.mauerwerkswaende.mauerwerkswand",
      window: "vp.hochbau.oeffnungen.fenster.standardfenster",
      door: "vp.hochbau.oeffnungen.innentueren.innentuer",
      room: "world-edit.room",
      stair: "vp.hochbau.treppen_rampen.treppenlaeufe.treppenbereich",
    }[kind];
    return state.libraryItems.find((item) => item.family_ref === preferredFamily)
      || state.libraryItems.find((item) => quickToolKindForItem(item) === kind)
      || null;
  }

  function syncQuickToolButtons() {
    const selectedKind = state.activeTool === "select" ? "" : quickToolKindForItem(state.selectedLibraryItem);
    document.querySelectorAll("[data-quick-tool]").forEach((button) => {
      const kind = button.dataset.quickTool;
      const available = Boolean(quickLibraryItem(kind));
      const active = available && kind === selectedKind;
      button.disabled = !available || projectContext.readOnly;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function activateQuickTool(kind) {
    const item = quickLibraryItem(kind);
    if (!item) {
      showMessage(`${kind === "door" ? "Tür" : kind === "window" ? "Fenster" : "Bauteil"} ist noch nicht in der Creative Library verfügbar.`);
      return;
    }
    selectLibraryItem(item);
  }

  function syncLibrarySelectionUi() {
    const item = state.selectedLibraryItem;
    const variant = state.selectedLibraryVariant;
    const summary = document.getElementById("active-library-item");
    if (summary) summary.hidden = !item;
    if (!item) return;
    const kind = document.getElementById("active-library-kind");
    const label = document.getElementById("active-library-label");
    const variantLabel = document.getElementById("active-library-variant");
    if (kind) kind.textContent = item.placement_kind === "room" ? "WorldEdit" : "Creative Library";
    if (label) label.textContent = item.label;
    if (variantLabel) variantLabel.textContent = variant?.label || variant?.variant_ref || "Standard";
    const select = document.getElementById("library-variant");
    if (select) {
      select.replaceChildren();
      (item.variants || []).forEach((entry) => {
        const option = document.createElement("option");
        option.value = entry.variant_ref;
        option.textContent = entry.label || entry.variant_ref;
        option.selected = entry.variant_ref === variant?.variant_ref;
        select.append(option);
      });
    }
    const dimensions = variant?.dimensions || item.dimensions || {};
    const thickness = document.getElementById("wall-thickness");
    if (thickness) thickness.value = String(Number(dimensions.thickness_mm) || Number(dimensions.depth_mm) || 0);
    syncQuickToolButtons();
  }

  function toggleLibrary() {
    const panel = document.getElementById("library-panel");
    panel.hidden = !panel.hidden;
    if (!panel.hidden) document.getElementById("library-search")?.focus();
  }

  function toggleBuildingPanel() {
    const panel = document.getElementById("building-panel");
    const body = document.getElementById("building-panel-body");
    const toggle = document.querySelector('[data-action="toggle-building"]');
    if (!panel || !body || !toggle) return;
    const expanded = body.hidden;
    body.hidden = !expanded;
    panel.classList.toggle("is-expanded", expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
  }

  function updateConnectionStatus({coreConnected, projectConnected, projectText}) {
    const coreRow = document.getElementById("core-status-row");
    const coreText = document.getElementById("core-status-text");
    const projectRow = document.getElementById("project-status-row");
    const projectStatusText = document.getElementById("project-status-text");

    coreRow?.querySelector(".status-dot")?.classList.toggle("is-ok", coreConnected);
    coreRow?.querySelector(".status-dot")?.classList.toggle("is-warning", !coreConnected);
    projectRow?.querySelector(".status-dot")?.classList.toggle("is-ok", projectConnected);
    projectRow?.querySelector(".status-dot")?.classList.toggle("is-warning", !projectConnected);
    if (coreText) coreText.textContent = coreConnected ? "Core verbunden" : "Core nicht verbunden";
    if (projectStatusText) projectStatusText.textContent = projectText;
  }

  function elementLineFingerprint(element) {
    const geometry = element?.geometry || {};
    const start = geometry.start_mm;
    const end = geometry.end_mm;
    if (!Array.isArray(start) || !Array.isArray(end)) return null;
    const values = [...start, ...end].map((value) => Math.round((Number(value) || 0) / 10));
    return `${element.kind || ""}:${element.family_ref || ""}:${values.join(":")}`;
  }

  function optimisticElementResolved(element, projection) {
    const elements = (projection?.sheets || []).flatMap((sheet) => sheet.elements || []);
    const commandRef = String(element?.command_ref || "");
    if (elements.some((candidate) => candidate.element_ref === element.element_ref
      || (commandRef && String(candidate.command_ref || candidate.source?.client_command_id || "") === commandRef))) return true;
    const fingerprint = elementLineFingerprint(element);
    return Boolean(fingerprint && elements.some((candidate) => (
      !candidate.local_draft
      && String(candidate.storey_id || "") === String(element.storey_id || "")
      && elementLineFingerprint(candidate) === fingerprint
    )));
  }

  function rememberOptimisticElement(sheetRef, element) {
    if (!element) return;
    const key = String(element.command_ref || element.element_ref);
    state.optimisticElements.set(key, {sheetRef, element: cloneValue(element)});
  }

  function mergeOptimisticProjection(input) {
    if (!input || !state.optimisticElements.size) return input;
    const projection = cloneValue(input);
    state.optimisticElements.forEach((entry, key) => {
      if (optimisticElementResolved(entry.element, projection)) {
        state.optimisticElements.delete(key);
        return;
      }
      const sheet = projection.sheets.find((candidate) => candidate.sheet_ref === entry.sheetRef) || projection.sheets[0];
      if (sheet && !(sheet.elements || []).some((candidate) => candidate.element_ref === entry.element.element_ref)) {
        sheet.elements = [...(sheet.elements || []), cloneValue(entry.element)];
      }
    });
    return projection;
  }

  async function activateProjection(input, message, options = {}) {
    if (!input || !Array.isArray(input.sheets)) {
      throw new Error("Core hat keine gültige CAD-Projektion geliefert.");
    }
    // Resolve the new scene before replacing the active model. A failed or
    // superseded preview must leave the last complete drawing on screen.
    input = mergeOptimisticProjection(input);
    const preview = await fetchJson(`${routePrefix}/preview`, {
      method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(input),
    });
    if (options.loadSequence != null && options.loadSequence !== state.projectionLoadSequence) return false;
    if (options.background && (Date.now() - state.lastInteractionAt < INTERACTION_QUIET_WINDOW_MS
      || state.modelMutationPending || state.drawStart || state.editPlacement || state.pan || state.pinch)) return false;
    const selectedRefs = new Set(state.selectedPrimitiveRefs);
    const primaryRef = state.selectedPrimitive?.primitive_ref;
    state.input = input;
    loadDoorConfigurations(input);
    if (!options.preserveViewState) {
      state.planOverview = false;
      state.planOverviewPreviousCamera = null;
      state.pointEditMode = false;
      state.pointDrag = null;
    }
    syncPlanOverviewButton();
    state.activeSheetRef = input.sheets[0]?.sheet_ref || null;
    state.activeViewportRef = input.sheets[0]?.viewports?.find((viewport) => viewport.kind === "floor_plan")?.viewport_ref || null;
    clearPrimitiveSelection();
    if (!options.preserveHistory) {
      state.commands = [];
      state.redoCommands = [];
      state.worldSelection = null;
      state.elementEdits.clear();
      state.localCopies = [];
      state.hiddenElementRefs.clear();
      state.clipboard = null;
      state.editPlacement = null;
    }
    if (!options.preserveCamera) {
      state.camera = null;
      state.baseCameraWidth = null;
    }
    if (!options.preserveViewState) {
      state.visibleLayers.clear();
      state.knownLayers.clear();
    }
    cancelDrawing(false);
    loadBuildingDraft(input);
    state.input = preview.projection;
    state.scene = preview.scene;
    const viewport = groundFloorViewport();
    if (viewport) state.activeViewportRef = viewport.viewport_ref;
    syncKnownLayers();
    if (options.preserveViewState) {
      const primary = sourcePrimitiveForRef(primaryRef);
      setPrimitiveSelection(primary ? northUpPrimitive(primitiveWithPointGeometry(primary)) : null, selectedRefs);
    }
    cacheCurrentStoreyProjection();
    if (!state.camera) fitGroundFloor(false);
    renderAll();
    if (message) showMessage(message);
    return true;
  }

  async function loadTestInput() {
    const input = await fetchJson(`${routePrefix}/test-input`);
    await activateProjection(input, "Musterprojekt geladen. Änderungen bleiben lokal in diesem Browser-Tab.");
    updateConnectionStatus({
      coreConnected: false,
      projectConnected: false,
      projectText: "Expliziter Musterbetrieb",
    });
  }

  async function loadProjectInput(options = {}) {
    if (options.background && state.importLoadPending) return;
    const loadSequence = ++state.projectionLoadSequence;
    const requestedParcelSignature = parcelSelectionSignature();
    const buildingDraft = state.building || storedBuildingDraft();
    const requestedStoreyId = String(options.storeyId || buildingDraft?.activeStoreyId || "");
    const projectionRequest = semanticProjectionRequest(requestedStoreyId, buildingDraft);
    // Paint a persisted projection immediately. The background sync
    // below still verifies the live Chunk fingerprint and replaces stale data.
    projectionRequest.preferStoredSnapshot = !options.background;
    if (options.background) projectionRequest.knownFingerprint = state.sharedModelFingerprint;
    const result = await fetchJson(
      `${routePrefix}/core/projects/${encodeURIComponent(projectContext.coreProjectId)}/projection`,
      {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(projectionRequest),
      },
    );
    if (loadSequence !== state.projectionLoadSequence) return;
    if (options.background && (Date.now() - state.lastInteractionAt < INTERACTION_QUIET_WINDOW_MS
      || state.modelMutationPending || state.drawStart || state.editPlacement || state.activeImportDocumentId || state.importLoadPending)) return;
    const fingerprint = String(result?.snapshot?.sourceFingerprint || result?.snapshot?.etag || "");
    if (options.background && fingerprint && fingerprint === state.sharedModelFingerprint) return;
    const input = result?.snapshot?.projection;
    const statistics = result?.snapshot?.statistics || {};
    const userPlacementMode = statistics.sourceMode === "current-user-authored-cells"
      || statistics.discoveryMode === "current-user-authored-cells";
    const semanticMode = statistics.sourceMode === "semantic-construction-model";
    const projectPlacementCount = Number(statistics.userPlacementCount ?? statistics.placementCount ?? 0);
    const constructionElementCount = Number(statistics.constructionElementCount ?? statistics.elementCount ?? 0);
    const projectLabel = projectContext.projectPublicId || projectContext.coreProjectId;
    const loadedMessage = userPlacementMode && projectPlacementCount === 0
      ? "Keine serverseitigen Bauwerkszellen vorhanden. Systemgelände ist ausgeblendet."
      : semanticMode
        ? `${projectPlacementCount} Benutzerblöcke, Projektzellen und LoD2-Strukturen wurden zu ${constructionElementCount} Bauwerksobjekten zusammengefasst.`
        : userPlacementMode
        ? `${projectPlacementCount} gesetzte Projektzellen für Projekt ${projectLabel} geladen.`
        : `Projekt ${projectLabel} aus Chunk-Daten geladen.`;
    const activated = await activateProjection(
      input,
      options.background ? "" : loadedMessage,
      {
        loadSequence,
        background: options.background,
        preserveCamera: options.background || options.preserveCamera,
        preserveHistory: options.background || options.preserveHistory,
        preserveViewState: options.background || options.preserveViewState,
      },
    );
    if (!activated) return;
    state.sharedModelFingerprint = fingerprint;
    state.projectInputLoaded = true;
    state.lastProjectionParcelSignature = requestedParcelSignature;
    updateConnectionStatus({
      coreConnected: true,
      projectConnected: true,
      projectText: semanticMode
        ? `Projekt ${projectLabel} verbunden · ${constructionElementCount} Bauwerksobjekte aus ${projectPlacementCount} Benutzerblöcken, Projektzellen und LoD2-Strukturen`
        : userPlacementMode
        ? `Projekt ${projectLabel} verbunden · ${projectPlacementCount} Projektzellen`
        : `Projekt ${projectLabel} verbunden`,
    });
    if (parcelSelectionSignature() !== requestedParcelSignature) scheduleParcelProjectionReload();
  }

  function cacheCurrentStoreyProjection() {
    const storeyId = String(state.loadedProjectionStoreyId || state.building?.activeStoreyId || "");
    if (!storeyId || !state.input || !state.scene) return;
    state.storeySceneCache.set(storeyId, {
      input: state.input,
      scene: state.scene,
      fingerprint: state.sharedModelFingerprint,
    });
  }

  async function ensureStoreyOverlay(storeyId) {
    const normalizedId = String(storeyId || "");
    if (!normalizedId || normalizedId === state.loadedProjectionStoreyId || state.storeySceneCache.has(normalizedId)) return;
    if (!projectContext.coreProjectId) return;
    if (state.storeyOverlayLoads.has(normalizedId)) return state.storeyOverlayLoads.get(normalizedId);
    const sourceSequence = state.projectionLoadSequence;
    const load = (async () => {
      const result = await fetchJson(
        `${routePrefix}/core/projects/${encodeURIComponent(projectContext.coreProjectId)}/projection`,
        {
          method: "POST",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify(semanticProjectionRequest(normalizedId)),
        },
      );
      const input = result?.snapshot?.projection;
      if (!input || !Array.isArray(input.sheets)) throw new Error(`Für Geschoss ${normalizedId} wurde keine CAD-Projektion geliefert.`);
      const preview = await fetchJson(`${routePrefix}/preview`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(input),
      });
      if (sourceSequence !== state.projectionLoadSequence || state.activeImportDocumentId || state.importLoadPending) return;
      state.storeySceneCache.set(normalizedId, {
        input: preview.projection,
        scene: preview.scene,
        fingerprint: String(result?.snapshot?.sourceFingerprint || result?.snapshot?.etag || ""),
      });
      preview.scene?.sheets?.forEach((sheet) => sheet.layers?.forEach((layer) => {
        state.knownLayers.add(layer.layer_ref);
        state.visibleLayers.add(layer.layer_ref);
      }));
      renderAll();
    })().finally(() => state.storeyOverlayLoads.delete(normalizedId));
    state.storeyOverlayLoads.set(normalizedId, load);
    return load;
  }

  function startSharedModelPolling() {
    if (!projectContext.coreProjectId || state.sharedModelPollTimer) return;
    state.sharedModelPollTimer = window.setInterval(async () => {
      const interactionActive = Date.now() - state.lastInteractionAt < INTERACTION_QUIET_WINDOW_MS;
      if (
        state.sharedModelPollBusy
        || state.importLoadPending
        || state.activeImportDocumentId
        || document.hidden
        || !state.workspaceVisible
        || interactionActive
        || state.drawStart
        || state.pan
        || state.pinch
        || state.editPlacement
        || state.pointDrag
        || state.modelMutationPending
        || state.selectionDrag
        || state.pendingDrawSegments.size
        || state.roofDraftPoints.length
        || state.roomDraftPoints.length
      ) return;
      state.sharedModelPollBusy = true;
      try {
        await loadProjectInput({background: true, preserveCamera: true, preserveHistory: true});
      } catch (error) {
        console.warn("Gemeinsames CAD-/3D-Modell konnte nicht aktualisiert werden", error);
      } finally {
        state.sharedModelPollBusy = false;
      }
    }, SHARED_MODEL_POLL_INTERVAL_MS);
  }

  function scheduleParcelProjectionReload() {
    if (!projectContext.coreProjectId || !state.projectInputLoaded) return;
    window.clearTimeout(state.parcelReloadTimer);
    state.parcelReloadTimer = window.setTimeout(() => {
      if (state.activeImportDocumentId || state.importLoadPending) return;
      if (state.lastProjectionParcelSignature === parcelSelectionSignature()) return;
      loadProjectInput({preserveCamera: true, preserveHistory: true, preserveViewState: true}).catch(handleError);
    }, 180);
  }

  async function refreshProjection() {
    const preview = await fetchJson(`${routePrefix}/preview`, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(state.input),
    });
    state.input = preview.projection;
    state.scene = preview.scene;
    const viewport = groundFloorViewport();
    if (viewport) state.activeViewportRef = viewport.viewport_ref;
    syncKnownLayers();
    cacheCurrentStoreyProjection();
    if (!state.camera) fitGroundFloor(false);
    renderAll();
  }

  function syncKnownLayers() {
    state.scene?.sheets?.forEach((sheet) => {
      sheet.layers?.forEach((layer) => {
        if (!state.knownLayers.has(layer.layer_ref)) {
          state.knownLayers.add(layer.layer_ref);
          state.visibleLayers.add(layer.layer_ref);
        }
      });
    });
  }

  function renderAll() {
    renderPlan();
    renderInspector();
    renderCommandLog();
    syncHistoryButtons();
    syncEditToolButtons();
    renderLayerControls();
  }

  function renderLayerControls() {
    const target = document.getElementById("cad-layer-controls");
    if (!target) return;
    const layers = new Map();
    state.scene?.sheets?.forEach((sheet) => sheet.layers?.forEach((layer) => layers.set(layer.layer_ref, layer)));
    const signature = JSON.stringify([...layers].map(([id, layer]) => [id, layer.label, state.visibleLayers.has(id)]));
    if (signature === state.layerControlsSignature) return;
    state.layerControlsSignature = signature;
    target.replaceChildren();
    layers.forEach((layer, id) => {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = state.visibleLayers.has(id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) state.visibleLayers.add(id); else state.visibleLayers.delete(id);
        svg.querySelectorAll(".primitive").forEach((node) => {
          if (node.dataset.layer === id) node.classList.toggle("layer-hidden", !checkbox.checked);
        });
        state.layerControlsSignature = "";
      });
      label.append(checkbox, document.createTextNode(layer.label || id));
      target.append(label);
    });
  }

  async function loadBridgeDocuments() {
    const controls = document.getElementById("cad-bridge-controls");
    if (controls) controls.hidden = !projectContext.coreProjectId;
    const input = document.getElementById("cad-bridge-file");
    if (input) input.disabled = projectContext.readOnly;
    if (!projectContext.coreProjectId) return;
    const result = await fetchJson(`${routePrefix}/core/projects/${encodeURIComponent(projectContext.coreProjectId)}/imports/bridge`);
    state.bridgeDocuments = result.documents || [];
    const select = document.getElementById("cad-bridge-documents");
    if (!select) return;
    select.replaceChildren(new Option("3D-Projekt", ""));
    state.bridgeDocuments.forEach((doc) => select.add(new Option(doc.filename, doc.documentId)));
    select.value = state.activeImportDocumentId;
  }

  async function openBridgeDocument(documentId) {
    const importSequence = (state.importLoadSequence || 0) + 1;
    state.importLoadSequence = importSequence;
    state.importLoadPending = true;
    const loadSequence = ++state.projectionLoadSequence;
    const previousDocumentId = state.activeImportDocumentId;
    const previousReadOnly = projectContext.readOnly;
    try {
    if (!documentId) {
      state.activeImportDocumentId = "";
      projectContext.readOnly = ["1", "true", "yes", "on"].includes((query.get("read_only") || "").toLowerCase());
      state.storeySceneCache.clear();
      await loadProjectInput();
      const status = document.getElementById("cad-bridge-status");
      if (status) status.textContent = "";
    } else {
      const result = await fetchJson(`${routePrefix}/core/projects/${encodeURIComponent(projectContext.coreProjectId)}/imports/${encodeURIComponent(documentId)}/projection`);
      if (loadSequence !== state.projectionLoadSequence) return;
      state.storeySceneCache.clear();
      const activated = await activateProjection(result.projection, "CAD Bridge aus Core geladen.", {loadSequence});
      if (!activated) return;
      state.activeImportDocumentId = documentId;
      projectContext.readOnly = true;
      selectTool("select");
      const status = document.getElementById("cad-bridge-status");
      if (status) status.textContent = (result.warnings || []).join(" · ") || "Modellansicht · Die Originaldatei und Semantik bleiben im Core erhalten.";
    }
    } catch (error) {
      if (importSequence === state.importLoadSequence) {
        state.activeImportDocumentId = previousDocumentId;
        projectContext.readOnly = previousReadOnly;
      }
      throw error;
    } finally {
      if (importSequence === state.importLoadSequence) {
        state.importLoadPending = false;
        const input = document.getElementById("cad-bridge-file");
        if (input) input.disabled = projectContext.readOnly;
        const select = document.getElementById("cad-bridge-documents");
        if (select) select.value = state.activeImportDocumentId;
      }
    }
    syncQuickToolButtons();
    syncEditToolButtons();
  }

  function modelPointToNorthUp(point) {
    if (!Array.isArray(point) || !Number.isFinite(Number(point[0])) || !Number.isFinite(Number(point[1]))) return [0, 0];
    if (!state.parcelSelection?.projectCoordinate || state.input?.document?.plan_profile?.asset_kind === "cad_bridge") return [Number(point[0]), Number(point[1])];
    const [east, north] = worldModelPointToMetricDisplay(point);
    return [east, -north];
  }

  function northUpPointToModel(point) {
    if (!state.parcelSelection?.projectCoordinate || state.input?.document?.plan_profile?.asset_kind === "cad_bridge") return [Number(point[0]) || 0, Number(point[1]) || 0];
    const east = Number(point[0]) || 0;
    const north = -(Number(point[1]) || 0);
    return metricDisplayPointToWorldModel([east, north]);
  }

  function normalizedPolygonPoints(points) {
    const normalized = (points || [])
      .filter((point) => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
      .map((point) => [Number(point[0]), Number(point[1])]);
    if (normalized.length > 1 && Math.hypot(
      normalized[0][0] - normalized.at(-1)[0],
      normalized[0][1] - normalized.at(-1)[1],
    ) < 0.5) normalized.pop();
    return normalized;
  }

  function polygonAreaAndCentroid(points) {
    const ring = normalizedPolygonPoints(points);
    if (ring.length < 3) return {areaMm2: 0, centroid: ring[0] || [0, 0]};
    let twiceArea = 0;
    let weightedX = 0;
    let weightedY = 0;
    ring.forEach((point, index) => {
      const next = ring[(index + 1) % ring.length];
      const cross = point[0] * next[1] - next[0] * point[1];
      twiceArea += cross;
      weightedX += (point[0] + next[0]) * cross;
      weightedY += (point[1] + next[1]) * cross;
    });
    if (Math.abs(twiceArea) < 1e-6) {
      return {
        areaMm2: 0,
        centroid: [
          ring.reduce((sum, point) => sum + point[0], 0) / ring.length,
          ring.reduce((sum, point) => sum + point[1], 0) / ring.length,
        ],
      };
    }
    return {
      areaMm2: Math.abs(twiceArea) / 2,
      centroid: [weightedX / (3 * twiceArea), weightedY / (3 * twiceArea)],
    };
  }

  function northUpPrimitive(primitive) {
    const source = primitive?.geometry || {};
    const geometry = {...source};
    if (Array.isArray(source.reference_start_mm)) geometry.reference_start_mm = modelPointToNorthUp(source.reference_start_mm);
    if (Array.isArray(source.reference_end_mm)) geometry.reference_end_mm = modelPointToNorthUp(source.reference_end_mm);
    let primitiveType = primitive.primitive_type;
    if (primitiveType === "room") {
      if (normalizedPolygonPoints(source.points_mm).length >= 3) {
        geometry.points_mm = normalizedPolygonPoints(source.points_mm).map(modelPointToNorthUp);
        geometry.label_point_mm = Array.isArray(source.label_point_mm)
          ? modelPointToNorthUp(source.label_point_mm)
          : polygonAreaAndCentroid(geometry.points_mm).centroid;
      } else {
        const x = Number(source.x_mm) || 0;
        const y = Number(source.y_mm) || 0;
        const width = Number(source.width_mm) || 0;
        const depth = Number(source.depth_mm) || 0;
        const points = [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]].map(modelPointToNorthUp);
        const xs = points.map((point) => point[0]);
        const ys = points.map((point) => point[1]);
        geometry.x_mm = Math.min(...xs);
        geometry.y_mm = Math.min(...ys);
        geometry.width_mm = Math.max(...xs) - geometry.x_mm;
        geometry.depth_mm = Math.max(...ys) - geometry.y_mm;
      }
    } else if (primitiveType === "rect") {
      const x = Number(source.x_mm) || 0;
      const y = Number(source.y_mm) || 0;
      const width = Number(source.width_mm) || 0;
      const height = Number(source.height_mm) || 0;
      primitiveType = "polygon";
      geometry.points_mm = [
        [x, y], [x + width, y], [x + width, y + height], [x, y + height],
      ].map(modelPointToNorthUp);
    } else if (primitiveType === "polygon") {
      geometry.points_mm = (source.points_mm || []).map(modelPointToNorthUp);
      geometry.holes_mm = (source.holes_mm || []).map((ring) => ring.map(modelPointToNorthUp));
      if (Array.isArray(source.coverage_points_mm)) {
        geometry.coverage_points_mm = source.coverage_points_mm.map(modelPointToNorthUp);
      }
      if (Array.isArray(source.ridge_line_mm)) {
        geometry.ridge_line_mm = source.ridge_line_mm.map(modelPointToNorthUp);
      }
    } else if (primitiveType === "thick_path") {
      geometry.path_mm = (source.path_mm || []).map(modelPointToNorthUp);
    } else if (primitiveType === "thick_segments") {
      geometry.segments_mm = (source.segments_mm || []).map((segment) => segment.map(modelPointToNorthUp));
      geometry.paths_mm = (source.paths_mm || []).map((path) => path.map(modelPointToNorthUp));
    } else if (primitiveType === "thick_arc") {
      geometry.center_mm = modelPointToNorthUp(source.center_mm || [0, 0]);
      geometry.start_angle_deg = -(Number(source.start_angle_deg) || 0);
      geometry.sweep_angle_deg = -(Number(source.sweep_angle_deg) || 0);
    } else if (["line", "dimension"].includes(primitiveType)) {
      geometry.start_mm = modelPointToNorthUp(source.start_mm || [0, 0]);
      geometry.end_mm = modelPointToNorthUp(source.end_mm || [0, 0]);
    } else if (Number.isFinite(Number(source.x_mm)) && Number.isFinite(Number(source.y_mm))) {
      [geometry.x_mm, geometry.y_mm] = modelPointToNorthUp([source.x_mm, source.y_mm]);
    }
    return {...primitive, primitive_type: primitiveType, geometry};
  }

  function northUpBounds(bounds) {
    if (!bounds) return null;
    const points = [
      [bounds.x, bounds.y],
      [bounds.x + bounds.width, bounds.y],
      [bounds.x + bounds.width, bounds.y + bounds.height],
      [bounds.x, bounds.y + bounds.height],
    ].map(modelPointToNorthUp);
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    return {
      x: Math.min(...xs), y: Math.min(...ys),
      width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
      height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
    };
  }

  function primitiveModelBounds(primitive) {
    const geometry = primitive?.geometry || {};
    let points = [];
    let padding = Number(geometry.thickness_mm) / 2 || 0;
    if (primitive.primitive_type === "rect") {
      return {
        x: geometry.x_mm,
        y: geometry.y_mm,
        width: geometry.width_mm,
        height: geometry.height_mm,
      };
    }
    if (primitive.primitive_type === "room") {
      if (normalizedPolygonPoints(geometry.points_mm).length >= 3) {
        points = normalizedPolygonPoints(geometry.points_mm);
      } else {
      return {
        x: geometry.x_mm,
        y: geometry.y_mm,
        width: geometry.width_mm,
        height: geometry.depth_mm,
      };
      }
    }
    if (primitive.primitive_type === "polygon") points = geometry.points_mm || [];
    else if (primitive.primitive_type === "thick_path") points = geometry.path_mm || [];
    else if (primitive.primitive_type === "thick_segments") points = (geometry.segments_mm || []).flat();
    else if (primitive.primitive_type === "thick_arc") {
      const [cx, cy] = geometry.center_mm || [0, 0];
      const radius = Number(geometry.radius_mm) || 0;
      return {x: cx - radius - padding, y: cy - radius - padding, width: (radius + padding) * 2, height: (radius + padding) * 2};
    } else if (["line", "dimension"].includes(primitive.primitive_type)) {
      points = [geometry.start_mm, geometry.end_mm];
    }
    points = points.filter((point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]));
    if (!points.length) return null;
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const minX = Math.min(...xs) - padding;
    const maxX = Math.max(...xs) + padding;
    const minY = Math.min(...ys) - padding;
    const maxY = Math.max(...ys) + padding;
    return {x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY)};
  }

  function focusedProjectionBounds(viewport) {
    const assetKind = state.input?.document?.plan_profile?.asset_kind;
    if (!["user_authored_cells", "semantic_construction_model"].includes(assetKind)) return null;
    const rectangles = visibleViewportPrimitives(viewport).map(northUpPrimitive).map(primitiveModelBounds).filter(Boolean);
    if (rectangles.length < 12) return null;

    const xCenters = rectangles
      .map((geometry) => geometry.x + geometry.width / 2)
      .sort((left, right) => left - right);
    const yCenters = rectangles
      .map((geometry) => geometry.y + geometry.height / 2)
      .sort((left, right) => left - right);
    const trimRatio = assetKind === "semantic_construction_model" ? 0.08 : 0.05;
    const trim = Math.max(1, Math.floor(rectangles.length * trimRatio));
    const minCellWidth = Math.min(...rectangles.map((geometry) => geometry.width));
    const minCellHeight = Math.min(...rectangles.map((geometry) => geometry.height));
    let minX = xCenters[trim] - minCellWidth / 2;
    let maxX = xCenters[xCenters.length - trim - 1] + minCellWidth / 2;
    let minY = yCenters[trim] - minCellHeight / 2;
    let maxY = yCenters[yCenters.length - trim - 1] + minCellHeight / 2;
    const minimumSpan = Math.max(12000, Math.max(minCellWidth, minCellHeight) * 12);
    if (maxX - minX < minimumSpan) {
      const centerX = (minX + maxX) / 2;
      minX = centerX - minimumSpan / 2;
      maxX = centerX + minimumSpan / 2;
    }
    if (maxY - minY < minimumSpan) {
      const centerY = (minY + maxY) / 2;
      minY = centerY - minimumSpan / 2;
      maxY = centerY + minimumSpan / 2;
    }

    const completeBounds = northUpBounds(viewport?.model_view_box_mm);
    const focusedWidth = maxX - minX;
    const focusedHeight = maxY - minY;
    if (completeBounds
      && completeBounds.width <= focusedWidth * 1.8
      && completeBounds.height <= focusedHeight * 1.8) {
      return null;
    }
    return {x: minX, y: minY, width: focusedWidth, height: focusedHeight};
  }

  function cameraForBounds(bounds, paddingFactor = 1.2) {
    if (!bounds) return {x: -1000, y: -1000, width: 16000, height: 12000};
    const paddedWidth = Math.max(1, bounds.width) * paddingFactor;
    const paddedHeight = Math.max(1, bounds.height) * paddingFactor;
    const aspect = Math.max(svg.clientWidth, 1) / Math.max(svg.clientHeight, 1);
    let width = paddedWidth;
    let height = paddedHeight;
    if (width / height < aspect) width = height * aspect;
    else height = width / aspect;
    return {
      x: bounds.x - (width - bounds.width) / 2,
      y: bounds.y - (height - bounds.height) / 2,
      width,
      height,
    };
  }

  function planOverviewBounds(viewport = currentViewport()) {
    const bounds = visibleViewportPrimitives(viewport)
      .map((primitive) => northUpPrimitive(primitiveWithPointGeometry(primitive)))
      .map((primitive) => {
        const primitiveBounds = primitiveModelBounds(primitive);
        if (!primitiveBounds) return null;
        const edit = state.elementEdits.get(primitive.primitive_ref) || {};
        const translateX = Number(edit.translateX) || 0;
        const translateY = Number(edit.translateY) || 0;
        const scaleX = Math.abs(Number.isFinite(Number(edit.scaleX)) ? Number(edit.scaleX) : 1);
        const scaleY = Math.abs(Number.isFinite(Number(edit.scaleY)) ? Number(edit.scaleY) : 1);
        const rotation = Math.abs((Number(edit.rotation) || 0) % 180);
        const swapsAxes = rotation > 45 && rotation < 135;
        const width = primitiveBounds.width * (swapsAxes ? scaleY : scaleX);
        const height = primitiveBounds.height * (swapsAxes ? scaleX : scaleY);
        const centreX = primitiveBounds.x + primitiveBounds.width / 2 + translateX;
        const centreY = primitiveBounds.y + primitiveBounds.height / 2 + translateY;
        return {x: centreX - width / 2, y: centreY - height / 2, width, height};
      })
      .filter(Boolean);
    if (!bounds.length) return northUpBounds(viewport?.model_view_box_mm);
    const minX = Math.min(...bounds.map((entry) => entry.x));
    const minY = Math.min(...bounds.map((entry) => entry.y));
    const maxX = Math.max(...bounds.map((entry) => entry.x + entry.width));
    const maxY = Math.max(...bounds.map((entry) => entry.y + entry.height));
    return {x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY)};
  }

  function planSheetBounds() {
    return {x: 0, y: 0, width: 42000, height: 29700};
  }

  function activePlanRules() {
    return state.planRules || fallbackPlanRules;
  }

  function activePlanProfile() {
    const rules = activePlanRules();
    return rules.profiles?.[state.building?.buildingType] || rules.profiles?.other || fallbackPlanRules.profiles.other;
  }

  function planContentLabel(content) {
    const rules = activePlanRules();
    const profile = activePlanProfile();
    return profile.aliases?.[content] || rules.content_labels?.[content] || content;
  }

  function planViewOptions(content = state.planContent) {
    if (content === "floor_plans") {
      return (state.building?.storeys || []).map((storey) => ({value: storey.id, label: storey.name}));
    }
    if (content === "elevations") return [
      {value: "north", label: "Ansicht Nord"}, {value: "east", label: "Ansicht Ost"},
      {value: "south", label: "Ansicht Süd"}, {value: "west", label: "Ansicht West"},
    ];
    if (["sections", "cross_sections"].includes(content)) return [{value: "section-a", label: "Schnitt A–A"}, {value: "section-b", label: "Schnitt B–B"}];
    if (content === "longitudinal_section") return [{value: "longitudinal-a", label: "Längsschnitt A"}];
    if (content === "site_plan") return [{value: "site", label: "Lageplan mit Grundstück"}];
    if (content === "alignment_plan") return [{value: "alignment", label: "Achse und Gradiente"}];
    if (content === "drainage_plan") return [{value: "drainage", label: "Entwässerung und Leitungen"}];
    if (content === "formwork_plan") return [{value: "formwork", label: "Schalung und Bauteilkonturen"}];
    if (content === "reinforcement_plan") return [{value: "reinforcement", label: "Bewehrung und Positionen"}];
    if (content === "details") return [{value: "details", label: "Konstruktive Details"}];
    if (content === "title_block") return [{value: "title", label: "Projekt-Plankopf"}];
    return [{value: "all", label: "Alle Planteile"}];
  }

  function syncPlanWorkspacePanel() {
    const panel = document.getElementById("plan-workspace-panel");
    if (!panel) return;
    panel.hidden = !state.planOverview;
    const phaseSelect = document.getElementById("plan-phase");
    const contentSelect = document.getElementById("plan-content");
    if (phaseSelect) phaseSelect.value = state.planPhase;
    if (contentSelect) {
      const profile = activePlanProfile();
      const contents = ["overview", ...(profile.required || activePlanRules().content_order || [])];
      contentSelect.replaceChildren();
      contents.forEach((content) => {
        const option = document.createElement("option");
        option.value = content;
        option.textContent = content === "overview" ? "Planübersicht" : planContentLabel(content);
        contentSelect.append(option);
      });
      if (!contents.includes(state.planContent)) state.planContent = "overview";
      contentSelect.value = state.planContent;
    }
    const viewSelect = document.getElementById("plan-view-selection");
    const options = planViewOptions();
    if (viewSelect) {
      viewSelect.replaceChildren();
      options.forEach((option) => {
        const node = document.createElement("option");
        node.value = option.value;
        node.textContent = option.label;
        viewSelect.append(node);
      });
      if (!options.some((option) => option.value === state.planViewSelection)) state.planViewSelection = options[0]?.value || "all";
      viewSelect.value = state.planViewSelection;
    }
    const profile = activePlanProfile();
    const profileLabel = document.getElementById("plan-building-profile");
    if (profileLabel) profileLabel.textContent = profile.label;
    const chips = document.getElementById("plan-required-content");
    if (chips) {
      chips.replaceChildren();
      (profile.required || []).forEach((content) => {
        const chip = document.createElement("span");
        chip.textContent = planContentLabel(content);
        chips.append(chip);
      });
    }
    const summary = document.getElementById("plan-rule-summary");
    const phase = activePlanRules().phases?.[state.planPhase];
    if (summary) summary.textContent = phase?.summary || "";
    app.dataset.planPhase = state.planPhase;
    app.dataset.planDomain = profile.domain || "hochbau";
    syncPlanAutomationUi();
  }

  function planOverviewCamera() {
    return cameraForBounds(planSheetBounds(), 1.06);
  }

  function syncPlanOverviewButton() {
    const button = document.querySelector('[data-view-action="plan-overview"]');
    if (!button) return;
    button.classList.toggle("is-active", state.planOverview);
    button.setAttribute("aria-pressed", String(state.planOverview));
    button.title = state.planOverview ? "Zur normalen Ansicht zurück" : "Gesamten Plan anzeigen";
    app.classList.toggle("is-plan-overview", state.planOverview);
    syncPlanWorkspacePanel();
  }

  function togglePlanOverview() {
    if (!state.planOverview) {
      state.planOverviewPreviousCamera = state.camera ? {...state.camera} : null;
      state.planOverview = true;
      state.pointEditMode = false;
      state.pointDrag = null;
      clearPrimitiveSelection();
      document.getElementById("door-options").hidden = true;
      selectTool("select");
      state.camera = planOverviewCamera();
      showMessage("Planansicht aktiv · Planart und Planteil können rechts ausgewählt werden.");
    } else {
      state.planOverview = false;
      state.camera = state.planOverviewPreviousCamera || viewportCamera(currentViewport());
      state.planOverviewPreviousCamera = null;
      showMessage("Normale CAD-Ansicht wiederhergestellt.");
    }
    syncPlanOverviewButton();
    renderPlan();
    syncEditToolButtons();
  }

  function planTile(group, rect, title, subtitle = "") {
    group.append(
      svgEl("rect", {x: rect.x, y: rect.y, width: rect.width, height: rect.height, class: "plan-tile"}),
      svgEl("line", {x1: rect.x, y1: rect.y + 1080, x2: rect.x + rect.width, y2: rect.y + 1080, class: "plan-tile-header-line"}),
      svgEl("text", {x: rect.x + 380, y: rect.y + 590, class: "plan-tile-title"}, title.toUpperCase()),
      svgEl("text", {x: rect.x + rect.width - 380, y: rect.y + 590, class: "plan-tile-scale"}, title === "Plankopf" ? "" : (title.toLowerCase().includes("lage") ? "M 1:500" : "M 1:100")),
    );
    if (subtitle) group.append(svgEl("text", {x: rect.x + 380, y: rect.y + 940, class: "plan-tile-subtitle"}, subtitle));
    return {x: rect.x + 450, y: rect.y + 1200, width: rect.width - 900, height: rect.height - 1650};
  }

  function appendPlanAxes(group, bounds) {
    const extension = Math.max(550, Math.min(bounds.width, bounds.height) * .055);
    const axes = [
      {label: "A", x1: bounds.x, y1: bounds.y - extension, x2: bounds.x, y2: bounds.y + bounds.height + extension},
      {label: "B", x1: bounds.x + bounds.width / 2, y1: bounds.y - extension, x2: bounds.x + bounds.width / 2, y2: bounds.y + bounds.height + extension},
      {label: "C", x1: bounds.x + bounds.width, y1: bounds.y - extension, x2: bounds.x + bounds.width, y2: bounds.y + bounds.height + extension},
    ];
    axes.forEach((axis) => {
      group.append(
        svgEl("line", {x1: axis.x1, y1: axis.y1, x2: axis.x2, y2: axis.y2, class: "plan-axis-line"}),
        svgEl("circle", {cx: axis.x1, cy: axis.y1, r: extension * .24, class: "plan-axis-head"}),
        svgEl("text", {x: axis.x1, y: axis.y1, class: "plan-axis-label"}, axis.label),
      );
    });
    [
      {label: "1", y: bounds.y},
      {label: "2", y: bounds.y + bounds.height / 2},
      {label: "3", y: bounds.y + bounds.height},
    ].forEach((axis) => {
      const x1 = bounds.x - extension;
      group.append(
        svgEl("line", {x1, y1: axis.y, x2: bounds.x + bounds.width + extension, y2: axis.y, class: "plan-axis-line"}),
        svgEl("circle", {cx: x1, cy: axis.y, r: extension * .24, class: "plan-axis-head"}),
        svgEl("text", {x: x1, y: axis.y, class: "plan-axis-label"}, axis.label),
      );
    });
  }

  function appendPlanSectionMarkers(group, bounds) {
    if (state.automaticSections.has(planAutomationKey())) return;
    const y = bounds.y + bounds.height * .52;
    const pad = Math.max(420, bounds.width * .045);
    const radius = Math.max(150, Math.min(bounds.width, bounds.height) * .018);
    group.append(svgEl("line", {x1: bounds.x - pad, y1: y, x2: bounds.x + bounds.width + pad, y2: y, class: "plan-section-guide"}));
    [[bounds.x - pad, 1], [bounds.x + bounds.width + pad, -1]].forEach(([x, direction]) => {
      group.append(
        svgEl("circle", {cx: x, cy: y, r: radius, class: "plan-section-head"}),
        svgEl("path", {d: `M ${x} ${y} l ${direction * radius * .72} ${-radius * .45} v ${radius * .9} Z`, class: "plan-section-arrow"}),
        svgEl("text", {x, y: y - radius * 1.35, class: "plan-section-text"}, "A"),
      );
    });
  }

  function appendPlanLevelMarker(group, bounds) {
    const x = bounds.x + bounds.width * .07;
    const y = bounds.y + bounds.height * .12;
    group.append(
      svgEl("path", {d: `M ${x - 260} ${y} H ${x + 260} L ${x} ${y - 180} Z`, class: "plan-level-marker"}),
      svgEl("text", {x: x + 330, y: y + 60, class: "plan-level-text"}, "±0,00 OKFF"),
    );
  }

  function formatPlanDimension(valueMm) {
    return `${(Math.max(0, Number(valueMm) || 0) / 1000).toFixed(2).replace(".", ",")} m`;
  }

  function appendExteriorDimensions(group, bounds) {
    if (!bounds) return;
    const offset = Math.max(700, Math.min(bounds.width, bounds.height) * 0.08);
    const tick = Math.max(110, offset * 0.18);
    const topY = bounds.y - offset;
    const leftX = bounds.x - offset;
    group.append(
      svgEl("line", {x1: bounds.x, y1: bounds.y, x2: bounds.x, y2: topY - tick, class: "plan-dimension-witness"}),
      svgEl("line", {x1: bounds.x + bounds.width, y1: bounds.y, x2: bounds.x + bounds.width, y2: topY - tick, class: "plan-dimension-witness"}),
      svgEl("line", {x1: bounds.x, y1: topY, x2: bounds.x + bounds.width, y2: topY, class: "plan-dimension-line"}),
      svgEl("line", {x1: bounds.x, y1: topY - tick, x2: bounds.x, y2: topY + tick, class: "plan-dimension-line"}),
      svgEl("line", {x1: bounds.x + bounds.width, y1: topY - tick, x2: bounds.x + bounds.width, y2: topY + tick, class: "plan-dimension-line"}),
      svgEl("text", {x: bounds.x + bounds.width / 2, y: topY - tick * 0.65, class: "plan-dimension-text"}, formatPlanDimension(bounds.width)),
      svgEl("line", {x1: bounds.x, y1: bounds.y, x2: leftX - tick, y2: bounds.y, class: "plan-dimension-witness"}),
      svgEl("line", {x1: bounds.x, y1: bounds.y + bounds.height, x2: leftX - tick, y2: bounds.y + bounds.height, class: "plan-dimension-witness"}),
      svgEl("line", {x1: leftX, y1: bounds.y, x2: leftX, y2: bounds.y + bounds.height, class: "plan-dimension-line"}),
      svgEl("line", {x1: leftX - tick, y1: bounds.y, x2: leftX + tick, y2: bounds.y, class: "plan-dimension-line"}),
      svgEl("line", {x1: leftX - tick, y1: bounds.y + bounds.height, x2: leftX + tick, y2: bounds.y + bounds.height, class: "plan-dimension-line"}),
      svgEl("text", {x: leftX - tick * 0.65, y: bounds.y + bounds.height / 2, class: "plan-dimension-text", transform: `rotate(-90 ${leftX - tick * 0.65} ${bounds.y + bounds.height / 2})`}, formatPlanDimension(bounds.height)),
    );
    if (state.planPhase === "execution") {
      const chainY = topY + offset * .48;
      const quarter = bounds.width / 4;
      group.append(svgEl("line", {x1: bounds.x, y1: chainY, x2: bounds.x + bounds.width, y2: chainY, class: "plan-dimension-line plan-dimension-secondary"}));
      for (let index = 0; index <= 4; index += 1) {
        const x = bounds.x + quarter * index;
        group.append(svgEl("line", {x1: x - tick * .65, y1: chainY + tick * .65, x2: x + tick * .65, y2: chainY - tick * .65, class: "plan-dimension-line"}));
        if (index < 4) group.append(svgEl("text", {x: x + quarter / 2, y: chainY - tick * .55, class: "plan-dimension-text plan-dimension-secondary-text"}, formatPlanDimension(quarter)));
      }
    }
  }

  function planAutomationKey() {
    return `${state.building?.activeStoreyId || state.loadedProjectionStoreyId || "ground_floor"}:${state.planPhase}`;
  }

  function syncPlanAutomationUi() {
    const key = planAutomationKey();
    const dimensionButton = document.querySelector('[data-plan-action="auto-dimensions"]');
    const sectionButton = document.querySelector('[data-plan-action="auto-section"]');
    const dimensionActive = state.automaticDimensionResults.has(key);
    const sectionActive = state.automaticSections.has(key);
    if (dimensionButton) {
      dimensionButton.disabled = state.automaticDimensionPending || !state.planOverview;
      dimensionButton.classList.toggle("is-active", dimensionActive);
      dimensionButton.setAttribute("aria-pressed", String(dimensionActive));
    }
    if (sectionButton) {
      sectionButton.disabled = !state.planOverview;
      sectionButton.classList.toggle("is-active", sectionActive);
      sectionButton.setAttribute("aria-pressed", String(sectionActive));
    }
    const status = document.getElementById("plan-automation-status");
    if (!status) return;
    const summary = state.automaticDimensionResults.get(key)?.summary;
    status.textContent = state.automaticDimensionPending
      ? "Maßketten werden aus Wänden und Öffnungen berechnet …"
      : summary
        ? `${summary.external_chain_count} Außen- und ${summary.internal_chain_count} Innenmaßketten · ${summary.segment_count} Teilmaße.`
        : sectionActive
          ? "Automatischer Schnitt A–A gesetzt. Er bleibt ausschließlich in der Planansicht sichtbar."
          : "Planwerkzeuge werden ausschließlich in dieser Planansicht dargestellt.";
  }

  function automaticDimensionWallSegments(primitive) {
    const geometry = primitive.geometry || {};
    if (primitive.primitive_type === "thick_path") {
      return (geometry.path_mm || []).slice(0, -1).map((point, index) => [point, geometry.path_mm[index + 1]]);
    }
    if (primitive.primitive_type === "thick_segments") return geometry.segments_mm || [];
    if (primitive.primitive_type === "polygon") {
      const frame = polygonFrame(primitive);
      if (frame) return [[interpolatePoint(frame.a, frame.d, .5), interpolatePoint(frame.b, frame.c, .5)]];
    }
    return [];
  }

  function automaticDimensionRequest() {
    const viewport = currentViewport();
    const activeStoreyId = state.building?.activeStoreyId || state.loadedProjectionStoreyId;
    const primitives = visibleViewportPrimitives(viewport)
      .filter((primitive) => String(primitive.metadata?.storey_id || activeStoreyId) === activeStoreyId)
      .map((primitive) => northUpPrimitive(primitiveWithPointGeometry(primitive)));
    const rectangles = primitives.map(primitiveModelBounds).filter(Boolean);
    if (!rectangles.length) throw new Error("Für die automatische Bemaßung ist noch keine Modellgeometrie vorhanden.");
    const minX = Math.min(...rectangles.map((entry) => entry.x));
    const minY = Math.min(...rectangles.map((entry) => entry.y));
    const maxX = Math.max(...rectangles.map((entry) => entry.x + entry.width));
    const maxY = Math.max(...rectangles.map((entry) => entry.y + entry.height));
    const footprint = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
    const walls = [];
    primitives.filter((primitive) => primitive.style_ref === "wall-cut").forEach((primitive) => {
      const descriptor = `${primitive.metadata?.label || ""} ${primitive.metadata?.semantic_role || ""}`.toLowerCase();
      automaticDimensionWallSegments(primitive).forEach((segment, index) => {
        if (!Array.isArray(segment?.[0]) || !Array.isArray(segment?.[1])) return;
        walls.push({
          wall_ref: index ? `${primitive.primitive_ref}:${index + 1}` : primitive.primitive_ref,
          kind: /innen|interior|partition|trockenbau/.test(descriptor) ? "interior" : "exterior",
          start_mm: segment[0],
          end_mm: segment[1],
          thickness_mm: Number(primitive.geometry?.thickness_mm || primitive.metadata?.thickness_mm) || 115,
        });
      });
    });
    const wallRefs = new Set(walls.map((wall) => wall.wall_ref));
    const openings = primitives.filter((primitive) => ["door", "window", "opening"].includes(primitive.style_ref)).map((primitive) => {
      const hostRef = String(primitive.metadata?.host_wall_ref || "");
      if (!wallRefs.has(hostRef)) return null;
      const bounds = primitiveModelBounds(primitive);
      return {
        opening_ref: primitive.primitive_ref,
        wall_ref: hostRef,
        kind: primitive.style_ref,
        width_mm: Math.max(bounds?.width || 0, bounds?.height || 0, 1),
      };
    }).filter(Boolean);
    const complete = activePlanRules().phases?.[state.planPhase]?.dimensioning === "complete";
    return {
      contract_version: "cad-auto-dimension-request/0.1",
      footprint: {outer_ring_mm: footprint},
      walls,
      openings,
      options: {
        include_external: true,
        include_internal: complete,
        opening_tolerance_mm: 300,
        external_offset_mm: state.planPhase === "design" ? 900 : 1100,
        internal_offset_mm: 350,
        chain_spacing_mm: 450,
      },
    };
  }

  async function toggleAutomaticDimensions() {
    const key = planAutomationKey();
    if (state.automaticDimensionResults.has(key)) {
      state.automaticDimensionResults.delete(key);
      syncPlanAutomationUi();
      renderPlan();
      showMessage("Automatische Bemaßung in der Planansicht ausgeblendet.");
      return;
    }
    state.automaticDimensionPending = true;
    syncPlanAutomationUi();
    try {
      const result = await fetchJson(`${routePrefix}/automation/dimensions/calculate`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(automaticDimensionRequest()),
      });
      state.automaticDimensionResults.set(key, result);
      renderPlan();
      showMessage(`Automatische Bemaßung erstellt: ${result.summary?.segment_count || 0} Teilmaße.`);
    } finally {
      state.automaticDimensionPending = false;
      syncPlanAutomationUi();
    }
  }

  function toggleAutomaticSection() {
    const key = planAutomationKey();
    if (state.automaticSections.has(key)) {
      state.automaticSections.delete(key);
      showMessage("Automatischen Schnitt A–A ausgeblendet.");
    } else {
      const bounds = planOverviewBounds(currentViewport());
      if (!bounds) throw new Error("Für den automatischen Schnitt ist noch keine Modellgeometrie vorhanden.");
      const pad = Math.max(600, Math.min(bounds.width, bounds.height) * .08);
      const horizontal = bounds.width >= bounds.height;
      state.automaticSections.set(key, horizontal
        ? {label: "A–A", start_mm: [bounds.x - pad, bounds.y + bounds.height / 2], end_mm: [bounds.x + bounds.width + pad, bounds.y + bounds.height / 2]}
        : {label: "A–A", start_mm: [bounds.x + bounds.width / 2, bounds.y - pad], end_mm: [bounds.x + bounds.width / 2, bounds.y + bounds.height + pad]});
      showMessage("Automatischer Schnitt A–A gesetzt und nur in der Planansicht aktiviert.");
    }
    syncPlanAutomationUi();
    renderPlan();
  }

  function renderAutomaticDimensions(group) {
    const result = state.automaticDimensionResults.get(planAutomationKey());
    if (!result) return;
    const overlay = svgEl("g", {class: "auto-dimension-overlay"});
    (result.chains || []).forEach((chain) => {
      (chain.witness_lines_mm || []).forEach((line) => overlay.append(svgEl("line", {
        x1: line[0][0], y1: line[0][1], x2: line[1][0], y2: line[1][1], class: "auto-dimension-witness",
      })));
      [...(chain.segments || []), ...(chain.overall ? [chain.overall] : [])].forEach((segment) => {
        const start = segment.start_mm;
        const end = segment.end_mm;
        overlay.append(
          svgEl("line", {x1: start[0], y1: start[1], x2: end[0], y2: end[1], class: "auto-dimension-line"}),
          svgEl("text", {x: (start[0] + end[0]) / 2, y: (start[1] + end[1]) / 2 - 95, class: "auto-dimension-text"}, segment.display),
        );
      });
    });
    group.append(overlay);
  }

  function renderAutomaticSection(group) {
    const section = state.automaticSections.get(planAutomationKey());
    if (!section) return;
    const [start, end] = [section.start_mm, section.end_mm];
    const radius = 260;
    const overlay = svgEl("g", {class: "auto-section-overlay"});
    overlay.append(svgEl("line", {x1: start[0], y1: start[1], x2: end[0], y2: end[1], class: "auto-section-line"}));
    [start, end].forEach((point) => overlay.append(
      svgEl("circle", {cx: point[0], cy: point[1], r: radius, class: "auto-section-head"}),
      svgEl("text", {x: point[0], y: point[1], class: "auto-section-label"}, "A"),
    ));
    group.append(overlay);
  }

  function renderPlanFloorPlan(group, rect) {
    const viewport = currentViewport();
    const bounds = planOverviewBounds(viewport);
    if (!bounds) {
      group.append(svgEl("text", {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, class: "plan-placeholder"}, "Kein Grundriss vorhanden"));
      return;
    }
    const dimensionPad = Math.max(1100, Math.max(bounds.width, bounds.height) * 0.13);
    const total = {x: bounds.x - dimensionPad, y: bounds.y - dimensionPad, width: bounds.width + dimensionPad * 1.35, height: bounds.height + dimensionPad * 1.35};
    const scale = Math.min(rect.width / Math.max(total.width, 1), rect.height / Math.max(total.height, 1));
    const offsetX = rect.x + (rect.width - total.width * scale) / 2;
    const offsetY = rect.y + (rect.height - total.height * scale) / 2;
    const layer = svgEl("g", {transform: `translate(${offsetX} ${offsetY}) scale(${scale}) translate(${-total.x} ${-total.y})`, "pointer-events": "none"});
    visibleViewportPrimitives(viewport)
      .map((primitive) => northUpPrimitive(primitiveWithPointGeometry(primitive)))
      .filter((primitive) => state.visibleLayers.has(primitive.layer_ref))
      .sort((left, right) => (renderStyleOrder[left.style_ref] ?? 50) - (renderStyleOrder[right.style_ref] ?? 50))
      .forEach((primitive) => layer.append(renderPrimitive(primitive)));
    appendPlanAxes(layer, bounds);
    if (state.automaticDimensionResults.has(planAutomationKey())) renderAutomaticDimensions(layer);
    else appendExteriorDimensions(layer, bounds);
    appendPlanSectionMarkers(layer, bounds);
    appendPlanLevelMarker(layer, bounds);
    renderAutomaticSection(layer);
    group.append(layer);
  }

  function renderPlanSitePlan(group, rect) {
    const rings = (state.parcelSelection?.parcels || []).flatMap((parcel) => parcelModelPolygons(parcel).flatMap((polygon) => polygon));
    const buildingBounds = planOverviewBounds();
    const points = rings.flat();
    if (buildingBounds) points.push([buildingBounds.x, buildingBounds.y], [buildingBounds.x + buildingBounds.width, buildingBounds.y + buildingBounds.height]);
    if (!points.length) {
      group.append(svgEl("text", {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, class: "plan-placeholder"}, "Grundstück noch nicht gewählt"));
      return;
    }
    const minX = Math.min(...points.map((point) => point[0]));
    const maxX = Math.max(...points.map((point) => point[0]));
    const minY = Math.min(...points.map((point) => point[1]));
    const maxY = Math.max(...points.map((point) => point[1]));
    const scale = Math.min(rect.width / Math.max(maxX - minX, 1), rect.height / Math.max(maxY - minY, 1)) * 0.86;
    const tx = rect.x + rect.width / 2 - (minX + maxX) / 2 * scale;
    const ty = rect.y + rect.height / 2 - (minY + maxY) / 2 * scale;
    const layer = svgEl("g", {transform: `translate(${tx} ${ty}) scale(${scale})`, "pointer-events": "none"});
    rings.forEach((ring) => layer.append(svgEl("polygon", {points: ring.map((point) => point.join(",")).join(" "), class: "plan-symbol-line"})));
    if (buildingBounds) {
      layer.append(
        svgEl("rect", {x: buildingBounds.x, y: buildingBounds.y, width: buildingBounds.width, height: buildingBounds.height, class: "plan-site-building"}),
        svgEl("line", {x1: buildingBounds.x, y1: buildingBounds.y - 500, x2: buildingBounds.x + buildingBounds.width, y2: buildingBounds.y - 500, class: "plan-dimension-line"}),
        svgEl("text", {x: buildingBounds.x + buildingBounds.width / 2, y: buildingBounds.y - 680, class: "plan-dimension-text"}, formatPlanDimension(buildingBounds.width)),
      );
    }
    group.append(
      layer,
      svgEl("circle", {cx: rect.x + rect.width - 720, cy: rect.y + 700, r: 360, class: "plan-north-circle"}),
      svgEl("path", {d: `M ${rect.x + rect.width - 720} ${rect.y + 250} L ${rect.x + rect.width - 900} ${rect.y + 880} L ${rect.x + rect.width - 720} ${rect.y + 760} L ${rect.x + rect.width - 540} ${rect.y + 880} Z`, class: "plan-north-symbol"}),
      svgEl("text", {x: rect.x + rect.width - 720, y: rect.y + 150, class: "plan-north-arrow"}, "N"),
    );
  }

  function renderBuildingSchematic(group, rect, kind = "elevation") {
    const profile = activePlanProfile().profile;
    const x = rect.x + rect.width * 0.08;
    const y = rect.y + rect.height * 0.82;
    const width = rect.width * 0.84;
    const height = rect.height * 0.62;
    if (profile === "bridge") {
      group.append(svgEl("line", {x1: x, y1: y - height * 0.5, x2: x + width, y2: y - height * 0.5, class: "plan-symbol-accent"}));
      [0.2, 0.5, 0.8].forEach((ratio) => group.append(svgEl("path", {d: `M ${x + width * ratio - 260} ${y} L ${x + width * ratio} ${y - height * 0.5} L ${x + width * ratio + 260} ${y}`, class: "plan-symbol-line"})));
      group.append(svgEl("line", {x1: x, y1: y, x2: x + width, y2: y, class: "plan-symbol-line"}));
      return;
    }
    if (profile === "tunnel") {
      group.append(svgEl("path", {d: `M ${x + width * 0.2} ${y} A ${width * 0.3} ${height * 0.75} 0 0 1 ${x + width * 0.8} ${y}`, class: "plan-symbol-accent"}));
      group.append(svgEl("line", {x1: x + width * 0.15, y1: y, x2: x + width * 0.85, y2: y, class: "plan-symbol-line"}));
      return;
    }
    if (profile === "landscape") {
      [0, 0.18, 0.35, 0.5].forEach((ratio, index) => group.append(svgEl("path", {d: `M ${x} ${y - ratio * height} Q ${x + width * 0.35} ${y - (ratio + 0.15) * height} ${x + width * 0.6} ${y - (ratio + 0.04 * index) * height} T ${x + width} ${y - (ratio + 0.1) * height}`, class: index === 0 ? "plan-symbol-accent" : "plan-symbol-line"})));
      return;
    }
    const storeys = [...(state.building?.storeys || [])].filter((storey) => storey.elevationMm >= 0).sort((a, b) => a.elevationMm - b.elevationMm);
    const count = Math.max(1, storeys.length);
    const wallTop = y - height * 0.72;
    group.append(
      svgEl("line", {x1: x - width * .08, y1: y, x2: x + width * 1.08, y2: y, class: "plan-ground-line"}),
      svgEl("rect", {x, y: wallTop, width, height: y - wallTop, class: kind === "section" ? "plan-section-cut" : "plan-symbol-fill"}),
    );
    for (let index = 1; index < count; index += 1) {
      const lineY = y - (y - wallTop) * index / count;
      group.append(svgEl("line", {x1: x, y1: lineY, x2: x + width, y2: lineY, class: "plan-symbol-line"}));
      group.append(svgEl("text", {x: x - 360, y: lineY + 70, class: "plan-level-text plan-level-text-end"}, `+${(index * (activeBuildingStorey()?.heightMm || 2770) / 1000).toFixed(2).replace(".", ",")}`));
    }
    if (kind === "elevation") {
      const rows = Math.max(1, count);
      for (let storeyIndex = 0; storeyIndex < rows; storeyIndex += 1) {
        const rowBottom = y - (y - wallTop) * storeyIndex / rows;
        const rowTop = y - (y - wallTop) * (storeyIndex + 1) / rows;
        [0.16, .38, .62, .84].forEach((ratio, openingIndex) => {
          const openingWidth = width * .095;
          const openingHeight = (rowBottom - rowTop) * .48;
          group.append(svgEl("rect", {
            x: x + width * ratio - openingWidth / 2,
            y: rowBottom - openingHeight - (rowBottom - rowTop) * .18,
            width: openingWidth,
            height: openingHeight,
            class: openingIndex === 1 && storeyIndex === 0 ? "plan-elevation-door" : "plan-elevation-window",
          }));
        });
      }
    }
    const roof = state.building?.roofType || "gable";
    if (roof === "flat") group.append(svgEl("line", {x1: x - 180, y1: wallTop, x2: x + width + 180, y2: wallTop, class: "plan-symbol-accent"}));
    else if (roof === "pent") group.append(svgEl("path", {d: `M ${x - 180} ${wallTop} L ${x + width + 180} ${wallTop - height * 0.22}`, class: "plan-symbol-accent"}));
    else group.append(svgEl("path", {d: `M ${x - 180} ${wallTop} L ${x + width / 2} ${wallTop - height * 0.28} L ${x + width + 180} ${wallTop}`, class: "plan-symbol-accent"}));
    if (kind === "section") {
      group.append(
        svgEl("rect", {x: x + width * .08, y: y, width: width * .84, height: height * .08, class: "plan-foundation"}),
        svgEl("line", {x1: x + width * 0.18, y1: wallTop, x2: x + width * 0.18, y2: y, class: "plan-symbol-accent"}),
        svgEl("line", {x1: x + width * 0.82, y1: wallTop, x2: x + width * 0.82, y2: y, class: "plan-symbol-accent"}),
        svgEl("text", {x: x + width * .5, y: y + height * .13, class: "plan-section-caption"}, "SCHNITT A–A · OKFF ±0,00"),
      );
    }
  }

  function renderPlanDetails(group, rect) {
    const domain = activePlanProfile().domain || "hochbau";
    const columns = 3;
    const gap = 360;
    const width = (rect.width - gap * (columns - 1)) / columns;
    for (let index = 0; index < columns; index += 1) {
      const x = rect.x + index * (width + gap);
      group.append(svgEl("rect", {x, y: rect.y, width, height: rect.height, class: "plan-detail-frame"}));
      if (domain === "hochbau") {
        if (index === 0) {
          group.append(
            svgEl("rect", {x: x + width * .35, y: rect.y + rect.height * .12, width: width * .3, height: rect.height * .7, class: "plan-section-cut"}),
            svgEl("line", {x1: x + width * .12, y1: rect.y + rect.height * .55, x2: x + width * .88, y2: rect.y + rect.height * .55, class: "window-glazing"}),
          );
        } else if (index === 1) {
          group.append(
            svgEl("line", {x1: x + width * .18, y1: rect.y + rect.height * .78, x2: x + width * .18, y2: rect.y + rect.height * .25, class: "door-leaf"}),
            svgEl("path", {d: `M ${x + width * .18} ${rect.y + rect.height * .78} A ${width * .52} ${width * .52} 0 0 1 ${x + width * .7} ${rect.y + rect.height * .78}`, class: "door-swing"}),
          );
        } else {
          for (let row = 0; row < 7; row += 1) group.append(svgEl("line", {x1: x + width * .18, y1: rect.y + rect.height * (.2 + row * .085), x2: x + width * .82, y2: rect.y + rect.height * (.2 + row * .085), class: "plan-detail-layer"}));
        }
      } else {
        group.append(svgEl("path", {d: `M ${x + width * .12} ${rect.y + rect.height * .72} Q ${x + width * .5} ${rect.y + rect.height * .15} ${x + width * .88} ${rect.y + rect.height * .72}`, class: "plan-symbol-accent"}));
        for (let bar = 0; bar < 5; bar += 1) group.append(svgEl("line", {x1: x + width * (.24 + bar * .13), y1: rect.y + rect.height * .38, x2: x + width * (.24 + bar * .13), y2: rect.y + rect.height * .72, class: "plan-rebar-line"}));
      }
      group.append(
        svgEl("text", {x: x + 220, y: rect.y + 390, class: "plan-detail-title"}, domain === "hochbau" ? ["FENSTER / LAIBUNG", "TÜRANSCHLAG", "WANDAUFBAU"][index] : `DETAIL ${index + 1}`),
        svgEl("text", {x: x + width - 220, y: rect.y + rect.height - 220, class: "plan-detail-scale"}, "M 1:10"),
      );
    }
  }

  function renderPlanTitleBlock(group, rect) {
    const phase = activePlanRules().phases?.[state.planPhase];
    const profile = activePlanProfile();
    const domain = profile.domain || "hochbau";
    const projectName = state.input?.document?.project_ref || projectContext.projectPublicId || "VECTOPLAN Projekt";
    const storeyName = activeBuildingStorey()?.name || "Erdgeschoss";
    const phaseLabel = String(phase?.label || "Plan").toUpperCase();
    const contentLabel = planContentLabel(state.planContent === "overview" ? "floor_plans" : state.planContent);
    const planNumber = `${String(state.planPhase || "plan").toUpperCase()}-${String(activeBuildingStorey()?.id || "EG").slice(0, 8).toUpperCase()}-01`;
    const date = new Intl.DateTimeFormat("de-DE").format(new Date());
    const concise = (value, limit = 42) => {
      const text = String(value || "–");
      return text.length > limit ? `${text.slice(0, Math.max(1, limit - 1))}…` : text;
    };
    const contentRows = domain === "tiefbau"
      ? [["Lageplan", "1:500"], ["Längsschnitt", "1:100"], ["Querprofile", "1:100"], ["Entwässerung", "1:100"]]
      : domain === "ingenieurbau"
        ? [["Übersicht / Draufsicht", "1:100"], ["Schnitte", "1:50"], [state.planPhase === "execution" ? "Schal- und Bewehrungsplan" : "Ansichten", "1:50"], ["Details", "1:10"]]
        : [[`Grundriss ${storeyName}`, "1:100"], ["Schnitt A–A / B–B", "1:100"], ["Ansichten", "1:100"], [state.planPhase === "execution" ? "Ausführungsdetails" : "Lageplan", state.planPhase === "execution" ? "1:10" : "1:500"]];
    const brandWidth = Math.max(440, rect.width * .085);
    const mainX = rect.x + brandWidth;
    const mainWidth = rect.width - brandWidth;
    const pad = Math.max(150, mainWidth * .045);
    const y0 = rect.y;
    const headerBottom = y0 + rect.height * .17;
    const projectBottom = y0 + rect.height * .36;
    const contentsBottom = y0 + rect.height * .61;
    const revisionBottom = y0 + rect.height * .79;
    const footerBottom = y0 + rect.height * .965;

    group.append(
      svgEl("rect", {x: rect.x, y: rect.y, width: rect.width, height: rect.height, class: "plan-title-block"}),
      svgEl("rect", {x: rect.x, y: rect.y, width: brandWidth, height: rect.height, class: "plan-title-brand-strip"}),
      svgEl("rect", {x: rect.x, y: rect.y, width: brandWidth, height: rect.height * .12, class: "plan-title-brand-dark"}),
      svgEl("text", {x: rect.x + brandWidth / 2, y: rect.y + rect.height * .06, class: "plan-title-brand-mark"}, "VP"),
      svgEl("text", {x: mainX + pad, y: y0 + rect.height * .038, class: "plan-title-phase"}, phaseLabel),
      svgEl("line", {x1: mainX + pad, y1: y0 + rect.height * .055, x2: rect.x + rect.width - pad, y2: y0 + rect.height * .055, class: "plan-title-orange-rule"}),
      svgEl("text", {x: mainX + pad, y: y0 + rect.height * .097, class: "plan-title-project-name"}, concise(projectName, 34)),
      svgEl("text", {x: mainX + pad, y: y0 + rect.height * .131, class: "plan-title-project-subtitle"}, concise(`${profile.label} · ${contentLabel}`, 46)),
      svgEl("text", {x: rect.x + rect.width - pad, y: y0 + rect.height * .155, class: "plan-title-wordmark"}, "VECTOPLAN | CAD"),
    );

    [headerBottom, projectBottom, contentsBottom, revisionBottom, footerBottom].forEach((y) => group.append(
      svgEl("line", {x1: mainX, y1: y, x2: rect.x + rect.width, y2: y, class: "plan-title-grid-line"}),
    ));
    const verticalTabs = [
      [headerBottom, projectBottom, "BAUVORHABEN"],
      [projectBottom, contentsBottom, "PLANINHALT"],
      [contentsBottom, revisionBottom, "ÄNDERUNGEN"],
      [revisionBottom, footerBottom, "PLANANGABEN"],
    ];
    verticalTabs.forEach(([startY, endY, label]) => {
      const cy = (startY + endY) / 2;
      group.append(
        svgEl("line", {x1: rect.x, y1: startY, x2: mainX, y2: startY, class: "plan-title-brand-divider"}),
        svgEl("text", {x: rect.x + brandWidth * .54, y: cy, transform: `rotate(-90 ${rect.x + brandWidth * .54} ${cy})`, class: "plan-title-tab-label"}, label),
      );
    });

    const projectRowHeight = (projectBottom - headerBottom) / 3;
    [
      ["PROJEKT", concise(projectName, 44)],
      ["BAUWERK / BEREICH", `${profile.label} · ${storeyName}`],
      ["PLANSTAND", `${phase?.label || "Plan"} · automatisch zusammengestellt`],
    ].forEach(([label, value], index) => {
      const y = headerBottom + projectRowHeight * index;
      if (index) group.append(svgEl("line", {x1: mainX, y1: y, x2: rect.x + rect.width, y2: y, class: "plan-title-grid-line plan-title-grid-line-light"}));
      group.append(
        svgEl("text", {x: mainX + pad, y: y + projectRowHeight * .31, class: "plan-title-label"}, label),
        svgEl("text", {x: mainX + pad, y: y + projectRowHeight * .72, class: "plan-title-value"}, concise(value, 48)),
      );
    });

    group.append(
      svgEl("text", {x: mainX + pad, y: projectBottom + (contentsBottom - projectBottom) * .12, class: "plan-title-section-heading"}, "PLANINHALT / MASSSTÄBE"),
      svgEl("line", {x1: mainX + mainWidth * .76, y1: projectBottom, x2: mainX + mainWidth * .76, y2: contentsBottom, class: "plan-title-grid-line plan-title-grid-line-light"}),
    );
    const contentStartY = projectBottom + (contentsBottom - projectBottom) * .2;
    const contentRowHeight = (contentsBottom - contentStartY) / contentRows.length;
    contentRows.forEach(([label, scale], index) => {
      const y = contentStartY + contentRowHeight * index;
      group.append(
        svgEl("text", {x: mainX + pad, y: y + contentRowHeight * .62, class: "plan-title-list-text"}, label),
        svgEl("text", {x: rect.x + rect.width - pad, y: y + contentRowHeight * .62, class: "plan-title-list-scale"}, `M ${scale}`),
      );
    });

    const revisionHeaderHeight = (revisionBottom - contentsBottom) * .22;
    const revisionColumnX = [mainX, mainX + mainWidth * .18, mainX + mainWidth * .76, rect.x + rect.width];
    revisionColumnX.slice(1, -1).forEach((x) => group.append(svgEl("line", {x1: x, y1: contentsBottom, x2: x, y2: revisionBottom, class: "plan-title-grid-line plan-title-grid-line-light"})));
    group.append(
      svgEl("text", {x: mainX + pad * .55, y: contentsBottom + revisionHeaderHeight * .68, class: "plan-title-table-heading"}, "DATUM"),
      svgEl("text", {x: revisionColumnX[1] + pad * .55, y: contentsBottom + revisionHeaderHeight * .68, class: "plan-title-table-heading"}, "ÄNDERUNGSVERMERK"),
      svgEl("text", {x: revisionColumnX[2] + pad * .55, y: contentsBottom + revisionHeaderHeight * .68, class: "plan-title-table-heading"}, "GEZ."),
    );
    const revisionRowHeight = (revisionBottom - contentsBottom - revisionHeaderHeight) / 3;
    for (let index = 0; index < 3; index += 1) {
      const y = contentsBottom + revisionHeaderHeight + revisionRowHeight * index;
      group.append(svgEl("line", {x1: mainX, y1: y, x2: rect.x + rect.width, y2: y, class: "plan-title-grid-line plan-title-grid-line-light"}));
      if (index === 0) group.append(
        svgEl("text", {x: mainX + pad * .55, y: y + revisionRowHeight * .65, class: "plan-title-table-value"}, date),
        svgEl("text", {x: revisionColumnX[1] + pad * .55, y: y + revisionRowHeight * .65, class: "plan-title-table-value"}, "CAD-Arbeitsstand"),
        svgEl("text", {x: revisionColumnX[2] + pad * .55, y: y + revisionRowHeight * .65, class: "plan-title-table-value"}, "VP"),
      );
    }

    const footerMidX = mainX + mainWidth * .56;
    group.append(
      svgEl("line", {x1: footerMidX, y1: revisionBottom, x2: footerMidX, y2: footerBottom, class: "plan-title-grid-line plan-title-grid-line-light"}),
      svgEl("text", {x: mainX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .23, class: "plan-title-label"}, "PLAN-NR."),
      svgEl("text", {x: mainX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .48, class: "plan-title-number"}, planNumber),
      svgEl("text", {x: mainX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .73, class: "plan-title-label"}, "MASSSTAB"),
      svgEl("text", {x: mainX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .91, class: "plan-title-value"}, state.planContent === "site_plan" ? "1:500" : "1:100"),
      svgEl("text", {x: footerMidX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .23, class: "plan-title-label"}, "DATUM / GEZEICHNET"),
      svgEl("text", {x: footerMidX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .48, class: "plan-title-value"}, `${date} · VECTOPLAN`),
      svgEl("text", {x: footerMidX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .73, class: "plan-title-label"}, "STATUS"),
      svgEl("text", {x: footerMidX + pad, y: revisionBottom + (footerBottom - revisionBottom) * .91, class: "plan-title-value"}, "CAD · geprüft"),
      svgEl("rect", {x: rect.x, y: footerBottom, width: rect.width, height: rect.height - (footerBottom - rect.y), class: "plan-title-footer-dark"}),
      svgEl("path", {d: `M ${rect.x} ${rect.y + rect.height} L ${rect.x + rect.width * .42} ${footerBottom} L ${rect.x + rect.width * .68} ${footerBottom} L ${rect.x + rect.width * .26} ${rect.y + rect.height} Z`, class: "plan-title-footer-orange"}),
      svgEl("text", {x: rect.x + rect.width - pad, y: rect.y + rect.height * .988, class: "plan-title-footer-wordmark"}, "VECTOPLAN"),
    );
  }

  function renderPlanContent(group, content, rect) {
    if (content === "floor_plans") renderPlanFloorPlan(group, rect);
    else if (["site_plan", "alignment_plan", "drainage_plan"].includes(content)) renderPlanSitePlan(group, rect);
    else if (content === "elevations") renderBuildingSchematic(group, rect, "elevation");
    else if (content === "details") renderPlanDetails(group, rect);
    else if (["sections", "longitudinal_section", "cross_sections", "formwork_plan", "reinforcement_plan"].includes(content)) renderBuildingSchematic(group, rect, "section");
    else if (content === "title_block") renderPlanTitleBlock(group, rect);
  }

  function planOverviewTiles() {
    const domain = activePlanProfile().domain || "hochbau";
    if (domain === "tiefbau") return [
      ["site_plan", {x: 1200, y: 2450, width: 21000, height: 15100}],
      ["longitudinal_section", {x: 22600, y: 2450, width: 10850, height: 7100}],
      ["cross_sections", {x: 22600, y: 9950, width: 10850, height: 7600}],
      ["drainage_plan", {x: 1200, y: 17950, width: 32250, height: 9000}],
      ["title_block", {x: 33800, y: 2450, width: 6400, height: 24500}],
    ];
    if (domain === "ingenieurbau") return [
      ["floor_plans", {x: 1200, y: 2450, width: 21000, height: 15100}],
      ["elevations", {x: 22600, y: 2450, width: 10850, height: 7100}],
      ["cross_sections", {x: 22600, y: 9950, width: 10850, height: 7600}],
      [state.planPhase === "execution" ? "formwork_plan" : "sections", {x: 1200, y: 17950, width: 32250, height: 9000}],
      ["title_block", {x: 33800, y: 2450, width: 6400, height: 24500}],
    ];
    return [
      ["floor_plans", {x: 1200, y: 2450, width: 21000, height: 15100}],
      [state.planPhase === "execution" ? "details" : "site_plan", {x: 22600, y: 2450, width: 10850, height: 7100}],
      ["elevations", {x: 22600, y: 9950, width: 10850, height: 7600}],
      ["sections", {x: 1200, y: 17950, width: 32250, height: 9000}],
      ["title_block", {x: 33800, y: 2450, width: 6400, height: 24500}],
    ];
  }

  function renderPlanWorkspace() {
    const camera = state.camera;
    const sheet = planSheetBounds();
    svg.append(
      svgEl("rect", {x: camera.x, y: camera.y, width: camera.width, height: camera.height, class: "workspace-plane"}),
      svgEl("rect", {x: sheet.x + 350, y: sheet.y + 350, width: sheet.width - 700, height: sheet.height - 700, class: "plan-sheet"}),
      svgEl("rect", {x: 750, y: 750, width: 40500, height: 28200, class: "plan-sheet-frame"}),
    );
    const group = svgEl("g", {class: "plan-workspace-sheet"});
    const phase = activePlanRules().phases?.[state.planPhase];
    group.append(
      svgEl("text", {x: 1250, y: 1550, class: "plan-sheet-heading"}, `${phase?.label || "PLAN"} · ${activePlanProfile().label}`),
      svgEl("text", {x: 1250, y: 2050, class: "plan-sheet-meta"}, `VECTOPLAN CAD · ${activeBuildingStorey()?.name || "Aktives Geschoss"} · automatische Außenbemaßung`),
    );
    if (state.planContent === "overview") {
      const tiles = planOverviewTiles();
      tiles.forEach(([content, tileRect]) => {
        if (content === "title_block") {
          renderPlanTitleBlock(group, tileRect);
          return;
        }
        const contentRect = planTile(group, tileRect, planContentLabel(content), content === "floor_plans" ? (activeBuildingStorey()?.name || "") : "");
        renderPlanContent(group, content, contentRect);
      });
    } else {
      const tileRect = {x: 1200, y: 2450, width: 39000, height: 24500};
      const selectedOption = planViewOptions().find((option) => option.value === state.planViewSelection);
      if (state.planContent === "title_block") renderPlanTitleBlock(group, tileRect);
      else {
        const contentRect = planTile(group, tileRect, planContentLabel(state.planContent), selectedOption?.label || "");
        renderPlanContent(group, state.planContent, contentRect);
      }
    }
    svg.append(group);
  }

  function viewportCamera(viewport) {
    let bounds = focusedProjectionBounds(viewport) || northUpBounds(viewport?.model_view_box_mm);
    const parcelBounds = parcelContextBounds();
    if (parcelBounds && bounds) {
      const minX = Math.min(bounds.x, parcelBounds.x);
      const minY = Math.min(bounds.y, parcelBounds.y);
      const maxX = Math.max(bounds.x + bounds.width, parcelBounds.x + parcelBounds.width);
      const maxY = Math.max(bounds.y + bounds.height, parcelBounds.y + parcelBounds.height);
      bounds = {x: minX, y: minY, width: maxX - minX, height: maxY - minY};
    } else if (parcelBounds) {
      bounds = parcelBounds;
    }
    return cameraForBounds(bounds, 1.2);
  }

  function fitGroundFloor(render = true) {
    const viewport = currentViewport();
    if (!viewport) return;
    state.camera = viewportCamera(viewport);
    state.baseCameraWidth = state.camera.width;
    if (render) renderPlan();
  }

  function renderPlan() {
    svg.replaceChildren();
    state.interactionLayer = null;
    const viewport = currentViewport();
    if (!viewport) return;
    if (!state.camera) fitGroundFloor(false);
    const camera = state.camera;
    svg.setAttribute("viewBox", `${camera.x} ${camera.y} ${camera.width} ${camera.height}`);
    const activeStorey = activeBuildingStorey();
    svg.setAttribute("aria-label", `${activeStorey?.name || "Erdgeschoss"}-Grundriss auf unbegrenzter Modellfläche`);

    const defs = svgEl("defs");
    const slabPattern = svgEl("pattern", {id: "cad-slab-hatch", width: 420, height: 420, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"});
    slabPattern.append(svgEl("line", {x1: 0, y1: 0, x2: 0, y2: 420, class: "slab-hatch-line"}));
    const roofPattern = svgEl("pattern", {id: "cad-roof-hatch", width: 620, height: 620, patternUnits: "userSpaceOnUse", patternTransform: "rotate(-45)"});
    roofPattern.append(svgEl("line", {x1: 0, y1: 0, x2: 0, y2: 620, class: "roof-hatch-line"}));
    const wallPattern = svgEl("pattern", {id: "cad-wall-hatch", width: 72, height: 72, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"});
    wallPattern.append(
      svgEl("rect", {x: 0, y: 0, width: 72, height: 72, class: "wall-hatch-background"}),
      svgEl("line", {x1: 0, y1: 0, x2: 0, y2: 72, class: "wall-hatch-line"}),
    );
    const concretePattern = svgEl("pattern", {id: "cad-wall-hatch-concrete", width: 150, height: 150, patternUnits: "userSpaceOnUse"});
    concretePattern.append(
      svgEl("rect", {x: 0, y: 0, width: 150, height: 150, class: "wall-hatch-background"}),
      svgEl("circle", {cx: 28, cy: 34, r: 7, class: "wall-concrete-grain"}),
      svgEl("circle", {cx: 103, cy: 82, r: 5, class: "wall-concrete-grain"}),
      svgEl("path", {d: "M 8 122 l 24 -15 M 70 22 l 20 -12 M 118 139 l 20 -13", class: "wall-concrete-stroke"}),
    );
    const insulatedPattern = svgEl("pattern", {id: "cad-wall-hatch-insulated", width: 180, height: 90, patternUnits: "userSpaceOnUse"});
    insulatedPattern.append(
      svgEl("rect", {x: 0, y: 0, width: 180, height: 90, class: "wall-hatch-background"}),
      svgEl("path", {d: "M 0 45 Q 22 4 45 45 T 90 45 T 135 45 T 180 45", class: "wall-insulation-line"}),
    );
    const drywallPattern = svgEl("pattern", {id: "cad-wall-hatch-drywall", width: 120, height: 120, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"});
    drywallPattern.append(
      svgEl("rect", {x: 0, y: 0, width: 120, height: 120, class: "wall-hatch-background"}),
      svgEl("line", {x1: 0, y1: 20, x2: 0, y2: 100, class: "wall-drywall-line"}),
    );
    const wallDraftPattern = svgEl("pattern", {id: "cad-wall-draft-hatch", width: 90, height: 90, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"});
    wallDraftPattern.append(svgEl("line", {x1: 0, y1: 0, x2: 0, y2: 90, class: "draft-wall-hatch-line"}));
    const sectionPattern = svgEl("pattern", {id: "cad-section-hatch", width: 180, height: 180, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"});
    sectionPattern.append(svgEl("line", {x1: 0, y1: 0, x2: 0, y2: 180, class: "plan-section-hatch-line"}));
    defs.append(slabPattern, roofPattern, wallPattern, concretePattern, insulatedPattern, drywallPattern, wallDraftPattern, sectionPattern);
    svg.append(defs);
    if (state.planOverview) {
      renderPlanWorkspace();
      renderCrosshair();
      return;
    }
    svg.append(svgEl("rect", {x: camera.x, y: camera.y, width: camera.width, height: camera.height, class: "workspace-plane"}));
    renderParcelContext(defs);

    const bounds = viewport.model_view_box_mm;
    if (bounds) {
      const framePoints = [
        [bounds.x, bounds.y],
        [bounds.x + bounds.width, bounds.y],
        [bounds.x + bounds.width, bounds.y + bounds.height],
        [bounds.x, bounds.y + bounds.height],
      ].map(modelPointToNorthUp);
      const displayBounds = northUpBounds(bounds);
      svg.append(svgEl("polygon", {points: framePoints.map((point) => point.join(",")).join(" "), class: "model-frame"}));
      svg.append(svgEl("text", {x: displayBounds.x + 120, y: displayBounds.y - 220, class: "model-frame-label"}, `${(activeStorey?.name || "Erdgeschoss").toUpperCase()} · MODELLBEREICH`));
    }
    const displayPrimitives = visibleViewportPrimitives(viewport)
      .map((primitive) => northUpPrimitive(primitiveWithPointGeometry(primitive)))
      .sort((left, right) => (renderStyleOrder[left.style_ref] ?? 50) - (renderStyleOrder[right.style_ref] ?? 50));
    displayPrimitives.forEach((primitive) => svg.append(renderPrimitive(primitive)));
    renderInteractionOverlay();
  }

  function interactionLayer() {
    if (!state.interactionLayer?.isConnected) {
      state.interactionLayer = svgEl("g", {class: "cad-interaction-overlay"});
      svg.append(state.interactionLayer);
    }
    return state.interactionLayer;
  }

  function renderInteractionOverlay() {
    interactionLayer().replaceChildren();
    if (state.planOverview) {
      renderCrosshair();
      return;
    }
    renderEditPlacementPreview();
    renderSelectionMarquee();
    renderWorldSelection();
    renderPointModifyHandles();
    renderPendingDrawSegments();
    renderMeasurementResults();
    renderDraft();
    renderCoordinatePreview();
    renderPointTrackingGuides();
    renderCrosshair();
  }

  function primitiveTransform(primitive, edit) {
    if (!edit) return "";
    const bounds = primitiveModelBounds(primitive);
    if (!bounds) return "";
    const centreX = bounds.x + bounds.width / 2;
    const centreY = bounds.y + bounds.height / 2;
    const translateX = Number(edit.translateX) || 0;
    const translateY = Number(edit.translateY) || 0;
    const rotation = Number(edit.rotation) || 0;
    const scaleX = Number.isFinite(Number(edit.scaleX)) ? Number(edit.scaleX) : 1;
    const scaleY = Number.isFinite(Number(edit.scaleY)) ? Number(edit.scaleY) : 1;
    const skewX = Number(edit.skewX) || 0;
    return `translate(${translateX} ${translateY}) translate(${centreX} ${centreY}) rotate(${rotation}) skewX(${skewX}) scale(${scaleX} ${scaleY}) translate(${-centreX} ${-centreY})`;
  }

  function primitiveEditTransform(primitive) {
    return primitiveTransform(primitive, state.elementEdits.get(primitive.primitive_ref));
  }

  function renderPrimitiveSelectionState(visual) {
    const selection = svgEl("g", {class: "primitive-selection-state", "aria-hidden": "true"});
    const highlight = visual.cloneNode(true);
    highlight.classList.add("primitive-selection-highlight");
    selection.append(highlight);
    return selection;
  }

  function renderPrimitive(primitive) {
    const geometry = primitive.geometry;
    if (primitive.metadata?.context_only || (primitive.metadata?.source?.kind === "cad_bridge" && primitive.primitive_type === "thick_segments")) {
      // Regional geodata is a few SVG paths. Keeping one node per segment or
      // voxel makes large project plans stall when the camera moves.
      const rings = primitive.primitive_type === "polygon"
        ? [geometry.points_mm || [], ...(geometry.holes_mm || [])] : [];
      const d = rings.length
        ? rings.map((ring) => ring.map((point, index) => `${index ? "L" : "M"}${point.join(" ")}`).join(" ") + " Z").join(" ")
        : (geometry.segments_mm || []).map((segment) => `M${segment[0].join(" ")} L${segment[1].join(" ")}`).join(" ");
      const node = svgEl("path", {d, class: `primitive primitive-${primitive.metadata?.source?.kind === "cad_bridge" ? "bridge" : primitive.style_ref}`,
        "fill-rule": "evenodd", "vector-effect": "non-scaling-stroke"});
      node.dataset.elementRef = primitive.primitive_ref;
      node.dataset.layer = primitive.layer_ref;
      node.dataset.contextOnly = "true";
      if (!state.visibleLayers.has(primitive.layer_ref)) node.classList.add("layer-hidden");
      return node;
    }
    let node;
    if (primitive.primitive_type === "polygon") {
      if (primitive.style_ref === "roof") node = renderRoofPrimitive(primitive);
      else if (primitive.style_ref === "door") node = renderDoorPrimitive(primitive);
      else if (primitive.style_ref === "window") node = renderWindowPrimitive(primitive);
      else if (primitive.style_ref === "stair") node = renderStairPrimitive(primitive);
      else if (primitive.style_ref === "wall-cut") node = renderWallPolygonPrimitive(primitive);
      else node = svgEl("polygon", {points: geometry.points_mm.map((point) => point.join(",")).join(" ")});
    } else if (primitive.primitive_type === "thick_path") {
      node = renderThickPathPrimitive(primitive);
    } else if (primitive.primitive_type === "thick_segments") {
      node = renderThickSegmentsPrimitive(primitive);
    } else if (primitive.primitive_type === "thick_arc") {
      node = renderThickArcPrimitive(primitive);
    } else if (primitive.primitive_type === "rect") {
      node = svgEl("rect", {x: geometry.x_mm, y: geometry.y_mm, width: geometry.width_mm, height: geometry.height_mm});
    } else if (primitive.primitive_type === "line") {
      node = renderLinePrimitive(primitive);
    } else if (primitive.primitive_type === "dimension") {
      node = renderDimensionPrimitive(primitive);
    } else if (primitive.primitive_type === "room") {
      node = renderRoomPrimitive(primitive);
    } else {
      node = renderTextPrimitive(primitive);
    }
    const visual = node;
    node = svgEl("g");
    node.append(visual);
    node.classList.add("primitive", `primitive-${primitive.style_ref || "line"}`);
    if (primitive.style_ref === "wall-cut") node.classList.add(`wall-material-${wallMaterialKind(primitive)}`);
    node.dataset.elementRef = primitive.primitive_ref;
    node.dataset.layer = primitive.layer_ref;
    const primitiveStoreyMode = primitive.metadata?.storey_display_mode || "red";
    node.dataset.storeyMode = primitiveStoreyMode;
    node.classList.add(`storey-mode-${primitiveStoreyMode}`);
    if (primitive.metadata?.local_draft) node.classList.add("local-draft");
    if (state.editPlacement?.sourceRefs?.includes(primitive.primitive_ref)) node.classList.add("is-edit-placement-source");
    if (!state.visibleLayers.has(primitive.layer_ref)) node.classList.add("layer-hidden");
    if (isPrimitiveSelected(primitive.primitive_ref)) {
      node.classList.add("is-selected");
      node.append(renderPrimitiveSelectionState(visual));
    }
    const transform = primitiveEditTransform(primitive);
    if (transform) node.setAttribute("transform", transform);
    node.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || state.activeTool !== "select" || state.spacePressed) return;
      if (state.editPlacement) return;
      if (primitiveStoreyMode === "gray") {
        showMessage("Dieses graue Geschoss ist nur sichtbar. Für eine bearbeitbare Referenz den Geschossstatus auf gelb stellen.");
        return;
      }
      if (event.pointerType !== "touch") event.stopPropagation();
      togglePrimitiveSelection(primitive, event.shiftKey || event.ctrlKey || event.metaKey);
      renderPlan();
      renderInspector();
      syncEditToolButtons();
    });
    if (primitive.primitive_type === "room") {
      node.classList.add("room-is-editable");
      node.addEventListener("dblclick", (event) => {
        if (projectContext.readOnly || primitiveStoreyMode === "gray") return;
        event.preventDefault();
        event.stopPropagation();
        openRoomLabelEditor(primitive);
      });
    }
    return node;
  }

  function polygonPoints(primitive) {
    const points = (primitive.geometry?.points_mm || [])
      .filter((point) => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
      .map((point) => [Number(point[0]), Number(point[1])]);
    if (points.length > 1) {
      const first = points[0];
      const last = points[points.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) points.pop();
    }
    return points;
  }

  function polygonFrame(primitive) {
    const points = polygonPoints(primitive);
    if (points.length !== 4) return null;
    let longestIndex = 0;
    let longestLength = -1;
    points.forEach((point, index) => {
      const next = points[(index + 1) % points.length];
      const length = Math.hypot(next[0] - point[0], next[1] - point[1]);
      if (length > longestLength) {
        longestLength = length;
        longestIndex = index;
      }
    });
    return {
      a: points[longestIndex],
      b: points[(longestIndex + 1) % 4],
      c: points[(longestIndex + 2) % 4],
      d: points[(longestIndex + 3) % 4],
      length: longestLength,
      points,
    };
  }

  function polygonNode(points, className) {
    return svgEl("polygon", {
      points: points.map((point) => point.join(",")).join(" "),
      class: className,
    });
  }

  function renderRoofPrimitive(primitive) {
    const group = svgEl("g", {class: "roof-plan-geometry"});
    const footprint = normalizedPolygonPoints(primitive.geometry?.points_mm);
    if (footprint.length >= 3) group.append(polygonNode(footprint, "roof-plan-footprint"));
    const calculationGeometry = primitive.metadata?.roof_calculation?.geometry || {};
    const faces = Array.isArray(calculationGeometry.faces) ? calculationGeometry.faces : [];
    faces.forEach((face, index) => {
      const points = (Array.isArray(face?.polygon_3d_mm) ? face.polygon_3d_mm : [])
        .filter((point) => Array.isArray(point) && point.length >= 2)
        .map((point) => modelPointToNorthUp([Number(point[0]) || 0, Number(point[1]) || 0]));
      if (normalizedPolygonPoints(points).length < 3) return;
      const node = polygonNode(points, `roof-plan-face roof-plan-face-${index % 2 ? "secondary" : "primary"}`);
      node.dataset.faceRef = String(face.face_ref || `face-${index + 1}`);
      group.append(node);
    });
    const ridge = Array.isArray(calculationGeometry.ridge_line_mm)
      ? calculationGeometry.ridge_line_mm.map(modelPointToNorthUp)
      : Array.isArray(primitive.geometry?.ridge_line_mm)
        ? primitive.geometry.ridge_line_mm
        : [];
    if (ridge.length >= 2) {
      group.append(svgEl("polyline", {
        points: ridge.map((point) => point.join(",")).join(" "),
        class: "roof-plan-ridge",
      }));
    }
    return group;
  }

  function interpolatePoint(start, end, ratio) {
    return [
      start[0] + (end[0] - start[0]) * ratio,
      start[1] + (end[1] - start[1]) * ratio,
    ];
  }

  function primitivePlanRepresentation(primitive) {
    const context = primitive?.metadata?.library_context || {};
    return context.plan_representation || primitive?.metadata?.plan_representation || {};
  }

  function wallMaterialKind(primitive) {
    const context = primitive?.metadata?.library_context || {};
    const descriptor = [
      primitive?.metadata?.label,
      primitive?.metadata?.material,
      context.family_ref,
      context.variant_ref,
      context.label,
      context.material,
      context.category,
      context.subcategory,
    ].filter(Boolean).join(" ").toLowerCase();
    if (/brandwand|firewall|feuerwiderstand/.test(descriptor)) return "firewall";
    if (/trockenbau|drywall|gips|ständerwand|staenderwand/.test(descriptor)) return "drywall";
    if (/dämm|daemm|insulat|zweischalig|double.wall|wdvs/.test(descriptor)) return "insulated";
    if (/beton|concrete|stahlbeton/.test(descriptor)) return "concrete";
    return "masonry";
  }

  function renderWallPolygonPrimitive(primitive) {
    const points = polygonPoints(primitive);
    if (points.length < 4) return polygonNode(points, `wall-body wall-material-${wallMaterialKind(primitive)}`);
    const [outerStart, outerEnd, innerEnd, innerStart] = points;
    const geometry = primitive.geometry || {};
    const outline = [
      `M ${outerStart[0]} ${outerStart[1]} L ${outerEnd[0]} ${outerEnd[1]}`,
      geometry.wall_join_end ? `M ${innerEnd[0]} ${innerEnd[1]}` : `L ${innerEnd[0]} ${innerEnd[1]}`,
      `L ${innerStart[0]} ${innerStart[1]}`,
      geometry.wall_join_start ? "" : `L ${outerStart[0]} ${outerStart[1]}`,
    ].filter(Boolean).join(" ");
    const group = svgEl("g", {class: "wall-body"});
    group.append(
      polygonNode(points, `wall-body-fill wall-material-${wallMaterialKind(primitive)}`),
      svgEl("path", {d: outline, class: "wall-body-outline"}),
    );
    return group;
  }

  function appendOpeningCutout(group, points, frame) {
    group.append(polygonNode(points, "opening-cutout"));
    if (!frame) return;
    group.append(
      svgEl("line", {x1: frame.a[0], y1: frame.a[1], x2: frame.d[0], y2: frame.d[1], class: "opening-jamb"}),
      svgEl("line", {x1: frame.b[0], y1: frame.b[1], x2: frame.c[0], y2: frame.c[1], class: "opening-jamb"}),
    );
  }

  function doorConfigurationStorageKey(input = state.input) {
    const documentRef = input?.document?.document_ref || projectContext.coreProjectId || projectContext.projectPublicId || "sample";
    return `vectoplan-cad:door-configurations:${documentRef}`;
  }

  function loadDoorConfigurations(input = state.input) {
    const key = doorConfigurationStorageKey(input);
    if (state.doorConfigurationStorageKey === key) return;
    let stored = {};
    try {
      stored = JSON.parse(window.localStorage.getItem(key) || "{}") || {};
    } catch (_error) {}
    state.doorConfigurationStorageKey = key;
    state.doorConfigurations = new Map(Object.entries(stored));
  }

  function persistDoorConfigurations() {
    if (!state.doorConfigurationStorageKey) return;
    try {
      window.localStorage.setItem(state.doorConfigurationStorageKey, JSON.stringify(Object.fromEntries(state.doorConfigurations)));
    } catch (_error) {}
  }

  function doorConfigurationFor(primitive) {
    const metadata = primitive?.metadata || {};
    const override = state.doorConfigurations.get(primitive?.primitive_ref) || {};
    const dimensions = metadata.library_context?.dimensions || {};
    return {
      hingeSide: override.hingeSide || metadata.door_hinge_side || "left",
      swingSide: override.swingSide || metadata.door_swing_side || "positive",
      widthMm: Number(override.widthMm) || Number(metadata.width_mm) || Number(dimensions.width_mm) || 885,
      heightMm: Number(override.heightMm) || Number(metadata.height_mm) || Number(dimensions.height_mm) || 2010,
    };
  }

  function syncDoorOptionsPanel() {
    const panel = document.getElementById("door-options");
    if (!panel) return;
    const primitive = selectedSourcePrimitive();
    const isDoor = primitive?.style_ref === "door";
    panel.hidden = !isDoor;
    if (!isDoor) return;
    const configuration = doorConfigurationFor(primitive);
    panel.querySelectorAll("[data-door-hinge]").forEach((button) => {
      const active = button.dataset.doorHinge === configuration.hingeSide;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    panel.querySelectorAll("[data-door-swing]").forEach((button) => {
      const active = button.dataset.doorSwing === configuration.swingSide;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.getElementById("door-width").value = Math.round(configuration.widthMm);
    document.getElementById("door-height").value = Math.round(configuration.heightMm);
  }

  function updateSelectedDoorConfiguration(patch) {
    const primitive = selectedSourcePrimitive();
    if (!primitive || primitive.style_ref !== "door") return;
    const before = doorConfigurationFor(primitive);
    state.doorConfigurations.set(primitive.primitive_ref, {...before, ...patch});
    persistDoorConfigurations();
    renderPlan();
    syncDoorOptionsPanel();
    showMessage("Türanschlag aktualisiert · Band- und Aufschlagseite bleiben für dieses Türelement gespeichert.");
  }

  function renderOpeningPlanLabels(group, primitive, frame, representation) {
    if (!state.planOverview || !frame) return;
    const midpoint = interpolatePoint(frame.a, frame.b, .5);
    const dimensions = primitive.metadata?.library_context?.dimensions || {};
    if (representation.show_opening_label !== false) {
      const width = Number(dimensions.width_mm) || frame.length;
      const height = Number(dimensions.height_mm) || 0;
      const label = height > 0 ? `${Math.round(width)}/${Math.round(height)}` : `${Math.round(width)}`;
      group.append(svgEl("text", {x: midpoint[0], y: midpoint[1] - 120, class: "opening-plan-label"}, label));
    }
    if (primitive.style_ref === "window" && representation.show_sill_height !== false) {
      const sill = Number(primitive.metadata?.library_context?.sill_height_mm ?? primitive.metadata?.sill_height_mm ?? 1000);
      group.append(svgEl("text", {x: midpoint[0], y: midpoint[1] + 170, class: "opening-plan-sill"}, `BRH ${Math.round(sill)}`));
    }
  }

  function configuredOpeningPrimitive(primitive, widthMm) {
    const frame = polygonFrame(primitive);
    const requested = Number(widthMm);
    if (!frame || !Number.isFinite(requested) || requested <= 0 || Math.abs(requested - frame.length) < .5) return primitive;
    const centre = interpolatePoint(frame.a, frame.b, .5);
    const unit = [(frame.b[0] - frame.a[0]) / frame.length, (frame.b[1] - frame.a[1]) / frame.length];
    const depthVectorA = [frame.d[0] - frame.a[0], frame.d[1] - frame.a[1]];
    const depthVectorB = [frame.c[0] - frame.b[0], frame.c[1] - frame.b[1]];
    const a = [centre[0] - unit[0] * requested / 2, centre[1] - unit[1] * requested / 2];
    const b = [centre[0] + unit[0] * requested / 2, centre[1] + unit[1] * requested / 2];
    return {
      ...primitive,
      geometry: { ...primitive.geometry, points_mm: [
        a,
        b,
        [b[0] + depthVectorB[0], b[1] + depthVectorB[1]],
        [a[0] + depthVectorA[0], a[1] + depthVectorA[1]],
      ]},
    };
  }

  function appendOpeningConfigurationDimension(group, frame, widthMm, heightMm) {
    if (!frame || frame.length <= 0) return;
    const normal = [-(frame.b[1] - frame.a[1]) / frame.length, (frame.b[0] - frame.a[0]) / frame.length];
    const offset = Math.max(150, Math.min(360, frame.length * .22));
    const start = [frame.a[0] + normal[0] * offset, frame.a[1] + normal[1] * offset];
    const end = [frame.b[0] + normal[0] * offset, frame.b[1] + normal[1] * offset];
    group.append(
      svgEl("line", {x1: frame.a[0], y1: frame.a[1], x2: start[0], y2: start[1], class: "opening-config-dimension"}),
      svgEl("line", {x1: frame.b[0], y1: frame.b[1], x2: end[0], y2: end[1], class: "opening-config-dimension"}),
      svgEl("line", {x1: start[0], y1: start[1], x2: end[0], y2: end[1], class: "opening-config-dimension"}),
      svgEl("text", {x: (start[0] + end[0]) / 2, y: (start[1] + end[1]) / 2 - 45, class: "opening-config-dimension-text"}, `${Math.round(widthMm)} × ${Math.round(heightMm)} mm`),
    );
  }

  function renderDoorPrimitive(primitive) {
    const group = svgEl("g");
    const configuration = doorConfigurationFor(primitive);
    const configuredPrimitive = configuredOpeningPrimitive(primitive, configuration.widthMm);
    const frame = polygonFrame(configuredPrimitive);
    const points = polygonPoints(configuredPrimitive);
    const representation = primitivePlanRepresentation(primitive);
    appendOpeningCutout(group, points, frame);
    if (!frame || frame.length <= 0) return group;
    const hingeLeft = configuration.hingeSide !== "right";
    const hinge = hingeLeft ? frame.a : frame.b;
    const closedEnd = hingeLeft ? frame.b : frame.a;
    const sideCorner = hingeLeft ? frame.d : frame.c;
    const side = [sideCorner[0] - hinge[0], sideCorner[1] - hinge[1]];
    const sideLength = Math.hypot(side[0], side[1]);
    const normal = sideLength > 1e-6
      ? [side[0] / sideLength, side[1] / sideLength]
      : [-(frame.b[1] - frame.a[1]) / frame.length, (frame.b[0] - frame.a[0]) / frame.length];
    const swingFactor = configuration.swingSide === "negative" ? -1 : 1;
    const leafEnd = [hinge[0] + normal[0] * frame.length * swingFactor, hinge[1] + normal[1] * frame.length * swingFactor];
    const closedVector = [closedEnd[0] - hinge[0], closedEnd[1] - hinge[1]];
    const leafVector = [leafEnd[0] - hinge[0], leafEnd[1] - hinge[1]];
    const sweepFlag = closedVector[0] * leafVector[1] - closedVector[1] * leafVector[0] >= 0 ? 1 : 0;
    group.append(svgEl("line", {x1: hinge[0], y1: hinge[1], x2: leafEnd[0], y2: leafEnd[1], class: "door-leaf"}));
    if (representation.show_swing !== false) group.append(svgEl("path", {d: `M ${closedEnd[0]} ${closedEnd[1]} A ${frame.length} ${frame.length} 0 0 ${sweepFlag} ${leafEnd[0]} ${leafEnd[1]}`, class: "door-swing"}));
    group.append(svgEl("circle", {cx: hinge[0], cy: hinge[1], r: Math.max(8, Math.min(18, frame.length * 0.012)), class: "door-hinge"}));
    renderOpeningPlanLabels(group, primitive, frame, representation);
    if (state.selectedPrimitive?.primitive_ref === primitive.primitive_ref) {
      appendOpeningConfigurationDimension(group, frame, configuration.widthMm, configuration.heightMm);
    }
    return group;
  }

  function renderWindowPrimitive(primitive) {
    const group = svgEl("g");
    const frame = polygonFrame(primitive);
    const points = polygonPoints(primitive);
    const representation = primitivePlanRepresentation(primitive);
    appendOpeningCutout(group, points, frame);
    if (!frame) return group;
    const centreStart = interpolatePoint(frame.a, frame.d, 0.5);
    const centreEnd = interpolatePoint(frame.b, frame.c, 0.5);
    const side = [frame.d[0] - frame.a[0], frame.d[1] - frame.a[1]];
    const count = Math.max(1, Math.min(5, Number(representation.frame_line_count) || 2));
    const offsets = Array.from({length: count}, (_entry, index) => count === 1 ? 0 : -.28 + .56 * index / (count - 1));
    const lines = offsets.map((offset) => ({
      start: [centreStart[0] + side[0] * offset, centreStart[1] + side[1] * offset],
      end: [centreEnd[0] + side[0] * offset, centreEnd[1] + side[1] * offset],
    }));
    lines.forEach(({start, end}) => group.append(svgEl("line", {
      x1: start[0], y1: start[1], x2: end[0], y2: end[1], class: "window-glazing",
    })));
    const leafCount = Math.max(1, Math.min(4, Number(representation.leaf_count) || (frame.length >= 1400 ? 2 : 1)));
    for (let index = 1; index < leafCount; index += 1) {
      const ratio = index / leafCount;
      const outside = interpolatePoint(frame.a, frame.b, ratio);
      const inside = interpolatePoint(frame.d, frame.c, ratio);
      group.append(svgEl("line", {x1: outside[0], y1: outside[1], x2: inside[0], y2: inside[1], class: "window-mullion"}));
    }
    renderOpeningPlanLabels(group, primitive, frame, representation);
    return group;
  }

  function renderStairPrimitive(primitive) {
    const group = svgEl("g");
    const frame = polygonFrame(primitive);
    const points = polygonPoints(primitive);
    const configuration = primitive.metadata?.stair_parameters || {};
    const treadCount = Math.max(3, Math.min(40, Number(configuration.tread_count) || 15));
    group.append(polygonNode(points, "architectural-symbol-base"));
    if (!frame) return group;
    for (let index = 1; index < treadCount; index += 1) {
      const ratio = index / treadCount;
      const start = interpolatePoint(frame.a, frame.b, ratio);
      const end = interpolatePoint(frame.d, frame.c, ratio);
      group.append(svgEl("line", {x1: start[0], y1: start[1], x2: end[0], y2: end[1], class: "stair-tread"}));
    }
    const startA = interpolatePoint(frame.a, frame.b, 0.16);
    const startB = interpolatePoint(frame.d, frame.c, 0.16);
    const endA = interpolatePoint(frame.a, frame.b, 0.84);
    const endB = interpolatePoint(frame.d, frame.c, 0.84);
    let arrowStart = interpolatePoint(startA, startB, 0.5);
    let arrowEnd = interpolatePoint(endA, endB, 0.5);
    const reverse = configuration.direction === "down"
      || (["top", "right"].includes(configuration.start_side) && !["top", "right"].includes(configuration.end_side));
    if (reverse) [arrowStart, arrowEnd] = [arrowEnd, arrowStart];
    const arrowLength = Math.hypot(arrowEnd[0] - arrowStart[0], arrowEnd[1] - arrowStart[1]) || 1;
    const ux = (arrowEnd[0] - arrowStart[0]) / arrowLength;
    const uy = (arrowEnd[1] - arrowStart[1]) / arrowLength;
    const arrowSize = Math.max(80, Math.min(260, frame.length * 0.08));
    group.append(
      svgEl("line", {x1: arrowStart[0], y1: arrowStart[1], x2: arrowEnd[0], y2: arrowEnd[1], class: "stair-direction"}),
      polygonNode([
        arrowEnd,
        [arrowEnd[0] - ux * arrowSize - uy * arrowSize * 0.55, arrowEnd[1] - uy * arrowSize + ux * arrowSize * 0.55],
        [arrowEnd[0] - ux * arrowSize + uy * arrowSize * 0.55, arrowEnd[1] - uy * arrowSize - ux * arrowSize * 0.55],
      ], "stair-arrow"),
    );
    return group;
  }

  function renderRoomPrimitive(primitive) {
    const geometry = primitive.geometry || {};
    const group = svgEl("g");
    const representation = primitivePlanRepresentation(primitive);
    group.classList.add(`room-fill-${representation.room_fill_mode || "zone"}`);
    const polygon = normalizedPolygonPoints(geometry.points_mm);
    let labelPoint;
    if (polygon.length >= 3) {
      group.append(polygonNode(polygon, "room-fill"));
      labelPoint = Array.isArray(geometry.label_point_mm)
        ? geometry.label_point_mm
        : polygonAreaAndCentroid(polygon).centroid;
    } else {
      const x = Number(geometry.x_mm) || 0;
      const y = Number(geometry.y_mm) || 0;
      const width = Number(geometry.width_mm) || 1;
      const depth = Number(geometry.depth_mm) || 1;
      group.append(svgEl("rect", {x, y, width, height: depth, class: "room-fill"}));
      labelPoint = [x + width / 2, y + depth / 2];
    }
    const lines = String(primitive.text || primitive.metadata?.label || "Raum").split("\n");
    if (representation.room_stamp_show_name !== false) group.append(svgEl("text", {
      x: labelPoint[0], y: labelPoint[1] - 95, class: "room-label room-label-editable",
      title: "Doppelklick zum Umbenennen",
    }, lines[0] || "Raum"));
    if (representation.room_stamp_show_area !== false) group.append(svgEl("text", {x: labelPoint[0], y: labelPoint[1] + 105, class: "room-area"}, lines[1] || `${Number(geometry.area_m2 || 0).toFixed(2)} m²`));
    if (representation.room_stamp_show_floor_finish && state.planOverview) group.append(svgEl("text", {
      x: labelPoint[0], y: labelPoint[1] + 285, class: "room-finish",
    }, String(primitive.metadata?.floor_finish || "Bodenaufbau n. Bemusterung")));
    return group;
  }

  function semanticStrokePair(thickness) {
    const border = Math.max(8, thickness * 0.012);
    return {
      group: svgEl("g"),
      outlineWidth: thickness + border * 2,
      fillWidth: thickness,
    };
  }

  function semanticStrokeNode(name, attrs, className, width, linecap = "square", linejoin = "miter") {
    return svgEl(name, {
      ...attrs,
      class: className,
      "stroke-width": width,
      "stroke-linejoin": linejoin,
      "stroke-linecap": linecap,
      "stroke-miterlimit": 4,
      fill: "none",
    });
  }

  function renderThickPathPrimitive(primitive) {
    const geometry = primitive.geometry;
    const thickness = Number(geometry.thickness_mm) || 1;
    const points = (geometry.path_mm || []).map((point) => point.join(",")).join(" ");
    const pair = semanticStrokePair(thickness);
    pair.group.append(
      semanticStrokeNode("polyline", {points}, "semantic-outline", pair.outlineWidth),
      semanticStrokeNode("polyline", {points}, "semantic-fill", pair.fillWidth),
    );
    return pair.group;
  }

  function renderThickSegmentsPrimitive(primitive) {
    const geometry = primitive.geometry;
    const thickness = Number(geometry.thickness_mm) || 1;
    const pair = semanticStrokePair(thickness);
    const outlines = svgEl("g");
    const fills = svgEl("g");
    const paths = (geometry.paths_mm?.length ? geometry.paths_mm : deriveNetworkPaths(geometry.segments_mm || []))
      .slice()
      .sort((left, right) => networkPathLength(left) - networkPathLength(right));
    paths.forEach((path) => {
      const attrs = {points: path.map((point) => point.join(",")).join(" ")};
      outlines.append(semanticStrokeNode("polyline", attrs, "semantic-outline", pair.outlineWidth));
      fills.append(semanticStrokeNode("polyline", attrs, "semantic-fill", pair.fillWidth));
    });
    pair.group.append(outlines, fills);
    return pair.group;
  }

  function networkPathLength(path) {
    return path.slice(1).reduce((total, point, index) => {
      const previous = path[index];
      return total + Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    }, 0);
  }

  function deriveNetworkPaths(segments) {
    const pointByKey = new Map();
    const neighbors = new Map();
    const pointKey = (point) => `${point[0]}:${point[1]}`;
    const edgeKey = (first, second) => [first, second].sort().join("|");
    segments.forEach(([start, end]) => {
      const startKey = pointKey(start);
      const endKey = pointKey(end);
      pointByKey.set(startKey, start);
      pointByKey.set(endKey, end);
      if (!neighbors.has(startKey)) neighbors.set(startKey, new Set());
      if (!neighbors.has(endKey)) neighbors.set(endKey, new Set());
      neighbors.get(startKey).add(endKey);
      neighbors.get(endKey).add(startKey);
    });
    const continuations = new Map();
    neighbors.forEach((neighborSet, nodeKey) => {
      const node = pointByKey.get(nodeKey);
      const remaining = new Set(neighborSet);
      const paired = new Map();
      while (remaining.size >= 2) {
        const candidates = [];
        const values = [...remaining].sort();
        values.forEach((firstKey, firstIndex) => {
          const first = pointByKey.get(firstKey);
          const firstLength = Math.hypot(first[0] - node[0], first[1] - node[1]) || 1;
          values.slice(firstIndex + 1).forEach((secondKey) => {
            const second = pointByKey.get(secondKey);
            const secondLength = Math.hypot(second[0] - node[0], second[1] - node[1]) || 1;
            const dot = ((first[0] - node[0]) * (second[0] - node[0])
              + (first[1] - node[1]) * (second[1] - node[1])) / (firstLength * secondLength);
            candidates.push({dot, firstKey, secondKey});
          });
        });
        candidates.sort((left, right) => left.dot - right.dot
          || left.firstKey.localeCompare(right.firstKey)
          || left.secondKey.localeCompare(right.secondKey));
        const best = candidates[0];
        if (!best) break;
        paired.set(best.firstKey, best.secondKey);
        paired.set(best.secondKey, best.firstKey);
        remaining.delete(best.firstKey);
        remaining.delete(best.secondKey);
      }
      continuations.set(nodeKey, paired);
    });

    const used = new Set();
    const trace = (startKey, followingKey) => {
      const path = [pointByKey.get(startKey)];
      let previousKey = startKey;
      let currentKey = followingKey;
      while (!used.has(edgeKey(previousKey, currentKey))) {
        used.add(edgeKey(previousKey, currentKey));
        path.push(pointByKey.get(currentKey));
        const nextKey = continuations.get(currentKey)?.get(previousKey);
        if (!nextKey || used.has(edgeKey(currentKey, nextKey))) break;
        previousKey = currentKey;
        currentKey = nextKey;
      }
      return path;
    };
    const paths = [];
    const starts = [];
    neighbors.forEach((neighborSet, nodeKey) => {
      neighborSet.forEach((neighborKey) => {
        if (!continuations.get(nodeKey)?.has(neighborKey)) starts.push([nodeKey, neighborKey]);
      });
    });
    starts.sort((left, right) => left.join("|").localeCompare(right.join("|"))).forEach(([startKey, followingKey]) => {
      if (!used.has(edgeKey(startKey, followingKey))) paths.push(trace(startKey, followingKey));
    });
    segments.forEach(([start, end]) => {
      const startKey = pointKey(start);
      const endKey = pointKey(end);
      if (!used.has(edgeKey(startKey, endKey))) paths.push(trace(startKey, endKey));
    });
    return paths;
  }

  function arcPath(geometry) {
    const [cx, cy] = geometry.center_mm;
    const radius = Number(geometry.radius_mm) || 1;
    const start = Number(geometry.start_angle_deg) || 0;
    const sweep = Number(geometry.sweep_angle_deg) || 0;
    if (Math.abs(sweep) >= 359.999) {
      return `M ${cx + radius} ${cy} A ${radius} ${radius} 0 1 1 ${cx - radius} ${cy} A ${radius} ${radius} 0 1 1 ${cx + radius} ${cy}`;
    }
    const radians = (start * Math.PI) / 180;
    const endRadians = ((start + sweep) * Math.PI) / 180;
    const startPoint = [cx + Math.cos(radians) * radius, cy + Math.sin(radians) * radius];
    const endPoint = [cx + Math.cos(endRadians) * radius, cy + Math.sin(endRadians) * radius];
    const largeArc = Math.abs(sweep) > 180 ? 1 : 0;
    const sweepFlag = sweep >= 0 ? 1 : 0;
    return `M ${startPoint[0]} ${startPoint[1]} A ${radius} ${radius} 0 ${largeArc} ${sweepFlag} ${endPoint[0]} ${endPoint[1]}`;
  }

  function renderThickArcPrimitive(primitive) {
    const geometry = primitive.geometry;
    const thickness = Number(geometry.thickness_mm) || 1;
    const pair = semanticStrokePair(thickness);
    const d = arcPath(geometry);
    pair.group.append(
      semanticStrokeNode("path", {d}, "semantic-outline", pair.outlineWidth),
      semanticStrokeNode("path", {d}, "semantic-fill", pair.fillWidth),
    );
    return pair.group;
  }

  function renderLinePrimitive(primitive) {
    const geometry = primitive.geometry;
    const line = svgEl("line", {
      x1: geometry.start_mm[0], y1: geometry.start_mm[1],
      x2: geometry.end_mm[0], y2: geometry.end_mm[1],
    });
    if (!primitive.text) return line;
    const group = svgEl("g");
    group.append(line);
    group.append(svgEl("circle", {cx: geometry.start_mm[0], cy: geometry.start_mm[1], r: 90, fill: "#fff"}));
    group.append(svgEl("circle", {cx: geometry.end_mm[0], cy: geometry.end_mm[1], r: 90, fill: "#fff"}));
    group.append(svgEl("text", {x: geometry.start_mm[0], y: geometry.start_mm[1] - 130, class: "dimension-text"}, primitive.text));
    group.append(svgEl("text", {x: geometry.end_mm[0], y: geometry.end_mm[1] - 130, class: "dimension-text"}, primitive.text));
    return group;
  }

  function renderTextPrimitive(primitive) {
    const geometry = primitive.geometry;
    const node = svgEl("text", {x: geometry.x_mm, y: geometry.y_mm});
    String(primitive.text || primitive.metadata?.label || primitive.primitive_ref).split("\n").forEach((line, index) => {
      node.append(svgEl("tspan", {x: geometry.x_mm, dy: index === 0 ? 0 : "1.25em"}, line));
    });
    return node;
  }

  function renderDimensionPrimitive(primitive) {
    const geometry = primitive.geometry;
    const [x1, y1] = geometry.start_mm;
    const [x2, y2] = geometry.end_mm;
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = (-(y2 - y1) / length) * 105;
    const ny = ((x2 - x1) / length) * 105;
    const group = svgEl("g");
    group.append(svgEl("line", {x1, y1, x2, y2}));
    group.append(svgEl("line", {x1: x1 - nx, y1: y1 - ny, x2: x1 + nx, y2: y1 + ny}));
    group.append(svgEl("line", {x1: x2 - nx, y1: y2 - ny, x2: x2 + nx, y2: y2 + ny}));
    group.append(svgEl("text", {
      x: (x1 + x2) / 2 + nx * 1.35,
      y: (y1 + y2) / 2 + ny * 1.35,
      class: "dimension-text",
    }, primitive.text || `${length.toFixed(0)} mm`));
    return group;
  }

  function measurementLengthParts(lengthMm) {
    const roundedMillimetres = Math.max(0, Math.round((Number(lengthMm) || 0) / 5) * 5);
    const wholeMetres = Math.floor(roundedMillimetres / 1000);
    const millimetres = String(roundedMillimetres % 1000).padStart(3, "0");
    const complete = `${wholeMetres},${millimetres}`;
    return {
      roundedMillimetres,
      base: complete.slice(0, -1),
      raised: complete.slice(-1),
      full: `${complete} m`,
    };
  }

  function measurementLengthLabel(lengthMm) {
    return measurementLengthParts(lengthMm).full;
  }

  function measurementLengthText(x, y, lengthMm) {
    const parts = measurementLengthParts(lengthMm);
    const text = svgEl("text", {x, y, class: "measurement-result-text", "aria-label": parts.full});
    text.append(document.createTextNode(parts.base));
    text.append(svgEl("tspan", {class: "measurement-last-digit", "baseline-shift": "super"}, parts.raised));
    text.append(document.createTextNode(" m"));
    return text;
  }

  function renderMeasurementResults() {
    if (!state.measurementResults.length) return;
    state.measurementResults.forEach((measurement) => {
      const group = svgEl("g", {class: "measurement-result-overlay", "data-measurement-id": measurement.id});
      if (measurement.kind === "area") {
        const points = normalizedPolygonPoints(measurement.points);
        if (points.length < 3) return;
        const calculation = polygonAreaAndCentroid(points);
        group.append(
          svgEl("polygon", {points: points.map((point) => point.join(",")).join(" "), class: "measurement-result-area"}),
          svgEl("text", {x: calculation.centroid[0], y: calculation.centroid[1], class: "measurement-result-text"}, `${(calculation.areaMm2 / 1_000_000).toFixed(2)} m²`),
        );
      } else {
        const [x1, y1] = measurement.start;
        const [x2, y2] = measurement.end;
        const length = Math.hypot(x2 - x1, y2 - y1) || 1;
        const pixel = state.camera.width / Math.max(svg.clientWidth, 1);
        const tick = Math.max(80, pixel * 7);
        const nx = -(y2 - y1) / length * tick;
        const ny = (x2 - x1) / length * tick;
        group.append(
          svgEl("line", {x1, y1, x2, y2, class: "measurement-result-line"}),
          svgEl("line", {x1: x1 - nx, y1: y1 - ny, x2: x1 + nx, y2: y1 + ny, class: "measurement-result-tick"}),
          svgEl("line", {x1: x2 - nx, y1: y2 - ny, x2: x2 + nx, y2: y2 + ny, class: "measurement-result-tick"}),
          measurementLengthText(
            (x1 + x2) / 2 + nx * 1.45,
            (y1 + y2) / 2 + ny * 1.45,
            length,
          ),
        );
      }
      interactionLayer().append(group);
    });
  }

  function rememberLengthMeasurement(start, end) {
    state.measurementResults = [{
      id: `measure_${++state.measurementSequence}`,
      kind: "length",
      start: [...start],
      end: [...end],
    }];
  }

  function completeLengthMeasurement(start, end) {
    rememberLengthMeasurement(start, end);
    publishMeasurementToWorldEdit({
      geometry: {
        start_mm: northUpPointToModel(start),
        end_mm: northUpPointToModel(end),
      },
      parameters: activeStoreyParameters(),
    });
    cancelDrawing(false);
    renderPlan();
  }

  function rememberAreaMeasurement(points) {
    const normalized = normalizedPolygonPoints(points);
    if (normalized.length < 3 || polygonAreaAndCentroid(normalized).areaMm2 < 1) return false;
    state.measurementResults = [{
      id: `measure_${++state.measurementSequence}`,
      kind: "area",
      points: normalized.map((point) => [...point]),
    }];
    publishAreaMeasurementToWorldEdit(normalized);
    return true;
  }

  function clearMeasurementResults(render = false) {
    const hadMeasurements = state.measurementResults.length > 0;
    state.measurementResults = [];
    state.measurementDraftPoints = [];
    if (render && hadMeasurements) renderPlan();
    return hadMeasurements;
  }

  function activeWallThicknessMm() {
    const dimensions = state.selectedLibraryVariant?.dimensions || state.selectedLibraryItem?.dimensions || {};
    return Number(dimensions.thickness_mm)
      || Number(dimensions.depth_mm)
      || Number(document.getElementById("wall-thickness")?.value)
      || 240;
  }

  function wallEdgeGeometry(start, end, thickness) {
    const deltaX = end[0] - start[0];
    const deltaY = end[1] - start[1];
    const length = Math.hypot(deltaX, deltaY);
    if (length <= 0) return null;
    // Die gezeichnete Bezugslinie ist die tatsächliche Außenkante. Deshalb
    // enden Körper und Linie exakt an denselben Eckpunkten. Die anschließende
    // Szenen-Automation verschneidet die inneren Kanten eines Wandzugs.
    const wallThickness = Math.max(1, thickness);
    const normal = [-deltaY / length * wallThickness, deltaX / length * wallThickness];
    return {
      referenceStart: [...start],
      referenceEnd: [...end],
      centreStart: [start[0] + normal[0] / 2, start[1] + normal[1] / 2],
      centreEnd: [end[0] + normal[0] / 2, end[1] + normal[1] / 2],
      bodyPoints: [
        [...start],
        [...end],
        [end[0] + normal[0], end[1] + normal[1]],
        [start[0] + normal[0], start[1] + normal[1]],
      ],
      referenceRole: "outer-edge",
    };
  }

  function appendWallPreview(group, start, end, thickness, pending = false) {
    const edge = wallEdgeGeometry(start, end, thickness);
    if (edge) {
      group.append(svgEl("polygon", {
        points: edge.bodyPoints.map((point) => point.join(",")).join(" "),
        class: pending ? "draft-wall-preview pending-draw-preview" : "draft-wall-preview",
      }));
      group.append(svgEl("line", {
        x1: start[0], y1: start[1], x2: end[0], y2: end[1],
        class: pending ? "draft-wall-reference pending-draw-preview" : "draft-wall-reference",
        "data-reference-role": edge.referenceRole,
      }));
    }
  }

  function renderPendingDrawSegments() {
    state.pendingDrawSegments.forEach((segment) => {
      if (segment.sheetRef !== state.activeSheetRef) return;
      const group = svgEl("g", {"data-pending-command": segment.id});
      if (segment.tool === "wall") appendWallPreview(group, segment.start, segment.end, segment.thicknessMm, true);
      else group.append(svgEl("line", {
        x1: segment.start[0], y1: segment.start[1], x2: segment.end[0], y2: segment.end[1],
        class: "draft-preview pending-draw-preview",
      }));
      interactionLayer().append(group);
    });
  }

  function renderDraft() {
    if (state.activeTool === "opening") {
      const host = state.openingHostPreview;
      const placement = openingPlacement(host, state.openingPlacementConfiguration);
      if (!host || !placement) return;
      const configuration = state.openingPlacementConfiguration;
      const primitive = {
        primitive_type: "polygon",
        style_ref: quickToolKindForItem(state.selectedLibraryItem) === "window" ? "window" : "door",
        geometry: {points_mm: placement.points},
        metadata: {
          door_hinge_side: configuration.hingeSide,
          door_swing_side: configuration.swingSide,
          sill_height_mm: configuration.sillHeightMm,
          window_operation: configuration.operation,
          library_context: {dimensions: {width_mm: configuration.widthMm, height_mm: configuration.heightMm, sill_height_mm: configuration.sillHeightMm}},
        },
      };
      const group = svgEl("g", {class: "opening-host-preview", "data-host-wall-ref": host.primitiveRef});
      group.append(primitive.style_ref === "window" ? renderWindowPrimitive(primitive) : renderDoorPrimitive(primitive));
      appendOpeningConfigurationDimension(group, polygonFrame(primitive), configuration.widthMm, configuration.heightMm);
      interactionLayer().append(group);
      return;
    }
    if (!state.drawStart || !state.drawCurrent || state.drawStart.sheetRef !== state.activeSheetRef) return;
    const start = state.drawStart.model;
    const end = state.drawCurrent.model;
    const group = svgEl("g");
    const closedRoofDraft = state.activeTool === "roof" && state.roofDraftClosed;
    const areaMeasurement = state.activeTool === "dimension" && state.measurementMode === "area";
    if (areaMeasurement) {
      const closed = state.measurementDraftPoints.length >= 3 && state.snapTarget?.kind === "area-close";
      const points = closed ? [...state.measurementDraftPoints] : [...state.measurementDraftPoints, end];
      if (points.length >= 3) {
        const calculation = polygonAreaAndCentroid(points);
        group.append(
          svgEl("polygon", {points: points.map((point) => point.join(",")).join(" "), class: "measurement-area-draft"}),
          svgEl("text", {x: calculation.centroid[0], y: calculation.centroid[1], class: "measurement-result-text"}, `${(calculation.areaMm2 / 1_000_000).toFixed(2)} m²`),
        );
      }
      if (points.length >= 2) group.append(svgEl("polyline", {
        points: points.map((point) => point.join(",")).join(" "), class: "room-draft-boundary",
      }));
      state.measurementDraftPoints.forEach((point, index) => group.append(svgEl("circle", {
        cx: point[0], cy: point[1], r: state.camera.width / Math.max(svg.clientWidth, 1) * (index === 0 ? 5.2 : 3.2),
        class: `draft-preview-point${index === 0 ? " room-start-point" : ""}${index === 0 && state.snapTarget?.kind === "area-close" ? " is-close-target" : ""}`,
      })));
    } else if (["room", "roof"].includes(state.activeTool)) {
      const isRoof = state.activeTool === "roof";
      const isStair = !isRoof && quickToolKindForItem(state.selectedLibraryItem) === "stair";
      const draftPoints = isRoof ? state.roofDraftPoints : state.roomDraftPoints;
      const closedAreaDraft = closedRoofDraft || (isStair && Boolean(state.pendingStairDraft));
      const points = closedAreaDraft ? [...draftPoints] : [...draftPoints, end];
      if (points.length >= 3) {
        group.append(polygonNode(points, isRoof ? "roof-draft-fill" : isStair ? "stair-draft-fill" : "room-draft-fill"));
        const calculation = polygonAreaAndCentroid(points);
        group.append(svgEl("text", {
          x: calculation.centroid[0], y: calculation.centroid[1], class: isRoof ? "roof-draft-area" : isStair ? "stair-draft-area" : "room-draft-area",
        }, `${isRoof ? "Dach · " : isStair ? "Treppe · " : ""}${(calculation.areaMm2 / 1_000_000).toFixed(2)} m²`));
        if (isStair && state.pendingStairDraft) {
          const pixel = state.camera.width / Math.max(svg.clientWidth, 1);
          const gear = svgEl("g", {class: "stair-settings-target", role: "button", tabindex: "0", "aria-label": "Treppeneinstellungen öffnen"});
          gear.append(
            svgEl("circle", {cx: calculation.centroid[0], cy: calculation.centroid[1] + pixel * 30, r: pixel * 13, class: "stair-settings-gear"}),
            svgEl("text", {x: calculation.centroid[0], y: calculation.centroid[1] + pixel * 30, class: "stair-settings-gear-text"}, "⚙"),
          );
          gear.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            event.stopPropagation();
            document.getElementById("stair-options").hidden = false;
          });
          group.append(gear);
        }
      }
      if (points.length >= 2) group.append(svgEl("polyline", {
        points: (closedAreaDraft ? [...points, points[0]] : points).map((point) => point.join(",")).join(" "), class: isRoof ? "roof-draft-boundary" : "room-draft-boundary",
      }));
      draftPoints.forEach((point, index) => group.append(svgEl("circle", {
        cx: point[0], cy: point[1], r: state.camera.width / Math.max(svg.clientWidth, 1) * (index === 0 ? 5.2 : 3.2),
        class: `draft-preview-point${index === 0 ? ` ${isRoof ? "roof-start-point" : "room-start-point"}` : ""}${index === 0 && state.snapTarget?.kind === "area-close" ? " is-close-target" : ""}`,
      })));
    } else if (state.activeTool === "selection") {
      const x = Math.min(start[0], end[0]);
      const y = Math.min(start[1], end[1]);
      group.append(svgEl("rect", {
        x, y,
        width: Math.abs(end[0] - start[0]),
        height: Math.abs(end[1] - start[1]),
        class: "selection-preview",
      }));
    } else if (state.activeTool === "wall") {
      appendWallPreview(group, start, end, activeWallThicknessMm());
    } else {
      group.append(svgEl("line", {x1: start[0], y1: start[1], x2: end[0], y2: end[1], class: "draft-preview"}));
    }
    const draftPointRadius = state.camera.width / Math.max(svg.clientWidth, 1) * 3.2;
    if (!["room", "roof"].includes(state.activeTool) && !areaMeasurement) group.append(svgEl("circle", {cx: start[0], cy: start[1], r: draftPointRadius, class: "draft-preview-point"}));
    if (!closedRoofDraft && !(state.pendingStairDraft && state.activeTool === "room")) group.append(svgEl("circle", {cx: end[0], cy: end[1], r: draftPointRadius, class: "draft-preview-point"}));
    interactionLayer().append(group);
  }

  function renderCrosshair() {
    if (!state.cursorPoint || !state.camera || state.pan || state.pinch || svg.classList.contains("is-crosshair-hidden")) return;
    const {x, y} = state.cursorPoint;
    const camera = state.camera;
    const pixel = camera.width / Math.max(svg.clientWidth, 1);
    const group = svgEl("g", {class: "cad-crosshair"});
    group.append(
      svgEl("line", {x1: camera.x, y1: y, x2: camera.x + camera.width, y2: y, class: "cad-crosshair-horizontal"}),
      svgEl("line", {x1: x, y1: camera.y, x2: x, y2: camera.y + camera.height, class: "cad-crosshair-vertical"}),
      svgEl("circle", {cx: x, cy: y, r: Math.max(2, pixel * (state.snapTarget ? 3.2 : 4.2)), class: `cad-crosshair-center${state.snapTarget ? " is-snapped" : ""}`}),
    );
    interactionLayer().append(group);
  }

  function renderPointTrackingGuides() {
    if (!state.drawStart || !state.camera || (!state.pointTrackingAnchors.length && !state.alignmentGuide)) return;
    const camera = state.camera;
    const pixel = camera.width / Math.max(svg.clientWidth, 1);
    const markerRadius = Math.max(3, pixel * 3.7);
    const group = svgEl("g", {class: "cad-point-tracking", "aria-hidden": "true"});
    const guide = state.alignmentGuide;
    if (guide?.xAnchor) {
      group.append(svgEl("line", {
        x1: guide.xAnchor[0], y1: camera.y,
        x2: guide.xAnchor[0], y2: camera.y + camera.height,
        class: "cad-tracking-guide cad-tracking-guide--vertical",
      }));
    }
    if (guide?.yAnchor) {
      group.append(svgEl("line", {
        x1: camera.x, y1: guide.yAnchor[1],
        x2: camera.x + camera.width, y2: guide.yAnchor[1],
        class: "cad-tracking-guide cad-tracking-guide--horizontal",
      }));
    }
    state.pointTrackingAnchors.forEach((point) => group.append(svgEl("circle", {
      cx: point[0], cy: point[1], r: markerRadius, class: "cad-tracking-anchor",
    })));
    interactionLayer().append(group);
  }

  function coordinateNumber(id) {
    const raw = String(document.getElementById(id)?.value || "").trim().replace(",", ".");
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function updateCoordinateTarget() {
    const reference = state.coordinateInput.reference
      || state.drawStart?.model
      || (state.cursorPoint ? [state.cursorPoint.x, state.cursorPoint.y] : null);
    if (!reference) {
      state.coordinateInput.target = null;
      return null;
    }
    const dxMm = coordinateNumber("coordinate-x") * 1000;
    const dyMm = coordinateNumber("coordinate-y") * 1000;
    const dzMm = coordinateNumber("coordinate-z") * 1000;
    state.coordinateInput.reference = [...reference];
    state.coordinateInput.target = [reference[0] + dxMm, reference[1] - dyMm];
    state.coordinateInput.elevationMm = dzMm;
    schedulePlanRender();
    return state.coordinateInput.target;
  }

  function resetCoordinateInput(render = true) {
    document.querySelectorAll("[data-coordinate-axis]").forEach((input) => { input.value = ""; });
    state.coordinateInput = {reference: null, target: null, elevationMm: 0, locked: false};
    if (render) schedulePlanRender();
  }

  function trackCoordinateReference(point) {
    if (!point || state.coordinateInput.locked) return;
    const hasValue = [...document.querySelectorAll("[data-coordinate-axis]")]
      .some((input) => String(input.value || "").trim() !== "");
    if (hasValue) return;
    state.coordinateInput.reference = [Number(point[0]), Number(point[1])];
    state.coordinateInput.target = null;
  }

  function renderCoordinatePreview() {
    const reference = state.coordinateInput.reference;
    const target = state.coordinateInput.target;
    if (!reference || !target || !state.camera) return;
    const pixel = state.camera.width / Math.max(svg.clientWidth, 1);
    const radius = Math.max(4, pixel * 4.2);
    const group = svgEl("g", {class: "coordinate-preview"});
    group.append(
      svgEl("line", {x1: reference[0], y1: reference[1], x2: target[0], y2: target[1], class: "coordinate-preview-line"}),
      svgEl("circle", {cx: reference[0], cy: reference[1], r: radius, class: "coordinate-preview-reference"}),
      svgEl("circle", {cx: target[0], cy: target[1], r: radius, class: "coordinate-preview-target"}),
      svgEl("text", {
        x: (reference[0] + target[0]) / 2,
        y: (reference[1] + target[1]) / 2 - pixel * 12,
        class: "coordinate-preview-text",
      }, `ΔX ${coordinateNumber("coordinate-x").toFixed(3)} m · ΔY ${coordinateNumber("coordinate-y").toFixed(3)} m · Z ${coordinateNumber("coordinate-z").toFixed(3)} m`),
    );
    interactionLayer().append(group);
  }

  function startDrawingAtCoordinate(target) {
    const viewport = currentViewport();
    if (!viewport || !target) return false;
    state.cursorPoint = {x: target[0], y: target[1]};
    state.lastPointerModel = state.cursorPoint;
    state.snapTarget = {point: [...target], kind: "coordinate-input"};
    if (["select", "parcel-grid"].includes(state.activeTool)) {
      renderPlan();
      return true;
    }
    if (state.activeTool === "opening") {
      const host = wallHostCandidate({x: target[0], y: target[1]});
      if (!host) return false;
      state.openingHostPreview = host;
      beginOpeningPlacement(host);
      return true;
    }
    const measurementArea = state.activeTool === "dimension" && state.measurementMode === "area";
    if (["room", "roof"].includes(state.activeTool) || measurementArea) {
      const points = state.activeTool === "roof"
        ? state.roofDraftPoints
        : measurementArea ? state.measurementDraftPoints : state.roomDraftPoints;
      points.push([...target]);
      state.drawStart = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model: [...target]};
      state.drawStart.coordinateElevationMm = state.coordinateInput.elevationMm;
      state.drawCurrent = {model: [...target]};
      state.drawPointerRaw = null;
      renderPlan();
      return true;
    }
    if (!state.drawStart) {
      resetPointTracking(false);
      state.drawSessionId += 1;
      state.drawStart = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model: [...target]};
      if (state.activeTool === "wall") {
        state.wallChainStart = [...target];
        state.wallChainSegmentCount = 0;
      }
      state.drawStart.coordinateElevationMm = state.coordinateInput.elevationMm;
      state.drawCurrent = {model: [...target]};
      state.drawPointerRaw = null;
      renderPlan();
      return true;
    }
    const start = state.drawStart;
    const tool = state.activeTool;
    if (Math.hypot(target[0] - start.model[0], target[1] - start.model[1]) < .5) return false;
    if (tool === "wall") {
      const closesWallChain = state.wallChainSegmentCount >= 2 && state.wallChainStart
        && Math.hypot(target[0] - state.wallChainStart[0], target[1] - state.wallChainStart[1]) < 0.5;
      if (closesWallChain) {
        state.drawStart = null;
        state.drawCurrent = null;
        state.drawPointerRaw = null;
        state.wallChainStart = null;
        state.wallChainSegmentCount = 0;
        resetPointTracking(false);
      } else {
        state.drawStart = {sheetRef: start.sheetRef, viewportRef: start.viewportRef, model: [...target], coordinateElevationMm: start.coordinateElevationMm};
        state.drawCurrent = {model: [...target]};
        state.drawPointerRaw = null;
        state.wallChainSegmentCount += 1;
      }
    } else {
      if (tool === "dimension" && state.measurementMode === "length") {
        completeLengthMeasurement(start.model, target);
        return true;
      }
      cancelDrawing(false);
    }
    enqueueDrawCommand(start, target, {
      tool,
      continuousWall: tool === "wall",
      drawSessionId: state.drawSessionId,
      coordinateElevationMm: start.coordinateElevationMm ?? state.coordinateInput.elevationMm,
      libraryItem: cloneValue(state.selectedLibraryItem),
      libraryVariant: cloneValue(state.selectedLibraryVariant),
      storeyParameters: cloneValue(activeStoreyParameters()),
    });
    return true;
  }

  function confirmCoordinateInput(event = null) {
    event?.preventDefault?.();
    const target = updateCoordinateTarget();
    if (!target) return;
    const accepted = startDrawingAtCoordinate([...target]);
    if (accepted) resetCoordinateInput(false);
  }

  function editablePointDescriptors(primitive) {
    const geometry = primitive?.geometry || {};
    const descriptor = (kind, sourcePoint, detail = {}) => ({
      kind,
      sourcePoint: [Number(sourcePoint?.[0]) || 0, Number(sourcePoint?.[1]) || 0],
      ...detail,
    });
    if (primitive?.primitive_type === "polygon"
      || (primitive?.primitive_type === "room" && normalizedPolygonPoints(geometry.points_mm).length >= 3)) {
      return (geometry.points_mm || []).map((point, index) => descriptor("points", point, {index}));
    }
    if (primitive?.primitive_type === "thick_path") {
      return (geometry.path_mm || []).map((point, index) => descriptor("path", point, {index}));
    }
    if (primitive?.primitive_type === "thick_segments") {
      return (geometry.segments_mm || []).flatMap((segment, segmentIndex) => (segment || []).map((point, pointIndex) => (
        descriptor("segment", point, {segmentIndex, pointIndex})
      )));
    }
    if (["line", "dimension"].includes(primitive?.primitive_type)) {
      return [
        descriptor("endpoint", geometry.start_mm, {field: "start_mm"}),
        descriptor("endpoint", geometry.end_mm, {field: "end_mm"}),
      ];
    }
    if (["rect", "room"].includes(primitive?.primitive_type)) {
      const x = Number(geometry.x_mm) || 0;
      const y = Number(geometry.y_mm) || 0;
      const width = Number(geometry.width_mm) || 0;
      const height = Number(primitive.primitive_type === "room" ? geometry.depth_mm : geometry.height_mm) || 0;
      return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]
        .map((point, index) => descriptor("rectangle", point, {index}));
    }
    if (primitive?.primitive_type === "thick_arc") {
      return [descriptor("endpoint", geometry.center_mm, {field: "center_mm"})];
    }
    if (Number.isFinite(Number(geometry.x_mm)) && Number.isFinite(Number(geometry.y_mm))) {
      return [descriptor("xy", [geometry.x_mm, geometry.y_mm])];
    }
    return [];
  }

  function applyPointDescriptor(geometry, primitiveType, descriptor, sourcePoint) {
    const next = cloneValue(geometry || {});
    if (descriptor.kind === "points") next.points_mm[descriptor.index] = sourcePoint;
    else if (descriptor.kind === "path") next.path_mm[descriptor.index] = sourcePoint;
    else if (descriptor.kind === "segment") next.segments_mm[descriptor.segmentIndex][descriptor.pointIndex] = sourcePoint;
    else if (descriptor.kind === "endpoint") next[descriptor.field] = sourcePoint;
    else if (descriptor.kind === "xy") [next.x_mm, next.y_mm] = sourcePoint;
    else if (descriptor.kind === "rectangle") {
      const x = Number(next.x_mm) || 0;
      const y = Number(next.y_mm) || 0;
      const width = Number(next.width_mm) || 0;
      const heightField = primitiveType === "room" ? "depth_mm" : "height_mm";
      const height = Number(next[heightField]) || 0;
      const corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
      const opposite = corners[(descriptor.index + 2) % 4];
      next.x_mm = Math.min(sourcePoint[0], opposite[0]);
      next.y_mm = Math.min(sourcePoint[1], opposite[1]);
      next.width_mm = Math.max(1, Math.abs(sourcePoint[0] - opposite[0]));
      next[heightField] = Math.max(1, Math.abs(sourcePoint[1] - opposite[1]));
    }
    return next;
  }

  function unapplyPrimitiveEditPoint(point, primitive) {
    const edit = state.elementEdits.get(primitive?.primitive_ref) || {};
    const bounds = primitiveModelBounds(northUpPrimitive(primitive));
    if (!bounds) return [point.x, point.y];
    const centreX = bounds.x + bounds.width / 2;
    const centreY = bounds.y + bounds.height / 2;
    const translateX = Number(edit.translateX) || 0;
    const translateY = Number(edit.translateY) || 0;
    const rotation = -(Number(edit.rotation) || 0) * Math.PI / 180;
    const skew = Math.tan((Number(edit.skewX) || 0) * Math.PI / 180);
    const scaleX = Number.isFinite(Number(edit.scaleX)) && Math.abs(Number(edit.scaleX)) > 1e-8 ? Number(edit.scaleX) : 1;
    const scaleY = Number.isFinite(Number(edit.scaleY)) && Math.abs(Number(edit.scaleY)) > 1e-8 ? Number(edit.scaleY) : 1;
    let x = point.x - translateX - centreX;
    let y = point.y - translateY - centreY;
    const rotatedX = x * Math.cos(rotation) - y * Math.sin(rotation);
    const rotatedY = x * Math.sin(rotation) + y * Math.cos(rotation);
    x = rotatedX - skew * rotatedY;
    y = rotatedY;
    return [x / scaleX + centreX, y / scaleY + centreY];
  }

  function beginPointModification(event, descriptor) {
    const primitive = selectedSourcePrimitive();
    if (!primitive || projectContext.readOnly) return;
    event.preventDefault();
    event.stopPropagation();
    state.pointDrag = {
      pointerId: event.pointerId,
      primitiveRef: primitive.primitive_ref,
      primitiveType: primitive.primitive_type,
      descriptor: cloneValue(descriptor),
      before: editSnapshot(),
    };
    svg.setPointerCapture?.(event.pointerId);
    renderPlan();
  }

  function updatePointModification(event) {
    const drag = state.pointDrag;
    if (!drag || drag.pointerId !== event.pointerId) return false;
    const rawPoint = pointFromEvent(event);
    const primitive = sourcePrimitiveForRef(drag.primitiveRef);
    if (!rawPoint || !primitive) return true;
    const untransformed = unapplyPrimitiveEditPoint(rawPoint, primitiveWithPointGeometry(primitive));
    const snapped = snappedModelPoint({x: untransformed[0], y: untransformed[1]});
    const sourcePoint = northUpPointToModel(snapped);
    const currentGeometry = state.pointGeometryOverrides.get(drag.primitiveRef) || primitive.geometry;
    const nextGeometry = applyPointDescriptor(currentGeometry, drag.primitiveType, drag.descriptor, sourcePoint);
    state.pointGeometryOverrides.set(drag.primitiveRef, nextGeometry);
    setPrimitiveSelection(northUpPrimitive({...primitive, geometry: nextGeometry}), state.selectedPrimitiveRefs);
    state.cursorPoint = {x: snapped[0], y: snapped[1]};
    state.lastPointerModel = state.cursorPoint;
    renderPlan();
    return true;
  }

  function finishPointModification(event) {
    const drag = state.pointDrag;
    if (!drag || drag.pointerId !== event.pointerId) return false;
    const after = editSnapshot();
    state.pointDrag = null;
    if (JSON.stringify(drag.before.pointGeometryOverrides) !== JSON.stringify(after.pointGeometryOverrides)) {
      const primitive = sourcePrimitiveForRef(drag.primitiveRef);
      const isRoof = primitive?.source_kind === "roof" || primitive?.style_ref === "roof";
      const persistentRoof = isRoof
        ? persistentRoofTarget(roofElementForRef(drag.primitiveRef)?.element)
        : null;
      const historyEntry = persistentRoof ? null : {
        kind: "local-edit",
        receipt: {command: {command: "modify_point"}},
        before: drag.before,
        after,
      };
      if (historyEntry) {
        state.commands.push(historyEntry);
        state.redoCommands = [];
      }
      if (isRoof) {
        showMessage("Dachkontur geändert · Dachhaut und Tragwerk werden neu berechnet …");
        recalculateRoofPrimitive(drag.primitiveRef).then((calculation) => {
          if (historyEntry) historyEntry.after = editSnapshot();
          showMessage(`Dach neu berechnet: ${calculation.summary?.face_count || 0} Flächen, ${calculation.summary?.rafter_count || 0} Sparren und ${calculation.summary?.purlin_count || 0} Pfetten.`);
        }).catch(handleError);
      } else {
        showMessage("Geometriepunkt modifiziert · die Änderung kann rückgängig gemacht werden.");
      }
    }
    renderAll();
    return true;
  }

  function renderPointModifyHandles() {
    if (!state.pointEditMode || state.planOverview || !state.selectedPrimitive || !state.camera) return;
    const primitive = selectedSourcePrimitive();
    if (!primitive) return;
    const descriptors = editablePointDescriptors(primitive);
    if (!descriptors.length) return;
    const pixel = state.camera.width / Math.max(svg.clientWidth, 1);
    const group = svgEl("g", {class: "point-modify-handles"});
    const displayPrimitive = northUpPrimitive(primitive);
    const transform = primitiveEditTransform(displayPrimitive);
    if (transform) group.setAttribute("transform", transform);
    descriptors.forEach((entry, index) => {
      const point = modelPointToNorthUp(entry.sourcePoint);
      const handle = svgEl("circle", {
        cx: point[0], cy: point[1], r: Math.max(40, pixel * 6),
        class: `point-modify-handle${state.pointDrag?.descriptor?.kind === entry.kind && state.pointDrag?.descriptor?.index === entry.index ? " is-dragging" : ""}`,
        "data-point-index": index,
      });
      handle.addEventListener("pointerdown", (event) => beginPointModification(event, entry));
      group.append(handle);
    });
    interactionLayer().append(group);
  }

  function renderWorldSelection() {
    const selection = state.worldSelection;
    if (!selection || selection.sheetRef !== state.activeSheetRef) return;
    const [startX, startY] = selection.start;
    const [endX, endY] = selection.end;
    const x = Math.min(startX, endX);
    const y = Math.min(startY, endY);
    const width = Math.abs(endX - startX);
    const height = Math.abs(endY - startY);
    const group = svgEl("g", {class: "world-selection"});
    group.append(svgEl("rect", {x, y, width, height, class: "world-selection-preview"}));
    group.append(svgEl("text", {x: x + width / 2, y: y + height / 2, class: "world-selection-label"},
      `${(width * height / 1_000_000).toLocaleString("de-DE", {maximumFractionDigits: 2})} m²`));
    interactionLayer().append(group);
  }

  function renderSelectionMarquee() {
    const drag = state.selectionDrag;
    if (!drag) return;
    const start = drag.startModel;
    const end = drag.currentModel || start;
    const x = Math.min(start[0], end[0]);
    const y = Math.min(start[1], end[1]);
    const width = Math.abs(end[0] - start[0]);
    const height = Math.abs(end[1] - start[1]);
    const className = `cad-selection-marquee${drag.currentClientX < drag.startClientX ? " is-crossing" : ""}`;
    interactionLayer().append(svgEl("rect", {x, y, width, height, class: className}));
  }

  function beginSelectionDrag(event) {
    const point = pointFromEvent(event);
    if (!point) return false;
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const baseRefs = additive ? [...state.selectedPrimitiveRefs] : [];
    if (!additive) clearPrimitiveSelection();
    state.selectionDrag = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      currentClientX: event.clientX,
      currentClientY: event.clientY,
      startModel: [point.x, point.y],
      currentModel: [point.x, point.y],
      additive,
      baseRefs,
    };
    svg.setPointerCapture?.(event.pointerId);
    renderPlan();
    renderInspector();
    syncEditToolButtons();
    return true;
  }

  function updateSelectionDrag(event) {
    const drag = state.selectionDrag;
    if (!drag || drag.pointerId !== event.pointerId) return false;
    const point = pointFromEvent(event);
    if (!point) return true;
    drag.currentClientX = event.clientX;
    drag.currentClientY = event.clientY;
    drag.currentModel = [point.x, point.y];
    state.cursorPoint = point;
    scheduleInteractionRender();
    return true;
  }

  function finishSelectionDrag(event) {
    const drag = state.selectionDrag;
    if (!drag || drag.pointerId !== event.pointerId) return false;
    const point = pointFromEvent(event);
    if (point) drag.currentModel = [point.x, point.y];
    drag.currentClientX = event.clientX;
    drag.currentClientY = event.clientY;
    const distance = Math.hypot(
      drag.currentClientX - drag.startClientX,
      drag.currentClientY - drag.startClientY,
    );
    const nextRefs = new Set(drag.baseRefs || []);
    if (distance >= 3) {
      const marquee = {
        left: drag.startClientX,
        right: drag.currentClientX,
        top: drag.startClientY,
        bottom: drag.currentClientY,
      };
      const entries = [...svg.querySelectorAll(".primitive")]
        .filter((node) => node.dataset.contextOnly !== "true" && !node.classList.contains("layer-hidden") && !node.classList.contains("storey-mode-gray"))
        .map((node) => ({ref: node.dataset.elementRef, rect: node.getBoundingClientRect()}));
      const selectionGeometry = window.VectoplanCadSelectionGeometry;
      const refs = selectionGeometry?.refsInMarquee
        ? selectionGeometry.refsInMarquee(entries, marquee, drag.currentClientX < drag.startClientX)
        : [];
      refs.forEach((ref) => nextRefs.add(ref));
    }
    state.selectionDrag = null;
    const primaryRef = [...nextRefs].at(-1);
    const primary = sourcePrimitiveForRef(primaryRef);
    setPrimitiveSelection(primary ? northUpPrimitive(primitiveWithPointGeometry(primary)) : null, nextRefs);
    renderAll();
    if (nextRefs.size) {
      showMessage(`${nextRefs.size} Element${nextRefs.size === 1 ? "" : "e"} ausgewählt · Entf löscht die Auswahl.`);
    }
    return true;
  }

  function renderInspector() {
    const empty = document.getElementById("inspector-empty");
    const inspector = document.getElementById("inspector");
    syncDoorOptionsPanel();
    syncRoofOptionsPanel();
    if (!empty || !inspector) return;
    const item = state.selectedPrimitive?.metadata || null;
    empty.hidden = Boolean(item);
    inspector.hidden = !item;
    document.getElementById("selection-badge").textContent = String(selectedPrimitiveCount());
    if (!item) return;
    document.getElementById("prop-label").textContent = item.label || item.element_ref;
    document.getElementById("prop-id").textContent = item.element_ref || "–";
    document.getElementById("prop-kind").textContent = item.kind || "–";
    document.getElementById("prop-kind-badge").textContent = String(item.kind || "–").slice(0, 3);
    document.getElementById("prop-layer").textContent = item.layer || "–";
    document.getElementById("prop-family").textContent = item.family_ref || "–";
    document.getElementById("prop-variant").textContent = item.variant_ref || "–";
    document.getElementById("prop-form").textContent = item.form || "–";
    document.getElementById("prop-thickness").textContent = Number.isFinite(Number(item.thickness_mm))
      ? `${Number(item.thickness_mm).toLocaleString("de-DE")} mm`
      : "–";
    document.getElementById("prop-source-cells").textContent = Number.isFinite(Number(item.source_cell_count))
      ? String(item.source_cell_count)
      : "–";
    document.getElementById("prop-source").textContent = formatSource(item.source);
    document.getElementById("prop-draft").hidden = !item.local_draft;
  }

  function formatSource(source) {
    if (!source) return "–";
    if (typeof source === "string") return source;
    if (typeof source !== "object") return String(source);
    const role = source.semanticRole ? ` · ${source.semanticRole}` : "";
    const dimensionSource = source.dimensionsSource === "library-variant-snapshot"
      ? " · VectoPlan Library"
      : source.dimensionsSource === "cell-size-fallback"
        ? " · 1-m-Fallback"
        : "";
    return `${source.kind || "Core"}${role}${dimensionSource}`;
  }

  function renderCommandLog() {
    const container = document.getElementById("command-log");
    const count = document.getElementById("command-count");
    if (!container || !count) return;
    count.textContent = String(state.commands.length);
    container.replaceChildren();
    if (!state.commands.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Noch keine Commands in diesem Browser-Tab.";
      container.append(empty);
      return;
    }
    [...state.commands].reverse().slice(0, 6).forEach((entry, reverseIndex) => {
      const item = document.createElement("div");
      item.className = "command-item";
      const index = document.createElement("span");
      index.className = "command-index";
      index.textContent = String(state.commands.length - reverseIndex);
      const content = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = commandLabel(entry.receipt.command.command);
      const meta = document.createElement("small");
      meta.textContent = "Lokaler Entwurf";
      content.append(title, meta);
      item.append(index, content);
      container.append(item);
    });
  }

  function commandLabel(command) {
    return {
      create_wall: "Wand erstellen",
      create_opening: "Fenster/Tür erstellen",
      place_library_object: "Library-Bauteil erstellen",
      create_room: "Raum erstellen",
      update_room: "Raum ändern",
      create_roof: "Dach erstellen",
      update_roof: "Dach ändern",
      create_line: "Linie erstellen",
      create_dimension: "Bemaßung erstellen",
      create_section_marker: "Schnittmarke erstellen",
      cut_selection: "Auswahl ausschneiden",
      paste_selection: "Auswahl einfügen",
      move_selection: "Auswahl verschieben",
      rotate_selection: "Auswahl drehen",
      mirror_selection: "Auswahl spiegeln",
      distort_selection: "Auswahl verzerren",
      delete_selection: "Auswahl löschen",
      modify_point: "Punkt modifizieren",
    }[command] || command;
  }

  function sourcePrimitiveForRef(primitiveRef) {
    if (!primitiveRef) return null;
    const viewport = currentViewport();
    const current = viewport?.primitives?.find((primitive) => primitive.primitive_ref === primitiveRef)
      || state.localCopies.find((entry) => entry.primitive.primitive_ref === primitiveRef)?.primitive;
    if (current) return current;
    for (const cached of state.storeySceneCache.values()) {
      for (const sheet of cached.scene?.sheets || []) {
        for (const cachedViewport of sheet.viewports || []) {
          const primitive = cachedViewport.primitives?.find((entry) => entry.primitive_ref === primitiveRef);
          if (primitive) return primitive;
        }
      }
    }
    return null;
  }

  function selectedSourcePrimitive() {
    const primitive = sourcePrimitiveForRef(state.selectedPrimitive?.primitive_ref);
    return isEditablePrimitive(primitive) ? primitiveWithPointGeometry(primitive) : null;
  }

  function selectedSourcePrimitives() {
    const refs = state.selectedPrimitiveRefs.size
      ? [...state.selectedPrimitiveRefs]
      : state.selectedPrimitive?.primitive_ref ? [state.selectedPrimitive.primitive_ref] : [];
    return refs.map(sourcePrimitiveForRef).filter(isEditablePrimitive).map(primitiveWithPointGeometry);
  }

  function setRoofInputValue(id, value) {
    const input = document.getElementById(id);
    if (!input || value === undefined || value === null) return;
    input.value = String(value);
  }

  function populateRoofInputs(primitive) {
    const calculation = primitive?.metadata?.roof_calculation || {};
    const request = primitive?.metadata?.roof_request || calculation.normalized_request || {};
    const parameters = request.parameters || {};
    const overhang = parameters.overhang_mm || {};
    const structure = parameters.structure || {};
    const buildUp = parameters.roof_build_up || {};
    const legacyTimberDefaults = structure.rafter?.birdsmouth_depth_mm === undefined
      && structure.purlin?.middle_span_threshold_mm === undefined
      && Number(structure.rafter?.spacing_mm || 700) === 700
      && Number(structure.purlin?.width_mm || 160) === 160
      && Number(structure.purlin?.height_mm || 240) === 240
      && Number(structure.purlin?.maximum_spacing_mm || 2500) === 2500;
    setRoofInputValue("roof-tool-type", request.roof_type || calculation.roof_type);
    setRoofInputValue("roof-pitch", parameters.pitch_deg);
    setRoofInputValue("roof-eaves-height", parameters.eaves_height_mm);
    if (Number.isFinite(Number(parameters.ridge_direction))) {
      setRoofInputValue("roof-ridge-direction", "degrees");
      setRoofInputValue("roof-ridge-degrees", parameters.ridge_direction);
    } else {
      setRoofInputValue("roof-ridge-direction", parameters.ridge_direction || "auto");
    }
    setRoofInputValue("roof-skin-thickness", parameters.roof_skin_thickness_mm);
    setRoofInputValue("roof-skin-material", parameters.roof_skin_material);
    setRoofInputValue("roof-insulation-mode", buildUp.insulation_mode);
    setRoofInputValue("roof-sheathing-thickness", buildUp.sheathing_thickness_mm);
    setRoofInputValue("roof-underlay-thickness", buildUp.underlay_thickness_mm);
    setRoofInputValue("roof-counter-batten-width", buildUp.counter_batten?.width_mm);
    setRoofInputValue("roof-counter-batten-height", buildUp.counter_batten?.height_mm);
    setRoofInputValue("roof-tile-batten-width", buildUp.tile_batten?.width_mm);
    setRoofInputValue("roof-tile-batten-height", buildUp.tile_batten?.height_mm);
    setRoofInputValue("roof-tile-batten-spacing", buildUp.tile_batten?.spacing_mm);
    setRoofInputValue("roof-tile-thickness", buildUp.tile_thickness_mm);
    if (typeof overhang === "number") {
      ["roof-overhang", "roof-overhang-north", "roof-overhang-east", "roof-overhang-south", "roof-overhang-west"]
        .forEach((id) => setRoofInputValue(id, overhang));
    } else {
      setRoofInputValue("roof-overhang", overhang.default_mm);
      setRoofInputValue("roof-overhang-north", overhang.north_mm);
      setRoofInputValue("roof-overhang-east", overhang.east_mm);
      setRoofInputValue("roof-overhang-south", overhang.south_mm);
      setRoofInputValue("roof-overhang-west", overhang.west_mm);
      setRoofInputValue("roof-edge-overhangs", Array.isArray(overhang.edges_mm) ? overhang.edges_mm.join(" ") : "");
    }
    setRoofInputValue("roof-rafter-width", structure.rafter?.width_mm);
    setRoofInputValue("roof-rafter-height", structure.rafter?.height_mm);
    setRoofInputValue("roof-rafter-spacing", legacyTimberDefaults ? 650 : structure.rafter?.spacing_mm);
    setRoofInputValue("roof-birdsmouth-depth", structure.rafter?.birdsmouth_depth_mm);
    setRoofInputValue("roof-purlin-width", legacyTimberDefaults ? 140 : structure.purlin?.width_mm);
    setRoofInputValue("roof-purlin-height", legacyTimberDefaults ? 200 : structure.purlin?.height_mm);
    setRoofInputValue("roof-purlin-spacing", legacyTimberDefaults ? 4500 : (structure.purlin?.maximum_spacing_mm || structure.purlin?.spacing_mm));
    setRoofInputValue("roof-middle-purlin-threshold", structure.purlin?.middle_span_threshold_mm);
    setRoofInputValue("roof-plateau-ratio", parameters.plateau_width_ratio);
    setRoofInputValue("roof-mansard-break", parameters.mansard_break_ratio);
    setRoofInputValue("roof-mansard-lower-pitch", parameters.mansard_lower_pitch_deg);
    setRoofInputValue("roof-mansard-upper-pitch", parameters.mansard_upper_pitch_deg);
    setRoofInputValue("roof-hip-end-ratio", parameters.hip_end_ratio);
    setRoofInputValue("roof-barrel-rise", parameters.barrel_rise_mm);
    setRoofInputValue("roof-barrel-segments", parameters.barrel_segment_count);
    setRoofInputValue("roof-sawtooth-count", parameters.sawtooth_count);
    setRoofInputValue("roof-sawtooth-pitch", parameters.sawtooth_pitch_deg);
  }

  function syncRoofOptionsPanel() {
    const panel = document.getElementById("roof-options");
    if (!panel) return;
    const selected = selectedSourcePrimitive();
    const selectedRoof = selected && (selected.source_kind === "roof" || selected.style_ref === "roof") ? selected : null;
    const closedDraft = state.activeTool === "roof" && state.roofDraftClosed && state.roofDraftPoints.length >= 3;
    panel.hidden = !closedDraft && !selectedRoof;
    const finish = panel.querySelector('[data-action="finish-roof"]');
    if (finish) finish.hidden = !closedDraft;
    const hint = panel.querySelector("[data-roof-panel-hint]");
    if (hint) hint.textContent = selectedRoof && !closedDraft
      ? "Bestehendes Dach · Änderungen werden sofort übernommen"
      : "Dachfläche geschlossen · Form wählen und berechnen";
    if (selectedRoof) populateRoofInputs(selectedRoof);
  }

  function editSnapshot() {
    return {
      localCopies: cloneValue(state.localCopies),
      elementEdits: cloneValue([...state.elementEdits.entries()]),
      pointGeometryOverrides: cloneValue([...state.pointGeometryOverrides.entries()]),
      hiddenElementRefs: [...state.hiddenElementRefs],
      selectedRef: state.selectedPrimitive?.primitive_ref || "",
      selectedRefs: [...state.selectedPrimitiveRefs],
      roofElements: state.input?.sheets?.flatMap((sheet) => (sheet.elements || [])
        .filter((element) => element.kind === "roof")
        .map((element) => ({sheetRef: sheet.sheet_ref, element: cloneValue(element)}))) || [],
    };
  }

  function restoreEditSnapshot(snapshot) {
    state.localCopies = cloneValue(snapshot.localCopies || []);
    state.elementEdits = new Map(cloneValue(snapshot.elementEdits || []));
    state.pointGeometryOverrides = new Map(cloneValue(snapshot.pointGeometryOverrides || []));
    state.hiddenElementRefs = new Set(snapshot.hiddenElementRefs || []);
    if (Array.isArray(snapshot.roofElements)) {
      const byRef = new Map(snapshot.roofElements.map((entry) => [entry.element?.element_ref, entry]));
      state.input?.sheets?.forEach((sheet) => {
        sheet.elements = (sheet.elements || []).map((element) => {
          const saved = byRef.get(element.element_ref);
          return saved?.sheetRef === sheet.sheet_ref ? cloneValue(saved.element) : element;
        });
      });
    }
    const selectedRefs = Array.isArray(snapshot.selectedRefs)
      ? snapshot.selectedRefs
      : snapshot.selectedRef ? [snapshot.selectedRef] : [];
    const source = sourcePrimitiveForRef(snapshot.selectedRef || selectedRefs.at(-1));
    setPrimitiveSelection(source ? northUpPrimitive(primitiveWithPointGeometry(source)) : null, selectedRefs);
    renderAll();
    syncEditToolButtons();
    if (Array.isArray(snapshot.roofElements) && snapshot.roofElements.length) {
      refreshProjection().then(() => {
        const restored = sourcePrimitiveForRef(snapshot.selectedRef);
        setPrimitiveSelection(restored ? northUpPrimitive(primitiveWithPointGeometry(restored)) : null, selectedRefs);
        renderAll();
      }).catch(handleError);
    }
  }

  function commitLocalEdit(commandName, mutate) {
    const before = editSnapshot();
    mutate();
    const after = editSnapshot();
    state.commands.push({
      kind: "local-edit",
      receipt: {command: {command: commandName}},
      before,
      after,
    });
    state.redoCommands = [];
    renderAll();
    syncEditToolButtons();
  }

  function normalizedElementEdit(edit = {}) {
    return {
      translateX: Number(edit.translateX) || 0,
      translateY: Number(edit.translateY) || 0,
      rotation: Number(edit.rotation) || 0,
      scaleX: Number.isFinite(Number(edit.scaleX)) ? Number(edit.scaleX) : 1,
      scaleY: Number.isFinite(Number(edit.scaleY)) ? Number(edit.scaleY) : 1,
      skewX: Number(edit.skewX) || 0,
    };
  }

  function editPlacementGeometry() {
    return window.VectoplanCadEditPlacementGeometry;
  }

  function editPlacementPointer() {
    return state.lastPointerModel || state.cursorPoint || {
      x: state.camera.x + state.camera.width / 2,
      y: state.camera.y + state.camera.height / 2,
    };
  }

  function editPlacementModelUnitsPerPixel() {
    return state.camera?.width / Math.max(svg.clientWidth, 1) || 1;
  }

  function editPlacementItems(primitives) {
    return primitives.map((primitive) => {
      const source = cloneValue(primitiveWithPointGeometry(primitive));
      const displayPrimitive = northUpPrimitive(source);
      const bounds = primitiveModelBounds(displayPrimitive);
      const edit = normalizedElementEdit(state.elementEdits.get(primitive.primitive_ref));
      const center = bounds ? {
        x: bounds.x + bounds.width / 2 + edit.translateX,
        y: bounds.y + bounds.height / 2 + edit.translateY,
      } : {x: edit.translateX, y: edit.translateY};
      return {primitive: source, displayPrimitive, bounds, edit, center};
    });
  }

  function clipboardPlacementItems() {
    const clipboardItems = Array.isArray(state.clipboard?.items)
      ? state.clipboard.items
      : state.clipboard?.primitive ? [{primitive: state.clipboard.primitive, edit: state.clipboard.edit || {}}] : [];
    return clipboardItems.map((item) => {
      const primitive = cloneValue(item.primitive);
      const originalRef = primitive.primitive_ref;
      state.editSequence += 1;
      primitive.primitive_ref = `cad_copy_${Date.now().toString(36)}_${state.editSequence}`;
      primitive.metadata = {
        ...(primitive.metadata || {}),
        element_ref: primitive.primitive_ref,
        copied_from: originalRef,
        local_draft: true,
        storey_id: state.building?.activeStoreyId || state.loadedProjectionStoreyId,
      };
      const displayPrimitive = northUpPrimitive(primitive);
      const bounds = primitiveModelBounds(displayPrimitive);
      const edit = normalizedElementEdit(item.edit);
      const center = bounds ? {
        x: bounds.x + bounds.width / 2 + edit.translateX,
        y: bounds.y + bounds.height / 2 + edit.translateY,
      } : {x: edit.translateX, y: edit.translateY};
      return {primitive, displayPrimitive, bounds, edit, center};
    });
  }

  function editPlacementCopyLabel(count) {
    return `${count} Element${count === 1 ? "" : "e"}`;
  }

  function editPlacementUiCopy(kind) {
    return {
      copy: {mode: "KOPIEREN", title: "Kopie am Mauszeiger platzieren", hint: "Vorschau rechts oben am Zeiger · Linksklick bestätigt · Esc bricht ab"},
      paste: {mode: "EINFÜGEN", title: "Zwischenablage platzieren", hint: "Vorschau rechts oben am Zeiger · Linksklick bestätigt · Esc bricht ab"},
      move: {mode: "VERSCHIEBEN", title: "Auswahl neu platzieren", hint: "Maus bewegen · Linksklick bestätigt · Esc stellt die Ausgangslage wieder her"},
      cut: {mode: "AUSSCHNEIDEN", title: "Auswahl verschieben", hint: "Maus bewegen · Linksklick bestätigt · Esc bricht ohne Änderung ab"},
      rotate: {mode: "DREHEN", title: "Drehwinkel mit der Maus wählen", hint: "15°-Raster · Umschalt für freie Drehung · Linksklick bestätigt · Esc bricht ab"},
      mirror: {mode: "SPIEGELN", title: "Spiegelachse mit der Maus wählen", hint: "Seitlich = vertikale Achse · oben/unten = horizontale Achse · Linksklick bestätigt"},
      distort: {mode: "VERZERREN", title: "Verzerrung prüfen und bestätigen", hint: "Vorschau kontrollieren · Linksklick bestätigt · Esc bricht ab"},
    }[kind] || {mode: "BEARBEITEN", title: "Vorschau bestätigen", hint: "Linksklick bestätigt · Esc bricht ab"};
  }

  function syncEditPlacementUi() {
    const placement = state.editPlacement;
    const hud = document.getElementById("cad-edit-placement-hud");
    if (hud) hud.hidden = !placement;
    if (placement) {
      const copy = editPlacementUiCopy(placement.kind);
      const mode = document.getElementById("cad-edit-placement-mode");
      const title = document.getElementById("cad-edit-placement-title");
      const hint = document.getElementById("cad-edit-placement-hint");
      if (mode) mode.textContent = copy.mode;
      if (title) title.textContent = copy.title;
      if (hint) hint.textContent = copy.hint;
    }
    svg.classList.toggle("is-edit-placing", Boolean(placement));
    document.querySelectorAll("[data-edit-action]").forEach((button) => {
      const active = Boolean(placement) && button.dataset.editAction === placement.kind;
      button.classList.toggle("is-active", active);
      if (button.dataset.editAction !== "modify-point") button.setAttribute("aria-pressed", String(active));
    });
  }

  function beginEditPlacement(kind, items, {sourceRefs = [], options = {}} = {}) {
    if (!items.length || !editPlacementGeometry()) return false;
    if (state.editPlacement) cancelEditPlacement(false, true);
    if (state.activeTool !== "select") selectTool("select");
    state.pointEditMode = false;
    state.pointDrag = null;
    const aggregate = editPlacementGeometry().aggregateBounds(items);
    const anchor = aggregate?.center || editPlacementPointer();
    let pointer = {...editPlacementPointer()};
    if (["rotate", "mirror"].includes(kind) && Math.hypot(pointer.x - anchor.x, pointer.y - anchor.y) < 1) {
      pointer = {x: anchor.x + Math.max(aggregate?.width || 0, 1000), y: anchor.y};
    }
    state.editPlacement = {
      kind,
      items,
      sourceRefs: [...sourceRefs],
      anchor: {...anchor},
      translationAnchor: aggregate
        ? {x: aggregate.x, y: aggregate.y + aggregate.height}
        : {...anchor},
      pointer,
      startPointer: {...pointer},
      options: cloneValue(options),
    };
    syncEditPlacementUi();
    syncEditToolButtons();
    renderPlan();
    const copy = editPlacementUiCopy(kind);
    showMessage(`${copy.title} · Linksklick bestätigt · ESC bricht ab.`);
    return true;
  }

  function beginSelectionPlacement(kind, options = {}) {
    const primitives = selectedSourcePrimitives();
    if (!primitives.length) {
      showMessage("Bitte zuerst ein oder mehrere Bauwerksobjekte auswählen.");
      return false;
    }
    const items = editPlacementItems(primitives);
    return beginEditPlacement(kind, items, {
      sourceRefs: primitives.map((primitive) => primitive.primitive_ref),
      options,
    });
  }

  function beginClipboardPlacement(kind = "paste") {
    if (!state.clipboard) {
      showMessage("Die CAD-Zwischenablage ist leer.");
      return false;
    }
    const items = clipboardPlacementItems();
    if (!items.length) {
      showMessage("Die CAD-Zwischenablage ist leer.");
      return false;
    }
    return beginEditPlacement(kind, items);
  }

  function copySelectedPrimitive({cut = false} = {}) {
    const primitives = selectedSourcePrimitives();
    if (!primitives.length) {
      showMessage("Bitte zuerst ein oder mehrere Bauwerksobjekte auswählen.");
      return;
    }
    state.clipboard = {
      contractVersion: "cad-clipboard/0.3",
      items: primitives.map((primitive) => ({
        primitive: cloneValue(primitive),
        edit: cloneValue(state.elementEdits.get(primitive.primitive_ref) || {}),
      })),
      sourceStoreyId: state.building?.activeStoreyId || state.loadedProjectionStoreyId,
    };
    if (cut) beginSelectionPlacement("cut");
    else beginClipboardPlacement("copy");
    syncEditToolButtons();
  }

  function pasteClipboard() {
    beginClipboardPlacement("paste");
  }

  function editPlacementForItem(placement, item) {
    const geometry = editPlacementGeometry();
    const edit = normalizedElementEdit(item.edit);
    const pointer = placement.pointer || placement.anchor;
    if (["copy", "paste", "move", "cut"].includes(placement.kind)) {
      const delta = geometry.translationDelta(
        placement.translationAnchor,
        pointer,
        editPlacementModelUnitsPerPixel(),
        18,
      );
      return {...edit, translateX: edit.translateX + delta.x, translateY: edit.translateY + delta.y};
    }
    if (placement.kind === "rotate") {
      const degrees = geometry.rotationDelta(
        placement.anchor,
        placement.startPointer,
        pointer,
        state.shiftPressed ? 0 : 15,
      );
      const rotated = geometry.rotatePoint(item.center, placement.anchor, degrees);
      return {
        ...edit,
        translateX: edit.translateX + rotated.x - item.center.x,
        translateY: edit.translateY + rotated.y - item.center.y,
        rotation: edit.rotation + degrees,
      };
    }
    if (placement.kind === "mirror") {
      const axis = geometry.mirrorAxis(placement.anchor, pointer);
      const reflected = geometry.reflectPoint(item.center, placement.anchor, axis);
      return {
        ...edit,
        translateX: edit.translateX + reflected.x - item.center.x,
        translateY: edit.translateY + reflected.y - item.center.y,
        rotation: axis === "vertical" ? -edit.rotation : 180 - edit.rotation,
        scaleX: axis === "vertical" ? -edit.scaleX : edit.scaleX,
        scaleY: axis === "horizontal" ? -edit.scaleY : edit.scaleY,
      };
    }
    if (placement.kind === "distort") {
      return {
        ...edit,
        scaleX: Number(placement.options.scaleX) || 1,
        scaleY: Number(placement.options.scaleY) || 1,
        skewX: Number(placement.options.skewX) || 0,
      };
    }
    return edit;
  }

  function renderEditPlacementPreview() {
    const placement = state.editPlacement;
    if (!placement) return;
    const preview = svgEl("g", {class: `cad-edit-placement-preview cad-edit-placement-preview--${placement.kind}`, "aria-hidden": "true"});
    placement.items.forEach((item) => {
      const node = renderPrimitive(item.displayPrimitive);
      node.classList.remove("is-selected", "is-edit-placement-source");
      node.classList.add("cad-edit-placement-preview__item");
      node.querySelector(".primitive-selection-state")?.remove();
      const transform = primitiveTransform(item.displayPrimitive, editPlacementForItem(placement, item));
      if (transform) node.setAttribute("transform", transform);
      preview.append(node);
    });
    const pointer = placement.pointer || placement.anchor;
    const marker = svgEl("g", {class: "cad-edit-placement-marker"});
    marker.append(svgEl("circle", {cx: pointer.x, cy: pointer.y, r: editPlacementModelUnitsPerPixel() * 4}));
    if (["copy", "paste", "move", "cut"].includes(placement.kind)) {
      const target = editPlacementGeometry().pointerTarget(pointer, editPlacementModelUnitsPerPixel(), 18);
      marker.append(svgEl("line", {x1: pointer.x, y1: pointer.y, x2: target.x, y2: target.y}));
    } else if (placement.kind === "rotate") {
      marker.append(svgEl("line", {x1: placement.anchor.x, y1: placement.anchor.y, x2: pointer.x, y2: pointer.y}));
      marker.append(svgEl("circle", {cx: placement.anchor.x, cy: placement.anchor.y, r: editPlacementModelUnitsPerPixel() * 5}));
    } else if (placement.kind === "mirror") {
      const axis = editPlacementGeometry().mirrorAxis(placement.anchor, pointer);
      const span = Math.max(state.camera.width, state.camera.height) * 0.08;
      marker.append(axis === "vertical"
        ? svgEl("line", {x1: placement.anchor.x, y1: placement.anchor.y - span, x2: placement.anchor.x, y2: placement.anchor.y + span, class: "cad-edit-placement-axis"})
        : svgEl("line", {x1: placement.anchor.x - span, y1: placement.anchor.y, x2: placement.anchor.x + span, y2: placement.anchor.y, class: "cad-edit-placement-axis"}));
    }
    preview.append(marker);
    interactionLayer().append(preview);
  }

  function updateEditPlacementPointer(point) {
    if (!state.editPlacement || !point) return false;
    state.editPlacement.pointer = {x: Number(point.x), y: Number(point.y)};
    return true;
  }

  function cancelEditPlacement(render = true, silent = false) {
    if (!state.editPlacement) return false;
    state.editPlacement = null;
    syncEditPlacementUi();
    syncEditToolButtons();
    if (render) renderPlan();
    if (!silent) showMessage("Bearbeitung abgebrochen · Ausgangslage unverändert.");
    return true;
  }

  function confirmEditPlacement(point = null) {
    const placement = state.editPlacement;
    if (!placement) return false;
    if (point) updateEditPlacementPointer(point);
    const edits = placement.items.map((item) => editPlacementForItem(placement, item));
    const commandName = ["copy", "paste"].includes(placement.kind)
      ? "paste_selection"
      : `${placement.kind}_selection`;
    state.editPlacement = null;
    syncEditPlacementUi();
    commitLocalEdit(commandName, () => {
      if (["copy", "paste"].includes(placement.kind)) {
        placement.items.forEach((item, index) => {
          state.localCopies.push({primitive: item.primitive, viewportRef: state.activeViewportRef});
          state.elementEdits.set(item.primitive.primitive_ref, edits[index]);
        });
        const refs = placement.items.map((item) => item.primitive.primitive_ref);
        setPrimitiveSelection(placement.items.at(-1).displayPrimitive, refs);
      } else {
        placement.items.forEach((item, index) => {
          state.elementEdits.set(item.primitive.primitive_ref, edits[index]);
        });
        const refs = placement.items.map((item) => item.primitive.primitive_ref);
        setPrimitiveSelection(placement.items.at(-1).displayPrimitive, refs);
      }
    });
    const labels = {
      copy: "Kopie platziert",
      paste: "Zwischenablage platziert",
      move: "Auswahl verschoben",
      cut: "Auswahl ausgeschnitten und neu platziert",
      rotate: "Drehung übernommen",
      mirror: "Spiegelung übernommen",
      distort: "Verzerrung übernommen",
    };
    showMessage(`${labels[placement.kind] || "Bearbeitung übernommen"} · ${editPlacementCopyLabel(placement.items.length)} ausgewählt · Strg+Z macht den Schritt rückgängig.`);
    return true;
  }

  function transformSelected(commandName, transform) {
    const primitives = selectedSourcePrimitives();
    if (!primitives.length) {
      showMessage("Bitte zuerst ein Bauwerksobjekt auswählen.");
      return;
    }
    commitLocalEdit(commandName, () => {
      primitives.forEach((primitive) => {
        const current = {
          translateX: 0,
          translateY: 0,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          skewX: 0,
          ...(state.elementEdits.get(primitive.primitive_ref) || {}),
        };
        state.elementEdits.set(primitive.primitive_ref, transform(current));
      });
    });
  }

  function persistentDeletionTarget(primitive) {
    if (!isEditablePrimitive(primitive) || primitive.metadata?.local_draft) return null;
    const source = primitive.metadata?.source;
    const target = source?.deletion_target;
    if (!target || typeof target !== "object") return null;
    const objectInstanceIds = Array.isArray(target.object_instance_ids)
      ? target.object_instance_ids.map((value) => String(value || "").trim()).filter(Boolean)
      : [];
    const cells = Array.isArray(target.cells)
      ? target.cells.map((cell) => {
        const coordinates = Array.isArray(cell)
          ? cell
          : cell && typeof cell === "object" ? [cell.x, cell.y, cell.z] : [];
        const converted = coordinates.map(Number);
        return converted.length === 3 && converted.every(Number.isInteger) ? converted : null;
      }).filter(Boolean)
      : [];
    if (!objectInstanceIds.length && !cells.length) return null;
    return {
      element_ref: primitive.metadata?.element_ref || primitive.primitive_ref,
      object_instance_ids: objectInstanceIds,
      cells,
    };
  }

  function deletionCommandGeometry(primitives) {
    const bounds = primitives.map(primitiveModelBounds).filter(Boolean);
    if (!bounds.length) return {start_mm: [0, 0], end_mm: [1, 1]};
    const start = [
      Math.min(...bounds.map((entry) => entry.x)),
      Math.min(...bounds.map((entry) => entry.y)),
    ];
    const end = [
      Math.max(...bounds.map((entry) => entry.x + entry.width)),
      Math.max(...bounds.map((entry) => entry.y + entry.height)),
    ];
    if (start[0] === end[0] && start[1] === end[1]) end[0] += 1;
    return {start_mm: start, end_mm: end};
  }

  async function deleteSelectedPrimitives() {
    const primitives = selectedSourcePrimitives();
    if (!primitives.length) {
      showMessage("Bitte zuerst ein oder mehrere Bauwerksobjekte auswählen.");
      return;
    }
    if (state.modelMutationPending) return;
    const persistentEntries = primitives
      .map((primitive) => ({primitive, target: persistentDeletionTarget(primitive)}))
      .filter((entry) => entry.target);
    const localPrimitives = primitives.filter(
      (primitive) => !persistentEntries.some((entry) => entry.primitive === primitive),
    );
    let persistedCount = 0;
    if (persistentEntries.length && projectContext.coreProjectId) {
      const documentData = state.input.document;
      const payload = {
        contract_version: "cad-command/0.2",
        command: "delete_selection",
        document_ref: documentData.document_ref,
        sheet_ref: state.activeSheetRef,
        viewport_ref: state.activeViewportRef,
        base_revision_ref: documentData.source_revision_ref,
        client_command_id: `delete_${Date.now().toString(36)}_${++state.commandSequence}`,
        geometry: deletionCommandGeometry(persistentEntries.map((entry) => entry.primitive)),
        parameters: {targets: persistentEntries.map((entry) => entry.target)},
        user_context: {
          source: "vectoplan-cad-selection",
          mode: "persistent-selection-delete",
          core_project_id: projectContext.coreProjectId,
          project_public_id: projectContext.projectPublicId,
        },
      };
      state.modelMutationPending = true;
      syncEditToolButtons();
      try {
        const receipt = await dispatchCadCommandRequest(payload);
        publishModelMutation(receipt);
        if (receipt.accepted) {
          persistedCount = persistentEntries.length;
          await loadProjectInput({preserveCamera: true, preserveHistory: true, preserveViewState: true});
        } else {
          localPrimitives.push(...persistentEntries.map((entry) => entry.primitive));
        }
      } finally {
        state.modelMutationPending = false;
        syncEditToolButtons();
      }
    } else {
      localPrimitives.push(...persistentEntries.map((entry) => entry.primitive));
    }
    if (localPrimitives.length) {
      commitLocalEdit("delete_selection", () => {
        localPrimitives.forEach((primitive) => state.hiddenElementRefs.add(primitive.primitive_ref));
        clearPrimitiveSelection();
      });
    } else {
      clearPrimitiveSelection();
      renderAll();
    }
    const deletedCount = persistedCount + localPrimitives.length;
    const localSuffix = localPrimitives.length
      ? ` · ${localPrimitives.length} reine 2D-Element${localPrimitives.length === 1 ? "" : "e"} lokal entfernt (Strg+Z)`
      : "";
    showMessage(`${deletedCount} Element${deletedCount === 1 ? "" : "e"} gelöscht${persistedCount ? " und mit dem 3D-Modell synchronisiert" : ""}${localSuffix}.`);
  }

  function openDistortPanel() {
    const primitive = selectedSourcePrimitive();
    if (!primitive) {
      showMessage("Bitte zuerst ein Bauwerksobjekt auswählen.");
      return;
    }
    const edit = state.elementEdits.get(primitive.primitive_ref) || {};
    document.getElementById("distort-scale-x").value = String(Number(edit.scaleX) || 1);
    document.getElementById("distort-scale-y").value = String(Number(edit.scaleY) || 1);
    document.getElementById("distort-skew-x").value = String(Number(edit.skewX) || 0);
    document.getElementById("distort-panel").hidden = false;
  }

  function applyDistort() {
    const scaleX = Math.max(0.1, Math.min(10, Number(document.getElementById("distort-scale-x")?.value) || 1));
    const scaleY = Math.max(0.1, Math.min(10, Number(document.getElementById("distort-scale-y")?.value) || 1));
    const skewX = Math.max(-75, Math.min(75, Number(document.getElementById("distort-skew-x")?.value) || 0));
    document.getElementById("distort-panel").hidden = true;
    beginSelectionPlacement("distort", {scaleX, scaleY, skewX});
  }

  function handleEditAction(action, event = null) {
    if (projectContext.readOnly) {
      showMessage("Dieses Projekt wurde schreibgeschützt geöffnet.");
      return;
    }
    if (action === "modify-point") {
      const primitive = selectedSourcePrimitive();
      if (!primitive || !editablePointDescriptors(primitive).length) {
        showMessage("Bitte zuerst ein Objekt mit bearbeitbaren Geometriepunkten auswählen.");
        return;
      }
      state.pointEditMode = !state.pointEditMode;
      state.pointDrag = null;
      selectTool("select");
      renderPlan();
      syncEditToolButtons();
      showMessage(state.pointEditMode
        ? "Punktmodifikation aktiv · einen blauen Griff ziehen. ESC beendet."
        : "Punktmodifikation beendet.");
    } else if (action === "copy") copySelectedPrimitive();
    else if (action === "cut") copySelectedPrimitive({cut: true});
    else if (action === "delete") deleteSelectedPrimitives().catch(handleError);
    else if (action === "paste") pasteClipboard();
    else if (action === "move") beginSelectionPlacement("move");
    else if (action === "rotate") beginSelectionPlacement("rotate");
    else if (action === "mirror") beginSelectionPlacement("mirror");
    else if (action === "distort") openDistortPanel();
  }

  function syncEditToolButtons() {
    const hasSelection = selectedSourcePrimitives().length > 0
      && !projectContext.readOnly
      && !state.modelMutationPending;
    document.querySelectorAll("[data-edit-action]").forEach((button) => {
      const action = button.dataset.editAction;
      const pointSupported = action !== "modify-point"
        || (selectedPrimitiveCount() === 1 && editablePointDescriptors(selectedSourcePrimitive()).length > 0);
      button.disabled = action === "paste" ? !state.clipboard || projectContext.readOnly : !hasSelection || !pointSupported;
      if (action === "modify-point") {
        button.classList.toggle("is-active", state.pointEditMode && !button.disabled);
        button.setAttribute("aria-pressed", String(state.pointEditMode && !button.disabled));
      }
    });
    syncEditPlacementUi();
    syncPlanOverviewButton();
  }

  function selectTool(tool) {
    if (!toolConfig[tool]) return;
    if (projectContext.readOnly && ["selection", "wall", "opening", "library", "room", "roof"].includes(tool)) {
      showMessage("Dieses Projekt wurde schreibgeschützt geöffnet.");
      return;
    }
    if (["wall", "opening", "library", "room"].includes(tool) && !state.selectedLibraryItem) {
      toggleLibrary();
      showMessage("Bitte zuerst ein freigegebenes Element aus der Creative Library auswählen.");
      return;
    }
    if (state.editPlacement) cancelEditPlacement(false, true);
    const previousTool = state.activeTool;
    const hoveredReference = state.lastPointerModel
      ? [Number(state.lastPointerModel.x), Number(state.lastPointerModel.y)]
      : null;
    if (previousTool === "dimension" && tool !== "dimension") clearMeasurementResults(true);
    state.activeTool = tool;
    if (tool !== "select") {
      state.pointEditMode = false;
      state.pointDrag = null;
    }
    cancelDrawing(false, true);
    document.querySelectorAll("[data-tool]").forEach((button) => {
      const active = button.dataset.tool === tool;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    svg.classList.toggle("is-drawing", ["selection", "wall", "opening", "library", "room", "roof", "dimension", "line", "section"].includes(tool));
    svg.classList.toggle("is-parcel-grid-editing", tool === "parcel-grid");
    const activeLabel = document.getElementById("active-tool-label");
    const toolHint = document.getElementById("tool-hint");
    if (activeLabel) activeLabel.textContent = toolConfig[tool].label;
    if (toolHint) toolHint.textContent = toolConfig[tool].hint;
    const isLibraryPlacement = ["wall", "opening", "library"].includes(tool);
    const thicknessField = document.getElementById("wall-thickness-field");
    const variantField = document.getElementById("library-variant-field");
    const roomOptions = document.getElementById("room-options");
    const roofOptions = document.getElementById("roof-options");
    if (thicknessField) thicknessField.hidden = !isLibraryPlacement;
    if (variantField) variantField.hidden = !state.selectedLibraryItem || tool === "room";
    if (roomOptions) roomOptions.hidden = tool !== "room";
    if (roofOptions) syncRoofOptionsPanel();
    syncMeasurementOptionsPanel();
    const createRoom = document.querySelector('[data-action="create-room"]');
    if (createRoom) createRoom.disabled = tool !== "room" || !state.worldSelection || projectContext.readOnly;
    syncQuickToolButtons();
    resetCoordinateInput(false);
    if (!['select', 'parcel-grid'].includes(tool)) {
      if (hoveredReference?.every(Number.isFinite)) state.coordinateInput.reference = [...hoveredReference];
      window.requestAnimationFrame(() => {
        if (state.activeTool !== tool) return;
        const xInput = document.getElementById("coordinate-x");
        xInput?.focus({preventScroll: true});
        xInput?.select();
      });
    }
  }

  function syncMeasurementOptionsPanel() {
    const panel = document.getElementById("measurement-options");
    const select = document.getElementById("measurement-mode");
    const hint = document.getElementById("measurement-mode-hint");
    if (panel) panel.hidden = state.activeTool !== "dimension";
    if (select && select.value !== state.measurementMode) select.value = state.measurementMode;
    if (hint) hint.textContent = state.measurementMode === "area"
      ? "In einen geschlossenen Raum klicken oder eine Kontur zeichnen; erster Punkt/ESC schließt."
      : "Zwei Punkte wählen; das Maß bleibt im Plan sichtbar.";
  }

  function cancelDrawing(render = true, invalidateSession = false) {
    const hadDraft = Boolean(state.drawStart || state.roomDraftPoints.length || state.roofDraftPoints.length || state.measurementDraftPoints.length || state.openingHostPreview || state.pendingOpeningPlacement || state.pendingStairDraft);
    state.drawStart = null;
    state.drawCurrent = null;
    state.drawPointerRaw = null;
    state.wallChainStart = null;
    state.wallChainSegmentCount = 0;
    state.roomDraftPoints = [];
    state.roofDraftPoints = [];
    state.measurementDraftPoints = [];
    state.roofDraftClosed = false;
    state.openingHostPreview = null;
    state.pendingOpeningPlacement = null;
    state.pendingStairDraft = null;
    resetPointTracking(false);
    document.getElementById("opening-placement-options")?.setAttribute("hidden", "");
    document.getElementById("stair-options")?.setAttribute("hidden", "");
    if (invalidateSession) state.drawSessionId += 1;
    if (render && hadDraft) renderPlan();
  }

  function completeRoomDrawing() {
    if (state.roomSubmissionPending) return false;
    if (state.roomDraftPoints.length < 3) {
      showMessage(state.roomDraftPoints.length
        ? "Der Raum benötigt mindestens drei Punkte. Die Kontur bleibt erhalten."
        : "Raumwerkzeug aktiv · mindestens drei Punkte setzen, danach den ersten Punkt anklicken oder ESC drücken.");
      return false;
    }
    const viewportRef = state.drawStart?.viewportRef || state.activeViewportRef;
    const points = normalizedPolygonPoints(state.roomDraftPoints).map((point) => [...point]);
    if (quickToolKindForItem(state.selectedLibraryItem) === "stair") {
      state.roomDraftPoints = points.map((point) => [...point]);
      state.drawCurrent = {model: [...points[0]]};
      state.drawPointerRaw = null;
      state.pendingStairDraft = {sheetRef: state.activeSheetRef, viewportRef, points};
      syncStairOptionsPanel();
      document.getElementById("stair-options").hidden = false;
      renderPlan();
      return true;
    }
    state.roomSubmissionPending = true;
    showMessage("Raum wird übernommen …");
    submitRoomCommand({
      sheetRef: state.activeSheetRef,
      viewportRef,
      points,
    }).catch(handleError).finally(() => {
      state.roomSubmissionPending = false;
      renderPlan();
    });
    return true;
  }

  function completeAreaMeasurement() {
    const points = normalizedPolygonPoints(state.measurementDraftPoints);
    if (points.length < 3 || polygonAreaAndCentroid(points).areaMm2 < 1) {
      showMessage("Die Flächenmessung benötigt mindestens drei verschiedene Punkte oder einen geschlossenen Raum.");
      return false;
    }
    rememberAreaMeasurement(points);
    state.measurementDraftPoints = [];
    state.drawStart = null;
    state.drawCurrent = null;
    state.drawPointerRaw = null;
    state.snapTarget = null;
    renderPlan();
    showMessage("Fläche gemessen und dauerhaft im Plan eingeblendet.");
    return true;
  }

  function readStairConfiguration() {
    return {
      stairType: String(document.getElementById("stair-type")?.value || "straight"),
      widthMm: Math.max(600, Math.min(4000, Number(document.getElementById("stair-width")?.value) || 1000)),
      treadCount: Math.max(3, Math.min(40, Math.round(Number(document.getElementById("stair-treads")?.value) || 15))),
      startSide: String(document.getElementById("stair-start-side")?.value || "bottom"),
      endSide: String(document.getElementById("stair-end-side")?.value || "top"),
      direction: String(document.getElementById("stair-direction")?.value || "up"),
    };
  }

  function syncStairOptionsPanel() {
    const config = state.stairConfiguration;
    document.getElementById("stair-type").value = config.stairType;
    document.getElementById("stair-width").value = Math.round(config.widthMm);
    document.getElementById("stair-treads").value = Math.round(config.treadCount);
    document.getElementById("stair-start-side").value = config.startSide;
    document.getElementById("stair-end-side").value = config.endSide;
    document.getElementById("stair-direction").value = config.direction;
  }

  function updateStairConfiguration() {
    state.stairConfiguration = readStairConfiguration();
    renderPlan();
  }

  function cancelStairConfiguration() {
    state.pendingStairDraft = null;
    document.getElementById("stair-options").hidden = true;
    cancelDrawing(true, true);
  }

  function finishStairConfiguration() {
    if (!state.pendingStairDraft || state.roomSubmissionPending) return;
    state.stairConfiguration = readStairConfiguration();
    state.roomSubmissionPending = true;
    const draft = cloneValue(state.pendingStairDraft);
    document.getElementById("stair-options").hidden = true;
    submitRoomCommand(draft).catch(handleError).finally(() => {
      state.roomSubmissionPending = false;
      state.pendingStairDraft = null;
      state.roomDraftPoints = [];
      state.drawStart = null;
      state.drawCurrent = null;
      renderPlan();
    });
  }

  function completeRoofDrawing() {
    if (state.roofSubmissionPending) return false;
    if (state.roofDraftPoints.length < 3) {
      showMessage(state.roofDraftPoints.length
        ? "Die Dachfläche benötigt mindestens drei Punkte. Die Kontur bleibt erhalten."
        : "Dachwerkzeug aktiv · mindestens drei Punkte setzen, danach den ersten Punkt anklicken oder ESC drücken.");
      return false;
    }
    if (!state.roofDraftClosed) {
      const closedPoints = normalizedPolygonPoints(state.roofDraftPoints);
      if (closedPoints.length < 3 || polygonAreaAndCentroid(closedPoints).areaMm2 < 1) {
        showMessage("Die Dachkontur benötigt mindestens drei verschiedene Punkte und eine Fläche größer null.");
        return false;
      }
      state.roofDraftPoints = closedPoints.map((point) => [...point]);
      state.roofDraftClosed = true;
      state.drawCurrent = {model: [...closedPoints[0]]};
      syncRoofOptionsPanel();
      renderPlan();
      showMessage("Dachfläche geschlossen · jetzt Dachform und Parameter einstellen, danach »Dach berechnen und speichern« wählen.");
      return true;
    }
    const viewportRef = state.drawStart?.viewportRef || state.activeViewportRef;
    const points = state.roofDraftPoints.map((point) => [...point]);
    state.roofSubmissionPending = true;
    showMessage("Dachhaut, Sparren und Pfetten werden berechnet …");
    submitRoofCommand({
      sheetRef: state.activeSheetRef,
      viewportRef,
      points,
    }).catch(handleError).finally(() => {
      state.roofSubmissionPending = false;
      renderPlan();
    });
    return true;
  }

  function handleCadEscape(event) {
    if (!isCadEscapeEvent(event)) return false;
    if (event.vectoplanCadEscapeHandled) return true;
    event.vectoplanCadEscapeHandled = true;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.repeat || state.roomSubmissionPending || state.roofSubmissionPending) return true;
    if (state.editPlacement) {
      cancelEditPlacement(true);
      return true;
    }
    if (state.activeTool === "roof" && state.roofDraftPoints.length) {
      if (state.roofDraftClosed) showMessage("Die Dachfläche ist bereits geschlossen. Einstellungen wählen und anschließend das Dach berechnen.");
      else completeRoofDrawing();
      return true;
    }
    if (state.activeTool === "room" && state.roomDraftPoints.length) {
      if (state.pendingStairDraft) {
        syncStairOptionsPanel();
        document.getElementById("stair-options").hidden = false;
        showMessage("Treppenbereich geschlossen · Einstellungen prüfen und speichern.");
        return true;
      }
      completeRoomDrawing();
      return true;
    }
    if (state.activeTool === "dimension") {
      clearMeasurementResults(true);
      state.measurementDraftPoints = [];
    }
    if (state.pointDrag?.before) restoreEditSnapshot(state.pointDrag.before);
    const endedTool = state.activeTool;
    state.pointDrag = null;
    state.pointEditMode = false;
    cancelDrawing(true, true);
    document.getElementById("distort-panel").hidden = true;
    document.getElementById("door-options").hidden = true;
    closeRoomLabelEditor();
    closePanels();
    if (endedTool !== "select") selectTool("select");
    else {
      clearPrimitiveSelection();
      renderAll();
    }
    syncEditToolButtons();
    showMessage(endedTool === "wall" ? "Wandzug beendet · Auswahlwerkzeug aktiv." : "Zeichenfunktion beendet · Auswahlwerkzeug aktiv.");
    return true;
  }

  function isCadEscapeEvent(event) {
    return event?.key === "Escape" || event?.key === "Esc" || event?.code === "Escape" || event?.keyCode === 27;
  }

  function suppressCadEscapeKeyup(event) {
    if (!isCadEscapeEvent(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }

  function pointFromEvent(event) {
    // Use the current camera, including wheel events queued before the next
    // paint. getScreenCTM() would still describe the previous viewBox then.
    const camera = state.camera;
    const rect = svg.getBoundingClientRect();
    if (!camera || !rect.width || !rect.height) return null;
    const scale = Math.min(rect.width / camera.width, rect.height / camera.height);
    const left = rect.left + (rect.width - camera.width * scale) / 2;
    const top = rect.top + (rect.height - camera.height * scale) / 2;
    return {x: camera.x + (event.clientX - left) / scale, y: camera.y + (event.clientY - top) / scale};
  }

  function publishParcelGridState() {
    const selection = state.parcelSelection;
    if (!selection) return;
    selection.revision = Math.max(0, Number(selection.revision) || 0) + 1;
    try {
      window.parent?.postMessage({
        type: "vectoplan-editor:parcel-selection-changed",
        kind: "vectoplan-editor:parcel-selection-changed",
        source: "vectoplan-cad",
        detail: {
          projectPublicId: selection.projectPublicId,
          coordinateSpace: "wgs84",
          coveragePolicy: "cell-center",
          revision: selection.revision,
          projectCoordinate: selection.projectCoordinate,
          gridRotationDegrees: selection.gridRotationDegrees,
          parcels: selection.parcels,
          adjacentParcels: selection.adjacentParcels,
          parcelGridState: selection.parcelGridState,
        },
      }, "*");
    } catch (_error) {
      // Parent bridge is optional in standalone CAD development.
    }
  }

  function startParcelGridDrag(event) {
    if (state.activeTool !== "parcel-grid") return false;
    const target = event.target?.closest?.("[data-parcel-grid-guide-key]");
    if (!target) {
      showMessage(state.parcelSelection?.parcels?.length
        ? "Eine hellblaue Innenlinie greifen und nach innen oder außen ziehen."
        : "Bitte zuerst ein Grundstück auswählen.");
      return true;
    }
    const point = pointFromEvent(event);
    if (!point) return true;
    state.parcelGridDrag = {
      pointerId: event.pointerId,
      guideKey: String(target.dataset.parcelGridGuideKey || ""),
      parcelId: String(target.dataset.parcelId || ""),
      startLonLat: [Number(target.dataset.startLon), Number(target.dataset.startLat)],
      endLonLat: [Number(target.dataset.endLon), Number(target.dataset.endLat)],
      inward: [Number(target.dataset.inwardX), Number(target.dataset.inwardY)],
      initialDepthMeters: Number(target.dataset.depthMeters) || 3,
      startPoint: [point.x, point.y],
    };
    svg.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    return true;
  }

  function updateParcelGridDrag(event) {
    const drag = state.parcelGridDrag;
    if (!drag || drag.pointerId !== event.pointerId) return false;
    const point = pointFromEvent(event);
    if (!point) return true;
    const deltaMillimetres = (point.x - drag.startPoint[0]) * drag.inward[0]
      + (point.y - drag.startPoint[1]) * drag.inward[1];
    const depthMeters = Math.max(1, Math.min(512, Math.round(drag.initialDepthMeters + deltaMillimetres / 1000)));
    const selection = state.parcelSelection;
    if (!selection) return true;
    const current = selection.parcelGridState || {
      schemaVersion: "vectoplan-parcel-grid-state.v1",
      mode: "boundary",
      setbackMeters: 0,
      influenceMeters: 3,
      activeParcelId: null,
      activeGuideKey: null,
      guides: [],
    };
    const guides = (current.guides || []).filter((guide) => (
      parcelGridGuideKey(guide.parcelId, guide.startLonLat, guide.endLonLat) !== drag.guideKey
    ));
    guides.push({
      parcelId: drag.parcelId,
      startLonLat: drag.startLonLat,
      endLonLat: drag.endLonLat,
      depthMeters,
    });
    selection.parcelGridState = {
      ...current,
      schemaVersion: "vectoplan-parcel-grid-state.v1",
      influenceMeters: depthMeters,
      activeParcelId: drag.parcelId,
      activeGuideKey: drag.guideKey,
      guides: guides.slice(-256),
    };
    renderPlan();
    return true;
  }

  function finishParcelGridDrag(event) {
    const drag = state.parcelGridDrag;
    if (!drag || drag.pointerId !== event.pointerId) return false;
    state.parcelGridDrag = null;
    publishParcelGridState();
    showMessage("Grundstücksraster gespeichert und mit 3D synchronisiert.");
    return true;
  }

  function applyPrimitiveEditPoint(point, primitive) {
    const edit = state.elementEdits.get(primitive?.primitive_ref) || {};
    const bounds = primitiveModelBounds(primitive);
    if (!bounds) return [Number(point[0]) || 0, Number(point[1]) || 0];
    const centreX = bounds.x + bounds.width / 2;
    const centreY = bounds.y + bounds.height / 2;
    const scaleX = Number.isFinite(Number(edit.scaleX)) ? Number(edit.scaleX) : 1;
    const scaleY = Number.isFinite(Number(edit.scaleY)) ? Number(edit.scaleY) : 1;
    const skew = Math.tan((Number(edit.skewX) || 0) * Math.PI / 180);
    const rotation = (Number(edit.rotation) || 0) * Math.PI / 180;
    let x = (Number(point[0]) - centreX) * scaleX;
    let y = (Number(point[1]) - centreY) * scaleY;
    x += skew * y;
    const rotatedX = x * Math.cos(rotation) - y * Math.sin(rotation);
    const rotatedY = x * Math.sin(rotation) + y * Math.cos(rotation);
    return [
      rotatedX + centreX + (Number(edit.translateX) || 0),
      rotatedY + centreY + (Number(edit.translateY) || 0),
    ];
  }

  function wallPathBoundaryCorners(path, thicknessMm) {
    const sourcePoints = (Array.isArray(path) ? path : [])
      .filter((point) => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
      .map((point) => [Number(point[0]), Number(point[1])]);
    const points = sourcePoints.filter((point, index) => {
      if (index === 0 || index === sourcePoints.length - 1) return true;
      const previous = sourcePoints[index - 1];
      const next = sourcePoints[index + 1];
      const incoming = [point[0] - previous[0], point[1] - previous[1]];
      const outgoing = [next[0] - point[0], next[1] - point[1]];
      const cross = incoming[0] * outgoing[1] - incoming[1] * outgoing[0];
      const dot = incoming[0] * outgoing[0] + incoming[1] * outgoing[1];
      const scale = Math.max(1, Math.hypot(...incoming) * Math.hypot(...outgoing));
      return Math.abs(cross) / scale > 1e-6 || dot <= 0;
    });
    if (points.length < 2) return [];
    const half = Math.max(0.5, Number(thicknessMm) / 2 || 0.5);
    const direction = (start, end) => {
      const dx = end[0] - start[0];
      const dy = end[1] - start[1];
      const length = Math.hypot(dx, dy);
      return length > 1e-8 ? [dx / length, dy / length] : null;
    };
    const normal = (vector) => [-vector[1], vector[0]];
    const corners = [];
    points.forEach((point, index) => {
      const incoming = index > 0 ? direction(points[index - 1], point) : null;
      const outgoing = index < points.length - 1 ? direction(point, points[index + 1]) : null;
      const first = incoming || outgoing;
      const second = outgoing || incoming;
      if (!first || !second) return;
      const firstNormal = normal(first);
      const secondNormal = normal(second);
      let miter = [firstNormal[0] + secondNormal[0], firstNormal[1] + secondNormal[1]];
      const miterLength = Math.hypot(miter[0], miter[1]);
      if (miterLength < 1e-8) miter = secondNormal;
      else miter = [miter[0] / miterLength, miter[1] / miterLength];
      const denominator = Math.abs(miter[0] * secondNormal[0] + miter[1] * secondNormal[1]);
      const offset = Math.min(half * 6, half / Math.max(denominator, 0.18));
      let capExtension = [0, 0];
      if (index === 0 && outgoing) capExtension = [-outgoing[0] * half, -outgoing[1] * half];
      else if (index === points.length - 1 && incoming) capExtension = [incoming[0] * half, incoming[1] * half];
      const boundaryPoint = [point[0] + capExtension[0], point[1] + capExtension[1]];
      corners.push(
        [boundaryPoint[0] + miter[0] * offset, boundaryPoint[1] + miter[1] * offset],
        [boundaryPoint[0] - miter[0] * offset, boundaryPoint[1] - miter[1] * offset],
      );
    });
    const unique = [];
    corners.forEach((corner) => {
      if (!unique.some((entry) => Math.hypot(entry[0] - corner[0], entry[1] - corner[1]) < 0.5)) unique.push(corner);
    });
    return unique;
  }

  function isWallSnapPrimitive(primitive) {
    return primitive?.style_ref === "wall-cut"
      || ["thick_path", "thick_segments"].includes(primitive?.primitive_type);
  }

  function wallPathBoundaryPolygon(path, thicknessMm) {
    const corners = wallPathBoundaryCorners(path, thicknessMm);
    if (corners.length < 4 || corners.length % 2 !== 0) return [];
    const firstSide = [];
    const secondSide = [];
    for (let index = 0; index < corners.length; index += 2) {
      firstSide.push(corners[index]);
      secondSide.push(corners[index + 1]);
    }
    return [...firstSide, ...secondSide.reverse()];
  }

  function wallPrimitiveBoundaryPolygons(primitive) {
    if (!isWallSnapPrimitive(primitive)) return [];
    const geometry = primitive?.geometry || {};
    let polygons = [];
    if (primitive.primitive_type === "polygon") {
      polygons = [geometry.points_mm || []];
    } else if (primitive.primitive_type === "thick_path") {
      polygons = [wallPathBoundaryPolygon(geometry.path_mm, geometry.thickness_mm)];
    } else if (primitive.primitive_type === "thick_segments") {
      const paths = geometry.paths_mm?.length ? geometry.paths_mm : deriveNetworkPaths(geometry.segments_mm || []);
      polygons = paths.map((path) => wallPathBoundaryPolygon(path, geometry.thickness_mm));
    }
    return polygons
      .map((ring) => (ring || []).map((point) => applyPrimitiveEditPoint(point, primitive)))
      .map((ring) => {
        if (ring.length > 2 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < 0.5) {
          return ring.slice(0, -1);
        }
        return ring;
      })
      .filter((ring) => ring.length >= 3);
  }

  function wallHostSegments(viewport = currentViewport()) {
    if (!viewport) return [];
    const result = [];
    const addPath = (primitive, path, thicknessMm) => {
      const points = normalizedPolygonPoints(path).map((point) => applyPrimitiveEditPoint(point, primitive));
      points.slice(1).forEach((end, index) => {
        const start = points[index];
        const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
        if (length > 1) result.push({
          primitiveRef: primitive.primitive_ref,
          sourcePrimitive: primitive,
          start,
          end,
          length,
          thicknessMm: Math.max(20, Number(thicknessMm) || 120),
        });
      });
    };
    visibleViewportPrimitives(viewport).forEach((sourcePrimitive) => {
      if (!isEditablePrimitive(sourcePrimitive) || !state.visibleLayers.has(sourcePrimitive.layer_ref)) return;
      const primitive = northUpPrimitive(primitiveWithPointGeometry(sourcePrimitive));
      if (!isWallSnapPrimitive(primitive)) return;
      const geometry = primitive.geometry || {};
      if (primitive.primitive_type === "polygon") {
        if (Array.isArray(geometry.reference_start_mm) && Array.isArray(geometry.reference_end_mm)) {
          addPath(primitive, [geometry.reference_start_mm, geometry.reference_end_mm], geometry.thickness_mm || primitive.metadata?.thickness_mm);
          return;
        }
        const frame = polygonFrame(primitive);
        if (!frame) return;
        const start = interpolatePoint(frame.a, frame.d, 0.5);
        const end = interpolatePoint(frame.b, frame.c, 0.5);
        const thickness = Math.hypot(frame.d[0] - frame.a[0], frame.d[1] - frame.a[1]);
        addPath(primitive, [start, end], thickness);
      } else if (primitive.primitive_type === "thick_path") {
        addPath(primitive, geometry.path_mm || [], geometry.thickness_mm);
      } else if (primitive.primitive_type === "thick_segments") {
        (geometry.segments_mm || []).forEach((segment) => addPath(primitive, segment, geometry.thickness_mm));
      }
    });
    return result;
  }

  function closedFacesFromWallSegments(segments, joinTolerance = 25) {
    const sourceSegments = (segments || []).filter((segment) => Array.isArray(segment?.start) && Array.isArray(segment?.end));
    const splitPoints = sourceSegments.map((segment) => [[...segment.start], [...segment.end]]);
    for (let firstIndex = 0; firstIndex < sourceSegments.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < sourceSegments.length; secondIndex += 1) {
        const intersection = finiteSegmentIntersection(sourceSegments[firstIndex], sourceSegments[secondIndex]);
        if (!intersection) continue;
        splitPoints[firstIndex].push(intersection);
        splitPoints[secondIndex].push(intersection);
      }
    }
    const graphSegments = sourceSegments.flatMap((segment, index) => {
      const dx = segment.end[0] - segment.start[0];
      const dy = segment.end[1] - segment.start[1];
      const denominator = dx * dx + dy * dy || 1;
      const ordered = splitPoints[index]
        .map((point) => ({point, ratio: ((point[0] - segment.start[0]) * dx + (point[1] - segment.start[1]) * dy) / denominator}))
        .sort((left, right) => left.ratio - right.ratio)
        .filter((entry, entryIndex, entries) => entryIndex === 0
          || Math.hypot(entry.point[0] - entries[entryIndex - 1].point[0], entry.point[1] - entries[entryIndex - 1].point[1]) > 0.5);
      return ordered.slice(1).map((entry, entryIndex) => ({start: ordered[entryIndex].point, end: entry.point}));
    });
    const nodes = [];
    const nodeIndexFor = (point) => {
      let index = nodes.findIndex((node) => Math.hypot(node.point[0] - point[0], node.point[1] - point[1]) <= joinTolerance);
      if (index >= 0) return index;
      index = nodes.length;
      nodes.push({point: [Number(point[0]), Number(point[1])], neighbours: new Set()});
      return index;
    };
    graphSegments.forEach((segment) => {
      const from = nodeIndexFor(segment.start);
      const to = nodeIndexFor(segment.end);
      if (from === to) return;
      nodes[from].neighbours.add(to);
      nodes[to].neighbours.add(from);
    });

    const visited = new Set();
    const rings = [];
    const directedKey = (from, to) => `${from}>${to}`;
    const twoPi = Math.PI * 2;
    const nextClockwise = (from, at) => {
      const reverseAngle = Math.atan2(nodes[from].point[1] - nodes[at].point[1], nodes[from].point[0] - nodes[at].point[0]);
      const choices = [...nodes[at].neighbours].filter((candidate) => candidate !== from);
      if (!choices.length) return null;
      return choices.map((candidate) => {
        const angle = Math.atan2(nodes[candidate].point[1] - nodes[at].point[1], nodes[candidate].point[0] - nodes[at].point[0]);
        const turn = (reverseAngle - angle + twoPi) % twoPi;
        return {candidate, turn: turn < 1e-9 ? twoPi : turn};
      }).sort((left, right) => left.turn - right.turn)[0].candidate;
    };

    nodes.forEach((node, from) => node.neighbours.forEach((to) => {
      const startKey = directedKey(from, to);
      if (visited.has(startKey)) return;
      const ring = [];
      let previous = from;
      let current = to;
      let closed = false;
      for (let guard = 0; guard <= nodes.length * 4; guard += 1) {
        const key = directedKey(previous, current);
        if (visited.has(key)) break;
        visited.add(key);
        ring.push([...nodes[previous].point]);
        const next = nextClockwise(previous, current);
        if (next === null) break;
        previous = current;
        current = next;
        if (previous === from && current === to) {
          closed = true;
          break;
        }
      }
      const normalized = normalizedPolygonPoints(ring);
      if (closed && normalized.length >= 3 && polygonAreaAndCentroid(normalized).areaMm2 > 10_000) rings.push(normalized);
    }));
    return rings;
  }

  function existingRoomPolygons(viewport = currentViewport()) {
    if (!viewport) return [];
    return visibleViewportPrimitives(viewport).flatMap((sourcePrimitive) => {
      if (!isEditablePrimitive(sourcePrimitive) || !state.visibleLayers.has(sourcePrimitive.layer_ref)) return [];
      const primitive = northUpPrimitive(primitiveWithPointGeometry(sourcePrimitive));
      if (primitive.primitive_type !== "room" && primitive.style_ref !== "room") return [];
      const geometry = primitive.geometry || {};
      if (normalizedPolygonPoints(geometry.points_mm).length >= 3) return [normalizedPolygonPoints(geometry.points_mm)];
      const x = Number(geometry.x_mm);
      const y = Number(geometry.y_mm);
      const width = Number(geometry.width_mm);
      const depth = Number(geometry.depth_mm);
      return [x, y, width, depth].every(Number.isFinite) && width > 0 && depth > 0
        ? [[[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]]]
        : [];
    });
  }

  function closedAreaAtPoint(point) {
    if (!Array.isArray(point)) return null;
    const candidates = [
      ...existingRoomPolygons(),
      ...closedFacesFromWallSegments(wallHostSegments()),
    ].filter((ring) => pointInRing(point, ring));
    return candidates.sort((left, right) => polygonAreaAndCentroid(left).areaMm2 - polygonAreaAndCentroid(right).areaMm2)[0] || null;
  }

  function pointIsNearObjectReference(point) {
    return Boolean(objectSnapEnabled() && objectSnapCandidate({x: point[0], y: point[1]}));
  }

  function segmentProjection(point, segment) {
    const deltaX = segment.end[0] - segment.start[0];
    const deltaY = segment.end[1] - segment.start[1];
    const lengthSquared = deltaX * deltaX + deltaY * deltaY;
    const ratio = lengthSquared <= 1e-9 ? 0 : Math.max(0, Math.min(1,
      ((point.x - segment.start[0]) * deltaX + (point.y - segment.start[1]) * deltaY) / lengthSquared,
    ));
    const centre = [segment.start[0] + deltaX * ratio, segment.start[1] + deltaY * ratio];
    return {
      ...segment,
      ratio,
      centre,
      distance: Math.hypot(point.x - centre[0], point.y - centre[1]),
      unit: segment.length > 1e-9 ? [deltaX / segment.length, deltaY / segment.length] : [1, 0],
    };
  }

  function wallHostCandidate(point) {
    if (!point || !state.camera) return null;
    const pixelTolerance = state.camera.width / Math.max(svg.clientWidth, 1) * 10;
    return wallHostSegments()
      .map((segment) => segmentProjection(point, segment))
      .filter((candidate) => candidate.distance <= candidate.thicknessMm / 2 + pixelTolerance)
      .sort((left, right) => left.distance - right.distance)[0] || null;
  }

  function openingPlacement(host, configuration = state.openingPlacementConfiguration) {
    if (!host) return null;
    const dimensions = state.selectedLibraryVariant?.dimensions || state.selectedLibraryItem?.dimensions || {};
    const widthMm = Math.max(100, Number(configuration?.widthMm) || Number(dimensions.width_mm) || 1000);
    const halfWidth = widthMm / 2;
    const halfDepth = host.thicknessMm / 2;
    const normal = [-host.unit[1], host.unit[0]];
    const start = [host.centre[0] - host.unit[0] * halfWidth, host.centre[1] - host.unit[1] * halfWidth];
    const end = [host.centre[0] + host.unit[0] * halfWidth, host.centre[1] + host.unit[1] * halfWidth];
    return {
      start,
      end,
      points: [
        [start[0] + normal[0] * halfDepth, start[1] + normal[1] * halfDepth],
        [end[0] + normal[0] * halfDepth, end[1] + normal[1] * halfDepth],
        [end[0] - normal[0] * halfDepth, end[1] - normal[1] * halfDepth],
        [start[0] - normal[0] * halfDepth, start[1] - normal[1] * halfDepth],
      ],
      widthMm,
    };
  }

  function openingPlacementKind() {
    return quickToolKindForItem(state.selectedLibraryItem) === "window" ? "window" : "door";
  }

  function syncOpeningPlacementPanel() {
    const panel = document.getElementById("opening-placement-options");
    if (!panel) return;
    const kind = openingPlacementKind();
    const config = state.openingPlacementConfiguration;
    document.getElementById("opening-placement-kind").textContent = kind === "window" ? "FENSTER" : "TÜR";
    document.getElementById("opening-placement-title").textContent = kind === "window" ? "Fenster einsetzen" : "Tür einsetzen";
    document.getElementById("opening-width").value = Math.round(config.widthMm);
    document.getElementById("opening-height").value = Math.round(config.heightMm);
    document.getElementById("opening-sill").value = Math.round(config.sillHeightMm);
    document.getElementById("opening-sill-field").hidden = kind !== "window" || config.floorMode === "floor";
    document.getElementById("window-placement-modes").hidden = kind !== "window";
    document.getElementById("door-placement-modes").hidden = kind !== "door";
    panel.querySelectorAll("[data-opening-floor]").forEach((button) => {
      const active = button.dataset.openingFloor === config.floorMode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    panel.querySelectorAll("[data-opening-operation]").forEach((button) => {
      const active = button.dataset.openingOperation === config.operation;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    panel.querySelectorAll("[data-opening-hinge]").forEach((button) => {
      const active = button.dataset.openingHinge === config.hingeSide;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    panel.querySelectorAll("[data-opening-swing]").forEach((button) => {
      const active = button.dataset.openingSwing === config.swingSide;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function positionOpeningPlacementPanel(host) {
    const panel = document.getElementById("opening-placement-options");
    const workspace = document.querySelector(".workspace");
    const ctm = svg.getScreenCTM();
    if (!panel || !workspace || !ctm || !host?.centre) return;
    const point = svg.createSVGPoint();
    point.x = host.centre[0];
    point.y = host.centre[1];
    const screen = point.matrixTransform(ctm);
    const bounds = workspace.getBoundingClientRect();
    const width = 380;
    panel.style.transform = "none";
    panel.style.left = `${Math.max(10, Math.min(bounds.width - width - 10, screen.x - bounds.left + 22))}px`;
    panel.style.top = `${Math.max(88, Math.min(bounds.height - 270, screen.y - bounds.top - 36))}px`;
  }

  function beginOpeningPlacement(host) {
    if (!host) return;
    const dimensions = state.selectedLibraryVariant?.dimensions || state.selectedLibraryItem?.dimensions || {};
    const kind = openingPlacementKind();
    state.openingPlacementConfiguration = {
      widthMm: Math.max(300, Number(dimensions.width_mm) || (kind === "door" ? 885 : 1000)),
      heightMm: Math.max(300, Number(dimensions.height_mm) || (kind === "door" ? 2010 : 1250)),
      sillHeightMm: Math.max(0, Number(dimensions.sill_height_mm) || 1000),
      floorMode: "sill",
      operation: "fixed",
      hingeSide: "left",
      swingSide: "positive",
    };
    state.pendingOpeningPlacement = {host};
    state.openingHostPreview = host;
    syncOpeningPlacementPanel();
    const panel = document.getElementById("opening-placement-options");
    panel.hidden = false;
    positionOpeningPlacementPanel(host);
    renderPlan();
  }

  function updateOpeningPlacementConfiguration(patch = {}) {
    state.openingPlacementConfiguration = {...state.openingPlacementConfiguration, ...patch};
    if (state.openingPlacementConfiguration.floorMode === "floor") state.openingPlacementConfiguration.sillHeightMm = 0;
    syncOpeningPlacementPanel();
    renderPlan();
  }

  function cancelOpeningPlacement() {
    state.pendingOpeningPlacement = null;
    document.getElementById("opening-placement-options").hidden = true;
    renderPlan();
  }

  function confirmOpeningPlacement() {
    const pending = state.pendingOpeningPlacement;
    const placement = openingPlacement(pending?.host, state.openingPlacementConfiguration);
    const viewport = currentViewport();
    if (!pending?.host || !placement || !viewport) return;
    const parameters = {...state.openingPlacementConfiguration};
    const start = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model: placement.start};
    enqueueDrawCommand(start, placement.end, {
      tool: "opening",
      host: pending.host,
      openingParameters: parameters,
      libraryItem: cloneValue(state.selectedLibraryItem),
      libraryVariant: cloneValue(state.selectedLibraryVariant),
      storeyParameters: cloneValue(activeStoreyParameters()),
    });
    state.pendingOpeningPlacement = null;
    document.getElementById("opening-placement-options").hidden = true;
    renderPlan();
  }

  function pointToSegmentDistance(point, start, end) {
    const deltaX = end[0] - start[0];
    const deltaY = end[1] - start[1];
    const lengthSquared = deltaX * deltaX + deltaY * deltaY;
    if (lengthSquared <= 1e-9) return Math.hypot(point[0] - start[0], point[1] - start[1]);
    const projection = Math.max(0, Math.min(1,
      ((point[0] - start[0]) * deltaX + (point[1] - start[1]) * deltaY) / lengthSquared,
    ));
    return Math.hypot(
      point[0] - (start[0] + projection * deltaX),
      point[1] - (start[1] + projection * deltaY),
    );
  }

  function pointStrictlyInsideWallPolygon(point, ring) {
    for (let index = 0; index < ring.length; index += 1) {
      if (pointToSegmentDistance(point, ring[index], ring[(index + 1) % ring.length]) < 0.75) return false;
    }
    return pointInRing(point, ring);
  }

  function finiteSegmentIntersection(first, second) {
    const p = first.start;
    const q = second.start;
    const r = [first.end[0] - p[0], first.end[1] - p[1]];
    const s = [second.end[0] - q[0], second.end[1] - q[1]];
    const cross = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(cross) < 1e-9) return null;
    const qMinusP = [q[0] - p[0], q[1] - p[1]];
    const firstFactor = (qMinusP[0] * s[1] - qMinusP[1] * s[0]) / cross;
    const secondFactor = (qMinusP[0] * r[1] - qMinusP[1] * r[0]) / cross;
    if (firstFactor < -1e-7 || firstFactor > 1 + 1e-7 || secondFactor < -1e-7 || secondFactor > 1 + 1e-7) return null;
    return [p[0] + firstFactor * r[0], p[1] + firstFactor * r[1]];
  }

  function wallObjectSnapAnchors(viewport, pointer, tolerance) {
    const boundaries = [];
    visibleViewportPrimitives(viewport).forEach((sourcePrimitive) => {
      if (!isEditablePrimitive(sourcePrimitive) || !state.visibleLayers.has(sourcePrimitive.layer_ref)) return;
      const primitive = northUpPrimitive(primitiveWithPointGeometry(sourcePrimitive));
      if (!isWallSnapPrimitive(primitive)) return;
      wallPrimitiveBoundaryPolygons(primitive).forEach((points, polygonIndex) => {
        const boundaryRef = `${primitive.primitive_ref}:${polygonIndex}`;
        const segments = points.map((start, index) => ({
          start,
          end: points[(index + 1) % points.length],
          primitiveRef: primitive.primitive_ref,
          boundaryRef,
        }));
        boundaries.push({points, segments, primitiveRef: primitive.primitive_ref});
      });
    });

    const candidates = [];
    const addCandidate = (point, kind, primitiveRefs) => {
      if (Math.hypot(point[0] - pointer.x, point[1] - pointer.y) > tolerance) return;
      const existing = candidates.find((entry) => Math.hypot(entry.point[0] - point[0], entry.point[1] - point[1]) < 0.5);
      const descriptor = {point, kind, primitiveRef: [...new Set(primitiveRefs)].join("+")};
      if (!existing) candidates.push(descriptor);
      else if (kind === "wall-edge-intersection") Object.assign(existing, descriptor);
    };

    boundaries.forEach((boundary) => {
      boundary.points.forEach((point) => addCandidate(point, "wall-edge-corner", [boundary.primitiveRef]));
    });

    const nearbySegments = boundaries.flatMap((boundary) => boundary.segments).filter((segment) => (
      pointer.x >= Math.min(segment.start[0], segment.end[0]) - tolerance
      && pointer.x <= Math.max(segment.start[0], segment.end[0]) + tolerance
      && pointer.y >= Math.min(segment.start[1], segment.end[1]) - tolerance
      && pointer.y <= Math.max(segment.start[1], segment.end[1]) + tolerance
    ));
    for (let firstIndex = 0; firstIndex < nearbySegments.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < nearbySegments.length; secondIndex += 1) {
        const first = nearbySegments[firstIndex];
        const second = nearbySegments[secondIndex];
        if (first.boundaryRef === second.boundaryRef) continue;
        const intersection = finiteSegmentIntersection(first, second);
        if (intersection) addCandidate(intersection, "wall-edge-intersection", [first.primitiveRef, second.primitiveRef]);
      }
    }

    return candidates.filter((candidate) => !boundaries.some((boundary) => (
      pointStrictlyInsideWallPolygon(candidate.point, boundary.points)
    )));
  }

  function primitiveObjectSnapAnchors(primitive) {
    const geometry = primitive?.geometry || {};
    if (["annotation", "room-label"].includes(primitive?.style_ref) || primitive?.primitive_type === "dimension") return [];
    if (primitive?.primitive_type === "thick_path") {
      return wallPathBoundaryCorners(geometry.path_mm, geometry.thickness_mm)
        .map((point) => ({point, kind: "wall-edge-corner"}));
    }
    if (primitive?.primitive_type === "thick_segments") {
      const paths = geometry.paths_mm?.length ? geometry.paths_mm : deriveNetworkPaths(geometry.segments_mm || []);
      const anchors = paths.flatMap((path) => wallPathBoundaryCorners(path, geometry.thickness_mm));
      const unique = [];
      anchors.forEach((point) => {
        if (!unique.some((entry) => Math.hypot(entry.point[0] - point[0], entry.point[1] - point[1]) < 0.5)) {
          unique.push({point, kind: "wall-edge-corner"});
        }
      });
      return unique;
    }
    return editablePointDescriptors(primitive).map((descriptor) => ({point: descriptor.sourcePoint, kind: descriptor.kind}));
  }

  function primitiveSnapPriority(primitive) {
    const primitiveType = String(primitive?.primitive_type || "");
    const styleRef = String(primitive?.style_ref || "");
    if (["thick_path", "thick_segments"].includes(primitiveType) || styleRef === "wall-cut") return 0;
    if (["door", "window", "opening"].includes(styleRef)) return 1;
    if (["beam", "column", "structure", "stair"].includes(styleRef)) return 2;
    if (["room", "slab", "roof", "room-label", "annotation"].includes(styleRef)) return 4;
    return 3;
  }

  function objectSnapCandidate(point) {
    const viewport = currentViewport();
    if (!viewport || !state.camera) return null;
    const areaDrawing = ["room", "roof"].includes(state.activeTool)
      || (state.activeTool === "dimension" && state.measurementMode === "area");
    const tolerance = state.camera.width / Math.max(svg.clientWidth, 1) * (areaDrawing ? 18 : 14);
    let closest = null;
    const consider = (descriptor, priority = 0) => {
      const anchor = descriptor.point;
      const distance = Math.hypot(anchor[0] - point.x, anchor[1] - point.y);
      if (distance <= tolerance && (
        !closest
        || priority < closest.priority
        || (priority === closest.priority && distance < closest.distance)
      )) {
        closest = {
          point: anchor,
          distance,
          priority,
          primitiveRef: descriptor.primitiveRef,
          kind: descriptor.kind,
        };
      }
    };
    wallObjectSnapAnchors(viewport, point, tolerance).forEach((descriptor) => consider(descriptor, 0));
    if (areaDrawing) return closest;
    visibleViewportPrimitives(viewport).forEach((sourcePrimitive) => {
      if (!isEditablePrimitive(sourcePrimitive) || !state.visibleLayers.has(sourcePrimitive.layer_ref)) return;
      const primitive = northUpPrimitive(primitiveWithPointGeometry(sourcePrimitive));
      if (isWallSnapPrimitive(primitive)) return;
      const priority = primitiveSnapPriority(primitive);
      primitiveObjectSnapAnchors(primitive).forEach((descriptor) => {
        const anchor = applyPrimitiveEditPoint(descriptor.point, primitive);
        consider({...descriptor, point: anchor, primitiveRef: primitive.primitive_ref}, priority);
      });
    });
    return closest;
  }

  function objectSnapEnabled() {
    const control = document.getElementById("object-snap-enabled");
    return control ? control.checked : true;
  }

  function gridSnapEnabled() {
    const control = document.getElementById("snap-enabled");
    return Boolean(control?.checked);
  }

  function areaCloseSnapPoint(point) {
    const measurementArea = state.activeTool === "dimension" && state.measurementMode === "area";
    if (!["room", "roof"].includes(state.activeTool) && !measurementArea || !state.camera) return null;
    const draftPoints = state.activeTool === "roof"
      ? state.roofDraftPoints
      : measurementArea ? state.measurementDraftPoints : state.roomDraftPoints;
    if (draftPoints.length < 3) return null;
    const firstPoint = draftPoints[0];
    const tolerance = state.camera.width / Math.max(svg.clientWidth, 1) * 24;
    return Math.hypot(point.x - firstPoint[0], point.y - firstPoint[1]) <= tolerance
      ? [...firstPoint]
      : null;
  }

  function wallChainCloseSnapPoint(point) {
    if (state.activeTool !== "wall" || !state.camera || !state.wallChainStart || state.wallChainSegmentCount < 2) return null;
    const tolerance = state.camera.width / Math.max(svg.clientWidth, 1) * 20;
    return Math.hypot(point.x - state.wallChainStart[0], point.y - state.wallChainStart[1]) <= tolerance
      ? [...state.wallChainStart]
      : null;
  }

  function alignmentTrackingCandidate(point, anchors, tolerance) {
    let closestX = null;
    let closestY = null;
    (anchors || []).forEach((anchor) => {
      if (!Array.isArray(anchor) || anchor.length < 2) return;
      const dx = Math.abs(Number(anchor[0]) - Number(point.x));
      const dy = Math.abs(Number(anchor[1]) - Number(point.y));
      if (dx <= tolerance && (!closestX || dx < closestX.distance)) closestX = {point: anchor, distance: dx};
      if (dy <= tolerance && (!closestY || dy < closestY.distance)) closestY = {point: anchor, distance: dy};
    });
    if (!closestX && !closestY) return null;
    return {
      point: [closestX ? Number(closestX.point[0]) : Number(point.x), closestY ? Number(closestY.point[1]) : Number(point.y)],
      xAnchor: closestX ? [...closestX.point] : null,
      yAnchor: closestY ? [...closestY.point] : null,
      kind: closestX && closestY ? "alignment-xy" : closestX ? "alignment-x" : "alignment-y",
    };
  }

  function pointTrackingKey(point) {
    return `${Math.round(Number(point?.[0]) * 2) / 2}:${Math.round(Number(point?.[1]) * 2) / 2}`;
  }

  function clearPointTrackingCandidate() {
    if (state.pointTrackingTimer) window.clearTimeout(state.pointTrackingTimer);
    state.pointTrackingTimer = 0;
    state.pointTrackingCandidate = null;
  }

  function resetPointTracking(render = true) {
    clearPointTrackingCandidate();
    state.pointTrackingAnchors = [];
    state.alignmentGuide = null;
    if (render) schedulePlanRender();
  }

  function updatePointTrackingCandidate(snapTarget) {
    const validTarget = state.drawStart && snapTarget?.primitiveRef && !String(snapTarget.kind || "").startsWith("alignment-");
    if (!validTarget) {
      clearPointTrackingCandidate();
      return;
    }
    const point = snapTarget.point;
    const key = pointTrackingKey(point);
    if (state.pointTrackingAnchors.some((anchor) => pointTrackingKey(anchor) === key)) {
      clearPointTrackingCandidate();
      return;
    }
    if (state.pointTrackingCandidate?.key === key) return;
    clearPointTrackingCandidate();
    state.pointTrackingCandidate = {key, point: [...point]};
    state.pointTrackingTimer = window.setTimeout(() => {
      if (!state.drawStart || state.pointTrackingCandidate?.key !== key) return;
      state.pointTrackingAnchors = [...state.pointTrackingAnchors, [...point]].slice(-12);
      state.pointTrackingCandidate = null;
      state.pointTrackingTimer = 0;
      schedulePlanRender();
    }, 240);
  }

  function snappedModelPoint(point) {
    const areaClosePoint = areaCloseSnapPoint(point);
    if (areaClosePoint) {
      state.alignmentGuide = null;
      state.snapTarget = {point: areaClosePoint, kind: "area-close"};
      return areaClosePoint;
    }
    const wallClosePoint = wallChainCloseSnapPoint(point);
    if (wallClosePoint) {
      state.alignmentGuide = null;
      state.snapTarget = {point: wallClosePoint, kind: "wall-chain-close"};
      return wallClosePoint;
    }
    const objectSnap = objectSnapEnabled() ? objectSnapCandidate(point) : null;
    if (objectSnap) {
      state.alignmentGuide = null;
      state.snapTarget = objectSnap;
      return [...objectSnap.point];
    }
    const trackingTolerance = state.camera
      ? state.camera.width / Math.max(svg.clientWidth, 1) * 9
      : 0;
    const alignment = alignmentTrackingCandidate(point, state.pointTrackingAnchors, trackingTolerance);
    if (alignment) {
      state.alignmentGuide = alignment;
      state.snapTarget = alignment;
      return [...alignment.point];
    }
    state.alignmentGuide = null;
    state.snapTarget = null;
    if (!gridSnapEnabled()) return [Math.round(point.x), Math.round(point.y)];
    const step = activeSnapStep();
    return [Math.round(point.x / step) * step, Math.round(point.y / step) * step];
  }

  function activeSnapStep() {
    if (!gridSnapEnabled()) return 1;
    return Math.max(1, Number(document.getElementById("snap-size")?.value) || 100);
  }

  function drawingModelPoint(point, event = null) {
    const model = snappedModelPoint(point);
    if (["area-close", "wall-chain-close"].includes(state.snapTarget?.kind)) return model;
    const orthogonal = Boolean(event?.ctrlKey || event?.metaKey || state.ctrlPressed);
    const diagonal = Boolean(event?.shiftKey || state.shiftPressed);
    if (!state.drawStart || (!orthogonal && !diagonal)) return model;
    const [startX, startY] = state.drawStart.model;
    const deltaX = model[0] - startX;
    const deltaY = model[1] - startY;
    if (deltaX === 0 && deltaY === 0) return model;

    const directions = orthogonal
      ? [[1, 0], [0, 1], [-1, 0], [0, -1]]
      : [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const angleStep = orthogonal ? Math.PI / 2 : Math.PI / 4;
    const directionIndex = ((Math.round(Math.atan2(deltaY, deltaX) / angleStep) % directions.length) + directions.length) % directions.length;
    const [directionX, directionY] = directions[directionIndex];
    const directionScale = directionX * directionX + directionY * directionY;
    const projected = (deltaX * directionX + deltaY * directionY) / directionScale;
    const along = Math.round(projected / activeSnapStep()) * activeSnapStep();
    state.alignmentGuide = null;
    state.snapTarget = null;
    return [startX + directionX * along, startY + directionY * along];
  }

  function refreshDraftAngleConstraint(event = null) {
    if (!state.drawStart || !state.drawPointerRaw) return;
    state.drawCurrent = {model: drawingModelPoint(state.drawPointerRaw, event)};
    schedulePlanRender();
  }

  function schedulePlanRender() {
    if (state.renderScheduled) return;
    state.renderScheduled = true;
    window.requestAnimationFrame(() => {
      state.renderScheduled = false;
      renderPlan();
    });
  }

  function scheduleInteractionRender() {
    if (state.interactionRenderScheduled) return;
    state.interactionRenderScheduled = true;
    window.requestAnimationFrame(() => {
      state.interactionRenderScheduled = false;
      // A complete render includes the interaction layer already.
      if (!state.renderScheduled) renderInteractionOverlay();
    });
  }

  function applyCameraViewBox() {
    if (!state.camera) return;
    const camera = state.camera;
    svg.setAttribute("viewBox", `${camera.x} ${camera.y} ${camera.width} ${camera.height}`);
    const plane = svg.querySelector(".workspace-plane");
    if (plane) {
      Object.entries({x: camera.x, y: camera.y, width: camera.width, height: camera.height})
        .forEach(([key, value]) => plane.setAttribute(key, String(value)));
    }
    if (state.pointerClient && !state.pan && !state.pinch) {
      state.cursorPoint = pointFromEvent(state.pointerClient);
    }
    renderInteractionOverlay();
  }

  function scheduleCameraRender() {
    if (!state.cameraRenderScheduled) {
      state.cameraRenderScheduled = true;
      window.requestAnimationFrame(() => {
        state.cameraRenderScheduled = false;
        applyCameraViewBox();
      });
    }
    if (state.cameraSettleTimer) window.clearTimeout(state.cameraSettleTimer);
    state.cameraSettleTimer = window.setTimeout(() => {
      state.cameraSettleTimer = 0;
      scheduleInteractionRender();
    }, 120);
  }

  function beginPan(event) {
    if (!state.camera) return;
    event.preventDefault();
    state.pan = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      camera: {...state.camera},
    };
    svg.setPointerCapture?.(event.pointerId);
    svg.classList.add("is-panning");
  }

  function updatePan(event) {
    if (!state.pan || state.pan.pointerId !== event.pointerId || state.pinch) return false;
    const dx = event.clientX - state.pan.clientX;
    const dy = event.clientY - state.pan.clientY;
    const start = state.pan.camera;
    state.camera.x = start.x - dx * start.width / Math.max(svg.clientWidth, 1);
    state.camera.y = start.y - dy * start.height / Math.max(svg.clientHeight, 1);
    scheduleCameraRender();
    return true;
  }

  function beginPinch() {
    const points = [...state.touchPoints.values()];
    if (!state.camera || points.length < 2) return;
    const [first, second] = points;
    const rect = svg.getBoundingClientRect();
    const centerX = (first.clientX + second.clientX) / 2;
    const centerY = (first.clientY + second.clientY) / 2;
    const camera = {...state.camera};
    state.pan = null;
    state.pinch = {
      distance: Math.max(1, Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY)),
      camera,
      anchor: {
        x: camera.x + (centerX - rect.left) / Math.max(rect.width, 1) * camera.width,
        y: camera.y + (centerY - rect.top) / Math.max(rect.height, 1) * camera.height,
      },
      rect: {left: rect.left, top: rect.top, width: Math.max(rect.width, 1), height: Math.max(rect.height, 1)},
    };
    svg.classList.add("is-panning");
  }

  function updatePinch() {
    const points = [...state.touchPoints.values()];
    if (!state.pinch || points.length < 2) return false;
    const [first, second] = points;
    const distance = Math.max(1, Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY));
    const centerX = (first.clientX + second.clientX) / 2;
    const centerY = (first.clientY + second.clientY) / 2;
    const start = state.pinch.camera;
    const baseWidth = state.baseCameraWidth || start.width;
    const minWidth = Math.max(50, baseWidth * 0.0001);
    const maxWidth = baseWidth * 40;
    const nextWidth = Math.max(minWidth, Math.min(maxWidth, start.width * state.pinch.distance / distance));
    const factor = nextWidth / start.width;
    const nextHeight = start.height * factor;
    const rect = state.pinch.rect;
    state.camera.x = state.pinch.anchor.x - (centerX - rect.left) / rect.width * nextWidth;
    state.camera.y = state.pinch.anchor.y - (centerY - rect.top) / rect.height * nextHeight;
    state.camera.width = nextWidth;
    state.camera.height = nextHeight;
    scheduleCameraRender();
    return true;
  }

  function endPointer(event) {
    if (event.pointerType === "touch") state.touchPoints.delete(event.pointerId);
    if (svg.hasPointerCapture?.(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    if (finishSelectionDrag(event)) return true;
    if (finishPointModification(event)) return true;
    if (finishParcelGridDrag(event)) return true;
    if (state.pinch) {
      if (state.touchPoints.size < 2) {
        state.pinch = null;
        state.pan = null;
        svg.classList.remove("is-panning");
      }
      return true;
    }
    if (!state.pan || state.pan.pointerId !== event.pointerId) return false;
    state.pan = null;
    svg.classList.remove("is-panning");
    return true;
  }

  function handlePointerMove(event) {
    if (!state.scene) return;
    state.pointerClient = {clientX: event.clientX, clientY: event.clientY};
    state.lastInteractionAt = Date.now();
    if (updateSelectionDrag(event)) return;
    if (updatePointModification(event)) return;
    if (updateParcelGridDrag(event)) return;
    if (event.pointerType === "touch" && state.touchPoints.has(event.pointerId)) {
      state.touchPoints.set(event.pointerId, {clientX: event.clientX, clientY: event.clientY});
      if (updatePinch()) return;
    }
    if (updatePan(event)) return;
    const point = pointFromEvent(event);
    if (!point) return;
    if (state.activeTool === "select" && !state.drawStart && !state.editPlacement) {
      state.cursorPoint = point;
      state.lastPointerModel = point;
      state.snapTarget = null;
      scheduleInteractionRender();
      return;
    }
    if (state.editPlacement) {
      state.cursorPoint = {x: point.x, y: point.y};
      state.lastPointerModel = state.cursorPoint;
      updateEditPlacementPointer(point);
      scheduleInteractionRender();
      return;
    }
    if (state.activeTool === "opening") {
      state.openingHostPreview = wallHostCandidate(point);
      const cursor = state.openingHostPreview?.centre || [point.x, point.y];
      state.snapTarget = state.openingHostPreview
        ? {point: cursor, kind: "wall-host", primitiveRef: state.openingHostPreview.primitiveRef}
        : null;
      state.cursorPoint = {x: cursor[0], y: cursor[1]};
      state.lastPointerModel = state.cursorPoint;
      trackCoordinateReference(cursor);
      scheduleInteractionRender();
      return;
    }
    const polygonDrawing = state.activeTool === "room"
      || (state.activeTool === "dimension" && state.measurementMode === "area");
    const snapped = polygonDrawing ? drawingModelPoint(point, event) : snappedModelPoint(point);
    updatePointTrackingCandidate(state.snapTarget);
    state.cursorPoint = {x: snapped[0], y: snapped[1]};
    state.lastPointerModel = state.cursorPoint;
    trackCoordinateReference(snapped);
    if ((state.activeTool === "roof" && state.roofDraftClosed) || (state.activeTool === "room" && state.pendingStairDraft)) {
      scheduleInteractionRender();
      return;
    }
    if (!state.drawStart) {
      scheduleInteractionRender();
      return;
    }
    state.drawPointerRaw = point;
    state.drawCurrent = {model: polygonDrawing ? snapped : drawingModelPoint(point, event)};
    scheduleInteractionRender();
  }

  function handlePointerDown(event) {
    state.lastInteractionAt = Date.now();
    focusCadCanvas();
    if (!state.scene) return;
    if (event.pointerType === "touch") {
      state.touchPoints.set(event.pointerId, {clientX: event.clientX, clientY: event.clientY});
      svg.setPointerCapture?.(event.pointerId);
      if (state.touchPoints.size === 2) {
        event.preventDefault();
        beginPinch();
        return;
      }
      if (state.touchPoints.size > 2) return;
      if (state.activeTool === "select" && !event.target.closest?.(".primitive")) {
        clearPrimitiveSelection();
        renderPlan();
        renderInspector();
        beginPan(event);
        return;
      }
    }
    if (event.button === 1 || (event.button === 0 && state.spacePressed)) {
      beginPan(event);
      return;
    }
    if (event.button !== 0) return;
    if (state.editPlacement) {
      event.preventDefault();
      const point = pointFromEvent(event);
      if (point) confirmEditPlacement(point);
      return;
    }
    if (startParcelGridDrag(event)) return;
    if (state.activeTool === "select") {
      if (!event.target.closest?.(".primitive")) {
        event.preventDefault();
        beginSelectionDrag(event);
      }
      return;
    }
    event.preventDefault();
    const point = pointFromEvent(event);
    const viewport = currentViewport();
    if (!point || !viewport) return;
    if (state.activeTool === "roof" && state.roofDraftClosed) {
      showMessage("Dachfläche geschlossen · Einstellungen wählen und das Dach berechnen oder das Werkzeug erneut auswählen, um neu zu beginnen.");
      return;
    }
    if (state.activeTool === "opening") {
      if (state.pendingOpeningPlacement) return;
      const host = wallHostCandidate(point);
      const placement = openingPlacement(host);
      if (!host || !placement) {
        showMessage("Fenster und Türen können ausschließlich innerhalb einer vorhandenen Wand platziert werden.");
        return;
      }
      beginOpeningPlacement(host);
      return;
    }
    if (state.activeTool === "room" && state.pendingStairDraft) {
      syncStairOptionsPanel();
      document.getElementById("stair-options").hidden = false;
      showMessage("Treppenbereich geschlossen · Einstellungen prüfen und speichern.");
      return;
    }
    if (state.activeTool === "dimension" && state.measurementMode === "area") {
      const rawPoint = [point.x, point.y];
      if (!state.measurementDraftPoints.length && !pointIsNearObjectReference(rawPoint)) {
        const detectedArea = closedAreaAtPoint(rawPoint);
        if (detectedArea) {
          rememberAreaMeasurement(detectedArea);
          renderPlan();
          showMessage("Geschlossene Fläche erkannt und gemessen.");
          return;
        }
      }
      const model = drawingModelPoint(point, event);
      if (state.measurementDraftPoints.length >= 3 && state.snapTarget?.kind === "area-close") {
        state.drawCurrent = {model: [...state.measurementDraftPoints[0]]};
        completeAreaMeasurement();
        return;
      }
      const previous = state.measurementDraftPoints.at(-1);
      if (previous && Math.hypot(previous[0] - model[0], previous[1] - model[1]) < 0.5) return;
      if (!state.measurementDraftPoints.length) state.drawSessionId += 1;
      state.measurementDraftPoints.push([...model]);
      state.drawStart = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model: [...model]};
      state.drawPointerRaw = point;
      state.drawCurrent = {model: [...model]};
      renderPlan();
      showMessage(state.measurementDraftPoints.length >= 3
        ? "Flächenkontur: ersten Punkt anklicken oder ESC drücken, um zu messen."
        : "Weitere Punkte der Messfläche setzen.");
      return;
    }
    const model = drawingModelPoint(point, event);
    if (["room", "roof"].includes(state.activeTool)) {
      const isRoof = state.activeTool === "roof";
      const draftPoints = isRoof ? state.roofDraftPoints : state.roomDraftPoints;
      if (isRoof ? state.roofSubmissionPending : state.roomSubmissionPending) {
        showMessage(isRoof ? "Das Dach wird gerade berechnet …" : "Der Raum wird gerade übernommen …");
        return;
      }
      if (!isRoof && quickToolKindForItem(state.selectedLibraryItem) !== "stair" && !draftPoints.length
        && !pointIsNearObjectReference([point.x, point.y])) {
        const detectedArea = closedAreaAtPoint([point.x, point.y]);
        if (detectedArea) {
          state.drawSessionId += 1;
          state.roomDraftPoints = detectedArea.map((entry) => [...entry]);
          state.drawStart = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model: [...detectedArea[0]]};
          state.drawCurrent = {model: [...detectedArea[0]]};
          state.drawPointerRaw = null;
          renderPlan();
          completeRoomDrawing();
          return;
        }
      }
      if (draftPoints.length >= 3 && state.snapTarget?.kind === "area-close") {
        state.drawCurrent = {model: [...draftPoints[0]]};
        renderPlan();
        if (isRoof) completeRoofDrawing();
        else completeRoomDrawing();
        return;
      }
      const previous = draftPoints.at(-1);
      if (previous && Math.hypot(previous[0] - model[0], previous[1] - model[1]) < 0.5) {
        showMessage(`Der nächste ${isRoof ? "Dach" : "Raum"}punkt muss vom vorherigen Punkt abweichen.`);
        return;
      }
      if (!draftPoints.length) state.drawSessionId += 1;
      draftPoints.push([...model]);
      state.drawStart = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model: [...model]};
      state.drawPointerRaw = point;
      state.drawCurrent = {model: [...model]};
      renderPlan();
      const noun = isRoof ? "Dachpunkt" : "Raumpunkt";
      showMessage(draftPoints.length >= 3
        ? `${draftPoints.length}. ${noun} gesetzt · ersten Punkt anklicken oder ESC drücken, um die Fläche zu schließen.`
        : `${draftPoints.length}. ${noun} gesetzt · mindestens ${3 - draftPoints.length} weitere${draftPoints.length === 2 ? "n" : ""} Punkt${draftPoints.length === 2 ? "" : "e"} setzen.`);
      return;
    }
    if (!state.drawStart) {
      resetPointTracking(false);
      state.drawSessionId += 1;
      state.drawStart = {sheetRef: state.activeSheetRef, viewportRef: viewport.viewport_ref, model};
      if (state.activeTool === "wall") {
        state.wallChainStart = [...model];
        state.wallChainSegmentCount = 0;
      }
      state.drawPointerRaw = point;
      state.drawCurrent = {model};
      renderPlan();
      showMessage(state.activeTool === "wall"
        ? "Wandstart gesetzt · weitere Punkte setzen · ESC beendet."
        : "Startpunkt gesetzt · Umschalttaste halten: 45°.");
      return;
    }
    if (model[0] === state.drawStart.model[0] && model[1] === state.drawStart.model[1]) {
      showMessage("Start- und Endpunkt dürfen nicht identisch sein.");
      return;
    }
    const start = state.drawStart;
    const tool = state.activeTool;
    const drawSessionId = state.drawSessionId;
    const continuousWall = tool === "wall";
    const closesWallChain = continuousWall && state.wallChainSegmentCount >= 2
      && (state.snapTarget?.kind === "wall-chain-close"
        || Math.hypot(model[0] - state.wallChainStart[0], model[1] - state.wallChainStart[1]) < 0.5);
    if (continuousWall) {
      if (closesWallChain) {
        state.drawStart = null;
        state.drawCurrent = null;
        state.drawPointerRaw = null;
        state.wallChainStart = null;
        state.wallChainSegmentCount = 0;
        resetPointTracking(false);
      } else {
        state.drawStart = {sheetRef: start.sheetRef, viewportRef: start.viewportRef, model, coordinateElevationMm: start.coordinateElevationMm};
        state.wallChainSegmentCount += 1;
        // Der gefangene Knoten ist ab jetzt die einzige Wahrheit. Ohne diese
        // Entkopplung springt die Vorschau beim Loslassen von Strg oder beim Zoom
        // wieder zur ungefangenen Mauskoordinate zurück.
        state.drawPointerRaw = null;
        state.drawCurrent = {model};
      }
      renderPlan();
    } else {
      if (tool === "dimension" && state.measurementMode === "length") {
        completeLengthMeasurement(start.model, model);
        return;
      }
      cancelDrawing(false);
    }
    if (state.activeTool === "selection") {
      state.worldSelection = {
        sheetRef: start.sheetRef,
        viewportRef: start.viewportRef,
        start: start.model,
        end: model,
      };
      const roomButton = document.querySelector('[data-action="create-room"]');
      if (roomButton) roomButton.disabled = projectContext.readOnly;
      renderPlan();
      showMessage("WorldEdit-Bereich gespeichert. Jetzt »Räume« in der Creative Library wählen.");
      return;
    }
    enqueueDrawCommand(start, model, {
      tool,
      continuousWall,
      wallChainClosed: closesWallChain,
      drawSessionId,
      libraryItem: cloneValue(state.selectedLibraryItem),
      libraryVariant: cloneValue(state.selectedLibraryVariant),
      storeyParameters: cloneValue(activeStoreyParameters()),
      coordinateElevationMm: start.coordinateElevationMm,
    });
  }

  function handleWheel(event) {
    if (!state.camera) return;
    state.lastInteractionAt = Date.now();
    event.preventDefault();
    state.pointerClient = {clientX: event.clientX, clientY: event.clientY};
    const camera = state.camera;
    const horizontalGesture = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (horizontalGesture) {
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      camera.x += delta * camera.width / Math.max(svg.clientWidth, 1);
      scheduleCameraRender();
      return;
    }

    const anchor = pointFromEvent(event);
    if (!anchor) return;
    const baseWidth = state.baseCameraWidth || camera.width;
    const minWidth = Math.max(50, baseWidth * 0.0001);
    const maxWidth = baseWidth * 40;
    // Mouse wheels may report lines or pages; trackpads normally report pixels.
    const deltaUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? svg.clientHeight : 1;
    const delta = Math.max(-180, Math.min(180, event.deltaY * deltaUnit));
    const requestedWidth = camera.width * Math.exp(delta * 0.0018);
    const nextWidth = Math.max(minWidth, Math.min(maxWidth, requestedWidth));
    const factor = nextWidth / camera.width;
    camera.x = anchor.x - (anchor.x - camera.x) * factor;
    camera.y = anchor.y - (anchor.y - camera.y) * factor;
    camera.width = nextWidth;
    camera.height *= factor;
    scheduleCameraRender();
  }

  function enqueueDrawCommand(start, end, options = {}) {
    const pendingId = `pending_${Date.now().toString(36)}_${++state.commandSequence}`;
    state.pendingDrawSegments.set(pendingId, {
      id: pendingId,
      sheetRef: start.sheetRef,
      tool: options.tool || state.activeTool,
      start: [...start.model],
      end: [...end],
      thicknessMm: Number(options.host?.thicknessMm) || activeWallThicknessMm(),
    });
    renderPlan();
    state.drawCommandQueue = state.drawCommandQueue
      .then(() => submitDrawCommand(start, end, {...options, pendingId}))
      .catch(handleError)
      .finally(() => {
        state.pendingDrawSegments.delete(pendingId);
        renderPlan();
      });
  }

  async function submitDrawCommand(start, end, options = {}) {
    const commandTool = options.tool || state.activeTool;
    const config = toolConfig[commandTool];
    const documentData = state.input.document;
    const modelStart = northUpPointToModel(start.model);
    const modelEnd = northUpPointToModel(end);
    const payload = {
      contract_version: "cad-command/0.2",
      command: config.command,
      document_ref: documentData.document_ref,
      sheet_ref: start.sheetRef,
      viewport_ref: start.viewportRef,
      base_revision_ref: documentData.source_revision_ref,
      client_command_id: options.pendingId || `local_${Date.now().toString(36)}_${++state.commandSequence}`,
      geometry: {start_mm: modelStart, end_mm: modelEnd},
      parameters: options.storeyParameters || activeStoreyParameters(),
      user_context: {
        source: "vectoplan-cad-browser",
        mode: "core_bridge_prepared",
        core_project_id: projectContext.coreProjectId,
        project_public_id: projectContext.projectPublicId,
      },
    };
    if (Number.isFinite(Number(options.coordinateElevationMm))) {
      payload.parameters.coordinate_elevation_mm = Number(options.coordinateElevationMm);
    }
    if (["create_wall", "create_opening", "place_library_object"].includes(config.command)) {
      const item = options.libraryItem || state.selectedLibraryItem;
      const variant = options.libraryVariant || state.selectedLibraryVariant;
      if (!item || !variant) throw new Error("Kein gültiges Creative-Library-Element ausgewählt.");
      const dimensions = variant.dimensions || item.dimensions || {};
      payload.family_ref = item.family_ref;
      payload.variant_ref = variant.variant_ref;
      payload.parameters.thickness_mm = Number(dimensions.thickness_mm)
        || Number(dimensions.depth_mm)
        || Number(document.getElementById("wall-thickness")?.value)
        || 100;
      payload.parameters.width_mm = Number(dimensions.width_mm) || Math.hypot(modelEnd[0] - modelStart[0], modelEnd[1] - modelStart[1]);
      payload.parameters.height_mm = Number(dimensions.height_mm) || 1000;
      payload.parameters.depth_mm = Number(dimensions.depth_mm) || payload.parameters.thickness_mm;
      if (config.command === "create_opening") {
        const host = options.host;
        const opening = options.openingParameters || {};
        if (!host?.primitiveRef) throw new Error("Fenster und Türen benötigen eine vorhandene Wand als Host.");
        payload.parameters.host_wall_ref = host.primitiveRef;
        payload.parameters.host_wall_thickness_mm = host.thicknessMm;
        payload.parameters.placement_mode = "wall_hosted";
        payload.parameters.thickness_mm = host.thicknessMm;
        payload.parameters.depth_mm = host.thicknessMm;
        payload.parameters.width_mm = Math.max(100, Number(opening.widthMm) || Math.hypot(modelEnd[0] - modelStart[0], modelEnd[1] - modelStart[1]));
        payload.parameters.height_mm = Math.max(100, Number(opening.heightMm) || payload.parameters.height_mm);
        payload.parameters.sill_height_mm = Math.max(0, Number(opening.sillHeightMm) || 0);
        payload.parameters.floor_mode = opening.floorMode || "sill";
        payload.parameters.window_operation = opening.operation || "fixed";
        if (quickToolKindForItem(item) === "door") {
          payload.parameters.door_hinge_side = opening.hingeSide || "left";
          payload.parameters.door_swing_side = opening.swingSide || "positive";
        }
      }
      if (["create_wall", "place_library_object"].includes(config.command)) {
        const edge = wallEdgeGeometry(start.model, end, payload.parameters.thickness_mm);
        if (edge) {
          payload.geometry = {
            start_mm: northUpPointToModel(edge.centreStart),
            end_mm: northUpPointToModel(edge.centreEnd),
            reference_start_mm: modelStart,
            reference_end_mm: modelEnd,
          };
          payload.parameters.reference_line = "wall_outer_edge";
          payload.parameters.reference_edge = "outside";
          payload.parameters.wall_body_side = "inside-left";
          if (config.command === "create_wall") {
            payload.parameters.wall_chain_ref = `wall-chain:${options.drawSessionId || state.drawSessionId}`;
            payload.parameters.wall_join_mode = "automatic_miter";
            payload.geometry.wall_chain_ref = payload.parameters.wall_chain_ref;
            payload.geometry.wall_join_mode = payload.parameters.wall_join_mode;
          }
        }
      }
    }
    if (config.command === "create_section_marker") payload.parameters.label = "A–A";
    const receipt = await dispatchCadCommandRequest(payload);
    publishModelMutation(receipt);
    if (config.command === "create_dimension") publishMeasurementToWorldEdit(payload);
    const sheet = state.input.sheets.find((item) => item.sheet_ref === start.sheetRef);
    if (receipt.preview_element) {
      receipt.preview_element.local_draft = !receipt.accepted;
      if (receipt.accepted) rememberOptimisticElement(start.sheetRef, receipt.preview_element);
      if (sheet) sheet.elements.push(receipt.preview_element);
    }
    if (!receipt.accepted) {
      state.commands.push({receipt, sheetRef: start.sheetRef, element: receipt.preview_element});
      state.redoCommands = [];
    }
    clearPrimitiveSelection();
    await refreshProjection();
    showMessage(receipt.accepted
      ? options.continuousWall
        ? "Wandsegment gespeichert · direkt weiterzeichnen · ESC beendet."
        : `${config.label} gespeichert; 2D und 3D verwenden dasselbe Modell.`
      : options.continuousWall
        ? "Wandsegment lokal angelegt · direkt weiterzeichnen · ESC beendet."
        : `${config.label} angelegt · Modelländerung für Core und 3D vorbereitet.`);
  }

  async function submitRoomCommand(roomDraft = null) {
    const selection = roomDraft || state.worldSelection;
    const item = state.selectedLibraryItem;
    const variant = state.selectedLibraryVariant;
    if (!selection) throw new Error("Keine Raumkontur gezeichnet.");
    if (!item || item.placement_kind !== "room" || !variant) throw new Error("Bitte Raum oder Treppe auswählen.");
    const documentData = state.input.document;
    const displayPoints = normalizedPolygonPoints(selection.points).length >= 3
      ? normalizedPolygonPoints(selection.points)
      : [
        selection.start,
        [selection.end[0], selection.start[1]],
        selection.end,
        [selection.start[0], selection.end[1]],
      ];
    if (displayPoints.length < 3 || polygonAreaAndCentroid(displayPoints).areaMm2 < 1) {
      throw new Error("Die Raumkontur benötigt mindestens drei Punkte und eine geschlossene Fläche.");
    }
    const modelPoints = displayPoints.map(northUpPointToModel);
    const modelStart = modelPoints[0];
    const modelEnd = modelPoints.at(-1);
    state.commandSequence += 1;
    const quickKind = quickToolKindForItem(item);
    const isStair = quickKind === "stair";
    const dimensions = variant.dimensions || item.dimensions || {};
    const payload = {
      contract_version: "cad-command/0.2",
      command: "create_room",
      document_ref: documentData.document_ref,
      sheet_ref: selection.sheetRef,
      viewport_ref: selection.viewportRef,
      base_revision_ref: documentData.source_revision_ref,
      client_command_id: `room_${Date.now().toString(36)}_${state.commandSequence}`,
      geometry: {start_mm: modelStart, end_mm: modelEnd, points_mm: modelPoints},
      family_ref: item.family_ref,
      variant_ref: variant.variant_ref,
      parameters: {
        ...activeStoreyParameters(),
        room_type: isStair ? "stair" : "sonstige",
        label: isStair ? (item.label || "Treppe") : "Raum",
        height_mm: Number(dimensions.height_mm) || 3000,
        ...(isStair ? {
          stair_type: state.stairConfiguration.stairType,
          stair_width_mm: state.stairConfiguration.widthMm,
          stair_tread_count: state.stairConfiguration.treadCount,
          stair_start_side: state.stairConfiguration.startSide,
          stair_end_side: state.stairConfiguration.endSide,
          stair_direction: state.stairConfiguration.direction,
        } : {}),
      },
      user_context: {
        source: "vectoplan-cad-worldedit",
        mode: "core_bridge_prepared",
        core_project_id: projectContext.coreProjectId,
        project_public_id: projectContext.projectPublicId,
      },
    };
    const receipt = await dispatchCadCommandRequest(payload);
    publishModelMutation(receipt);
    if (receipt.accepted) {
      receipt.preview_element.local_draft = false;
      rememberOptimisticElement(selection.sheetRef, receipt.preview_element);
      clearPrimitiveSelection();
      state.worldSelection = null;
      await loadProjectInput({preserveCamera: true, preserveHistory: true, preserveViewState: true});
      selectTool("room");
      showMessage(`${isStair ? "Treppenbereich" : "Raum"} gespeichert; 2D und 3D verwenden dasselbe Modell.`);
      return;
    }
    const sheet = state.input.sheets.find((entry) => entry.sheet_ref === selection.sheetRef);
    sheet.elements.push(receipt.preview_element);
    state.commands.push({receipt, sheetRef: selection.sheetRef, element: receipt.preview_element});
    state.redoCommands = [];
    clearPrimitiveSelection();
    state.worldSelection = null;
    await refreshProjection();
    selectTool("room");
    showMessage(`${isStair ? "Treppenbereich" : "Raum"} angelegt · Modelländerung für Core und 3D vorbereitet.`);
  }

  function roofInputNumber(id, fallback, minimum, maximum, integer = false) {
    const input = document.getElementById(id);
    const parsed = Number(String(input?.value ?? fallback).trim().replace(",", "."));
    const value = Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
    return integer ? Math.round(value) : value;
  }

  function roofRequestForPoints(modelPoints) {
    const edgeOverhangs = String(document.getElementById("roof-edge-overhangs")?.value || "")
      .split(/[;,\s]+/)
      .map((value) => Number(value.replace(",", ".")))
      .filter((value) => Number.isFinite(value) && value >= 0);
    const overhang = {
      default_mm: roofInputNumber("roof-overhang", 500, 0, 5000),
      north_mm: roofInputNumber("roof-overhang-north", 500, 0, 5000),
      east_mm: roofInputNumber("roof-overhang-east", 500, 0, 5000),
      south_mm: roofInputNumber("roof-overhang-south", 500, 0, 5000),
      west_mm: roofInputNumber("roof-overhang-west", 500, 0, 5000),
      ...(edgeOverhangs.length ? {edges_mm: edgeOverhangs} : {}),
    };
    const ridgeValue = String(document.getElementById("roof-ridge-direction")?.value || "auto");
    const ridgeDegrees = roofInputNumber("roof-ridge-degrees", 0, -360, 360);
    return {
      contract_version: "cad-roof-calculation-request/0.1",
      roof_type: String(document.getElementById("roof-tool-type")?.value || state.building?.roofType || "gable"),
      footprint: {outer_ring_mm: modelPoints},
      parameters: {
        pitch_deg: roofInputNumber("roof-pitch", 35, 0, 80, true),
        eaves_height_mm: roofInputNumber("roof-eaves-height", 6000, -100000, 100000),
        ridge_direction: ridgeValue === "degrees" ? ridgeDegrees : ridgeValue,
        overhang_mm: overhang,
        roof_skin_thickness_mm: roofInputNumber("roof-skin-thickness", 200, 20, 500),
        roof_skin_material: String(document.getElementById("roof-skin-material")?.value || "clay-roof-tile"),
        roof_build_up: {
          insulation_mode: String(document.getElementById("roof-insulation-mode")?.value || "between"),
          insulation_thickness_mm: roofInputNumber("roof-skin-thickness", 200, 20, 500),
          sheathing_thickness_mm: roofInputNumber("roof-sheathing-thickness", 22, 8, 80),
          underlay_thickness_mm: roofInputNumber("roof-underlay-thickness", 3, 1, 20),
          counter_batten: {
            width_mm: roofInputNumber("roof-counter-batten-width", 60, 20, 120),
            height_mm: roofInputNumber("roof-counter-batten-height", 40, 20, 100),
          },
          tile_batten: {
            width_mm: roofInputNumber("roof-tile-batten-width", 50, 20, 100),
            height_mm: roofInputNumber("roof-tile-batten-height", 30, 20, 80),
            spacing_mm: roofInputNumber("roof-tile-batten-spacing", 330, 200, 500),
          },
          tile_thickness_mm: roofInputNumber("roof-tile-thickness", 20, 8, 80),
          tile_material_ref: String(document.getElementById("roof-skin-material")?.value || "clay-roof-tile"),
        },
        plateau_width_ratio: roofInputNumber("roof-plateau-ratio", 0.25, 0.05, 0.8),
        mansard_break_ratio: roofInputNumber("roof-mansard-break", 0.38, 0.1, 0.8),
        mansard_lower_pitch_deg: roofInputNumber("roof-mansard-lower-pitch", 70, 10, 85),
        mansard_upper_pitch_deg: roofInputNumber("roof-mansard-upper-pitch", 28, 1, 70),
        hip_end_ratio: roofInputNumber("roof-hip-end-ratio", 0.5, 0.1, 1),
        barrel_rise_mm: roofInputNumber("roof-barrel-rise", 3000, 100, 30000),
        barrel_segment_count: roofInputNumber("roof-barrel-segments", 12, 4, 64, true),
        sawtooth_count: roofInputNumber("roof-sawtooth-count", 3, 1, 20, true),
        sawtooth_pitch_deg: roofInputNumber("roof-sawtooth-pitch", 35, 5, 80),
        structure: {
          rafter: {
            width_mm: roofInputNumber("roof-rafter-width", 80, 20, 1000),
            height_mm: roofInputNumber("roof-rafter-height", 200, 180, 240),
            spacing_mm: roofInputNumber("roof-rafter-spacing", 650, 100, 3000),
            birdsmouth_depth_mm: roofInputNumber("roof-birdsmouth-depth", 30, 20, 50),
          },
          purlin: {
            width_mm: roofInputNumber("roof-purlin-width", 140, 20, 1500),
            height_mm: roofInputNumber("roof-purlin-height", 200, 20, 2000),
            maximum_spacing_mm: roofInputNumber("roof-purlin-spacing", 4500, 250, 10000),
            middle_span_threshold_mm: roofInputNumber("roof-middle-purlin-threshold", 4500, 1000, 15000),
          },
        },
      },
    };
  }

  async function calculateRoofRequest(request) {
    const response = await fetch(`${routePrefix}/automation/roof/calculate`, {
      method: "POST",
      headers: {"Content-Type": "application/json", Accept: "application/json"},
      body: JSON.stringify(request),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true) {
      throw new Error((result.errors || []).join("; ") || result.message || "Dachberechnung fehlgeschlagen.");
    }
    return result;
  }

  function roofElementForRef(primitiveRef) {
    for (const sheet of state.input?.sheets || []) {
      const element = (sheet.elements || []).find((entry) => entry.element_ref === primitiveRef && entry.kind === "roof");
      if (element) return {sheet, element};
    }
    return null;
  }

  function persistentRoofTarget(element) {
    const source = element?.source && typeof element.source === "object" ? element.source : {};
    const objectInstanceId = String(element?.object_instance_id || source.object_instance_id || "").trim();
    const rawAnchor = element?.object_anchor || source.object_anchor;
    if (!objectInstanceId || !rawAnchor || typeof rawAnchor !== "object") return null;
    const anchor = {
      x: Number(rawAnchor.x),
      y: Number(rawAnchor.y),
      z: Number(rawAnchor.z),
    };
    return Object.values(anchor).every(Number.isFinite) ? {objectInstanceId, anchor} : null;
  }

  function primitiveForPersistentRoof(objectInstanceId) {
    return currentViewport()?.primitives?.find((primitive) => (
      String(primitive.metadata?.source?.object_instance_id || "") === objectInstanceId
    )) || null;
  }

  async function recalculateRoofPrimitive(primitiveRef, {recordHistory = false} = {}) {
    const source = sourcePrimitiveForRef(primitiveRef);
    const target = roofElementForRef(primitiveRef);
    if (!source || !target) throw new Error("Das ausgewählte Dach ist nicht als bearbeitbarer CAD-Entwurf verfügbar.");
    const geometry = state.pointGeometryOverrides.get(primitiveRef) || source.geometry || {};
    const sourcePoints = normalizedPolygonPoints(geometry.points_mm);
    if (sourcePoints.length < 3 || polygonAreaAndCentroid(sourcePoints).areaMm2 < 1) {
      throw new Error("Die bearbeitete Dachkontur benötigt mindestens drei Punkte und eine gültige Fläche.");
    }
    const persistentTarget = persistentRoofTarget(target.element);
    const before = recordHistory && !persistentTarget ? editSnapshot() : null;
    const request = roofRequestForPoints(sourcePoints);
    const calculation = await calculateRoofRequest(request);
    if (persistentTarget && projectContext.coreProjectId) {
      const documentData = state.input.document;
      const payload = {
        contract_version: "cad-command/0.2",
        command: "update_roof",
        document_ref: documentData.document_ref,
        sheet_ref: target.sheet.sheet_ref,
        viewport_ref: state.activeViewportRef,
        base_revision_ref: documentData.source_revision_ref,
        client_command_id: `roof_update_${Date.now().toString(36)}_${++state.commandSequence}`,
        geometry: {start_mm: sourcePoints[0], end_mm: sourcePoints.at(-1), points_mm: sourcePoints},
        family_ref: "world-edit.roof",
        variant_ref: calculation.roof_type || "gable",
        parameters: {
          ...activeStoreyParameters(),
          target_object_instance_id: persistentTarget.objectInstanceId,
          target_anchor: persistentTarget.anchor,
          roof_request: request,
          roof_calculation: calculation,
        },
        user_context: {
          source: "vectoplan-cad-roof-tool",
          mode: "persistent-roof-update",
          core_project_id: projectContext.coreProjectId,
          project_public_id: projectContext.projectPublicId,
        },
      };
      const receipt = await dispatchCadCommandRequest(payload);
      publishModelMutation(receipt);
      if (receipt.accepted) {
        state.pointGeometryOverrides.delete(primitiveRef);
        await loadProjectInput({preserveCamera: true, preserveHistory: true, preserveViewState: true});
        const refreshed = primitiveForPersistentRoof(persistentTarget.objectInstanceId);
        setPrimitiveSelection(refreshed ? northUpPrimitive(refreshed) : null);
        renderAll();
        return calculation;
      }
    }
    const roofGeometry = calculation.geometry || {};
    const area = polygonAreaAndCentroid(sourcePoints).areaMm2 / 1_000_000;
    target.element.geometry = {
      ...(target.element.geometry || {}),
      points_mm: cloneValue(roofGeometry.source_footprint_mm || sourcePoints),
      coverage_points_mm: cloneValue(roofGeometry.roof_coverage_polygon_mm || []),
      ridge_line_mm: cloneValue(roofGeometry.ridge_line_mm || []),
      roof_calculation: cloneValue(calculation),
      area_m2: Math.round(area * 100) / 100,
    };
    target.element.roof_type = calculation.roof_type;
    target.element.roof_request = cloneValue(request);
    target.element.roof_calculation = cloneValue(calculation);
    target.element.label = `Parametrisches Dach · ${calculation.roof_type || "gable"}`;
    state.pointGeometryOverrides.delete(primitiveRef);
    await refreshProjection();
    const refreshed = sourcePrimitiveForRef(primitiveRef);
    setPrimitiveSelection(refreshed ? northUpPrimitive(refreshed) : null);
    if (recordHistory && before) {
      state.commands.push({
        kind: "local-edit",
        receipt: {command: {command: "modify_point"}},
        before,
        after: editSnapshot(),
      });
      state.redoCommands = [];
    }
    renderAll();
    return calculation;
  }

  async function submitRoofCommand(roofDraft) {
    if (!roofDraft) throw new Error("Keine Dachkontur gezeichnet.");
    const displayPoints = normalizedPolygonPoints(roofDraft.points);
    if (displayPoints.length < 3 || polygonAreaAndCentroid(displayPoints).areaMm2 < 1) {
      throw new Error("Die Dachkontur benötigt mindestens drei Punkte und eine geschlossene Fläche.");
    }
    const modelPoints = displayPoints.map(northUpPointToModel);
    const request = roofRequestForPoints(modelPoints);
    const calculation = await calculateRoofRequest(request);
    const documentData = state.input.document;
    const payload = {
      contract_version: "cad-command/0.2",
      command: "create_roof",
      document_ref: documentData.document_ref,
      sheet_ref: roofDraft.sheetRef,
      viewport_ref: roofDraft.viewportRef,
      base_revision_ref: documentData.source_revision_ref,
      client_command_id: `roof_${Date.now().toString(36)}_${++state.commandSequence}`,
      geometry: {start_mm: modelPoints[0], end_mm: modelPoints.at(-1), points_mm: modelPoints},
      parameters: {
        ...activeStoreyParameters(),
        roof_request: request,
        roof_calculation: calculation,
      },
      user_context: {
        source: "vectoplan-cad-roof-tool",
        mode: "cad-parametric-local",
        core_project_id: projectContext.coreProjectId,
        project_public_id: projectContext.projectPublicId,
      },
    };
    const receipt = await dispatchCadCommandRequest(payload);
    publishModelMutation(receipt);
    if (receipt.accepted) {
      clearPrimitiveSelection();
      await loadProjectInput({preserveCamera: true, preserveHistory: true, preserveViewState: true});
      selectTool("roof");
      showMessage(`Dach gespeichert: ${calculation.summary?.face_count || 0} Flächen, ${calculation.summary?.rafter_count || 0} Sparren und ${calculation.summary?.purlin_count || 0} Pfetten · 2D und 3D verwenden dasselbe Modell.`);
      return;
    }
    const sheet = state.input.sheets.find((entry) => entry.sheet_ref === roofDraft.sheetRef);
    if (sheet && receipt.preview_element) sheet.elements.push(receipt.preview_element);
    state.commands.push({receipt, sheetRef: roofDraft.sheetRef, element: receipt.preview_element});
    state.redoCommands = [];
    clearPrimitiveSelection();
    await refreshProjection();
    selectTool("roof");
    showMessage(`Dach berechnet: ${calculation.summary?.face_count || 0} Flächen, ${calculation.summary?.rafter_count || 0} Sparren und ${calculation.summary?.purlin_count || 0} Pfetten.`);
  }

  function openRoomLabelEditor(primitive) {
    const panel = document.getElementById("room-label-panel");
    const input = document.getElementById("room-label-input");
    if (!panel || !input) return;
    state.roomLabelEditPrimitive = primitive;
    const currentLabel = String(primitive.text || primitive.metadata?.label || "Raum").split("\n")[0] || "Raum";
    input.value = currentLabel;
    panel.hidden = false;
    input.focus();
    input.select();
  }

  function closeRoomLabelEditor() {
    const panel = document.getElementById("room-label-panel");
    if (panel) panel.hidden = true;
    state.roomLabelEditPrimitive = null;
  }

  async function saveRoomLabelEditor() {
    const primitive = state.roomLabelEditPrimitive;
    const input = document.getElementById("room-label-input");
    if (!primitive || !input) return;
    const currentLabel = String(primitive.text || primitive.metadata?.label || "Raum").split("\n")[0] || "Raum";
    const label = String(input.value || "").trim();
    if (!label || label === currentLabel) {
      closeRoomLabelEditor();
      return;
    }
    closeRoomLabelEditor();
    const item = state.libraryItems.find((entry) => entry.family_ref === primitive.metadata?.family_ref)
      || quickLibraryItem("room");
    const variant = item?.variants?.find((entry) => entry.variant_ref === primitive.metadata?.variant_ref)
      || item?.variants?.find((entry) => entry.is_default)
      || item?.variants?.[0];
    if (!item || !variant) throw new Error("Die Creative-Library-Referenz des Raums ist nicht verfügbar.");
    const geometry = primitive.geometry || {};
    let displayPoints = normalizedPolygonPoints(geometry.points_mm);
    if (displayPoints.length < 3) {
      const x = Number(geometry.x_mm) || 0;
      const y = Number(geometry.y_mm) || 0;
      const width = Number(geometry.width_mm) || 1;
      const depth = Number(geometry.depth_mm) || 1;
      displayPoints = [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]];
    }
    const modelPoints = displayPoints.map(northUpPointToModel);
    const documentData = state.input.document;
    const payload = {
      contract_version: "cad-command/0.2",
      command: "update_room",
      document_ref: documentData.document_ref,
      sheet_ref: state.activeSheetRef,
      viewport_ref: state.activeViewportRef,
      base_revision_ref: documentData.source_revision_ref,
      client_command_id: `room_label_${Date.now().toString(36)}_${++state.commandSequence}`,
      geometry: {start_mm: modelPoints[0], end_mm: modelPoints.at(-1), points_mm: modelPoints},
      family_ref: item.family_ref,
      variant_ref: variant.variant_ref,
      parameters: {
        ...activeStoreyParameters(),
        target_element_ref: primitive.metadata?.element_ref || primitive.primitive_ref,
        room_type: primitive.metadata?.room_type || "sonstige",
        label,
        height_mm: Number(geometry.height_mm) || Number(activeStoreyParameters().storey_height_mm) || 2770,
      },
      user_context: {
        source: "vectoplan-cad-room-label",
        mode: "core_bridge_prepared",
        core_project_id: projectContext.coreProjectId,
        project_public_id: projectContext.projectPublicId,
      },
    };
    const receipt = await dispatchCadCommandRequest(payload);
    publishModelMutation(receipt);
    if (receipt.accepted) {
      await loadProjectInput({preserveCamera: true, preserveHistory: true, preserveViewState: true});
    } else {
      const sheet = state.input.sheets.find((entry) => entry.sheet_ref === state.activeSheetRef);
      const sourceRef = primitive.metadata?.element_ref || primitive.primitive_ref;
      receipt.preview_element.element_ref = sourceRef;
      const index = sheet?.elements?.findIndex((element) => element.element_ref === sourceRef) ?? -1;
      if (index >= 0) sheet.elements.splice(index, 1, receipt.preview_element);
      else sheet?.elements?.push(receipt.preview_element);
      state.commands.push({receipt, sheetRef: state.activeSheetRef, element: receipt.preview_element});
      state.redoCommands = [];
      await refreshProjection();
    }
    clearPrimitiveSelection();
    showMessage(`Raumbezeichnung in „${label}“ geändert.`);
  }

  function publishModelMutation(receipt) {
    const detail = {
      contract_version: "vectoplan-cad-model-event/0.1",
      core_project_id: projectContext.coreProjectId,
      project_public_id: projectContext.projectPublicId,
      command: receipt.command,
      mutation_intent: receipt.mutation_intent,
      preview_element: receipt.preview_element,
    };
    window.dispatchEvent(new CustomEvent("vectoplan-cad:model-command", {detail}));
    if (window.parent === window) return;
    let targetOrigin = window.location.origin;
    try {
      if (document.referrer) targetOrigin = new URL(document.referrer).origin;
    } catch (_error) {}
    window.parent.postMessage({
      type: "vectoplan-cad:model-command",
      kind: "vectoplan-cad:model-command",
      source: "vectoplan-cad",
      detail,
    }, targetOrigin);
  }

  function publishMeasurementToWorldEdit(command) {
    const start = command?.geometry?.start_mm;
    const end = command?.geometry?.end_mm;
    if (!Array.isArray(start) || !Array.isArray(end)) return;
    const detail = {
      contract_version: "vectoplan-cad-worldedit-measurement/0.1",
      core_project_id: projectContext.coreProjectId,
      project_public_id: projectContext.projectPublicId,
      storey_id: command.parameters?.storey_id || activeBuildingStorey()?.id || "ground_floor",
      start_mm: [Number(start[0]) || 0, Number(start[1]) || 0],
      end_mm: [Number(end[0]) || 0, Number(end[1]) || 0],
      base_y: Number(command.parameters?.base_y) || 1,
      length_mm: Math.hypot((Number(end[0]) || 0) - (Number(start[0]) || 0), (Number(end[1]) || 0) - (Number(start[1]) || 0)),
    };
    window.dispatchEvent(new CustomEvent("vectoplan-cad:worldedit-measurement", {detail}));
    window.parent?.postMessage({
      type: "vectoplan-cad:worldedit-measurement",
      kind: "vectoplan-cad:worldedit-measurement",
      source: "vectoplan-cad",
      detail,
    }, "*");
  }

  function publishAreaMeasurementToWorldEdit(points) {
    const modelPoints = normalizedPolygonPoints(points).map(northUpPointToModel);
    if (modelPoints.length < 3) return;
    const detail = {
      contract_version: "vectoplan-cad-worldedit-measurement/0.2",
      measurement_type: "area",
      core_project_id: projectContext.coreProjectId,
      project_public_id: projectContext.projectPublicId,
      storey_id: activeBuildingStorey()?.id || "ground_floor",
      points_mm: modelPoints,
      area_m2: polygonAreaAndCentroid(points).areaMm2 / 1_000_000,
      base_y: 1,
    };
    window.dispatchEvent(new CustomEvent("vectoplan-cad:worldedit-measurement", {detail}));
    window.parent?.postMessage({
      type: "vectoplan-cad:worldedit-measurement",
      kind: "vectoplan-cad:worldedit-measurement",
      source: "vectoplan-cad",
      detail,
    }, "*");
  }

  async function undo() {
    const entry = state.commands.pop();
    if (!entry) return;
    if (entry.kind === "local-edit") {
      state.redoCommands.push(entry);
      restoreEditSnapshot(entry.before);
      showMessage(`${commandLabel(entry.receipt.command.command)} rückgängig gemacht.`);
      return;
    }
    const sheet = state.input.sheets.find((item) => item.sheet_ref === entry.sheetRef);
    sheet.elements = sheet.elements.filter((element) => element.element_ref !== entry.element.element_ref);
    state.redoCommands.push(entry);
    clearPrimitiveSelection();
    await refreshProjection();
    showMessage(`${commandLabel(entry.receipt.command.command)} rückgängig gemacht.`);
  }

  async function redo() {
    const entry = state.redoCommands.pop();
    if (!entry) return;
    if (entry.kind === "local-edit") {
      state.commands.push(entry);
      restoreEditSnapshot(entry.after);
      showMessage(`${commandLabel(entry.receipt.command.command)} wiederhergestellt.`);
      return;
    }
    const sheet = state.input.sheets.find((item) => item.sheet_ref === entry.sheetRef);
    sheet.elements.push(entry.element);
    state.commands.push(entry);
    clearPrimitiveSelection();
    await refreshProjection();
    showMessage(`${commandLabel(entry.receipt.command.command)} wiederhergestellt.`);
  }

  function syncHistoryButtons() {
    const undoButton = document.querySelector('[data-action="undo"]');
    const redoButton = document.querySelector('[data-action="redo"]');
    if (undoButton) undoButton.disabled = state.commands.length === 0;
    if (redoButton) redoButton.disabled = state.redoCommands.length === 0;
  }

  function isEditableTarget(target) {
    return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
  }

  function isCadDeleteEvent(event) {
    const key = String(event.key || "").toLowerCase();
    return key === "delete" || key === "del" || key === "entf"
      || event.code === "Delete" || Number(event.keyCode || event.which) === 46;
  }

  function focusCadCanvas() {
    if (isEditableTarget(document.activeElement)) document.activeElement.blur();
    svg.focus({preventScroll: true});
  }

  function syncPanelButtons() {
    const inspectorOpen = app.classList.contains("is-right-open");
    const compactLayout = window.matchMedia("(max-width: 1020px)").matches;
    const rightPanel = document.getElementById("right-panel");
    const backdrop = document.querySelector(".panel-backdrop");
    const toggle = document.querySelector('[data-action="toggle-inspector"]');
    if (!toggle || !rightPanel || !backdrop) return;
    toggle.setAttribute("aria-expanded", String(inspectorOpen));
    rightPanel.inert = compactLayout && !inspectorOpen;
    if (compactLayout) rightPanel.setAttribute("aria-hidden", String(!inspectorOpen));
    else rightPanel.removeAttribute("aria-hidden");
    backdrop.tabIndex = inspectorOpen ? 0 : -1;
  }

  function closePanels() {
    app.classList.remove("is-right-open");
    syncPanelButtons();
  }

  function toggleInspector() {
    app.classList.toggle("is-right-open");
    syncPanelButtons();
  }
  function handleResize() {
    if (window.innerWidth > 1020) closePanels();
    if (!state.camera) return;
    if (state.planOverview) {
      state.camera = planOverviewCamera();
      renderPlan();
      return;
    }
    const centerY = state.camera.y + state.camera.height / 2;
    const aspect = Math.max(svg.clientWidth, 1) / Math.max(svg.clientHeight, 1);
    state.camera.height = state.camera.width / aspect;
    state.camera.y = centerY - state.camera.height / 2;
    renderPlan();
  }

  function bindEvents() {
    document.getElementById("cad-show-crosshair")?.addEventListener("change", (event) => {
      svg.classList.toggle("is-crosshair-hidden", !event.target.checked);
      scheduleInteractionRender();
    });
    document.getElementById("cad-strong-lines")?.addEventListener("change", (event) => {
      svg.classList.toggle("is-strong-lines", event.target.checked);
    });
    document.querySelector('[data-action="fit-model"]')?.addEventListener("click", () => fitGroundFloor());
    ["zoom-in", "zoom-out"].forEach((action) => {
      document.querySelector(`[data-action="${action}"]`)?.addEventListener("click", () => {
        const rect = svg.getBoundingClientRect();
        handleWheel({clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
          deltaX: 0, deltaY: action === "zoom-in" ? -180 : 180, deltaMode: 0, preventDefault() {}});
      });
    });
    document.getElementById("cad-bridge-documents")?.addEventListener("change", (event) => {
      openBridgeDocument(event.target.value).catch(handleError);
    });
    document.getElementById("cad-bridge-file")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file || projectContext.readOnly) return;
      const status = document.getElementById("cad-bridge-status");
      event.target.disabled = true;
      if (status) status.textContent = "Datei wird geprüft und im Core gespeichert …";
      try {
        const body = new FormData();
        body.append("file", file);
        const result = await fetchJson(`${routePrefix}/core/projects/${encodeURIComponent(projectContext.coreProjectId)}/imports/bridge`, {method: "POST", body});
        await loadBridgeDocuments();
        await openBridgeDocument(result.document.documentId);
        document.getElementById("cad-bridge-documents").value = result.document.documentId;
      } catch (error) {
        if (status) status.textContent = `Import fehlgeschlagen: ${error.message}`;
        handleError(error);
      } finally {
        event.target.disabled = projectContext.readOnly;
        event.target.value = "";
      }
    });
    document.getElementById("cad-coordinate-bar")?.addEventListener("submit", confirmCoordinateInput);
    document.querySelector('[data-action="reset-coordinates"]')?.addEventListener("click", () => resetCoordinateInput());
    document.querySelectorAll("[data-coordinate-axis]").forEach((input) => {
      input.addEventListener("focus", () => {
        if (!state.coordinateInput.reference) {
          const reference = state.drawStart?.model
            || (state.lastPointerModel ? [state.lastPointerModel.x, state.lastPointerModel.y] : null)
            || (state.cursorPoint ? [state.cursorPoint.x, state.cursorPoint.y] : null);
          if (reference) state.coordinateInput.reference = [...reference];
        }
      });
      input.addEventListener("input", () => {
        state.coordinateInput.locked = [...document.querySelectorAll("[data-coordinate-axis]")]
          .some((entry) => String(entry.value || "").trim() !== "");
        updateCoordinateTarget();
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Tab") {
          const axes = [...document.querySelectorAll("[data-coordinate-axis]")];
          const currentIndex = axes.indexOf(input);
          const nextIndex = currentIndex + (event.shiftKey ? -1 : 1);
          if (nextIndex >= 0 && nextIndex < axes.length) {
            event.preventDefault();
            axes[nextIndex].focus({preventScroll: true});
            axes[nextIndex].select();
            return;
          }
        }
        if (isCadEscapeEvent(event)) {
          handleCadEscape(event);
        }
      });
    });
    document.getElementById("measurement-mode")?.addEventListener("change", (event) => {
      state.measurementMode = event.target.value === "area" ? "area" : "length";
      clearMeasurementResults();
      cancelDrawing(false, true);
      syncMeasurementOptionsPanel();
      renderPlan();
      document.getElementById("coordinate-x")?.focus({preventScroll: true});
    });
    svg.addEventListener("pointermove", handlePointerMove);
    svg.addEventListener("pointerdown", focusCadCanvas, true);
    svg.addEventListener("pointerdown", handlePointerDown);
    svg.addEventListener("pointerup", endPointer);
    svg.addEventListener("pointercancel", endPointer);
    svg.addEventListener("pointerleave", () => {
      state.pointerClient = null;
      updatePointTrackingCandidate(null);
      state.alignmentGuide = null;
      if (state.drawStart || state.pan || state.selectionDrag || state.editPlacement) {
        scheduleInteractionRender();
        return;
      }
      state.cursorPoint = null;
      state.snapTarget = null;
      scheduleInteractionRender();
    });
    svg.addEventListener("wheel", handleWheel, {passive: false});
    svg.addEventListener("auxclick", (event) => {
      if (event.button === 1) event.preventDefault();
    });
    svg.addEventListener("contextmenu", (event) => {
      if (state.editPlacement) {
        event.preventDefault();
        cancelEditPlacement(true);
        return;
      }
      if (!state.drawStart) return;
      event.preventDefault();
      cancelDrawing(true, true);
    });
    document.querySelector('[data-action="toggle-building"]')?.addEventListener("click", toggleBuildingPanel);
    document.getElementById("building-type")?.addEventListener("change", (event) => {
      if (!state.building) return;
      state.building.buildingType = event.target.value;
      publishBuildingDraft();
      syncPlanWorkspacePanel();
      if (state.planOverview) renderPlan();
    });
    document.getElementById("roof-type")?.addEventListener("change", (event) => {
      if (!state.building) return;
      state.building.roofType = event.target.value;
      publishBuildingDraft();
    });
    document.querySelectorAll('[data-action="add-storey"]').forEach((button) => {
      button.addEventListener("click", () => addBuildingStorey(button.dataset.storeyKind));
    });
    document.querySelector('[data-action="toggle-inspector"]')?.addEventListener("click", toggleInspector);
    document.querySelectorAll('[data-action="close-panels"]').forEach((button) => button.addEventListener("click", closePanels));
    syncPanelButtons();
    document.querySelector('[data-action="undo"]')?.addEventListener("click", () => undo().catch(handleError));
    document.querySelector('[data-action="redo"]')?.addEventListener("click", () => redo().catch(handleError));
    document.querySelectorAll("[data-tool]").forEach((button) => {
      button.addEventListener("click", () => selectTool(button.dataset.tool));
    });
    document.querySelectorAll("[data-quick-tool]").forEach((button) => {
      button.addEventListener("click", () => activateQuickTool(button.dataset.quickTool));
    });
    document.querySelectorAll('[data-action="toggle-library"]').forEach((button) => {
      button.addEventListener("click", toggleLibrary);
    });
    document.querySelectorAll("[data-edit-action]").forEach((button) => {
      button.addEventListener("click", (event) => handleEditAction(button.dataset.editAction, event));
    });
    document.querySelector('[data-action="cancel-edit-placement"]')?.addEventListener("click", () => cancelEditPlacement(true));
    document.querySelectorAll("[data-view-action]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.viewAction === "plan-overview") togglePlanOverview();
      });
    });
    document.getElementById("plan-phase")?.addEventListener("change", (event) => {
      state.planPhase = event.target.value;
      syncPlanWorkspacePanel();
      renderPlan();
    });
    document.getElementById("plan-content")?.addEventListener("change", (event) => {
      state.planContent = event.target.value;
      state.planViewSelection = planViewOptions(state.planContent)[0]?.value || "all";
      syncPlanWorkspacePanel();
      renderPlan();
    });
    document.getElementById("plan-view-selection")?.addEventListener("change", (event) => {
      state.planViewSelection = event.target.value;
      if (state.planContent === "floor_plans" && state.planViewSelection !== state.building?.activeStoreyId) {
        selectBuildingStorey(state.planViewSelection);
      }
      renderPlan();
    });
    document.querySelectorAll("[data-plan-action]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!state.planOverview) return;
        if (button.dataset.planAction === "auto-dimensions") toggleAutomaticDimensions().catch(handleError);
        if (button.dataset.planAction === "auto-section") {
          try { toggleAutomaticSection(); } catch (error) { handleError(error); }
        }
      });
    });
    document.querySelector('[data-action="close-distort"]')?.addEventListener("click", () => {
      document.getElementById("distort-panel").hidden = true;
    });
    document.querySelector('[data-action="apply-distort"]')?.addEventListener("click", applyDistort);
    document.querySelector('[data-action="save-room-label"]')?.addEventListener("click", () => saveRoomLabelEditor().catch(handleError));
    document.querySelector('[data-action="cancel-room-label"]')?.addEventListener("click", closeRoomLabelEditor);
    document.querySelector('[data-action="close-door-options"]')?.addEventListener("click", () => {
      document.getElementById("door-options").hidden = true;
    });
    document.querySelectorAll("[data-door-hinge]").forEach((button) => {
      button.addEventListener("click", () => updateSelectedDoorConfiguration({hingeSide: button.dataset.doorHinge}));
    });
    document.querySelectorAll("[data-door-swing]").forEach((button) => {
      button.addEventListener("click", () => updateSelectedDoorConfiguration({swingSide: button.dataset.doorSwing}));
    });
    const bindDoorDimension = (id, field, minimum, fallback) => {
      const input = document.getElementById(id);
      if (!input) return;
      const commit = () => updateSelectedDoorConfiguration({
        [field]: Math.max(minimum, Math.min(5000, Number(input.value) || fallback)),
      });
      input.addEventListener("change", commit);
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        commit();
        input.select();
      });
    };
    bindDoorDimension("door-width", "widthMm", 400, 885);
    bindDoorDimension("door-height", "heightMm", 1000, 2010);
    document.getElementById("opening-width")?.addEventListener("input", (event) => {
      updateOpeningPlacementConfiguration({widthMm: Math.max(300, Number(event.target.value) || 300)});
    });
    document.getElementById("opening-height")?.addEventListener("input", (event) => {
      updateOpeningPlacementConfiguration({heightMm: Math.max(300, Number(event.target.value) || 300)});
    });
    document.getElementById("opening-sill")?.addEventListener("input", (event) => {
      updateOpeningPlacementConfiguration({sillHeightMm: Math.max(0, Number(event.target.value) || 0)});
    });
    document.querySelectorAll("[data-opening-floor]").forEach((button) => {
      button.addEventListener("click", () => updateOpeningPlacementConfiguration({floorMode: button.dataset.openingFloor}));
    });
    document.querySelectorAll("[data-opening-operation]").forEach((button) => {
      button.addEventListener("click", () => updateOpeningPlacementConfiguration({operation: button.dataset.openingOperation}));
    });
    document.querySelectorAll("[data-opening-hinge]").forEach((button) => {
      button.addEventListener("click", () => updateOpeningPlacementConfiguration({hingeSide: button.dataset.openingHinge}));
    });
    document.querySelectorAll("[data-opening-swing]").forEach((button) => {
      button.addEventListener("click", () => updateOpeningPlacementConfiguration({swingSide: button.dataset.openingSwing}));
    });
    document.querySelectorAll('[data-action="cancel-opening-placement"]').forEach((button) => button.addEventListener("click", cancelOpeningPlacement));
    document.querySelector('[data-action="confirm-opening-placement"]')?.addEventListener("click", confirmOpeningPlacement);
    document.querySelectorAll("#stair-options input, #stair-options select").forEach((control) => {
      control.addEventListener("change", updateStairConfiguration);
      if (control instanceof HTMLInputElement && control.type === "number") {
        control.addEventListener("wheel", (event) => {
          event.preventDefault();
          const step = Number(control.step) || 1;
          const minimum = Number.isFinite(Number(control.min)) ? Number(control.min) : -Infinity;
          const maximum = Number.isFinite(Number(control.max)) ? Number(control.max) : Infinity;
          control.value = String(Math.max(minimum, Math.min(maximum, (Number(control.value) || 0) + (event.deltaY < 0 ? step : -step))));
          updateStairConfiguration();
        }, {passive: false});
      }
    });
    document.querySelector('[data-action="cancel-stair"]')?.addEventListener("click", cancelStairConfiguration);
    document.querySelector('[data-action="finish-stair"]')?.addEventListener("click", finishStairConfiguration);
    document.getElementById("room-label-input")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveRoomLabelEditor().catch(handleError);
      }
    });
    document.getElementById("library-search")?.addEventListener("input", (event) => {
      state.libraryQuery = event.target.value;
      renderLibraryGrid();
    });
    document.getElementById("library-variant")?.addEventListener("change", (event) => {
      state.selectedLibraryVariant = state.selectedLibraryItem?.variants?.find((entry) => entry.variant_ref === event.target.value) || null;
      syncLibrarySelectionUi();
      renderLibraryGrid();
    });
    document.querySelector('[data-action="create-room"]')?.addEventListener("click", () => submitRoomCommand().catch(handleError));
    document.querySelector('[data-action="finish-roof"]')?.addEventListener("click", () => completeRoofDrawing());
    document.querySelectorAll("[data-roof-input]").forEach((input) => {
      input.addEventListener("change", () => {
        const primitive = selectedSourcePrimitive();
        if (!primitive || (primitive.source_kind !== "roof" && primitive.style_ref !== "roof")) return;
        showMessage("Dachparameter geändert · 2D-Geometrie und Tragwerk werden aktualisiert …");
        recalculateRoofPrimitive(primitive.primitive_ref, {recordHistory: true}).then((calculation) => {
          showMessage(`Dachparameter übernommen: ${calculation.roof_type}, ${calculation.normalized_request?.parameters?.pitch_deg || 0}°.`);
        }).catch(handleError);
      });
    });
    window.addEventListener("resize", handleResize);
    window.addEventListener("message", (event) => {
      if (event.source !== window.parent) return;
      const data = event.data && typeof event.data === "object" ? event.data : {};
      if (String(data.type || data.kind || "") === "vectoplan-app:workspace-visibility") {
        state.workspaceVisible = data.visible !== false;
        return;
      }
      if (String(data.type || data.kind || "") !== "vectoplan-app:parcel-selection-sync") return;
      const selection = normalizeParcelSelection(data.detail || data);
      if (!selection) return;
      const previousSignature = parcelSelectionSignature();
      state.parcelSelection = selection;
      if (state.scene) renderPlan();
      if (previousSignature !== parcelSelectionSignature()) scheduleParcelProjectionReload();
    });
    window.addEventListener("keydown", handleCadEscape, true);
    window.addEventListener("keyup", suppressCadEscapeKeyup, true);
    window.addEventListener("keydown", (event) => {
      if (event.key === "Shift" && !isEditableTarget(event.target)) {
        state.shiftPressed = true;
        refreshDraftAngleConstraint(event);
      }
      if (event.key === "Control" && !isEditableTarget(event.target)) {
        state.ctrlPressed = true;
        refreshDraftAngleConstraint(event);
      }
      if (event.code === "Space" && !isEditableTarget(event.target)) {
        event.preventDefault();
        state.spacePressed = true;
        svg.classList.add("is-pan-ready");
      }
      if (!isEditableTarget(event.target) && isCadDeleteEvent(event) && selectedPrimitiveCount() && !state.editPlacement) {
        event.preventDefault();
        handleEditAction("delete", event);
      }
      if (!isEditableTarget(event.target) && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
        event.preventDefault();
        copySelectedPrimitive();
      }
      if (!isEditableTarget(event.target) && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "x") {
        event.preventDefault();
        copySelectedPrimitive({cut: true});
      }
      if (!isEditableTarget(event.target) && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
        event.preventDefault();
        pasteClipboard();
      }
      if (!isEditableTarget(event.target) && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "r") {
        event.preventDefault();
        handleEditAction("rotate", event);
      }
      if (!isEditableTarget(event.target) && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        handleEditAction("move", event);
      }
      if (!isEditableTarget(event.target) && event.key === "Enter" && state.editPlacement) {
        event.preventDefault();
        confirmEditPlacement();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo().catch(handleError);
        else undo().catch(handleError);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo().catch(handleError);
      }
    }, true);
    window.addEventListener("keyup", (event) => {
      if (event.key === "Shift") {
        state.shiftPressed = false;
        refreshDraftAngleConstraint(event);
      }
      if (event.key === "Control") {
        state.ctrlPressed = false;
        refreshDraftAngleConstraint(event);
      }
      if (event.code === "Space") {
        state.spacePressed = false;
        svg.classList.remove("is-pan-ready");
      }
    });
    window.addEventListener("blur", () => {
      state.spacePressed = false;
      state.shiftPressed = false;
      state.ctrlPressed = false;
      state.pan = null;
      state.pinch = null;
      state.selectionDrag = null;
      state.touchPoints.clear();
      svg.classList.remove("is-pan-ready", "is-panning");
    });
  }

  function handleError(error) {
    console.error(error);
    showMessage(`Fehler: ${error.message}`, 6000);
  }

  async function init() {
    bindEvents();
    syncEditToolButtons();
    try {
      window.parent?.postMessage({
        type: "vectoplan-cad:parcel-selection-request",
        kind: "vectoplan-cad:parcel-selection-request",
        source: "vectoplan-cad",
        detail: {projectPublicId: projectContext.projectPublicId},
      }, "*");
    } catch (_error) {}
    selectTool("select");
    await loadBootstrap();
    await loadPlanRules();
    await loadLibraryCatalog();
    if (projectContext.coreProjectId) {
      await loadProjectInput();
      startSharedModelPolling();
      loadBridgeDocuments().catch((error) => {
        const status = document.getElementById("cad-bridge-status");
        if (status) status.textContent = error.message;
      });
      return;
    }
    if (projectContext.sampleRequested && state.bootstrap?.mock_mode) {
      await loadTestInput();
      return;
    }
    throw new Error("Kein Core-Projekt übergeben. Öffne CAD über ein VectoPlan-Projekt oder nutze ?sample=1 für das Muster.");
  }

  init().catch(handleError);
})();
