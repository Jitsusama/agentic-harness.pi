import subprocess,sys
S='lib/core/internal/guardian/cloud-shell.ts'
B=[
 ('o1 the text read on from the farther end',S,'\t\treturn joined ? undefined : end;\n','\t\treturn joined ? undefined : Math.max(end, far);\n'),
 ('o2 a joined dollar read in the text\'s place',S,'\t\treturn joined ? undefined : end;\n','\t\treturn end;\n'),
 ('o3 what is read beside taken off from the start',S,'const added = before ?? this.commands.splice(start);','const added = before ?? this.commands.splice(Math.min(from, start));'),
 ('o4 the whole that never stood',S,'return { all: found ?? own, own, again, torn, parted };','return { all: (found ?? own).slice(1), own, again, torn, parted };'),
 ('o5 the own pass read with guesses',S,'const own = shellCommands(script, 0, budget, alone, nonePast(true));','const own = shellCommands(script, 0, budget, alone, nonePast());'),
]
T=sys.argv[1:] or ['tests/core/internal/guardian/cloud-heredoc.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=2',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:120] for l in r.stdout.splitlines() if ' × ' in l]
    own=[x for x in fails if 'stands whole' in x]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),'of them the own row:',len(own),fails[:2])
