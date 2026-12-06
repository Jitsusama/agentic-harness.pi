import subprocess, sys
G='lib/core/internal/guardian/'
B=[
 ('s1', G+'cloud-shell-ends.ts', '\t\telse if (asBash && c === "$" && s[i + 1] === "$") i += 1;\n\t\telse if (asBash && c === "$" && s[i + 1] === "\'")\n\t\t\ti = endOf(s, i + 1, "\'", true);\n\t\telse if (c === "\'") i = endOf(s, i, "\'");\n\t\telse if (c === \'"\') i = endOf(s, i, \'"\');\n\t\telse if (c === "`")', '\t\telse if (asBash && c === "$" && s[i + 1] === "\'")\n\t\t\ti = endOf(s, i + 1, "\'", true);\n\t\telse if (c === "\'") i = endOf(s, i, "\'");\n\t\telse if (c === \'"\') i = endOf(s, i, \'"\');\n\t\telse if (c === "`")'),
 ('s2', G+'cloud-shell-ends.ts', '\t\telse if (asBash && c === "$" && s[i + 1] === "\'")\n\t\t\ti = endOf(s, i + 1, "\'", true);\n\t\telse if (c === "\'") i = endOf(s, i, "\'");\n\t\telse if (c === \'"\') i = endOf(s, i, \'"\');\n\t\telse if (c === "`")', '\t\telse if (c === "\'") i = endOf(s, i, "\'");\n\t\telse if (c === \'"\') i = endOf(s, i, \'"\');\n\t\telse if (c === "`")'),
 ('s3', G+'cloud-shell.ts', 'const may = commandsEnd(most, open, this.reading.asBash);', 'const may = commandsEnd(most, open);'),
 ('s4', G+'cloud-shell.ts', 'if (may < shut) this.reading.soon = true;', 'if (may <= shut) this.reading.soon = true;'),
 ('s5', G+'cloud-shell.ts', 'if (may < shut) this.reading.soon = true;', ''),
 ('s6', G+'cloud-shell.ts', 'const end = this.reading.sooner ? Math.min(may, shut) : shut;', 'const end = shut;'),
 ('s7', G+'cloud-read-budget.ts', 'if (budget !== undefined) budget.sooner ??= { left: budget.left };', 'if (budget !== undefined) budget.sooner = { left: budget.left };'),
 ('s8', G+'cloud-read-budget.ts', 'return withinBudget(() => reads(budget?.sooner));', 'return withinBudget(() => reads(budget));'),
 ('s9', G+'cloud-read-budget.ts', 'return withinBudget(() => reads(budget?.sooner));', 'return reads(budget?.sooner);'),
 ('s10', G+'cloud-shell-readings.ts', 'return [...found, ...asBash, ...sooner];', 'return [...found, ...asBash];'),
 ('s11', G+'cloud-shell-readings.ts', 'if (!asMainToo) return { asEver: found, asBash: [...asBash, ...sooner] };', 'if (!asMainToo) return { asEver: found, asBash };'),
 ('s12', G+'cloud-shell-readings.ts', 'asBash: [...more, ...asBash, ...sooner] };', 'asBash: [...more, ...asBash] };'),
 ('s13', G+'cloud-shell-readings.ts', 'asBash: [...more, ...asBash, ...sooner] };', 'asBash: [...sooner, ...more, ...asBash] };'),
 ('s14', G+'cloud-shell-readings.ts', 'const asMainToo = parted || partedAsBash || (always && asBash.length > 0);', 'const asMainToo =\n\t\tparted || partedAsBash || (always && asBash.length + sooner.length > 0);'),
 ('s15', G+'cloud-shell-readings.ts', 'const soon = first.soon || asBash.some((one) => one.soon);', 'const soon = first.soon;'),
 ('s16', G+'cloud-shell-readings.ts', 'const soon = first.soon || asBash.some((one) => one.soon);', 'const soon = asBash.some((one) => one.soon);'),
 ('s17', G+'cloud-shell-readings.ts', 'read({ ...more, sooner: true }, sum)', 'read({ ...UNREAD, sooner: true }, sum)'),
 ('s18', G+'cloud-shell-readings.ts', 'const soon = reading.soon || alone.soon;\n', 'const soon = reading.soon;\n'),
 ('s19', G+'cloud-shell-readings.ts', 'const soon = reading.soon || alone.soon;\n', 'const soon = alone.soon;\n'),
 ('s20', G+'cloud-shell-readings.ts', 'const soon = first.soon || asBash.some((one) => one.soon);', 'const soon = true;'),
 ('s22', G+'cloud-shell.ts', 'const ever = () => (this.reading.asBash ? commandsEnd(text, open) : may);', 'const ever = () => may;'),
 ('s23', G+'cloud-shell.ts', 'const far = fresh("bracket") ? ever() : end;', 'const far = end;'),
 ('s24', G+'cloud-shell.ts', '\t\t\tif (next === "$" && s[this.at + 2] === "{") this.reading.soon = true;\n', ''),
 ('s25', G+'cloud-shell.ts', 'if (next === "$" && s[this.at + 2] === "{") this.reading.soon = true;', 'if (s[this.at + 2] === "{") this.reading.soon = true;'),
 ('s26', G+'cloud-shell.ts', 'if (next === "$" && s[this.at + 2] === "{") this.reading.soon = true;', 'if (next === "$") this.reading.soon = true;'),
 ('s27', G+'cloud-shell-ends.ts', '/<<(-?)(?:[ \\t]|\\\\\\n)*((?:', '/<<(-?)[ \\t]*((?:'),
 ('s28', G+'cloud-shell-ends.ts', "((?:(?:\\\\\\n)*(?:'[^'\\n]*'|", "((?:(?:'[^'\\n]*'|"),
 ('s29', G+'cloud-shell-ends.ts', 'const word = (found[2] ?? "").replace(/\\\\\\n/g, "");', 'const word = found[2] ?? "";'),
 ('s30', G+'cloud-shell-ends.ts', '|"[^"\\n]*"|`[^`\\n]*`|', '|"[^"\\n]*"|'),
 ('s31', G+'cloud-shell-ends.ts', 'const NAMED_OTHERWISE = /\\$[{[\'"]|`/;', 'const NAMED_OTHERWISE = /\\$[{[\'"]/;'),
 ('s21', G+'cloud-read-budget.ts', 'if (budget !== undefined) budget.sooner ??= { left: budget.left };', 'budget.sooner ??= { left: budget.left };'),
]
exec(open('/world/trees/wcjqsg-1205124927-1765835e/.tmp/brk-fix.py').read())
B=fixed('fup', B)
only=sys.argv[2:]
tests=sys.argv[1].split()
for name,path,old,new in B:
    if only and name not in only: continue
    src=open(path).read()
    if src.count(old)!=1:
        print(name,'NO LINE',src.count(old)); continue
    open(path,'w').write(src.replace(old,new))
    try:
        r=subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--maxWorkers=1']+tests,capture_output=True,text=True)
        out=r.stdout+r.stderr
        fails=out.count('AssertionError')
        other=[l for l in out.splitlines() if 'Error' in l and 'AssertionError' not in l][:1]
        tl=[l.strip() for l in out.splitlines() if l.strip().startswith('Tests ')]
        print(name, 'FAILS' if r.returncode!=0 else 'SURVIVES', 'assertions',fails, tl[:1], other)
    finally:
        open(path,'w').write(src)
