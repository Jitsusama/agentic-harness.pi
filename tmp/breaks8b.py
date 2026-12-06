import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; E='lib/core/internal/guardian/cloud-shell-ends.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ('t10 a text anew each time',B_,'const known = past.texts.get(text) ?? fresh;','const known = fresh;'),
 ('t11 a text never kept',B_,'\tpast.texts.set(text, known);\n',''),
 ('m01 what a text was read as never kept',S,'\tif (past.kept) past.kept.read[depth] = found;\n',''),
 ('m04 a script handed on with a record of its own',S,'return shellCommands(text, depth + 1, budget, reading, apart(past, text));','return shellCommands(text, depth + 1, budget, reading, nonePast());'),
 ('m05 a command taken to hand nothing on',S,'if (!hands) past.plain.add(command);','past.plain.add(command);'),
 ('m06 a command looked through anew',S,'\t\tif (past.plain.has(command)) continue;\n',''),
 ('m08 what a writer ran never kept',S,'\t\tkept[this.depth] = added;\n',''),
 ('m09 said again at the price of reading',S,'spend(budget, (before ?? script).length + 1);','spend(budget, script.length + 1);'),
 ('m10 said again free',S,'spend(budget, (before ?? script).length + 1);','if (!before) spend(budget, script.length + 1);'),
 ('m11 a writer read though kept',S,'if (!kept[this.depth]) read();','read();'),
 ('a01 alike whatever feeds them',B_,'\tif (one.piped !== other.piped) return false;\n',''),
 ('a02 alike as far as the shorter goes',B_,'\tif (one.words.length !== other.words.length) return false;\n',''),
 ('a03 alike whatever is quoted',B_,'word.text === twin?.text && word.quoted === twin.quoted','word.text === twin?.text'),
 ('a04 alike whatever the words',B_,'word.text === twin?.text && word.quoted === twin.quoted','word.quoted === twin?.quoted'),
 ('g14 a line substitution read with a record of its own',S,'this.inner(s.slice(this.at + 2, end), within(this.past, this.at + 2));','this.inner(s.slice(this.at + 2, end));'),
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
json.dump(out,open('../.tmp/breaks8b.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
