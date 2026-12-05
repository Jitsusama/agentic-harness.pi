import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	queuedCommand,
	queueHeavyWork,
} from "../../../../lib/internal/priority/turn.ts";
import {
	asksToBeTurnedAway,
	fullFor,
	TURNED_AWAY_AT_MOST,
	TURNED_AWAY_EXIT,
	TURNED_AWAY_FOR_MS,
	TURNED_AWAY_MARK,
} from "../../../../lib/internal/priority/turned-away.ts";
import {
	dir,
	folder,
	freshFolderEachTest,
	job,
	NOW,
	ROOMY,
	record,
	running,
	shellSays,
	TIGHT,
} from "./queue-folder.ts";

const home = "/home/j";
const where = { cwd: `${home}/src/core.nix`, home };

describe("what a sender reads a run turned away by", () => {
	it("is the ending and the opening of the line the contract names", () => {
		// As extensions/priority-workflow/README.md says them, which a
		// sender outside the harness holds by value.
		expect(TURNED_AWAY_EXIT).toBe(75);
		expect(TURNED_AWAY_MARK).toBe("Turned away by the machine queue:");
	});
});

describe("a command that asks to be turned away", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("doesn't ask by what its shell was given", () => {
		vi.stubEnv("PI_HEAVY_TURN_AWAY", "1");
		expect(asksToBeTurnedAway("cargo test", where)).toBe(false);
		expect(asksToBeTurnedAway("PI_HEAVY_CORES=8 cargo test", where)).toBe(
			false,
		);
	});

	it("asks by a 1 its heavy step sees", () => {
		expect(asksToBeTurnedAway("PI_HEAVY_TURN_AWAY=1 cargo test", where)).toBe(
			true,
		);
		expect(
			asksToBeTurnedAway(
				"export PI_HEAVY_TURN_AWAY=1; cd x && cargo build",
				where,
			),
		).toBe(true);
	});

	it("doesn't ask where a heavy step sees no 1", () => {
		expect(asksToBeTurnedAway("cargo test", where)).toBe(false);
		// Any other word is not the ask.
		expect(asksToBeTurnedAway("PI_HEAVY_TURN_AWAY=0 cargo test", where)).toBe(
			false,
		);
		expect(asksToBeTurnedAway("PI_HEAVY_TURN_AWAY=yes cargo test", where)).toBe(
			false,
		);
		// Said for a light step, it says nothing of the heavy one after.
		expect(
			asksToBeTurnedAway("PI_HEAVY_TURN_AWAY=1 git status; cargo build", where),
		).toBe(false);
		// Each heavy step is turned away or none: one that didn't ask would
		// otherwise never run, having waited for nothing.
		expect(
			asksToBeTurnedAway(
				"PI_HEAVY_TURN_AWAY=1 cargo build && cargo test",
				where,
			),
		).toBe(false);
		// Through `env` it is part of the work's name, and is not read.
		expect(
			asksToBeTurnedAway("env PI_HEAVY_TURN_AWAY=1 cargo build", where),
		).toBe(false);
		expect(asksToBeTurnedAway("PI_HEAVY_TURN_AWAY=1 echo hi", where)).toBe(
			false,
		);
	});
});

describe("a machine too full for a run", () => {
	const saying = (said: number, cores = 16, waiting?: number) => ({
		machine: { cores },
		room: {
			runningCores: { said, unsaid: 0 },
			...(waiting === undefined
				? {}
				: { waitingCores: { said: waiting, unsaid: 0 } }),
		},
	});

	it("is one whose cores said in hand, with the run's own, pass the machine's", () => {
		expect(fullFor(8, saying(12), 0)).toEqual({
			machine: 16,
			inHand: 12,
			load: 0,
		});
		expect(fullFor(1, saying(16), 0)).toEqual({
			machine: 16,
			inHand: 16,
			load: 0,
		});
	});

	it("counts the cores of runs still waiting their turn with those running", () => {
		// A burst of runs is each weighed against the others, which are in
		// no load yet and running nowhere.
		expect(fullFor(8, saying(4, 16, 8), 0)).toEqual({
			machine: 16,
			inHand: 12,
			load: 0,
		});
		expect(fullFor(4, saying(4, 16, 8), 0)).toBeUndefined();
		expect(fullFor(8, saying(0, 16, 12), 0)).toBeDefined();
	});

	it("is one whose load, with the run's own cores, passes the machine's", () => {
		// Work that said no cores, or that the queue holds no job for, is
		// in the load and in no sum of what was said.
		expect(fullFor(8, saying(0), 9.7)).toEqual({
			machine: 16,
			inHand: 0,
			load: 9,
		});
	});

	it("counts the load in whole cores, rounded down", () => {
		expect(fullFor(8, saying(0), 8.9)).toBeUndefined();
		// A machine with a session on it has some load, and is idle.
		expect(fullFor(16, saying(0), 0.9)).toBeUndefined();
		expect(fullFor(16, saying(0), 1)).toBeDefined();
	});

	it("counts the greater of the two, since a run that said its cores is in the load too", () => {
		expect(fullFor(4, saying(12), 11.5)).toBeUndefined();
		expect(fullFor(4, saying(8), 12.9)).toBeUndefined();
		expect(fullFor(4, saying(8), 13)).toEqual({
			machine: 16,
			inHand: 8,
			load: 13,
		});
	});

	it("agrees with the rule the rooms' own door turns a run away by", () => {
		// PUR3W9's pick-room on a room of 96 cores, as it said them on 5
		// December (mesh dce0b51c, 4e69420e): the greater of the cores let
		// in and the load's whole part, with the run's own, past the
		// room's. The figures are its own cases, typed here.
		const room = (said: number) => saying(said, 96);
		expect(fullFor(48, room(48), 20)).toBeUndefined();
		expect(fullFor(49, room(48), 20)).toBeDefined();
		expect(fullFor(32, room(0), 70)).toBeDefined();
		expect(fullFor(1, room(96), 0)).toBeDefined();
		// An idle machine turns nothing away that it has the cores for.
		expect(fullFor(96, room(0), 0)).toBeUndefined();
		expect(fullFor(96, room(0), 0.99)).toBeUndefined();
	});

	it("is any machine, for a run of more cores than it has", () => {
		expect(fullFor(17, saying(0), 0)).toEqual({
			machine: 16,
			inHand: 0,
			load: 0,
		});
	});

	it("isn't known to be one by a record that says neither", () => {
		expect(fullFor(8, undefined, 99)).toBeUndefined();
		// As a keeper on older code writes it.
		expect(
			fullFor(8, { machine: { cores: 16 }, room: {} }, 99),
		).toBeUndefined();
		expect(
			fullFor(8, { room: { runningCores: { said: 12 } } }, 99),
		).toBeUndefined();
		expect(
			fullFor(
				8,
				{ machine: { cores: 16 }, room: { runningCores: { said: "12" } } },
				99,
			),
		).toBeUndefined();
	});

	it("reads cores that are no whole count as none said", () => {
		expect(fullFor(0, saying(16), 0)).toBeUndefined();
		expect(fullFor(1.5, saying(16), 0)).toBeUndefined();
	});

	it("reads a load that is no number as none, and still counts what was said", () => {
		expect(fullFor(8, saying(0), Number.NaN)).toBeUndefined();
		expect(fullFor(8, saying(0), -1)).toBeUndefined();
		for (const load of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
			expect(fullFor(1, saying(16), load), String(load)).toEqual({
				machine: 16,
				inHand: 16,
				load: 0,
			});
		}
	});
});

describe("a heavy run on a machine whose cores are taken", () => {
	freshFolderEachTest();
	let undo: (() => void) | undefined;
	afterEach(() => {
		undo?.();
		undo = undefined;
		vi.unstubAllEnvs();
		chmodSync(dir, 0o700);
	});

	/**
	 * Twelve of sixteen cores in hand, said, and a session queueing here
	 * on a machine at a load of `load1`.
	 */
	function twelveInHand(load1 = 0, over: Parameters<typeof job>[1] = {}) {
		const queue = folder();
		const now = Date.now();
		// A job asked here is this process's, which runs.
		running.add(process.pid);
		const ran = new Date(now - 120_000).toISOString();
		queue.ask(job("eight", { started: ran, cores: 8 }));
		queue.ask(job("four", { started: ran, cores: 4, ...over }));
		shellSays("eight", 700);
		shellSays("four", 701);
		queue.keep(ROOMY, now, () => undefined);
		undo = queueHeavyWork({
			folder: queue,
			session: "session-b",
			room: () => ROOMY,
			cgroupFor: () => undefined,
			load1: () => load1,
		});
		return queue;
	}

	const asked = () =>
		readdirSync(dir)
			.filter((name) => name.endsWith(".job"))
			.map((name) => name.slice(0, -4))
			.sort();

	it("is turned away where it asked to be, with a line and the ending for it", () => {
		twelveInHand();
		const command = queuedCommand(
			"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
			undefined,
			() => "echo ran",
		);
		const shell = spawnSync("bash", ["-c", command]);
		expect(shell.status).toBe(TURNED_AWAY_EXIT);
		expect(shell.stdout.toString(), "its command never ran").toBe("");
		const said = shell.stderr.toString();
		expect(said.startsWith(TURNED_AWAY_MARK)).toBe(true);
		expect(said).toMatch(
			/: it asked 8 cores with 12 said in hand and a load of 0 on the 16 here, so nothing was started \(job [0-9a-z-]+\)\.\n$/,
		);
		expect(asked(), "no job was asked for it").toEqual(["eight", "four"]);
	});

	it("is listed in the record as turned away, never as a job", () => {
		twelveInHand();
		queuedCommand("PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build");
		const kept = record();
		expect(kept.room.turnedAway).toEqual({ runs: 1, cores: 8 });
		expect(kept.turnedAway).toEqual([
			expect.objectContaining({
				what: "cargo build",
				cores: 8,
				inHand: 12,
				load: 0,
				session: "session-b",
			}),
		]);
		expect(kept.jobs.map(({ id }) => id).sort()).toEqual(["eight", "four"]);
		expect(kept.room.runningCores).toEqual({ said: 12, unsaid: 0 });
	});

	it("waits as any run does where it didn't ask, said no cores or fits", () => {
		twelveInHand();
		// In this order, since each is given its turn and is then in hand:
		// the one that fits takes the last four cores.
		for (const command of [
			"PI_HEAVY_CORES=4 PI_HEAVY_TURN_AWAY=1 cargo build",
			"PI_HEAVY_TURN_AWAY=1 cargo build",
			"PI_HEAVY_CORES=8 cargo build",
		]) {
			const before = asked().length;
			const queued = queuedCommand(command, undefined, () => "echo ran");
			expect(queued, command).toContain("echo ran");
			expect(asked().length, command).toBe(before + 1);
		}
		expect(record().turnedAway).toBeUndefined();
		expect(record().room.turnedAway).toBeUndefined();
	});

	it("is turned away by the machine's load where a run in hand said no cores", () => {
		// Eight said and one run that said none, which the load counts.
		twelveInHand(13, { cores: undefined });
		const command = queuedCommand(
			"PI_HEAVY_CORES=4 PI_HEAVY_TURN_AWAY=1 cargo build",
		);
		const shell = spawnSync("bash", ["-c", command]);
		expect(shell.status).toBe(TURNED_AWAY_EXIT);
		expect(shell.stderr.toString()).toContain(
			"it asked 4 cores with 8 said in hand and a load of 13 on the 16 here",
		);
		expect(asked()).toEqual(["eight", "four"]);
	});

	it("waits where a run in hand said no cores and the load leaves room", () => {
		twelveInHand(9, { cores: undefined });
		const queued = queuedCommand(
			"PI_HEAVY_CORES=4 PI_HEAVY_TURN_AWAY=1 cargo build",
			undefined,
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
		expect(asked().length).toBe(3);
	});

	it("waits where nobody keeps the queue, whose record says what ran before", () => {
		const queue = twelveInHand();
		undo?.();
		undo = queueHeavyWork({
			folder: queue,
			session: "session-b",
			room: () => undefined,
			cgroupFor: () => undefined,
			load1: () => 99,
			now: () => Date.now() + 10 * 60_000,
		});
		const queued = queuedCommand(
			"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
			undefined,
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
	});

	const turnedAwayFiles = () =>
		readdirSync(dir).filter((name) => name.endsWith(".turned-away"));

	it("isn't turned away by what the session's shell was given", () => {
		twelveInHand();
		vi.stubEnv("PI_HEAVY_TURN_AWAY", "1");
		const queued = queuedCommand(
			"PI_HEAVY_CORES=8 cargo build",
			undefined,
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
		expect(turnedAwayFiles()).toEqual([]);
	});

	it("is weighed with the runs still waiting their turn", () => {
		const queue = folder();
		const now = Date.now();
		running.add(process.pid);
		queue.ask(
			job("four", { started: new Date(now - 120_000).toISOString(), cores: 4 }),
		);
		shellSays("four", 701);
		// No memory for it, so it waits.
		queue.ask(job("held", { cores: 8, needsGib: 64 }));
		shellSays("held", 702);
		queue.keep(TIGHT, now, () => undefined);
		expect(record().room.waitingCores).toEqual({ said: 8, unsaid: 0 });
		undo = queueHeavyWork({
			folder: queue,
			session: "session-b",
			room: () => TIGHT,
			cgroupFor: () => undefined,
			load1: () => 0,
		});
		const command = queuedCommand(
			"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
		);
		const shell = spawnSync("bash", ["-c", command]);
		expect(shell.status).toBe(75);
		expect(shell.stderr.toString()).toContain(
			"it asked 8 cores with 12 said in hand and a load of 0 on the 16 here",
		);
		// One that fits beside both waits its turn behind the other.
		const queued = queuedCommand(
			"PI_HEAVY_CORES=4 PI_HEAVY_TURN_AWAY=1 cargo build",
			undefined,
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
		expect(record().room.waitingCores).toEqual({ said: 12, unsaid: 0 });
	});

	it("is weighed by the runs here now, not by one that ended since the last keep", () => {
		twelveInHand();
		// The shell of the eight has gone, and nothing has kept since.
		running.delete(700);
		const queued = queuedCommand(
			"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
			undefined,
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
		expect(turnedAwayFiles()).toEqual([]);
	});

	it("is turned away for more cores than the machine has, however idle", () => {
		const queue = folder();
		queue.keep(ROOMY, Date.now(), () => undefined);
		undo = queueHeavyWork({
			folder: queue,
			session: "session-b",
			room: () => ROOMY,
			cgroupFor: () => undefined,
			load1: () => 0,
		});
		const command = queuedCommand(
			`PI_HEAVY_CORES=${ROOMY.cores + 1} PI_HEAVY_TURN_AWAY=1 cargo build`,
		);
		expect(spawnSync("bash", ["-c", command]).status).toBe(75);
		expect(asked()).toEqual([]);
	});

	it("waits where it sends its whole run to another machine", () => {
		const queue = twelveInHand();
		undo?.();
		undo = queueHeavyWork({
			folder: queue,
			session: "session-b",
			room: () => ROOMY,
			cgroupFor: () => undefined,
			load1: () => 0,
			sendsWholeRun: () => true,
		});
		const queued = queuedCommand(
			"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
			"/tree",
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
		expect(turnedAwayFiles()).toEqual([]);
	});

	it("is turned away with no room in hand, and listed at the next keep", () => {
		const queue = twelveInHand();
		for (const room of [
			() => undefined,
			() => {
				throw new Error("no reading");
			},
		]) {
			undo?.();
			undo = queueHeavyWork({
				folder: queue,
				session: "session-b",
				room,
				cgroupFor: () => undefined,
				load1: () => 0,
			});
			const command = queuedCommand(
				"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
			);
			expect(spawnSync("bash", ["-c", command]).status).toBe(75);
		}
		expect(record().turnedAway, "nothing kept it yet").toBeUndefined();
		queue.keep(ROOMY, Date.now(), () => undefined);
		expect(record().room.turnedAway).toEqual({ runs: 1, cores: 8 });
	});

	it("runs where the queue folder can't be written to, turned away or asked", () => {
		twelveInHand();
		chmodSync(dir, 0o500);
		const queued = queuedCommand(
			"PI_HEAVY_CORES=8 PI_HEAVY_TURN_AWAY=1 cargo build",
			undefined,
			() => "echo ran",
		);
		expect(queued).toContain("echo ran");
		expect(queued).not.toContain(TURNED_AWAY_MARK);
		expect(turnedAwayFiles()).toEqual([]);
	});
});

describe("the runs a machine turned away, in its record", () => {
	freshFolderEachTest();

	const turned = (id: string, cores: number, at: number) => ({
		id,
		what: `cargo test ${id}`,
		cores,
		inHand: 12,
		load: 3,
		session: "session-b",
		at: new Date(at).toISOString(),
	});
	const keeps = (id: string, kept: unknown) =>
		writeFileSync(join(dir, `${id}.turned-away`), `${JSON.stringify(kept)}\n`);

	it("are listed oldest first and counted in the room, for a while", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		expect(record().turnedAway).toBeUndefined();
		keeps("later", turned("later", 8, NOW + 2_000));
		keeps("first", turned("first", 4, NOW + 1_000));
		queue.keep(ROOMY, NOW + 3_000, () => undefined);
		expect(record().turnedAway?.map(({ id }) => id)).toEqual([
			"first",
			"later",
		]);
		expect(record().room.turnedAway).toEqual({ runs: 2, cores: 12 });
		// Past its time one leaves the record, and its file the folder.
		queue.keep(ROOMY, NOW + 1_000 + TURNED_AWAY_FOR_MS, () => undefined);
		expect(record().turnedAway?.map(({ id }) => id)).toEqual(["later"]);
		queue.keep(ROOMY, NOW + 2_000 + TURNED_AWAY_FOR_MS, () => undefined);
		expect(record().turnedAway).toBeUndefined();
		expect(record().room.turnedAway).toBeUndefined();
		expect(
			readdirSync(dir).filter((name) => name.endsWith(".turned-away")),
		).toEqual([]);
	});

	it("leave out what can't be read as one, and clear it", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		keeps("half", { id: "half", cores: 8 });
		keeps("boast", { ...turned("boast", 8, NOW), cores: "8" });
		writeFileSync(join(dir, "torn.turned-away"), "{");
		queue.keep(ROOMY, NOW + 3_000, () => undefined);
		expect(record().turnedAway).toBeUndefined();
		expect(
			readdirSync(dir).filter((name) => name.endsWith(".turned-away")),
		).toEqual([]);
	});

	it("leave out one dated well ahead of the clock, which would never lapse", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		keeps("stepped", turned("stepped", 8, NOW + 30_000));
		keeps("never", turned("never", 8, NOW + 10 * 60_000));
		queue.keep(ROOMY, NOW + 3_000, () => undefined);
		expect(record().turnedAway?.map(({ id }) => id)).toEqual(["stepped"]);
		expect(
			readdirSync(dir).filter((name) => name.endsWith(".turned-away")),
		).toEqual(["stepped.turned-away"]);
	});

	it("count a session's tries at the same work as the one run, its newest", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		const again = (id: string, at: number) => ({
			...turned(id, 8, at),
			what: "cargo test",
		});
		keeps("try-1", again("try-1", NOW + 1_000));
		keeps("try-2", again("try-2", NOW + 2_000));
		keeps("other", { ...again("other", NOW + 1_500), session: "session-c" });
		queue.keep(ROOMY, NOW + 3_000, () => undefined);
		expect(record().turnedAway?.map(({ id }) => id)).toEqual([
			"other",
			"try-2",
		]);
		expect(record().room.turnedAway).toEqual({ runs: 2, cores: 16 });
		expect(
			readdirSync(dir)
				.filter((name) => name.endsWith(".turned-away"))
				.sort(),
		).toEqual(["other.turned-away", "try-2.turned-away"]);
	});

	it("list no more than the newest few, and clear the rest", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		const more = TURNED_AWAY_AT_MOST + 8;
		for (let at = 0; at < more; at += 1) {
			const id = `run-${String(at).padStart(2, "0")}`;
			keeps(id, turned(id, 1, NOW + at));
		}
		queue.keep(ROOMY, NOW + 3_000, () => undefined);
		const listed = record().turnedAway?.map(({ id }) => id) ?? [];
		expect(listed.length).toBe(TURNED_AWAY_AT_MOST);
		expect(listed[0]).toBe("run-08");
		expect(listed.at(-1)).toBe(`run-${more - 1}`);
		expect(
			readdirSync(dir).filter((name) => name.endsWith(".turned-away")).length,
		).toBe(TURNED_AWAY_AT_MOST);
	});

	it("are kept beside a name that can't be cleared, which stops no keep", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		// A folder of that name with something in it is not removed.
		mkdirSync(join(dir, "stuck.turned-away"));
		writeFileSync(join(dir, "stuck.turned-away", "held"), "");
		keeps("one", turned("one", 8, NOW + 1_000));
		queue.keep(ROOMY, NOW + 40_000, () => undefined);
		expect(record().heartbeat).toBe(Math.floor((NOW + 40_000) / 1000));
		expect(record().turnedAway?.map(({ id }) => id)).toEqual(["one"]);
	});
});
