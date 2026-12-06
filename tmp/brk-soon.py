import subprocess, sys
D='lib/core/internal/guardian/'
S=D+'cloud-shell.ts'; E=D+'cloud-shell-ends.ts'
MORE='const sooner = first.soon && withinBudget(() => read(true, true, came));'
B=[
 ('s1 no reading more made',S,'\tif (sooner) found.push(sooner);\n',''),
 ('s2 the reading more paid from the budget',S,'read(true, true, came)','read(true, true)'),
 ('s3 a spent sum for it stops all',S,MORE,'const sooner = first.soon && read(true, true, came);'),
 ('s4 made without need',S,MORE,'const sooner = withinBudget(() => read(true, true, came));'),
 ('s5 soon as the whole met it only',S,'const soon = reading.soon || alone.soon;','const soon = reading.soon;'),
 ('s6 soon as the own pass met it only',S,'const soon = reading.soon || alone.soon;','const soon = alone.soon;'),
 ('s7 the own pass not told to read so',S,'const alone: Reading = { ...UNREAD, quotes, sooner };','const alone: Reading = { ...UNREAD, quotes };'),
 ('s8 the reading more not told to read so',S,'const reading: Reading = { ...UNREAD, quotes, sooner };','const reading: Reading = { ...UNREAD, quotes };'),
 ('s9 soon not handed on',S,'return { all: found ?? own, own, again, torn, parted, soon };','return { all: found ?? own, own, again, torn, parted };'),
 ('s11 a $( in a text ends as ever',S,'closingAs(this.reading, text, open)','closingAs({}, text, open)'),
 ('s13 a $\' not told of',S,'\t\tthis.reading.soon = true;\n',''),
 ('s14 a $\' no quoted word',S,'\t\tthis.quoted ||= this.reading.sooner === true;\n',''),
 ('s15 a $\' read as ever in the reading more',S,'if (this.reading.sooner) this.add(text, end + 1 - this.at);\n\t\telse this.add("$", 1);','this.add("$", 1);'),
 ('s16 a $\' read as bash has it in each',S,'if (this.reading.sooner) this.add(text, end + 1 - this.at);\n\t\telse this.add("$", 1);','this.add(text, end + 1 - this.at);'),
 ('e1 every bracket said to end sooner',E,'reading.soon ||= may < end;','reading.soon = true;'),
 ('e1b a later end told of too',E,'reading.soon ||= may < end;','reading.soon ||= may !== end;'),
 ('e1c a later end not taken',E,'if (reading.sooner) return may;','if (reading.sooner) return Math.min(may, end);'),
 ('e2 a bracket not told of',E,'\treading.soon ||= may < end;\n',''),
 ('e3 a bracket ended as ever',E,'\tif (reading.sooner) return may;\n',''),
 ('e4 a $\' no quote to a bracket',E,'\t\telse if (c === "$" && s[i + 1] === "\'") i = endOf(s, i + 1, "\'", true);\n',''),
 ('e5 no newline',E,'\tn: "\\n",\n',''),
 ('e6 no tab',E,'\tt: "\\t",\n',''),
 ('e7 no apostrophe',E,'\t"\'": "\'",\n',''),
 ('e8 no double quote',E,'\t\'"\': \'"\',\n',''),
 ('e9 no backslash',E,'\t"\\\\": "\\\\",\n',''),
 ('e10 another form loses its backslash',E,'ANSI[c] ?? all','ANSI[c] ?? c'),
 ('e11 a $\' ended at its first apostrophe',E,'const end = endOf(s, open, "\'", true);\n\tconst written','const end = endOf(s, open, "\'");\n\tconst written'),
]
T=['tests/core/internal/guardian/readings/cloud-sooner-ends.test.ts']
for name,f,a,b in B:
    if len(sys.argv)>1 and name.split()[0] not in sys.argv[1:]: continue
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a)); continue
    open(f,'w').write(src.replace(a,b))
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1',*T],capture_output=True,text=True,timeout=240)
        fails=[l.strip()[:70] for l in r.stdout.splitlines() if ' × ' in l]
        errs=[l.strip()[:80] for l in (r.stdout+r.stderr).splitlines() if 'AssertionError' in l]
        print('FAILS' if r.returncode else 'SURVIVES',name,len(fails),len(errs),fails[:2])
    except subprocess.TimeoutExpired:
        print('FAILS (ran past 240 s)',name)
    open(f,'w').write(src)
