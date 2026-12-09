/** Whether the machine has armed an act a sweep stands down for. */
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ARMED_FILE,
	armedAct,
	looksForArmed,
} from "../../../../lib/core/work/sweep-armed.ts";

const NOW = Date.UTC(2026, 11, 6, 23, 0, 0);
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

let root: string;
let file: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "sweep-armed-"));
	file = join(root, "armed");
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Lay the armed file holding `line`, written `agoMs` before NOW. */
function armed(line: string, agoMs = 60_000): void {
	writeFileSync(file, line);
	const at = (NOW - agoMs) / 1000;
	utimesSync(file, at, at);
}

describe("a place to look for an armed act", () => {
	it("is the file a run is given, or its user's runtime folder", () => {
		expect(looksForArmed({ [ARMED_FILE]: file }), "a file named").toBe(true);
		expect(looksForArmed({ XDG_RUNTIME_DIR: root }), "a runtime folder").toBe(
			true,
		);
	});

	it("is nowhere for a run given neither, which reads nothing as armed", () => {
		expect(looksForArmed({}), "neither given").toBe(false);
		expect(
			looksForArmed({ [ARMED_FILE]: "", XDG_RUNTIME_DIR: "" }),
			"both empty",
		).toBe(false);
		expect(armedAct({}, NOW), "what such a run reads").toBeUndefined();
	});
});

describe("an armed act", () => {
	it("is none where no file stands", () => {
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBeUndefined();
	});

	it("is the switch or take its file names, with why", () => {
		armed("switch 1796598316 the day's fixes\n");
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe(
			"an armed switch (the day's fixes)",
		);

		armed("take 1796598316 a new node\nand a second line\n");
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe(
			"an armed take (a new node)",
		);

		armed("switch 1796598316");
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe("an armed switch");
	});

	it("is read under the user's runtime folder where no file is named", () => {
		mkdirSync(join(root, "integration"));
		file = join(root, "integration", "armed");
		armed("take 1796598316 a new node");

		expect(armedAct({ XDG_RUNTIME_DIR: root }, NOW)).toBe(
			"an armed take (a new node)",
		);
		expect(armedAct({}, NOW), "with no runtime folder").toBeUndefined();
	});

	// A file a crash left must not stop the sweep for good.
	it("is none once its file is two hours old", () => {
		armed("switch 1796598316 left by a crash", TWO_HOURS_MS);
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBeUndefined();

		armed("switch 1796598316 still fresh", TWO_HOURS_MS - 1000);
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe(
			"an armed switch (still fresh)",
		);
	});

	// The file standing is the sign; its line is only for the log.
	it("is armed whatever its file holds, saying only what is plain", () => {
		armed("");
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe("an armed act");

		armed("reboot now");
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe("an armed act");

		armed(`switch 1 a\u001b[31m red ${"long ".repeat(40)}`);
		const said = armedAct({ [ARMED_FILE]: file }, NOW) ?? "";
		expect(said).toMatch(/^an armed switch \(a\[31m red long /);
		expect(said.length, "cut to a line a log holds").toBeLessThanOrEqual(98);
	});

	// A wrong date must not outlast the two hours a right one has.
	it("is none where its file is dated more than a minute ahead", () => {
		armed("switch 1796598316 a clock set forward", -2 * 60_000);
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBeUndefined();

		armed("switch 1796598316 a clock a little apart", -30_000);
		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe(
			"an armed switch (a clock a little apart)",
		);
	});

	// Asked before every take, so no more is read than a line's worth.
	it("is armed, its line unread, where its file is past a line's length", () => {
		armed(`switch 1796598316 a page\n${"x".repeat(5000)}`);

		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe("an armed act");
	});

	// A folder there reads as no file does, for anyone, root included.
	it("is armed where what stands there can't be read", () => {
		mkdirSync(file);
		const at = (NOW - 60_000) / 1000;
		utimesSync(file, at, at);

		expect(armedAct({ [ARMED_FILE]: file }, NOW)).toBe("an armed act");
	});
});
