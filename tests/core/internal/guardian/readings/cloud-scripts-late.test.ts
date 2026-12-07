import { describe, expect, it } from "vitest";
import { scriptsRun } from "../../../../../lib/core/internal/guardian/cloud-script-steps.ts";
import { judgeWithScripts } from "../../../../../lib/core/internal/guardian/cloud-scripts.ts";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import type { CloudJudgement } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Main made two readings of a text: as ever, and as bash where a
// guess met a dollar-quoted string. The readings made here since (a
// bracket ended where bash may end it sooner, the lines below a name
// bash may read otherwise) were judged with main's, and what one of
// them ran for sure took a place among the sixteen files a command
// may run from a file main read later, or as a guess: main asked,
// and nothing was said. Each of the four commands was found by a
// fuzz of commands and files against main, which asks about each.
// They are now judged apart, after main's two, so they only add.

// A made-up production project, as the person's settings would name one.
const PROD: CloudJudgement = {
	projects: [{ id: "acme-prod", number: "111122223333" }],
};

const DELETE = "gcloud projects delete acme-prod";

/** `count` runs on one line, of files named by `letter`. */
const many = (count: number, letter: string) =>
	Array.from({ length: count }, (_, at) => `bash ${letter}${at}.sh`).join("; ");

/** A quoted word holding `runs`, which only a guess reads as commands. */
const guess = (runs: string) => `: "$(echo case x in y) ; ${runs}; esac)"`;

/** A bracket bash ends a line sooner than is read here, at a comment's. */
const SOON = 'echo "$(echo a # (\n)"';

/** Braces bash may hold on past, where main held them to the brace. */
const BRACED = `echo "\${ (echo case x); }"`;

/** A `${ command; }` a guess holds on past its brace, by a `case`. */
const HELD = `echo "\${ (echo case x); } it's"`;

const FILES: Record<string, string> = {
	"x.sh": "echo hi\n",
	"del.sh": `${DELETE}\n`,
};

/** What `command` is found to do, and which files were read for it. */
const judged = (command: string, over: Record<string, string> = {}) => {
	const files = { ...FILES, ...over };
	const read: string[] = [];
	const found = judgeWithScripts(command, PROD, (path) => {
		read.push(path);
		return (
			files[path] ?? (/^[ab]\d+\.sh$/.test(path) ? "echo hi\n" : undefined)
		);
	});
	return { grave: found?.grave, read };
};

describe("a file only a reading main never made runs for sure", () => {
	// The reading that ends the bracket sooner reads the quoted word
	// past it as a command's own, and so runs its fifteen files for
	// sure: with the first reading's one they were sixteen, and the
	// file the guess in the guess runs had no place left.
	it("takes no place from one a guess of main's runs", () => {
		const inner = guess("bash f2.sh; K=2");
		const command = `${SOON}; ${guess(`${inner}; ${many(15, "a")}`)}\n`;
		const over = { "f2.sh": "bash $'del.sh'\n" };

		expect(judged(command, over).grave).toEqual([DELETE]);
	});

	// The file the delete's is run from is a guess to main; ended
	// sooner, it and the next are run for sure, and the sixteen runs
	// below the next one's name then took each place of a guess's.
	it("takes no place from one a guess in a file of main's runs", () => {
		const command = `${SOON}; ${guess("K=1; bash f3.sh; : $(bash f0.sh)")}\n`;
		const below = `true; ${guess(`${many(16, "b")}; bash f2.sh`)}`;
		const over = {
			"f3.sh": `${guess('bash $"del.sh"')}\necho a\n`,
			"f0.sh": `echo $'a'\nK=2\ncat <<\`a\`\nbody\n${below}\nbody\n`,
		};

		expect(judged(command, over).grave).toEqual([DELETE]);
	});

	// Here the bracket is in a body a shell is fed, and the sixteen
	// runs stand in a guess before the delete's own.
	it("takes no place from one main's lines below a name run", () => {
		const body = `echo $'it\\'s'; ${SOON}`;
		const below = "cat <<$[1]\n$(bash del.sh)\necho a; echo $'it\\'s'\nbody";
		const runs = guess(`K=2; ${many(16, "a")}; ${below}`);
		const command = `true; bash <<EOF\n${body}\nEOF; ${runs}\n`;

		expect(judged(command).grave).toEqual([DELETE]);
	});

	// The heredoc's body is a guess as ever and sure as bash, where the
	// file it runs is one of sixteen and the delete has no place: main
	// asked by the guess. A guess whose steps only a reading judged
	// elsewhere takes was not counted as left out, so no judgement
	// with the guesses was made. Bash 5.3.20 ran the delete once.
	it("has a guess judged that only a reading judged elsewhere takes too", () => {
		const fed = "bash <<`a`\necho $'it\\'s'\n$(bash f2.sh)\n`a`\n";
		const command = `${fed}${many(15, "a")}\n`;

		expect(judged(command, { "f2.sh": "$(bash del.sh)" }).grave).toEqual([
			DELETE,
		]);
	});

	// Main read each file twice for this, as ever and as bash: the
	// guess stays where it stood, and nothing is judged once more.
	it("has such a guess judged in its place, as often as main judged it", () => {
		const fed = "bash <<`a`\necho $'it\\'s'\n$(bash f2.sh)\n`a`\n";

		expect(judged(fed, { "f2.sh": "$(bash del.sh)" }).read).toEqual([
			"f2.sh",
			"del.sh",
			"f2.sh",
			"del.sh",
		]);
	});

	it.each([
		["no such reading is made", "bash x.sh\n"],
		["such a one runs no file", "bash x.sh; cat <<$(x)\nbody\n$(x)\necho hi\n"],
		["such a one runs only what main's ran", `bash x.sh; ${SOON}\n`],
	])("has nothing judged once more where %s", (_what, command) => {
		expect(judged(command).read).toEqual(["x.sh"]);
	});
});

// A `${ command; }` is held on past its brace where a `case` in it
// may keep it open, and a bracket around it then as far: farther
// than main held either. Main asked about each row.
describe("a bracket held farther than main held it", () => {
	// Held to the text's end, the guess ran the fifteen files below
	// it, and they took the places of a guess's before the file the
	// body's own line runs, whose heredoc runs the delete's.
	it("takes no place from what main's guess ran", () => {
		const lines = `${guess(`${HELD}; ${HELD}`)}\n$(bash f1.sh)\n${many(15, "a")}`;
		const command = `cat <<$[1]\n${lines}\n$[1]\n`;
		const over = { "f1.sh": "bash <<$(x)\n$(bash del.sh)\n$(x)\n" };

		expect(judged(command, over).grave).toEqual([DELETE]);
	});

	// Here only the guess meets a dollar-quoted string, so the whole
	// is read once more as bash has it, which names the file: that
	// whole held the braces as far, and its fifteen took the places.
	it("takes no place from what main's guess ran as bash", () => {
		const runs = guess(`${HELD}; ${HELD}; bash $'f1.sh'`);
		const command = `cat <<$[1]\n${runs}\n${many(15, "a")}\n$[1]\n`;
		const over = { "f1.sh": "bash <<$(x)\n$(bash del.sh)\n$(x)\n" };

		expect(judged(command, over).grave).toEqual([DELETE]);
	});

	// Bash 5.3.20 ran the delete, in the body all below the name is,
	// and main said nothing: the sixteen files its guess runs took
	// each place. Held farther, the bracket's quote holds the sixteen;
	// the lines below the name run them too, and stayed before that
	// reading where one judged with it took their steps.
	it("is judged before the lines below a name, which run what main's guess ran", () => {
		const held = `echo "$(echo \${ echo case x; } ) it's"`;
		const body = `${held}; ${guess(many(16, "a"))}\n$(bash del.sh)`;

		expect(judged(`cat <<\`a\`\n${body}\n`).grave).toEqual([DELETE]);
	});

	// Main said nothing of these, and bash 5.3.20 ran nothing: what
	// is held past the brace is a guess, followed as it was, as bash
	// and ended sooner too where only it meets what those are for.
	it.each([
		["as ever", '"; bash del.sh; "'],
		["as bash", `"; echo $'it\\'s'; bash del.sh; "`],
		["ended sooner", `"; ${SOON}; bash del.sh; "`],
	])(
		"is followed still where only what is held farther runs a file, %s",
		(_what, past) => {
			expect(judged(`${BRACED} ${past}\n`).grave).toEqual([DELETE]);
		},
	);

	it("is among the files a command runs where only what is held farther runs it", () => {
		const runs = scriptsRun(`${BRACED} "; bash del.sh; "\n`);

		expect(runs.map((run) => run.path)).toEqual(["del.sh"]);
	});

	it.each([
		["once more", `${BRACED} "; echo in; "\n`, 2],
		["as bash too", `${BRACED} "; echo $'it\\'s'; echo in; "\n`, 3],
		["as bash once, main read so too", `echo $'a'; ${BRACED} "; echo in"\n`, 4],
		["sooner once, main read so too", `${SOON}; ${BRACED} "; echo in"\n`, 4],
		// One more: its bracket stands outside the text's own quotes,
		// so the text itself is read with it ended sooner too.
		[
			"as bash and then ended sooner",
			`${BRACED} "; echo $'it\\'s'; ${SOON}; echo in; "\n`,
			5,
		],
	])("is read %s where it is held farther", (_what, script, readings) => {
		expect(shellReadings(script)).toHaveLength(readings);
	});

	// Main's reading has spent a third of this budget, and the whole
	// held farther costs more than what is left of it.
	it("is read from a sum as large as the budget came where it is held farther", () => {
		const script = `${BRACED} "; echo in; "\n`;
		const budget = { left: 3 * script.length };

		expect(shellReadings(script, budget)).toHaveLength(2);
		expect(budget.left).toBe(2 * script.length - 1);
	});

	it("is said to read the lines below a name where those are held farther", () => {
		const script = `cat <<$(x)\nbody\n$(x)\n${BRACED} "; echo in; "\n`;

		expect(shellReadings(script).filter((one) => one.lines)).toHaveLength(2);
	});

	const said = (script: string) =>
		shellReadings(script).map((reading) =>
			reading.all.map((one) => one.words.map((word) => word.text).join(" ")),
		);

	it.each([
		["braces", `${HELD}; echo out\n`, '} its"; echo out\n'],
		[
			"a bracket around such braces",
			`: "$(echo \${ echo case x; } )"; echo out\n`,
			"; echo out\n",
		],
	])(
		"is read as main held it first, and farther last: %s",
		(_what, script, farther) => {
			const [first, ...more] = said(script);

			expect(first).not.toContain(farther);
			expect(more.at(-1)).toContain(farther);
			expect(more.at(-1)?.filter((one) => one !== farther)).toEqual(first);
		},
	);

	it.each([
		["a bracket holds no such braces", `: "$(echo a; echo in)"; echo out\n`, 1],
		["a guess holds none", `${guess("echo in")}; echo out\n`, 1],
		["main held a bracket as far", `${SOON}; echo out\n`, 2],
	])("has no reading more made where %s", (_what, script, readings) => {
		expect(said(script)).toHaveLength(readings);
	});
});

// Bash joins a line a lone backslash ends to the next before it
// reads a heredoc's name. Main joined none: it named no heredoc
// there and read the lines below as commands. Its readings are made
// as they were, and the ones that name it as bash does are judged
// after them.
describe("a heredoc named on the line below a backslash", () => {
	// Bash 5.3.20 ran the delete: the body is `it's`, and the run
	// stands below it. To main the apostrophe opened a quote that
	// held the run.
	it("has a file run that only the reading as bash names it runs", () => {
		const command = "cat <<\\\nEOF\nit's\nEOF\nbash del.sh # '\n";

		expect(judged(command).grave).toEqual([DELETE]);
	});

	// Main asked: to it the second body's line is a command. Bash
	// runs the sixteen below the first body, which with main's own
	// would leave the seventeenth, the delete's, no place.
	it("takes no place from a file main's reading runs", () => {
		const first = `cat <<\\\nEOF\nit's\nEOF\n${many(16, "a")} # '`;
		const command = `${first}\ncat <<\\\nE\nbash del.sh\nE\n`;

		expect(judged(command).grave).toEqual([DELETE]);
	});

	// Bash 5.3.20 ran the delete once, and main asked: the last file
	// runs the delete's, named as bash names it. Judged with main's
	// readings as bash, the fifteen bash runs below the body and
	// that file were sixteen.
	it("takes no place from a file one of main's runs as bash", () => {
		const first = `cat <<\\\nEOF\nit's\nEOF\n${many(15, "a")} # '`;
		const over = { "f2.sh": "bash $'del.sh'\n" };

		expect(judged(`${first}\nbash f2.sh\n`, over).grave).toEqual([DELETE]);
	});
});
