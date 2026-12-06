p='lib/core/internal/guardian/cloud-shell.ts'
L=open(p).read().split('\n')
def find(prefix, start=0):
    for i in range(start,len(L)):
        if L[i].startswith(prefix): return i
    raise SystemExit('no '+prefix)
def docstart(i):
    # the line index where the doc comment above line i starts
    j=i-1
    assert L[j].strip().endswith('*/'),L[j]
    while not L[j].startswith('/**'): j-=1
    return j
a=find('const AS_MAIN')
a=docstart(a)
b=docstart(find('export function shellCommands('))
moved=L[a:b]
rest=L[:a]+L[b:]
s='\n'.join(rest)
def rep(x,y):
    global s
    assert s.count(x)==1,(x,s.count(x))
    s=s.replace(x,y)
rep('\ninterface Reading {','\nexport interface Reading {')
rep('\nconst UNREAD = ','\nexport const UNREAD = ')
open(p,'w').write(s)
head='''/**
 * The readings of a shell script the production cloud gate judges
 * from: each way the reader in `cloud-shell.ts` takes it, main's
 * beside them, and each once more as bash has a dollar-quoted string.
 */

import {
	aside,
	type ReadBudget,
	readAsBash,
	spend,
	sumAsBash,
} from "./cloud-read-budget.ts";
import {
	type Reading,
	type ShellCommand,
	shellCommands,
	UNREAD,
} from "./cloud-shell.ts";
import { nonePast, type ShellReading } from "./cloud-shell-beside.ts";

'''
open('lib/core/internal/guardian/cloud-shell-readings.ts','w').write(head+'\n'.join(moved).rstrip('\n')+'\n')
