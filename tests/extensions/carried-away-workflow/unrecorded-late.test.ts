/**
 * A start's look at the work tool's records for the trees its session
 * holds, where the reading runs long. The start waits on it only a
 * little while and the look runs on, asked as a carry asks it, so a
 * carry of the session asked meanwhile shares that reading rather
 * than being refused for one a start cut short. What it finds is
 * told when it lands, to the session this pi still runs.
 */
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordArrival } from "../../../lib/internal/carry/arrival-record.ts";
import {
	UNRECORDED_LOOKED as LOOKED,
	UNRECORDED_TOLD,
} from "../../../lib/internal/carry/arrival-unrecorded.ts";
import { letIn, turnAway } from "../../../lib/internal/session/turned-away.ts";
import {
	appended,
	context,
	folder,
	loaded,
	putBack,
	QUEST,
	SESSION,
	sent,
	start,
} from "./support/pi.ts";

// What the records are asked with, and what answers in their place
// while a test sets it.
const reading = vi.hoisted(() => ({
	asked: [] as unknown[][],
	answer: undefined as Promise<string[]> | undefined,
}));
vi.mock("../../../lib/internal/work-records.ts", async (importOriginal) => {
	const records =
		await importOriginal<
			typeof import("../../../lib/internal/work-records.ts")
		>();
	return {
		...records,
		treesHeldByNow: async (
			...args: Parameters<typeof records.treesHeldByNow>
		) => {
			reading.asked.push(args);
			return reading.answer ?? records.treesHeldByNow(...args);
		},
	};
});

afterEach(() => {
	reading.asked.length = 0;
	reading.answer = undefined;
	letIn(SESSION);
	putBack();
});

const AT = "2026-12-09T10:00:00.000Z";

/** Quests' scratch where the session's arrival recorded a tree it cloned, which stands. */
function arrivedWithTree(): string {
	const workspaces = folder("workspaces");
	const tree = join(folder("disk"), "app");
	mkdirSync(tree);
	recordArrival(join(workspaces, QUEST), SESSION, {
		at: AT,
		from: "/handover/desk",
		whole: true,
		said: [{ kind: "tree", path: tree, branch: "main", did: "cloned" }],
	});
	return workspaces;
}

/** A reading of the records that lands when the test says, with what it says. */
function slowReading() {
	let land: (held: string[]) => void = () => undefined;
	let fail: (why: Error) => void = () => undefined;
	reading.answer = new Promise<string[]>((done, refuse) => {
		land = done;
		fail = refuse;
	});
	return { land, fail };
}

/** A turn of the event loop, for what a landed reading does next. */
const turn = () => new Promise((done) => setImmediate(done));

/**
 * Whether `starting` ended within a while far longer than the wait a
 * test gave its look, so a start held on the reading fails by name
 * rather than by the test's own clock.
 */
async function ended(starting: unknown): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const held = new Promise<false>((done) => {
		timer = setTimeout(() => done(false), 1_000);
	});
	try {
		return await Promise.race([
			Promise.resolve(starting).then(() => true as const),
			held,
		]);
	} finally {
		clearTimeout(timer);
	}
}

describe("a start's look at the records for an arrival's trees", () => {
	// A bound of the start's own cuts the reading short for whoever asks
	// next: until it ends, a carry's ask for the same session refuses.
	it("asks the records as a carry asks them, with no bound of its own", async () => {
		const workspaces = arrivedWithTree();
		const records = folder("records");
		const { ctx } = context("tui");

		await start(loaded({ workspaces, records }), ctx);

		expect(reading.asked).toEqual([[SESSION, records]]);
	});

	it("holds the start no longer than its wait, telling nothing yet, and tells the session once the reading lands", async () => {
		const workspaces = arrivedWithTree();
		const { land } = slowReading();
		const { ctx } = context("tui");

		const started = await ended(start(loaded({ workspaces, lookMs: 5 }), ctx));

		expect(started, "the start went on").toBe(true);
		expect(sent, "untold while the reading runs").toEqual([]);
		expect(appended).toEqual([]);

		land([]);
		await turn();

		expect(sent).toHaveLength(1);
		expect(sent[0]).toMatchObject({
			message: { customType: UNRECORDED_TOLD, details: { arrivals: [AT] } },
			how: { triggerTurn: false },
		});
		expect(appended).toEqual([{ type: LOOKED, data: { arrivals: [AT] } }]);
	});

	// Its log here is leaving: a message written into it now would be in
	// no copy that went, and the arrival is looked at where it lands.
	it("says and keeps nothing where a carry of the session is under way as the reading lands", async () => {
		const workspaces = arrivedWithTree();
		const { land } = slowReading();
		const { ctx } = context("tui");
		await ended(start(loaded({ workspaces, lookMs: 5 }), ctx));

		const back = turnAway(SESSION, "its carry is under way", {
			while: () => true,
		});
		land([]);
		await turn();
		back();

		expect(sent).toEqual([]);
		expect(appended).toEqual([]);
	});

	// Its carry wrote its done file while the reading ran: the session
	// went, and the log here is the copy that stays behind.
	it.each([
		["has left", { until: () => false }],
		["was turned away for good", undefined],
	])(
		"says and keeps nothing where the session %s by the time the reading lands",
		async (_, stays) => {
			const workspaces = arrivedWithTree();
			const { land } = slowReading();
			const { ctx } = context("tui");
			await ended(start(loaded({ workspaces, lookMs: 5 }), ctx));

			const back = turnAway(SESSION, "it left for another machine", stays);
			land([]);
			await turn();
			back();

			expect(sent).toEqual([]);
			expect(appended).toEqual([]);
		},
	);

	// A reload starts the session again in the same pi while the first
	// start's reading still runs: both share it, and one tells.
	it("tells once where two starts of the session share one reading", async () => {
		const workspaces = arrivedWithTree();
		const { land } = slowReading();
		const { ctx } = context("tui");
		ctx.sessionManager.getEntries = () =>
			appended.map(({ type, data }) => ({
				type: "custom",
				customType: type,
				data,
			}));
		const pi = loaded({ workspaces, lookMs: 5 });
		await ended(start(pi, ctx));
		await ended(start(pi, ctx));

		land([]);
		await turn();

		expect(sent).toHaveLength(1);
		expect(appended).toEqual([{ type: LOOKED, data: { arrivals: [AT] } }]);
	});

	it("says and keeps nothing where the pi runs another session as the reading lands", async () => {
		const workspaces = arrivedWithTree();
		const { land } = slowReading();
		const { ctx } = context("tui");
		await ended(start(loaded({ workspaces, lookMs: 5 }), ctx));

		ctx.sessionManager.getSessionId = () => "01a19111-another";
		land([]);
		await turn();

		expect(sent).toEqual([]);
		expect(appended).toEqual([]);
	});

	it("says and keeps nothing where the reading fails after the start went on, and nothing is thrown", async () => {
		const workspaces = arrivedWithTree();
		const { fail } = slowReading();
		const { ctx } = context("tui");
		await ended(start(loaded({ workspaces, lookMs: 5 }), ctx));

		fail(new Error("the tree records weren't read in 60000 ms"));
		await turn();

		expect(sent).toEqual([]);
		expect(appended).toEqual([]);
	});

	// A look that failed and said so nowhere left nobody to know that
	// the session started untold.
	it("says why its look failed on standard error, where no screen draws over it", async () => {
		const workspaces = arrivedWithTree();
		reading.answer = Promise.reject(new Error("the records folder is gone"));
		const stderr = vi
			.spyOn(process.stderr, "write")
			.mockImplementation(() => true);
		const { ctx } = context("print");

		await start(loaded({ workspaces }), ctx);

		expect(stderr.mock.calls.map(([line]) => String(line))).toEqual([
			`carried-away: ${SESSION}: the look for trees its arrival left unrecorded failed, so it starts untold of any and its next start looks again: the records folder is gone\n`,
		]);
	});

	it("says why its look failed to the person, where a screen is there", async () => {
		const workspaces = arrivedWithTree();
		reading.answer = Promise.reject(new Error("the records folder is gone"));
		const stderr = vi
			.spyOn(process.stderr, "write")
			.mockImplementation(() => true);
		const { ctx, said } = context("tui");

		await start(loaded({ workspaces }), ctx);

		expect(said).toEqual([
			{
				line: `carried-away: ${SESSION}: the look for trees its arrival left unrecorded failed, so it starts untold of any and its next start looks again: the records folder is gone`,
				kind: "warning",
			},
		]);
		expect(stderr).not.toHaveBeenCalled();
	});

	// Whatever account runs it: records that can't be read name nobody.
	it("starts untold where the records can't be read, keeping nothing, so the next start looks again", async () => {
		const workspaces = arrivedWithTree();
		reading.answer = Promise.reject(new Error("the records folder is gone"));
		const { ctx } = context("tui");

		await expect(start(loaded({ workspaces }), ctx)).resolves.toBeUndefined();

		expect(sent).toEqual([]);
		expect(appended).toEqual([]);
	});

	// No record was ever written here: nothing names the session on it.
	it("tells the session of the tree where no records folder stands", async () => {
		const workspaces = arrivedWithTree();
		const records = folder("records");
		rmSync(records, { recursive: true });
		const { ctx } = context("tui");

		await start(loaded({ workspaces, records }), ctx);

		expect(sent).toHaveLength(1);
		expect(appended).toEqual([{ type: LOOKED, data: { arrivals: [AT] } }]);
	});
});
