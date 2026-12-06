# fup-resolve.py ROOT: resolves the merge of the landing line into the follow-up as it stood at b757d56d (three files, four hunks).
import re, sys, os
root = sys.argv[1]
G = 'lib/core/internal/guardian/'
def blocks(path, pick):
    p = os.path.join(root, path)
    s = open(p).read()
    n = 0
    def one(m):
        nonlocal n
        n += 1
        return pick(n, m.group(1), m.group(2))
    s2 = re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', one, s, flags=re.S)
    open(p, 'w').write(s2)
    print(path, n, "hunks")
def shell(n, ours, theirs):
    if 'below?: number' in ours: return theirs + ours
    if 'commandsEnd' in ours:
        assert 'closing(this.script, this.at, this.reading.asBash)' in theirs
        return ('\t\tconst end = this.braced\n'
                '\t\t\t? commandsEnd(this.script, this.at)\n'
                '\t\t\t: closing(this.script, this.at, this.reading.asBash);\n')
    raise SystemExit("unknown hunk in cloud-shell.ts: " + ours[:80])
def beside(n, ours, theirs):
    assert 'first: 0' in ours and 'WeakMap' in theirs
    return ('\tconst plain = new WeakMap<ShellCommand, number>();\n'
            '\treturn { at: 0, marks: none(), texts: new Map(), plain, alone, first: 0 };\n')
def heredoc(n, ours, theirs):
    return ours + theirs
blocks(G + 'cloud-shell.ts', shell)
blocks(G + 'cloud-shell-beside.ts', beside)
blocks('tests/core/internal/guardian/cloud-heredoc.test.ts', heredoc)
# The follow-up's own test files took shellReadings from cloud-shell.ts, which the landing line moved.
for name in ('cloud-braced-case', 'cloud-handed-on', 'cloud-heredoc-names'):
    p = os.path.join(root, 'tests/core/internal/guardian/%s.test.ts' % name)
    s = open(p).read()
    a = 'import { shellReadings } from "../../../../lib/core/internal/guardian/cloud-shell.ts";'
    if s.count(a) == 1:
        open(p, 'w').write(s.replace(a, a.replace('cloud-shell.ts', 'cloud-shell-readings.ts')))
        print(name, "import moved")
