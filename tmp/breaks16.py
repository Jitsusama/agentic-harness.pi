# breaks16.py K N ROOT | check ROOT: every break of the heredoc change and the port, on the merged tree.
import subprocess, shutil, json, glob, sys, os, re
tmp = os.path.dirname(os.path.abspath(__file__))
check = sys.argv[1] == 'check'
root = sys.argv[2] if check else sys.argv[3]
k, n = (0, 1) if check else (int(sys.argv[1]), int(sys.argv[2]))
def listed(name, upto, argv):
    src = open(os.path.join(tmp, name)).read()
    env = {'__file__': os.path.join(tmp, name)}
    old = sys.argv; sys.argv = argv
    try: exec(src[: src.index(upto)], env)
    finally: sys.argv = old
    return env["B"]
D='lib/core/internal/guardian/'
RD=D+'cloud-shell-readings.ts'; G=D+'production-cloud-gate.ts'; ST=D+'cloud-script-steps.ts'; S=D+'cloud-shell.ts'; Bd=D+'cloud-read-budget.ts'
RET='return { all: found ?? own, own, again, torn, parted: how.parted, met };'
TOO='const asMainToo = parted || partedAsBash || (always && asBash.length > 0);'
MR='\tsumAsBash(budget);\n\tconst main: Reading = { ...AS_MAIN };\n'
NEW=[
 ('m05x a command taken to hand nothing on',S,'if (!hands && depth > 0)','if (depth > 0)'),
 ('m05d a first reader command kept as handing nothing on',S,'if (!hands && depth > 0)','if (!hands)'),
 ('m06x a command looked through anew',S,'\t\tif (plain !== undefined) continue;\n',''),
 ('m09x said again at the price of reading',S,': before.length + 1;',': script.length + 1;'),
 ('m10x said again free',S,': before.length + 1;',': 0;'),
 ('am8 the steps of main worked out each time',ST,'\t\tstepsIn(all, again ? new WeakMap() : undefined),','\t\tstepsIn(all),'),
 ('am1 a text said again paid by its commands as main too',S,'if (before) cost = reading.asMain ? paidAt(past, depth) : before.length + 1;','if (before) cost = before.length + 1;'),
 ('am2 a text said again paid whole in every reading',S,'if (before) cost = reading.asMain ? paidAt(past, depth) : before.length + 1;','if (before) cost = paidAt(past, depth);'),
 ('am3 what a text cost not kept',D+'cloud-shell-beside.ts','\tpast.kept.paid[depth] = paid;\n',''),
 ('am4 a command passed up unpaid as main',S,'\t\tif (reading.asMain) spend(budget, plain ?? 0);\n',''),
 ('am5 a command passed up paid in every reading',S,'\t\tif (reading.asMain) spend(budget, plain ?? 0);\n','\t\tspend(budget, plain ?? 0);\n'),
 ('am6 what looking through a command cost not kept',S,'past.plain.set(command, from - (budget?.left ?? 0));','past.plain.set(command, 0);'),
 ('am7 a text kept for nothing',S,'keep(past, depth, found, came - (budget?.left ?? 0));','keep(past, depth, found, 0);'),
 ('n1 met as the own pass met it',RD,'const met = reading.met || alone.met;','const met = alone.met;'),
 ('n2 met as the whole met it',RD,'const met = reading.met || alone.met;','const met = reading.met;'),
 ('n3 no wholes among the steps as bash',ST,'asBash: steps(asBash) };','asBash: asBash.map((one) => stepsIn(one.own, known)) };'),
 ('n4 parted as the own pass met it',RD,'\t\thow.parted ||= reading.parted;\n',''),
 ('n5 parted as the whole met it',RD,'\t\thow.parted ||= alone.parted;\n',''),
 ('n6 calls as bash from the own alone',G,'asBash.map((reading) => callsOf(reading, sum, !mains)),','asBash.map((reading) => callsIn(reading.own, undefined, sum, !mains)),'),
 ('n7 calls as bash from the whole alone',G,'asBash.map((reading) => callsOf(reading, sum, !mains)),','asBash.map((reading) => callsIn(reading.all, undefined, sum, !mains)),'),
 ('n8 main judged without its reading as bash',G,'asBash: ownAsBash }','asBash: [] }'),
 ('n9 main judged from no sum',G,'mains ? mainReadings(command, budget) : [];','mains ? mainReadings(command, undefined) : [];'),
 ('n10 main judged as ever',G,'\tconst { asEver, asMain, asBash } = own\n\t\t?','\tconst { asEver, asMain, asBash } = !own\n\t\t?'),
 ('y3 a text with nothing beside read for nothing',RD,'\t\t\tspend(sum, cost);\n',''),
 ('y5 the whole never kept',RD,RET,RET.replace('found ?? own','own')),
 ('y10 the whole kept though it never stood',RD,RET,RET.replace('found ?? own','found ?? []')),
 ('p3 parted never handed on',RD,RET,RET.replace('parted: how.parted, ','')),
 ('p4 met never handed on',RD,RET,RET.replace(', met }',' }')),
 ('y9 the own pass paid from no sum',RD,'const own = shellCommands(script, 0, sum, alone, nonePast(true));','const own = shellCommands(script, 0, undefined, alone, nonePast(true));'),
 ('y11 the whole as bash paid from the text\'s sum',RD,'const { found, cost } = aside(sum, whole);','const { found, cost } = aside(budget, whole);'),
 ('z1 the whole\'s calls paid from the text\'s sum',G,'aside(budget, (sum) => callsIn(all, idle, sum, holds));','aside(budget, () => callsIn(all, idle, budget, holds));'),
 ('z3 the own calls paid from no sum',G,'const kept = callsIn(own, idle, budget, holds);','const kept = callsIn(own, idle, undefined, holds);'),
 ('q1 main read from the text\'s sum',RD,'const came = budget && { left: budget.left };','const came = budget;'),
 ('q2 main never read beside',RD,TOO,'const asMainToo = false;'),
 ('q3 main always read beside',RD,TOO,'const asMainToo = true;'),
 ('q4 a torn reading parted only as it met',RD,'return { found: [first, second], asBash, parted: true, partedAsBash };','return { found: [first, second], asBash, parted: first.parted === true, partedAsBash };'),
 ('q7 the second reading as the first',RD,'const second = read({ ...UNREAD, quotes: false });','const second = read({ ...UNREAD });'),
 ('ps1 the sum set after the first reading spent',RD,'\tsumAsBash(budget);\n\tconst read = ','\tconst read = '),
 ('pm1 main readings sum set after the first spent',RD,MR,MR.replace('\tsumAsBash(budget);\n','')),
 ('pm2 main readings without the one as bash',RD,'return [first, ...mainAsBash(script, budget, main.met)];','return [first];'),
 ('pm4 main readings own unpaid',RD,'const first = readAsMain(script, budget, main);\n\treturn [first,','const first = readAsMain(script, undefined, main);\n\treturn [first,'),
 ('pm5 main readings as bash paid from no sum',RD,'return [first, ...mainAsBash(script, budget, main.met)];','return [first, ...mainAsBash(script, undefined, main.met)];'),
 ('pm6 main readings as bash made without need',RD,'return [first, ...mainAsBash(script, budget, main.met)];','return [first, ...mainAsBash(script, budget, true)];'),
 ('ps3 the reading as bash paid from the budget',RD,'(sum) => read(more, sum));','() => read(more, budget));'),
 ('ps4 made without need',RD,'\tif (!met) return [];\n',''),
 ('ps5 the reading as bash not told to read so',RD,'const more: Reading = { ...UNREAD, asBash: true };','const more: Reading = { ...UNREAD, asBash: false };'),
 ('ps6 main as bash not told to read so',RD,'{ ...AS_MAIN, asBash: true }','{ ...AS_MAIN, asBash: false }'),
 ('ps10 main read as ever where only as bash parted',RD,'const asMain = parted ? readAsMain(script, came, main) : undefined;','const asMain = readAsMain(script, came, main);'),
 ('ps11 main not known to have met one',RD,'parted ? main.met : true);','parted ? main.met : false);'),
 ('ps11b main as bash wherever one parted',RD,'parted ? main.met : true);','true);'),
 ('pg2 calls as bash paid from the budget',G,'asBash.map((reading) => callsOf(reading, sum, !mains)),','asBash.map((reading) => callsOf(reading, budget, !mains)),'),
 ('pr11 a quoted $( ends as ever',S,'const end = closing(s, this.at + 1, this.reading.asBash);','const end = closing(s, this.at + 1, false);'),
 ('pr12 a $( ends as ever',S,'const end = closing(text, open, this.reading.asBash);','const end = closing(text, open, false);'),
 ('y2 a sum run out stops the whole read',Bd,'{ left: budget.left };\n\tconst found = withinBudget(() => reads(sum));','{ left: budget.left };\n\tconst found = reads(sum);'),
 ('pb2 a spent sum stops all',Bd,'sumAsBash(budget);\n\tconst found = withinBudget(() => reads(sum));','sumAsBash(budget);\n\tconst found = reads(sum);'),
 ('s10 what is read beside never followed',ST,'\t\t\t...whole.map((one) => one.all),\n',''),
 ('s12 readings beside before the own',ST,'\t\t\t...readings.map((one) => one.own),\n\t\t\t...whole.map((one) => one.all),\n','\t\t\t...whole.map((one) => one.all),\n\t\t\t...readings.map((one) => one.own),\n'),
 ('s12b the own readings never followed',ST,'\t\t\t...readings.map((one) => one.own),\n',''),
 ('pt2 no steps as bash',ST,'asBash: steps(asBash) };','asBash: [] };'),
 ('r03 the own pass read with guesses',RD,'shellCommands(script, 0, sum, alone, nonePast(true));','shellCommands(script, 0, sum, alone, nonePast());'),
 ('pm3 main readings not as main',RD,'quotes: false, asMain: true };','quotes: false, asMain: false };'),
]
old = listed('breaks15.py', '\nos.chdir(root)', ['x', '0', '1', root])
port = [('p' + b[0], *b[1:]) for b in listed('brk-port3.py', '\nT=', ['x'])]
B = NEW + old + port
seen=set(); uniq=[]
for b in B:
    key=(b[2],b[3])
    if key in seen: continue
    seen.add(key); uniq.append(b)
B=uniq
os.chdir(root)
LIB=sorted(glob.glob(D+'*.ts'))+['extensions/production-cloud-guardian/door.ts']
def where(f, a):
    if os.path.exists(f) and open(f).read().count(a)==1: return f
    hit=[p for p in LIB if open(p).read().count(a)==1]
    return hit[0] if len(hit)==1 else None
if check:
    skips=[b for b in B if where(b[1], b[2]) is None]
    print(len(B), "breaks,", len(skips), "find no line")
    for b in skips: print("SKIP", b[0], "|", os.path.basename(b[1]), "|", repr(b[2])[:150])
    sys.exit(0)
T=sorted(glob.glob('tests/core/internal/guardian/cloud-*.test.ts'))+['tests/core/internal/guardian/production-cloud-gate.test.ts']+sorted(glob.glob('tests/extensions/production-cloud-guardian/door*.test.ts'))
def run():
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=2',*T],capture_output=True,text=True,timeout=500)
        txt=r.stdout+r.stderr
    except subprocess.TimeoutExpired:
        return {"timed out"}
    return {re.sub(r'\s+\d+\s*ms$', '', l.strip())[:130] for l in txt.splitlines() if ' × ' in l}
base=run()
print("baseline fails", len(base), flush=True)
out=[]
for i,(name,f,a,b) in enumerate(B):
    if i % n != k: continue
    f=where(f,a)
    if f is None: print("SKIP", i, name, flush=True); out.append((i,name,"skip",[])); continue
    s=open(f).read()
    keep=os.path.join(tmp,'break16.keep.%d' % k)
    shutil.copy(f,keep)
    try:
        open(f,'w').write(s.replace(a,b))
        fails=sorted(run()-base)
        print(("FAILS %d" % len(fails)) if fails else "SURVIVES", "|", i, name, "|", " ;; ".join(x[:90] for x in fails[:3]), flush=True)
        out.append((i,name,len(fails),fails[:6]))
    finally:
        shutil.copy(keep,f)
json.dump(out,open(os.path.join(tmp,'breaks16-%d.json' % k),'w'))
print("worker", k, "done:", sum(1 for o in out if o[2]!="skip" and o[2]), "fail of", len(out), "skipped", sum(1 for o in out if o[2]=="skip"))
