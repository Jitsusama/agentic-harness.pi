import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Beside,
	createBeside,
	elsewhereSays,
	foundElsewhere,
	fromSays,
	pastSays,
} from "../../../extensions/observability-workflow/beside.ts";
import { withFileLock } from "../../../lib/core/internal/file-lock.ts";
import type { RunRecord } from "../../../lib/core/observability/types.ts";
import type {
	RunsView,
	SharedRuns,
} from "../../../lib/internal/carry/shared-runs.ts";
import { quietFor } from "../../support/until.ts";

const QUEST = "QEST-20261204-RUNS03";
const OTHER = "QEST-20261204-RUNS04";
const WRITTEN = "2026-12-04T09:00:00.000Z";
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
/** What a reading that took all there was says it left out. */
const NONE_PAST = { unopened: 0, tables: 0, unread: 0 };
/** A session: which quest it is on is the resolver's to say here. */
const ctx = {} as ExtensionContext;

/** A subagent's row of the run `runId`, costing `cost`. */
function run(
	runId: string,
	subagentId: string,
	cost: number | null = 1,
	more: Partial<RunRecord> = {},
): RunRecord {
	return {
		runId,
		subagentId,
		kind: "council",
		model: "m",
		persona: "p",
		verifyOutcome: "passed",
		retriesToValid: 0,
		warningCount: 0,
		exitCode: 0,
		tokens: cost === null ? null : ZERO,
		cost: cost === null ? null : { ...ZERO, total: cost },
		startedAt: 0,
		thinkingLevel: null,
		subagentSessionIds: null,
		sessionId: null,
		endedAt: null,
		...more,
	};
}

/** A machine's table as a reader takes it from its file. */
function table(
	machine: string,
	runs: readonly RunRecord[],
	more: Partial<SharedRuns> = {},
): SharedRuns {
	return { quest: QUEST, machine, written: WRITTEN, dropped: 0, runs, ...more };
}

let root: string;
let questDir: string;
let logged: string[];
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "beside-"));
	questDir = join(root, QUEST);
	mkdirSync(questDir);
	writeFileSync(join(questDir, "README.md"), "# A Quest\n");
	logged = [];
});
afterEach(() => {
	chmodSync(questDir, 0o755);
	rmSync(root, { recursive: true, force: true });
});

/**
 * A session's part as `machine`, on the quest here unless on none: a
 * machine a person sits at, unless `worker` says it is a room, whose
 * scratch is then its own.
 */
function besideAs(machine: string, onQuest = true, worker = false): Beside {
	return createBeside({
		record: async () => (onQuest ? { quest: QUEST, dir: questDir } : undefined),
		machine: () => machine,
		log: (_dir, line) => logged.push(line),
		lock: (quest) => join(root, "state", quest),
		worker: () => worker,
		workspaces: () => join(root, worker ? "room-scratch" : "home-scratch"),
	});
}

/** Where a room's node takes its table for the quest home from. */
const roomOutbox = (): string =>
	join(root, "room-scratch", QUEST, "handover", "outbox");

/** Takes what lies in a room's outbox home, as home's node would for `worker`. */
function takeHome(worker: string): void {
	cpSync(
		roomOutbox(),
		join(root, "home-scratch", QUEST, `outbox.from-${worker}`),
		{ recursive: true },
	);
}

// Plan item 19, shown on 4 December: a room wrote its table beside the
// record, which home never takes, so home saw none of a room's runs.
describe("a room's runs", () => {
	it("go home by its node's outbox, and are read there as the room's, sent home", async () => {
		const room = besideAs("room-4", true, true);

		await room.keep(run("fleet-1", "moss"), ctx);
		await room.keep(run("fleet-1", "bird"), ctx);
		takeHome("room-4");
		// Home's copy of the record holds nothing the room wrote.
		rmSync(join(questDir, "attachments"), { recursive: true });

		const view = await besideAs("optimus").elsewhere(ctx);
		expect(view?.from.map((table) => [table.machine, table.sentHome])).toEqual([
			["room-4", true],
		]);
		expect(view?.from[0]?.runs.map((row) => row.subagentId)).toEqual([
			"moss",
			"bird",
		]);
		expect(elsewhereSays(view)).toBe(
			[
				"On this quest's other machines, as each one's run table for it says, beside its record or sent home (read-only here, and in no figure above):",
				`- room-4 (a room, its table sent home), written ${view?.from[0]?.written}: 1 run, 2 subagents, $2.0000`,
				"  - fleet-1: 2 subagents, 2 passed / 0 failed, $2.0000",
				"Pass a runId from one to summarize it.",
			].join("\n"),
		);
		const found = foundElsewhere("fleet-1", view);
		expect(found && fromSays(found)).toBe(
			`As room-4's run table sent home for this quest says, written ${view?.from[0]?.written}: it ran on that machine, and this machine's own table holds none of it.`,
		);
		expect(logged).toEqual([]);
	});

	it("are put in no outbox by a machine a person sits at, which reads none as a room", async () => {
		await besideAs("optimus").keep(run("council-1", "a"), ctx);

		expect(
			existsSync(join(root, "home-scratch")),
			"it wrote in its scratch",
		).toBe(false);

		// A room reads no table as taken from a worker: its node takes none.
		await besideAs("room-4", true, true).keep(run("fleet-1", "moss"), ctx);
		takeHome("room-4");
		cpSync(join(root, "home-scratch"), join(root, "room-scratch"), {
			recursive: true,
			force: false,
		});
		rmSync(join(questDir, "attachments", "runs-from-room-4.json"));
		const view = await besideAs("room-7", true, true).elsewhere(ctx);
		expect(view?.from.map((table) => table.machine)).toEqual(["optimus"]);
	});

	it("tell the quest's log and a reader where the table couldn't be put in the outbox, until it is", async () => {
		mkdirSync(join(root, "room-scratch", QUEST), { recursive: true });
		writeFileSync(join(root, "room-scratch", QUEST, "handover"), "no folder");
		const room = besideAs("room-4", true, true);

		await room.keep(run("fleet-1", "moss"), ctx);
		await room.keep(run("fleet-1", "bird"), ctx);

		expect(await room.unkept(ctx)).toMatch(
			/^This room's runs for this quest are not going home, so they are seen only here: its run table could not be put in the quest's outbox \(the outbox can't be written \(E[A-Z]+\)\)\.$/,
		);
		expect(logged).toHaveLength(1);
		expect(logged[0]).toMatch(
			/^This room's run table for this quest was not put where its node takes it home from: /,
		);

		rmSync(join(root, "room-scratch", QUEST, "handover"));
		await room.keep(run("fleet-2", "moss"), ctx);
		expect(await room.unkept(ctx), "once it was put there").toBeUndefined();
	});

	// The round on #2791, F: a row a room keeps and home refuses hid
	// the room's whole table at home, and the room was told nothing.
	it("tell the quest's log and a reader where home will leave the table unread", async () => {
		const room = besideAs("room-4", true, true);

		await room.keep(
			run("fleet-1", "moss", 1, { persona: "a careful reviewer" }),
			ctx,
		);

		const why =
			"1 of its rows holds a word outside the letters home reads from a room (letters, digits and . _ - / :), or a number below nought";
		expect(await room.unkept(ctx)).toBe(
			`This room's runs for this quest are left unread at home, so they are seen only here: ${why}.`,
		);
		expect(logged).toEqual([
			`This room's run table for this quest will be left unread at home: ${why}.`,
		]);
		takeHome("room-4");
		// Home's copy of the record holds nothing the room wrote.
		rmSync(join(questDir, "attachments"), { recursive: true });
		const view = await besideAs("optimus").elsewhere(ctx);
		expect(view?.from, "what home reads of it").toEqual([]);
		expect(view?.unread.map((file) => file.name)).toEqual([
			"outbox.from-room-4/runs-from-room-4.json",
		]);
	});
});

describe("the change a review round read", () => {
	const change = { repo: "github:acme/widgets", id: "42" };
	/** What `machine`'s table beside the record says, as text. */
	const tableOf = (machine: string): string =>
		readFileSync(
			join(questDir, "attachments", `runs-from-${machine}.json`),
			"utf8",
		);

	it("is named in a room's table, whose ledger goes nowhere", async () => {
		const room = besideAs("room-4", true, true);

		await room.keep(run("council-1", "a", 1, { change }), ctx);

		expect(tableOf("room-4")).toContain(
			'"change":{"repo":"github:acme/widgets","id":"42"}',
		);
	});

	it("is named in no table of a machine a person sits at, which goes out to rooms", async () => {
		await besideAs("optimus").keep(run("council-1", "a", 1, { change }), ctx);

		expect(tableOf("optimus")).toContain('"runId":"council-1"');
		expect(tableOf("optimus")).not.toContain("change");
		expect(tableOf("optimus")).not.toContain("acme/widgets");
	});
});

describe("a session's runs, kept beside its quest's record", () => {
	it("are what the quest's other machines read, every row of a round that ends at once", async () => {
		const room = besideAs("room-4");
		const rows = ["a", "b", "c", "d", "judge"].map((id) =>
			run("council-1", id),
		);

		await Promise.all(rows.map((row) => room.keep(row, ctx)));

		const view = await besideAs("optimus").elsewhere(ctx);
		expect(view?.from.map((from) => from.machine)).toEqual(["room-4"]);
		expect(view?.from[0]?.runs.map((row) => row.subagentId).sort()).toEqual([
			"a",
			"b",
			"c",
			"d",
			"judge",
		]);
		expect(logged).toEqual([]);
	});

	it("are kept nowhere for a session on no quest, or one whose session isn't known", async () => {
		await besideAs("room-4", false).keep(run("council-1", "a"), ctx);
		await besideAs("room-4").keep(run("council-1", "a"), null);

		expect(await besideAs("optimus").elsewhere(ctx)).toEqual({
			from: [],
			unread: [],
			past: NONE_PAST,
		});
		expect(await besideAs("optimus", false).elsewhere(ctx)).toBeUndefined();
	});

	it("tell the quest's log once why a run wasn't kept, and again only when that changes", async () => {
		writeFileSync(join(questDir, "attachments"), "no folder");
		const room = besideAs("room-4");

		await room.keep(run("council-1", "a"), ctx);
		await room.keep(run("council-1", "b"), ctx);
		rmSync(join(questDir, "attachments"));
		await room.keep(run("council-1", "c"), ctx);
		rmSync(join(questDir, "attachments"), { recursive: true });
		writeFileSync(join(questDir, "attachments"), "no folder");
		await room.keep(run("council-1", "d"), ctx);

		const unkept =
			"A run was not added to this quest's run table for its other machines: the record can't be written: attachments beside the record is a link or no folder, so nothing is written through it.";
		expect(logged).toEqual([unkept, unkept]);
	});

	// Root writes whatever a folder's mode says, so the refusal this test
	// needs can't be had as root; the builders and CI run it as a user.
	it.skipIf(process.getuid?.() === 0)(
		"tell the quest's log nothing of a record that may only be read, and a reader that they don't reach it",
		async () => {
			mkdirSync(join(questDir, "attachments"));
			chmodSync(join(questDir, "attachments"), 0o500);
			const room = besideAs("room-4");
			try {
				await room.keep(run("council-1", "a"), ctx);
			} finally {
				chmodSync(join(questDir, "attachments"), 0o755);
			}

			expect(logged).toEqual([]);
			expect(await room.unkept(ctx)).toBe(
				"This machine's runs for this quest are not reaching its record, so its other machines don't see them: the record may only be read on this machine.",
			);
		},
	);

	// The round on #2737, E: nothing a reader asks said that runs
	// weren't travelling.
	it("tell a reader why runs aren't reaching the record, until one does", async () => {
		writeFileSync(join(questDir, "attachments"), "no folder");
		const room = besideAs("room-4");
		expect(await room.unkept(ctx), "before any was tried").toBeUndefined();

		await room.keep(run("council-1", "a"), ctx);
		expect(await room.unkept(ctx)).toBe(
			"This machine's runs for this quest are not reaching its record, so its other machines don't see them: the record can't be written: attachments beside the record is a link or no folder, so nothing is written through it.",
		);

		rmSync(join(questDir, "attachments"));
		await room.keep(run("council-1", "b"), ctx);
		expect(await room.unkept(ctx), "after one was kept").toBeUndefined();
		expect(
			await besideAs("room-4", false).unkept(ctx),
			"on no quest",
		).toBeUndefined();
	});

	// The round on #2755, D: runs no file may hold ask nothing of the
	// record, and were said as though it had been found sound.
	it("go on telling a reader that none reach the record where the next are runs no file may hold", async () => {
		writeFileSync(join(questDir, "attachments"), "no folder");
		const room = besideAs("room-4");
		await room.keep(run("council-1", "a"), ctx);
		const none = await room.unkept(ctx);

		await room.keep(run("not an id", "b"), ctx);

		expect(none).toContain("are not reaching its record");
		expect(await room.unkept(ctx), "as the last write found").toBe(none);
	});

	it("tell a reader of runs a file can't hold, which were left out of a write", async () => {
		const room = besideAs("room-4");

		await Promise.all([
			room.keep(run("council-1", "a"), ctx),
			room.keep(run("not an id", "b"), ctx),
			room.keep(run("council-1", "c"), ctx),
		]);

		const view = await besideAs("optimus").elsewhere(ctx);
		expect(view?.from[0]?.runs.map((row) => row.subagentId)).toEqual([
			"a",
			"c",
		]);
		// The round on #2739, D: one such run read as none reaching it.
		expect(await room.unkept(ctx)).toBe(
			"Some of this machine's runs for this quest were left out of its record, where its other machines read them: 1 of those last recorded is no run a file may hold.",
		);
	});

	it("tell a reader the same of a run a file can't hold that was recorded alone", async () => {
		const room = besideAs("room-4");

		await room.keep(run("not an id", "b"), ctx);

		expect(await room.unkept(ctx)).toBe(
			"Some of this machine's runs for this quest were left out of its record, where its other machines read them: none of those last recorded is a run a file may hold.",
		);
		expect(logged).toEqual([
			"A run was not added to this quest's run table for its other machines: none of those last recorded is a run a file may hold.",
		]);
	});

	/** A session's part as room-4 that counts the writes it makes. */
	function counted(): { room: Beside; writes: () => number } {
		let writes = 0;
		const room = createBeside({
			record: async () => ({ quest: QUEST, dir: questDir }),
			machine: () => "room-4",
			log: (_dir, line) => logged.push(line),
			lock: (quest) => {
				writes += 1;
				return join(root, "state", quest);
			},
		});
		return { room, writes: () => writes };
	}

	// The round on #2737, D: each row of a round took the lock and wrote
	// the file anew.
	it("write a round's rows that end at once in one write", async () => {
		const { room, writes } = counted();

		await Promise.all(
			["a", "b", "c", "d", "judge"].map((id) =>
				room.keep(run("council-1", id), ctx),
			),
		);

		expect(writes()).toBe(1);
		expect(
			(await besideAs("optimus").elsewhere(ctx))?.from[0]?.runs,
		).toHaveLength(5);
	});

	// The round on #2739, E: the case above records nothing while a
	// write is under way, which this one does.
	it("write the rows recorded while a write is under way together, in the next", async () => {
		const { room, writes } = counted();
		mkdirSync(join(root, "state"), { recursive: true });

		const kept = await withFileLock(join(root, "state", QUEST), async () => {
			const first = room.keep(run("council-1", "a"), ctx);
			// The lock is asked for again every 20 ms: five of those go by,
			// and the first write waits on it.
			await quietFor(20);
			const rest = ["b", "c", "d", "judge"].map((id) =>
				room.keep(run("council-1", id), ctx),
			);
			return { all: Promise.all([first, ...rest]) };
		});
		await kept.all;

		expect(writes()).toBe(2);
		expect(
			(await besideAs("optimus").elsewhere(ctx))?.from[0]?.runs,
		).toHaveLength(5);
	});

	// The same round, A: the quest was asked for as the write came, once
	// for every run that waited.
	it("go each to the quest its session was on as it was recorded", async () => {
		const otherDir = join(root, OTHER);
		mkdirSync(otherDir);
		mkdirSync(join(root, "state"), { recursive: true });
		let on = { quest: QUEST, dir: questDir };
		const room = createBeside({
			record: async () => on,
			machine: () => "room-4",
			log: (_dir, line) => logged.push(line),
			lock: (quest) => join(root, "state", quest),
		});
		const reader = (quest: string, dir: string) =>
			createBeside({
				record: async () => ({ quest, dir }),
				machine: () => "optimus",
			}).elsewhere(ctx);

		const kept = await withFileLock(join(root, "state", QUEST), async () => {
			const first = room.keep(run("council-1", "a"), ctx);
			await quietFor(20);
			const second = room.keep(run("council-1", "b"), ctx);
			on = { quest: OTHER, dir: otherDir };
			const third = room.keep(run("council-2", "a"), ctx);
			return { all: Promise.all([first, second, third]) };
		});
		await kept.all;

		expect(
			(await reader(QUEST, questDir))?.from[0]?.runs.map(
				(row) => row.subagentId,
			),
		).toEqual(["a", "b"]);
		expect(
			(await reader(OTHER, otherDir))?.from[0]?.runs.map((row) => row.runId),
		).toEqual(["council-2"]);
	});

	it("fail nothing where the record can't be found", async () => {
		const lost = createBeside({
			record: async () => {
				throw new Error("no config");
			},
			machine: () => "room-4",
			log: (_dir, line) => logged.push(line),
		});

		await expect(
			lost.keep(run("council-1", "a"), ctx),
		).resolves.toBeUndefined();
		expect(await lost.elsewhere(ctx)).toBeUndefined();
	});
});

describe("a run this machine doesn't hold", () => {
	const view: RunsView = {
		from: [
			table("room-7", [run("council-2", "a")]),
			table("room-4", [run("council-1", "a", 2), run("council-1", "b", 3)]),
		],
		unread: [],
		past: NONE_PAST,
	};

	it("is summed from the table of the quest's machine that holds it, and said as that machine's", () => {
		const found = foundElsewhere("council-1", view);

		expect(found).toMatchObject({
			machine: "room-4",
			written: WRITTEN,
			summary: { runId: "council-1", subagentCount: 2, cost: { total: 5 } },
		});
		expect(found && fromSays(found)).toBe(
			`As room-4's run table beside this quest's record says, written ${WRITTEN}: it ran on that machine, and this machine's own table holds none of it.`,
		);
	});

	it("is said from a table beside the record before one sent home, whichever was written last", () => {
		const sent = {
			...table("room-4", [run("council-1", "forged", 9)]),
			written: new Date(Date.parse(WRITTEN) + 60_000).toISOString(),
			sentHome: true as const,
		};

		const found = foundElsewhere("council-1", {
			...view,
			from: [sent, ...view.from],
		});

		expect(found).toMatchObject({
			machine: "room-4",
			written: WRITTEN,
			summary: { subagentCount: 2, cost: { total: 5 } },
		});
		expect(found?.sentHome, "said as sent home").toBeUndefined();
		expect(
			foundElsewhere("council-1", { ...view, from: [sent] })?.sentHome,
			"a run only a sent table holds is said from it",
		).toBe(true);
	});

	// The round on #2791, B: a sent table said the run though a table
	// beside the record was there and not read, and it read as the whole.
	it("is said as unchecked from a table sent home where not every table beside the record was read", () => {
		const sent = {
			...table("room-4", [run("fleet-1", "moss")]),
			sentHome: true as const,
		};
		const read = { from: [sent], unread: [], past: NONE_PAST };
		const unread = {
			...read,
			unread: [{ name: "runs-from-room-4.json", why: "it is no JSON" }],
		};

		expect(foundElsewhere("fleet-1", read)?.unchecked).toBeUndefined();
		// The hold on #2795: what was sent home and left out says
		// nothing of the tables beside the record.
		expect(
			foundElsewhere("fleet-1", {
				...read,
				unread: [
					{ name: "outbox.from-room-7/runs-from-room-7.json", why: "x" },
				],
				past: { unopened: 3, tables: 2, unread: 1 },
				sentPast: { unopened: 3, tables: 2, unread: 1 },
			})?.unchecked,
			"only sent tables were unread or left out",
		).toBeUndefined();
		expect(
			foundElsewhere("fleet-1", {
				...read,
				past: { unopened: 3, tables: 3, unread: 1 },
				sentPast: { unopened: 3, tables: 2, unread: 1 },
			})?.unchecked,
			"a table beside the record was left out too",
		).toBe(true);
		const found = foundElsewhere("fleet-1", unread);
		expect(found && fromSays(found)).toBe(
			`As room-4's run table sent home for this quest says, written ${WRITTEN}: it ran on that machine, and this machine's own table holds none of it. Not every run table beside this quest's record was read, so none there is known to say otherwise.`,
		);
	});

	// The same round's G: a scratch that couldn't be listed was told as
	// a file beside the record.
	it("is told apart from a scratch no sent table could be found in", () => {
		expect(
			elsewhereSays({
				from: [],
				unread: [{ name: "outbox.from-*", why: "it can't be read (EACCES)" }],
				past: NONE_PAST,
			}),
		).toBe(
			"No run table a room sent home for this quest was read: the quest's scratch could not be listed (it can't be read (EACCES)).",
		);
	});

	it("is found nowhere where no machine's table holds it, or none was read", () => {
		expect(foundElsewhere("council-9", view)).toBeUndefined();
		expect(foundElsewhere("council-1", undefined)).toBeUndefined();
	});
});

describe("what a digest says of the quest's other machines", () => {
	it("is each machine's table, apart from this machine's own figures, with its latest runs named", () => {
		const view: RunsView = {
			from: [
				table(
					"room-4",
					[
						run("council-1", "a", 2),
						run("council-1", "b", null, { verifyOutcome: "failed" }),
						run("fleet-2", "a", 0.5, { startedAt: 10 }),
					],
					{ dropped: 1 },
				),
				table("room-7", [run("council-3", "a")]),
			],
			unread: [{ name: "runs-from-mars.json", why: "it isn't JSON" }],
			past: NONE_PAST,
		};

		expect(elsewhereSays(view)).toBe(
			[
				"On this quest's other machines, as each one's run table beside its record says (read-only here, and in no figure above):",
				`- room-4, written ${WRITTEN}: 2 runs, 3 subagents, $2.5000 (1 unmetered, so a lower bound); 1 older row is no longer in it`,
				"  - fleet-2: 1 subagents, 1 passed / 0 failed, $0.5000",
				"  - council-1: 2 subagents, 1 passed / 1 failed, $2.0000",
				`- room-7, written ${WRITTEN}: 1 run, 1 subagents, $1.0000`,
				"  - council-3: 1 subagents, 1 passed / 0 failed, $1.0000",
				"Pass a runId from one to summarize it.",
				"runs-from-mars.json beside this quest's record was not read: it isn't JSON.",
			].join("\n"),
		);
	});

	it("names no more than a machine's five latest runs", () => {
		const runs = Array.from({ length: 7 }, (_, at) =>
			run(`fleet-${at}`, "a", 1, { startedAt: at }),
		);

		const said = elsewhereSays({
			from: [table("room-4", runs)],
			unread: [],
			past: NONE_PAST,
		});

		expect(said?.split("\n").filter((line) => line.startsWith("  - "))).toEqual(
			[6, 5, 4, 3, 2].map(
				(at) => `  - fleet-${at}: 1 subagents, 1 passed / 0 failed, $1.0000`,
			),
		);
	});

	// The round on #2737, C: every machine's runs were named, some
	// eighty lines of what other machines chose to write.
	it("names the runs of the three machines written last, and says the rest in a line each", () => {
		const said = elsewhereSays({
			from: [4, 5, 6, 7, 8].map((at) =>
				table(`room-${at}`, [run(`fleet-${at}`, "a")]),
			),
			unread: [],
			past: NONE_PAST,
		});

		expect(said?.split("\n").filter((line) => line.startsWith("  - "))).toEqual(
			[4, 5, 6].map(
				(at) => `  - fleet-${at}: 1 subagents, 1 passed / 0 failed, $1.0000`,
			),
		);
		expect(
			said?.split("\n").filter((line) => line.startsWith("- ")),
		).toHaveLength(5);
	});

	// The same round, B: a reading that left some out read as the whole.
	it("says what a reading left out, after what it took", () => {
		const said = elsewhereSays({
			from: [table("room-4", [run("fleet-1", "a")])],
			unread: [],
			past: { unopened: 7, tables: 1, unread: 56 },
		});

		expect(said?.split("\n").at(-1)).toBe(
			"Not all of what lies beside this quest's record was taken: 7 more files named as run tables were not opened; 1 more table, written before those read, was left out; 56 more files could not be read. A run not found here may be in one of them.",
		);
		expect(
			pastSays({ from: [], unread: [], past: { ...NONE_PAST, unopened: 1 } }),
		).toBe(
			"Not all of what lies beside this quest's record was taken: 1 more file named as a run table was not opened. A run not found here may be in one of them.",
		);
	});

	it("is nothing where they keep none and every file was read, or for a session on no quest", () => {
		expect(
			elsewhereSays({ from: [], unread: [], past: NONE_PAST }),
		).toBeUndefined();
		expect(elsewhereSays(undefined)).toBeUndefined();
		expect(pastSays(undefined)).toBeUndefined();
	});
});
