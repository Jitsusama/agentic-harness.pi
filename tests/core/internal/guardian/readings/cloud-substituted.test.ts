import { describe, expect, it } from "vitest";
import { shellCommands } from "../../../../../lib/core/internal/guardian/cloud-shell.ts";
import {
	nonePast,
	within,
} from "../../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import {
	shellAsMain,
	shellReadings,
} from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";
const CRM = "https://cloudresourcemanager.googleapis.com/v3/projects/acme-prod";
const CALL = `-X DELETE ${CRM}`;

/** Each reading's commands, each as its words. */
const said = (script: string) =>
	shellReadings(script).map((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** The grave calls the gate finds in `command`: none where it asks nothing. */
const grave = (command: string) =>
	judgeProductionCloud(command, {
		projects: [{ id: "acme-prod", number: "111122223333" }],
	})?.grave ?? [];

// Each row was run under bash 5.3.20 with `a` a function that prints
// its words: the last word reached `a` in every one. The first
// reading ends the bracket where main ended it; the second where bash
// does.
describe("a bracket in a word that bash ends elsewhere than its first `)`", () => {
	it.each([
		[
			"a default's bracket",
			"a >(b ${x:-)}) c",
			["b ${x:-", "a $(…)}", "c"],
			["b ${x:-)}", "a $(…) c"],
		],
		[
			"a pattern of a case",
			"a >(case x in x) b;; esac) c",
			["case x in x", "a $(…) b", "esac", "c"],
			["case x in x", "b", "esac", "a $(…) c"],
		],
		[
			"a comment's bracket",
			"a >(b # )\n) c",
			["b", "a $(…)", "c"],
			["b", "a $(…) c"],
		],
		[
			"a bracket in a heredoc's body",
			"a <(b <<E\nc ) d\nE\n) e",
			["b", "a $(…) d", "E", "e"],
			["b", "a $(…) e"],
		],
		[
			"an apostrophe in a heredoc's body",
			"a <(b <<E\nit's\nE\n) e",
			["b", "e", "a $(…)"],
			["b", "a $(…) e"],
		],
		[
			"a default's bracket, after a dollar",
			"a $(b ${x:-)}) c",
			["b ${x:-", "a $(…)}", "c"],
			["b ${x:-)}", "a $(…) c"],
		],
		[
			"a pattern of a case, after a dollar",
			"a $(case x in x) b;; esac) c",
			["case x in x", "a $(…) b", "esac", "c"],
			["case x in x", "b", "esac", "a $(…) c"],
		],
		[
			"an opening one in a comment, which bash ends sooner",
			"a >(b # (\n) c",
			["b", "c", "a $(…)"],
			["b", "a $(…) c"],
		],
	])("is read both ways past %s", (_what, script, first, asBash) => {
		expect(said(script)).toEqual([first, asBash]);
	});

	it.each([
		["a default's bracket", `curl -o >(cat \${x:-)}) ${CALL}`],
		["a pattern of a case", `curl -o >(case x in x) cat;; esac) ${CALL}`],
		["a comment's bracket", `curl u -o >(cat # )\n) ${CALL}`],
		["a heredoc's body", `curl -d @<(cat <<EOF\na ) b\nEOF\n) ${CALL}`],
		["a heredoc's apostrophe", `curl -d @<(cat <<EOF\nit's\nEOF\n) ${CALL}`],
		["a backtick pair's quote", `curl -o >(cat \`echo ")"\`) ${CALL}`],
		["a default's bracket, in a subshell", `(curl -o >(cat \${x:-(}) ${CALL})`],
		["a default's bracket, after a dollar", `curl -H $(echo \${x:-)}) ${CALL}`],
		[
			"a pattern of a case, after a dollar",
			`curl -H $(case x in x) echo y;; esac) ${CALL}`,
		],
	])("hides no change past %s", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});

	it("ends at its first in the gate's first reading, as it did", () => {
		expect(
			shellAsMain("a >(b # )\n) c").map((one) => one.words[0]?.text),
		).toEqual(["a", "b", "c"]);
		expect(
			shellAsMain("a $(b # )\n) c").map((one) => one.words.length),
		).toEqual([1, 2, 1]);
	});

	it("is held past a heredoc's body a comment stands before", () => {
		expect(said("a <(b <<E # x\nc ) d\nE\n) e")).toEqual([
			["b", "a $(…) d", "E", "e"],
			["b", "a $(…) e"],
		]);
	});

	it("is read one way where a heredoc's body holds no bracket", () => {
		expect(said("a <(b <<E\nc\nE\nd\n) e")).toEqual([["b", "d", "a $(…) e"]]);
		expect(said("a <(b <<<x\n) c")).toEqual([["b", "a $(…) c"]]);
	});

	// What a text's own reading finds alone, beside a heredoc's
	// writer, ends it where the first reading does.
	it("ends at its first where the text is read alone", () => {
		const [first] = shellReadings("cat <<EOF\n$(x y)\nEOF\na >(b # )\n) c");

		expect(first?.own.map((one) => one.words.length)).toEqual([1, 1, 2, 1]);
	});

	// Main walked a heredoc's body as commands, so a `case` in one
	// held its bracket to the text's end, and main asked about what
	// stands past it: it is asked about still.
	it("is walked through a heredoc's body as far as main's walk went", () => {
		const script = `echo "$(cat <<E\ncase x in\nE\n) ; ${DELETE} ; "`;

		expect(said(script).flat()).toContain(DELETE);
	});

	it("runs to the text's end where nothing closes it", () => {
		expect(said("a <(b c")).toEqual([["b c", "a $(…)"]]);
		expect(grave(`curl -o >(cat ${CALL}`)).toEqual([]);
	});
});

// bash 5.3.20: `echo >\⏎(true) x`, the line ended by a backslash,
// prints `/dev/fd/63 x`; `echo ${F:-<(true)} x` prints `/dev/fd/63
// x` and `echo "${F:-<(true)}"` prints `<(true)`; `echo 2>(true)`
// prints `2/dev/fd/63`. The `=( )` is zsh's, by its manual: not run.
describe("a process substitution, wherever a shell takes one", () => {
	it.each([
		["after its mark", "a >\\\n(b) c", ["b", "a $(…) c"]],
		["inside a word", "a x<\\\n(b) c", ["b", "a x$(…) c"]],
		["before a pattern's list", "ls @\\\n(a|b) c", ["ls @(a|b) c"]],
	])("is read past a line a backslash ends, %s", (_where, script, found) => {
		expect(said(script)).toEqual([found]);
	});

	it("is piped into past a joined line, and run after a joined `!`", () => {
		const [first] = shellReadings("echo hi >\\\n(bash)");

		expect(first?.all[0]).toMatchObject({ piped: true });
		expect(said("!\\\n(a b) c")).toEqual([["a b", "!(a b) c"]]);
	});

	it("is no list past a line that only ends", () => {
		expect(said("ls @@\n(a|b) c")).toEqual([["ls @@", "a", "b", "c"]]);
	});

	it("runs in a default, and not inside double quotes", () => {
		expect(said("cat ${F:-<(b c)} d")).toEqual([["b c", "cat ${F:-<(b c)} d"]]);
		expect(said(": ${X:=>(b c)}")).toEqual([["b c", ": ${X:=>(b c)}"]]);
		expect(said('cat "${F:-<(b c)}" d')).toEqual([["cat ${F:-<(b c)} d"]]);
	});

	it("runs in a default once, past a joined line, and what it holds once", () => {
		expect(said("cat ${F:-<\\\n(b c)} d")[0]?.[0]).toBe("b c");
		expect(said("cat ${F:-<(a $(b c))} d")).toEqual([
			["b c", "a $(…)", "cat ${F:-<(a $(b c))} d"],
		]);
	});

	it("is none where no bracket follows its mark, nor in a heredoc's body", () => {
		expect(said("cat ${F:-a<b c}")).toEqual([["cat ${F:-a<b c}"]]);
		expect(said("cat <<EOF\n<(b c)\nEOF")).toEqual([["cat"]]);
	});

	it("holds another, a quoted bracket and a digit before it", () => {
		expect(said("tee >(a >(b c) d) e")).toEqual([
			["b c", "a $(…) d", "tee $(…) e"],
		]);
		expect(said("cat <(a <(b c) d) e")).toEqual([
			["b c", "a $(…) d", "cat $(…) e"],
		]);
		expect(said('cat <(echo ")") x')).toEqual([["echo )", "cat $(…) x"]]);
		expect(said("a 2>(b) c")).toEqual([["b", "a 2$(…) c"]]);
	});

	it("names a file after a `<`, and the command's words go on", () => {
		expect(said("cat < <(b c) -n")).toEqual([["b c", "cat -n"]]);
	});

	it("is zsh's `=( )` at a word's start, and no array's brackets", () => {
		expect(said("diff =(a b) c")).toEqual([["a b", "diff $(…) c"]]);
		expect(said("x=(a b) c")).toEqual([["x=(a b", "c"]]);
		expect(said("a b=(c d)")).toEqual([["a b=(c d"]]);
	});

	it.each([
		["a default", `cat \${F:-<(${DELETE})}`],
		["an assigning default", `: \${X:=<(${DELETE})}`],
		["a default in a default", `cat \${F:-\${G:->(${DELETE})}}`],
		["a pattern's list after a `!`", `ls !(a|<(${DELETE}))`],
		["zsh's own", `zsh -c 'curl -o =(true) ${CALL}'`],
		["a joined mark", `curl -o >\\\n(cat) ${CALL}`],
		["a joined mark in a word", `curl -o x<\\\n(cat) ${CALL}`],
		["a joined list", `curl @\\\n(a|b) ${CALL}`],
		["another inside it", `curl -o >(tee >(gzip > f)) ${CALL}`],
		["a quoted bracket inside it", `curl -d @<(jq -n '{a:(1)}') ${CALL}`],
		["a digit before it", `curl 2>(cat) ${CALL}`],
	])("hides no change in %s", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});

	it("runs nothing a double-quoted default writes", () => {
		expect(grave(`cat "\${F:-<(${DELETE})}"`)).toEqual([]);
	});
});

// bash 5.3.20 with a stand-in for gcloud ran the delete in each row
// of the last table but the client's, which was not run; `cat <(echo
// '...')` only printed it.
describe("what a process substitution is fed, and feeds", () => {
	it("is piped into where it stands after a `>`", () => {
		const [first] = shellReadings("echo hi > >(bash) | cat <(x)");

		expect(first?.all.map((one) => [one.words[0]?.text, one.piped])).toEqual([
			["bash", true],
			["echo", false],
			["x", false],
			["cat", true],
		]);
	});

	it.each(["bash", "sh", "source", "."])(
		"writes what `%s` runs where that is handed it",
		(shell) => {
			expect(said(`${shell} <(echo 'a b')`)).toEqual([
				["echo a b", "a b", `${shell} $(…)`],
			]);
		},
	);

	it("writes only words where no shell is handed it", () => {
		expect(said("cat <(echo 'a b')")).toEqual([["echo a b", "cat $(…)"]]);
		expect(said("bash $(echo 'a b')")).toEqual([["echo a b", "bash $(…)"]]);
		for (const word of ["echo '.'", "./run", "resource"])
			expect(said(`${word} <(echo 'a b')`)[0]).toHaveLength(2);
		expect(grave(`cat <(echo '${DELETE}')`)).toEqual([]);
	});

	it.each([
		["a shell a redirection feeds", `echo '${DELETE}' > >(bash)`],
		["a shell beside a tee", `echo '${DELETE}' | tee >(bash) >/dev/null`],
		["a shell a heredoc is sent to", `cat <<'EOF' > >(bash)\n${DELETE}\nEOF`],
		["a shell handed one", `bash <(echo '${DELETE}')`],
		["a source of one", `source <(echo '${DELETE}')`],
		["a client fed a body", `echo '{}' > >(http ${CRM}:setIamPolicy)`],
	])("hides no change in %s", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});
});

// What main read is judged beside, so nothing it asked about is
// lost: bash 5.3.20 ran each of these deletes but the curl's, which
// was not run.
describe("a command the gate asked about before", () => {
	it.each([
		[
			"a program after a backslash, its target written by one",
			"xargs -a <(echo acme-prod) \\gcloud projects delete",
		],
		[
			"a program by its path, in a case inside one",
			`cat <(case $e in prod) ./${DELETE};; esac)`,
		],
		["a file written over", `curl >| /dev/null ${CALL}`],
		["a file written over that is named as one", `echo >| ${DELETE}`],
		["a pattern's list that names one", `ls @(a|${DELETE})`],
		[
			"a substitution seven brackets deep in arithmetic",
			`echo $(( 1+(1+(1+(1+(1+(1+(1+$(${DELETE}))))))) ))`,
		],
	])("is asked about still: %s", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// bash 5.3.20: `a 2>&-|b` ran both, the second fed by the first.
	it("is read as main read it, past a `>|` in main's reading alone", () => {
		expect(shellAsMain("a >| f b").map((one) => one.words.length)).toEqual([
			1, 2,
		]);
		expect(said("a >| f b")).toEqual([["a b"]]);
		expect(said("a 2>&-|b")).toEqual([["a", "b"]]);
	});

	// bash 5.3.20 ran the delete in each row of these two tables, with
	// a stand-in for gcloud: between quotes a `<(` is letters, and what
	// stands past it in the word is run.
	it.each([
		["double quotes", `echo \${x:-"<(# $(${DELETE}))"}`],
		["quotes past an escaped one", `echo \${x:-"\\"<(# $(${DELETE}))"}`],
		["single quotes", `echo \${x:-'<(# '$(${DELETE})}`],
		["a `$'...'`", `echo \${x:-$'<(# '$(${DELETE})}`],
		["a `$'...'` past its own quote", `echo \${x:-$'\\'<(# '$(${DELETE})}`],
		["a default's default's quotes", `echo \${x:-\${y:-"<(# $(${DELETE}))"}}`],
		["a pattern's list's quotes", `echo @("<(# $(${DELETE}))")`],
		["a backslash in quotes", `echo \${x:-"\\<(# $(${DELETE}))"}`],
		["a backslash", `echo \${x:-\\<(# $(${DELETE}))}`],
		[
			"quotes past a `$( )` whose comment holds one",
			`echo \${x:-"$(: # it's\n) <(# $(${DELETE}))"}`,
		],
	])("is asked about past a `<(` that %s hold", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});

	it.each([
		["a quoted double quote", `echo \${x:-'"'<(${DELETE})}`],
		["a quoted backslash", `echo \${x:-'\\'<(${DELETE})}`],
		["a double-quoted piece", `echo \${x:-"a"<(${DELETE})"b"}`],
		[
			"a quoted `$( )` that quotes one",
			`echo \${x:-"$(echo 'a"b')"<(${DELETE})}`,
		],
		["a joined one", `echo \${x:-"$\\\n(echo 'a"b')"<(${DELETE})}`],
		["one that holds a `$'...'`", `echo \${x:-"$(echo $'\\'')"<(${DELETE})}`],
		[
			"a `#` past a `$( )` whose comment holds one",
			`echo \${x:-$(: # it's\n) #<(${DELETE})}`,
		],
		["a double-quoted apostrophe", `echo \${x:-"it's"<(${DELETE})}`],
		["a double-quoted `$'`", `echo \${x:-"a$'"<(${DELETE})}`],
		[
			"a `$( )` whose comment holds a quote",
			`echo \${x:-$(: # it's\n)<(${DELETE})}`,
		],
		["a `$( )` that holds a quote", `echo \${x:-$(: "'" \\')<(${DELETE})}`],
		["a single quote a `$(` stands in", `echo \${x:-'$(a '<(${DELETE})')'}`],
		[
			"a backtick pair whose comment holds a quote",
			`echo \${x:-\`: # it's\`<(${DELETE})}`,
		],
		["a `$$` before a quote", `echo \${x:-$$'\\'<(${DELETE})}`],
		[
			"a `$( )` whose comment holds a `)` and a quote",
			`echo \${x:-$(: # ) it's\n)<(${DELETE})}`,
		],
		["a quoted backtick", `echo \${x:-'\`'<(${DELETE})'\`'}`],
	])("is asked about in a `<( )` past %s", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// bash 5.3.20 ran each. A backtick a quote or a comment holds is a
	// letter to bash, and paired with the next it took the real pair's
	// opener for its end, so the pair was read as nothing. No backtick
	// of a default is paired by guess: each is read on to the next.
	it.each([
		["a quoted backtick", `echo \${x:-'\`' \`${DELETE}\`}`],
		["a `$'` that holds a backtick", `echo \${x:-$'\`' \`${DELETE}\`}`],
		[
			"a `$( )` that holds a quoted backtick",
			`echo \${x:-$(echo '\`') \`${DELETE}\`}`,
		],
		[
			"a `$( )` whose comment holds a backtick",
			`echo \${x:-$(echo # \`\n) \`${DELETE}\`}`,
		],
		[
			"a `<( )` that holds a quoted backtick",
			`echo \${x:-<(echo '\`') \`${DELETE}\`}`,
		],
		[
			"a quoted backtick, another pair after it",
			`echo \${x:-$(echo '\`') \`${DELETE}\` \`echo b\`}`,
		],
	])("is asked about in a backtick pair past %s", (_what, command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// bash 5.3.20 ran `a` and `b` and no delete: the cost of pairing
	// none by guess, since the first may be a letter and the second
	// open the pair that runs it.
	it("is asked about between two backtick pairs of a default", () => {
		expect(grave(`echo \${x:-\`a\` ${DELETE} \`b\`}`)).not.toEqual([]);
		expect(grave(`echo "\${x:-\`a\` ${DELETE} \`b\`}"`)).toEqual([]);
	});

	// A default is read on through each bracket, so how deep one
	// stands in the others doesn't end the reading. What stands past
	// the eighth is read flat as well, so it is said once more, and
	// once again as the one command it would be were each bracket
	// there a blank: the delete is found among that one's words.
	it.each(["$(", "<("])(
		"is asked about twelve deep in a default's `%s`, said three times",
		(open) => {
			const nest = (depth: number): string =>
				depth > 12 ? DELETE : `a${depth} ${open}${nest(depth + 1)})`;
			const command = `echo \${x:-${open}${nest(1)})}`;
			expect(grave(command)).toHaveLength(3);
			const first = said(command)[0]?.map((one) => one.split(" ")[0]);
			expect(first?.filter((name) => name === "a8")).toEqual(["a8"]);
			expect(first?.filter((name) => name === "a9")).toHaveLength(3);
			expect(first?.filter((name) => name === "gcloud")).toEqual([
				"gcloud",
				"gcloud",
			]);
		},
	);

	// Only a default's walk leaves out a stretch read before: any other
	// reader that asks for one twice is answered twice, as it always was.
	it("is read again wherever no walk through a default asks for it", () => {
		const whole = nonePast();
		const read = (walked: boolean) =>
			shellCommands(DELETE, 1, undefined, undefined, within(whole, 5, walked));
		expect(read(false)).toHaveLength(1);
		expect(read(false)).toHaveLength(1);
		expect(read(true)).toEqual([]);
	});

	it("is asked about once where a `$( )` alone holds it", () => {
		expect(grave(`echo $(${DELETE})`)).toHaveLength(1);
	});

	it.each([
		`curl -s ${CRM} -o >(jq .)`,
		"gcloud projects describe acme-prod > >(tee log)",
		"diff <(gcloud projects describe acme-prod) <(cat want.json)",
	])("is none where each part only reads: %s", (command) => {
		expect(grave(command)).toEqual([]);
	});
});
