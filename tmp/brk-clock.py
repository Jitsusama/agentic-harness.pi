import subprocess
S='lib/core/internal/guardian/cloud-shell.ts'
G='lib/core/internal/guardian/production-cloud-gate.ts'
ST='lib/core/internal/guardian/cloud-scripts.ts'
B=[
 ('t1 one less deep',S,'const DEEPEST = 8;','const DEEPEST = 7;'),
 ('t2 the deepest text left',S,'if (depth > DEEPEST) return [];','if (depth >= DEEPEST) return [];'),
 ('m06 a command looked through anew',S,'\t\tif (past.plain.has(command)) continue;\n',''),
 ('c03 a command looked through each time',G,'\t\tif (idle.has(found)) return [];\n',''),
 ('s16 steps of a text said again never kept',ST,'const known = again ? new WeakMap<ShellCommand, Step[]>() : undefined;','const known = undefined as WeakMap<ShellCommand, Step[]> | undefined;'),
]
ROWS=['look once through the words','looked through once for a call','worked out once']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1','tests/core/internal/guardian/cloud-runs.test.ts'],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:110] for l in r.stdout.splitlines() if ' × ' in l]
    own=[x for x in fails if any(row in x for row in ROWS)]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),'the three rows:',len(own),own)
