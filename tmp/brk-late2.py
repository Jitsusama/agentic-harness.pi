import subprocess
G='lib/core/internal/guardian/'
SC=G+'cloud-scripts.ts'
ST=G+'cloud-script-steps.ts'
SR=G+'cloud-shell-readings.ts'
SH=G+'cloud-shell.ts'
SE=G+'cloud-shell-ends.ts'
LATES='const lates = late ? sure(made.late) : [];'
LATER='later ||= sure(made.late).some((one) => runs(one) && !here.has(key(one)));'
SOON='(sooner ? closingSoon : closing)(text, open, asBash)'
STAY='(one) => guessed(one) <= guessing || taken.has(key(one)),'
SOONEST='const soonest = [...(ended ? [ended] : []), ...guessSooner];'
LATE='const late = [...soonest, ...below, ...farther];'
PUSH='farther.push({ all: found, own: [], again, lines });'
ALL='const all = [...ours.found, ...ours.asBash, ...ours.sooner];'
B=[
 ('l1 never judged with the late readings',SC,'\t\tif (made.some((one) => one.later)) made.push(judged(true, true));\n',''),
 ('l2 always judged a third time',SC,'made.some((one) => one.later)','made.length > 0'),
 ('l3 the third judgement without the late readings',SC,'made.push(judged(true, true))','made.push(judged(true))'),
 ('l4 a late step that runs nothing asks for a third',SC,LATER,'later ||= sure(made.late).some((one) => !here.has(key(one)));'),
 ('l5 a late step taken already asks for a third',SC,LATER,'later ||= sure(made.late).some((one) => runs(one));'),
 ('l6 the late readings in no judgement',SC,LATES,'const lates: Steps = [];'),
 ('l7 the late readings in each judgement as bash',SC,LATES,'const lates = sure(made.late);'),
 ('l20 a late guess stays before the rest of the late',SC,LATES,'const lates = late ? kept(made.late) : [];'),
 ('l8 later never said with findings',SC,'return { found: whole, more, leftOut, later };','return { found: whole, more, leftOut, later: false };'),
 ('l9 later never said with none',SC,'return { found: null, more, leftOut, later };','return { found: null, more, leftOut, later: false };'),
 ('l10 only the first judgement kept',SC,'found: made.map((one) => one.found).reduce(joined)','found: made[0]?.found ?? null'),
 ('k2 no guess stays',SC,STAY,'(one) => guessed(one) <= guessing,'),
 ('k3 no guess said left out',SC,'\t\t\tleftOut ||= stay.length < steps.length;\n',''),
 ('k4 a late guess left out not said',SC,'\t\tkept(made.late);\n',''),
 ('k8 a guess a sure reading takes the steps of is dropped',SC,'\t\t\treturn stay;\n','\t\t\treturn sure(steps);\n'),
 ('k9 a guess stays only by a reading as ever',SC,'const taken = keys([...made.asEver, ...made.asBash, ...made.late]);','const taken = keys(made.asEver);'),
 ('m1 a text said again not the last to go',SR,'\t\tREAD.delete(key);\n\t\tREAD.set(key, kept);\n',''),
 ('m2 the texts kept no longer counted out',SR,'\t\tsize -= old.length;\n',''),
 ('m3 the texts kept never counted',SR,'\tfor (const old of READ.keys()) size += old.length;\n',''),
 ('m4 every text goes for a new one',SR,'\t\tif (size <= MOST_KEPT) break;\n',''),
 ('m5 kept for 640 characters',SR,'const MOST_KEPT = 64_000;','const MOST_KEPT = 640;'),
 ('m6 kept for 80,000 characters',SR,'const MOST_KEPT = 64_000;','const MOST_KEPT = 80_000;'),
 ('k7 every guess stays',SC,STAY,'() => true,'),
 ('s1 the late steps left out of all the steps',ST,'return [...asEver, ...asBash, ...late];','return [...asEver, ...asBash];'),
 ('s3 the late readings among main\'s as bash',ST,'const mains = asBash.filter((one) => !late.includes(one));','const mains = asBash;'),
 ('s6 no late steps',ST,'asBash: steps(mains), late: steps(late) }','asBash: steps(mains), late: [] }'),
 ('r1 no late readings said',SR,'return { asEver: found, asMain, asBash: all, late };','return { asEver: found, asMain, asBash: all, late: [] };'),
 ('r6 a bracket ended sooner is no late reading',SR,SOONEST,'const soonest = [...guessSooner];'),
 ('r7 a guess ended sooner is no late reading',SR,SOONEST,'const soonest = [...(ended ? [ended] : [])];'),
 ('r8 the lines below are no late reading',SR,LATE,'const late = [...soonest, ...farther];'),
 ('f1 what is held farther is no late reading',SR,LATE,'const late = [...soonest, ...below];'),
 ('f2 the whole held as far as any',SR,'const reading: Reading = { ...how, less: true };\n\t\tconst whole = (apart?: ReadBudget) =>','const reading: Reading = { ...how };\n\t\tconst whole = (apart?: ReadBudget) =>'),
 ('f3 the whole beside held as far as any',SR,'const beside = (how: Reading, own = false, lines = false) => {\n\t\tconst reading: Reading = { ...how, less: true };','const beside = (how: Reading, own = false, lines = false) => {\n\t\tconst reading: Reading = { ...how };'),
 ('f4 no whole held farther read',SR,'\t\tif (found && reading.more) heldFarther(how, reading);\n',''),
 ('f5 no whole beside held farther read',SR,'\t\tif (reading.more) heldFarther(how, reading, lines);\n',''),
 ('f6 the lines held farther not said to be lines',SR,'if (reading.more) heldFarther(how, reading, lines);','if (reading.more) heldFarther(how, reading);'),
 ('f7 a whole more read wherever one is',SR,'if (found && reading.more) heldFarther(how, reading);','if (found) heldFarther(how, reading);'),
 ('f8 a whole more read beside wherever one is',SR,'if (reading.more) heldFarther(how, reading, lines);','heldFarther(how, reading, lines);'),
 ('f9 the whole held farther not kept',SR,'\t\t'+PUSH+'\n',''),
 ('f10 the whole held farther never lines',SR,PUSH,'farther.push({ all: found, own: [], again, lines: false });'),
 ('f12 held farther never as bash',SR,'const asBash = met && !main.met && !how.asBash;','const asBash = false;'),
 ('f13 held farther never ended sooner',SR,'const sooner = soon && !main.soon && !how.sooner;','const sooner = false;'),
 ('f14 held farther as bash where main met it too',SR,'const asBash = met && !main.met && !how.asBash;','const asBash = met && !how.asBash;'),
 ('f15 held farther sooner where main ended sooner too',SR,'const sooner = soon && !main.soon && !how.sooner;','const sooner = soon && !how.sooner;'),
 ('f16 held farther as bash is ended sooner at once',SR,'{ ...how, asBash: true, sooner: !asBash }','{ ...how, asBash: true, sooner: true }'),
 ('f17 held farther reads no farther',SR,'const reading: Reading = { ...how };\n\t\tconst whole = (sum?: ReadBudget) => shellCommands(script, 0, sum, reading);\n\t\tconst { found } = aside(came, whole);\n\t\tif (!found) return;','const reading: Reading = { ...how, less: true };\n\t\tconst whole = (sum?: ReadBudget) => shellCommands(script, 0, sum, reading);\n\t\tconst { found } = aside(came, whole);\n\t\tif (!found) return;'),
 ('j1 each text read as if a name may be joined',SR,'\tif (!mayJoin(script)) return readingsNamed(script, budget, false);\n',''),
 ('j2 no text read as if one may',SR,'if (!mayJoin(script)) return','if (script.length >= 0) return'),
 ('j3 main\'s readings join a name',SR,'const mains = readingsNamed(script, budget, true);','const mains = readingsNamed(script, budget, false);'),
 ('j4 the readings that join are paid from the budget',SR,'const ours = readingsNamed(script, came, false);','const ours = readingsNamed(script, budget, false);'),
 ('j5 the readings that join join none',SR,'const ours = readingsNamed(script, came, false);','const ours = readingsNamed(script, came, true);'),
 ('j6 the readings that join not among the sooner',SR,'return { ...mains, sooner, late };','return { ...mains, late };'),
 ('j7 the readings that join not late',SR,'return { ...mains, sooner, late };','return { ...mains, sooner };'),
 ('j8 the first that joins left out',SR,ALL,'const all = [...ours.asBash, ...ours.sooner];'),
 ('j9 those as bash that join left out',SR,ALL,'const all = [...ours.found, ...ours.sooner];'),
 ('j10 those sooner that join left out',SR,ALL,'const all = [...ours.found, ...ours.asBash];'),
 ('j11 no reading told to join none',SR,'const unread: Reading = { ...UNREAD, unjoined };','const unread: Reading = { ...UNREAD };'),
 ('j12 a name always joined',SE,'const names = unjoined ? HEREDOC_UNJOINED : HEREDOC;','const names = HEREDOC;'),
 ('j13 a name never joined',SE,'const names = unjoined ? HEREDOC_UNJOINED : HEREDOC;','const names = HEREDOC_UNJOINED;'),
 ('j14 the reader passes no word of joining',SH,'const named = heredocNamed(this.script, this.at, main, unjoined);','const named = heredocNamed(this.script, this.at, main);'),
 ('j15 any line a backslash ends may join',SE,'\t\tif (line.includes("<<")) return true;\n','\t\treturn true;\n'),
 ('j16 looked for by a pattern from each <',SE,'export function mayJoin(script: string): boolean {\n','export function mayJoin(script: string): boolean {\n\treturn /<<[^\\n]*\\\\\\n/.test(script);\n'),
 ('j17 a << anywhere above counts',SE,'script.slice(script.lastIndexOf("\\n", at) + 1, at)','script.slice(0, at)'),
 ('j18 no line may join',SE,'\t\tif (line.includes("<<")) return true;\n',''),
 ('f18 held farther read from what the budget has left',SR,'const { found } = aside(came, whole);\n\t\tif (!found) return;','const { found } = aside(budget, whole);\n\t\tif (!found) return;'),
 ('h1 each bracket walked to the text\'s end',SH,SOON,'closing(text, open, asBash)'),
 ('h2 every reading ends a bracket by stretches',SH,SOON,'closingSoon(text, open, asBash)'),
 ('h3 a bracket held farther not said',SH,'\t\tif (held > Math.max(end, walk || 0)) this.reading.more = true;\n',''),
 ('h4 a bracket held as far in main\'s whole',SH,'const far = this.reading.less && walk !== false ? walk : held;','const far = held;'),
 ('h5 braces held farther not said',SH,'\t\tif (may > end) this.reading.more = true;\n',''),
 ('h6 braces held as far in main\'s whole',SH,'if (may > end && !this.reading.less)','if (may > end)'),
 ('h7 a bracket said held farther wherever one is',SH,'if (held > Math.max(end, walk || 0)) this.reading.more = true;','this.reading.more = true;'),
 ('h8 braces said held farther wherever they are',SH,'if (may > end) this.reading.more = true;','this.reading.more = true;'),
 ('e1 the end never looked for by stretches',SE,'for (let size = 256; open + size < s.length; size *= 2) {','for (let size = 256; open + size < 0; size *= 2) {'),
 ('e2 a close in the stretch not taken',SE,'\t\tif (shut < part.length) return shut;\n',''),
 ('e3 bash\'s end in the stretch not taken',SE,'\t\tif (commandsEnd(part, open, asBash) < part.length) return s.length;\n',''),
 ('e4 the stretch four times as long each time',SE,'open + size < s.length; size *= 2','open + size < s.length; size *= 4'),
 ('e5 the last look says the text\'s end',SE,'\t}\n\treturn closing(s, open, asBash);\n}\n\n/** A `case`','\t}\n\treturn s.length;\n}\n\n/** A `case`'),
 ('e6 the close in a stretch not as bash',SE,'const shut = closing(part, open, asBash);','const shut = closing(part, open);'),
 ('e7 bash\'s end in a stretch not as bash',SE,'if (commandsEnd(part, open, asBash) < part.length)','if (commandsEnd(part, open) < part.length)'),
 ('e8 the last look not as bash',SE,'\t}\n\treturn closing(s, open, asBash);\n}\n\n/** A `case`','\t}\n\treturn closing(s, open);\n}\n\n/** A `case`'),
]
import os, re, sys
k, n = int(sys.argv[1]), int(sys.argv[2])
T=os.environ.get('BRK_TESTS','tests/core/internal/guardian tests/extensions/production-cloud-guardian').split()
ONLY=re.compile(os.environ.get('BRK_ONLY','.'))
for at,(name,f,a,b) in enumerate(B):
    if at % n != k or not ONLY.search(name): continue
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a), flush=True); continue
    open(f,'w').write(src.replace(a,b))
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=3',*T],capture_output=True,text=True,timeout=600)
        out=r.stdout+r.stderr
        fails=[l.strip()[:90] for l in out.splitlines() if ' × ' in l]
        by=out.count('AssertionError')
        other=[l.strip()[:90] for l in out.splitlines() if 'SyntaxError' in l or 'TypeError' in l or 'Transform failed' in l][:2]
        print('FAILS' if r.returncode and by else ('ERRORS' if r.returncode else 'SURVIVES'),name,'| rows',len(fails),'assertions',by,fails[:2],other, flush=True)
    except subprocess.TimeoutExpired:
        print('HANGS',name, flush=True)
    open(f,'w').write(src)
