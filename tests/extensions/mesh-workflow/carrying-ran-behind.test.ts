/**
 * A steered session's carry from a harness its install has since left:
 * inside the bar it goes, says so in its own conversation before that
 * is carried, names both harnesses in its done file, and says it in
 * its journal where a host runs it. Through real git.
 */

import { existsSync, mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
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
const IDS = ["s-older", "s-current", "s-in-a-host"];
const OLD = "03c16f4cfe6b0b8ed5afba531da67409c1d6729c";
const LATEST = "9255f6d13012e75c85e1b7e9dab118755c1d7f94";

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of IDS) closeLanded(id);
	vi.restoreAllMocks();
	removeAll(made);
});

/** What standard error takes of a carry's harness from here on. */
function journal(): string[] {
	const written: string[] = [];
	vi.spyOn(process.stderr, "write").mockImplementation((text) => {
		if (String(text).includes("is made by harness")) written.push(String(text));
		return true;
	});
	return written;
}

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
		const written = journal();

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
				text: `[Automated message, no human input: a carry runs another harness than its machine's.] A carry of this session to penelope is made by harness ${ran}, which it runs on ${here}, where ${here} has ${laid} in its place. So it leaves by ${ran}'s code, and whatever ${laid} does there that ${ran} doesn't, the move lacks: that is the leaving side's code, ${here}'s. What places it on penelope is penelope's own harness, which this says nothing of.`,
				done: false,
			},
		]);
		expect(written, "a plain pi's screen is left alone").toEqual([]);
		expect(JSON.parse(readFileSync(done, "utf8")).harness).toEqual({
			ran,
			laid,
		});
	});

	// A host's conversation has a screen only while a window views it,
	// so its journal is told too.
	it("says it in its journal too, on one line, where a host runs it", async () => {
		const home = folder(made, "home");
		const { tree, file } = await holdingTree(made, QUEST, "s-in-a-host", home);
		const written = journal();
		const uninstall = installHost({ kind: "pi-durable" } as unknown as Host);

		try {
			await carryThisSession(session("s-in-a-host", tree, file), "penelope", {
				home,
				notes: async () => [],
				loose: async () => 0,
				root: running(OLD, LATEST),
				note: () => {},
			});
		} finally {
			uninstall();
		}

		const here = thisMachine();
		const ran = OLD.slice(0, 12);
		const laid = LATEST.slice(0, 12);
		expect(written).toEqual([
			`carry: s-in-a-host: A carry to penelope is made by harness ${ran}, where ${here} has ${laid} in its place: whatever ${laid} does that ${ran} doesn't in how a session leaves, the move lacks.\n`,
		]);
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
