import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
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
} from "../../../extensions/observability-workflow/beside.ts";
import type { RunRecord } from "../../../lib/core/observability/types.ts";
import type {
	RunsView,
	SharedRuns,
} from "../../../lib/internal/carry/shared-runs.ts";

const QUEST = "QEST-20261204-RUNS03";
const WRITTEN = "2026-12-04T09:00:00.000Z";
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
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

/** A session's part as `machine`, on the quest here unless on none. */
function besideAs(machine: string, onQuest = true): Beside {
	return createBeside({
		record: async () => (onQuest ? { quest: QUEST, dir: questDir } : undefined),
		machine: () => machine,
		log: (_dir, line) => logged.push(line),
	});
}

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

	it("tell the quest's log nothing of a record that may only be read", async () => {
		mkdirSync(join(questDir, "attachments"));
		chmodSync(join(questDir, "attachments"), 0o500);
		try {
			await besideAs("room-4").keep(run("council-1", "a"), ctx);
		} finally {
			chmodSync(join(questDir, "attachments"), 0o755);
		}

		expect(logged).toEqual([]);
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

		const said = elsewhereSays({ from: [table("room-4", runs)], unread: [] });

		expect(said?.split("\n").filter((line) => line.startsWith("  - "))).toEqual(
			[6, 5, 4, 3, 2].map(
				(at) => `  - fleet-${at}: 1 subagents, 1 passed / 0 failed, $1.0000`,
			),
		);
	});

	it("is nothing where they keep none and every file was read, or for a session on no quest", () => {
		expect(elsewhereSays({ from: [], unread: [] })).toBeUndefined();
		expect(elsewhereSays(undefined)).toBeUndefined();
	});
});
