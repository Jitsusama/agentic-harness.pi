import subprocess, shutil, json, glob
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; E=D+'cloud-shell-ends.ts'; B_=D+'cloud-shell-beside.ts'; W=D+'cloud-script-words.ts'; G=D+'production-cloud-gate.ts'; ST=D+'cloud-script-steps.ts'
ORDER='[...own.slice(0, -1), ...beside, ...own.slice(-1)]'
HAND='apart(past, text, past.alone || depth > 0)'
GOES='const goes = !heredoc.asWritten && JOINED.test(line);'
JOIN='export const JOINED = /(?:^|[^\\\\])(?:\\\\\\\\)*\\\\$/;'
B=[
 ('a01 marks shared with the text it was cut from',B_,'return { ...past, at: 0, marks: none(), alone, kept };','return { ...past, at: 0, alone, kept };'),
 ('a02 a text apart never asked alone',B_,'return { ...past, at: 0, marks: none(), alone, kept };','return { ...past, at: 0, marks: none(), kept };'),
 ('k01 what was kept said whatever the way',B_,'return past.kept?.[past.alone ? "alone" : "read"][depth];','return past.kept?.read[depth];'),
 ('k02 kept as read whatever the way',B_,'if (past.kept) past.kept[past.alone ? "alone" : "read"][depth] = found;','if (past.kept) past.kept.read[depth] = found;'),
 ('n01 no record alone',B_,'return { at: 0, marks: none(), texts: new Map(), plain, alone };','return { at: 0, marks: none(), texts: new Map(), plain, alone: false };'),
 ('p01 a brace in a case opens a group',B_,'get opens(): boolean {\n\t\tif (this.cases > 0) return false;\n','get opens(): boolean {\n'),
 ('p02 a brace in a case closes',B_,'get closes(): boolean {\n\t\tif (this.cases > 0) return false;\n','get closes(): boolean {\n'),
 ('p03 an esac ends no case',B_,'this.cases = Math.max(0, this.cases - 1);','this.cases = this.cases;'),
 ('p04 cases counted below none',B_,'this.cases = Math.max(0, this.cases - 1);','this.cases -= 1;'),
 ('p05 an in a line below opens none',B_,'\t\t\tif (this.due) this.cases += 1;\n',''),
 ('p06 an in on the line opens none',B_,'\t\tif (this.cased && this.count === 3) this.cases += 1;\n',''),
 ('p07 any third word opens a case',B_,'if (this.cased && this.count === 3 && text === "in") this.cases += 1;','if (this.cased && this.count === 3) this.cases += 1;'),
 ('p08 a case never due',B_,'this.due = this.cased && this.count === 2;','this.due = false;'),
 ('p09 a case always due',B_,'this.due = this.cased && this.count === 2;','this.due = true;'),
 ('p10 a quoted case',B_,'this.cased = !quoted && text === "case";','this.cased = text === "case";'),
 ('p11 an esac anywhere ends a case',B_,'if (this.ends && text === "esac")','if (text === "esac")'),
 ('h01 hand-ons read beside from every depth',S,HAND,'apart(past, text, past.alone)'),
 ('h02 hand-ons always alone',S,HAND,'apart(past, text, true)'),
 ('h03 hand-ons read beside in the own pass',S,HAND,'apart(past, text, depth > 0)'),
 ('t01 a pair read each way in the own pass',S,'\t\tthis.inner(inside);\n\t\tif (this.past.alone) return;\n','\t\tthis.inner(inside);\n'),
 ('f01 brackets and joins read in the own pass',S,'!past.alone && unread(past, kind, this.depth, at);','unread(past, kind, this.depth, at);'),
 ('b01 braces read in the own pass',S,'if (this.depth >= DEEPEST || past.alone) return at;','if (this.depth >= DEEPEST) return at;'),
 ('w01 a writer read in the own pass',S,'\t\tif (this.past.alone) return [];\n',''),
 ('g01 a bracket or a join no guess',S,'\t\tif (this.commands.length > beside) this.reading.guessed = true;\n',''),
 ('g02 braces no guess',S,'\t\tif (reader.commands.length > 0) reading.guessed = true;\n',''),
 ('g03 a pair or a writer no guess',S,'\t\tthis.reading.guessed = true;\n\t\treturn added;','\t\treturn added;'),
 ('g04 a bracket always a guess',S,'if (this.commands.length > beside) this.reading.guessed = true;','this.reading.guessed = true;'),
 ('g05 braces always a guess',S,'if (reader.commands.length > 0) reading.guessed = true;','reading.guessed = true;'),
 ('r01 the own pass never made',S,'const own = reading.guessed\n','const own = false\n'),
 ('r02 the own pass always made',S,'const own = reading.guessed\n','const own = true\n'),
 ('r03 the own pass read with guesses',S,'shellCommands(script, 0, budget, alone, nonePast(true))','shellCommands(script, 0, budget, alone, nonePast())'),
 ('s01 a reading beside said again unpaid',S,'if (before) spend(this.budget, before.length + 1);\n\t\telse read();','if (!before) read();'),
 ('j01 one backslash alone joins',E,JOIN,'export const JOINED = /(?:^|[^\\\\])\\\\$/;'),
 ('j02 any backslash joins',E,JOIN,'export const JOINED = /\\\\$/;'),
 ('f02 the filler joins no line',W,GOES,'const goes = false;'),
 ('f03 the filler joins under a quoted name',W,GOES,'const goes = JOINED.test(line);'),
 ('f04 the filler keeps the backslash',W,'joined = goes ? whole.slice(0, -1) : "";','joined = goes ? whole : "";'),
 ('f05 the filler reads the name in the line alone',W,'(heredoc.stripTabs ? whole.replace(/^\\t+/, "") : whole) ===','(heredoc.stripTabs ? line.replace(/^\\t+/, "") : line) ==='),
 ('f06 the filler ends on a line that goes on',W,'\t\t\t\t\t!goes &&\n',''),
 ('c01 the own reading not judged alone',G,'\t\tif (own === all) return found;\n\t\treturn found.concat(unsaid(callsIn(own, idle, budget), found, sameCall));','\t\treturn found;'),
 ('c02 each call of the own reading added',G,'unsaid(callsIn(own, idle, budget), found, sameCall)','callsIn(own, idle, budget)'),
 ('c03 a command looked through each time',G,'\t\tif (idle.has(found)) return [];\n',''),
 ('c04 a command idle whatever it holds',G,'if (plain && calls.length === 0) idle.add(found);','idle.add(found);'),
 ('c05 a command with a variable idle',G,'if (plain && calls.length === 0) idle.add(found);','if (calls.length === 0) idle.add(found);'),
 ('c06 a command with a call idle',G,'if (plain && calls.length === 0) idle.add(found);','if (plain) idle.add(found);'),
 ('c07 a pipe not told',G,'one.text === other.text && one.piped === other.piped;','one.text === other.text;'),
 ('c08 a set not told from a plain word',G,'/[$=]/.test(word.text)','/[$]/.test(word.text)'),
 ('c09 a variable not told from a plain word',G,'/[$=]/.test(word.text)','/[=]/.test(word.text)'),
 ('s10 what is read beside never followed',ST,ORDER,'[...own]'),
 ('s11 a reading beside taken for main',ST,ORDER,'[...own, ...beside]'),
 ('s12 readings beside before the own',ST,ORDER,'[...beside, ...own]'),
 ('s13 only the first reading followed beside',ST,'for (const reading of steps.slice(0, -1))','for (const reading of steps.slice(0, 1))'),
 ('s14 steps worked out each time',ST,'known.get(one) ?? stepsIn(one.words)','stepsIn(one.words)'),
 ('s15 a reading beside where none was read',ST,'readings.filter((one) => one.all !== one.own)','readings'),
]
T=sorted(glob.glob('tests/core/internal/guardian/cloud-s*.test.ts'))+['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/production-cloud-gate.test.ts']
out=[]
ONLY='p04 p05 p06 p08 p09 p10 p11 b01 g04 g05 c03 c08 s14 f04 f05 p01 p02 p03'.split()
for name,f,a,b in B:
    if name.split()[0] not in ONLY: continue
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", name, s.count(a), flush=True); out.append((name,"skip")); continue
    shutil.copy(f,'../.tmp/break.keep')
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=180)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:130] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, len(fails) if rc else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks9b.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
