# brk-guessed.py K N: the one-line breaks of the guess mend, every Nth from K, run in the folder it stands in.
import subprocess, sys
k, n = int(sys.argv[1]), int(sys.argv[2])
D='lib/core/internal/guardian/'
ST=D+'cloud-script-steps.ts'; SC=D+'cloud-scripts.ts'
LIM='(count.paths >= MOST_SCRIPTS || count.looked >= MOST_TRIED));'
B=[
 ('g1 no reading marked a guess',ST,'\t\t\t\tGUESSED.set(made, one.lines ? 2 : 1);\n',''),
 ('g2 every placed run sure',ST,'if (!guess) sure.add(key);','sure.add(key);'),
 ('g3 the sure runs kept as guesses',ST,'if (!sure.has(key)) guesses?.add(run);','if (sure.has(key)) guesses?.add(run);'),
 ('g3b no placed run kept as a guess',ST,'\tfor (const [key, run] of found) if (!sure.has(key)) guesses?.add(run);\n',''),
 ('g4 a guess placed from the rest\'s sum',ST,'? withinBudget(() => placedIn(reading, folder, beside))','? withinBudget(() => placedIn(reading, folder, budget))'),
 ('g5 a guess past its sum stops the rest',ST,'? withinBudget(() => placedIn(reading, folder, beside))','? placedIn(reading, folder, beside)'),
 ('g6 every reading placed as a guess is',ST,'\t\tconst runs = guess\n','\t\tconst runs = true\n'),
 ('g7 the guesses read at first',SC,'const sure = beside.filter((one) => !guessed(one));','const sure = beside;'),
 ('g8 the rest start from no file',SC,'const sure = { ...unsure, paths: first.paths.length, looked: looked.size };','const sure = { ...unsure, paths: 0, looked: looked.size };'),
 ('g9 the rest start from no path looked for',SC,'const sure = { ...unsure, paths: first.paths.length, looked: looked.size };','const sure = { ...unsure, paths: first.paths.length, looked: 0 };'),
 ('g10 the guesses start from the rest\'s files',SC,'const unsure = { paths: 0, looked: 0, read: 0, again: 0 };','const unsure = { paths: first.paths.length, looked: 0, read: 0, again: 0 };'),
 ('g11 the guesses start from the rest\'s paths',SC,'const unsure = { paths: 0, looked: 0, read: 0, again: 0 };','const unsure = { paths: 0, looked: looked.size, read: 0, again: 0 };'),
 ('g16 every run counted with the rest',SC,'const count = guess ? unsure : sure;','const count = sure;'),
 ('g16b every run counted a guess',SC,'const count = guess ? unsure : sure;','const count = unsure;'),
 ('g17 a guess past the files by the rest\'s count',SC,LIM,LIM.replace('count.paths','sure.paths')),
 ('g17b past the files by all read',SC,LIM,LIM.replace('count.paths','found.paths.length')),
 ('g18 a guess past the paths by the rest\'s count',SC,LIM,LIM.replace('count.looked','sure.looked')),
 ('g18b past the paths by all looked for',SC,LIM,LIM.replace('count.looked','looked.size')),
 ('g19 the readings counted together',SC,': count.read >= MOST_READ;',': tried.size >= MOST_READ;'),
 ('g20 the readings past the depth counted together',SC,'? count.again >= MOST_READ_AGAIN','? sure.again + unsure.again >= MOST_READ_AGAIN'),
 ('g21 a path looked for never counted',SC,'\t\t\tif (!looked.has(run.path)) count.looked += 1;\n',''),
 ('g21b a path counted each time it is met',SC,'if (!looked.has(run.path)) count.looked += 1;','count.looked += 1;'),
 ('g22 a reading never counted',SC,'\t\t\tcount.read += 1;\n',''),
 ('g23 a reading past the depth never counted',SC,'\t\t\tif (deep) count.again += 1;\n',''),
 ('g24 a file read never counted',SC,'\t\t\t\tcount.paths += 1;\n',''),
 ('g25 what a guessed file runs counted with the rest',SC,'\t\t\t\tif (guess) guesses.add(one);\n',''),
 ('g26 a sourced guess counted with the rest',SC,'\t\t\tif (run !== one && guesses.has(one)) guesses.add(run);\n',''),
 ('g27 the command\'s guesses counted with the rest',SC,'placed(typed, "", placing, guesses, unsure)','placed(typed, "", placing, undefined, unsure)'),
 ('g27b the command\'s guess placed from the rest\'s sum',SC,'placed(typed, "", placing, guesses, unsure)','placed(typed, "", placing, guesses, placing)'),
 ('g28 a file\'s guesses counted with the rest',SC,'\t\t\tguesses,\n\t\t\tunsure,\n\t\t).map(','\t\t\tundefined,\n\t\t\tunsure,\n\t\t).map('),
 ('g28b a file\'s guess placed from the rest\'s sum',SC,'\t\t\tguesses,\n\t\t\tunsure,\n\t\t).map(','\t\t\tguesses,\n\t\t\tplacing,\n\t\t).map('),
 ('g29 a guess\'s file filled from the rest\'s sum',SC,'fills(stands, run.args, guess)','fills(stands, run.args)'),
 ('g30 a guess\'s filled file followed from the rest\'s sums',SC,'runsOf(text, run.folder, run, guess)','runsOf(text, run.folder, run)'),
 ('g31 a guess\'s file followed as it stands from the rest\'s sums',SC,'runsOf(stands, run.folder, undefined, guess)','runsOf(stands, run.folder)'),
 ('g32 filling walked from the rest\'s sum',SC,'spend(sumOf(guess), text.length);','spend(budget, text.length);'),
 ('g33 words handed in from the rest\'s sum',SC,'handed(text, words, sumOf(guess));','handed(text, words, budget);'),
 ('g34 a guess\'s file read from the rest\'s sum',SC,'\t\t\tsteps(text, sumOf(guess)),\n','\t\t\tsteps(text),\n'),
 ('g35 a guess\'s file placed from the rest\'s sum',SC,'\t\t\tplacingOf(guess),\n\t\t\tguesses,','\t\t\tplacing,\n\t\t\tguesses,'),
 ('g36 words handed on by a guess from the rest\'s sum',SC,'if (run !== one) spend(placingOf(guess), wordsLength(run.args));','if (run !== one) spend(placing, wordsLength(run.args));'),
 ('g37 a guess\'s file judged from the rest\'s sum',SC,'judge(text, named, sumOf(guesses.has(by)));','judge(text, named);'),
 ('g38 the steps read from the rest\'s sum',SC,'?? stepsFor(text, sum);','?? stepsFor(text, budget);'),
 ('g39 judged from the rest\'s sum',SC,'{ ...judgement, budget: sum }','{ ...judgement, budget }'),
 ('g40 cut short counted by the rest\'s sum before',SC,'const cut = cutShort(sum);','const cut = cutShort(budget);'),
 ('g41 cut short counted by the rest\'s sum after',SC,'if (cutShort(sum) > cut) cutIn.add(text);','if (cutShort(budget) > cut) cutIn.add(text);'),
]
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
