/**
 * A carry an order asked, judged by the room's own word at the looks
 * the carry itself takes: before its run is touched, and again over
 * the trees it gathers once its run has wound down. The order judges
 * by the word before either (ordered-carry.ts); a tree recorded for
 * the session after that look met only the room's name, which lets a
 * tree bound for the room's shared trees go whatever the room said.
 */

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type CarriedContext,
	carryThisSession,
	untakenBy,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	takesSaid,
	UNSAID,
} from "../../../lib/internal/carry/arrival-takes.ts";
import {
	handoverOf,
	readHandover,
} from "../../../lib/internal/carry/handover.ts";
import {
	closeLanded,
	holdForCarry,
} from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { loaded, session } from "./support/carrying.ts";

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here.
	for (const id of ["s-said", "s-plain", "s-named"]) closeLanded(id);
	removeAll(made);
});

const ROOM = "v2s-gcp-provider-lane-1";
const QUEST = "QEST-20261107-CARRYW";

/** What a refusal by the word says of a tree a room's sessions share. */
const UNDECLARED = `it holds ~/world/trees/app/src, which ${ROOM} makes in the trees its sessions share only with a pi-carry that says so, and the room declared nothing of its pi-carry: \`pi-carry takes\`, run there, prints what to declare.`;

/** The word of a room whose pi-carry makes such a tree. */
const MADE = takesSaid({ isFolder: () => true });

/** A tree on a branch at home's world/trees, as a room's own lies. */
const shared = async (home: string): Promise<string> =>
	cloneAt(await bareOrigin(made), join(home, "world", "trees", "app", "src"));

/** Record `tree` as one the session `id` holds. */
function holds(id: string, tree: string): void {
	createTreeMemory(treeRecordDir()).remember({
		identity: { key: `app-${id}`, shareable: false },
		path: tree,
		providerId: "git",
		sessions: [id],
	});
}

/** Whether a done file says the session `id` left. */
function left(id: string): boolean {
	const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
	return existsSync(join(into, `${id}.done.json`));
}

/** The session `id`'s file, as pi keeps one. */
function fileOf(id: string): string {
	const file = join(folder(made, "sessions"), `2026-12-08_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	return file;
}

describe("a carry given the room's word on what its arrival takes", () => {
	it("refuses a tree bound for the room's shared trees before its run is touched, where the room said nothing", async () => {
		const home = folder(made, "home");
		holds("s-unsaid", await shared(home));
		loaded("s-unsaid", QUEST);
		let looks = 0;
		const running: CarriedContext = {
			...session("s-unsaid", home, join(home, "none.jsonl")),
			isIdle: () => {
				looks++;
				return false;
			},
		};

		await expect(
			carryThisSession(
				running,
				{ to: ROOM, takes: UNSAID },
				{ home, trees: join(home, "state", "trees"), windDownMs: 50 },
			),
		).rejects.toThrow(UNDECLARED);

		expect(looks, "its run was never waited on").toBe(0);
		expect(left("s-unsaid"), "a done file says it left").toBe(false);
	});

	// The trees a carry takes are read once its run has wound down: one
	// taken up after the order's look, and after the carry's first.
	it("refuses such a tree taken up while its run wound down, writing no done file", async () => {
		const home = folder(made, "home");
		const tree = await shared(home);
		loaded("s-late-said", QUEST);
		let looks = 0;
		const running: CarriedContext = {
			...session("s-late-said", home, join(home, "none.jsonl")),
			// Its run takes the tree up as it ends.
			isIdle: () => {
				if (looks++ > 0) return true;
				holds("s-late-said", tree);
				return false;
			},
		};

		await expect(
			carryThisSession(
				running,
				{ to: ROOM, takes: UNSAID },
				{ home, trees: join(home, "state", "trees") },
			),
		).rejects.toThrow(UNDECLARED);

		expect(looks, "its run was waited on first").toBeGreaterThan(1);
		expect(left("s-late-said"), "a done file says it left").toBe(false);
	});

	// Every carry an order asks goes under the hold the order took.
	it("refuses such a tree under the hold its order took for it", async () => {
		const home = folder(made, "home");
		holds("s-held", await shared(home));
		loaded("s-held", QUEST);
		const hold = holdForCarry("s-held", ROOM);

		try {
			await expect(
				carryThisSession(
					session("s-held", home, join(home, "none.jsonl")),
					{ to: ROOM, takes: UNSAID },
					{ home, trees: join(home, "state", "trees"), hold },
				),
			).rejects.toThrow(UNDECLARED);
		} finally {
			hold.release();
		}

		expect(left("s-held"), "a done file says it left").toBe(false);
	});

	it("carries such a tree where the word says the room makes it", async () => {
		const home = folder(made, "home");
		const tree = await shared(home);
		holds("s-said", tree);
		loaded("s-said", QUEST);

		const done = await carryThisSession(
			session("s-said", tree, fileOf("s-said")),
			{ to: ROOM, takes: MADE },
			{ home, trees: join(home, "state", "trees"), notes: async () => [] },
		);

		expect(readHandover(done)?.trees).toMatchObject([
			{ path: "~/world/trees/app/src", branch: "main" },
		]);
	});

	it("carries such a tree as before where its order held no word", async () => {
		const home = folder(made, "home");
		const tree = await shared(home);
		holds("s-plain", tree);
		loaded("s-plain", QUEST);

		const done = await carryThisSession(
			session("s-plain", tree, fileOf("s-plain")),
			{ to: ROOM },
			{ home, trees: join(home, "state", "trees"), notes: async () => [] },
		);

		expect(readHandover(done)?.trees).toMatchObject([
			{ path: "~/world/trees/app/src", branch: "main" },
		]);
	});

	// A person's Carry names the room and holds no word: its first look
	// and its carry judge by the room's name alone.
	it("carries such a tree by the room's name alone, as a person's Carry asks", async () => {
		const home = folder(made, "home");
		const tree = await shared(home);
		holds("s-named", tree);
		loaded("s-named", QUEST);
		const from = { home, trees: join(home, "state", "trees") };

		expect(
			await untakenBy("s-named", ROOM, from),
			"what its first look refuses",
		).toBeUndefined();
		const done = await carryThisSession(
			session("s-named", tree, fileOf("s-named")),
			ROOM,
			{ ...from, notes: async () => [] },
		);

		expect(readHandover(done)?.trees).toMatchObject([
			{ path: "~/world/trees/app/src", branch: "main" },
		]);
	});
});
