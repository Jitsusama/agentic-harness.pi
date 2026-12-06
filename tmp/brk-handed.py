import subprocess
BS='lib/core/internal/guardian/cloud-shell-beside.ts'
A='const whole = apart(past, text, past.alone || depth > past.first);'
R='return { ...whole, first: depth + 1 };'
B=[
 ('p1 alone below the very first reader, as before',BS,A,'const whole = apart(past, text, past.alone || depth > 0);'),
 ('p2 a handed script first read where its command was',BS,R,'return { ...whole, first: depth };'),
 ('p3 a handed script first read two deeper',BS,R,'return { ...whole, first: depth + 2 };'),
 ('p4 never alone by its depth',BS,A,'const whole = apart(past, text, past.alone);'),
 ('p5 alone not kept from the script',BS,A,'const whole = apart(past, text, depth > past.first);'),
 ('p6 the script first read one deep',BS,'plain, alone, first: 0 };','plain, alone, first: 1 };'),
 ('p7 the first reader never moved',BS,R,'return whole;'),
]
T=['tests/core/internal/guardian/readings/cloud-handed-on.test.ts','tests/core/internal/guardian/readings/cloud-braced-case.test.ts','tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/cloud-shell.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:100] for l in r.stdout.splitlines() if ' × ' in l]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:3])
