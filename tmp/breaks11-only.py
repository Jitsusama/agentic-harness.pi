import subprocess, shutil, json, glob, sys, os
k, n, root = 9, 1, sys.argv[1]
ONLY=set(int(x) for x in sys.argv[2].split(','))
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
 ('m6 main names a heredoc as now',S,'heredocNamed(this.script, this.at, this.reading.asMain)','heredocNamed(this.script, this.at)'),
]
old = listed('breaks8.py') + listed('breaks10.py') + [b for b in listed('breaks9d.py') if not b[0].startswith(('s10','s11','s12','s13','s14','s15'))]
B = old + NEW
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
    if i not in ONLY: continue
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", i, name, s.count(a), flush=True); out.append((i,name,"skip",[])); continue
    keep=os.path.join(tmp,'break.keep.%d' % k)
    shutil.copy(f,keep)
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run',*T],capture_output=True,text=True,timeout=400)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:110] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", i, name, "|", " ;; ".join(fails[:3]), flush=True)
        out.append((i,name, (len(fails) if rc else 0), fails[:6], rc))
        if rc and not fails: print('   TAIL:', txt[-1500:], flush=True)
    finally:
        shutil.copy(keep,f)
json.dump(out,open(os.path.join(tmp,'breaks11-%d.json' % k),'w'))
print("worker", k, "done:", sum(1 for o in out if o[2]!="skip" and o[4]), "fail of", len(out))
