from pathlib import Path
import json,sys,math
from shapely.ops import polygonize
from shapely.geometry import LineString, Polygon, shape
root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'services/vectoplan-core'))
from src.construction import build_construction_model
from src.conversion.construction_to_2d import build_projection_from_construction_model
from src.conversion.world_context_to_2d import append_world_context
context=json.loads((root/'tmp/site-context.json').read_text(encoding='utf-8'))
frame=context['coordinateFrame']; origin=frame['storageOrigin']
def lonlat(p):
    return [(p[0]+origin['x'])/frame['worldWidthCells']*360+frame.get('centralMeridianDegrees',0),
            (p[1]+origin['z'])/frame['worldHeightCells']*180]
parcel_rings=[]
lines=[]
for overlay in context['overlays']:
    if 'parcel' not in overlay.get('id',''):continue
    for ring in overlay['geometry'].get('coordinates',[]):
        if len(ring)>1:lines.append(LineString(ring))
        if len(ring)<4 or len(ring[0])!=2 or math.dist(ring[0],ring[-1])>.1:continue
        area=abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring,ring[1:])))/2
        if 100<area<100000:parcel_rings.append(ring)
parcel_rings += [list(p.exterior.coords) for p in polygonize(lines) if 100<p.area<100000]
if '--building' in sys.argv:
    footprints=[shape(o['footprint']) for o in context['objects'] if o.get('objectTypeId')=='building_roof' and o.get('footprint',{}).get('type') in ('Polygon','MultiPolygon')]
    parcel_rings=[r for r in parcel_rings if Polygon(r).is_valid and max((Polygon(r).intersection(p).area for p in footprints if p.is_valid),default=0)>1000]
ring=min(parcel_rings,key=lambda r:math.hypot(sum(p[0] for p in r)/len(r),sum(p[1] for p in r)/len(r)))
coordinate=lonlat([0,0])
selection={'projectPublicId':'fixture','projectCoordinate':dict(longitude=coordinate[0],latitude=coordinate[1]),
           'revision':1,'gridRotationDegrees':0,'parcels':[{'parcelId':'readonly-berlin-parcel','geometry':{'type':'Polygon','coordinates':[[lonlat(p) for p in ring]]}}],
           'adjacentParcels':[], 'parcelGridState':{'schemaVersion':'vectoplan-parcel-grid-state.v1','influenceMeters':3,'guides':[]}}
model,_=build_construction_model({'placements':[]},project_ref='fixture')
projection,_=build_projection_from_construction_model(model,project_ref='fixture')
append_world_context(projection,context,parcel_selection=selection)
(root/'tmp/site-projection.json').write_text(json.dumps(projection),encoding='utf-8')
print('selected parcel',len(ring),'points; buildings',len(projection['parcel_grid_sources']))

