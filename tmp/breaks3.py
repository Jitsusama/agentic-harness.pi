import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; E='lib/core/internal/guardian/cloud-shell-ends.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ("c05 no word that ends a compound closes",S,'return more === undefined && (!only || CLOSERS.has(only.text));','return more === undefined && !only;'),
 ("c07 a brace that is an argument opens a group",S,'const first = this.words.length === 0 && this.target === undefined;','const first = true;'),
 ("c08 a quoted brace opens a group",S,'if (this.braced && first && !this.quoted && this.text === "{")','if (this.braced && first && this.text === "{")'),
 ("c22 a later end looked for again inside one read",S,'const far = at >= past.bracket ? commandsEnd(text, open) : end;','const far = commandsEnd(text, open);'),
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
            r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=300)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:150] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, len(fails) if rc else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks3.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
