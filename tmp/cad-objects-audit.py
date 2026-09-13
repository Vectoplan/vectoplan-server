import json,collections
p=json.load(open('tmp/berlin-render-chunks.json',encoding='utf8'))
print(type(p), list(p)[:10])
def refs(v):
 if isinstance(v,dict):
  if v.get('objectTypeId') and isinstance(v.get('metadata'),dict):yield v
  for x in v.values(): yield from refs(x)
 elif isinstance(v,list):
  for x in v:yield from refs(x)
items={x.get('objectInstanceId'):x for x in refs(p)}
print(collections.Counter(x['objectTypeId'] for x in items.values()))
for typ in set(x['objectTypeId'] for x in items.values()):
 r=next(x for x in items.values() if x['objectTypeId']==typ);print(typ, r.get('footprint'), {k:v for k,v in r['metadata'].items() if k not in ['constructionCells','roofCalculation','cellOverrides']})
json.dump(list(items.values()),open('tmp/cad-berlin-objects-fixture.json','w'))
