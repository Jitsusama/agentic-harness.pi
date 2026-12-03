/**
 * A carried bash call, watched in the process a move took it to: its
 * end read from what it kept, a shell gone with no status said as lost
 * with its output, and a stop or a time limit killing its work.
 */

import { spawn } from "node:child_process";
import {
	mkdtempSync,
	rmSync,
	unlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	alive,
	beganAt,
	beganAtOff,
	CALLS_WATCHED_MS,
	type CarriedShell,
	carriesMark,
	deadlineOf,
	deadlineOff,
	isCarriedShell,
	type MacReading,
	provedCall,
	stopCarried,
	turnsRead,
	watchCarried,
	withinWatch,
} from "../../../../lib/internal/shell/carried.ts";
import { makeKept } from "../../../../lib/internal/shell/kept.ts";

/** How long a killed process may take to go. */
const GONE_WITHIN_MS = 5_000;

/** How long a spared process is watched for an end that never comes. */
const SPARED_FOR_MS = 300;

// The processes a test started, killed after it whatever it asserted.
const running: number[] = [];
const made: string[] = [];
afterEach(() => {
	for (const pid of running.splice(0)) {
		try {
			process.kill(pid, "SIGKILL");
		} catch {
			// Gone already, as the test meant.
		}
	}
	for (const dir of made.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

/** A carried call's work, its files made fresh. */
async function carried(
	extra: Partial<CarriedShell> = {},
): Promise<CarriedShell> {
	const dir = mkdtempSync(join(tmpdir(), "carried-"));
	made.push(dir);
	return {
		kind: "shell",
		keep: await makeKept(dir),
		pid: 4242,
		mark: "mark-1",
		startedAt: 1000,
		...extra,
	};
}

/** Looks every millisecond, so a test waits on nothing but the looks. */
const QUICK = 1;

// A pid reused by another process after a restart is not the call's shell.
// Linux's reading of /proc, named so a Mac runs it too rather than its
// own `ps` reading.
describe("whether a pid is still the call it was", () => {
	const environ = (entries: string[]) => () => `${entries.join("\0")}\0`;
	const linux = { platform: "linux" } as const;

	it("is when its environment carries the call's mark", () => {
		expect(
			carriesMark(4242, "m1", environ(["PATH=/bin", "PI_BASH_CALL=m1"]), linux),
			"a pid whose environment carries the mark is the call",
		).toBe(true);
	});

	it("is not when it carries another mark or none", () => {
		expect(
			carriesMark(4242, "m1", environ(["PI_BASH_CALL=m2"]), linux),
			"another call's mark is not this call",
		).toBe(false);
		expect(
			carriesMark(4242, "m1", environ(["PATH=/bin"]), linux),
			"a pid with no mark is not this call",
		).toBe(false);
	});

	it("leaves the pid to say when its environment can't be read", () => {
		expect(
			carriesMark(
				4242,
				"m1",
				() => {
					throw new Error("EACCES");
				},
				linux,
			),
			"an unreadable environment leaves the pid to say",
		).toBe(true);
	});

	// A kill leans on proof: the record outlives the call, and its pid may
	// lead anyone's group by then (#1981 F71).
	it("is proved only by an environment read that carries the mark, and never for pid 1 or below", () => {
		const marked = environ(["PI_BASH_CALL=m1"]);
		expect(provedCall(4242, "m1", marked, linux), "read, with the mark").toBe(
			true,
		);
		expect(
			provedCall(4242, "m1", environ(["PI_BASH_CALL=m2"]), linux),
			"another's mark",
		).toBe(false);
		expect(
			provedCall(
				4242,
				"m1",
				() => {
					throw new Error("EACCES");
				},
				linux,
			),
			"unreadable proves nothing",
		).toBe(false);
		for (const pid of [1, 0, -1, 1.5])
			expect(provedCall(pid, "m1", marked, linux), `pid ${pid}`).toBe(false);
	});
});

describe("whether a call is still within its watch", () => {
	it("is until its time limit, and for a day after it started", () => {
		const now = 10 * CALLS_WATCHED_MS;
		expect(withinWatch({ startedAt: now }, now), "fresh").toBe(true);
		expect(
			withinWatch({ startedAt: now, deadline: now + 1 }, now),
			"before its limit",
		).toBe(true);
		expect(
			withinWatch({ startedAt: now, deadline: now }, now),
			"at its limit",
		).toBe(false);
		expect(
			withinWatch({ startedAt: now - CALLS_WATCHED_MS + 1 }, now),
			"just inside a day",
		).toBe(true);
		expect(
			withinWatch({ startedAt: now - CALLS_WATCHED_MS }, now),
			"a day old",
		).toBe(false);
	});

	it("spends none of a queued call's limit until its turn's mark is written", () => {
		const now = 10 * CALLS_WATCHED_MS;
		const work = {
			startedAt: now,
			turn: { began: "/queue/j1.began", leftMs: 60_000 },
		};
		const marks = new Map<string, number>();
		const began = (path: string) => marks.get(path);
		expect(
			withinWatch(work, now + 120_000, began),
			"waiting its turn past its limit",
		).toBe(true);
		expect(deadlineOf(work, began), "no limit counting yet").toBeUndefined();
		marks.set("/queue/j1.began", now + 120_000);
		expect(deadlineOf(work, began), "its limit from the turn").toBe(
			now + 180_000,
		);
		expect(
			withinWatch(work, now + 179_999, began),
			"within its limit from the turn",
		).toBe(true);
		expect(
			withinWatch(work, now + 180_000, began),
			"at its limit from the turn",
		).toBe(false);
		expect(
			deadlineOf({ deadline: now, turn: work.turn }, began),
			"a deadline already fixed stands",
		).toBe(now);
	});

	it("reads a turn's mark from the disk, none while it isn't written", async () => {
		const folder = mkdtempSync(join(tmpdir(), "carried-turn-"));
		made.push(folder);
		const mark = join(folder, "j1.began");
		expect(beganAt(mark), "not written").toBeUndefined();
		expect(
			await beganAtOff(mark),
			"not written, off the thread",
		).toBeUndefined();
		writeFileSync(mark, "");
		utimesSync(mark, new Date(5_000), new Date(5_000));
		expect(beganAt(mark), "written").toBe(5_000);
		expect(
			await deadlineOff({ turn: { began: mark, leftMs: 1_000 } }),
			"its limit from the mark, off the thread",
		).toBe(6_000);
	});

	// The queue deletes a job's mark with the job, while its call may run on.
	it("keeps a turn's mark once read, after the mark is gone", async () => {
		const folder = mkdtempSync(join(tmpdir(), "carried-turn-"));
		made.push(folder);
		const mark = join(folder, "j1.began");
		// Each job stands in the queue, so a mark not yet written is waiting.
		writeFileSync(join(folder, "j1.job"), "");
		writeFileSync(join(folder, "j2.job"), "");
		const turns = turnsRead();
		expect(turns.began(mark), "not written").toBeUndefined();
		writeFileSync(mark, "");
		utimesSync(mark, new Date(5_000), new Date(5_000));
		expect(turns.began(mark), "written").toBe(5_000);
		unlinkSync(mark);
		expect(turns.began(mark), "kept once gone").toBe(5_000);
		expect(await turns.beganOff(mark), "kept, off the thread").toBe(5_000);
		const other = join(folder, "j2.began");
		writeFileSync(other, "");
		utimesSync(other, new Date(7_000), new Date(7_000));
		expect(await turns.beganOff(other), "read off the thread").toBe(7_000);
		unlinkSync(other);
		expect(turns.began(other), "kept once gone, read off it").toBe(7_000);
	});

	// A watch a hand-on, a park or a restart starts may come after the queue
	// dropped the job and its mark both.
	it("reads a turn as begun at its first look once its job is gone, and as waiting while it stands", async () => {
		const folder = mkdtempSync(join(tmpdir(), "carried-turn-"));
		made.push(folder);
		const mark = join(folder, "j1.began");
		const job = join(folder, "j1.job");
		writeFileSync(job, "");
		let at = 8_000;
		const turns = turnsRead(() => at);
		expect(turns.began(mark), "its job still waits").toBeUndefined();
		expect(
			await turns.beganOff(mark),
			"still waits, off the thread",
		).toBeUndefined();
		unlinkSync(job);
		expect(turns.began(mark), "its job gone").toBe(8_000);
		at = 9_000;
		expect(turns.began(mark), "kept from that first look").toBe(8_000);
		expect(
			await turnsRead(() => at).beganOff(mark),
			"its job gone, off the thread",
		).toBe(9_000);
		expect(
			turnsRead(() => at).began(join(folder, "j1.other")),
			"a mark no queue names",
		).toBeUndefined();
		// A job that can't be read, here for a plain file where its folder
		// should be, may still wait: only one the folder says isn't there is gone.
		const plain = join(folder, "plain");
		writeFileSync(plain, "");
		const unreadable = join(plain, "j2.began");
		expect(
			turnsRead(() => at).began(unreadable),
			"its job unreadable",
		).toBeUndefined();
		expect(
			await turnsRead(() => at).beganOff(unreadable),
			"its job unreadable, off the thread",
		).toBeUndefined();
	});
});

describe("a carried call's watch", () => {
	it("reads the status it wrote as it ended, with its output", async () => {
		const work = await carried();
		const watch = watchCarried(work, new AbortController().signal, {
			everyMs: QUICK,
			alive: () => true,
		});
		writeFileSync(`${work.keep}.out`, "one\ntwo\n");
		writeFileSync(`${work.keep}.end`, "3\n");
		expect(await watch.ended).toEqual({
			how: "exited",
			code: 3,
			output: "one\ntwo\n",
		});
	});

	it("says a shell gone with no status as lost, with what it printed", async () => {
		const work = await carried();
		writeFileSync(`${work.keep}.out`, "last words\n");
		const watch = watchCarried(work, new AbortController().signal, {
			everyMs: QUICK,
			alive: () => false,
		});
		expect(await watch.ended).toEqual({ how: "lost", output: "last words\n" });
	});

	it("kills its work when stopped", async () => {
		const work = await carried();
		const stopped: CarriedShell[] = [];
		const stop = new AbortController();
		const watch = watchCarried(work, stop.signal, {
			everyMs: QUICK,
			alive: () => true,
			stop: (one) => stopped.push(one),
		});
		stop.abort();
		expect(await watch.ended).toEqual({ how: "stopped" });
		expect(stopped, "its group and mark were killed").toEqual([work]);
	});

	it("kills its work once its time limit runs out", async () => {
		const work = await carried({ deadline: 5000 });
		const stopped: CarriedShell[] = [];
		const watch = watchCarried(work, new AbortController().signal, {
			everyMs: QUICK,
			alive: () => true,
			now: () => 5000,
			stop: (one) => stopped.push(one),
		});
		expect((await watch.ended).how).toBe("timed-out");
		expect(stopped, "its work was killed").toEqual([work]);
	});

	// Its first look runs as the watch starts, so a hand-off straight after
	// says whether that look stopped it.
	it("spends none of its limit while it waits its turn", async () => {
		const work = await carried();
		const began = `${work.keep}.began`;
		const queued = { ...work, turn: { began, leftMs: 1000 } };
		// Its job still stands in the queue, so its turn hasn't come.
		writeFileSync(`${work.keep}.job`, "");
		const stopped: CarriedShell[] = [];
		// Each reading of the clock comes a limit after the last, so a turn
		// read as begun at any of them would time out at the next.
		let at = 6000;
		const moving = {
			everyMs: QUICK,
			alive: () => true,
			now: () => {
				at += 10_000;
				return at;
			},
			stop: (one: CarriedShell) => stopped.push(one),
		};
		const waiting = watchCarried(queued, new AbortController().signal, moving);
		waiting.handed();
		expect((await waiting.ended).how, "still waiting its turn").toBe("handed");
		const options = { ...moving, now: () => 6000 };
		writeFileSync(began, "");
		utimesSync(began, new Date(5000), new Date(5000));
		const running = watchCarried(queued, new AbortController().signal, options);
		expect((await running.ended).how, "at its limit from the turn").toBe(
			"timed-out",
		);
		expect(stopped, "its work was killed once").toEqual([queued]);
	});

	it("keeps its limit from the turn once its mark is gone", async () => {
		const work = await carried();
		const began = `${work.keep}.began`;
		writeFileSync(began, "");
		utimesSync(began, new Date(5000), new Date(5000));
		const queued = { ...work, turn: { began, leftMs: 1000 } };
		let at = 5500;
		let looks = 0;
		let looked: () => void = () => {};
		const aLookOn = new Promise<void>((resolve) => {
			looked = resolve;
		});
		const watch = watchCarried(queued, new AbortController().signal, {
			everyMs: QUICK,
			alive: () => {
				looks += 1;
				// The look after the mark went, whose limit is read just after.
				if (looks === 2) looked();
				return true;
			},
			now: () => at,
			stop: () => {},
		});
		// Its first look, as the watch started, read the mark.
		unlinkSync(began);
		at = 6000;
		await aLookOn;
		watch.handed();
		expect((await watch.ended).how, "at its limit from the turn").toBe(
			"timed-out",
		);
	});

	// As a hand-on, a park or a restart starts one, after the queue dropped
	// the job and its mark both.
	it("keeps a limit from its first look when its turn's job and mark are gone", async () => {
		const work = await carried();
		const queued = {
			...work,
			turn: { began: `${work.keep}.began`, leftMs: 1000 },
		};
		let at = 5000;
		let looks = 0;
		let looked: () => void = () => {};
		const aLookOn = new Promise<void>((resolve) => {
			looked = resolve;
		});
		const watch = watchCarried(queued, new AbortController().signal, {
			everyMs: QUICK,
			alive: () => {
				looks += 1;
				if (looks === 2) looked();
				return true;
			},
			now: () => at,
			stop: () => {},
		});
		// Its first look, as the watch started, read the turn as begun.
		at = 6000;
		await aLookOn;
		watch.handed();
		expect((await watch.ended).how, "at its limit from that look").toBe(
			"timed-out",
		);
	});

	it("lets it run on when it moves again", async () => {
		const work = await carried();
		const stopped: CarriedShell[] = [];
		const watch = watchCarried(work, new AbortController().signal, {
			everyMs: QUICK,
			alive: () => true,
			stop: (one) => stopped.push(one),
		});
		watch.handed();
		expect(await watch.ended).toEqual({ how: "handed" });
		expect(stopped, "nothing was killed").toEqual([]);
	});
});

describe("carried work", () => {
	it("is taken as a bash call only when it says all a watch needs", async () => {
		expect(isCarriedShell(await carried()), "a whole call").toBe(true);
		expect(
			isCarriedShell({ kind: "shell", keep: "/k", pid: 1, startedAt: 1 }),
			"one with no mark",
		).toBe(false);
		expect(isCarriedShell({ kind: "subagent" }), "another kind").toBe(false);
	});

	it("says whether it prints the environment only by a yes or a no", async () => {
		expect(
			isCarriedShell({ ...(await carried()), dumps: true }),
			"one that prints it",
		).toBe(true);
		expect(
			isCarriedShell({ ...(await carried()), dumps: "yes" }),
			"one that says it otherwise",
		).toBe(false);
	});

	it("carries a turn only as its mark and the limit it has left", async () => {
		const turn = { began: "/queue/j1.began", leftMs: 60_000 };
		expect(
			isCarriedShell({ ...(await carried()), turn }),
			"one waiting its turn",
		).toBe(true);
		expect(
			isCarriedShell({ ...(await carried()), turn: { began: turn.began } }),
			"a turn with no limit",
		).toBe(false);
		expect(
			isCarriedShell({ ...(await carried()), turn: "soon" }),
			"a turn said otherwise",
		).toBe(false);
	});
});

// A Mac has no /proc: its proof is what `ps` shows of the pid's command
// line, since Apple's /bin/bash shows `-E` no environment. A pid it can't
// say of, gone or printed twice, is never proved the call, so a stop never
// kills a pid taken again with its group (#2495 F23, F17); but a look
// leaves it running, as an unreadable /proc does, so a ps that fails is
// never said to have ended a call that runs on (#2495 F83, F89).
describe("whether a pid is still the call it was, on a Mac", () => {
	const unreadable = () => {
		throw new Error("no /proc");
	};
	const showing =
		(shell: number | false | undefined, asked: string[] = []) =>
		(): MacReading => ({
			platform: "darwin",
			shell: (_pid, mark) => {
				asked.push(mark);
				return shell;
			},
			environments: () => new Map(),
		});
	const marked = showing(4242);
	const another = showing(false);
	const none = showing(undefined);

	it("is where ps proves the call's shell or can't say, never where it shows another's", () => {
		const asked: string[] = [];
		expect(
			carriesMark(4242, "m1", unreadable, showing(4242, asked)()),
			"proved",
		).toBe(true);
		expect(asked, "asked of the call's own mark").toEqual(["m1"]);
		expect(carriesMark(4242, "m1", unreadable, another()), "another's").toBe(
			false,
		);
		expect(
			carriesMark(4242, "m1", unreadable, none()),
			"one ps can't say of is left to its pid",
		).toBe(true);
	});

	it("is there while ps shows its mark or can't say, and not once it shows another's", () => {
		expect(alive(process.pid, "m1", marked()), "shown marked").toBe(true);
		expect(alive(process.pid, "m1", none()), "ps can't say").toBe(true);
		expect(alive(process.pid, "m1", another()), "another's").toBe(false);
	});

	it("is proved only where ps shows the mark, never for pid 1 or below", () => {
		expect(provedCall(4242, "m1", unreadable, marked()), "shown marked").toBe(
			true,
		);
		expect(provedCall(4242, "m1", unreadable, another()), "another's").toBe(
			false,
		);
		expect(provedCall(4242, "m1", unreadable, none()), "ps can't say").toBe(
			false,
		);
		expect(provedCall(1, "m1", unreadable, marked()), "pid 1").toBe(false);
	});

	it("is stopped with its group only once ps proves it, its stragglers reaped by mark", async () => {
		const leader = spawn("sleep", ["30"], { detached: true, stdio: "ignore" });
		const pid = leader.pid ?? 0;
		running.push(pid);
		const exited = new Promise<"exited">((done) =>
			leader.once("exit", () => done("exited")),
		);
		const runningAfter = (ms: number) =>
			new Promise<"running">((done) => setTimeout(() => done("running"), ms));
		let reapLooks = 0;
		const work = await carried({ pid, mark: "m1" });
		stopCarried(work, {
			platform: "darwin",
			shell: () => undefined,
			environments: () => {
				reapLooks++;
				return new Map();
			},
		});
		expect(
			await Promise.race([exited, runningAfter(SPARED_FOR_MS)]),
			"a pid ps can't prove is spared",
		).toBe("running");
		expect(reapLooks, "its mark still reaped").toBeGreaterThan(0);
		stopCarried(work, {
			platform: "darwin",
			shell: () => pid,
			environments: () => new Map(),
		});
		expect(
			await Promise.race([exited, runningAfter(GONE_WITHIN_MS)]),
			"one ps proves is killed",
		).toBe("exited");
	});
});
