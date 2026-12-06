import subprocess, shutil, json
S='lib/core/internal/guardian/cloud-shell.ts'; E='lib/core/internal/guardian/cloud-shell-ends.ts'; B_='lib/core/internal/guardian/cloud-shell-beside.ts'
B=[
 ("c01 a brace group's close ends the whole",S,'if (closes && this.open === 0) break;','if (closes) break;'),
 ("c02 a brace as an argument closes",S,'return more === undefined && (!only || CLOSERS.has(only.text));','return true;'),
 ("c03 a brace inside a word closes",S,'if (!this.braced || this.inWord || this.target !== undefined) return false;','if (!this.braced || this.target !== undefined) return false;'),
 ("c04 a redirection's brace closes",S,'if (!this.braced || this.inWord || this.target !== undefined) return false;','if (!this.braced || this.inWord) return false;'),
 ("c05 no word that ends a compound closes",S,'return more === undefined && (!only || CLOSERS.has(only.text));','return more === undefined && !only;'),
 ("c06 a closer among more words closes",S,'return more === undefined && (!only || CLOSERS.has(only.text));','return !only || this.words.some((w) => CLOSERS.has(w.text));'),
 ("c07 a brace that is an argument opens a group",S,'const first = this.words.length === 0 && this.target === undefined;','const first = true;'),
 ("c08 a quoted brace opens a group",S,'if (this.braced && first && !this.quoted && this.text === "{")','if (this.braced && first && this.text === "{")'),
 ("c09 a brace group never opened",S,'if (this.braced && first && !this.quoted && this.text === "{")','if (this.braced && first && this.quoted && this.text === "{")'),
 ("c10 no join on a line of commands",S,'const open = pastJoins(s, this.at + 1);','const open = this.at + 1;'),
 ("c11 no join in a text",S,'const open = pastJoins(text, at + 1);\n\t\tif (text[open] !== "(") {','const open = at + 1;\n\t\tif (text[open] !== "(") {'),
 ("c12 no join before a brace",S,'const open = pastJoins(text, at + 1);\n\t\tconst first','const open = at + 1;\n\t\tconst first'),
 ("c13 no join after the brace",S,'const first = pastJoins(text, open + 1);','const first = open + 1;'),
 ("c14 the value form unread",S,'!" \\t\\n|".includes(text[first] ?? "x")','!" \\t\\n".includes(text[first] ?? "x")'),
 ("c15 braces unpaid",S,'\t\tspend(budget, reader.at + 1);\n',''),
 ("c16 braces read deeper than the rest",S,'\t\tif (this.depth >= DEEPEST) return at;\n',''),
 ("c17 braces read past the parameter's end on a line",S,'this.braces(this.script, this.at, end) - this.at - 2;','this.braces(this.script, this.at) - this.at - 2;'),
 ("c18 a parameter's substitutions counted again",S,'const ran = this.beside(from, () => this.substitutions(inside, braces));','const ran = this.beside(this.commands.length, () => this.substitutions(inside, braces));'),
 ("c19 nothing read past a bracket that closes nothing",S,'\t\t\tthis.inner(text.slice(end + 1, far));\n',''),
 ("c20 a text read on from the later end",S,'\t\t\tpast.bracket = far;\n\t\t}\n\t\treturn end;','\t\t\tpast.bracket = far;\n\t\t}\n\t\treturn Math.max(end, far);'),
 ("c21 braces read again inside braces read",S,'if (at >= past.braces) past.braces = this.braces(text, at);','this.braces(text, at);'),
 ("c22 a later end looked for again inside one read",S,'const far = at >= past.bracket ? commandsEnd(text, open) : end;','const far = commandsEnd(text, open);'),
 ("c23 braces never read in a text",S,'if (at >= past.braces) past.braces = this.braces(text, at);',''),
 ("c24 double-quoted ticks keep the quote's backslash",S,'this.inner(ticked(s.slice(i + 1, end), true));','this.inner(ticked(s.slice(i + 1, end)));'),
 ("c25 a kept dollar read in a text",S,'\t\t\tif (text[i] === "\\\\") i += 1;\n\t\t\telse if (text[i] === "$")','\t\t\tif (text[i] === "$")'),
 ("c26 plain ticks read as written",S,'this.inner(ticked(this.script.slice(this.at + 1, end)));','this.inner(this.script.slice(this.at + 1, end));'),
 ("c27 a quoted name's body read for the writer",S,'\t\tif (heredoc.asWritten) return [];\n',''),
 ("c28 no backslash taken off for the fed shell",S,'const fed = body.replace(/\\\\([\\\\$`])/g, "$1");','const fed = body;'),
 ("c29 the writer's reading dropped",S,'return this.beside(from, () => this.substitutions(body));','return [];'),
 ("c30 a quoted name's lines joined",S,'while (!heredoc.asWritten && this.more()) {','while (this.more()) {'),
 ("c31 no line joined before the name is looked for",S,'if (!JOINED.test(last)) break;','break;'),
 ("c32 an even run of backslashes joins",S,'const JOINED = /(?:^|[^\\\\])(?:\\\\\\\\)*\\\\$/;','const JOINED = /\\\\$/;'),
 ("c33 the joined line keeps its backslash",S,'parts[parts.length - 1] = last.slice(0, -1);','parts[parts.length - 1] = last;'),
 ("c34 the dash's tabs kept",S,'const bare = heredoc.stripTabs ? line.replace(/^\\t+/, "") : line;','const bare = line;'),
 ("c35 no call counted once",S,'return added.filter((one) => !found.has(said(one)));','return added;'),
 ("c36 found from the script's start",S,'const found = new Set(this.commands.slice(from).map(said));','const found = new Set(this.commands.map(said));'),
 ("c37 the writer's calls put at the line's end",S,'const before = words ? owner : end;','const before = end;'),
 ("c38 the owner looked for from the line's start each time",S,'\t\t\t\towner += 1;\n\t\t\tconst before','\t\t\t\towner += 1;\n\t\t\tif (owner > this.lineStart) owner -= 0;\n\t\t\tconst before'),
 ("c39 a heredoc that feeds nothing stops the search",S,'const words = heredoc.owner.length > 0 ? heredoc.owner : undefined;','const words = heredoc.owner;'),
 ("d01 said without the pipe",B_,'return JSON.stringify([command.piped, words]);','return JSON.stringify([words]);'),
 ("d02 said without the quoting",B_,'const words = command.words.map((w) => [w.text, w.quoted]);','const words = command.words.map((w) => [w.text]);'),
 ("d03 a list for the line's end dropped",B_,'\tfor (const put of puts.get(start + line.length) ?? []) commands.push(put);\n',''),
 ("d04 a list put after its command",B_,'\t\tfor (const put of puts.get(start + i) ?? []) commands.push(put);\n\t\tcommands.push(one);','\t\tcommands.push(one);\n\t\tfor (const put of puts.get(start + i) ?? []) commands.push(put);'),
 ("e01 a comment's bracket closes",E,'\t\telse if (c === "#" && starts) i = lineEnd(s, i);\n',''),
 ("e02 a hash inside a word starts a comment",E,'else if (c === "#" && starts) i = lineEnd(s, i);','else if (c === "#") i = lineEnd(s, i);'),
 ("e03 a case pattern's bracket closes",E,'\t\telse if (c === "c" && starts && at(CASE, s, i)) cases.push(deep);\n',''),
 ("e04 esac ends no case",E,'\t\telse if (c === "e" && at(ESAC, s, i) && commandStarts(s, i)) cases.pop();\n',''),
 ("e05 a case swallows a deeper bracket",E,'else if (c === ")" && cases.at(-1) !== deep) {','else if (c === ")" && cases.length === 0) {'),
 ("e06 one join only",E,'while (s[i] === "\\\\" && s[i + 1] === "\\n") i += 2;','if (s[i] === "\\\\" && s[i + 1] === "\\n") i += 2;'),
 ("e07 ticks handed on as written",E,'return inside.replace(quoted ? /\\\\([\\\\$`"])/g : /\\\\([\\\\$`])/g, "$1");','return inside;'),
 ("e08 a plain pair frees a double quote",E,'return inside.replace(quoted ? /\\\\([\\\\$`"])/g : /\\\\([\\\\$`])/g, "$1");','return inside.replace(/\\\\([\\\\$`"])/g, "$1");'),
 ("e09 esac at a longer word's start ends a case",E,'const ESAC = /esac(?![\\w-])/y;','const ESAC = /esac/y;'),
 ("e10 case inside a word opens one",E,'else if (c === "c" && starts && at(CASE, s, i)) cases.push(deep);','else if (c === "c" && at(CASE, s, i)) cases.push(deep);'),
 ("e11 an esac that is an argument ends a case",E,'else if (c === "e" && at(ESAC, s, i) && commandStarts(s, i)) cases.pop();','else if (c === "e" && at(ESAC, s, i)) cases.pop();'),
 ("e12 case at a longer word's start opens one",E,'const CASE = /case(?=[ \\t\\n])/y;','const CASE = /case/y;'),
 ("e13 blanks before esac not stepped over",E,'\twhile (s[before] === " " || s[before] === "\\t") before -= 1;\n',''),
]
T=['tests/core/internal/guardian','tests/extensions/production-cloud-guardian','tests/lib/internal/secrets']
out=[]
for name,f,a,b in B:
    s=open(f).read()
    if s.count(a)!=1: print("SKIP", name, s.count(a), flush=True); out.append((name,"skip")); continue
    shutil.copy(f,'../.tmp/break.keep')
    try:
        open(f,'w').write(s.replace(a,b))
        try:
            r=subprocess.run(['pnpm','exec','vitest','run',*T],capture_output=True,text=True,timeout=300)
            txt=r.stdout+r.stderr; rc=r.returncode
        except subprocess.TimeoutExpired:
            txt=" × timed out"; rc=1
        fails=[l.strip()[:150] for l in txt.splitlines() if ' × ' in l]
        print(("FAILS %d" % len(fails)) if rc else "SURVIVES", "|", name, "|", (fails[0] if fails else ""), flush=True)
        out.append((name, len(fails) if rc else 0))
    finally:
        shutil.copy('../.tmp/break.keep',f)
json.dump(out,open('../.tmp/breaks2.json','w'))
print(sum(1 for _,n in out if n and n!="skip"), "of", len(out), "fail a row")
