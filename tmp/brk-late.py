import subprocess
G='lib/core/internal/guardian/'
SC=G+'cloud-scripts.ts'
ST=G+'cloud-script-steps.ts'
SR=G+'cloud-shell-readings.ts'
SH=G+'cloud-shell.ts'
SE=G+'cloud-shell-ends.ts'
LATER='(one) => runs(one) && !here.has(JSON.stringify(one)),'
SOON='(sooner ? closingSoon : closing)(text, open, asBash)'
B=[
 ('l1 never judged with the late readings',SC,'\t\tif (made.some((one) => one.later)) made.push(judged(true, true));\n',''),
 ('l2 always judged a third time',SC,'made.some((one) => one.later)','made.length > 0'),
 ('l3 the third judgement without the late readings',SC,'made.push(judged(true, true))','made.push(judged(true))'),
 ('l4 a late step that runs nothing asks for a third',SC,LATER,'(one) => !here.has(JSON.stringify(one)),'),
 ('l5 a late step taken already asks for a third',SC,LATER,'(one) => runs(one),'),
 ('l6 the late readings in no judgement',SC,'const asBash = late ? [...made.asBash, ...made.late] : made.asBash;','const asBash = made.asBash;'),
 ('l7 the late readings in each judgement as bash',SC,'const asBash = late ? [...made.asBash, ...made.late] : made.asBash;','const asBash = [...made.asBash, ...made.late];'),
 ('l8 later never said with findings',SC,'return { found: whole, more, leftOut, later };','return { found: whole, more, leftOut, later: false };'),
 ('l9 later never said with none',SC,'return { found: null, more, leftOut, later };','return { found: null, more, leftOut, later: false };'),
 ('l10 only the first judgement kept',SC,'found: made.map((one) => one.found).reduce(joined)','found: made[0]?.found ?? null'),
 ('s1 the late steps left out of all the steps',ST,'return [...asEver, ...asBash, ...late];','return [...asEver, ...asBash];'),
 ('s2 the farther whole in main\'s place',ST,'(!farther && one.mains) || one.all','one.all'),
 ('s3 the late readings among main\'s as bash',ST,'const mains = asBash.filter((one) => !late.includes(one));','const mains = asBash;'),
 ('s4 no farther whole made late',ST,'const farther = [...asEver, ...mains].filter((one) => one.mains);','const farther: ShellReading[] = [];'),
 ('s5 the late readings give no steps',ST,'\t\t...steps(late, true),\n',''),
 ('s6 no late steps',ST,'asBash: steps(mains), late: all }','asBash: steps(mains), late: [] }'),
 ('s7 main\'s whole in the late steps',ST,'const steps = (readings: readonly ShellReading[], farther = false) => {','const steps = (readings: readonly ShellReading[], _f = false, farther = false) => {'),
 ('r1 no late readings said',SR,'return { asEver: found, asMain, asBash: all, late };','return { asEver: found, asMain, asBash: all, late: [] };'),
 ('r2 no whole as main held it, a guess met',SR,'const mains = found && asMainHeld(how, reading);','const mains = undefined;'),
 ('r3 no whole as main held it',SR,'\t\tconst mains = asMainHeld(how, reading);\n','\t\tconst mains = undefined;\n'),
 ('r4 main\'s whole held as far as any',SR,'{ ...how, less: true }','{ ...how }'),
 ('r5 a whole more made wherever one is',SR,'return met.more ? aside(came, whole).found : undefined;','return aside(came, whole).found;'),
 ('r6 a bracket ended sooner is no late reading',SR,'const late = [...(ended ? [ended] : []), ...guessSooner, ...below];','const late = [...guessSooner, ...below];'),
 ('r7 a guess ended sooner is no late reading',SR,'const late = [...(ended ? [ended] : []), ...guessSooner, ...below];','const late = [...(ended ? [ended] : []), ...below];'),
 ('r8 the lines below are no late reading',SR,'const late = [...(ended ? [ended] : []), ...guessSooner, ...below];','const late = [...(ended ? [ended] : []), ...guessSooner];'),
 ('h1 each bracket walked to the text\'s end',SH,SOON,'closing(text, open, asBash)'),
 ('h2 every reading ends a bracket by stretches',SH,SOON,'closingSoon(text, open, asBash)'),
 ('h3 a bracket held farther not said',SH,'\t\tif (held > Math.max(end, walk || 0)) this.reading.more = true;\n',''),
 ('h4 a bracket held as far in main\'s whole',SH,'const far = this.reading.less && walk !== false ? walk : held;','const far = held;'),
 ('h5 braces held farther not said',SH,'\t\tif (may > end) this.reading.more = true;\n',''),
 ('h6 braces held as far in main\'s whole',SH,'if (may > end && !this.reading.less)','if (may > end)'),
 ('h7 the line joined to a name not read',SH,'if (named.joined && !this.past.alone)','if (named.joined && this.past.alone)'),
 ('h8 the line joined read in the text\'s own',SH,'if (named.joined && !this.past.alone)','if (named.joined)'),
 ('h9 all below the join read',SH,'this.script.slice(join, lineEnd(this.script, join))','this.script.slice(join)'),
 ('h10 a joined name\'s body not read beside',SH,'\t\tif (heredoc.joined && !shell && !this.past.alone) this.alike(body);\n',''),
 ('h11 a fed body read beside too',SH,'if (heredoc.joined && !shell && !this.past.alone)','if (heredoc.joined && !this.past.alone)'),
 ('h12 a joined name\'s body in the text\'s own',SH,'if (heredoc.joined && !shell && !this.past.alone)','if (heredoc.joined && !shell)'),
 ('e1 the end never looked for by stretches',SE,'for (let size = 256; open + size < s.length; size *= 2) {','for (let size = 256; open + size < 0; size *= 2) {'),
 ('e2 a close in the stretch not taken',SE,'\t\tif (shut < part.length) return shut;\n',''),
 ('e3 bash\'s end in the stretch not taken',SE,'\t\tif (commandsEnd(part, open, asBash) < part.length) return s.length;\n',''),
 ('e4 the stretch four times as long each time',SE,'open + size < s.length; size *= 2','open + size < s.length; size *= 4'),
 ('e5 the last look says the text\'s end',SE,'\t}\n\treturn closing(s, open, asBash);\n}\n\n/** A `case`','\t}\n\treturn s.length;\n}\n\n/** A `case`'),
 ('e6 the close in a stretch not as bash',SE,'const shut = closing(part, open, asBash);','const shut = closing(part, open);'),
 ('e7 bash\'s end in a stretch not as bash',SE,'if (commandsEnd(part, open, asBash) < part.length)','if (commandsEnd(part, open) < part.length)'),
 ('e8 the last look not as bash',SE,'\t}\n\treturn closing(s, open, asBash);\n}\n\n/** A `case`','\t}\n\treturn closing(s, open);\n}\n\n/** A `case`'),
 ('e9 no name said joined',SE,'joined: found[0].includes("\\\\\\n"),','joined: false,'),
 ('e10 each name said joined',SE,'joined: found[0].includes("\\\\\\n"),','joined: true,'),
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
