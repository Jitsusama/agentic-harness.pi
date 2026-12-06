import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; E='lib/core/internal/guardian/cloud-shell-ends.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ('t02 a pair not read as handed on outside quotes',S,'new Set([ticked(inside), ticked(inside, true)])','new Set([ticked(inside, true)])'),
 ('t17 a part taken for the whole',B_,'return { ...past, at: past.at + from };','return { ...past, at: from };'),
]
T=['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts']
out=[]
for name,f,a,b in B:
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", name, s.count(a), flush=True); out.append((name,"skip")); continue
    shutil.copy(f,'../.tmp/break.keep')
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=120)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:130] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, len(fails) if rc else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks7b.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
