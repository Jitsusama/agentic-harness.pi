import subprocess
E='lib/core/internal/guardian/cloud-shell-ends.ts'
R='const BRACED = /\\$\\{[ \\t\\n|]/y;'
B=[
 ('c1 a braced command passed over whole',E,' && !at(BRACED, s, i))',')'),
 ('c2 every ${ read on as commands',E,R,'const BRACED = /\\$\\{/y;'),
 ('c3 none a blank opens',E,R,'const BRACED = /\\$\\{[\\t\\n|]/y;'),
 ('c4 none a tab opens',E,R,'const BRACED = /\\$\\{[ \\n|]/y;'),
 ('c5 none a newline opens',E,R,'const BRACED = /\\$\\{[ \\t|]/y;'),
 ('c6 none a bar opens',E,R,'const BRACED = /\\$\\{[ \\t\\n]/y;'),
]
T=['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=2',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:110] for l in r.stdout.splitlines() if ' × ' in l]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:2])
