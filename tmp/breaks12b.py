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
BUD=D+'cloud-budget.ts'; G=D+'production-cloud-gate.ts'
B=[
 ('y6 torn as the whole met it',S,'return { all: found ?? own, own, again, torn: alone.torn };','return { all: found ?? own, own, again, torn: reading.torn };'),
 ('y8 again as the whole met it',S,'const again = reading.again || alone.again;','const again = reading.again;'),
 ('z1 the whole\'s calls paid from the text\'s sum',G,'aside(budget, (sum) => callsIn(all, idle, sum));','aside(budget, () => callsIn(all, idle, budget));'),
 ('y10 the whole kept though it never stood',S,'all: found ?? own, own, again','all: found ?? [], own, again'),
]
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
json.dump(out,open(os.path.join(tmp,'breaks12b-%d.json' % k),'w'))
print("worker", k, "done:", sum(1 for o in out if o[2]!="skip" and o[4]), "fail of", len(out))
