import json,sys,collections,glob
for d in sys.argv[1:]:
    f=sorted(glob.glob(d+'/*.cpuprofile'))[-1]
    p=json.load(open(f))
    nodes={n['id']:n for n in p['nodes']}
    self=collections.Counter()
    dt=p['timeDeltas']; 
    for s,t in zip(p['samples'],dt):
        n=nodes[s]; cf=n['callFrame']
        self[(cf['functionName'] or '(anon)', cf['url'].split('/')[-1], cf['lineNumber']+1)]+=t
    tot=sum(self.values())
    print(d, 'total ms', round(tot/1000))
    for (fn,u,l),t in self.most_common(16): print('  %6d ms  %s  %s:%d'%(t/1000,fn,u,l))
