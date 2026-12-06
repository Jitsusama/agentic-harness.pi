import subprocess
W='lib/core/internal/guardian/cloud-script-words.ts'
KEEP='joined = goes ? (heredoc.name.startsWith(rest) ? rest : NEVER) : "";'
B=[
 ('n1 joined lines kept whatever they hold',W,KEEP,'joined = goes ? rest : "";'),
 ('n2 joined lines no name starts with dropped',W,KEEP,'joined = goes ? (heredoc.name.startsWith(rest) ? rest : "") : "";'),
 ('n3 joined lines never kept',W,KEEP,'joined = goes ? NEVER : "";'),
 ('n4 joined lines kept with their tabs',W,'const rest = bare.slice(0, -1);','const rest = whole.slice(0, -1);'),
 ('n5 the name looked for past no tabs',W,'const ends = bare === heredoc.name;','const ends = whole === heredoc.name;'),
 ('f04 the filler keeps the backslash',W,'const rest = bare.slice(0, -1);','const rest = bare;'),
 ('f05 the filler reads the name in the line alone',W,'const whole = joined + line;','const whole = line;'),
 ('f02 the filler joins no line',W,'const goes = !heredoc.asWritten && JOINED.test(line);','const goes = false;'),
 ('f03 the filler joins under a quoted name',W,'const goes = !heredoc.asWritten && JOINED.test(line);','const goes = JOINED.test(line);'),
]
T=['tests/core/internal/guardian/cloud-script-words.test.ts','tests/core/internal/guardian/cloud-scripts-handed.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=2',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:100] for l in r.stdout.splitlines() if ' × ' in l]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:2])
