/**
 * What a steered session's carry says of a tree it left here where no
 * screen takes it, and a snapshot whose checkout is gone on a carry to
 * a room: through real git.
 */

import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type CarriedContext,
	carryThisSession,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { type Host, installHost } from "../../../lib/core/session/index.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	handoverOf,
	readHandover,
} from "../../../lib/internal/carry/handover.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	recordedTrees,
	treeRecordDir,
} from "../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import {
	holdingSnapshot,
	loaded,
	session,
	snapshotLeft,
} from "./support/carrying.ts";

const QUEST = "QEST-20261208-LEFT00";
const ROOM = "v2s-gcp-provider-lane-1";

const made: string[] = [];
afterEach(() => {
	vi.restoreAllMocks();
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of ["s-thrown", "s-hosted", "s-lines", "s-roomed", "s-astray"])
		closeLanded(id);
	vi.unstubAllEnvs();
	removeAll(made);
});

/** Standard error, kept from the test's own output, as what was written. */
function standardError(): () => string[] {
	const said = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
	return () =>
		said.mock.calls
			.map(([text]) => String(text))
			.filter((text) => text.includes("stays here"));
}

/** The process's listing of the records, as a hosted pi's presence keeps one. */
function listed(): void {
	mkdirSync(treeRecordDir(), { recursive: true });
	recordedTrees(treeRecordDir());
}

describe("what a carry says of a tree it left here", () => {
	// A screen that throws as it is told took nothing: the session ends
	// with the carry, so what stayed would otherwise be said nowhere.
	it("goes to standard error where its screen throws as it is told", async () => {
		const home = folder(made, "home");
		listed();
		const { tree, pinned, file } = await holdingSnapshot(
			made,
			QUEST,
			"s-thrown",
			home,
		);
		const written = standardError();

		await carryThisSession(
			{
				...session("s-thrown", tree, file),
				hasUI: true,
				ui: {
					notify: () => {
						throw new Error("the screen is gone");
					},
				} as unknown as CarriedContext["ui"],
			},
			"penelope",
			{ home },
		);

		expect(written()).toEqual([
			`carry: s-thrown: Carried to penelope, but this tree stays here: ${pinned}: ${snapshotLeft(home)}\n`,
		]);
	});

	// A hosted conversation's screen may have nobody at it, and it goes
	// with the session: the host's journal outlasts both.
	it("goes to standard error as well as its screen, in a host", async () => {
		const home = folder(made, "home");
		listed();
		const { tree, pinned, file } = await holdingSnapshot(
			made,
			QUEST,
			"s-hosted",
			home,
		);
		const shown: string[] = [];
		const written = standardError();
		const unhosted = installHost({} as Host);

		try {
			await carryThisSession(
				{
					...session("s-hosted", tree, file),
					hasUI: true,
					ui: {
						notify: (text: string) => shown.push(text),
					} as unknown as CarriedContext["ui"],
				},
				"penelope",
				{ home },
			);
		} finally {
			unhosted();
		}

		expect(shown, "what its screen was told").toEqual([
			`Carried to penelope, but these trees stay here:\n${pinned}: ${snapshotLeft(home)}`,
		]);
		expect(written()).toEqual([
			`carry: s-hosted: Carried to penelope, but this tree stays here: ${pinned}: ${snapshotLeft(home)}\n`,
		]);
	});

	// A folder may be named with a line break, and a journal is read by
	// the line: each tree is said on a line of its own, whole.
	it("is a line of its own for each tree, a break in its path written as its code", async () => {
		const home = folder(made, "home");
		const odd = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "odd\ncarry: s-other: forged"),
		);
		const plain = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "plain"),
		);
		const records = createTreeMemory(treeRecordDir());
		for (const [key, path] of [
			["odd-carry", odd],
			["plain-carry", plain],
		] as const) {
			// A tree on no branch is skipped, so it stays and is said.
			await exec("git", ["-C", path, "checkout", "-q", "--detach"]);
			records.remember({
				identity: { key, shareable: false },
				path,
				providerId: "git",
				sessions: ["s-lines"],
			});
		}
		loaded("s-lines", QUEST);
		const written = standardError();

		await carryThisSession(
			session("s-lines", home, join(home, "none.jsonl")),
			"penelope",
			{ home },
		);

		const lines = written();
		expect(
			lines.map((line) => line.split("\n").length),
			"each ends its one line",
		).toEqual([2, 2]);
		expect(
			lines.map((line) => line.slice(0, line.indexOf(": It is on "))),
		).toEqual(
			expect.arrayContaining([
				`carry: s-lines: Carried to penelope, but this tree stays here: ${join(home, "src", "odd\\x0acarry: s-other: forged")}`,
				`carry: s-lines: Carried to penelope, but this tree stays here: ${plain}`,
			]),
		);
	});
});

describe("a carry to a room, of a session holding a snapshot whose checkout is gone", () => {
	// The carry this is for: one ordered to a room, which takes a tree
	// only from where the work tool cuts one, as it does a snapshot.
	it("goes with the snapshot left here, where it lies under the work tool's trees", async () => {
		const home = folder(made, "home");
		const trees = join(home, "state", "trees");
		listed();
		const { tree, pinned, file } = await holdingSnapshot(
			made,
			QUEST,
			"s-roomed",
			home,
			{ tree: join(trees, "w-cut"), pinned: join(trees, "snapshot-gone") },
		);
		const written = standardError();

		const done = await carryThisSession(session("s-roomed", tree, file), ROOM, {
			home,
			trees,
			notes: async () => [],
		});

		expect(
			readHandover(done)?.trees.map((one) => one.path),
			"its done file names the tree that went, and not the snapshot",
		).toEqual(["~/state/trees/w-cut"]);
		expect(written()).toEqual([
			`carry: s-roomed: Carried to ${ROOM}, but this tree stays here: ${pinned}: ${snapshotLeft(home)}\n`,
		]);
	});

	// Where a tree lies is judged first, at the ask, and no room takes
	// one from there whatever it is: the snapshot rule never gets to it.
	it("is still refused where the snapshot lies where no room puts a tree", async () => {
		const home = folder(made, "home");
		const trees = join(home, "state", "trees");
		listed();
		const { tree, file } = await holdingSnapshot(
			made,
			QUEST,
			"s-astray",
			home,
			{ tree: join(trees, "w-cut"), pinned: join(home, "src", "pinned") },
		);

		await expect(
			carryThisSession(session("s-astray", tree, file), ROOM, { home, trees }),
		).rejects.toThrow(`it holds ~/src/pinned, which ${ROOM} doesn't take.`);

		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(
			existsSync(join(into, "s-astray.done.json")),
			"no done file says it left",
		).toBe(false);
	});
});
