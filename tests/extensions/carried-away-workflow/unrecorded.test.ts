/**
 * A session that starts where it arrived is told, once for each
 * arrival, of the trees that arrival put in place and the work tool's
 * records don't name it on: a pi-carry older than the harness its pi
 * runs writes no such record and says nothing of that, and a carry
 * onward then leaves each such tree behind. Its log keeps that each
 * arrival was looked at, so the records are read for it once.
 */
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	utimesSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	arrivalRecordOf,
	recordArrival,
} from "../../../lib/internal/carry/arrival-record.ts";
import {
	UNRECORDED_LOOKED as LOOKED,
	UNRECORDED_TOLD,
	unrecordedSaid,
} from "../../../lib/internal/carry/arrival-unrecorded.ts";
import {
	appended,
	carried,
	context,
	exitListenersOf,
	folder,
	LEFT,
	loaded,
	on,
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

/** That the arrival at `AT` was looked at, as a log keeps it. */
const lookedAlready = {
	type: "custom",
	customType: LOOKED,
	data: { arrivals: [AT] },
};

/** Writes the work tool's record of a tree at `path`, naming the session on it. */
async function recorded(records: string, path: string, key = "app") {
	await createTreeMemory(records).remember({
		identity: { key, shareable: false },
		path,
		providerId: "carried",
		sessions: [SESSION],
	});
}

describe("a start of a session where it arrived with a tree no record names it on", () => {
	it("tells the session of the tree, starting no turn and steering into none, and keeps which arrival it looked at", async () => {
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
				how: { triggerTurn: false },
			},
		]);
		expect(appended).toEqual([{ type: LOOKED, data: { arrivals: [AT] } }]);
		expect(said, "its screen is told nothing more").toEqual([]);
	});

	// A log's messages go from a host's view of it at a compaction; an
	// entry kept as state stays, and is what says an arrival was looked at.
	it("tells it nothing again once its log holds that the arrival was looked at", async () => {
		const { workspaces } = arrivedWithTree();
		const handlers = loaded({ workspaces });
		const { ctx } = context("tui", undefined, [lookedAlready]);

		await start(handlers, ctx);

		expect(sent).toEqual([]);
		expect(appended, "nor is it kept again").toEqual([]);
	});

	it("tells it nothing where the records name the session on the tree, and keeps that it looked", async () => {
		const { workspaces, tree } = arrivedWithTree();
		const records = folder("records");
		await recorded(records, tree);
		const handlers = loaded({ workspaces, records });
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(sent).toEqual([]);
		expect(
			appended,
			"so no later start reads the records for that arrival",
		).toEqual([{ type: LOOKED, data: { arrivals: [AT] } }]);
	});

	// Records that can't be looked at name nobody, and say nothing either.
	// Root reads through any mode; unrecorded-late.test.ts holds the
	// same for any account, by a reading that fails.
	it.skipIf(process.getuid?.() === 0)(
		"tells it nothing where the records can't be read, and keeps nothing, so the next start looks again",
		async () => {
			const { workspaces } = arrivedWithTree();
			const locked = folder("locked");
			const records = join(locked, "records");
			mkdirSync(records);
			const handlers = loaded({ workspaces, records });
			const { ctx } = context("tui");
			chmodSync(locked, 0o000);

			try {
				await expect(start(handlers, ctx)).resolves.toBeUndefined();
			} finally {
				chmodSync(locked, 0o700);
			}

			expect(sent).toEqual([]);
			expect(appended).toEqual([]);
		},
	);

	// It says only: the look leaves every record as it was, one whose
	// tree's folder isn't there just now among them.
	it("leaves the records as they were", async () => {
		const { workspaces, tree } = arrivedWithTree();
		const records = folder("records");
		await recorded(records, tree);
		const away = join(folder("disk"), "away");
		mkdirSync(away);
		await recorded(records, away, "away");
		const before = readdirSync(records).sort();
		expect(before.length, "the records there before").toBeGreaterThan(1);
		rmSync(away, { recursive: true });
		const handlers = loaded({ workspaces, records });
		const { ctx } = context("tui");

		await start(handlers, ctx);

		expect(readdirSync(records).sort()).toEqual(before);
		expect(existsSync(tree), "and the tree stands").toBe(true);
	});

	// Its log here has left: a message written into it would be in no
	// copy that went. The arrival is from before that carry, as its
	// record's own time on disk says.
	it("tells it nothing at a start that is turned away, of a session that runs elsewhere now", async () => {
		const workspaces = carried();
		const tree = join(folder("disk"), "app");
		mkdirSync(tree);
		const before = LEFT - 60 * 60_000;
		recordArrival(join(workspaces, QUEST), SESSION, {
			at: new Date(before).toISOString(),
			from: "/handover/desk",
			whole: true,
			said: [{ kind: "tree", path: tree, branch: "main", did: "cloned" }],
		});
		utimesSync(
			arrivalRecordOf(join(workspaces, QUEST), SESSION),
			before / 1000,
			before / 1000,
		);
		const handlers = loaded({ workspaces, rows: [on("penelope")] });
		const { ctx, said } = context("tui");

		await exitListenersOf(async () => start(handlers, ctx));

		expect(said, "it is turned away").toHaveLength(1);
		expect(sent).toEqual([]);
		expect(appended).toEqual([]);
	});

	// A reload is of a session this pi already opened and told.
	it("tells it nothing at a reload", async () => {
		const { workspaces } = arrivedWithTree();
		const handlers = loaded({ workspaces });
		const { ctx } = context("tui");

		await start(handlers, ctx, "reload");

		expect(sent).toEqual([]);
		expect(appended).toEqual([]);
	});

	it("starts all the same where the session can't be sent to, saying so, and keeps nothing, so it is told next time", async () => {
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
		expect(appended).toEqual([]);
		expect(said).toEqual([
			{
				line: `carried-away: ${SESSION}: the look for trees its arrival left unrecorded failed, so it starts untold of any and its next start looks again: no runtime`,
				kind: "warning",
			},
		]);
	});
});
