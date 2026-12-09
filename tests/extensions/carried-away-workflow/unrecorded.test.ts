/**
 * A session that starts where it arrived is told, once for each
 * arrival, of the trees that arrival put in place and the work tool's
 * records don't name it on: a pi-carry older than the harness its pi
 * runs writes no such record and says nothing of that, and a carry
 * onward then leaves each such tree behind.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import { recordArrival } from "../../../lib/internal/carry/arrival-record.ts";
import {
	UNRECORDED_TOLD,
	unrecordedSaid,
} from "../../../lib/internal/carry/arrival-unrecorded.ts";
import {
	context,
	folder,
	loaded,
	putBack,
	QUEST,
	SESSION,
	sent,
	start,
} from "./support/pi.ts";

afterEach(putBack);

const AT = "2026-12-09T10:00:00.000Z";

/** Quests' scratch where the session's arrival recorded a tree it cloned, which stands. */
function arrivedWithTree(): { workspaces: string; tree: string } {
	const workspaces = folder("workspaces");
	const tree = join(folder("disk"), "app");
	mkdirSync(tree);
	recordArrival(join(workspaces, QUEST), SESSION, {
		at: AT,
		from: "/handover/desk",
		whole: true,
		said: [{ kind: "tree", path: tree, branch: "main", did: "cloned" }],
	});
	return { workspaces, tree };
}

/** The telling of the arrival at `AT`, as a log keeps it. */
const toldAlready = {
	type: "custom_message",
	customType: UNRECORDED_TOLD,
	content: "…",
	details: { arrivals: [AT] },
};

describe("a start of a session where it arrived with a tree no record names it on", () => {
	it("tells the session of the tree, steered so it starts no turn, and keeps which arrival it told of", async () => {
		const { workspaces, tree } = arrivedWithTree();
		const handlers = loaded({ workspaces });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(sent).toEqual([
			{
				message: {
					customType: UNRECORDED_TOLD,
					content: unrecordedSaid(SESSION, [{ at: AT, trees: [tree] }]),
					display: true,
					details: { arrivals: [AT] },
				},
				how: { deliverAs: "steer" },
			},
		]);
		expect(said, "its screen is told nothing more").toEqual([]);
	});

	it("tells it nothing again once its log holds that telling", async () => {
		const { workspaces } = arrivedWithTree();
		const handlers = loaded({ workspaces });
		const { ctx } = context("tui", undefined, [toldAlready]);

		await start(handlers, ctx);

		expect(sent).toEqual([]);
	});

	it("tells it nothing where the records name the session on the tree", async () => {
		const { workspaces, tree } = arrivedWithTree();
		const records = folder("records");
		createTreeMemory(records).remember({
			identity: { key: "app", shareable: false },
			path: tree,
			providerId: "carried",
			sessions: [SESSION],
		});
		const handlers = loaded({ workspaces, records });
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(sent).toEqual([]);
	});

	// A reload is of a session this pi already opened and told.
	it("tells it nothing at a reload", async () => {
		const { workspaces } = arrivedWithTree();
		const handlers = loaded({ workspaces });
		const { ctx } = context("tui");

		await start(handlers, ctx, "reload");

		expect(sent).toEqual([]);
	});

	it("starts all the same where the session can't be sent to", async () => {
		const { workspaces } = arrivedWithTree();
		let tried = 0;
		const handlers = loaded({
			workspaces,
			send: () => {
				tried += 1;
				throw new Error("no runtime");
			},
		});
		const { ctx, said } = context("tui");

		await expect(start(handlers, ctx)).resolves.toBeUndefined();

		expect(tried, "it was tried once").toBe(1);
		expect(said).toEqual([]);
	});
});
