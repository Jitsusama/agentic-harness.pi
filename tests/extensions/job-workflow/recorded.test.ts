/**
 * Each running bash job recorded once under its session and its pi,
 * asked again for a minute while its call has nothing to record yet,
 * recorded again under a session it rolls over to, and taken back at a
 * close for good; taken up again as a carry of what the session doesn't
 * already hold; and a cut-off notice that calls no job dead the session
 * took up again. Every running job, of any kind, is noted by session,
 * moved with a rollover and taken back as nothing runs or at a close,
 * each with since when it runs and, for a command with a time limit,
 * until when, written again while a command waits its turn so its end
 * is noted once that turn begins, even once the queue has deleted its
 * mark, and never again by a pi that handed its jobs off. Each note
 * written or taken back is said as the session's waits.
 */

import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leftDead } from "../../../extensions/job-workflow/cut-off.ts";
import type { JobEntry } from "../../../extensions/job-workflow/jobs.ts";
import {
	QUEUED_AGAIN_MS,
	RECORD_AGAIN_MS,
	RECORD_FOR_MS,
	recordedCarry,
	recordJobs,
} from "../../../extensions/job-workflow/recorded.ts";
import type { RunningNote } from "../../../extensions/job-workflow/running.ts";
import type { CarriedShell } from "../../../lib/internal/shell/carried.ts";
import type { KeptJob } from "../../../lib/internal/shell/kept-jobs.ts";
import type { CarriedWork } from "../../../lib/jobs/host.ts";
import type { JobWait } from "../../../lib/jobs/waits.ts";

function shell(mark: string): CarriedShell {
	return {
		kind: "shell",
		keep: `/kept/${mark}`,
		pid: 4242,
		mark,
		startedAt: 1,
	};
}

/** `ms` as the note writes it. */
const iso = (ms: number) => new Date(ms).toISOString();

/** A running job whose carry answers what `work()` gives. */
function job(
	id: string,
	work: () => CarriedWork | undefined,
	kind = "bash",
): JobEntry {
	return {
		id,
		state: "running",
		spec: {
			kind,
			label: `run ${id}`,
			toolCallId: `call-${id}`,
			carry: {
				what: work,
				handed: () => {},
			},
		},
	};
}

/** The pi the recorder says holds the jobs. */
const OWNER = 77;

/**
 * A recorder over `entries` writing into `written` and taking back into
 * `forgotten`, for the session `at.session`, its asks run by hand (each
 * one's wait in `waits`), its clock at `at.now`, and each queued turn's
 * start read from `began` by its mark, or from the marks on disk where
 * no `began` is given.
 */
function recorder(
	entries: JobEntry[],
	written: KeptJob[],
	at: { session: string; now: number } = { session: "s1", now: 0 },
	forgotten: string[] = [],
	notes: Map<string, RunningNote> = new Map(),
	began?: Map<string, number>,
) {
	const again: (() => void)[] = [];
	const waits: number[] = [];
	const recording = recordJobs(
		() => ({ list: () => entries }),
		() => at.session,
		{
			write: (kept) => written.push(kept),
			forget: (keep) => forgotten.push(keep),
			later: (ms, run) => {
				waits.push(ms);
				again.push(run);
				return () => {
					// One already run by hand has nothing left to take back.
					const at = again.indexOf(run);
					if (at >= 0) again.splice(at, 1);
				};
			},
			now: () => at.now,
			owner: OWNER,
			note: (session, note) => notes.set(session, note),
			unnote: (session) => notes.delete(session),
			...(began === undefined
				? {}
				: { began: (path: string) => began.get(path) }),
		},
	);
	return { recording, again, waits };
}

describe("recording a session's jobs", () => {
	it("writes each running bash job once, under its session", () => {
		const written: KeptJob[] = [];
		const { recording } = recorder([job("j1", () => shell("m1"))], written);
		recording.changed();
		recording.changed();
		expect(written).toEqual([
			{
				session: "s1",
				id: "j1",
				kind: "bash",
				label: "run j1",
				toolCallId: "call-j1",
				owner: OWNER,
				work: shell("m1"),
			},
		]);
	});

	it("records a job again under the session it rolled over to", () => {
		const written: KeptJob[] = [];
		const at = { session: "s1", now: 0 };
		const { recording } = recorder([job("j1", () => shell("m1"))], written, at);
		recording.changed();
		at.session = "s2";
		recording.changed();
		expect(written.map((kept) => kept.session)).toEqual(["s1", "s2"]);
	});

	it("asks a call with nothing to record yet again, until it has", () => {
		let work: CarriedShell | undefined;
		const written: KeptJob[] = [];
		const { recording, again } = recorder([job("j1", () => work)], written);
		recording.changed();
		expect(written, "nothing yet").toEqual([]);
		expect(again, "asked again later").toHaveLength(1);
		work = shell("m1");
		again[0]?.();
		expect(
			written.map((kept) => kept.id),
			"recorded once it could be",
		).toEqual(["j1"]);
	});

	it("stops asking a call with nothing to record a minute on, however often changed", () => {
		const written: KeptJob[] = [];
		const at = { session: "s1", now: 0 };
		const { recording, again } = recorder(
			[job("j1", () => undefined)],
			written,
			at,
		);
		for (let change = 0; change < 100; change += 1) recording.changed();
		expect(again, "still asking within the minute").toHaveLength(1);
		at.now = RECORD_FOR_MS;
		again.shift()?.();
		expect(again, "no more asks past it").toEqual([]);
	});

	it("never records work of another kind, nor asks again for it", () => {
		const written: KeptJob[] = [];
		const { recording, again } = recorder(
			[job("j1", () => ({ kind: "subagent", id: "x" }), "subagent")],
			written,
		);
		recording.changed();
		expect(written).toEqual([]);
		expect(again).toEqual([]);
	});

	it("cancels its pending ask once stopped, and records on a later change", () => {
		let work: CarriedShell | undefined;
		const written: KeptJob[] = [];
		const { recording, again } = recorder([job("j1", () => work)], written);
		recording.changed();
		recording.stop();
		expect(again, "nothing pending").toEqual([]);
		work = shell("m1");
		recording.changed();
		expect(written.map((kept) => kept.id)).toEqual(["j1"]);
	});

	it("takes back what it recorded at a close for good, and records no more", () => {
		const written: KeptJob[] = [];
		const forgotten: string[] = [];
		const { recording } = recorder(
			[job("j1", () => shell("m1"))],
			written,
			{ session: "s1", now: 0 },
			forgotten,
		);
		recording.changed();
		recording.forget();
		recording.changed();
		expect(forgotten, "its record taken back").toEqual(["/kept/m1"]);
		expect(written, "written once, before the close").toHaveLength(1);
	});
});

describe("noting a session's running jobs", () => {
	it("notes every running job, of any kind, under its pi", () => {
		const notes = new Map<string, RunningNote>();
		const entries = [
			job("j1", () => shell("m1")),
			job("j2", () => undefined, "fleet"),
		];
		const { recording } = recorder(entries, [], undefined, [], notes);
		recording.changed();
		expect(notes.get("s1"), "both jobs, under this pi").toEqual({
			owner: OWNER,
			jobs: [
				{ id: "j1", label: "run j1", since: iso(1) },
				{ id: "j2", label: "run j2", since: iso(0) },
			],
		});
	});

	it("notes a command since it started and until its time limit, other work since first seen", () => {
		const notes = new Map<string, RunningNote>();
		const at = { session: "s1", now: 5000 };
		const entries = [
			job("j1", () => ({ ...shell("m1"), startedAt: 1000, deadline: 61_000 })),
			job("j2", () => undefined, "fleet"),
		];
		const { recording } = recorder(entries, [], at, [], notes);
		recording.changed();
		at.now = 9000;
		entries.push(job("j3", () => undefined, "review"));
		recording.changed();
		expect(notes.get("s1")?.jobs, "each since its own start").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000), until: iso(61_000) },
			{ id: "j2", label: "run j2", since: iso(5000) },
			{ id: "j3", label: "run j3", since: iso(9000) },
		]);
	});

	it("leaves out a time no date can say, and notes the rest", () => {
		const notes = new Map<string, RunningNote>();
		const entries = [
			job("j1", () => ({ ...shell("m1"), startedAt: 1000, deadline: 1e20 })),
			job("j2", () => shell("m2")),
			job("j3", () => ({ ...shell("m3"), startedAt: 1e20 })),
		];
		const { recording } = recorder(entries, [], undefined, [], notes);
		expect(() => recording.changed(), "a job's start goes on").not.toThrow();
		expect(notes.get("s1")?.jobs, "no until past the last date").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000) },
			{ id: "j2", label: "run j2", since: iso(1) },
			{ id: "j3", label: "run j3", since: iso(0) },
		]);
	});

	it("notes a job again since a new first sight once it has stopped running", () => {
		const notes = new Map<string, RunningNote>();
		const at = { session: "s1", now: 1000 };
		const entries = [
			job("j1", () => undefined, "fleet"),
			job("j2", () => undefined, "fleet"),
		];
		const { recording } = recorder(entries, [], at, [], notes);
		recording.changed();
		entries[1] = { ...job("j2", () => undefined, "fleet"), state: "finished" };
		recording.changed();
		at.now = 2000;
		entries[1] = job("j2", () => undefined, "fleet");
		recording.changed();
		expect(notes.get("s1")?.jobs, "j2 seen afresh").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000) },
			{ id: "j2", label: "run j2", since: iso(2000) },
		]);
	});

	it("notes a queued command's end once its turn begins, asking again while it waits", () => {
		const notes = new Map<string, RunningNote>();
		const began = new Map<string, number>();
		const queued = {
			...shell("m1"),
			startedAt: 1000,
			turn: { began: "/jobs/q1.began", leftMs: 60_000 },
		};
		const { recording, again, waits } = recorder(
			[job("j1", () => queued)],
			[],
			undefined,
			[],
			notes,
			began,
		);
		recording.changed();
		expect(notes.get("s1")?.jobs, "no end while it waits").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000) },
		]);
		expect(waits, "asked again while it waits").toEqual([QUEUED_AGAIN_MS]);

		again.shift()?.();
		expect(waits, "still waiting, so asked again").toHaveLength(2);

		began.set("/jobs/q1.began", 30_000);
		again.shift()?.();
		expect(notes.get("s1")?.jobs, "its end, from its turn").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000), until: iso(90_000) },
		]);
		expect(again, "nothing waits, so nothing is asked").toEqual([]);
	});

	it("notes a queued command's end once the queue has deleted its turn with its job", () => {
		const notes = new Map<string, RunningNote>();
		const queue = mkdtempSync(join(tmpdir(), "turns-"));
		const queued = {
			...shell("m1"),
			startedAt: 1000,
			turn: { began: join(queue, "q1.began"), leftMs: 60_000 },
		};
		const { recording, again } = recorder(
			[job("j1", () => queued)],
			[],
			{ session: "s1", now: 30_000 },
			[],
			notes,
		);
		recording.changed();
		expect(notes.get("s1")?.jobs, "its end, from its first look").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000), until: iso(90_000) },
		]);
		expect(again, "its turn began, so nothing is asked").toEqual([]);
	});

	// Council 000017 on #2684, F1: the case above passes as well for a
	// reader that never reads the queue, or one that forgets a mark.
	it("notes no end while its job waits in the queue, and keeps the end its mark gave once the queue deletes both", () => {
		const notes = new Map<string, RunningNote>();
		const queue = mkdtempSync(join(tmpdir(), "turns-"));
		const mark = join(queue, "q1.began");
		writeFileSync(join(queue, "q1.job"), "");
		const at = { session: "s1", now: 30_000 };
		const queued = {
			...shell("m1"),
			startedAt: 1000,
			turn: { began: mark, leftMs: 60_000 },
		};
		const { recording, again } = recorder(
			[job("j1", () => queued)],
			[],
			at,
			[],
			notes,
		);
		recording.changed();
		expect(notes.get("s1")?.jobs, "no end while its job waits").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000) },
		]);
		expect(again, "asked again while it waits").toHaveLength(1);

		writeFileSync(mark, "");
		utimesSync(mark, 40, 40);
		at.now = 45_000;
		again.shift()?.();
		expect(notes.get("s1")?.jobs, "its end, from its mark").toEqual([
			{ id: "j1", label: "run j1", since: iso(1000), until: iso(100_000) },
		]);

		rmSync(queue, { recursive: true });
		at.now = 70_000;
		recording.changed();
		expect(
			notes.get("s1")?.jobs,
			"the mark it read, not a look after the queue deleted it",
		).toEqual([
			{ id: "j1", label: "run j1", since: iso(1000), until: iso(100_000) },
		]);
	});

	it("asks nothing more once it hands its jobs off", () => {
		const notes = new Map<string, RunningNote>();
		const queued = {
			...shell("m1"),
			turn: { began: "/jobs/q1.began", leftMs: 60_000 },
		};
		const { recording, again } = recorder(
			[job("j1", () => queued)],
			[],
			undefined,
			[],
			notes,
			new Map(),
		);
		recording.changed();
		expect(again, "asked again while it waits").toHaveLength(1);

		recording.handOff();
		expect(again, "the taking runtime keeps the note").toEqual([]);
	});

	it("asks again sooner for a call not yet recordable than for one queued", () => {
		const queued = job("j2", () => ({
			...shell("m2"),
			turn: { began: "/jobs/q2.began", leftMs: 1000 },
		}));
		const { recording, waits } = recorder(
			[job("j1", () => undefined), queued],
			[],
			undefined,
			[],
			new Map(),
			new Map(),
		);
		recording.changed();
		expect(waits, "one ask, a second on").toEqual([RECORD_AGAIN_MS]);
	});

	it("notes work that carries its own start since then, across a reload", () => {
		const notes = new Map<string, RunningNote>();
		const at = { session: "s1", now: 50_000 };
		const { recording, again } = recorder(
			[job("j1", () => ({ kind: "fleet", startedAt: 2000 }), "fleet")],
			[],
			at,
			[],
			notes,
		);
		recording.changed();
		expect(notes.get("s1")?.jobs, "since the fleet began").toEqual([
			{ id: "j1", label: "run j1", since: iso(2000) },
		]);
		expect(again, "a fleet waits no turn").toEqual([]);
	});

	it("leaves out a job once it has finished", () => {
		const notes = new Map<string, RunningNote>();
		const entries = [
			job("j1", () => shell("m1")),
			job("j2", () => undefined, "fleet"),
		];
		const { recording } = recorder(entries, [], undefined, [], notes);
		recording.changed();
		entries[1] = { ...job("j2", () => undefined, "fleet"), state: "finished" };
		recording.changed();
		expect(notes.get("s1")?.jobs, "only the one still running").toEqual([
			{ id: "j1", label: "run j1", since: iso(1) },
		]);
	});

	it("takes its note back at a hand-off, keeping each call's record", () => {
		const notes = new Map<string, RunningNote>();
		const forgotten: string[] = [];
		const { recording } = recorder(
			[job("j1", () => shell("m1"))],
			[],
			undefined,
			forgotten,
			notes,
		);
		recording.changed();
		recording.handOff();
		expect(notes.size, "the taking runtime notes them again").toBe(0);
		expect(forgotten, "the record names this same pi").toEqual([]);
	});

	it("leaves the note its last pi left, and takes its own back once nothing runs", () => {
		const notes = new Map<string, RunningNote>([
			["s1", { owner: 1, jobs: [{ id: "j9", label: "left" }] }],
		]);
		const entries: JobEntry[] = [];
		const { recording } = recorder(entries, [], undefined, [], notes);
		recording.changed();
		expect(notes.has("s1"), "a note its last pi left waits to be read").toBe(
			true,
		);

		entries.push(job("j1", () => shell("m1")));
		recording.changed();
		entries.length = 0;
		recording.changed();
		expect(notes.has("s1"), "nothing runs, so nothing is noted").toBe(false);
	});

	it("moves its note to the session it rolled over to", () => {
		const notes = new Map<string, RunningNote>();
		const at = { session: "s1", now: 0 };
		const { recording } = recorder(
			[job("j1", () => shell("m1"))],
			[],
			at,
			[],
			notes,
		);
		recording.changed();
		at.session = "s2";
		recording.changed();
		expect([...notes.keys()], "only the session it is now").toEqual(["s2"]);
	});

	it("takes its note back at a close for good", () => {
		const notes = new Map<string, RunningNote>();
		const { recording } = recorder(
			[job("j1", () => shell("m1"))],
			[],
			undefined,
			[],
			notes,
		);
		recording.changed();
		recording.forget();
		expect(notes.size, "a close stops what was noted").toBe(0);
	});
});

describe("saying what a session waits on", () => {
	/** A recorder over `entries` for `at.session`, keeping what it said. */
	function saying(
		entries: JobEntry[],
		at: { session: string } = { session: "s1" },
	) {
		const said: [string, readonly JobWait[]][] = [];
		const notes = new Map<string, RunningNote>();
		const recording = recordJobs(
			() => ({ list: () => entries }),
			() => at.session,
			{
				write: () => undefined,
				forget: () => undefined,
				later: () => () => undefined,
				now: () => 0,
				owner: OWNER,
				note: (session, note) => notes.set(session, note),
				unnote: (session) => notes.delete(session),
				began: () => undefined,
				said: (session, waits) => said.push([session, waits]),
			},
		);
		return { recording, said, notes };
	}

	it("says the jobs its note names each time the note changes, and none once it goes", () => {
		const entries = [
			job("j1", () => ({ ...shell("m1"), startedAt: 1000, deadline: 61_000 })),
		];
		const { recording, said, notes } = saying(entries);
		recording.changed();
		recording.changed();
		expect(said, "an unchanged note says nothing again").toEqual([
			[
				"s1",
				[{ job: "j1", label: "run j1", since: iso(1000), until: iso(61_000) }],
			],
		]);
		expect(
			said[0]?.[1].map((wait) => wait.job),
			"the same jobs as the note",
		).toEqual(notes.get("s1")?.jobs.map((noted) => noted.id));

		entries.length = 0;
		recording.changed();
		expect(said.at(-1), "nothing runs").toEqual(["s1", []]);
	});

	it("says none for the session it left at a rollover, a hand-off and a close", () => {
		const at = { session: "s1" };
		const entries = [job("j1", () => shell("m1"))];
		const { recording, said } = saying(entries, at);
		recording.changed();
		at.session = "s2";
		recording.changed();
		expect(said.map(([session, waits]) => [session, waits.length])).toEqual([
			["s1", 1],
			["s1", 0],
			["s2", 1],
		]);

		recording.handOff();
		expect(said.at(-1), "the taking runtime says them again").toEqual([
			"s2",
			[],
		]);

		recording.changed();
		recording.forget();
		expect(said.at(-1), "a close stops them").toEqual(["s2", []]);
	});
});

describe("taking recorded jobs up", () => {
	const kept = (id: string): KeptJob => ({
		session: "s1",
		id,
		kind: "bash",
		label: `run ${id}`,
		work: shell(id),
	});

	it("carries what the session doesn't already hold", () => {
		expect(
			recordedCarry("s1", new Set(["j1"]), 7, () => [kept("j1"), kept("j2")]),
		).toEqual({
			at: 7,
			jobs: [{ id: "j2", kind: "bash", label: "run j2", work: shell("j2") }],
			results: [],
		});
	});

	it("carries nothing when every recorded job is held", () => {
		expect(
			recordedCarry("s1", new Set(["j1"]), 7, () => [kept("j1")]),
		).toBeUndefined();
	});
});

describe("a cut-off once its jobs are taken up", () => {
	const cut = {
		at: 1,
		running: false,
		jobs: [
			{ id: "j1", label: "run j1" },
			{ id: "j2", label: "run j2" },
		],
	};

	it("names only the jobs still dead", () => {
		expect(leftDead(cut, new Set(["j1"]))?.jobs).toEqual([
			{ id: "j2", label: "run j2" },
		]);
	});

	it("says nothing when every job lives on and no run was cut", () => {
		expect(leftDead(cut, new Set(["j1", "j2"]))).toBeUndefined();
	});

	it("still says a run was cut, when one was", () => {
		expect(leftDead({ ...cut, running: true }, new Set(["j1", "j2"]))).toEqual({
			at: 1,
			running: true,
			jobs: [],
		});
	});

	it("says nothing of a run its host carried on, once its jobs live on", () => {
		expect(
			leftDead(
				{ ...cut, running: true, runCarried: true },
				new Set(["j1", "j2"]),
			),
		).toBeUndefined();
	});

	it("is left whole when nothing was taken up", () => {
		expect(leftDead(cut, new Set())).toBe(cut);
	});
});
