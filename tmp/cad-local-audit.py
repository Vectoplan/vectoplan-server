import sys,json,time,collections
sys.path.insert(0,'services/vectoplan-core')
from src.construction.analysis import build_construction_model
from src.conversion.construction_to_2d import build_projection_from_construction_model
p=json.load(open('tmp/cad-berlin-placements.json',encoding='utf8'))
print('counts',collections.Counter(x['blockTypeId'] for x in p['placements']))
print('objects',[(x['blockTypeId'],x['position'], list((x.get('semanticGeometry') or {}).get('footprint',{}).keys())) for x in p['placements'] if x.get('semanticGeometry')][:8])
start=time.perf_counter();m,s=build_construction_model(p,project_ref='audit');print('time',time.perf_counter()-start,'stats',s,'storeys',m['storeys'][:5]);proj,ps=build_projection_from_construction_model(m,project_ref='audit');print('projection stats',ps)
json.dump(m,open('tmp/cad-berlin-model.json','w'));json.dump(proj,open('tmp/cad-berlin-projection.json','w'))
