import { describe, expect, it } from "vitest";
import {
	type ShellCommand,
	shellCommands,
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

// Each `eval` among a command's words has the words after it read as
// a script, and those words end the words after the `eval` before
// it. Said by each, eighteen in a row found one delete 155,382
// times and took a second; forty never ended. Each is said once: the
// command as written, then what each `eval` in turn runs.
describe("a command with more than one eval", () => {
	it("says what a later eval finds again once", () => {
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

	it.each([2, 5, 18, 40])(
		"finds the delete behind %i of them once for each and once itself",
		(evals) => {
			const found = grave(`${"eval ".repeat(evals)}${DELETE}`);

			expect(found).toHaveLength(evals + 1);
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
		["one script deep", `echo $(eval eval ${DELETE})`, 3],
		["two scripts deep", `echo $(echo $(eval eval eval ${DELETE}))`, 4],
	])("finds it as often %s", (_what, script, times) => {
		expect(grave(script)).toHaveLength(times);
	});

	it("still says what only a later eval finds", () => {
		const script = "eval echo a '>' eval b";

		expect(first(script)).toContain("b");
	});

	it("counts no fewer changes than an eval runs", () => {
		// An `eval` is a command that names the change and so is what
		// it runs: two of them, each running one, count four.
		expect(mostCloudChanges(`eval "${DELETE}; ${DELETE}"`)).toBe(2);
		expect(mostCloudChanges(`eval ${DELETE}; eval ${DELETE}`)).toBe(4);
	});
});

/** The first command of `script`, made anew at each call. */
const one = (script: string) => shellCommands(script)[0] as ShellCommand;

// A reader is passed the commands of the scripts inside it and opens
// each again. What a command said before, it says no second time to
// a reader that holds all of it; to one that does not, it says all.
describe("a command opened again by a reader higher up", () => {
	it("says again nothing a reader holds, and all to one that holds less", () => {
		const command = one("eval gcloud x");
		const handed = one("gcloud x");
		const reading = {};
		const opened = (commands: ShellCommand[]) =>
			handedBy(command, undefined, () => [handed], reading, { commands });

		expect(opened([command, handed])).toEqual([handed]);
		expect(opened([command, handed])).toEqual([]);
		expect(opened([command])).toEqual([handed]);
	});

	it("says a command that stands once more than it did", () => {
		const command = one("eval gcloud x");
		const handed = one("gcloud x");
		const again = one("gcloud x");
		const reading = {};
		const commands = [command, handed];

		handedBy(command, undefined, () => [handed], reading, { commands });
		const more = handedBy(command, undefined, () => [handed, again], reading, {
			commands: [...commands],
		});

		expect(more).toEqual([again]);
		expect(more?.[0]).not.toBe(handed);
	});

	it("says nothing of a command that hands no script on", () => {
		const command = one("gcloud x");

		expect(
			handedBy(command, undefined, () => [], {}, { commands: [command] }),
		).toBeUndefined();
	});
});
