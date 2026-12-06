import subprocess, sys
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; G=D+'production-cloud-gate.ts'; C=D+'cloud-scripts.ts'
ADD='if (this.reading.asBash) this.add(text, end + 1 - this.at);\n\t\telse this.add("$", 1);'
B=[
 ('b1 no reading more made',S,'return more ? [found, more] : [found];','return [found];'),
 ('b2 the reading more paid from the budget',S,'shellCommands(script, 0, came, {','shellCommands(script, 0, budget, {'),
 ('b3 a spent sum for it stops all',S,'first.met ? withinBudget(again) : undefined','first.met ? again() : undefined'),
 ('b4 made without need',S,'first.met ? withinBudget(again) : undefined','withinBudget(again)'),
 ('b5 a $\' not told of',S,'\t\tthis.reading.met = true;\n',''),
 ('b6 a $\' no quoted word',S,'\t\tthis.quoted = true;\n\t\tthis.add(text, end + 1 - this.at);','\t\tthis.add(text, end + 1 - this.at);'),
 ('b7 a $\' read as ever in the reading more',S,'if (!this.reading.asBash) {','if (this.reading) {'),
 ('b8 a $\' read as bash has it in each',S,'if (!this.reading.asBash) {','if (!this.reading) {'),
 ('b9 the reading more not told to read so',S,'{ asBash: true, met: false }','{ asBash: false, met: false }'),
 ('b10 a script within read as ever',S,'...scriptsWithin(command, depth, budget, reading),','...scriptsWithin(command, depth, budget, { asBash: false, met: false }),'),
 ('b10b a handed script read as ever',S,'for (const within of shellCommands(script, depth + 1, budget, reading)) {','for (const within of shellCommands(script, depth + 1, budget, { asBash: false, met: false })) {'),
 ('b11 a part read as ever',S,'for (const found of shellCommands(code, depth + 1, budget, reading)) {','for (const found of shellCommands(code, depth + 1, budget, { asBash: false, met: false })) {'),
 ('b13 a quoted $( ends as ever',S,'const end = closing(s, i + 1, this.reading.asBash);','const end = closing(s, i + 1, false);'),
 ('b14 a $( ends as ever',S,'const end = closing(this.script, open, this.reading.asBash);','const end = closing(this.script, open, false);'),
 ('b15 a ( ends as ever',S,'const end = closing(this.script, this.at, this.reading.asBash);','const end = closing(this.script, this.at, false);'),
 ('b16 a $\' a quote to a bracket in each reading',S,'else if (asBash && c === "$" && s[i + 1] === "\'")','else if (c === "$" && s[i + 1] === "\'")'),
 ('b17 a $\' in a bracket ended at its first apostrophe',S,'\t\t\ti = endOf(s, i + 1, "\'", true);\n','\t\t\ti = endOf(s, i + 1, "\'");\n'),
 ('b18 no escapes asked for',S,'if (s[i] === "\\\\" && escapes) i += 1;','if (s[i] === "\\\\" && quote !== "\'") i += 1;'),
 ('b19 no newline',S,'\tn: "\\n",\n',''),
 ('b20 no tab',S,'\tt: "\\t",\n',''),
 ('b21 no apostrophe',S,'\t"\'": "\'",\n',''),
 ('b22 no double quote',S,'\t\'"\': \'"\',\n',''),
 ('b23 no backslash',S,'\t"\\\\": "\\\\",\n',''),
 ('b24 another form loses its backslash',S,'DOLLAR_QUOTED[c] ?? all','DOLLAR_QUOTED[c] ?? c'),
 ('b25 a $\' ended at its first apostrophe',S,'const end = endOf(s, open, "\'", true);\n\tconst written','const end = endOf(s, open, "\'");\n\tconst written'),
 ('b26 the gate reads once',G,'shellCommandsRead(command, budget)','(shellReadings(command, budget)[0] ?? [])'),
 ('b27 each reading said whole',S,'.filter((one) => !held.has(JSON.stringify(one)))',''),
 ('b28 a command said once over all',S,'return [...first, ...more];','return [...new Map([...first, ...more].map((o) => [JSON.stringify(o), o])).values()];'),
 ('b29 script files of the first reading only',C,'for (const reading of shellReadings(command, budget)) {','for (const reading of shellReadings(command, budget).slice(0, 1)) {'),
 ('b30 a folder kept from one reading to the next',C,'\tfor (const reading of shellReadings(command, budget)) {\n\t\t// Each reading starts where the command stood.\n\t\tlet now: string | undefined = folder;\n','\tlet now: string | undefined = folder;\n\tfor (const reading of shellReadings(command, budget)) {\n'),
 ('b31 the first reading paid from the copy',S,'const found = shellCommands(script, 0, budget, first);','const found = shellCommands(script, 0, came, first);'),
]
T=['tests/core/internal/guardian/cloud-dollar-quote.test.ts','tests/core/internal/guardian/cloud-shell.test.ts']
for name,f,a,b in B:
    if len(sys.argv)>1 and name.split()[0] not in sys.argv[1:]: continue
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    out=src.replace(a,b)
    if f==G and 'shellReadings' in b: out=out.replace('\tshellCommandsRead,\n','\tshellReadings,\n')
    open(f,'w').write(out)
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True,timeout=240)
        fails=[l.strip()[:70] for l in r.stdout.splitlines() if ' × ' in l]
        errs=[l.strip()[:80] for l in (r.stdout+r.stderr).splitlines() if 'AssertionError' in l]
        print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),len(errs),fails[:2])
    except subprocess.TimeoutExpired:
        print('FAILS (ran past 240 s)',name)
    open(f,'w').write(src)
