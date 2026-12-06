import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; E='lib/core/internal/guardian/cloud-shell-ends.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ('t01 a pair not read as it stands',S,'\t\tthis.inner(inside);\n\t\tfor (const way','\t\tfor (const way'),
 ('t02 a pair not read as handed on outside quotes',S,'new Set([ticked(inside), ticked(inside, true)])','new Set([ticked(inside, true)])'),
 ('t03 a pair not read as handed on in quotes',S,'new Set([ticked(inside), ticked(inside, true)])','new Set([ticked(inside)])'),
 ('t04 a way read however often it is met',S,'if (way === inside || !unread(past, "ways", this.depth, 0)) continue;','if (way === inside) continue;'),
 ('t05 a way never kept as read',S,'\t\t\tmark(past, "ways", this.depth, 1);\n',''),
 ('t06 a way added though the pair said it',S,'this.put(this.beside(from, () => this.inner(way, past)));','this.inner(way, past);'),
 ('t07 a reading beside thinned by wording',S,'return saidIn(added, this.commands.slice(from)) ? [] : added;','const found = this.commands.slice(from);\n\t\treturn added.filter((one) => !saidIn([one], found));'),
 ('t08 said in any order',B_,'at = all.indexOf(said(one), at) + 1;','at = all.indexOf(said(one)) + 1;'),
 ('t09 a reading beside never left out',S,'return saidIn(added, this.commands.slice(from)) ? [] : added;','return added;'),
 ('t10 a text anew each time',B_,'const marks = past.texts.get(text) ?? none();','const marks = none();'),
 ('t11 a text never kept',B_,'\tpast.texts.set(text, marks);\n',''),
 ('t12 an inside read with a record of its own',S,'past = apart(this.past, code)','past = nonePast()'),
 ('t13 a body read with a record of its own',S,'this.substitutions(body, apart(this.past, body))','this.substitutions(body, nonePast())'),
 ('t14 a default read for braces already read',S,'this.substitutions(this.script.slice(this.at + 2, end), past, skip);','this.substitutions(this.script.slice(this.at + 2, end), past);'),
 ('t15 texts not shared with a part',B_,'return { ...past, at: past.at + from };','return { ...past, at: past.at + from, texts: new Map() };'),
 ('t16 texts not shared with a text',B_,'return { at: 0, marks, texts: past.texts };','return { at: 0, marks, texts: new Map() };'),
 ('g04 braces read for theirs read again',S,'if (at >= skip && fresh("braces"))','if (fresh("braces"))'),
 ('g05 braces read again where read',S,'if (at >= skip && fresh("braces"))','if (at >= skip)'),
 ('g06 braces reach not kept',S,'mark(past, "braces", this.depth, this.braces(text, at, past));','this.braces(text, at, past);'),
 ('g07 a joined dollar read again',S,'if (joined && !fresh("joined")) return undefined;',''),
 ('g08 a later end looked for again',S,'const far = fresh("bracket") ? commandsEnd(text, open) : end;','const far = commandsEnd(text, open);'),
 ('g09 a later end reach not kept',S,'\t\t\tmark(past, "bracket", this.depth, far);\n',''),
 ('g10 a joined reach not kept',S,'if (joined) mark(past, "joined", this.depth, end);',''),
 ('g11 an inside read with a record of its own',S,'this.inner(text.slice(open + 1, end), within(past, open + 1));','this.inner(text.slice(open + 1, end));'),
 ('g12 a stretch read with a record of its own',S,'this.inner(text.slice(end + 1, far), within(past, end + 1));','this.inner(text.slice(end + 1, far));'),
 ('g13 braces read with a record of their own',S,'const from = within(past, first + 1);','const from = nonePast();'),
 ('g14 a line substitution read with a record of its own',S,'this.inner(s.slice(this.at + 2, end), within(this.past, this.at + 2));','this.inner(s.slice(this.at + 2, end));'),
 ('g15 a subshell read with a record of its own',S,'const past = within(this.past, this.at + 1);','const past = nonePast();'),
 ('g16 a default read with a record of its own',S,'const past = within(this.past, this.at + 2);','const past = nonePast();'),
 ('g17 records kept by no depth',B_,'return past.at + at >= (past.marks[kind][depth] ?? 0);','return past.at + at >= (past.marks[kind][0] ?? 0);'),
 ('g18 a record that never fills',B_,'list[depth] = Math.max(list[depth] ?? 0, past.at + to);',''),
 ('g19 a record kept from the part start',B_,'list[depth] = Math.max(list[depth] ?? 0, past.at + to);','list[depth] = Math.max(list[depth] ?? 0, to);'),
 ('g20 a part taken for the whole',B_,'return { at: past.at + from, marks: past.marks };','return { at: from, marks: past.marks };'),
 ('g21 no closing after done',B_,'const CLOSERS = new Set(["fi", "done", "esac"]);','const CLOSERS = new Set(["fi", "esac"]);'),
 ('g22 no closing after esac',B_,'const CLOSERS = new Set(["fi", "done", "esac"]);','const CLOSERS = new Set(["fi", "done"]);'),
 ('g25 no closing after a test',B_,'return this.test && this.last === "]]";','return false;'),
 ('g26 closing after any ]]',B_,'return this.test && this.last === "]]";','return this.last === "]]";'),
 ('g27 closing after any word of a test',B_,'return this.test && this.last === "]]";','return this.test;'),
 ('g29 a group after any word of a function',B_,'return this.leads || (this.named && this.count === 2);','return this.leads || this.named;'),
 ('g30 no group after a name',B_,'return this.leads || (this.named && this.count === 2);','return this.leads;'),
 ('g31 no group after a coproc name',B_,'const NAMERS = new Set(["function", "coproc"]);','const NAMERS = new Set(["function"]);'),
 ('g32 a quoted word leads',B_,'this.leads &&= !quoted && LEADS.has(text);','this.leads &&= LEADS.has(text);'),
 ('g23 the last word ends',B_,'\t\t\tthis.ends = !quoted && CLOSERS.has(text);\n\t\t}\n','\t\t}\n\t\tthis.ends = !quoted && CLOSERS.has(text);\n'),
 ('g33 a quoted closer ends',B_,'this.ends = !quoted && CLOSERS.has(text);','this.ends = CLOSERS.has(text);'),
 ('g34a leading words kept past the command',B_,'\t\tthis.count = 0;\n\t\tthis.leads = true;\n','\t\tthis.count = 0;\n'),
 ('g34b a closing word kept past the command',B_,'\t\tthis.leads = true;\n\t\tthis.ends = true;\n','\t\tthis.leads = true;\n'),
 ('g34c words counted past the command',B_,'\t\tthis.count = 0;\n\t\tthis.leads = true;\n','\t\tthis.leads = true;\n'),
 ('g35 a command never cleared',S,'\t\tthis.group.clear();\n',''),
 ('g36 a # in a backtick pair a comment',E,'\t\telse if (c === "`") i = backtickEnd(s, i);\n',''),
 ('g37 a # in a default a comment',E,'\t\telse if (c === "$" && s[i + 1] === "{") i = parameterEnd(s, i);\n',''),
 ('g38 a quoted function',B_,'this.named = !quoted && NAMERS.has(text);','this.named = NAMERS.has(text);'),
 ('g39 a quoted test',B_,'this.test = !quoted && text === "[[";','this.test = text === "[[";'),
 ('h-if no group after if',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."then else elif while until do ! time { coproc".split(" "),'),
 ('h-then no group after then',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if else elif while until do ! time { coproc".split(" "),'),
 ('h-else no group after else',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then elif while until do ! time { coproc".split(" "),'),
 ('h-elif no group after elif',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else while until do ! time { coproc".split(" "),'),
 ('h-while no group after while',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif until do ! time { coproc".split(" "),'),
 ('h-until no group after until',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while do ! time { coproc".split(" "),'),
 ('h-do no group after do',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until ! time { coproc".split(" "),'),
 ('h-! no group after !',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until do time { coproc".split(" "),'),
 ('h-time no group after time',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until do ! { coproc".split(" "),'),
 ('h-{ no group after {',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until do ! time coproc".split(" "),'),
 ('h-coproc no group after coproc',B_,'..."if then else elif while until do ! time { coproc".split(" "),','..."if then else elif while until do ! time {".split(" "),'),
]
T=['tests/core/internal/guardian/cloud-runs.test.ts','tests/core/internal/guardian/cloud-heredoc.test.ts']
out=[]
for name,f,a,b in B:
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", name, s.count(a), flush=True); out.append((name,"skip")); continue
    shutil.copy(f,'../.tmp/break.keep')
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=120)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:130] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, len(fails) if rc else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks7.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
