import json,time,sys,collections
sys.path.insert(0,'services/vectoplan-core')
from src.construction.analysis import build_construction_model
from src.conversion.construction_to_2d import build_projection_from_construction_model
from src.conversion.world_context_to_2d import append_world_context
p=json.load(open('tmp/cad-berlin-placements.json'));p['placements']=[x for x in p['placements'] if x.get('authoredByUser')]
c=json.load(open('tmp/cad-plan-context.json'))
start=time.perf_counter();m,s=build_construction_model(p,project_ref='core_4e729f5f97714e8db6729b29b680ed70');proj,ps=build_projection_from_construction_model(m,project_ref='core_4e729f5f97714e8db6729b29b680ed70');append_world_context(proj,c);print('seconds',time.perf_counter()-start,'placements',len(p['placements']),'elements',len(proj['sheets'][0]['elements']),'layers',collections.Counter(x['layer'] for x in proj['sheets'][0]['elements']));json.dump(proj,open('tmp/cad-berlin-context-projection.json','w'))
