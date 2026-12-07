import { describe, expect, it } from "vitest";
import {
	type ShellCommand,
	shellCommands,
	UNREAD,
} from "../../../../../lib/core/internal/guardian/cloud-shell.ts";
import { handedBy } from "../../../../../lib/core/internal/guardian/cloud-shell-hands.ts";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import {
	judgeProductionCloud,
	mostCloudChanges,
} from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";
const LISTED = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** The commands `script` runs in its first reading, each as its words. */
const first = (script: string) =>
	shellReadings(script)[0]?.all.map((one) =>
		one.words.map((w) => w.text).join(" "),
	) ?? [];

/** The grave calls the gate finds in `script`. */
const grave = (script: string) =>
	judgeProductionCloud(script, LISTED)?.grave ?? [];

/** `script` inside as many `$( )` as `deep`. */
const within = (deep: number, script: string) =>
	`${"echo $(".repeat(deep)}${script}${")".repeat(deep)}`;

// Each `eval` among a command's words has the words after it read as
// a script, and those words end the words after the `eval` before
// it. Said by each, eighteen in a row found one delete 155,382 times
// and took a second, and forty never ended. What a later one finds is
// left out where it only ends what stands, so each is said once, in
// the place the first reading gave it.
describe("a command with more than one eval", () => {
	it("says what a later eval finds again once, in its place", () => {
		expect(first(`eval eval eval ${DELETE}`)).toEqual([
			`eval eval eval ${DELETE}`,
			`eval eval ${DELETE}`,
			`eval ${DELETE}`,
			DELETE,
		]);
	});

	it("finds each command that runs the delete once", () => {
		expect(grave(`eval eval ${DELETE}`)).toEqual([
			`eval eval ${DELETE}`,
			`eval ${DELETE}`,
			DELETE,
		]);
	});

	it.each([2, 5, 9])(
		"finds the delete behind %i of them once for each and once itself",
		(evals) => {
			const found = grave(`${"eval ".repeat(evals)}${DELETE}`);

			expect(found).toHaveLength(evals + 1);
			expect(found).toContain(DELETE);
		},
	);

	it.each([10, 18, 40])(
		"finds the delete behind %i of them, as often as a script is read deep",
		(evals) => {
			const found = grave(`${"eval ".repeat(evals)}${DELETE}`);

			expect(found).toHaveLength(10);
			expect(found).toContain(DELETE);
		},
	);

	it.each([
		["a program that runs its words", "sudo "],
		["the shell's own word for it", "builtin "],
		["a word that runs a command", "command "],
	])("finds it as often with %s between them", (_what, link) => {
		expect(grave(`${`eval ${link}`.repeat(6)}${DELETE}`)).toHaveLength(7);
	});

	it.each([
		["one script deep", within(1, `eval eval ${DELETE}`), 3],
		["two scripts deep", within(2, `eval eval eval ${DELETE}`), 4],
		[
			"seven scripts deep, behind ten",
			within(7, `${"eval ".repeat(10)}${DELETE}`),
			3,
		],
		[
			"seven scripts deep, behind forty",
			within(7, `${"eval ".repeat(40)}${DELETE}`),
			3,
		],
	])("finds it as often %s", (_what, script, times) => {
		const found = grave(script);

		expect(found).toHaveLength(times);
		expect(found).toContain(DELETE);
	});

	// Past the deepest a script is read its words are read flat, where
	// an `eval` is no word: what stands after a later one was read
	// with the one before it. Read again for each, nine before a word
	// and one more found the delete 768 times.
	it("reads the words after an eval past the deepest once", () => {
		const found = grave(`${"eval ".repeat(9)}echo eval ${DELETE}`);

		expect(found).toHaveLength(10);
	});

	// A flat reading is kept as any other, so each reader above that
	// opens the text again is told it for what telling costs: fourteen
	// before one long word cost 1,100,000 to read, of the 6,000,000 a
	// door has, and 1,700,000 where each later one was read again.
	it("reads a long word behind many of them flat once", () => {
		const budget = { left: 6_000_000 };
		const long = `'${"a;".repeat(15_000)}'`;

		shellCommands(`$(${"eval ".repeat(14)}${long})`, 0, budget);

		expect(6_000_000 - budget.left).toBeLessThan(700_000);
	});

	// Main pays for a flat reading told again what it first cost, as
	// it does for every text read before, so what a call costs main
	// doesn't turn on who read its words first.
	it("has main pay for a flat reading told again what it first cost", () => {
		const script = `$(${"eval ".repeat(10)}'a;b;c')`;
		const spent = (reading: typeof UNREAD & { asMain?: boolean }) => {
			const budget = { left: 1_000_000 };
			shellCommands(script, 0, budget, reading);
			return 1_000_000 - budget.left;
		};

		expect(spent(UNREAD)).toEqual(3_221);
		expect(spent({ ...UNREAD, asMain: true })).toEqual(44_118);
	});

	it("still says what only a later eval finds", () => {
		expect(first("eval echo a '>' eval b")).toEqual([
			"eval echo a > eval b",
			"echo a b",
			"b",
		]);
	});

	it("keeps each command of a script two of them run in its place", () => {
		expect(first("eval eval 'a; eval b' c")).toEqual([
			"eval eval a; eval b c",
			"eval a",
			"a",
			"eval b c",
			"b c",
		]);
	});

	it("counts no fewer changes than an eval runs", () => {
		// An `eval` is a command that names the change and so is what
		// it runs: two of them, each running one, count four.
		expect(mostCloudChanges(`eval "${DELETE}; ${DELETE}"`)).toEqual(2);
		expect(mostCloudChanges(`eval ${DELETE}; eval ${DELETE}`)).toEqual(4);
	});

	it("keeps what a runner's word says between two of them", () => {
		// The second `eval` finds what the first did, but a word that
		// `watch` runs was said between, so it ends nothing alone.
		expect(first("eval watch 'gcloud a' eval gcloud a")).toEqual([
			"eval watch gcloud a eval gcloud a",
			"watch gcloud a eval gcloud a",
			"gcloud a",
			"gcloud a",
			"gcloud a",
		]);
	});

	it("says a command again that another command runs again", () => {
		expect(grave(`eval '${DELETE}'; ${DELETE}`)).toEqual([DELETE, DELETE]);
		expect(first("eval eval 'gcloud a'; eval 'gcloud a'")).toEqual([
			"eval eval gcloud a",
			"eval gcloud a",
			"gcloud a",
			"eval gcloud a",
			"gcloud a",
		]);
	});
});

/** The first command of `script`, made anew at each call. */
const one = (script: string) => shellCommands(script)[0] as ShellCommand;

// A reader is passed the commands of the scripts inside it and opens
// each again. What a command handed on is said no second time to a
// reader in which those very commands stand right after it; to any
// other it is said whole, from as deep as it was first read.
describe("a command opened again by a reader higher up", () => {
	const command = one("eval gcloud x");
	const handed = one("gcloud x");

	/** Opens `command` among `commands`, at `depth`, in `reading`. */
	const opened = (
		reading: object,
		commands: ShellCommand[],
		depth = 0,
		deeper: number[] = [],
		hands: ShellCommand[] = [handed],
	) =>
		handedBy(
			command,
			undefined,
			(_script, by = 0) => {
				deeper.push(by);
				return hands;
			},
			reading,
			{ commands },
			commands.indexOf(command),
			depth,
		);

	it("says again nothing a reader holds, and all to one that holds less", () => {
		const reading = {};

		expect(opened(reading, [command, handed])).toEqual([handed]);
		expect(opened(reading, [command, handed])).toEqual([]);
		expect(opened(reading, [command])).toEqual([handed]);
	});

	it("says it all where what it handed on stands elsewhere", () => {
		const reading = {};
		const other = one("true");

		opened(reading, [command, handed]);

		expect(opened(reading, [other, command, handed])).toEqual([]);
		expect(opened(reading, [command, other, handed])).toEqual([handed]);
	});

	it("says it all where one worded alike came another way", () => {
		const reading = {};
		const twin = one("gcloud x");

		opened(reading, [command, handed]);

		expect(opened(reading, [command, twin])).toEqual([handed]);
	});

	it("says it all where it hands on another command than it did", () => {
		const reading = {};
		const other = one("gcloud y");

		opened(reading, [command, handed]);

		expect(opened(reading, [command, handed], 0, [], [other])).toEqual([other]);
	});

	it("says it all where it hands on one more than it did", () => {
		const reading = {};
		const more = [handed, one("gcloud x")];

		opened(reading, [command, handed]);

		expect(opened(reading, [command, handed], 0, [], more)).toEqual(more);
	});

	it("says it all to another reading", () => {
		opened({}, [command, handed]);

		expect(opened({}, [command, handed])).toEqual([handed]);
	});

	it("reads it from as deep as it was first opened", () => {
		const reading = {};
		const deeper: number[] = [];

		opened(reading, [command], 3, deeper);
		opened(reading, [command], 1, deeper);
		opened(reading, [command], 0, deeper);
		opened(reading, [command], 5, deeper);

		expect(deeper).toEqual([0, 2, 3, 0]);
	});

	it("says nothing of a command that hands no script on", () => {
		const plain = one("gcloud x");

		expect(
			handedBy(plain, undefined, () => [], {}, { commands: [plain] }, 0, 0),
		).toBeUndefined();
	});
});
