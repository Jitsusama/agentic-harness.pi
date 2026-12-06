import json,glob,collections
f=sorted(glob.glob('/world/trees/wcjqsg-1205124927-1765835e/.tmp/prof/*.cpuprofile'))[-1]
p=json.load(open(f))
nodes={n['id']:n for n in p['nodes']}
self=collections.Counter(); dt=p['timeDeltas']
parent={}
for n in p['nodes']:
    for c in n.get('children',[]): parent[c]=n['id']
inc=collections.Counter()
for s,d in zip(p['samples'],dt):
    cf=nodes[s]['callFrame']
    self[(cf['functionName'],cf['url'].split('/')[-1],cf['lineNumber'])]+=d
    seen=set(); x=s
    while x is not None and x in nodes:
        cf=nodes[x]['callFrame']; k=(cf['functionName'],cf['url'].split('/')[-1])
        if k not in seen: inc[k]+=d; seen.add(k)
        x=parent.get(x)
for (k,v) in self.most_common(10): print(round(v/1000),'ms self',k)
print('--- inclusive')
for (k,v) in inc.most_common(34): print(round(v/1000),'ms',k)
