# brk-council.py K N: the one-line breaks of the council mend (two judgements; what only a guess met), every Nth from K, run in the folder it stands in.
import subprocess, sys
k, n = int(sys.argv[1]), int(sys.argv[2])
D='lib/core/internal/guardian/'
ST=D+'cloud-script-steps.ts'; SC=D+'cloud-scripts.ts'
SR=D+'cloud-shell-readings.ts'
B=[
 ('c1 the guesses followed in the first judgement',SC,'guessed(one) <= guessing);','guessed(one) <= 2);'),
 ('c1b the guesses left out of both',SC,'guessed(one) <= guessing);','!guessed(one));'),
 ('c2 no guess ever told of',SC,'\t\tleftOut ||= all.some(\n','\t\tleftOut &&= all.some(\n'),
 ('c3 every guess told of',SC,'(one) => guessed(one) > guessing && !taken.has(JSON.stringify(one)),','(one) => guessed(one) > guessing,'),
 ('c3b one told of that guesses nothing',SC,'(one) => guessed(one) > guessing && !taken.has(JSON.stringify(one)),','(one) => !taken.has(JSON.stringify(one)) || guessed(one) > guessing,'),
 ('c4 taken holds the guesses too',SC,'const taken = new Set(sure(all).map((one) => JSON.stringify(one)));','const taken = new Set(all.map((one) => JSON.stringify(one)));'),
 ('c5 the guesses kept among those as ever',SC,'return { asEver: sure(made.asEver), asBash: sure(made.asBash) };','return { asEver: made.asEver, asBash: sure(made.asBash) };'),
 ('c6 the guesses kept among those as bash',SC,'return { asEver: sure(made.asEver), asBash: sure(made.asBash) };','return { asEver: sure(made.asEver), asBash: made.asBash };'),
 ('c7 only the judgement with guesses kept',SC,'const both = joined(sure.found, main.found);','const both = main.found;'),
 ('c8 only the judgement without kept',SC,'const both = joined(sure.found, main.found);','const both = sure.found;'),
 ('c9 judged twice always',SC,'\tif (!sure.leftOut) return sure.found;\n',''),
 ('c10 a guess told of as ever alone',SC,'const leftOut = asEver.leftOut || asBash.leftOut;','const leftOut = asEver.leftOut;'),
 ('c11 a guess told of as bash alone',SC,'const leftOut = asEver.leftOut || asBash.leftOut;','const leftOut = asBash.leftOut;'),
 ('c12 the second judged with no guess too',SC,'const main = each(1);','const main = each(0);'),
 ('c13 nothing told of where nothing is found',SC,'if (all.size === 0) return { found: null, more, leftOut };','if (all.size === 0) return { found: null, more, leftOut: false };'),
 ('c14 nothing told of where something is found',SC,'return { found: whole, more, leftOut };','return { found: whole, more, leftOut: false };'),
 ('c15 a guess\'s program judged from the rest\'s sum',SC,'const paid = spentIn.has(text) ? { left: -1 } : sumOf(guesses.has(run));','const paid = spentIn.has(text) ? { left: -1 } : budget;'),
 ('r1 a quote a guess met has the text torn',SR,'const { torn, met, soon } = alone;','const { met, soon } = alone; const torn = reading.torn || alone.torn;'),
 ('r2 a dollar quote a guess met has the text read as bash',SR,'const { torn, met, soon } = alone;','const { torn, soon } = alone; const met = reading.met || alone.met;'),
 ('r3 a bracket a guess met has the text read sooner',SR,'const { torn, met, soon } = alone;','const { torn, met } = alone; const soon = reading.soon || alone.soon;'),
 ('r4 no quote only a guess met told of',SR,'torn: reading.torn && !torn,','torn: false,'),
 ('r5 no dollar quote only a guess met told of',SR,'met: reading.met && !met,','met: false,'),
 ('r6 no bracket only a guess met told of',SR,'soon: reading.soon && !soon,','soon: false,'),
 ('r7 the whole so read from what the budget has left',SR,'const { found } = aside(came, whole);','const { found } = aside(budget, whole);'),
 ('r8 the whole so read is the text\'s own too',SR,'return [{ all: found, own: text ?? [], again, guess: { soon, met } }];','return [{ all: found, own: text ?? found, again, guess: { soon, met } }];'),
 ('r9 no bracket the whole as bash met told of',SR,'return [{ all: found, own: text ?? [], again, guess: { soon, met } }];','return [{ all: found, own: text ?? [], again, guess: { met } as { soon?: boolean; met?: boolean } }];'),
 ('r10 no reading as bash for a guess alone',SR,'const guessAsBash = first.guess?.met ? beside(more, true) : [];','const guessAsBash: ReturnType<typeof beside> = [];'),
 ('r11 a reading as bash for every guess',SR,'const guessAsBash = first.guess?.met ? beside(more, true) : [];','const guessAsBash = first.guess ? beside(more, true) : [];'),
 ('r13 the first reading\'s guess not asked',SR,'const guessSoon = [first, ...asBash, ...guessAsBash].some(','const guessSoon = [...asBash, ...guessAsBash].some('),
 ('r14 the readings as bash not asked',SR,'const guessSoon = [first, ...asBash, ...guessAsBash].some(','const guessSoon = [first, ...guessAsBash].some('),
 ('r15 the guess as bash not asked',SR,'const guessSoon = [first, ...asBash, ...guessAsBash].some(','const guessSoon = [first, ...asBash].some('),
 ('r16 no reading sooner for a guess',SR,'const guessSooner = guessSoon ? beside({ ...more, sooner: true }) : [];','const guessSooner: ReturnType<typeof beside> = [];'),
 ('r17 the guess sooner read no sooner',SR,'const guessSooner = guessSoon ? beside({ ...more, sooner: true }) : [];','const guessSooner = guessSoon ? beside({ ...more }) : [];'),
 ('r18 the guess as bash left out of the readings',SR,'\t\t...guessAsBash,\n\t\t...(ended ? [ended] : []),\n','\t\t...(ended ? [ended] : []),\n'),
 ('r19 the guess sooner left out of the readings',SR,'\t\t...guessSooner,\n\t\t...below,\n','\t\t...below,\n'),
 ('r20 no second reading for a guess\'s quote',SR,'\t\tconst guessTorn = first.guess?.torn\n','\t\tconst guessTorn = false\n'),
 ('r21 the guess\'s second reading left out',SR,'return { found: [first, ...guessTorn], ...both, parted };','return { found: [first], ...both, parted };'),
 ('r22 the guess\'s second reading keeps its quotes',SR,'\t\t\t? beside({ ...UNREAD, quotes: false })\n','\t\t\t? beside({ ...UNREAD })\n'),
 ('r23 the sum taken after a reading spent',SR,'\tconst came = budget && { left: budget.left };\n\tconst read = ','\tconst came = budget;\n\tconst read = '),
]
exec(open('/world/trees/wcjqsg-1205124927-1765835e/.tmp/brk-fix.py').read())
B=fixed('council', B)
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
