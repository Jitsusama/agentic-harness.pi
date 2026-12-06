import { describe, expect, it } from "vitest";
import {
	cutShort,
	type ReadBudget,
	withinBudget,
} from "../../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import { judgeWithScripts } from "../../../../../lib/core/internal/guardian/cloud-scripts.ts";
import type { ShellReading } from "../../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import {
	closing,
	closingSoon,
} from "../../../../../lib/core/internal/guardian/cloud-shell-ends.ts";
import {
	callReadings,
	shellReadings,
} from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";

const DELETE = "gcloud projects delete acme-prod";

/** What one reading's commands say, each as its words. */
const saidBy = (reading: ShellReading) =>
	reading.all.map((one) => one.words.map((w) => w.text).join(" "));

/** Each reading's commands, each as its words. */
const said = (script: string, budget?: ReadBudget) =>
	shellReadings(script, budget).map(saidBy);

/** The commands `script` runs in any reading. */
const commands = (script: string) => said(script).flat();

/** A quoted `$( )` a comment's `(` kept open to the script's end. */
const HELD = `echo "$(echo a # (\n)"; ${DELETE}`;

/** The same past a `$'...'`, which only a reading as bash ends. */
const HELD_AS_BASH = `${String.raw`echo "$(echo $'\'' # (`}\n)"; ${DELETE}`;

// Bash ends a `$( )` at the first `)` that no quote, comment or name
// holds. Read as a text, a `(` or a quote that bash takes for a
// character kept each of these open to the script's end, and the
// delete after it was read as said. Each row was run under bash
// 5.3.20 with a stand-in for gcloud, which ran the delete once.
describe("a bracket bash may end sooner", () => {
	it.each([
		["a comment's `(`", HELD],
		["a comment's quote", `echo "$(echo a # it's\n)"; ${DELETE}`],
		["a name's `(`", `echo "$(echo \${x#(})"; ${DELETE}`],
		["a comment's `(` past a `$'...'`", HELD_AS_BASH],
		[
			"a comment's `(` past a `$$` before a quote",
			`${String.raw`echo "$(echo $$'\' # (`}\n)"; ${DELETE}`,
		],
	])("is read once more ended there, past %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran the delete. The first, which bash may hold to the
	// script's end past its `case`, was read to there in the reading
	// that ends each sooner, so that one never came to the second.
	it("is ended no later than its own bracket in that reading", () => {
		const held = 'echo "$(echo case x)"';
		const script = `${held}\necho "$(echo a # '\n)"; ${DELETE}; echo "' )"`;

		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["a `$( )`", `echo $(date); ${DELETE}`],
		["a quoted `$( )`", `echo "$(date)"; ${DELETE}`],
		[
			"one bash holds past a comment's `)`",
			`echo "$(echo a # )\n)"; ${DELETE}`,
		],
		["a `( )`", `(cd /tmp && ls); ${DELETE}`],
		["a `( )` holding a quote", `(echo 'a)' "b)"); ${DELETE}`],
	])("is read once where it ends no sooner, %s", (_what, script) => {
		expect(shellReadings(script)).toHaveLength(1);
	});

	// A quote is a character in a heredoc's body, and bash ran the
	// delete once as it wrote each of these. Only a reading as bash
	// meets the bracket of the last two, and the text's own reading
	// meets cause for one in the last alone.
	it.each([
		["a comment's `(`", "", `$(echo a # (\n)' $(${DELETE})`],
		["one past a `$'...'`", "", `$(${HELD_AS_BASH})`],
		[
			"one past a `$'...'` the text holds too",
			"echo $'a'\n",
			`$(${HELD_AS_BASH})`,
		],
	])(
		"is read once more ended there in what a heredoc's writer runs, %s",
		(_what, above, body) => {
			const script = `${above}cat <<EOF\n${body}\nEOF\n`;

			expect(commands(script)).toContain(DELETE);
		},
	);

	it("stands beside the reading it had, which is kept", () => {
		const [first, more] = said(HELD);

		expect(first).not.toContain(DELETE);
		expect(more).toContain(DELETE);
	});
});

describe("the reading that ends a bracket sooner", () => {
	it("is paid for from a sum of its own", () => {
		const budget: ReadBudget = { left: 1e9 };
		const found = shellReadings(HELD, budget);

		expect(found).toHaveLength(2);
		expect(1e9 - budget.left).toBeLessThan(2 * HELD.length);
		expect(budget.asBash?.left).toBe(1e9);
	});

	it("is left out where its sum runs out, and counted nowhere", () => {
		const budget: ReadBudget = { left: 2 * HELD.length };

		const found = withinBudget(() => said(HELD, budget));

		expect(found).toHaveLength(1);
		expect(cutShort(budget)).toBe(0);
	});

	it("has one sum for every text read under a budget", () => {
		const budget: ReadBudget = { left: 1e9 };
		shellReadings(HELD, budget);
		const stood = budget.sooner?.left ?? 0;
		const paid = budget.left - stood;

		shellReadings(HELD, budget);

		expect(paid).toBeGreaterThan(0);
		expect(stood - (budget.sooner?.left ?? 0)).toBe(paid);
	});

	// What a heredoc's writer runs is read beside the text, eight deep
	// here, and the sum for it runs out before the line below is met.
	it("is made where the sum beside ran out before the bracket was met", () => {
		const nest = (deep: number): string =>
			deep === 0 ? "true" : `echo "$(${nest(deep - 1)})"`;
		const script = `cat <<EOF\n$(${nest(8)})\nEOF\n${HELD}`;

		const found = said(script, { left: 3 * script.length });

		expect(found.flat()).toContain(DELETE);
	});

	it("brings no reading of main's with it", () => {
		const { asMain, asBash } = callReadings(HELD, { left: 1e9 }, true);

		expect(asMain).toBeUndefined();
		expect(asBash.map(saidBy)).toEqual([["echo a", "echo $(…)", DELETE]]);
	});

	it("is the last of the readings as bash", () => {
		const { asBash } = callReadings(HELD_AS_BASH, { left: 1e9 }, true);

		const finds = asBash.map((one) => saidBy(one).includes(DELETE));

		expect(finds).toEqual([false, false, true]);
	});

	// A reading as bash read on beside a `$( )` as far as a text ever
	// ended it, past the `$'...'` bash ends sooner, and asked about
	// this one, which bash writes out.
	it("leaves a reading as bash what it read beside a bracket", () => {
		const script = `${String.raw`echo "$(echo $'it\'s')`}\n${DELETE}\n)"`;

		expect(commands(script)).toContain(DELETE);
	});
});

// Bash takes a `$$` whole, so a `{` after it opens no name and the
// line goes on. Each row of the first four was run under bash
// 5.3.20 with a stand-in for gcloud, which ran the delete once.
describe("a brace past a `$$`", () => {
	it.each([
		["a word", `echo $\${x; ${DELETE}`],
		["a word it ends", `echo $\${; ${DELETE}`],
		["a value", `x=$\${y; ${DELETE}`],
		["a second `$$`", `echo $$$\${x; ${DELETE}`],
	])("is read once more as bash has it, in %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		["a `$$` before no brace", `echo $$; ${DELETE}`],
		["a name before a brace", `echo $a{b; ${DELETE}`],
	])("is read once at %s", (_what, script) => {
		expect(shellReadings(script)).toHaveLength(1);
	});
});

describe("a delete past a bracket bash ends sooner", () => {
	const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
	const FILES: Record<string, string> = {
		"held.sh": `${HELD}\n`,
		"hands.sh": `echo "$(echo a # (\n)"; bash wipe.sh\n`,
		"wipe.sh": `${DELETE}\n`,
	};
	const judged = (command: string) =>
		judgeWithScripts(command, PROD, (path) => FILES[path]);

	it("is asked about in a command", () => {
		expect(judged(HELD)?.grave).toEqual([DELETE]);
	});

	it("is asked about in a file the command runs", () => {
		const found = judged("bash held.sh");

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts).toEqual(["held.sh"]);
	});

	it("is asked about in a file run past such a bracket", () => {
		const found = judged("bash hands.sh");

		expect(found?.grave).toEqual([DELETE]);
		expect(found?.scripts).toEqual(["hands.sh", "wipe.sh"]);
	});
});

// HBZALA at a822846f: a comment's bracket closes nothing to the walk
// that ends a bracket as ever, so each of 8,000 lines of
// `echo "$(echo a # (` was walked to the script's end: 4,688 ms,
// where main took 24. A reading that ends each where bash may end
// it sooner asks no more than which end comes first, and both are
// now looked for in a stretch twice as long each time.
describe("the end of a bracket a reading ends sooner", () => {
	const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
	const SOON = 'echo "$(echo a # (\n)"';
	const long = "x".repeat(600);
	const soon = (text: string, asBash = false) => closingSoon(text, 1, asBash);

	it.each([
		["in a short text", "$(echo hi)", false],
		["within the first stretch", `$(echo hi) ${long}`, false],
		["past the first stretch", `$(echo ${long}) rest`, false],
		["nowhere", `$(echo ${long}`, false],
		["later than bash's, in one stretch", `$(echo a # (\n) b) ${long}`, false],
		["past a dollar quote, as bash", `$(echo $'\\')' b) ${long}`, true],
		["far past a dollar quote, as bash", `$(echo $'\\')' ${long}) b`, true],
	])("is where it ever was, %s", (_what, text, asBash) => {
		expect(soon(text, asBash)).toBe(closing(text, 1, asBash));
	});

	it.each([
		["in the first stretch", `$(echo a # (\n) ${long})`, false],
		["a stretch sooner", `$(echo ${"x".repeat(300)} # (\n) ${long})`, false],
		["past a dollar quote, as bash", `$(echo $'\\'' # (\n) ${long})`, true],
	])(
		"is the text's end where bash's end is found first, %s",
		(_what, text, asBash) => {
			expect(closing(text, 1, asBash)).toBe(text.length - 1);
			expect(soon(text, asBash)).toBe(text.length);
		},
	);

	it("is where it ever was in the reading that ends none sooner", () => {
		const script = `echo "$(echo a # (\n) ${long})"; echo out\n`;

		expect(saidBy(shellReadings(script)[0] as ShellReading)).toContain(
			"echo out",
		);
	});

	// Bash 5.3.20 ran the delete, once. Each walked to the text's
	// end, these lines took ten seconds below such a name.
	it("is found for each of 8,000 lines without walking the text for each", () => {
		const lines = Array.from({ length: 8_000 }, (_, at) => `${SOON} ${at}`);
		const script = `cat <<$[1]\n${lines.join("\n")}\n$[1]\n${DELETE}\n`;
		const from = performance.now();
		const found = judgeWithScripts(script, PROD, () => undefined);

		expect(performance.now() - from).toBeLessThan(2_000);
		expect(found?.grave).toEqual([DELETE]);
	});
});
