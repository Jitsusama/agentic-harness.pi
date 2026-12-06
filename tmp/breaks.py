import subprocess, shutil, sys, json
S='lib/core/internal/guardian/cloud-shell.ts'; E='lib/core/internal/guardian/cloud-shell-ends.ts'
B=[
 ("b01 a brace group's close ends the whole",S,'if (closes && this.open === 0) break;','if (closes) break;'),
 ("b02 a brace as an argument closes",S,'return this.braced && !this.inWord && this.words.length === 0;','return this.braced && !this.inWord;'),
 ("b03 a brace inside a word closes",S,'return this.braced && !this.inWord && this.words.length === 0;','return this.braced && this.words.length === 0;'),
 ("b04 no join between dollar and bracket",S,'const open = pastJoins(text, at + 1);','const open = at + 1;'),
 ("b05 no join after the brace",S,'const first = pastJoins(text, open + 1);','const first = open + 1;'),
 ("b06 the value form unread",S,'/^[ \\t\\n|]/.test','/^[ \\t\\n]/.test'),
 ("b07 braces unpaid",S,'\t\tspend(budget, reader.at + 1);\n',''),
 ("b08 double-quoted ticks keep the quote's backslash",S,'this.inner(ticked(s.slice(i + 1, end), true));','this.inner(ticked(s.slice(i + 1, end)));'),
 ("b09 a kept dollar read in a body",S,'\t\t\tif (text[i] === "\\\\") i += 1;\n\t\t\telse if (text[i] === "$")','\t\t\tif (text[i] === "$")'),
 ("b10 plain ticks read as written",S,'this.inner(ticked(this.script.slice(this.at + 1, end)));','this.inner(this.script.slice(this.at + 1, end));'),
 ("b11 a quoted name's body read for the writer",S,'\t\tif (heredoc.asWritten) return;\n',''),
 ("b12 no backslash taken off for the fed shell",S,'const fed = body.replace(/\\\\([\\\\$`])/g, "$1");','const fed = body;'),
 ("b13 the writer's reading dropped",S,'\t\tthis.written(heredoc, body, from);\n',''),
 ("b14 a quoted name's lines joined",S,'while (!heredoc.asWritten && JOINED.test(line) && this.more())','while (JOINED.test(line) && this.more())'),
 ("b15 no line joined before the name is looked for",S,'while (!heredoc.asWritten && JOINED.test(line) && this.more())','while (false && this.more())'),
 ("b16 an even run of backslashes joins",S,'const JOINED = /(?:^|[^\\\\])(?:\\\\\\\\)*\\\\$/;','const JOINED = /\\\\$/;'),
 ("b17 the dash's tabs kept",S,'const bare = heredoc.stripTabs ? line.replace(/^\\t+/, "") : line;','const bare = line;'),
 ("b18 the dash's tabs stripped before the join",S,'\t\t\tlet line = this.line();\n','\t\t\tlet line = heredoc.stripTabs ? this.line().replace(/^\\t+/, "") : this.line();\n'),
 ("b19 no call counted once",S,'for (const one of ran) if (!found.has(said(one))) this.commands.push(one);','for (const one of ran) this.commands.push(one);'),
 ("b20 the writer's calls left after the fed command",S,'const after = this.commands.splice(owner);','const after = this.commands.splice(this.commands.length);'),
 ("b21 said without the pipe",S,'return JSON.stringify([command.piped, words]);','return JSON.stringify([words]);'),
 ("b22 said without the quoting",S,'const words = command.words.map((w) => [w.text, w.quoted]);','const words = command.words.map((w) => [w.text]);'),
 ("b23 found from the line's start",S,'const found = new Set(this.commands.slice(from).map(said));','const found = new Set(this.commands.map(said));'),
 ("b24 a brace group never opened",S,'if (this.braced && !this.quoted && this.text === "{") this.open += 1;','if (this.braced && this.quoted && this.text === "{") this.open += 1;'),
 ("b25 a quoted brace opens a group",S,'if (this.braced && !this.quoted && this.text === "{") this.open += 1;','if (this.braced && this.text === "{") this.open += 1;'),
 ("b26 double quotes read no braces",S,'const ran = s[i] === "$" ? this.ran(s, i) : undefined;','const ran = s[i] === "$" && s[i + 1] === "(" ? this.ran(s, i) : undefined;'),
 ("e01 a comment's bracket closes",E,'\t\telse if (c === "#" && starts) i = lineEnd(s, i);\n',''),
 ("e02 a hash inside a word starts a comment",E,'else if (c === "#" && starts) i = lineEnd(s, i);','else if (c === "#") i = lineEnd(s, i);'),
 ("e03 a case pattern's bracket closes",E,'\t\telse if (c === "c" && starts && at(CASE, s, i)) cases.push(deep);\n',''),
 ("e04 esac ends no case",E,'\t\telse if (c === "e" && starts && at(ESAC, s, i)) cases.pop();\n',''),
 ("e05 a case swallows a deeper bracket",E,'else if (c === ")" && cases.at(-1) !== deep) {','else if (c === ")" && cases.length === 0) {'),
 ("e06 one join only",E,'while (s[i] === "\\\\" && s[i + 1] === "\\n") i += 2;','if (s[i] === "\\\\" && s[i + 1] === "\\n") i += 2;'),
 ("e07 ticks handed on as written",E,'return inside.replace(quoted ? /\\\\([\\\\$`"])/g : /\\\\([\\\\$`])/g, "$1");','return inside;'),
 ("e08 a plain pair frees a double quote",E,'return inside.replace(quoted ? /\\\\([\\\\$`"])/g : /\\\\([\\\\$`])/g, "$1");','return inside.replace(/\\\\([\\\\$`"])/g, "$1");'),
 ("e09 esac inside a longer word ends a case",E,'const ESAC = /esac(?![\\w-])/y;','const ESAC = /esac/y;'),
 ("e10 case inside a word opens one",E,'else if (c === "c" && starts && at(CASE, s, i)) cases.push(deep);','else if (c === "c" && at(CASE, s, i)) cases.push(deep);'),
]
T=['tests/core/internal/guardian','tests/extensions/production-cloud-guardian','tests/lib/internal/secrets']
out=[]
for name,f,a,b in B:
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", name, s.count(a)); out.append((name,"skip")); continue
    shutil.copy(f,'../.tmp/break.keep')
    try:
        open(f,'w').write(s.replace(a,b))
        r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=600)
        txt=r.stdout+r.stderr
        fails=[l.strip()[:150] for l in txt.splitlines() if ' × ' in l or 'FAIL' in l and '>' in l]
        n=sum(1 for l in txt.splitlines() if ' × ' in l)
        print(("FAILS %d" % n) if r.returncode else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, n if r.returncode else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
