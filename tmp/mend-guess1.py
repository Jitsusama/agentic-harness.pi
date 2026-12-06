import re,sys
g='harness3/lib/core/internal/guardian/'
def sub(s, old, new, n=1):
    assert s.count(old)==n, (old[:60], s.count(old))
    return s.replace(old,new)
# 1. move readsAsShell and NIX_SHELL_READS to cloud-script-runs.ts
p=g+'cloud-scripts.ts'; s=open(p).read()
nix='/** The program a script run by nix-shell says reads it: `-i bash`. */\nconst NIX_SHELL_READS = /^#!\\s*nix-shell\\s[^\\n]*?-i\\s+(\\S+)/m;\n\n'
s=sub(s,nix,'')
a=s.index('/**\n * Whether a script\'s text is a shell\'s:')
b=s.index('/**\n * What a command does to production, the script files it runs')
fn=s[a:b]; s=s[:a]+s[b:]
assert fn.count('function readsAsShell')==1
s=sub(s,'import { MOST_CALL_CHARS, programFindings } from "./cloud-script-programs.ts";','import { programFindings } from "./cloud-script-programs.ts";')
s=sub(s,'\tleftUnread,\n\ttype RunsNone,','\tleftUnread,\n\treadsAsShell,\n\ttype RunsNone,')
s=sub(s,'\ttype ScriptRun,\n\tSHELLS,\n','\ttype ScriptRun,\n')
s=sub(s,'import {\n\tprogramName,\n\ttype ReadBudget,\n\tspend,\n\twithinBudget,\n} from "./cloud-shell.ts";','import { type ReadBudget, spend, withinBudget } from "./cloud-shell.ts";')
open(p,'w').write(s)
p=g+'cloud-script-runs.ts'; r=open(p).read()
r=sub(r,'import type { ScriptRun } from "./cloud-script-steps.ts";','import { MOST_CALL_CHARS } from "./cloud-script-programs.ts";\nimport { type ScriptRun, SHELLS } from "./cloud-script-steps.ts";\nimport { programName } from "./cloud-shell.ts";')
r=sub(r,' * into the runs it names and filled with words.\n */',' * into the runs it names and filled with words, and whether a\n * file\'s text is a shell\'s.\n */')
r=r.rstrip('\n')+'\n\n'+nix+fn.replace('function readsAsShell','export function readsAsShell').rstrip('\n')+'\n'
open(p,'w').write(r)
print(len(s.split('\n'))-1, len(r.split('\n'))-1)
