import { statSync, writeFileSync } from "node:fs";
import { platform } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	HEARTBEAT_MS,
	isKept,
	machineQueueDir,
	readQueue,
} from "../../../../lib/internal/priority/folder.ts";
import {
	dir,
	folder,
	freshFolderEachTest,
	job,
	NOW,
	ROOMY,
	record,
	shellSays,
	TIGHT,
} from "./queue-folder.ts";

freshFolderEachTest();

describe("the machine's queue folder", () => {
	it("is kept while queue.json is younger than two minutes", () => {
		expect(machineQueueDir({ XDG_RUNTIME_DIR: "/run/user/1000" })).toBe(
			"/run/user/1000/jobs",
		);
		// A Mac names its account's temporary folder when nothing else does
		// (87KI6A [606d1d2c]); Linux has none to name.
		if (platform() === "darwin") {
			expect(machineQueueDir({}), "a Mac's isn't its jobs folder").toMatch(
				/\/jobs$/,
			);
		} else {
			expect(machineQueueDir({})).toBeUndefined();
		}
		expect(isKept(dir), "a folder with no queue.json is not kept").toBe(false);
		folder().keep(ROOMY, NOW, () => undefined);
		const written = statSync(join(dir, "queue.json")).mtimeMs;
		expect(
			isKept(dir, written + 119_999),
			"a queue.json just under two minutes old is kept",
		).toBe(true);
		expect(
			isKept(dir, written + 120_000),
			"a queue.json two minutes old is not kept",
		).toBe(false);
	});

	it("is read back only while it is kept, and only in a shape it knows", () => {
		expect(readQueue(dir)).toBeUndefined();
		const queue = folder();
		queue.ask(job("waiting"));
		queue.keep(ROOMY, NOW, () => undefined);
		const written = statSync(join(dir, "queue.json")).mtimeMs;

		expect(readQueue(dir, written)?.jobs.map(({ id }) => id)).toEqual([
			"waiting",
		]);
		// What nobody keeps says what ran before, not what runs now.
		expect(readQueue(dir, written + 120_000)).toBeUndefined();
		writeFileSync(join(dir, "queue.json"), '{"v":2,"jobs":[]}\n');
		expect(readQueue(dir)).toBeUndefined();
	});

	it("writes queue.json when it changes or its heartbeat is due", () => {
		const queue = folder();
		queue.ask(job("waiting"));
		shellSays("waiting", 501);
		queue.keep(TIGHT, NOW, () => undefined);
		const first = record().heartbeat;
		queue.keep(TIGHT, NOW + HEARTBEAT_MS - 1, () => undefined);
		expect(record().heartbeat).toBe(first);
		expect(
			queue.isDue(statSync(join(dir, "queue.json")).mtimeMs + 1),
			"no heartbeat is due a moment after queue.json was written",
		).toBe(false);
		queue.keep(TIGHT, NOW + HEARTBEAT_MS, () => undefined);
		expect(record().heartbeat).toBe(first + HEARTBEAT_MS / 1000);
		queue.ask(job("another"));
		shellSays("another", 502);
		queue.keep(TIGHT, NOW + HEARTBEAT_MS + 1_000, () => undefined);
		expect(record().jobs).toHaveLength(2);
		expect(queue.hasJobs(), "a queue holding two jobs has jobs").toBe(true);
	});

	it("says it keeps quiet while the person is on a call, at once", () => {
		const queue = folder();
		queue.ask(job("waiting"));
		shellSays("waiting", 501);
		queue.keep({ ...ROOMY, onCall: true }, NOW, () => undefined);
		expect(record().quiet).toEqual({ call: true });
		expect(record().room).toMatchObject({ vms: 0, builds: 0 });
		expect(record().jobs[0]?.waitingOn).toBe("call");
		queue.keep(ROOMY, NOW + 1_000, () => undefined);
		expect(
			record().quiet,
			"the call over, it says so before the heartbeat",
		).toBeNull();
		expect(record().jobs[0]?.state).toBe("running");
	});

	it("writes a call's start and end at once, though nothing else changed", () => {
		// TIGHT gives no room either way, so only quiet tells the two apart.
		folder().keep(TIGHT, NOW, () => undefined);
		expect(record().room, "no room off the call either").toMatchObject({
			vms: 0,
			builds: 0,
		});
		folder().keep({ ...TIGHT, onCall: true }, NOW + 1_000, () => undefined);
		expect(record().quiet, "the call's start, before the heartbeat").toEqual({
			call: true,
		});
		folder().keep(TIGHT, NOW + 2_000, () => undefined);
		expect(record().quiet, "the call's end, before the heartbeat").toBeNull();
	});

	it("says the heavy runs in hand: those running by kind, and how many wait", () => {
		// A reader packing machines counts what a machine already carries,
		// which what it would start next doesn't say.
		folder().keep(ROOMY, NOW, () => undefined);
		expect(
			[record().room.running, record().room.waiting],
			"an idle machine has none in hand",
		).toEqual([{}, 0]);
		const queue = folder();
		const ran = new Date(NOW - 120_000).toISOString();
		queue.ask(job("one", { started: ran }));
		queue.ask(job("two", { started: ran }));
		queue.ask(job("vm", { kind: "vm-test", started: ran }));
		queue.ask(job("held"));
		queue.ask(job("planned", { planning: true }));
		// A run sent whole to a builder elsewhere and a fetch another's
		// walk answers carry nothing on this machine.
		queue.ask(job("away", { started: ran, sent: true }));
		queue.ask(
			job("fetched", { kind: "world-walk", started: ran, answered: true }),
		);
		// One sent that still waits its turn will carry nothing either.
		queue.ask(job("leaving", { sent: true }));
		const shells = ["one", "two", "vm", "held", "away", "fetched", "leaving"];
		for (const [at, id] of shells.entries()) {
			shellSays(id, 600 + at);
		}
		queue.keep(TIGHT, NOW + 1_000, () => undefined);
		expect(record().room).toEqual({
			vms: 0,
			builds: 0,
			running: { build: 2, "vm-test": 1 },
			waiting: 2,
			runningCores: { said: 0, unsaid: 3 },
			waitingCores: { said: 0, unsaid: 2 },
		});
		expect(
			record()
				.jobs.filter(({ state }) => state === "waiting")
				.map(({ id }) => id),
			"one still planning waits too, as its job says, and so does one sent",
		).toEqual(["held", "leaving", "planned"]);
	});

	it("says the cores the runs in hand said they use, apart from those that said none", () => {
		// A sum of what some said never passes for the machine's whole use
		// while others say nothing, so how many said none stands beside it.
		folder().keep(ROOMY, NOW, () => undefined);
		expect(record().room.runningCores, "an idle machine").toEqual({
			said: 0,
			unsaid: 0,
		});
		const queue = folder();
		const ran = new Date(NOW - 120_000).toISOString();
		queue.ask(job("six", { started: ran, cores: 6 }));
		queue.ask(job("four", { kind: "vm-test", started: ran, cores: 4 }));
		queue.ask(job("silent", { started: ran }));
		// All the machine has is a number a run could use here, and more
		// is none.
		queue.ask(job("whole", { started: ran, cores: 16 }));
		queue.ask(job("boast", { started: ran, cores: 17 }));
		// A job file is another's to write: what isn't a whole number from
		// 1 is not said.
		queue.ask(job("half", { started: ran, cores: 1.5 }));
		queue.ask(job("none", { started: ran, cores: 0 }));
		queue.ask(job("text", { started: ran, cores: "8" as unknown as number }));
		// One waiting uses none yet, and one sent uses another machine's.
		queue.ask(job("held", { cores: 8 }));
		queue.ask(job("away", { started: ran, sent: true, cores: 8 }));
		const shells = ["six", "four", "silent", "whole", "boast", "half", "none"];
		for (const [at, id] of [...shells, "text", "held", "away"].entries()) {
			shellSays(id, 700 + at);
		}
		queue.keep(TIGHT, NOW + 1_000, () => undefined);
		expect(record().room.runningCores).toEqual({ said: 26, unsaid: 5 });
		expect(
			Object.fromEntries(record().jobs.map(({ id, cores }) => [id, cores])),
			"each job says its own, running or waiting, where it reads as said",
		).toEqual({ six: 6, four: 4, whole: 16, held: 8, away: 8 });
	});

	it("says how fast the uplink sends, leaving it to the heartbeat", () => {
		// The shell paces sessions told to carry on by it, so it's said;
		// it changes in every reading, as pressure does, so it waits.
		folder().ask(job("waiting"));
		shellSays("waiting", 501);
		folder().keep(TIGHT, NOW, () => undefined);
		expect(record().machine.uplink).toBeUndefined();
		const first = record().heartbeat;
		const sending = { ...TIGHT, uplink: { sentMbit: 6.4 } };
		folder().keep(sending, NOW + 1_000, () => undefined);
		expect(record().heartbeat).toBe(first);
		folder().keep(sending, NOW + HEARTBEAT_MS, () => undefined);
		expect(record().machine.uplink).toEqual({ sentMbit: 6.4 });
	});

	it("says the class each walk of World's objects waits by, and none for other work", () => {
		// A reader of queue.json sees why a walk asked later goes first.
		const walk = { kind: "world-walk" as const, what: "git fetch origin main" };
		const queue = folder();
		queue.ask(
			job("unclassed", { ...walk, since: new Date(NOW - 9_000).toISOString() }),
		);
		queue.ask(job("soonest", { ...walk, pushClass: 0 }));
		queue.ask(job("build", { since: new Date(NOW - 5_000).toISOString() }));
		queue.keep(TIGHT, NOW, () => undefined);
		expect(
			record().jobs.map((one) => [one.id, one.place, one.pushClass]),
		).toEqual([
			["soonest", 1, 0],
			["unclassed", 2, 2],
			["build", 3, undefined],
		]);
	});

	it("leaves pressure alone to the heartbeat, whichever session keeps it", () => {
		// Under ten VMs on 30 October it was replaced 123 times in 10 s,
		// each costing the shell about 20 wakeups, for pressure alone.
		folder().ask(job("waiting"));
		shellSays("waiting", 501);
		folder().keep(TIGHT, NOW, () => undefined);
		const first = record().heartbeat;
		const pressed = {
			...TIGHT,
			availableGib: TIGHT.availableGib + 0.3,
			pressure: { ...TIGHT.pressure, cpu: TIGHT.pressure.cpu + 3 },
		};
		folder().keep(pressed, NOW + 1_000, () => undefined);
		expect(record().heartbeat).toBe(first);
		folder().keep(pressed, NOW + HEARTBEAT_MS, () => undefined);
		expect(record().machine.pressure.cpu).toBe(TIGHT.pressure.cpu + 3);
	});
});
