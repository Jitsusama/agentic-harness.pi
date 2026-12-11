/**
 * A look's copy is looked for and written under the quest's one lock:
 * what a command lays in the folders while the lock is waited on is
 * seen by the look, not written through.
 */
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	keptCopy,
	LOOKS_KEPT,
} from "../../../extensions/mesh-workflow/look-copy.ts";

/** What a test has done as the quest's lock is taken, before its holder runs. */
const asTaken = vi.hoisted(() => ({
	run: undefined as (() => void) | undefined,
}));

vi.mock("../../../lib/internal/quest/io.ts", async (original) => {
	const real =
		await original<typeof import("../../../lib/internal/quest/io.ts")>();
	return {
		...real,
		withQuestLock: <T>(questDir: string, fn: () => T): T => {
			asTaken.run?.();
			return real.withQuestLock(questDir, fn);
		},
	};
});

const QUEST = "QEST-20261211-AB12CD";

let base = "";
let quest = "";

beforeEach(() => {
	base = realpathSync(mkdtempSync(join(tmpdir(), "look-copy-locked-")));
	quest = join(base, "quests", QUEST);
	mkdirSync(join(quest, "attachments"), { recursive: true });
});

afterEach(() => {
	asTaken.run = undefined;
	rmSync(base, { recursive: true, force: true });
});

describe("a look's copy, looked for under the quest's lock", () => {
	it("sees a link laid at the folder of looks while the lock was waited on", () => {
		const plan = join(base, "plan.md");
		writeFileSync(plan, "# The plan\n");
		const elsewhere = join(base, "elsewhere");
		mkdirSync(elsewhere);
		asTaken.run = () => symlinkSync(elsewhere, join(quest, LOOKS_KEPT));

		const kept = keptCopy(plan, {
			root: join(base, "quests"),
			quest: QUEST,
			mayCopy: () => true,
			mayWrite: () => true,
		});

		expect("none" in kept ? kept.none : "", "why it was not kept").toMatch(
			/link/,
		);
		expect(readdirSync(elsewhere), "written through the link").toEqual([]);
	});
});
