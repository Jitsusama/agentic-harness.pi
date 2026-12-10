/**
 * What a steered session's carry says in its own conversation, before
 * that is carried, of the quests above its own whose READMEs it
 * leaves: each named with why, so the session reads where it arrives
 * which lead's standing rules it came without.
 */

import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import {
	doneFileOf,
	handoverOf,
	readHandover,
} from "../../../lib/internal/carry/handover.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questsDir } from "../../../lib/internal/paths.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { holdingTree, session } from "./support/carrying.ts";

const QUEST = "QEST-20261210-ABOVE0";
const HUB = "QEST-20261210-ABOVE1";
const LEAD = "QEST-20261210-ABOVE2";
const IDS = ["a-left", "a-none", "a-here", "a-thrown"];

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of IDS) closeLanded(id);
	for (const quest of [QUEST, HUB, LEAD]) {
		rmSync(join(questsDir(), quest), { recursive: true, force: true });
	}
	removeAll(made);
});

/** The done file a carry of `id` writes here. */
const doneOf = (id: string) =>
	doneFileOf(handoverOf(questWorkspacesRoot(), QUEST, thisMachine()), id);

/** A quest's README naming `parent`, with whatever else `fields` say. */
function readme(id: string, parent?: string, fields = ""): string {
	return `---\nid: ${id}\nkind: quest\n${parent ? `parent: ${parent}\n` : ""}status: active\npriority: active\nrank: 1\nstarted: 2026-01-01\nupdated: 2026-01-01\n${fields}---\n\n# ${id}\n`;
}

/** Writes `text` as `quest`'s README in this machine's quests. */
function put(quest: string, text: string): void {
	mkdirSync(join(questsDir(), quest), { recursive: true });
	writeFileSync(join(questsDir(), quest, "README.md"), text);
}

/** What the session is told of `lines`, each a quest left, by a carry to penelope. */
const told = (lines: readonly string[]) =>
	[
		`[Automated message, no human input: a carry leaves these READMEs.] A carry to penelope takes the README of each quest above this one, since what a session is told of its place, its lead's standing rules and the groups above it is read from them. It takes none of 1 quest, and reads no further up from it:`,
		...lines,
		"Where penelope holds a README of its own for it, that one is read there. Where it holds none, this session is told nothing there of that quest's standing rules or of any quest above it: ask its lead there for what it needs of them.",
	].join("\n");

describe("what a carry says in its conversation of the READMEs above it leaves", () => {
	it("names each quest left and why, before its done file is written", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "a-left", home);
		const noted: { text: string; done: boolean }[] = [];

		const done = await carryThisSession(
			session("a-left", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => 0,
				above: () => ({
					above: [],
					left: [{ quest: HUB, why: "it keeps its documents home" }],
				}),
				note: (text) => {
					noted.push({ text, done: existsSync(doneOf("a-left")) });
				},
			},
		);

		expect(done, "the carry went").toBe(doneOf("a-left"));
		expect(noted).toEqual([
			{
				text: told([`- ${HUB}: it keeps its documents home`]),
				done: false,
			},
		]);
	});

	it("says nothing where it leaves none", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "a-none", home);
		const noted: string[] = [];

		await carryThisSession(session("a-none", tree, file), "penelope", {
			home,
			notes: async () => [],
			loose: async () => 0,
			above: () => ({ above: [{ quest: HUB, readme: readme(HUB) }], left: [] }),
			note: (text) => {
				noted.push(text);
			},
		});

		expect(noted).toEqual([]);
	});

	// Read from this machine's own quests, as a carry with nothing given
	// reads them: the nearest README goes, the one kept home is named.
	it("names a quest this machine's quests keep home, taking what is below it", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "a-here", home);
		put(QUEST, readme(QUEST, HUB));
		put(HUB, readme(HUB, LEAD));
		put(LEAD, readme(LEAD, undefined, "documents: home\n"));
		const noted: string[] = [];

		const done = await carryThisSession(
			session("a-here", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => 0,
				note: (text) => {
					noted.push(text);
				},
			},
		);

		expect(readHandover(done)).toMatchObject({
			above: [{ quest: HUB, readme: readme(HUB, LEAD) }],
		});
		expect(noted).toEqual([told([`- ${LEAD}: it keeps its documents home`])]);
	});

	// A carry never stops for what it says: its work is what matters.
	it("carries all the same where the note can't be written", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "a-thrown", home);

		const done = await carryThisSession(
			session("a-thrown", tree, file),
			"penelope",
			{
				home,
				notes: async () => [],
				loose: async () => 0,
				above: () => ({
					above: [],
					left: [{ quest: HUB, why: "it keeps its documents home" }],
				}),
				note: () => {
					throw new Error("the conversation is gone");
				},
			},
		);

		expect(existsSync(done), "its done file is written").toBe(true);
	});
});
