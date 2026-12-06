import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ("d01 a record anew for each quoted word",S,'const ran = s[i] === "$" ? this.ran(s, i, this.past) : undefined;','const ran = s[i] === "$" ? this.ran(s, i, nonePast()) : undefined;'),
 ("d02 a joined dollar read again inside one read",S,'if (joined && at < past.joined) return;','if (joined && at < 0) return;'),
 ("d03 a joined dollar's reach not kept",S,'if (joined) past.joined = end;',''),
 ("d04 a joined dollar moves where the text is read on",S,'return joined ? undefined : end;','return end;'),
 ("d05 a joined dollar on a plain line not read beside",S,'if (next === "\\\\") this.ran(s, this.at, this.past);',''),
 ("d06 no group after then",B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if else elif while until do ! time { coproc".split(" "),'),
 ("d07 no group after do",B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until ! time { coproc".split(" "),'),
 ("d08 no group after a bang",B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until do time { coproc".split(" "),'),
 ("d09 no group in a group",B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until do ! time coproc".split(" "),'),
 ("d10 no group after a function's name",B_,'return rest.length === 1;','return false;'),
 ("d11 a group after any word of a function",B_,'return rest.length === 1;','return true;'),
 ("d12 a quoted fi closes",B_,'return !only || (!only.quoted && CLOSERS.has(only.text));','return !only || CLOSERS.has(only.text);'),
 ("d13 a quoted word leads a group",B_,'return words.every((w) => !w.quoted && LEADS.has(w.text));','return words.every((w) => LEADS.has(w.text));'),
 ("d14 a group after any words",B_,'return words.every((w) => !w.quoted && LEADS.has(w.text));','return true;'),
 ("d15 a default's quotes never read",S,'this.substitutions(inside, braces, true),','this.substitutions(inside, braces, false),'),
 ("d16 a body's quotes read as a default's",S,'quoted = quotes && !quoted;','quoted = !quoted;'),
 ("d17 a quote never closes",S,'quoted = quotes && !quoted;','quoted = quotes;'),
 ("d18 braces read for theirs read again",S,'const past = nonePast(braces);','const past = nonePast();'),
 ("d19 a brace after a redirection opens a group",S,'if (this.braced && brace && this.target === undefined)','if (this.braced && brace)'),
 ("d20 a quoted brace opens a group",S,'const brace = !this.quoted && this.text === "{";','const brace = this.text === "{";'),
 ("d21 a second word closes",B_,'if (more !== undefined) return false;',''),
 ("d22 two words after function",B_,'return rest.length === 1;','return rest.length >= 1;'),
]
T=['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts']
out=[]
for name,f,a,b in [x for x in B if x[0][:3] in ('d11','d13','d19','d22')]:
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
json.dump(out,open('../.tmp/breaks4b.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
