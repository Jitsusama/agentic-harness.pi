import { spawnSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	queuedCommand,
	queueHeavyWork,
} from "../../../../lib/internal/priority/turn.ts";
import {
	asksToBeTurnedAway,
	fullFor,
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
} from "./queue-folder.ts";

const home = "/home/j";
const where = { cwd: `${home}/src/core.nix`, home };

describe("a command that asks to be turned away", () => {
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
	const saying = (said: number, cores = 16) => ({
		machine: { cores },
		room: { runningCores: { said, unsaid: 0 } },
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

	it("is one whose load, with the run's own cores, passes the machine's", () => {
		// Work that said no cores, or that the queue holds no job for, is
		// in the load and in no sum of what was said.
		expect(fullFor(8, saying(0), 8.2)).toEqual({
			machine: 16,
			inHand: 0,
			load: 9,
		});
	});

	it("counts the greater of the two, since a run that said its cores is in the load too", () => {
		expect(fullFor(4, saying(12), 11.5)).toBeUndefined();
		expect(fullFor(4, saying(8), 12)).toBeUndefined();
		expect(fullFor(4, saying(8), 12.1)).toEqual({
			machine: 16,
			inHand: 8,
			load: 13,
		});
	});

	it("agrees with the rule the rooms' own door turns a run away by", () => {
		// PUR3W9's pick-room on a room of 96 cores, as it said them on 5
		// December: the greater of the cores asked in hand and the load,
		// with the run's own, past the room's.
		const room = (said: number) => saying(said, 96);
		expect(fullFor(48, room(48), 20)).toBeUndefined();
		expect(fullFor(49, room(48), 20)).toBeDefined();
		expect(fullFor(32, room(0), 70)).toBeDefined();
		expect(fullFor(1, room(96), 0)).toBeDefined();
		// An idle machine turns nothing away, whatever is asked of it.
		expect(fullFor(96, room(0), 0)).toBeUndefined();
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

	it("reads more cores than the machine has as no count said", () => {
		expect(fullFor(17, saying(12), 0)).toBeUndefined();
		expect(fullFor(0, saying(16), 0)).toBeUndefined();
		expect(fullFor(1.5, saying(16), 0)).toBeUndefined();
	});

	it("reads a load that is no number as none", () => {
		expect(fullFor(8, saying(0), Number.NaN)).toBeUndefined();
		expect(fullFor(8, saying(0), -1)).toBeUndefined();
	});
});

describe("a heavy run on a machine whose cores are taken", () => {
	freshFolderEachTest();
	let undo: (() => void) | undefined;
	afterEach(() => {
		undo?.();
		undo = undefined;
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
});

describe("the runs a machine turned away, in its record", () => {
	freshFolderEachTest();

	const turned = (id: string, cores: number, at: number) => ({
		id,
		what: "cargo test",
		cores,
		inHand: 12,
		load: 3,
		session: "session-b",
		at: new Date(at).toISOString(),
	});
	const keeps = (id: string, kept: unknown) =>
		writeFileSync(join(dir, `${id}.refused`), `${JSON.stringify(kept)}\n`);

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
			readdirSync(dir).filter((name) => name.endsWith(".refused")),
		).toEqual([]);
	});

	it("leave out what can't be read as one, and clear it", () => {
		const queue = folder();
		queue.keep(ROOMY, NOW, () => undefined);
		keeps("half", { id: "half", cores: 8 });
		keeps("boast", { ...turned("boast", 8, NOW), cores: "8" });
		writeFileSync(join(dir, "torn.refused"), "{");
		queue.keep(ROOMY, NOW + 3_000, () => undefined);
		expect(record().turnedAway).toBeUndefined();
		expect(
			readdirSync(dir).filter((name) => name.endsWith(".refused")),
		).toEqual([]);
	});
});
