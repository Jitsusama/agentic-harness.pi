import subprocess,sys
S='lib/core/internal/guardian/cloud-shell.ts'
A='\t\tif (!hands && depth > 0) past.plain.add(command);\n'
B=[
 ('k1 kept by the first reader too',S,A,'\t\tif (!hands) past.plain.add(command);\n'),
 ('k2 kept by no reader',S,A,''),
 ('k3 kept from the second reader above',S,A,'\t\tif (!hands && depth > 1) past.plain.add(command);\n'),
 ('k4 kept though it hands a script on',S,A,'\t\tif (depth > 0) past.plain.add(command);\n'),
]
T=sys.argv[1:] or ['tests/core/internal/guardian']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:110] for l in r.stdout.splitlines() if ' × ' in l]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:3],flush=True)
