import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ("e02 a brace as an argument closes",B_,'if (more !== undefined) return false;\n\treturn !only || (!only.quoted && CLOSERS.has(only.text));','return true;'),
 ("e05 no word that ends a compound closes",B_,'return !only || (!only.quoted && CLOSERS.has(only.text));','return !only;'),
 ("e06 a closer among more words closes",B_,'if (more !== undefined) return false;\n\treturn !only || (!only.quoted && CLOSERS.has(only.text));','return !only || words.some((w) => CLOSERS.has(w.text));'),
 ("e07 a brace that is an argument opens a group",S,'this.open += opensGroup(this.words) ? 1 : 0;','this.open += 1;'),
 ("e09 a brace group never opened",S,'this.open += opensGroup(this.words) ? 1 : 0;','this.open += 0;'),
 ("e10 no join on a line of commands",S,'if (next === "\\\\") this.ran(s, this.at, this.past);','if (next === "x") this.ran(s, this.at, this.past);'),
 ("e18 a parameter's substitutions counted again",S,'const ran = this.beside(from, () =>','const ran = this.beside(this.commands.length, () =>'),
 ("e20 a text read on from the later end",S,'return joined ? undefined : end;','return joined ? undefined : Math.max(end, far);'),
 ("e25 a kept dollar read in a text",S,'\t\t\tif (text[i] === "\\\\") i += 1;\n\t\t\telse if (text[i] === \'"\')','\t\t\tif (text[i] === \'"\')'),
 ("e26 a joined dollar in a text not read",S,'const joined = open > at + 1;','const joined = false;'),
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
json.dump(out,open('../.tmp/breaks5.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
