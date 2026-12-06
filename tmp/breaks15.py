import subprocess, shutil, json, glob, sys, os
k, n, root = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
tmp = os.path.dirname(os.path.abspath(__file__))
def listed(name):
    src = open(os.path.join(tmp, name)).read()
    env = {}
    exec(src[: src.index("\nT=")], env)
    return env["B"]
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; E=D+'cloud-shell-ends.ts'; B_=D+'cloud-shell-beside.ts'; ST=D+'cloud-script-steps.ts'
ALL='const all = [...own, ...whole.map((one) => one.all)];'
NEW=[
 ('s10 what is read beside never followed',ST,ALL,'const all = [...own];'),
 ('s12 readings beside before the own',ST,ALL,'const all = [...whole.map((one) => one.all), ...own];'),
 ('s12b the own readings never followed',ST,ALL,'const all = [...readings.map((one) => one.all)];'),
 ('s14 steps worked out each time',ST,'known?.get(one) ?? stepsFor(one.words)','stepsFor(one.words)'),
 ('s15 a reading beside where none was read',ST,'readings.filter((one) => one.all !== one.own)','readings'),
 ('s16 steps of a text said again never kept',ST,'const known = again ? new WeakMap<ShellCommand, Step[]>() : undefined;','const known = undefined as WeakMap<ShellCommand, Step[]> | undefined;'),
 ('m1 main read with readings beside',S,'const all = shellCommands(script, 0, budget, reading, nonePast(true));','const all = shellCommands(script, 0, budget, reading, nonePast());'),
 ('m2 main said again untold',S,'return { all, own: all, again: reading.again };','return { all, own: all, again: false };'),
 ('m3 main steps of a text said again never kept',ST,'return stepsIn(all, again ? new WeakMap() : undefined);','return stepsIn(all, undefined);'),
 ('m4 main reads a trap',S,'scriptsWithin(command, budget, handed, reading.asMain)','scriptsWithin(command, budget, handed)'),
 ('m5 main reads a quote in braces',S,'{ ...UNREAD, quotes: false, asMain: true }','{ ...UNREAD, quotes: true, asMain: true }'),
 ('m6 main names a heredoc as now',S,'heredocNamed(this.script, this.at, reading.asMain)','heredocNamed(this.script, this.at)'),
]
old = listed('breaks8.py') + listed('breaks10.py') + [b for b in listed('breaks9d.py') if not b[0].startswith(('s10','s11','s12','s13','s14','s15'))]
B = old + NEW
BUD=D+'cloud-budget.ts'; G=D+'production-cloud-gate.ts'; H=D+'cloud-shell-hands.ts'
B=B+[
 ('y1 what is read beside paid from the text\'s sum',BUD,'const sum = budget && { left: budget.left };','const sum = budget;'),
 ('y2 a sum run out stops the whole read',BUD,'const found = withinBudget(() => reads(sum));','const found = reads(sum);'),
 ('y3 a text with nothing beside read for nothing',S,'\t\t\tspend(budget, cost);\n',''),
 ('y4 a whole that ran out taken for found',S,'if (found !== undefined && !reading.guessed) {','if (!reading.guessed) {'),
 ('y5 the whole never kept',S,'return { all: found ?? own, own, again, torn, parted };','return { all: own, own, again, torn, parted };'),
 ('y10 the whole kept though it never stood',S,'return { all: found ?? own, own, again, torn, parted };','return { all: found ?? [], own, again, torn, parted };'),
 ('y6 torn as the whole met it',S,'const torn = reading.torn || alone.torn;','const torn = reading.torn;'),
 ('y6b torn as the own pass met it',S,'const torn = reading.torn || alone.torn;','const torn = alone.torn;'),
 ('y7 again as the own pass met it',S,'const again = reading.again || alone.again;','const again = alone.again;'),
 ('y8 again as the whole met it',S,'const again = reading.again || alone.again;','const again = reading.again;'),
 ('y9 the own pass paid from no sum',S,'const own = shellCommands(script, 0, budget, alone, nonePast(true));','const own = shellCommands(script, 0, undefined, alone, nonePast(true));'),
 ('z1 the whole\'s calls paid from the text\'s sum',G,'aside(budget, (sum) => callsIn(all, idle, sum));','aside(budget, () => callsIn(all, idle, budget));'),
 ('z2 calls whose sum ran out taken for none',G,'found ? found.concat(unsaid(kept, found, sameCall)) : kept;','found ? found.concat(unsaid(kept, found, sameCall)) : [];'),
 ('z3 the own calls paid from no sum',G,'const kept = callsIn(own, idle, budget);','const kept = callsIn(own, idle, undefined);'),
 ('z4 calls told by their joined text',G,'\tone.piped === other.piped &&\n\tone.words.every((word, at) => word === other.words[at]);','\tone.piped === other.piped;'),
 ('z5 a pipe not told',G,'\tone.piped === other.piped &&\n',''),
 ('z6 calls told by their words alone',G,'\tone.text === other.text &&\n',''),
 ('w1 a trap read behind any word',H,'if (name === "trap" && !asMain && leads) {','if (name === "trap" && !asMain) {'),
 ('w2 a trap read for main',H,'if (name === "trap" && !asMain && leads) {','if (name === "trap" && leads) {'),
]
B=B+[
 ('p1 parted as the own pass met it',S,'const parted = reading.parted || alone.parted;','const parted = alone.parted;'),
 ('p2 parted as the whole met it',S,'const parted = reading.parted || alone.parted;','const parted = reading.parted;'),
 ('p3 parted never handed on',S,'return { all: found ?? own, own, again, torn, parted };','return { all: found ?? own, own, again, torn };'),
 ('e1 a joined line parts nothing',S,'\t\tif (joined) this.reading.parted = true;\n',''),
 ('e2 one join untold',E,'joined ||= parts.length > 1;','joined ||= parts.length > 2;'),
 ('e3 a joined name untold',E,'\t\tjoined ||= parts.length > 1;\n\t\tconst bare = heredoc.stripTabs ? line.replace(/^\\t+/, "") : line;\n\t\tif (bare === heredoc.name) break;\n','\t\tconst bare = heredoc.stripTabs ? line.replace(/^\\t+/, "") : line;\n\t\tif (bare === heredoc.name) break;\n\t\tjoined ||= parts.length > 1;\n'),
 ('e4 every body parts',S,'\t\tif (joined) this.reading.parted = true;\n','\t\tthis.reading.parted = true;\n'),
 ('q1 main read from the text\'s sum',S,'const asMain = budget && { left: budget.left };','const asMain = budget;'),
 ('q2 main never read beside',S,'return parted ? [...found, readingAsMain(script, asMain)] : found;','return found;'),
 ('q3 main always read beside',S,'return parted ? [...found, readingAsMain(script, asMain)] : found;','return [...found, readingAsMain(script, asMain)];'),
 ('q4 a torn reading parted only as it met',S,'return { found: [first, read(false)], parted: true };','return { found: [first, read(false)], parted: first.parted === true };'),
 ('q5 a later brace parts nothing',S,'\t\tif (end !== this.script.indexOf("}", this.at)) reading.parted = true;\n',''),
 ('q6 calls judged from the readings alone',G,'return callReadings(command, budget).flatMap(','return shellReadings(command, budget).flatMap('),
]
B=B+listed('brk-filler.py')
seen=set(); uniq=[]
for b in B:
    key=(b[1],b[2],b[3])
    if key in seen: continue
    seen.add(key); uniq.append(b)
B=uniq
os.chdir(root)
T=sorted(glob.glob('tests/core/internal/guardian/cloud-s*.test.ts'))+['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/production-cloud-gate.test.ts']
out=[]
for i,(name,f,a,b) in enumerate(B):
    if i % n != k: continue
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", i, name, s.count(a), flush=True); out.append((i,name,"skip",[])); continue
    keep=os.path.join(tmp,'break.keep.%d' % k)
    shutil.copy(f,keep)
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=2',*T],capture_output=True,text=True,timeout=400)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:110] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", i, name, "|", " ;; ".join(fails[:3]), flush=True)
        out.append((i,name, (len(fails) if rc else 0), fails[:6], rc))
    finally:
        shutil.copy(keep,f)
json.dump(out,open(os.path.join(tmp,'breaks15-%d.json' % k),'w'))
print("worker", k, "done:", sum(1 for o in out if o[2]!="skip" and o[4]), "fail of", len(out))
