# brk-c5.py K N: the one-line breaks of the second council mend (a bracket in braces; main's walk; lines below an unsure name; the text's own as bash beside a guess), every Nth from K, run in the folder it stands in.
import subprocess, sys
k, n = int(sys.argv[1]), int(sys.argv[2])
D='lib/core/internal/guardian/'
EN=D+'cloud-shell-ends.ts'; SH=D+'cloud-shell.ts'
SR=D+'cloud-shell-readings.ts'
END='const end = closing(script, at, this.reading.asBash);'
MOST='const most = held < MOST_HELD ? text : text.slice(0, shut);'
MAY='const may = this.braced ? this.mayEnd(script, at, end) : end;'
UNS='const reads = this.reading.below !== undefined && !this.past.alone;'
BEL='if (heredoc.unsure && reads) this.below(body);'
OWN='const text = own ? aside(came, alone).found : undefined;'
B=[
 ("e1 the braces walked into on main's walk",EN,'(whole || !at(BRACED, s, i))','!at(BRACED, s, i)'),
 ('e2 the braces stepped over on every walk',EN,'(whole || !at(BRACED, s, i))','(true || !at(BRACED, s, i))'),
 ("s1 main's walk left out of how far a text is read",SH,'Math.max(may, commandsEnd(text, open, false, true))','may'),
 ('s1b where bash may hold it left out of that',SH,'Math.max(may, commandsEnd(text, open, false, true))','commandsEnd(text, open, false, true)'),
 ("s1c main's walk made as bash",SH,'commandsEnd(text, open, false, true)','commandsEnd(text, open, true, true)'),
 ('s2 a bracket in braces ended where bash may hold it',SH,END,'const end = this.braced ? commandsEnd(script, at) : closing(script, at, this.reading.asBash);'),
 ('s2b a bracket ended with no dollar quote read',SH,END,'const end = closing(script, at);'),
 ('s3 what bash may hold found with no dollar quote read',SH,'const may = commandsEnd(most, open, this.reading.asBash);','const may = commandsEnd(most, open);'),
 ('s3b nothing held past a bracket in braces',SH,MAY,'const may = end;'),
 ('s3c held past a bracket outside the braces too',SH,MAY,'const may = this.mayEnd(script, at, end);'),
 ('s4 the reader goes on from where bash may hold it',SH,'within(this.past, end + 1));\n\t\tthis.at = end + 1;','within(this.past, end + 1));\n\t\tthis.at = may + 1;'),
 ('s4b what is held read from the bracket open',SH,'this.inner(script.slice(end + 1, may), within(this.past, end + 1));','this.inner(script.slice(at + 1, may), within(this.past, at + 1));'),
 ("h1 the lines below an unsure name read in the text's own alone too",SH,UNS,'const reads = this.reading.below !== undefined;'),
 ('h1b the lines below an unsure name read only alone',SH,UNS,'const reads = this.reading.below !== undefined && this.past.alone;'),
 ('h1c the lines below an unsure name never read',SH,BEL,'if (heredoc.unsure && false) this.below(body);'),
 ('h1d the lines below read in every reading',SH,UNS,'const reads = !this.past.alone;'),
 ("h3 a fed shell's lines not read whole below an unsure name",SH,'else if (shell) this.inner(body);\n\t\tif (heredoc.asWritten)','else if (shell && !heredoc.unsure) this.inner(body);\n\t\tif (heredoc.asWritten)'),
 ('m1 a bracket in the reading that ends each sooner held as far as bash may',SH,'const end = this.reading.sooner ? Math.min(may, shut) : shut;','const end = this.reading.sooner ? may : shut;'),
 ('m3 never looked past where a bracket closes',SH,MOST,'const most = text.slice(0, shut);'),
 ('m4 past the sum looked no farther than where a bracket opens',SH,MOST,'const most = held < MOST_HELD ? text : text.slice(0, open);'),
 ('m7 looked a million far',SH,'const MOST_HELD = 100_000;','const MOST_HELD = 1_000_000;'),
 ('m8 looked ten thousand far',SH,'const MOST_HELD = 100_000;','const MOST_HELD = 10_000;'),
 ('n1 below a name inside read so again',SH,'\t\tthis.reading.below = undefined;\n',''),
 ('n2 a line counted by its length',SH,'sum += (this.reading.work ?? 0) - did;','sum += size;'),
 ('n4 a quarter of a million read line by line',SH,'const MOST_BELOW = 25_000;','const MOST_BELOW = 250_000;'),
 ('n5 nothing read below the next name of a text',SH,'\t\tthis.reading.below = sum;\n',''),
 ('n6 each name of a text counted alone',SH,'let sum = this.reading.below ?? 0;','let sum = 0;'),
 ('p1 the readings made anew each time',SR,'\tif (kept) return kept.made;\n',''),
 ('p2 kept for eight hundred texts',SR,'if (READ.size >= 8) READ.clear();','if (READ.size >= 800) READ.clear();'),
 ('p3 none kept',SR,'\tREAD.set(key, { made, left: structuredClone(budget) });\n',''),
 ('p4 kept whatever the budget is',SR,'const key = `${JSON.stringify(budget)} ${script}`;','const key = script;'),
 ('p5 kept by what is left of the budget alone',SR,'const key = `${JSON.stringify(budget)} ${script}`;','const key = `${budget?.left} ${script}`;'),
 ('p6 the budget not left as the first reading left it',SR,'\tif (kept?.left) leftAs(kept.left, budget);\n',''),
 ('p7 the budget kept as it came',SR,'{ made, left: structuredClone(budget) }','{ made, left: budget }'),
 ('p8 what the readings as bash left not put back',SR,'\tif (asBash) left.asBash = leftAs(asBash, left.asBash);\n',''),
 ('p9 what the reading ended sooner left not put back',SR,'\tif (sooner) left.sooner = leftAs(sooner, left.sooner);\n',''),
 ('p10 a sum the budget holds made anew',SR,'left.asBash = leftAs(asBash, left.asBash);','left.asBash = leftAs(asBash);'),
 ('p11 the budget itself made anew',SR,'Object.assign(budget ?? {}, own)','Object.assign({}, own)'),
 ('k1 no sum held to past a bracket',SH,MOST,'const most = text;'),
 ('k2 what is read past a bracket not counted',SH,'if (may > shut) this.reading.held = held + may - shut;','if (may > shut) this.reading.held = held;'),
 ('k3 a body below an unsure name never said',SH,'\t\tif (heredoc.unsure && body) this.reading.unsure = true;\n',''),
 ('k3b an unsure name said with no body',SH,'if (heredoc.unsure && body) this.reading.unsure = true;','if (heredoc.unsure) this.reading.unsure = true;'),
 ('k3c any body said to be below an unsure name',SH,'if (heredoc.unsure && body) this.reading.unsure = true;','if (body) this.reading.unsure = true;'),
 ('r30 a reading of the lines below made for every script',SR,'const below = unsure ? lines({ ...UNREAD }) : [];','const below = lines({ ...UNREAD });'),
 ('r30b an unsure name only the reading as ever may say',SR,'[first, ...asBash, ended].some((one) => one?.unsure)','[first].some((one) => one?.unsure)'),
 ('r30c an unsure name the reading as bash never says',SR,'[first, ...asBash, ended].some((one) => one?.unsure)','[first, ended].some((one) => one?.unsure)'),
 ('r30d an unsure name the reading ended sooner never says',SR,'[first, ...asBash, ended].some((one) => one?.unsure)','[first, ...asBash].some((one) => one?.unsure)'),
 ('r31 that reading reads no line below',SR,'beside({ ...how, below: 0, work: 0 }, own)','beside({ ...how, work: 0 }, own)'),
 ('r31b what that reading reads not counted',SR,'beside({ ...how, below: 0, work: 0 }, own)','beside({ ...how, below: 0 }, own)'),
 ("r32 the text's own never read as bash beside the lines below",SR,'below.push(...lines(more, !made));','below.push(...lines(more));'),
 ("r32b the text's own read as bash beside them always",SR,'below.push(...lines(more, !made));','below.push(...lines(more, true));'),
 ('r33 the lines below not read as bash',SR,'\tif (below.some((one) => one.guess.met)) below.push(...lines(more, !made));\n',''),
 ('r33a the lines below read as bash wherever read',SR,'if (below.some((one) => one.guess.met)) below.push','if (below.length > 0) below.push'),
 ('r33b the lines below not read ended sooner',SR,'\tif (below.some((one) => one.guess.soon))\n\t\tbelow.push(...lines({ ...more, sooner: true }));\n',''),
 ('r33c the lines below read ended sooner wherever read',SR,'if (below.some((one) => one.guess.soon))','if (below.length > 0)'),
 ('r33d a reading of the lines below says nothing it met',SR,'return [{ all: found, own: text ?? [], again, guess: { soon, met } }];','return [{ all: found, own: text ?? [], again, guess: { soon } as { soon?: boolean; met?: boolean } }];'),
 ('r33e the lines below read as ever only',SR,'const { again, soon, met } = reading;','const { again } = reading; const [soon, met] = [false, false];'),
 ('r34 the lines below not read as ever',SR,'const below = unsure ? lines({ ...UNREAD }) : [];','const below: ReturnType<typeof lines> = [];'),
 ("r35 a reading as bash a guess asked for not counted as made",SR,'const made = asBash.length + guessAsBash.length > 0;','const made = asBash.length > 0;'),
 ("r35b a reading as bash of the text's own not counted as made",SR,'const made = asBash.length + guessAsBash.length > 0;','const made = guessAsBash.length > 0;'),
 ('r36 the lines below read as bash left out of the readings',SR,'\t\t...guessSooner,\n\t\t...below,\n','\t\t...guessSooner,\n'),
 ('w1 what a reading reads never counted',SH,'\tif (reading.work !== undefined) reading.work += script.length;\n',''),
 ('w2 no text inside past twenty-five thousand read',SH,'const MOST_WORK = 250_000;','const MOST_WORK = 25_000;'),
 ('w3 texts inside past two and a half million read',SH,'const MOST_WORK = 250_000;','const MOST_WORK = 2_500_000;'),
 ('w4 the lines below the next name not read whole past that',SH,'const spent = !starts && (reading.work ?? 0) > MOST_WORK;','const spent = (reading.work ?? 0) > MOST_WORK;'),
 ('w5 never spent',SH,'if (depth > DEEPEST || spent) return [];','if (depth > DEEPEST) return [];'),
 ('q1 the lines below a name ranked with the other guesses',D+'cloud-script-steps.ts','GUESSED.set(made, one.lines ? 2 : 1);','GUESSED.set(made, 1);'),
 ('q1b every guess ranked with the lines below',D+'cloud-script-steps.ts','GUESSED.set(made, one.lines ? 2 : 1);','GUESSED.set(made, 2);'),
 ('q2 a reading of the lines below not said to be one',SR,'\t\t\tlines: true,\n',''),
 ('q3 never judged with the lines below',D+'cloud-scripts.ts','return main.leftOut ? joined(both, each(2).found) : both;','return both;'),
 ("q4 judged with the lines below in main's guesses' turn",D+'cloud-scripts.ts','const main = each(1);','const main = each(2);'),
 ('q5 always judged with the lines below',D+'cloud-scripts.ts','return main.leftOut ? joined(both, each(2).found) : both;','return joined(both, each(2).found);'),
 ("q6 the lines below not left out of main's guesses' turn",D+'cloud-scripts.ts','guessed(one) <= guessing);','guessed(one) <= guessing || guessing > 0);'),
 ("r24 the text's own as bash left out beside a guess",SR,'beside(more, true)','beside(more)'),
 ("r25 the text's own as bash read with what is past it",SR,'shellCommands(script, 0, sum, { ...how }, nonePast(true));','shellCommands(script, 0, sum, { ...how });'),
 ("r26 the text's own as bash paid from the budget",SR,OWN,'const text = own ? alone(budget) : undefined;'),
 ("r27 the text's own read again beside every guess",SR,OWN,'const text = aside(came, alone).found;'),
]
exec(open('/world/trees/wcjqsg-1205124927-1765835e/.tmp/brk-fix.py').read())
B=fixed('c5', B)
import os, re
T=os.environ.get('BRK_TESTS','tests/core/internal/guardian tests/extensions/production-cloud-guardian').split()
ONLY=re.compile(os.environ.get('BRK_ONLY','.'))
for at,(name,f,a,b) in enumerate(B):
    if at % n != k or not ONLY.search(name): continue
    src=open(f).read()
    if src.count(a)!=1: print('SKIP',name,src.count(a), flush=True); continue
    open(f,'w').write(src.replace(a,b))
    r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=3',*T],capture_output=True,text=True)
    open(f,'w').write(src)
    out=r.stdout+r.stderr
    fails=[l.strip()[:90] for l in out.splitlines() if ' × ' in l]
    by=out.count('AssertionError')
    other=[l.strip()[:90] for l in out.splitlines() if 'SyntaxError' in l or 'TypeError' in l or 'Transform failed' in l][:2]
    print('FAILS' if r.returncode and by else ('ERRORS' if r.returncode else 'SURVIVES'),name,'| rows',len(fails),'assertions',by,fails[:2],other, flush=True)
