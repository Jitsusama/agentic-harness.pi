import subprocess, shutil, json, glob
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; B_=D+'cloud-shell-beside.ts'
SAID='\t\tif (saidIn(added, this.commands.slice(from))) return [];\n'
B=[
 ('t01 a pair not read as it stands',S,'\t\tthis.inner(inside);\n\t\tif (this.past.alone) return;\n','\t\tif (this.past.alone) return;\n'),
 ('t07 a reading beside thinned by wording',S,SAID+'\t\tthis.reading.guessed = true;\n\t\treturn added;','\t\tconst found = this.commands.slice(from);\n\t\tconst thin = added.filter((one) => !saidIn([one], found));\n\t\tif (thin.length > 0) this.reading.guessed = true;\n\t\treturn thin;'),
 ('t08 said in any order',B_,'\t\tat += 1;\n\t}\n\treturn [];','\t\tat = 0;\n\t}\n\treturn [];'),
 ('t09 a reading beside never left out',S,SAID,''),
 ('t10 a text anew each time',B_,'const kept = past.texts.get(text) ?? { read: [], alone: [], wrote: [] };','const kept = { read: [], alone: [], wrote: [] };'),
 ('t11 a text never kept',B_,'\tpast.texts.set(text, kept);\n',''),
 ('t16 texts not shared with a text',B_,'return { ...past, at: 0, marks: none(), alone, kept };','return { ...past, at: 0, marks: none(), alone, kept, texts: new Map() };'),
 ('m01 what a text was read as never kept',S,'\tkeep(past, depth, found);\n',''),
 ('m02 said again from whatever depth',B_,'return past.kept?.[past.alone ? "alone" : "read"][depth];','return past.kept?.[past.alone ? "alone" : "read"].find(Boolean);'),
 ('m04 a script handed on with a record of its own',S,'const whole = apart(past, text, past.alone || depth > 0);','const whole = nonePast(past.alone || depth > 0);'),
 ('m11 a writer read though kept',S,'if (before) spend(this.budget, before.length + 1);\n\t\telse read();','if (before) spend(this.budget, before.length + 1);\n\t\tread();'),
 ('g23 the last word ends',B_,'\t\t\tthis.ends = !quoted && CLOSERS.has(text);\n','\t\t}\n\t\tthis.ends = !quoted && CLOSERS.has(text);\n\t\tif (this.count === 0) {\n'),
]
T=sorted(glob.glob('tests/core/internal/guardian/cloud-s*.test.ts'))+['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts','tests/core/internal/guardian/production-cloud-gate.test.ts']
out=[]
for name,f,a,b in B:
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", name, s.count(a), flush=True); out.append((name,"skip")); continue
    shutil.copy(f,'../.tmp/break.keep')
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=180)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:130] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, len(fails) if rc else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks10.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
