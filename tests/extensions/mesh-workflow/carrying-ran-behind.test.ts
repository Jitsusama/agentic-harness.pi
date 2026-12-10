/**
 * A steered session's carry from a harness its install has since left:
 * inside the bar it goes, says so in its own conversation before that
 * is carried, and names both harnesses in its done file. Through real
 * git.
 */

import { existsSync, mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import {
	doneFileOf,
	handoverOf,
} from "../../../lib/internal/carry/handover.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { holdingTree, session } from "./support/carrying.ts";

const QUEST = "QEST-20261210-BEHND0";
const IDS = ["s-older", "s-current"];
const OLD = "03c16f4cfe6b0b8ed5afba531da67409c1d6729c";
const LATEST = "9255f6d13012e75c85e1b7e9dab118755c1d7f94";

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of IDS) closeLanded(id);
	removeAll(made);
});

/** The done file a carry of `id` writes here. */
const doneOf = (id: string) =>
	doneFileOf(handoverOf(questWorkspacesRoot(), QUEST, thisMachine()), id);

/**
 * The version `runs` of an install whose `current` was pointed at
 * `current` just now, so a carry from it is inside the bar.
 */
function running(runs: string, current: string): string {
	const root = folder(made, "install");
	for (const version of new Set([runs, current])) {
		mkdirSync(join(root, "versions", version), { recursive: true });
	}
	symlinkSync(join("versions", current), join(root, "current"));
	return join(root, "versions", runs);
}

describe("a carry from a harness its install has left, inside the bar", () => {
	it("goes, says both in its conversation before its done file is written, and names both in that file", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-older", home);
		const noted: { text: string; done: boolean }[] = [];

		const done = await carryThisSession(
			session("s-older", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => 0,
				root: running(OLD, LATEST),
				note: (text) => {
					noted.push({ text, done: existsSync(doneOf("s-older")) });
				},
			},
		);

		const here = thisMachine();
		const ran = OLD.slice(0, 12);
		const laid = LATEST.slice(0, 12);
		expect(done, "the carry went").toBe(doneOf("s-older"));
		expect(noted).toEqual([
			{
				text: `[Automated message, no human input: a carry ran another harness than its machine's.] This session's carry to penelope was made by harness ${ran}, which it ran on ${here}, where ${here} has ${laid} in its place. So the move lacks whatever ${laid} changed in how a session leaves: that is the leaving side's code, ${here}'s. What places it on penelope is penelope's own harness, which this says nothing of.`,
				done: false,
			},
		]);
		expect(JSON.parse(readFileSync(done, "utf8")).harness).toEqual({
			ran,
			laid,
		});
	});

	it("says nothing of it and names none where it runs what its install has in its place", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-current", home);
		const noted: string[] = [];

		const done = await carryThisSession(
			session("s-current", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => 0,
				root: running(LATEST, LATEST),
				note: (text) => {
					noted.push(text);
				},
			},
		);

		expect(noted).toEqual([]);
		expect(Object.keys(JSON.parse(readFileSync(done, "utf8")))).not.toContain(
			"harness",
		);
	});
});
