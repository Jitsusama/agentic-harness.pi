p='lib/core/internal/guardian/production-cloud-gate.ts'
L=open(p).read().split('\n')
def find(prefix, start=0):
    for i in range(start,len(L)):
        if L[i].startswith(prefix): return i
    raise SystemExit('no '+prefix)
def docstart(i):
    j=i-1
    assert L[j].strip().endswith('*/'),L[j]
    while not L[j].startswith('/**'): j-=1
    return j
a1=docstart(find('const CLOUD_PROGRAMS'))
b1=docstart(find('const GCLOUD_PROJECT_PROGRAMS'))
a2=docstart(find('interface CloudCall {'))
b2=docstart(find('function pointedAt('))
programs=L[a1:b1]; calls=L[a2:b2]
rest=L[:a1]+L[b1:a2]+L[b2:]
s='\n'.join(rest)
def rep(x,y):
    global s
    assert s.count(x)==1,(x,s.count(x))
    s=s.replace(x,y)
rep('''import { type HeldCalls, withHeldPrograms } from "./cloud-held.ts";
''','''import { type CloudCall, cloudCalls } from "./cloud-calls.ts";
''')
rep('''import { aside, readAsBash } from "./cloud-read-budget.ts";
import {
	lengthOf,
	positionals,
	programName,
	type ReadBudget,
	type ShellCommand,
	type ShellReading,
	type ShellWord,
	spend,
} from "./cloud-shell.ts";
import { unsaid } from "./cloud-shell-beside.ts";
import { callReadings } from "./cloud-shell-readings.ts";
''','''import { readAsBash } from "./cloud-read-budget.ts";
import { positionals, type ReadBudget } from "./cloud-shell.ts";
''')
open(p,'w').write(s)
c='\n'.join(programs+calls).rstrip('\n')+'\n'
def crep(x,y):
    global c
    assert c.count(x)==1,(x,c.count(x))
    c=c.replace(x,y)
crep('\ninterface CloudCall {','\nexport interface CloudCall {')
crep('\nfunction cloudCalls(','\nexport function cloudCalls(')
head='''/**
 * Every cloud program's call in a shell command, as the production
 * cloud gate judges them: which programs reach the cloud, and each
 * one's call among the commands every reading of the command finds.
 */

import { type HeldCalls, withHeldPrograms } from "./cloud-held.ts";
import { aside, readAsBash } from "./cloud-read-budget.ts";
import {
	lengthOf,
	programName,
	type ReadBudget,
	type ShellCommand,
	type ShellReading,
	type ShellWord,
	spend,
} from "./cloud-shell.ts";
import { unsaid } from "./cloud-shell-beside.ts";
import { callReadings } from "./cloud-shell-readings.ts";

'''
open('lib/core/internal/guardian/cloud-calls.ts','w').write(head+c)
