import subprocess, sys, os
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; E=D+'cloud-shell-ends.ts'
B=[
 ('p1 parted as the own pass met it',S,'const parted = reading.parted || alone.parted;','const parted = alone.parted;'),
 ('p2 parted as the whole met it',S,'const parted = reading.parted || alone.parted;','const parted = reading.parted;'),
 ('p3 parted never handed on',S,'return { all: found ?? own, own, again, torn, parted };','return { all: found ?? own, own, again, torn };'),
 ('e1 a joined line parts nothing',S,'\t\tif (joined) this.reading.parted = true;\n',''),
 ('e2 one join untold',E,'joined ||= parts.length > 1;','joined ||= parts.length > 2;'),
 ('e3 a joined name untold',E,'\t\tjoined ||= parts.length > 1;\n\t\tconst bare = heredoc.stripTabs ? line.replace(/^\\t+/, "") : line;\n\t\tif (bare === heredoc.name) break;\n','\t\tconst bare = heredoc.stripTabs ? line.replace(/^\\t+/, "") : line;\n\t\tif (bare === heredoc.name) break;\n\t\tjoined ||= parts.length > 1;\n'),
 ('e4 every body parts',S,'\t\tif (joined) this.reading.parted = true;\n','\t\tthis.reading.parted = true;\n'),
]
T=['tests/core/internal/guardian/cloud-shell.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node_modules/.bin/vitest','run',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip() for l in r.stdout.splitlines() if l.strip().startswith('×')]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:2])
