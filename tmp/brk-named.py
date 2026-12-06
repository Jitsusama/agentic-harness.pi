import subprocess
E='lib/core/internal/guardian/cloud-shell-ends.ts'
S='lib/core/internal/guardian/cloud-shell.ts'
N='''const NAMED_OTHERWISE = /\\$[{['"]|`/;'''
U='const unsure = past === "(" || NAMED_OTHERWISE.test(word);'
B=[
 ('n1 no bracket past the name',E,U,'const unsure = NAMED_OTHERWISE.test(word);'),
 ('n2 no brace after a dollar',E,N,'''const NAMED_OTHERWISE = /\\$[['"]|`/;'''),
 ('n3 no square bracket after a dollar',E,N,'''const NAMED_OTHERWISE = /\\$[{'"]|`/;'''),
 ('n4 no apostrophe after a dollar',E,N,'''const NAMED_OTHERWISE = /\\$[{["]|`/;'''),
 ('n5 no double quote after a dollar',E,N,'''const NAMED_OTHERWISE = /\\$[{[']|`/;'''),
 ('n6 no backtick',E,N,'''const NAMED_OTHERWISE = /\\$[{['"]/;'''),
 ('n7 every name unsure',E,U,'const unsure = true;'),
 ('n8 an unsure name read as before',S,'if (heredoc.unsure) this.below(body);\n\t\telse if (shell) this.inner(body);','if (shell) this.inner(body);'),
 ('n9 a name unsure by the word alone',E,U,'const unsure = past === "(";'),
]
T=['tests/core/internal/guardian/readings/cloud-heredoc-names.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/cloud-runs.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:100] for l in r.stdout.splitlines() if ' × ' in l]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:3])
