import { execFileSync } from "node:child_process";
import {
	chmodSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { queueFolder } from "../../../../lib/internal/priority/folder.ts";
import {
	GATE_QUEUE,
	type GateLine,
	gateLineIn,
	gateLineOf,
	placedInGateLine,
} from "../../../../lib/internal/priority/gate-line.ts";
import {
	type Job,
	nextTurn,
	RAMP_MS,
} from "../../../../lib/internal/priority/queue.ts";
import { until } from "../../../support/until.ts";
import {
	job as asked,
	dir,
	freshFolderEachTest,
	NOW as KEPT_AT,
	processes,
	ROOMY as ROOMY_HERE,
	record,
	shellSays,
} from "./queue-folder.ts";
import { job, NOW, ROOMY, startedAgo } from "./queue-line.ts";

/**
 * How far past a file's change the clock goes before the next, well past
 * the kernel's coarse clock a file's times are taken from.
 */
const CLOCK_STEP_MS = 50;

/**
 * Make the gate's queue folder at `path` as the gate makes it, 0755,
 * set outright so the umask can't decide it: under umask 002 a folder
 * a group may write reads as none of the gate's (council 000151, C).
 */
function gateFolder(path: string): void {
	mkdirSync(path, { mode: 0o755 });
	chmodSync(path, 0o755);
}

/** A walk of World's objects, fetching a branch, with `over` laid over it. */
const walk = (id: string, over: Partial<Job> = {}): Job =>
	job(id, {
		kind: "world-walk",
		what: "git fetch origin refs/heads/x",
		walk: "other",
		...over,
	});

/** A walk long past its ramp and its minute to settle. */
const long = startedAgo(RAMP_MS + 60_000);

/** A machine calm enough for two walks at once. */
const calm = { ...ROOMY, availableGib: 100, memoryFullMinute: 0 };

describe("World's push gate's line of walks", () => {
	it("reads who waits and who holds the turn from the tickets' names", () => {
		// As queue.rs names them: `class.placed.pid`, and `held.` before it
		// once it holds the turn, written under a leading dot first.
		expect(
			gateLineOf([
				"held.2.01796126885293940467.2433160",
				"1.01796126885293940999.2433170",
				"0.01796126885293941000.2433180",
				".1.01796126885293941001.2433190",
				"notes",
				"1.x.y.0",
				"3.01796126885293941002.2433200",
				"1.01796126885293941003.0x1f4",
				"1.01796126885293941004.1",
			]),
		).toEqual({ waiting: [2433170, 2433180], holding: [2433160] });
	});

	it("reads the line from the runtime folder, and none where it keeps none", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const startOf = (pid: number) => (pid === 500 ? 7 : undefined);
		try {
			expect(gateLineIn(runtime, startOf)).toBeUndefined();
			gateFolder(join(runtime, GATE_QUEUE));
			const held = join(runtime, GATE_QUEUE, "held.2.1.500");
			writeFileSync(held, "500 7 git\n");
			expect(gateLineIn(runtime, startOf)).toEqual({
				waiting: [],
				holding: [500],
				turnSince: lstatSync(held).ctimeMs,
			});
			expect(gateLineIn(undefined, startOf)).toBeUndefined();
			expect(
				gateLineIn(relative(process.cwd(), runtime), startOf),
				"the same folder, named from wherever pi runs",
			).toBeUndefined();
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("reads when the gate gave its turn from the held ticket's rename, and from no other", async () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const folder = join(runtime, GATE_QUEUE);
		const startOf = (pid: number) => (pid === 400 || pid === 500 ? 7 : 1);
		try {
			gateFolder(folder);
			writeFileSync(join(folder, "2.1.500"), "500 7 git\n");
			writeFileSync(join(folder, "2.2.400"), "400 7 git\n");
			writeFileSync(join(folder, "held.2.0.600"), "600 7 git\n");
			expect(
				gateLineIn(runtime, startOf)?.turnSince,
				"waiting tickets, and a held one whose waiter has gone, give no time",
			).toBeUndefined();
			// Written long ago, and its change before the rename left behind,
			// so neither the write's time nor a rename that kept the ctime
			// can pass for the turn.
			const waiting = join(folder, "2.1.500");
			const longAgo = new Date("2000-01-01T00:00:00Z");
			utimesSync(waiting, longAgo, longAgo);
			const before = lstatSync(waiting).ctimeMs;
			await until(
				"the clock to pass the waiting ticket's change",
				() => Date.now() > before + CLOCK_STEP_MS,
			);
			// As queue.rs takes the turn: the waiting ticket renamed held.
			renameSync(waiting, join(folder, "held.2.1.500"));
			const held = lstatSync(join(folder, "held.2.1.500"));
			expect(held.ctimeMs, "the rename moved the ctime").toBeGreaterThan(
				before,
			);
			expect(gateLineIn(runtime, startOf)?.turnSince).toBe(held.ctimeMs);
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("counts no ticket whose waiter has gone, or whose pid another took", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const queue = join(runtime, GATE_QUEUE);
		// 500 runs from tick 7; 600 has gone; 700 is a later process than
		// the one that placed its ticket at tick 3; 800 and 900 run, though
		// their tickets don't say so; this process reads its own start.
		const starts: Record<number, number> = {
			500: 7,
			700: 9,
			800: 7,
			900: 5,
			[process.pid]: 1,
		};
		const startOf = (pid: number) => starts[pid];
		try {
			gateFolder(queue);
			writeFileSync(join(queue, "1.1.500"), "500 7 a\n");
			writeFileSync(join(queue, "held.2.2.600"), "600 5 b\n");
			writeFileSync(join(queue, "held.2.3.700"), "700 3 c\n");
			writeFileSync(join(queue, "1.4.800"), "801 7 d\n");
			writeFileSync(join(queue, "1.5.900"), "");
			expect(gateLineIn(runtime, startOf)).toEqual({
				waiting: [500],
				holding: [],
			});
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("keeps a held ticket it can't show dead, and reads no file that isn't one", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const queue = join(runtime, GATE_QUEUE);
		// 1000, 1100 and 1200 run, though no ticket of theirs says when
		// they started; 1400 has gone.
		const starts: Record<number, number> = {
			1000: 4,
			1100: 4,
			1200: 4,
			[process.pid]: 1,
		};
		const reads = (pid: number) => starts[pid];
		try {
			gateFolder(queue);
			writeFileSync(join(queue, "held.2.1.1000"), "1000 soon\n");
			// A pipe under a ticket's name would hold a plain read for good.
			execFileSync("mkfifo", [join(queue, "1.2.1100")]);
			execFileSync("mkfifo", [join(queue, "held.2.3.1200")]);
			writeFileSync(join(queue, "held.2.5.1400"), "1400 ");
			const line = gateLineIn(runtime, reads);
			expect(line?.waiting).toEqual([]);
			expect([...(line?.holding ?? [])].sort((a, b) => a - b)).toEqual([
				1000, 1200,
			]);
			expect(
				line?.turnSince,
				"the newest of the live held tickets, not the dead one's",
			).toBe(
				Math.max(
					lstatSync(join(queue, "held.2.1.1000")).ctimeMs,
					lstatSync(join(queue, "held.2.3.1200")).ctimeMs,
				),
			);
			writeFileSync(join(queue, "held.2.4.1300"), "1300 4 e\n");
			expect(
				[...(gateLineIn(runtime, () => undefined)?.holding ?? [])].sort(
					(a, b) => a - b,
				),
				"where no process's start reads, every held ticket stays",
			).toEqual([1000, 1200, 1300, 1400]);
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("reads no more of a ticket than the gate writes", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const queue = join(runtime, GATE_QUEUE);
		const starts: Record<number, number> = { 500: 7, 600: 7 };
		// The most read is 256 bytes, so a ticket of 255 reads and one of
		// 256 is none the gate wrote.
		const ticket = (pid: number, bytes: number) => {
			const said = `${pid} 7 `;
			return `${said}${"x".repeat(bytes - said.length - 1)}\n`;
		};
		try {
			gateFolder(queue);
			writeFileSync(join(queue, "1.1.500"), ticket(500, 255));
			writeFileSync(join(queue, "1.2.600"), ticket(600, 256));
			expect(gateLineIn(runtime, (pid) => starts[pid])).toEqual({
				waiting: [500],
				holding: [],
			});
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("follows no ticket that is a link, and holds no turn for a pid no process can have", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const queue = join(runtime, GATE_QUEUE);
		// 500 runs from tick 7, and its ticket links to a file saying so;
		// 4194305 is past the largest pid Linux gives, so runs nothing.
		const starts: Record<number, number> = { 500: 7, [process.pid]: 1 };
		try {
			gateFolder(queue);
			writeFileSync(join(runtime, "said"), "500 7 git\n");
			symlinkSync(join(runtime, "said"), join(queue, "1.1.500"));
			writeFileSync(join(queue, "held.2.2.4194305"), "4194305 7 git\n");
			expect(gateLineIn(runtime, (pid) => starts[pid])).toEqual({
				waiting: [],
				holding: [],
			});
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("reads no line from a folder another account could write", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const queue = join(runtime, GATE_QUEUE);
		const startOf = (pid: number) => (pid === 500 ? 7 : 1);
		try {
			mkdirSync(queue);
			writeFileSync(join(queue, "held.2.1.500"), "500 7 git\n");
			chmodSync(runtime, 0o700);
			chmodSync(queue, 0o755);
			expect(
				gateLineIn(runtime, startOf)?.holding,
				"as the gate makes them",
			).toEqual([500]);
			chmodSync(queue, 0o757);
			expect(
				gateLineIn(runtime, startOf),
				"a queue anyone writes, though not its group",
			).toBeUndefined();
			chmodSync(queue, 0o755);
			chmodSync(runtime, 0o770);
			expect(
				gateLineIn(runtime, startOf),
				"a runtime its group writes",
			).toBeUndefined();
		} finally {
			rmSync(runtime, { recursive: true, force: true });
		}
	});

	it("reads no line from a queue folder that is a link", () => {
		const runtime = mkdtempSync(join(tmpdir(), "gate-"));
		const elsewhere = mkdtempSync(join(tmpdir(), "gate-elsewhere-"));
		try {
			writeFileSync(join(elsewhere, "held.2.1.500"), "500 7 git\n");
			symlinkSync(elsewhere, join(runtime, GATE_QUEUE));
			expect(
				gateLineIn(runtime, (pid) => (pid === 500 ? 7 : 1)),
			).toBeUndefined();
		} finally {
			rmSync(runtime, { recursive: true, force: true });
			rmSync(elsewhere, { recursive: true, force: true });
		}
	});

	it("counts no walk as waiting while no live ticket holds the turn", () => {
		const placed = placedInGateLine(
			[walk("waits", { started: long })],
			{ waiting: [100], holding: [] },
			{ shellOf: () => 10, startedBy: (pid, shell) => pid === shell * 10 },
		);
		expect(placed.jobs[0]?.inGateLine, "one waiting takes the turn next").toBe(
			undefined,
		);
	});

	it("marks a running walk whose shell's git waits there, and only that one", () => {
		const shells = new Map([
			["waits", 10],
			["holds", 20],
			["both", 30],
		]);
		// Each shell started the gate's process with its own pid and a zero.
		const startedBy = (pid: number, shell: number) =>
			pid === shell * 10 || pid === shell * 10 + 1;
		const line: GateLine = { waiting: [100, 300, 999], holding: [200, 301] };
		const placed = placedInGateLine(
			[
				walk("waits", { started: long }),
				walk("holds", { started: long }),
				walk("both", { started: long }),
				walk("asked"),
			],
			line,
			{ shellOf: (id) => shells.get(id), startedBy },
		);
		expect(placed.jobs.map((one) => [one.id, one.inGateLine ?? false])).toEqual(
			[
				["waits", true],
				["holds", false],
				// A shell whose git holds the turn walks, whatever else waits.
				["both", false],
				// A job not yet running waits in nobody's line.
				["asked", false],
			],
		);
		expect(placed.heldOutside, "every turn held is a running walk's").toBe(0);
		const outside = placedInGateLine(
			[walk("waits", { started: long })],
			{ waiting: [100], holding: [700] },
			{ shellOf: (id) => shells.get(id), startedBy },
		);
		expect(outside.heldOutside, "a turn no running walk holds").toBe(1);
	});

	it("marks no job that isn't a running walk, though its shell's git waits there", () => {
		// Each has a shell whose git waits in the line, so only what it is
		// keeps it unmarked; "holds" holds the turn, so the line is live.
		const shells = new Map([
			["holds", 20],
			["build", 40],
			["answered", 50],
			["asked", 60],
		]);
		const startedBy = (pid: number, shell: number) => pid === shell * 10;
		const placed = placedInGateLine(
			[
				walk("holds", { started: long }),
				job("build", { kind: "vm-check", started: long }),
				walk("answered", { started: long, answered: true }),
				walk("asked"),
			],
			{ waiting: [400, 500, 600], holding: [200] },
			{ shellOf: (id) => shells.get(id), startedBy },
		);
		expect(
			placed.jobs.filter((one) => one.inGateLine).map(({ id }) => id),
		).toEqual([]);
	});

	it("counts a turn held by a job that isn't a running walk as held outside", () => {
		const shells = new Map([
			["build", 40],
			["answered", 50],
		]);
		const startedBy = (pid: number, shell: number) => pid === shell * 10;
		const placed = placedInGateLine(
			[
				job("build", { kind: "vm-check", started: long }),
				walk("answered", { started: long, answered: true }),
			],
			{ waiting: [], holding: [400, 500] },
			{ shellOf: (id) => shells.get(id), startedBy },
		);
		expect(placed.heldOutside).toBe(2);
	});

	it("gives a walk the place one waiting in the gate's line holds", () => {
		const jobs = [
			walk("one", { started: long }),
			walk("two", { started: long }),
			walk("three"),
		];
		expect(nextTurn(jobs, calm, NOW), "two walks run").toBeUndefined();
		const waiting = jobs.map((one) =>
			one.id === "two" ? { ...one, inGateLine: true as const } : one,
		);
		expect(nextTurn(waiting, calm, NOW)?.id).toBe("three");
		// The turn the gate gives another, outside the queue, walks too.
		expect(
			nextTurn(waiting, { ...calm, walksOutside: 1 }, NOW),
		).toBeUndefined();
	});

	it("settles the walks for a minute from the gate's turn, however long ago the job started", () => {
		const jobs = [walk("one", { started: long }), walk("three")];
		expect(nextTurn(jobs, calm, NOW)?.id, "two walks run").toBe("three");
		expect(
			nextTurn(jobs, { ...calm, gateTurnSince: NOW - 10_000 }, NOW),
			"one walk just left the gate's line and maps its packs",
		).toBeUndefined();
		expect(
			nextTurn(jobs, { ...calm, gateTurnSince: NOW - 70_000 }, NOW)?.id,
			"its packs are in the minute's figure by now",
		).toBe("three");
	});

	it("starts a walk beside one just started that waits in the gate's line, not one mapping packs", () => {
		const jobs = [
			walk("one", { started: long }),
			walk("two", { started: startedAgo(10_000), inGateLine: true }),
			walk("three"),
		];
		expect(nextTurn(jobs, calm, NOW)?.id).toBe("three");
		const settling = jobs.map((one) =>
			one.id === "one" ? { ...one, started: startedAgo(10_000) } : one,
		);
		expect(
			nextTurn(settling, calm, NOW),
			"a walk that maps packs still settles",
		).toBeUndefined();
	});
});

describe("the queue keeping World's push gate's line", () => {
	freshFolderEachTest();

	/** Two walks running, their shells 201 and 202, and a third asking. */
	const walks = (queue: ReturnType<typeof queueFolder>) => {
		const ran = new Date(KEPT_AT - RAMP_MS - 60_000).toISOString();
		for (const id of ["one", "two"]) {
			queue.ask(
				asked(id, {
					kind: "world-walk",
					what: "git fetch origin refs/heads/x",
					walk: "other",
					started: ran,
				}),
			);
		}
		queue.ask(
			asked("three", {
				kind: "world-walk",
				what: "git rebase origin/main",
				walk: "branch",
			}),
		);
		shellSays("one", 201);
		shellSays("two", 202);
	};

	/** The gate's process 301 waits, started by shell 201; 302 holds, by 202. */
	const startedBy = (pid: number, shell: number) =>
		pid === shell ||
		(pid === 301 && shell === 201) ||
		(pid === 302 && shell === 202);

	it("gives a walk its turn while a running one's git waits for the gate's", () => {
		const line: GateLine = { waiting: [301], holding: [302] };
		const queue = queueFolder(dir, {
			...processes,
			gateLine: () => line,
			startedBy,
		});
		walks(queue);
		queue.keep(ROOMY_HERE, KEPT_AT, () => undefined);
		expect(
			queue.hasTurn("three"),
			"the walk has its turn while the git waits",
		).toBe(true);
		const said = record();
		expect(
			said.jobs.filter((one) => one.inGateLine === true).map(({ id }) => id),
			"queue.json says which walk waits in the gate's line",
		).toEqual(["one"]);
		expect(said.walksOutside, "no turn is held outside").toBeUndefined();
	});

	it("holds it for a minute once the gate has given its turn", () => {
		// As the case before, but "two" was given the gate's turn just now,
		// so it has only begun to map its packs.
		const queue = queueFolder(dir, {
			...processes,
			gateLine: () => ({
				waiting: [301],
				holding: [302],
				turnSince: KEPT_AT - 10_000,
			}),
			startedBy,
		});
		walks(queue);
		queue.keep(ROOMY_HERE, KEPT_AT, () => undefined);
		expect(
			queue.hasTurn("three"),
			"the walk is held while the gate's turn is new",
		).toBe(false);
	});

	it("holds it where the gate keeps no line, or its turn is held outside", () => {
		const plain = queueFolder(dir, processes);
		walks(plain);
		plain.keep(ROOMY_HERE, KEPT_AT, () => undefined);
		expect(plain.hasTurn("three"), "with no line, both walk").toBe(false);
		const outside = queueFolder(dir, {
			...processes,
			gateLine: () => ({ waiting: [301], holding: [900] }),
			startedBy,
		});
		outside.keep(ROOMY_HERE, KEPT_AT, () => undefined);
		expect(
			outside.hasTurn("three"),
			"one walk here and the gate's own turn make two",
		).toBe(false);
		expect(
			record().walksOutside,
			"queue.json counts the turn held outside",
		).toBe(1);
	});
});
