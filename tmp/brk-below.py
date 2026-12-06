import subprocess
S='lib/core/internal/guardian/cloud-shell.ts'
SKIP='if (starts.has(at) || (at > 0 && sum + size > MOST_BELOW)) continue;'
B=[
 ('b1 a line read however often it was come to',S,SKIP,'if (at > 0 && sum + size > MOST_BELOW) continue;'),
 ('b2 read line by line without end',S,SKIP,'if (starts.has(at)) continue;'),
 ('b3 the whole left out past the most too',S,SKIP,'if (starts.has(at) || sum + size > MOST_BELOW) continue;'),
 ('b4 where a reading came to not moved to its place',S,'starts.add(at + one);','starts.add(one);'),
 ('b5 a new line says nothing',S,'\t\tthis.starts?.add(this.at);\n',''),
 ('b6 the reader not told where to say it',S,'\treader.starts = starts;\n',''),
 ('b7 a fed body read whole alone',S,'if (heredoc.unsure) this.below(body);\n\t\telse if (shell) this.inner(body);','if (shell) this.inner(body);\n\t\telse if (heredoc.unsure) this.below(body);'),
 ('b8 a backslash taken off below an unsure name',S,'if (shell && fed !== body) this.inner(fed);','if ((shell || heredoc.unsure) && fed !== body) this.inner(fed);'),
 ('b9 only the whole read',S,'at = body.indexOf("\\n", at) + 1 || -1','at = -1'),
 ('b10 twice as much read line by line',S,'const MOST_BELOW = 25_000;','const MOST_BELOW = 50_000;'),
 ('b11 what was read not kept count of',S,'\t\t\tsum += (this.reading.work ?? 0) - did;\n',''),
 ('b12 a reading told nothing of where it came to',S,'this.inner(body.slice(at), undefined, came);','this.inner(body.slice(at));'),
 ('b15 what a reading hands on told too',S,'this.put(shellCommands(code, depth + 1, budget, reading, past, starts));','this.put(shellCommands(code, depth + 1, budget, reading, past));'),
 ('b13 an unsure name read as a sure one',S,'if (heredoc.unsure) this.below(body);\n\t\telse if (shell)','if (shell)'),
 ('b14 read from the second line on',S,'for (let at = 0; at >= 0;','for (let at = body.indexOf("\\n") + 1 || -1; at >= 0;'),
]
T=['tests/core/internal/guardian/readings/cloud-heredoc-names.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/cloud-runs.test.ts']
import sys
for name,f,a,b in B:
    if len(sys.argv)>1 and name.split()[0] not in sys.argv[1:]: continue
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True,timeout=240)
        fails=[l.strip()[:90] for l in r.stdout.splitlines() if ' × ' in l]
        print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:2])
    except subprocess.TimeoutExpired:
        print('FAILS (ran past 240 s)',name)
    open(f,'w').write(src)
