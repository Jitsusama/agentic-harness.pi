import re
p='lib/core/internal/guardian/cloud-shell-ends.ts'
s=open(p).read()
pat=re.compile(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n', re.S)
blocks=pat.findall(s)
assert len(blocks)==6, len(blocks)
res=[None]*6
res[0]=''' * `cloud-shell.ts`: a bracket's, a brace's, a backtick's and a
 * quote's close, what bash joins or takes off before it reads on,
 * where a heredoc's naming and its body end, and what a `$'...'` is
 * for bash.
 */

import { ansiDecoded } from "../../../internal/pineapple/ansi-escapes.ts";

/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does. With `asBash`, a `$'...'`
 * is a quote that ends where bash ends it; a `$$` starts none.
 */
export function closing(s: string, open: number, asBash = false): number {
'''
res[1]=blocks[1][1]
res[2]=blocks[2][0]
res[3]=blocks[3][0]
res[4]=blocks[4][0]
ours,theirs=blocks[5]
# ours ends inside bodyLines; theirs is dollarQuote's doc and body; the
# closing brace after the block ends whichever comes last.
res[5]=ours+'''}

/**
'''+theirs
it=iter(res)
s=pat.sub(lambda m: next(it), s)
open(p,'w').write(s)
