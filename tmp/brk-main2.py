import subprocess, sys
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; G=D+'production-cloud-gate.ts'; C=D+'cloud-scripts.ts'; R='extensions/production-cloud-guardian/door.ts'
NO='{ asBash: false, met: false }'
B=[
 ('s1 the sum set after the first reading spent',S,'\tsumAsBash(budget);\n',''),
 ('s2 no reading as bash made',S,'return more ? [found, more] : [found];','return [found];'),
 ('s3 the reading as bash paid from the budget',S,'shellCommands(script, 0, sum, { asBash: true, met: false }),','shellCommands(script, 0, budget, { asBash: true, met: false }),'),
 ('s4 made without need',S,'\tif (!first.met) return [found];\n',''),
 ('s5 a cut not counted',S,'paysAsBash(sum)) sum.cut += 1;','paysAsBash(sum)) sum.cut += 0;'),
 ('s6 a spent sum stops all',S,'const found = withinBudget(() => reads(sum));','const found = reads(sum);'),
 ('s7 a sum of its own for the sum',S,'if (budget === undefined || paysAsBash(budget)) return budget;','if (budget === undefined) return budget;'),
 ('s8 a fresh sum each time',S,'budget.asBash ??= {','budget.asBash = {'),
 ('s9 the reading as bash not told to read so',S,'shellCommands(script, 0, sum, { asBash: true, met: false }),','shellCommands(script, 0, sum, { asBash: false, met: false }),'),
 ('r1 a $$ not whole',S,'\t\t\telse if (c === "$" && next === "$" && this.reading.asBash)\n\t\t\t\tthis.add("$$", 2);\n',''),
 ('r1b a $$ whole in each reading',S,'next === "$" && this.reading.asBash)','next === "$")'),
 ('r2 a $" not met',S,'''(next === "'" || next === '"')''','''(next === "'")'''),
 ('r3 a $" keeps its $',S,'''\t\telse if (quote === '"') this.at += 1;\n''',''),
 ('r4 a $\' not told of',S,'\t\tthis.reading.met = true;\n',''),
 ('r5 a $\' no quoted word',S,'\t\t\tthis.quoted = true;\n\t\t\tthis.add(text, end + 1 - this.at);','\t\t\tthis.add(text, end + 1 - this.at);'),
 ('r6 read as ever in the reading as bash',S,'if (!this.reading.asBash) this.add("$", 1);','if (this.reading) this.add("$", 1);'),
 ('r7 read as bash has it in each',S,'if (!this.reading.asBash) this.add("$", 1);','if (!this.reading) this.add("$", 1);'),
 ('r8 a script within read as ever',S,'...scriptsWithin(command, depth, budget, reading),','...scriptsWithin(command, depth, budget, '+NO+'),'),
 ('r9 a handed script read as ever',S,'for (const within of shellCommands(script, depth + 1, budget, reading)) {','for (const within of shellCommands(script, depth + 1, budget, '+NO+')) {'),
 ('r10 a part read as ever',S,'for (const found of shellCommands(code, depth + 1, budget, reading)) {','for (const found of shellCommands(code, depth + 1, budget, '+NO+')) {'),
 ('r11 a quoted $( ends as ever',S,'const end = closing(s, i + 1, this.reading.asBash);','const end = closing(s, i + 1, false);'),
 ('r12 a $( ends as ever',S,'const end = closing(this.script, open, this.reading.asBash);','const end = closing(this.script, open, false);'),
 ('r13 a ( ends as ever',S,'const end = closing(this.script, this.at, this.reading.asBash);','const end = closing(this.script, this.at, false);'),
 ('r14 a backslash kept in each reading',S,'if (!this.reading.asBash || ','if ('),
 ('r15 a backslash never kept',S,'\t\treturn `\\\\${next}`;','\t\treturn next;'),
 ('r16 a backslash kept before every character',S,'''this.reading.asBash || '$`"\\\\'.includes(next)) return next;''','this.reading.asBash) return next;'),
 ('c1 a $$ no stop to a quote in a bracket',S,'\t\telse if (c === "$" && s[i + 1] === "$") i += 1;\n',''),
 ('c2 a $\' a quote to a bracket in each reading',S,'else if (asBash && c === "$" && s[i + 1] === "\'")','else if (c === "$" && s[i + 1] === "\'")'),
 ('c3 a $\' in a bracket ended at its first apostrophe',S,'\t\t\ti = endOf(s, i + 1, "\'", true);\n','\t\t\ti = endOf(s, i + 1, "\'");\n'),
 ('c4 no escapes asked for',S,'if (s[i] === "\\\\" && escapes) i += 1;','if (s[i] === "\\\\" && quote !== "\'") i += 1;'),
 ('d1 a $\' not read for its text',S,'text: ansiDecoded(s.slice(open + 1, end))','text: s.slice(open + 1, end)'),
 ('d2 a $\' ended at its first apostrophe',S,'const end = endOf(s, open, "\'", true);\n\treturn','const end = endOf(s, open, "\'");\n\treturn'),
 ('g1 the gate reads once',G,'\tif (!more) return calls;\n','\treturn calls;\n'),
 ('g2 calls as bash paid from the budget',G,'(sum) => callsIn(asBash, sum)','() => callsIn(asBash, budget)'),
 ('g3 each reading said whole',G,'if (still > 0) held.set(key, still - 1);\n\t\telse calls.push','calls.push'),
 ('g4 a call said once over all',G,'held.set(key, still - 1)','held.set(key, still)'),
 ('g5 a call as bash not marked',G,'calls.push({ ...call, asBash: true })','calls.push(call)'),
 ('g6 grave read from the budget',G,'(sum) => changesGravely(call, sum)','() => changesGravely(call, budget)'),
 ('g7 a spent sum not grave',G,'changesGravely(call, sum)) ?? true;','changesGravely(call, sum)) ?? false;'),
 ('g8 every call read from the sum',G,'\tif (!call.asBash) return changesGravely(call, budget);\n',''),
 ('f1 script files of the first reading only',C,'shellReadings(command, budget).entries()','shellReadings(command, budget).slice(0, 1).entries()'),
 ('f2 a folder kept from one reading to the next',C,'\tfor (const [nth, reading] of shellReadings(command, budget).entries()) {\n\t\t// Each reading starts where the command stood.\n\t\tlet now: string | undefined = folder;\n','\tlet now: string | undefined = folder;\n\tfor (const [nth, reading] of shellReadings(command, budget).entries()) {\n'),
 ('f3 a file as bash not marked',C,'found.push(nth === 0 ? one : { ...one, asBash: true });','found.push(one);'),
 ('f4 no file waits',C,'if (asBash || run.asBash)','if (false)'),
 ('f5 what a file as bash runs not marked',C,'wait(within, depth + 1, run.asBash === true);','wait(within, depth + 1, false);'),
 ('f6 a file as bash read from the budget',C,'const paid = paidBy(run, budget);\n\t\tconst within','const paid = budget;\n\t\tconst within'),
 ('f7 a file as bash judged from the budget',C,'const paid = paidBy(run, budget);\n\t\tconst cut','const paid = budget;\n\t\tconst cut'),
 ('f8 a cut not heard',C,'if (judged !== undefined && cutShort(paid) === cut) continue;','if (judged !== undefined) continue;'),
 ('f9 the files as bash first',C,'own.shift() ?? later.shift()','later.shift() ?? own.shift()'),
 ('o1 the door hears of no cut',R,'\t\tif (cutShort(judgement.budget) > 0) throw new ReadBudgetSpent("cut short");\n',''),
]
T=['tests/core/internal/guardian/cloud-dollar-quote.test.ts','tests/core/internal/guardian/cloud-shell.test.ts','tests/core/internal/guardian/cloud-scripts.test.ts','tests/extensions/production-cloud-guardian/door-bounds.test.ts']
for name,f,a,b in B:
    if len(sys.argv)>1 and name.split()[0] not in sys.argv[1:]: continue
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True,timeout=240)
        fails=[l.strip()[:70] for l in r.stdout.splitlines() if ' × ' in l]
        errs=[l.strip()[:80] for l in (r.stdout+r.stderr).splitlines() if 'AssertionError' in l]
        print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),len(errs),fails[:2],flush=True)
    except subprocess.TimeoutExpired:
        print('FAILS (ran past 240 s)',name,flush=True)
    open(f,'w').write(src)
