import { describe, expect, it } from "vitest";
import { cutShort } from "../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import { judgeWithScripts } from "../../../../lib/core/internal/guardian/cloud-scripts.ts";
import {
	ReadBudgetSpent,
	shellCommands,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { saidIn } from "../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import {
	callReadings,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A made-up project: which projects are production is the person's
// to say, in their own settings, never in this package.
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const DELETE = "gcloud projects delete acme-prod";
const READ = "gcloud projects describe acme-prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** What reading `script` takes from a budget. */
function spent(script: string): number {
	const budget = { left: 1_000_000 };
	shellCommands(script, 0, budget);
	return 1_000_000 - budget.left;
}

/** The readings as ever a command's calls are judged from, main's last. */
function judgedFrom(script: string, budget?: { left: number }) {
	const { asEver, asMain } = callReadings(script, budget);
	return asMain === undefined ? asEver : [...asEver, asMain];
}

/** The changes the guard finds in `script`. */
const writes = (script: string) =>
	judgeProductionCloud(script, { projects: PROJECTS })?.writes;

// The shell that writes a heredoc runs each substitution in its body
// before the command it feeds reads a word, whatever that command is,
// and takes no quote or `#` in the body for one (measured on bash 5.3:
// `bash <<EOF` with `echo '$(id)'` or `# $(id)` runs id).
describe("what the shell that writes a heredoc runs itself", () => {
	it.each([
		["a substitution", `cat <<EOF\n$(${DELETE})\nEOF`],
		["backticks", `cat <<EOF\n\`${DELETE}\`\nEOF`],
		["a default", `cat <<EOF\n\${X:-$(${DELETE})}\nEOF`],
		["one in single quotes", `cat <<EOF\necho '$(${DELETE})'\nEOF`],
		["one in double quotes", `cat <<EOF\necho "$(${DELETE})"\nEOF`],
		["one after a #", `cat <<EOF\n# $(${DELETE})\nEOF`],
		[
			"one after a backslash a backslash keeps",
			`cat <<EOF\n\\\\$(${DELETE})\nEOF`,
		],
		[
			"one whose bracket a backslash joins to its dollar",
			`cat <<EOF\n$\\\n(${DELETE})\nEOF`,
		],
		[
			"one below a line a kept backslash ends",
			`cat <<EOF\n\\\\\n$(${DELETE})\nEOF`,
		],
		[
			"one after a # below a name a backslash joins to the line above",
			`cat <<EOF\nx \\\nEOF\n# $(${DELETE})\nEOF`,
		],
		[
			"one after a # below a name three backslashes join to the line above",
			`cat <<EOF\nx \\\\\\\nEOF\n# $(${DELETE})\nEOF`,
		],
		[
			"one after a # below a name joined to two lines above",
			`cat <<EOF\nx \\\ny \\\nEOF\n# $(${DELETE})\nEOF`,
		],
		[
			"one in single quotes below such a name",
			`cat <<EOF\nx \\\nEOF\necho '$(${DELETE})'\nEOF`,
		],
		[
			"one below such a name past the tabs a dash strips",
			`cat <<-EOF\n\tx \\\n\tEOF\n\t# $(${DELETE})\nEOF`,
		],
		[
			"one below a quoted name a backslash stands above",
			`cat <<'EOF'\nx \\\nEOF\n$(${DELETE})\nEOF`,
		],
		["one inside another", `cat <<EOF\n$(echo $(${DELETE}))\nEOF`],
		["one in the second of two bodies", `cat <<A <<B\nx\nA\n$(${DELETE})\nB`],
		["one fed to a file's writer", `tee notes.md <<EOF\n$(${DELETE})\nEOF`],
		[
			"one in single quotes a shell is fed",
			`bash <<EOF\necho '$(${DELETE})'\nEOF`,
		],
		["one after a # a shell is fed", `bash <<EOF\n# $(${DELETE})\nEOF`],
		[
			"one in single quotes piped to a shell",
			`cat <<EOF | sh\necho '$(${DELETE})'\nEOF`,
		],
		[
			"one under a quoted name inside an unquoted body",
			`bash <<OUTER\ncat <<'EOF'\n$(${DELETE})\nEOF\nOUTER`,
		],
		[
			"one under an unquoted name inside a quoted body",
			`bash <<'OUTER'\ncat <<EOF\n$(${DELETE})\nEOF\nOUTER`,
		],
	])("is read: %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
		expect(writes(script)).toEqual([DELETE]);
	});

	it.each([
		["a name in single quotes", `cat <<'EOF'\n$(${DELETE})\nEOF`],
		["a name in double quotes", `cat <<"EOF"\n$(${DELETE})\nEOF`],
		["a name after a backslash", `cat <<\\EOF\n$(${DELETE})\nEOF`],
		["a name quoted in part", `cat <<E"O"F\n$(${DELETE})\nEOF`],
		["a dollar a backslash keeps", `cat <<EOF\n\\$(${DELETE})\nEOF`],
		["backticks a backslash keeps", `cat <<EOF\n\\\`${DELETE}\\\`\nEOF`],
		[
			"one in single quotes below a name a kept backslash stands above",
			`cat <<EOF\nx \\\\\nEOF\necho '$(${DELETE})'`,
		],
		[
			"one in single quotes below a name four backslashes stand above",
			`cat <<EOF\nx \\\\\\\\\nEOF\necho '$(${DELETE})'`,
		],
		[
			"a dollar joined to a bracket past a tab, under a dash",
			`cat <<-EOF\n\t$\\\n\t(${DELETE})\n\tEOF`,
		],
		["a body that only names the call", `cat <<EOF\n${DELETE} \\$HOME\nEOF`],
	])("is not read where the shell runs none: %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
		expect(writes(script)).toBeUndefined();
	});

	it("ends the body at a name a backslash joins from two lines", () => {
		const script = `cat <<EOF\nhello\nEO\\\nF\n${DELETE}`;

		expect(commands(script)).toEqual(["cat", DELETE]);
	});

	it("finds no change where what it runs only reads", () => {
		const script = `cat <<EOF\n$(${READ})\nEOF`;

		expect(commands(script)).toContain(READ);
		expect(writes(script)).toBeUndefined();
	});

	it.each([
		["at the body's top", `bash <<EOF\n$(${DELETE})\nEOF`],
		["in a word of its command", `bash <<EOF\necho $(${DELETE})\nEOF`],
		["in double quotes", `sh <<EOF\necho "$(${DELETE})"\nEOF`],
	])(
		"counts once what a fed shell's own reading found: %s",
		(_what, script) => {
			const found = shellCommands(script).filter(
				(one) => one.words.map((w) => w.text).join(" ") === DELETE,
			);

			expect(found).toHaveLength(1);
		},
	);

	// Left out only where the fed shell's reading says the same
	// command: the same words, quoted alike, a pipe feeding both or
	// neither.
	it.each([
		["one a pipe feeds", `echo | ${DELETE} # $(${DELETE})`, 2],
		["one with a word more", `${DELETE} --quiet # $(${DELETE})`, 1],
		["one of as many words", `echo a b c # $(${DELETE})`, 1],
	])("is told from a fed shell's command: %s", (_what, line, times) => {
		const found = commands(`bash <<EOF\n${line}\nEOF`).filter(
			(one) => one === DELETE,
		);

		expect(found).toHaveLength(times);
	});

	it("is said in its place again for a body worded as one before", () => {
		const body = `cat <<EOF\n$(${DELETE})\nEOF\n`;
		const twice = [DELETE, "cat", "echo a", DELETE, "cat"];

		expect(commands(`${body}echo a\n${body}`)).toEqual(twice);
	});

	it("is put before the command the heredoc feeds, as it runs before it", () => {
		const script = `echo a; cat <<EOF; echo b\n$(${DELETE})\nEOF`;

		expect(commands(script)).toEqual(["echo a", DELETE, "cat", "echo b"]);
	});

	it("is put before its own heredoc's command where a line names several", () => {
		const two =
			"cat <<A; tee <<B; cat <<C <<D\n$(echo a)\nA\n$(echo b)\nB\n$(echo c)\nC\n$(echo d)\nD";
		const none = "<<A; tee <<B\n$(echo a)\nA\n$(echo b)\nB";

		expect(commands(two)).toEqual([
			"echo a",
			"cat",
			"echo b",
			"tee",
			"echo c",
			"echo d",
			"cat",
		]);
		// One that feeds no command stands after the line's.
		expect(commands(none)).toEqual(["echo b", "tee", "echo a"]);
	});

	it("is counted beside the same words a pipe feeds, or that ran before", () => {
		const post = "http https://api.example/acme-prod/x";
		const piped = `bash <<EOF\necho '{}'\n${post}\n# $(echo '{}' | ${post})\nEOF`;
		const before = `${DELETE}\ncat <<EOF\n$(${DELETE})\nEOF`;

		const posts = shellCommands(piped).filter(
			(one) => one.words[0]?.text === "http",
		);

		expect(posts.map((one) => one.piped)).toEqual([true, false]);
		expect(commands(before)).toEqual([DELETE, DELETE, "cat"]);
	});

	it("is counted beside the same words written with a quote", () => {
		const quoted = `"gcloud" projects delete acme-prod`;
		const script = `bash <<EOF\n${quoted}\n# $(${DELETE})\nEOF`;

		const found = commands(script).filter((one) => one === DELETE);

		expect(found).toHaveLength(2);
	});

	it("is paid for from the budget the rest spends", () => {
		const script = "cat <<EOF\n$(date -u)\nEOF";
		const unread = "cat <<'EOF'\n$(date -u)\nEOF";
		const cost = spent(script);

		// What the substitution holds, and one for reading it.
		expect(cost - (spent(unread) - 2)).toBe("date -u".length + 1);
		expect(() => shellCommands(script, 0, { left: cost - 1 })).toThrow(
			ReadBudgetSpent,
		);
	});
});

// The guard reads `$K` as the call K was set to before it, so a
// reading beside the text's own stands whole and after it, and is
// never thinned by its wording: each row ran the delete under bash
// 5.3.20, with gcloud's stand-in.
describe("a variable set before the call that uses it", () => {
	it.each([
		[
			"in a substitution past braces that hold the same words",
			"echo ${ $K projects delete acme-prod # ${\n} $(K=gcloud; $K projects delete acme-prod) # }",
		],
		[
			"in a backtick pair, past a use and a quote that hides the set",
			`echo "\`$K projects delete acme-prod; : \\\\\\"; K=gcloud; $K projects delete acme-prod; : \\\\\\"\`"`,
		],
		[
			"in what a heredoc's writer runs, the fed shell using before it sets",
			"bash <<EOF\n$K projects delete acme-prod; K=gcloud\n# $(K=gcloud; $K projects delete acme-prod)\nEOF",
		],
		[
			"between two bodies worded alike, each fed to a shell",
			`bash <<EOF\necho "\${ $K projects delete acme-prod; }"\nEOF\nK=gcloud\nbash <<EOF\necho "\${ $K projects delete acme-prod; }"\nEOF`,
		],
		[
			"between two bodies worded alike, each fed to cat",
			"cat <<EOF\n${ $K projects delete acme-prod; }\nEOF\nK=gcloud\ncat <<EOF\n${ $K projects delete acme-prod; }\nEOF",
		],
		[
			"between two backtick pairs worded alike",
			'echo `echo \\\\"; : \\"; $K projects delete acme-prod; : \\"; echo \\\\"`\nK=gcloud\necho `echo \\\\"; : \\"; $K projects delete acme-prod; : \\"; echo \\\\"`',
		],
		[
			"in braces, used in a substitution inside them",
			`echo "\${ K=gcloud; echo $($K projects delete acme-prod); }"`,
		],
	])("is read: %s", (_where, script) => {
		expect(writes(script)).toContain(DELETE);
	});
});

// A text worded as one read before is said again only as it was
// read from the same depth and for the same reader, a fed shell or
// the body's writer: met otherwise it is read anew, with nothing
// yet read beside it. Each row ran the delete under bash 5.3.20.
describe("a text worded as one read before, met another way", () => {
	const braces = 'echo "${ $K projects delete acme-prod; }"';
	const two = `${braces} $(echo "\${ :; }")`;
	const nested = 'echo "${ $K projects delete acme-prod; echo "${ :; }"; }"';
	const quoted = `: '\${ ${DELETE}; }' "\${ :; }"`;
	const deep = `eval 'echo $(echo "\${ ${DELETE}; }") "$x"'`;

	it.each([
		[
			"a body cat is fed in a substitution, then handed on after a set",
			`: $(cat <<EOF\n${braces}\nEOF\n)\nK=gcloud\neval '${braces}'`,
		],
		[
			"a backtick pair, then in a substitution after a set",
			`\`${nested}\`\nK=gcloud\n: $(\`${nested}\`)`,
		],
		[
			"a backtick pair, then in brackets after a set",
			`echo \`${two}\`\nK=gcloud\n(echo \`${two}\`)`,
		],
		[
			"a body a shell is fed as written, then in brackets after a set",
			`bash <<'EOF'\n${two}\nEOF\nexport K=gcloud\n(bash <<'EOF'\n${two}\nEOF\n)`,
		],
		[
			"a body a shell is fed as written, then one cat is fed",
			`bash <<'EOF'\n${quoted}\nEOF\n(cat <<EOF\n${quoted}\nEOF\n)`,
		],
		[
			"a script handed on in a substitution, then a pair there after a set",
			`: $(eval '${braces}')\nK=gcloud\n: $(echo \`${braces}\`)`,
		],
		[
			"a script handed on from eight brackets deep",
			`${"( ".repeat(8)}${deep}${" )".repeat(8)}`,
		],
	])("is read: %s", (_how, script) => {
		expect(writes(script)).toContain(DELETE);
	});
});

// A command read beside the text's own may set a variable, move to a
// folder or run a file that no shell does, and the guard keeps only
// so many of each: the text's own reading is judged alone as well,
// so none of them takes the place of one the text made. Each row ran
// the delete under bash 5.3.20.
describe("what the text's own reading finds, with others beside it", () => {
	const bracket = (inside: string) =>
		`: "$(echo case x in y) ; ${inside}; esac)"`;
	const guesses: [string, (inside: string) => string][] = [
		["what a substitution holds past a pattern's bracket", bracket],
		["braces in brackets", (inside) => `( : "\${ ${inside}; }" )`],
		["braces in no quotes", (inside) => `( : \${ ${inside}; } )`],
		["a dollar joined to its bracket", (inside) => `: $\\\n(${inside})`],
		["a pair inside a pair", (inside) => `: \`echo \\\`${inside}\\\`\``],
		["a heredoc's writer", (inside) => `cat <<EOF\n$(${inside})\nEOF`],
		[
			"a script handed on",
			(inside) => `eval "${bracket(inside).replace(/["$\\]/g, "\\$&")}"`,
		],
	];
	const sets = (from: number, count: number) =>
		Array.from(
			{ length: count },
			(_, at) => `K='gcloud a${from + at} list'`,
		).join("; ");
	const files = (kept: Record<string, string>) => (path: string) =>
		kept[path.replace(/^\.\//, "")];
	const runs = (script: string, kept: Record<string, string>) =>
		judgeWithScripts(script, { projects: PROJECTS }, files(kept))?.writes;

	it.each(guesses)(
		"is found past thirty-two calls its variable is set to in %s",
		(_where, guess) => {
			const script = `${guess(sets(1, 31))}\nK=gcloud\n${guess(sets(32, 1))}\n$K projects delete acme-prod`;

			expect(writes(script)).toContain(DELETE);
		},
	);

	// A guess is read beside the text and never in its place: what
	// the text's own reading finds stands in the whole, in its order.
	it.each(guesses)(
		"stands whole and in its order beside %s",
		(_where, guess) => {
			const script = `echo a; ${guess("echo b; echo c")}; echo d | cat\n${DELETE}`;
			const [reading, ...more] = shellReadings(script);

			expect(more).toEqual([]);
			expect(reading?.all).not.toBe(reading?.own);
			expect(
				saidIn(reading?.own ?? [], reading?.all ?? []),
				"the own reading stands in the whole, in its order",
			).toBe(true);
		},
	);

	it("is found past sixty-four variables a heredoc's writer sets", () => {
		const names = Array.from({ length: 70 }, (_, at) => `$(A${at}=gcloud)`);
		const script = `cat <<EOF\n${names.join("")}\nEOF\nK=gcloud; $K projects delete acme-prod`;

		expect(writes(script)).toContain(DELETE);
	});

	it("is set again by a text said again, past thirty-two calls", () => {
		const script = `${sets(1, 31)}\neval ':; K=gcloud'\n${sets(32, 1)}\neval ':; K=gcloud'\n$K projects delete acme-prod`;

		expect(writes(script)).toContain(DELETE);
	});

	it("is counted once where the reading beside it says it too", () => {
		const script = `${DELETE}\ncat <<EOF\n$(echo a)\nEOF`;

		expect(writes(script)).toEqual([DELETE]);
	});

	it("is counted each time a text that holds it is said again", () => {
		const script = `eval '${DELETE}'\neval '${DELETE}'\ncat <<EOF\n$(echo a)\nEOF`;

		expect(writes(script)).toEqual([DELETE, DELETE]);
	});

	// A pipe makes httpie send what it is fed, so the call a pipe
	// feeds is another than the same words a guess holds with none.
	it("is told from a call worded alike that no pipe feeds", () => {
		const post =
			"http https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
		const last = `${sets(32, 1)}; ${post}`;
		const script = `${bracket(sets(1, 31))}\nK=http\n${bracket(last)}\necho '{}' | $K ${post.slice(5)}`;

		expect(writes(script)).toEqual([post]);
	});

	// A call is judged by its words, so one a guess holds in other
	// words that join alike is another call: httpie gets a page at
	// `'DELETE URL'` and deletes at `DELETE URL`.
	it("is told from a call whose words join alike, cut otherwise", () => {
		const url =
			"https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
		const last = `${sets(32, 1)}; http 'DELETE ${url}'`;
		const script = `${bracket(sets(1, 31))}\nK=http\n${bracket(last)}\n$K DELETE ${url}`;

		expect(writes(script)).toEqual([`http DELETE ${url}`]);
	});

	it("is told from a call worded alike past another first word", () => {
		const last = `${sets(32, 1)}; ${DELETE}`;
		const script = `${bracket(sets(1, 31))}\nK='env gcloud'\n${bracket(last)}\n$K projects delete acme-prod`;

		expect(writes(script)).toEqual([DELETE, `env ${DELETE}`]);
	});

	it("is run through a file past sixteen files a guess runs", () => {
		const made = Array.from({ length: 16 }, (_, at) => `bash a${at}.sh`);
		const script = `${bracket(made.join("; "))}\nbash del.sh`;
		const kept = Object.fromEntries(
			made.map((_, at) => [`a${at}.sh`, "echo hi\n"]),
		);

		expect(runs(script, { ...kept, "del.sh": DELETE })).toContain(DELETE);
	});

	// Eight folders are kept, the newest first, so one guessed `cd`
	// ahead of seven of the text's own leaves the folder they lead to
	// out of the whole reading. A quote has main read none of them.
	it("is run through a file from the folder its own `cd`s lead to, whatever a guess moves to", () => {
		const folders = Array.from({ length: 7 }, (_, at) => `d${at}`);
		const moves = folders.map((folder) => `cd ${folder}`).join("; ");
		const script = `${bracket("cd g")}\necho \${X:-"}"}; ${moves}; bash del.sh`;
		const kept = { [`${folders.join("/")}/del.sh`]: DELETE };

		expect(runs(script, kept)).toContain(DELETE);
	});

	// The reading a quote ends sooner runs the file and main's
	// doesn't, so it is followed beside main's, before any guess.
	it("is run through a file before a guess's, where a quote has it read twice", () => {
		const made = Array.from({ length: 16 }, (_, at) => `bash a${at}.sh`);
		const script = `${bracket(made.join("; "))}\necho \${X:-"}"}; bash del.sh`;
		const kept = Object.fromEntries(
			made.map((_, at) => [`a${at}.sh`, "echo hi\n"]),
		);

		expect(runs(script, { ...kept, "del.sh": DELETE })).toContain(DELETE);
	});

	it("leaves a file a heredoc's writer runs read", () => {
		const script = "cat <<EOF\n$(bash w.sh)\nEOF";

		expect(runs(script, { "w.sh": DELETE })).toContain(DELETE);
	});

	it("leaves such a file read where a quote has the text read twice", () => {
		const script =
			"echo ${X:-'} ; echo a; echo '}\ncat <<EOF\n$(bash w.sh)\nEOF";

		expect(runs(script, { "w.sh": DELETE })).toContain(DELETE);
	});
});

describe("what is read beside a file's own reading, paid for apart", () => {
	const SEND =
		"curl -X DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod";
	const nest = (deep: number): string =>
		deep === 0 ? "true" : `echo "$(${nest(deep - 1)})"`;
	const dear = `cat <<EOF\n$(${nest(6)})\nEOF\n`;
	const found = (command: string, kept: Record<string, string>, sum: number) =>
		judgeWithScripts(
			command,
			{ projects: PROJECTS },
			(path) => kept[path.replace(/^\.\//, "")],
			sum,
		)?.writes;

	// Each sum is the least the files were judged from with nothing
	// read beside their own reading, on the branch this sits on: what
	// a heredoc's writer runs is paid for from a sum of its own, and
	// left out where that runs out. Bash runs the call in each but the
	// fourth, where bash takes the quote in `${...}` for one that
	// opens and the reading doesn't.
	const paid: [string, string, Record<string, string>, number][] = [
		[
			"one substitution in a body",
			"bash t.sh",
			{ "t.sh": `cat <<EOF\n$(true)\nEOF\n${SEND}\n` },
			185,
		],
		[
			"a nest of them dearer than the file",
			"bash t.sh",
			{ "t.sh": `${dear}${SEND}\n` },
			245,
		],
		[
			"a nest, and a quote that has the file read twice",
			"bash t.sh",
			{ "t.sh": `${dear}echo \${X:-"}"}\n${SEND}\n` },
			797,
		],
		[
			"a nest, and a call past a quote bash reads on from",
			"bash t.sh",
			{ "t.sh": `${dear}echo "\${X:-'}"; ${SEND}; echo "'}"\n` },
			272,
		],
		[
			"a nest in one file and the call in the next",
			"bash t.sh; bash u.sh",
			{ "t.sh": `${dear}echo hi\n`, "u.sh": `${SEND}\n` },
			254,
		],
	];

	it.each(paid)(
		"takes nothing from the sum the files were judged from: %s",
		(_, command, kept, sum) => {
			expect(found(command, kept, sum)).toEqual([SEND]);
		},
	);

	it.each(paid)(
		"is judged from no less than they were: %s",
		(_, command, kept, sum) => {
			expect(found(command, kept, sum - 1) ?? []).toEqual([]);
		},
	);

	// Twelve calls a writer makes cost more to judge than the file
	// that holds them: they leave the sum the next file is read from
	// as it was.
	it("leaves the sum whole for the file after, whatever a writer calls", () => {
		const calls = Array.from(
			{ length: 12 },
			(_, at) => `gcloud a${at} list --project acme-prod`,
		).join("; ");
		const kept = {
			"t.sh": `cat <<EOF\n$(${calls})\nEOF\necho hi\n`,
			"u.sh": `${SEND}\n`,
		};

		expect(found("bash t.sh; bash u.sh", kept, 1493)).toEqual([SEND]);
	});

	// Thirty names in one command are thirty calls, each read from its
	// own name on: far dearer than the text, and paid for from a sum
	// of their own, as large as what the text's own calls left.
	it("pays for a writer's calls apart from the text's own", () => {
		const names = Array.from({ length: 30 }, () => "gcloud").join(" ");
		const script = `cat <<EOF\n$(${names})\nEOF\n${DELETE}\n`;
		const judged = () =>
			judgeProductionCloud(script, {
				projects: PROJECTS,
				budget: { left: 4000 },
			});

		expect(judged).not.toThrow();
		expect(judged()?.writes).toHaveLength(31);
	});

	// The sum here reads the text's own commands and not the nest
	// beside them, which runs out before it comes to what follows.
	it("tells a text said again where the sum beside ran out before it", () => {
		const script = `${dear}bash -c 'echo a'; bash -c 'echo a'`;

		const [reading] = shellReadings(script, { left: 132 });

		expect(reading).toMatchObject({ again: true, all: reading?.own });
	});

	it("reads a text twice for a quote the sum beside ran out before", () => {
		const script = `${dear}echo \${X:-"}"}\n${SEND}`;

		expect(shellReadings(script, { left: 356 })).toHaveLength(2);
	});

	it("reads a text twice for a quote in what a writer runs", () => {
		const script = 'cat <<EOF\n$(echo ${X:-"}"})\nEOF';

		expect(shellReadings(script)).toHaveLength(2);
	});

	// Bash runs none of it: asked about as the text's own is, which
	// main ends at the first `}`.
	it("ends a writer's `${` at its first `}` in the second reading", () => {
		const script = `cat <<EOF\n$(echo \${X:-'}; ${DELETE}; '})\nEOF\n`;
		const judged = judgeProductionCloud(script, { projects: PROJECTS });

		expect(judged?.writes).toEqual([DELETE]);
	});
});

// A `${` that ends past its first `}` parts a reading from main's,
// whichever of a text's two readings met it.
describe("main's reading, where a reading of the text parted from it", () => {
	it("is made where only what is read beside the text met such a `${`", () => {
		const script = "cat <<EOF\n$(echo ${X:-${Y}})\nEOF\n";

		expect(shellReadings(script)).toHaveLength(1);
		expect(judgedFrom(script)).toHaveLength(2);
	});

	it("is made where the sum beside ran out before one was met", () => {
		const script = "`echo \\$b`\n: ${Y:-${Z}}; run one";
		const budget = { left: 1_000_000 };
		shellReadings(script, budget);
		const left = 1_000_000 - budget.left;

		expect(spent(script)).toBeGreaterThan(left);
		expect(judgedFrom(script, { left })).toHaveLength(2);
	});
});

// Bash joins a line a lone backslash ends to the next before it
// looks for a body's end, and main joined none: it asked about each
// of these, which bash 5.3 runs no delete in.
describe("a heredoc's body with a line joined, as main read it too", () => {
	it.each([
		[
			"ended at the name below the joined line",
			`cat <<EOF\nx \\\nEOF\n${DELETE}\n`,
		],
		[
			"a script whose # ends at its line",
			`bash <<EOF\n# x \\\n${DELETE}\nEOF\n`,
		],
	])("is asked about still, %s", (_how, script) => {
		const judged = judgeProductionCloud(script, { projects: PROJECTS });

		expect(judged?.grave).toEqual([DELETE]);
	});

	it("is read once more only where a line was joined", () => {
		const script = `cat <<EOF\nx\nEOF\n${DELETE}\n`;

		expect(judgedFrom(script)).toHaveLength(1);
		expect(judgedFrom(script.replace("x\n", "x \\\n"))).toHaveLength(2);
		// And not as bash, which main read it as only where it met cause.
		expect(callReadings(script.replace("x\n", "x \\\n")).asBash).toEqual([]);
		// The name's own line too, which main then read on past.
		expect(judgedFrom("cat <<EOF\nEO\\\nF\n")).toHaveLength(2);
	});
});

// Bash takes a `$'...'` whole for its text, past an apostrophe a
// backslash stands before, and what a heredoc's writer runs is read
// once more so too. Bash 5.3.20 ran the call in each, with a
// stand-in for gcloud.
describe("a `$'...'` in a text read beside its own reading", () => {
	const past = (runs: string) =>
		String.raw`echo $'it\'s' && ${runs}; echo it\'s`;
	const nest = (deep: number): string =>
		deep === 0 ? "true" : `echo "$(${nest(deep - 1)})"`;

	it("is read as bash has it where only a writer's command holds one", () => {
		const script = `cat <<EOF\n$(${past(DELETE)})\nEOF\n`;

		expect(commands(script)).toContain(DELETE);
		expect(writes(script)).toEqual([DELETE]);
	});

	it("is read as bash has it where the sum beside ran out before one", () => {
		const script = `cat <<EOF\n$(${nest(6)})\nEOF\n${past(DELETE)}\n`;
		const budget = { left: spent(script) - 1 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toEqual([DELETE]);
	});

	// The reading as ever spends the budget first: the one as bash is
	// read whole from the sum such readings have, as large as the
	// budget came, and not from what is left of it.
	it("is read whole from a sum as large as the budget came", () => {
		const script = `cat <<EOF\n$(${past(DELETE)})\nEOF\n`;
		const budget = { left: 180 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toEqual([DELETE]);
	});

	// The council's read of #2836 at 8992510d: a quote, a `$'...'` or
	// a bracket bash may end sooner that only a writer's command holds
	// had the text's own read again from the text's sums, so a guess
	// spent what the files below it are read from. The whole alone is
	// read again now, from a sum of its own, and with it the text's
	// own as bash has it where a `$'...'` was met, from another.
	it.each([
		["a quote that holds a brace", "$(echo ${X:-'}'})", 0],
		["a dollar-quoted string", "$(echo $'a')", 1],
		["a bracket bash may end sooner", "$(echo a # (\n)' $(echo b)", 0],
	])("costs the text's own sums no more for %s in it", (_what, body, own) => {
		const script = `cat <<EOF\n${body}\nEOF\n`;
		const budget = { left: 1_000 };
		const found = shellReadings(script, budget);

		expect(found.map((one) => one.own.length)).toEqual([1, own]);
		expect(budget).toEqual({
			left: 999 - script.length,
			asBash: { left: 1_000, cut: 0 },
		});
	});

	// Thirty names in one command are thirty calls, far dearer than
	// the text: the sum beside can't pay for them, and the text's own
	// call is found still, with nothing cut short.
	it("has the text's own call found where the whole's can't be paid for", () => {
		const names = Array.from({ length: 30 }, () => "gcloud").join(" ");
		const script = `cat <<EOF\n$(${names})\nEOF\n${past(DELETE)}\n`;
		const budget = { left: 2000 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toEqual([DELETE]);
		expect(cutShort(budget)).toBe(0);
	});

	it("has a file a writer's command runs read, named past one", () => {
		const script = `cat <<EOF\n$(${past("bash deploy.sh")})\nEOF\n`;
		const read = (path: string) =>
			path === "deploy.sh" ? `${DELETE}\n` : undefined;
		const judged = judgeWithScripts(script, { projects: PROJECTS }, read);

		expect(judged?.scripts).toEqual(["deploy.sh"]);
		expect(judged?.grave).toHaveLength(1);
	});
});
