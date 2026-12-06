import subprocess
S='lib/core/internal/guardian/cloud-shell.ts'
BS='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ('g1 a case only as the first word',BS,'else if (this.leads && !quoted && text === "case") this.since = 1;','else if (this.count === 0 && !quoted && text === "case") this.since = 1;'),
 ('g2 a case wherever the word stands',BS,'else if (this.leads && !quoted && text === "case") this.since = 1;','else if (!quoted && text === "case") this.since = 1;'),
 ('g3 a quoted case taken for one',BS,'else if (this.leads && !quoted && text === "case") this.since = 1;','else if (this.leads && text === "case") this.since = 1;'),
 ('g4 the words past a case uncounted',BS,'\t\tif (this.since > 0) this.since += 1;\n\t\telse if','\t\tif'),
 ('g5 an in a word later',BS,'if (this.since === 3) this.cases += 1;','if (this.since === 4) this.cases += 1;'),
 ('g6 an empty line drops the in due',BS,'if (this.count > 0) this.due = this.since === 2;','this.due = this.since === 2;'),
 ('g7 the count kept past a command',BS,'\t\tthis.since = 0;\n',''),
 ('g8 an in due after any two words',BS,'if (this.count > 0) this.due = this.since === 2;','if (this.count > 0) this.due = this.count === 2;'),
 ('h1 a bracket in braces ended as elsewhere',S,'const end = this.braced\n\t\t\t? commandsEnd(this.script, this.at)\n\t\t\t: closing(this.script, this.at, this.reading.asBash);','const end = closing(this.script, this.at, this.reading.asBash);'),
 ('h2 every bracket ended where bash may hold it',S,'const end = this.braced\n\t\t\t? commandsEnd(this.script, this.at)\n\t\t\t: closing(this.script, this.at, this.reading.asBash);','const end = commandsEnd(this.script, this.at);'),
]
T=['tests/core/internal/guardian/readings/cloud-braced-case.test.ts','tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/cloud-shell.test.ts','tests/core/internal/guardian/cloud-script-words.test.ts']
for name,f,a,b in B:
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    fails=[l.strip()[:100] for l in r.stdout.splitlines() if ' × ' in l]
    print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),fails[:3])
