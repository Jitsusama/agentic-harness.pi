import { describe, expect, it } from "vitest";
import {
	ReadBudgetSpent,
	type ShellReading,
	shellCommands,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import {
	callReadings,
	readingAsMain,
	shellAsMain,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

/** What reading `script` leaves of a budget of `left`. */
function spent(script: string, left = 1_000_000): number {
	const budget = { left };
	shellCommands(script, 0, budget);
	return left - budget.left;
}

/** Each reading of `script`: the commands it runs, each as its words. */
const readings = (script: string) =>
	shellReadings(script).map((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) => readings(script).flat();

/** The commands `script` ran as the gate first read it, each as its words. */
const asMain = (script: string) =>
	shellAsMain(script).map((one) => one.words.map((w) => w.text).join(" "));

describe("a text as the gate first read it", () => {
	it("runs no trap's words", () => {
		expect(asMain("trap 'bash t.sh' EXIT; bash b.sh")).toEqual([
			"trap bash t.sh EXIT",
			"bash b.sh",
		]);
	});

	it("runs nothing inside `${`", () => {
		expect(asMain(": ${A:-$(bash in.sh)}; bash b.sh")).toEqual([
			": ${A:-$(bash in.sh)}",
			"bash b.sh",
		]);
	});

	it("reads a `$'...'` as a `$` before a quote, with no backslash", () => {
		expect(asMain("echo $'a' b")).toEqual(["echo $a b"]);
	});

	it("ends `${` at the first `}`, a quote's own too", () => {
		expect(asMain(": ${A:-'}'}\nbash b.sh\n: '\n")).toEqual([
			": ${A:-'}}\nbash b.sh\n: ",
		]);
	});

	it("takes a `${` nothing closes to the text's end", () => {
		expect(asMain(": ${A\nbash b.sh")).toEqual([": ${A\nbash b.sh"]);
	});

	it("ends a command at a process substitution and in a pattern's list", () => {
		expect(asMain("curl -o >(cat) u; ls @(a) b")).toEqual([
			"curl -o",
			"cat",
			"u",
			"ls @(a",
			"b",
		]);
	});

	it("names a heredoc by one pair of quotes or none, and no further", () => {
		expect(asMain('cat <<E"O"F\nbash a.sh\nE\nbash b.sh\nEOF\n')).toEqual([
			"cat OF",
			"bash b.sh",
			"EOF",
		]);
		expect(asMain("bash <<\\EOF\nbash a.sh\nEOF\nbash b.sh\n")).toEqual([
			"bash",
			"bash a.sh",
			"EOF",
			"bash b.sh",
		]);
		expect(asMain("bash <<- 'EOF'\n\tbash a.sh\n\tEOF\nbash b.sh\n")).toEqual([
			"bash",
			"bash a.sh",
			"bash b.sh",
		]);
	});

	it("reads a heredoc a shell is fed once, as written", () => {
		const script = "bash <<EOF\n: \\\\'; bash x.sh; : '\nEOF\nbash b.sh\n";

		expect(asMain(script)).toEqual([
			"bash",
			": \\; bash x.sh; : ",
			"bash b.sh",
		]);
		expect(commands(script)).toContain("bash x.sh");
	});
});

// ACZWX5's probe: main ended a `${` at its first `}` and asked about
// a call it read past it, in 215 scripts of a million.
/** The readings as ever a command's calls are judged from, main's last. */
function judgedFrom(script: string): ShellReading[] {
	const { asEver, asMain } = callReadings(script);
	return asMain === undefined ? asEver : [...asEver, asMain];
}

describe("the readings a command's calls are judged from", () => {
	const PAST = "${ `${x}`run one";

	it("holds main's reading too where a `${` ends past its first `}`", () => {
		expect(commands(PAST)).not.toContain("run one");
		expect(judgedFrom(PAST)).toEqual([
			...shellReadings(PAST),
			readingAsMain(PAST),
		]);
		expect(asMain(PAST)).toContain("run one");
	});

	it("holds main's reading after both where a quote tears a `${`", () => {
		const script = "X=${X:-'}'}; run one";

		expect(judgedFrom(script)).toEqual([
			...shellReadings(script),
			readingAsMain(script),
		]);
		expect(judgedFrom(script)).toHaveLength(3);
	});

	it("holds no more where each `${` ends at its first `}`", () => {
		const script = "echo ${A:-b} ${C}; run one";

		expect(judgedFrom(script)).toEqual(shellReadings(script));
	});

	it.each([
		["by another name of its length", "cat <<\\EOF\nrun one\nEOF\n"],
		["by its name, at another length", "cat <<EOF''\nrun one\nEOF\n"],
	])("holds main's reading too where a heredoc is named %s", (_how, script) => {
		expect(judgedFrom(script)).toEqual([
			...shellReadings(script),
			readingAsMain(script),
		]);
	});

	it("holds no more where a heredoc is named as main named it", () => {
		const script = "cat <<EOF\nrun one\nEOF\n";

		expect(judgedFrom(script)).toEqual(shellReadings(script));
	});

	it("pays for main's reading from a sum of its own, as large", () => {
		const left = { left: 1_000_000 };
		callReadings(PAST, left);
		const alone = { left: 1_000_000 };
		shellReadings(PAST, alone);
		const main = { left: 1_000_000 };
		shellAsMain(PAST, main);

		expect(left.left).toBe(alone.left);
		expect(main.left).toBeLessThan(left.left);
		// Main's own sum can't buy its reading, though this one's could.
		const cost = 1_000_000 - alone.left;
		expect(() => callReadings(PAST, { left: cost })).toThrow(ReadBudgetSpent);
		expect(shellReadings(PAST, { left: cost })).toHaveLength(1);
	});
});

// ACZWX5's probe: bash 5.3 runs the first of these; main asked about
// each, reading on from the first `}` or under the name it took.
describe("a call only main's reading finds", () => {
	const DELETE = "gcloud projects delete acme-prod";

	it.each([
		[DELETE, `\${ \`\${ }\`${DELETE}\n}`],
		[
			`echo \${V:-\${ echo a; } ${DELETE}`,
			`echo \${V:-\${ echo a; } ${DELETE}; }}`,
		],
		[`< ${DELETE}: in x"`, `\\<<<"\${X:-"${DELETE}: in x\\""`],
	])("is asked about still, as %s", (found, command) => {
		const judged = judgeProductionCloud(command, {
			projects: [{ id: "acme-prod", number: "111122223333" }],
		});

		expect(judged?.grave).toEqual([found]);
	});
});

describe("what a trap runs", () => {
	it.each([
		["trap 'gcloud projects delete x' EXIT", "gcloud projects delete x"],
		["trap -- 'gcloud projects delete x' EXIT INT", "gcloud projects delete x"],
		["trap cleanup EXIT", "cleanup"],
	])("is read as a command: `%s`", (script, ran) => {
		expect(commands(script)).toContain(ran);
	});

	it.each([
		"if up; then trap 'bash t.sh' EXIT; fi",
		"if up; then :; else trap 'bash t.sh' EXIT; fi",
		"while up; do trap 'bash t.sh' INT; done",
		"{ trap 'bash t.sh' EXIT; }",
	])("is read behind a word of the shell's own: `%s`", (script) => {
		expect(commands(script)).toContain("bash t.sh");
	});

	it.each(["grep -n trap ./deploy.sh", "git log -S trap -- scripts/deploy.sh"])(
		"is nothing where `trap` is a word handed to a command: `%s`",
		(script) => {
			expect(commands(script)).toEqual([script]);
		},
	);

	it.each([
		"function arm { trap 'bash t.sh' EXIT; }",
		"{ echo trap 'bash t.sh'; }",
	])(
		"isn't read where a word that isn't the shell's own stands before it: `%s`",
		(script) => {
			expect(commands(script)).not.toContain("bash t.sh");
		},
	);

	it.each(["trap - EXIT", "trap -p", "trap '' INT", "trap"])(
		"is nothing where the trap sets none: `%s`",
		(script) => {
			expect(commands(script)).toHaveLength(1);
		},
	);

	it("is looked for without reading the words before each again", () => {
		// Read again for each `trap`, thirty thousand braces before as
		// many held a command half a minute.
		const from = performance.now();

		shellReadings(`${"{ ".repeat(30_000)}${"trap ".repeat(30_000)}`);

		expect(performance.now() - from).toBeLessThan(4000);
	});
});

describe("a reader's budget", () => {
	it("is spent by a script's length, and again by each script within it", () => {
		const plain = spent("gcloud compute instances list");
		const nested = spent("sh -c 'gcloud compute instances list'");

		expect(plain).toBeGreaterThanOrEqual(
			"gcloud compute instances list".length,
		);
		expect(nested).toBeGreaterThan(plain * 2);
	});

	it("is spent far faster by scripts chosen to nest than by their length", () => {
		const script = `${"eval ".repeat(12)}x`;

		expect(spent(script)).toBeGreaterThan(script.length * 20);
	});

	it("stops the reader once it is spent", () => {
		expect(() =>
			shellCommands(`${"eval ".repeat(200)}x`, 0, { left: 100_000 }),
		).toThrow(ReadBudgetSpent);
		expect(() =>
			shellCommands(`${"sh ".repeat(2000)}-c x`, 0, { left: 100_000 }),
		).toThrow(ReadBudgetSpent);
	});

	it("reads the same commands as a reader with none, where it is enough", () => {
		const script = "sudo sh -c 'eval gcloud projects list' | cat";

		expect(shellCommands(script, 0, { left: 10_000 })).toEqual(
			shellCommands(script),
		);
	});
});

describe("a heredoc a shell is fed", () => {
	it("is read as the shell that feeds it leaves it, a backslash taken off", () => {
		const body = "echo \\$(gcloud projects delete x) \\\\ \\`helm ls\\` a\\\nb";

		const read = commands(`bash <<EOF\n${body}\nEOF`);

		expect(read).toContain("gcloud projects delete x");
		expect(read).toContain("helm ls");
		expect(read.at(-1)).toMatch(/ ab$/);
	});

	it("is read as written where its name is quoted", () => {
		const body = "echo \\$(gcloud projects delete x)";

		expect(commands(`bash <<'EOF'\n${body}\nEOF`)).not.toContain(
			"gcloud projects delete x",
		);
	});
});

describe("a heredoc a shell is fed, where a backslash keeps a backslash", () => {
	// The round on the unescaping: the shell that feeds it runs this
	// substitution itself, and reading the body unescaped alone lost it.
	it.each([
		["a substitution", "echo \\\\$(gcloud projects delete x)"],
		["backticks", "echo \\\\`gcloud projects delete x`"],
	])("is read as written too, for %s the feeding shell runs", (_what, body) => {
		expect(commands(`bash <<EOF\n${body}\nEOF`)).toContain(
			"gcloud projects delete x",
		);
	});
});

describe("a parameter in braces", () => {
	it.each([
		["a brace in quotes", "BODY=${BODY:-'{}'}\n"],
		["a brace in double quotes", 'BODY=${BODY:-"}"}\n'],
		["another inside it and a # after", "n=${a:-${b} #x}; "],
		["a brace a backslash keeps", "n=${a%\\} #}; "],
		// The round after: a quote that closes nothing is no quote.
		["a quote a dollar opens", "safe=${1//$'\\''/}\n"],
		["a brace in a quote a dollar opens", "safe=${1//$'}\\''/}\n"],
		["an apostrophe nothing closes", "cd ${DIR:?DIR isn't set}\n"],
		["a double quote nothing closes", 'cd ${DIR:?12" wide}\n'],
	])("ends at its own brace, past %s", (_what, sets) => {
		expect(commands(`${sets}gcloud projects delete x`)).toContain(
			"gcloud projects delete x",
		);
	});

	it("has what stands between two apostrophes read as commands too", () => {
		const body =
			"cd ${A:?isn't set}\ngcloud projects delete x\ncd ${B:?can't be}\n";

		expect(commands(`bash <<EOF\n${body}EOF`)).toContain(
			"gcloud projects delete x",
		);
	});

	// The round after: a quote there is a character in double quotes
	// and in a heredoc's body, so the script is read both ways.
	it.each([
		[
			"a heredoc a shell is fed",
			"bash <<EOF\nkubectl -n ${NS:?NS isn't set} delete deployment web\nkubectl -n ${NS:?NS isn't set} get pods\nEOF",
			"kubectl -n ${NS:?NS isn't set} delete deployment web",
		],
		[
			"a string a far shell is given",
			`ssh bastion "cd \${APP:?APP isn't set} && kubectl get pods -o jsonpath='{.items[0].name}' && gcloud projects delete x"`,
			"gcloud projects delete x",
		],
	])(
		"has the call past an apostrophe in one read, in %s",
		(_what, script, call) => {
			expect(commands(script)).toContain(call);
		},
	);

	it("reads a script both ways where a quote alone holds one open, each whole and in its own order", () => {
		const script =
			"run zero\nrun zero\necho ${A:?isn't set}; run zero; echo 'two'\n";

		expect(readings(script)).toEqual([
			["run zero", "run zero", "echo ${A:?isn't set}; run zero; echo 'two'\n"],
			["run zero", "run zero", "echo ${A:?isn't set}", "run zero", "echo two"],
		]);
	});

	// The round after: a second reading that began inside the first
	// took the folders and the variables the first had left.
	it("reads the whole both ways where a quote holds one open in a script inside it", () => {
		const body = "cd ${A:?isn't set}\nrun one\ncd ${B:?isn't set}";

		expect(readings(`cd infra\nbash <<EOF\n${body}\nEOF`)).toEqual([
			["cd infra", "bash", body],
			[
				"cd infra",
				"bash",
				"cd ${A:?isn't set}",
				"run one",
				"cd ${B:?isn't set}",
			],
		]);
	});

	// The round after that: nothing held these three.
	it("reads a script both ways where a parameter no quote holds open follows one a quote does", () => {
		const script =
			"echo ${A:?isn't set}; run one; echo ${B:?can't be}; echo ${C}";

		expect(readings(script)).toHaveLength(2);
		expect(readings(script)[1]).toContain("run one");
	});

	it("spends a budget once for each of two readings", () => {
		const script = "X=${X:-'}'}; run one";
		const budget = { left: 1_000_000 };
		shellReadings(script, budget);

		expect(1_000_000 - budget.left).toBe(2 * spent(script));
	});

	it("stops the second reading once its budget is spent", () => {
		const script = `${"eval ".repeat(12)}x; X=\${X:-'}'}`;
		const half = Math.floor(spent(script) / 2);

		expect(() => shellReadings(script, { left: spent(script) + half })).toThrow(
			ReadBudgetSpent,
		);
		expect(shellReadings(script, { left: 2 * spent(script) })).toHaveLength(2);
	});

	it("reads a script once where no quote holds one open", () => {
		expect(readings("BODY=${BODY:-{}}\ncd ${DIR:?DIR isn't set}\n")).toEqual([
			["BODY=${BODY:-{}}", "cd ${DIR:?DIR isn't set}"],
		]);
	});

	// The round after: no case read a quote there in a script inside
	// another, where it is read as the script around it is.
	it.each([
		["a heredoc as written", "bash <<'EOF'\nBODY=${BODY:-'{}'}\nrun one\nEOF"],
		["a shell's own string", "bash -c 'BODY=${BODY:-\"}\"}; run one'"],
		["brackets", "( BODY=${BODY:-'{}'}; run one )"],
		["a substitution", "OUT=$(BODY=${BODY:-'{}'}; run one)"],
	])("has a quote in one read as a quote in %s", (_what, script) => {
		expect(readings(script)[0]).toContain("run one");
	});

	it.each([
		": ${X:=$(gcloud projects delete x)}",
		": ${X:-`gcloud projects delete x`}",
	])("has the commands its default runs read: %s", (script) => {
		expect(commands(script)).toContain("gcloud projects delete x");
	});

	it("keeps a substitution a backslash holds unread, and runs to the end unclosed", () => {
		expect(commands(": ${X:-\\$(gcloud a)} ${Y; gcloud b")).toEqual([
			": ${X:-\\$(gcloud a)} ${Y; gcloud b",
		]);
	});
});

describe("a `$name` a quote or a backslash ends", () => {
	it("is handed on in braces before a letter, which isn't the name's", () => {
		expect(
			commands(`echo "$name""s" $a"b" $a'b' $a\\b "$a"b $a$'b' $a$"b"`),
		).toEqual([
			"echo ${name}s ${a}b ${a}b ${a}b ${a}b ${a}\\$b ${a}\\$b",
			"echo ${name}s ${a}b ${a}b ${a}b ${a}b ${a}b ${a}b",
		]);
	});

	it("is handed on in braces past a line a backslash joins", () => {
		expect(commands(`echo "$a"\\\nb "$a"\\\n\\\nb`)).toEqual([
			"echo ${a}b ${a}b",
		]);
	});

	// A `$` a quote or a backslash keeps fills nothing in.
	it("is left as written where its `$` is kept as written", () => {
		expect(
			commands(`echo '$a'"b" "\\$a"b \\$a'b' "$a \\$b"c '$a'\\b $a-'b'`),
		).toEqual(["echo $ab $ab $ab $a $bc $ab $a-b"]);
	});

	it("is the word's own, and no letters of the word after it", () => {
		expect(commands(`echo a$b cd'e' "$f" g'h'`)).toEqual([
			"echo a$b cde $f gh",
		]);
	});

	it("is ended once, however many quotes follow", () => {
		const long = commands(`echo $a${"'b'".repeat(60000)}`);

		expect(long[0]?.slice(0, 12)).toBe("echo ${a}bbb");
	});

	it("is handed on as written where no letter follows, or a line goes on", () => {
		expect(commands(`echo "$a" "$a"/b "$a"-b $a\\\nb "a$"b`)).toEqual([
			"echo $a $a/b $a-b $ab a$b",
		]);
	});
});

describe("a heredoc's name", () => {
	it("ends the body past its tabs where a dash says so", () => {
		const script = "cat <<-EOF\n\trm x\n\tEOF\ngcloud projects delete x";

		expect(commands(script)).toEqual(["cat", "gcloud projects delete x"]);
		expect(commands(script.replace("<<-", "<<"))).toEqual(["cat"]);
	});

	it.each([
		["bare", "EOF", "EOF"],
		["in single quotes", "'EOF'", "EOF"],
		["in double quotes", '"EOF"', "EOF"],
		["after a backslash", "\\EOF", "EOF"],
		["around a backslash", "E\\OF", "EOF"],
		["quoted in part", 'E"O"F', "EOF"],
		["quoted in part, the other way", "E'O'F", "EOF"],
		["with a space its quotes hold", "'E F'", "E F"],
	])("ends the body where it stands alone, written %s", (_how, named, ends) => {
		const script = `cat <<${named}\nrm x\n${ends}\ngcloud projects delete x`;

		expect(commands(script)).toEqual(["cat", "gcloud projects delete x"]);
	});
});

// bash 5.3: `echo -o x<(true) -X DELETE` prints `-o x/dev/fd/62 -X
// DELETE`, one command's words, and `echo hi > >(cat) there` prints
// `hi there`.
describe("a process substitution in a command's words", () => {
	it("leaves the command going on past it, and runs its inside", () => {
		expect(commands("curl -o >(cat) -X DELETE u")).toEqual([
			"cat",
			"curl -o $(…) -X DELETE u",
		]);
		expect(commands("diff <(a b) <(c d) e")).toEqual([
			"a b",
			"c d",
			"diff $(…) $(…) e",
		]);
	});

	it("stays in the word it stands in", () => {
		expect(commands("curl -d @<(jq . f) u")).toEqual([
			"jq . f",
			"curl -d @$(…) u",
		]);
		expect(commands("curl -ox<(true)y u")).toEqual(["true", "curl -ox$(…)y u"]);
	});

	it("names a redirection's file, which is no word of the command", () => {
		expect(commands("curl u > >(tee log) -X DELETE")).toEqual([
			"tee log",
			"curl u -X DELETE",
		]);
		expect(commands("while read x; do a; done < <(b c)")).toContain("b c");
	});

	it("is none inside double quotes", () => {
		expect(commands('echo "a <(b) c"')).toEqual(["echo a <(b) c"]);
	});

	it("leaves a heredoc and a plain redirection as they were", () => {
		expect(commands("cat <<EOF\nx\nEOF\na < b > c")).toEqual(["cat", "a"]);
	});

	it.each([
		"curl -o >(cat) -X DELETE https://cloudresourcemanager.googleapis.com/v3/projects/acme-prod",
		"curl -d @<(echo '{}') https://cloudresourcemanager.googleapis.com/v3/projects/acme-prod:setIamPolicy",
		"curl -s > >(cat) -X DELETE https://cloudresourcemanager.googleapis.com/v3/projects/acme-prod",
		"gcloud --access-token-file=<(echo t) projects delete acme-prod",
	])("hides no change behind it: %s", (command) => {
		const judged = judgeProductionCloud(command, {
			projects: [{ id: "acme-prod", number: "111122223333" }],
		});

		expect(judged?.projects).toEqual(["acme-prod"]);
		expect(judged?.grave).toHaveLength(1);
	});
});

// bash 5.3 with `shopt -s extglob` on a line before: `echo -H @(x)
// a+(b) -X DELETE` prints those five words. Without it the line is
// refused whole, but for `!(true)`, which runs `true`.
describe("a pattern's list in a word", () => {
	it("stays in its word, runs none of its words, and the command goes on", () => {
		expect(
			commands("shopt -s extglob\ncurl -H @(x|y) a+(b) -X DELETE u"),
		).toEqual(["shopt -s extglob", "curl -H @(x|y) a+(b) -X DELETE u"]);
	});

	it("runs what a `$( )` or a `<( )` inside it runs", () => {
		expect(commands("ls @(a|$(b c)|<(d e)) f")).toEqual([
			"b c",
			"d e",
			"ls @(a|$(b c)|<(d e)) f",
		]);
	});

	it.each(["?", "*", "+", "@", "!"])("is one after a `%s`", (mark) => {
		expect(commands(`ls ${mark}(a) b`)).toContain(`ls ${mark}(a) b`);
	});

	it("runs what a `!(` holds, as bash does where it takes no such list", () => {
		expect(commands("!(gcloud projects delete x)")).toContain(
			"gcloud projects delete x",
		);
	});

	it("is none after any other letter, nor where no word stands before", () => {
		expect(commands("f() { a; }; (b c) d")).toEqual([
			"f(",
			"{ a",
			"}",
			"b c",
			"d",
		]);
	});

	it("hides no change behind it", () => {
		const judged = judgeProductionCloud(
			"shopt -s extglob\ncurl -H @(x) -X DELETE https://cloudresourcemanager.googleapis.com/v3/projects/acme-prod",
			{ projects: [{ id: "acme-prod", number: "111122223333" }] },
		);

		expect(judged?.projects).toEqual(["acme-prod"]);
		expect(judged?.grave).toContain(
			"curl -H @(x) -X DELETE https://cloudresourcemanager.googleapis.com/v3/projects/acme-prod",
		);
	});
});
