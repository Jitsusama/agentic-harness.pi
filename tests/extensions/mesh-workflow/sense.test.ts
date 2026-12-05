/**
 * mesh_sense: a cell saying what it wants word of from outside, dropping
 * it, reading what the node's receptors sensed, and waiting for word.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Local } from "../../../extensions/mesh-workflow/tools/local.ts";
import {
	type SenseParams,
	type SenseState,
	type Sensing,
	sense,
	takeUpWait,
} from "../../../extensions/mesh-workflow/tools/sense.ts";
import type { Job, JobCarry, JobOutcome } from "../../../lib/jobs/index.ts";
import { localPeer } from "../../../lib/mesh/peer.ts";
import {
	OUTSIDE_DATA,
	type Sensed,
	type Tray,
	type TrayAnswer,
} from "../../../lib/mesh/sensed.ts";
import { surroundingsAt } from "../../lib/mesh/presence/support/presences.ts";
import { until } from "../../support/until.ts";

const UNIT = "changes/git.example/jsama/tern/12";

/** The first want a cell says in these tests, by the clock they pin. */
const FIRST = "sense@2026-12-04T23:40:00.000Z";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-sense-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** What a test's tray answers: every read the same, each wait the next in turn. */
interface Answers {
	read?: TrayAnswer;
	/** A wait past the last of these finds the time passed. */
	waits?: (TrayAnswer | Promise<TrayAnswer>)[];
}

/** A tray that answers what a test gives it, keeping what it was asked. */
function trayOf(answers: Answers) {
	const asked: unknown[][] = [];
	const waits = [...(answers.waits ?? [])];
	const tray: Tray = {
		read: async (after) => {
			asked.push(["read", after]);
			return answers.read ?? { records: [] };
		},
		wait: async (seconds, after) => {
			asked.push(["wait", seconds, after]);
			return (await waits.shift()) ?? { records: [] };
		},
	};
	return { tray, asked };
}

/** A job host's jobs, each keeping what it finished with and whether it was taken back. */
function jobsOf() {
	const finished: JobOutcome[] = [];
	const withdrawn: string[] = [];
	const stops = new Map<string, AbortController>();
	let next = 7;
	const start = (): Job => {
		const id = `j${next++}`;
		const stop = new AbortController();
		stops.set(id, stop);
		return {
			id,
			signal: stop.signal,
			finish: (outcome) => {
				finished.push(outcome);
			},
			onDelivered: () => {},
			withdraw: () => {
				withdrawn.push(id);
				finished.pop();
				return true;
			},
		};
	};
	return {
		start,
		finished,
		withdrawn,
		stop: (id: string) => stops.get(id)?.abort(),
	};
}

/** A cell on the mesh, and its tool called with `params`. */
function cell(answers: Answers = {}, state: SenseState = {}) {
	const peer = localPeer(surroundingsAt(root));
	const { tray, asked } = trayOf(answers);
	const jobs = jobsOf();
	const labels: string[] = [];
	const carries: JobCarry[] = [];
	const sensing: Sensing = {
		tray,
		now: () => new Date("2026-12-04T23:40:00.000Z"),
		state,
		hold: (label, carry) => {
			labels.push(label);
			carries.push(carry);
			return jobs.start();
		},
	};
	const call = async (params: SenseParams) => {
		const answered = await sense({ peer } as unknown as Local, params, sensing);
		return answered.content[0]?.text ?? "";
	};
	/** The waits the tray was asked for, as seconds and the number asked past. */
	const waited = () => asked.filter(([what]) => what === "wait");
	return { peer, call, asked, waited, labels, carries, sensing, ...jobs };
}

/** A record of the first want, told of its unit's checks. */
const record = (over: Partial<Sensed> = {}): Sensed => ({
	want: FIRST,
	state: "taken",
	seq: 7,
	told: [
		{
			unit: UNIT,
			at: "2026-12-04T23:50:00Z",
			changed: ["checks"],
			fields: { checks: ["passing"] },
		},
	],
	...over,
});

/** What the tray answers with `records`, the highest number among them said. */
const holding = (...records: Sensed[]): TrayAnswer => ({
	records,
	last: Math.max(...records.map((one) => one.seq ?? 0)),
});

/** A wait's answer a test gives when it chooses. */
function later() {
	let change: (answer: TrayAnswer) => void = () => {};
	const wait = new Promise<TrayAnswer>((resolve) => {
		change = resolve;
	});
	return { wait, change };
}

describe("saying and dropping what a cell wants word of", () => {
	it("says a sense in the cell's presence, and how word of it comes", async () => {
		const { peer, call } = cell();

		const said = await call({ action: "want", said: `${UNIT} on=checks` });

		expect(peer.senses.map((one) => one.said)).toEqual([`${UNIT} on=checks`]);
		expect(said).toContain(FIRST);
		expect(said).toMatch(/Action wait hands this session the word/);
	});

	it("refuses a line the node wouldn't take, saying what is wrong with it", async () => {
		const { peer, call } = cell();

		const said = await call({ action: "want", said: "changes" });

		expect(said).toMatch(/^⊘ Not wanted: .*1 to 8 parts/);
		expect(peer.senses).toEqual([]);
	});

	// A cell told its want stands on a machine nothing senses for would
	// wait on word that never comes.
	it("says so when nothing here keeps a tray, and how to look meanwhile", async () => {
		const { peer, call } = cell({
			read: { unanswered: "no node here keeps a tray yet", noTray: true },
		});

		const said = await call({ action: "want", said: UNIT });

		expect(peer.senses).toHaveLength(1);
		expect(said).toMatch(/no node here keeps a tray yet/);
		expect(said).toMatch(/no word of it will come/);
	});

	// Council 000019: told "look at nothing meanwhile" whenever the tray
	// failed another way, a cell stopped looking at a change nothing
	// watched for it.
	it("promises no word where the tray couldn't be read, and says why", async () => {
		const { call } = cell({
			read: { unanswered: "the node doesn't hold 7M6JKG as a cell" },
		});

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/the tray wasn't read: the node doesn't hold 7M6JKG/);
		expect(said).toMatch(/isn't known/);
		expect(said).not.toMatch(/look at nothing meanwhile/);
	});

	it("drops a sense by its id or by what it said, and names those held when none matches", async () => {
		const { peer, call } = cell();
		await call({ action: "want", said: UNIT });
		await call({ action: "want", said: "changes/git.example/jsama/tern/13" });

		expect(await call({ action: "drop", id: "sense@nothing" })).toMatch(
			/^⊘ .*sense@2026-12-04T23:40:00.000Z/,
		);
		await call({ action: "drop", id: FIRST });
		await call({ action: "drop", said: "changes/git.example/jsama/tern/13" });

		expect(peer.senses).toEqual([]);
	});

	// The node says no last word of a want its cell lowered (J181AW,
	// 5 December), so a wait left on nothing would only run out its time
	// and take a turn to say so.
	it("ends the wait under way, saying nothing, when the last sense is dropped", async () => {
		const { wait } = later();
		const { call, finished, withdrawn, sensing } = cell({ waits: [wait] });
		await call({ action: "want", said: UNIT });
		await call({ action: "wait" });

		const said = await call({ action: "drop", id: FIRST });

		expect(said).toMatch(/The wait under way as j7 ended with it/);
		expect(withdrawn).toEqual(["j7"]);
		expect(finished, "nothing is said of it").toEqual([]);
		expect(sensing.state.waiting).toBeUndefined();
	});
});

describe("reading the tray", () => {
	it("shows each want with what the node told of it, as outside data", async () => {
		const { call } = cell({ read: holding(record()) });
		await call({ action: "want", said: UNIT });

		const said = await call({ action: "read" });

		expect(said.split("\n")[0]).toBe(OUTSIDE_DATA);
		expect(said).toContain(`${UNIT}: taken`);
		expect(said).toContain("checks=passing");
	});

	it("shows the wants held and why the tray wasn't read, when it wasn't", async () => {
		const { call } = cell({ read: { unanswered: "mycelium said: no" } });
		await call({ action: "want", said: UNIT });

		const said = await call({ action: "read" });

		expect(said).toContain("no word of it from the node yet");
		expect(said).toContain("mycelium said: no");
	});
});

describe("waiting on the tray", () => {
	it("hands the wait to a job, and says the changed record as that job's result", async () => {
		const { wait, change } = later();
		const { call, waited, finished, labels } = cell({
			read: holding(record({ told: [] })),
			waits: [wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "read" });

		const said = await call({ action: "wait", seconds: 120 });
		expect(said).toMatch(/j7/);
		expect(labels).toEqual(["word of 1 sense"]);
		expect(finished, "nothing is said until the tray changes").toEqual([]);
		expect(await call({ action: "wait" })).toMatch(/already under way as j7/);

		change(holding(record({ seq: 9 })));
		await until("the wait's word", () => finished.length > 0);

		expect(waited(), "past the last record read").toEqual([["wait", 120, 7]]);
		expect(finished).toHaveLength(1);
		expect(finished[0]?.summary.split("\n")[1]).toBe(OUTSIDE_DATA);
		expect(finished[0]?.summary).toContain("checks=passing");
	});

	// Council 000019: a wait that named no record asked for changes from
	// then on, so one written between the want and the wait was never
	// said, to a cell told to look at nothing meanwhile.
	it("asks past nothing when no record was read, so a change before the wait is said", async () => {
		const { call, waited, finished } = cell({
			waits: [holding(record({ seq: 3 }))],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);

		expect(waited()).toEqual([["wait", 60, 0]]);
		expect(finished[0]?.summary).toContain("checks=passing");
	});

	it("waits on under one job past a record that says nothing yet, then asks past what it said", async () => {
		const { call, waited, finished, sensing } = cell({
			waits: [
				holding(record({ seq: 3, told: [] })),
				holding(record({ seq: 5 })),
			],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);

		expect(waited()).toEqual([
			["wait", 60, 0],
			["wait", 60, 3],
		]);
		expect(finished).toHaveLength(1);
		expect(sensing.state.after, "the next wait asks past it").toBe(5);
	});

	// A line from a newer node that isn't read here as a record still
	// carries its number; left behind, every wait returned for it at once.
	it("asks past a line it couldn't read as a record, and ends on one it was already past", async () => {
		const { call, waited, finished } = cell({
			waits: [
				{ records: [], last: 4 },
				{ records: [], last: 4 },
			],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(waited()).toEqual([
			["wait", 60, 0],
			["wait", 60, 4],
		]);
		expect(finished[0]).toMatchObject({ failed: true });
		expect(finished[0]?.summary).toMatch(/already been asked past \(4\)/);
	});

	// The node's count begins again only where it lost what it held
	// (J181AW, 5 December); held to the old number, every later wait
	// would say no word while the tray held it.
	it("reads from the beginning where the tray's count is below the one kept, or it holds nothing", async () => {
		const began = cell(
			{ read: holding(record({ seq: 2, told: [] })) },
			{ after: 90 },
		);
		await began.call({ action: "want", said: UNIT });
		await began.call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => began.finished.length > 0);

		const empty = cell({}, { after: 90 });
		await empty.call({ action: "want", said: UNIT });
		await empty.call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => empty.finished.length > 0);

		expect(began.waited()).toEqual([["wait", 60, 0]]);
		expect(empty.waited()).toEqual([["wait", 60, 0]]);
	});

	it("says that no word came when the time passes, and waits again under a new job when asked", async () => {
		const { call, finished, waited } = cell();
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(finished[0]?.summary).toMatch(
			/No word in 60 seconds of this cell's 1 sense\. They still stand/,
		);
		expect(await call({ action: "wait", seconds: 30 })).toMatch(/as j8/);
		await until("the second wait's end", () => finished.length > 1);
		expect(waited()).toHaveLength(2);
	});

	it("says why a wait ended unread, and that none will come where no tray is kept", async () => {
		const failed = cell({
			waits: [{ unanswered: "mycelium didn't end its wait" }],
		});
		await failed.call({ action: "want", said: UNIT });
		await failed.call({ action: "wait" });
		await until("the wait's end", () => failed.finished.length > 0);

		const none = cell({
			read: { unanswered: "no node here keeps a tray yet", noTray: true },
		});
		await none.call({ action: "want", said: UNIT });
		await none.call({ action: "wait" });
		await until("the wait's end", () => none.finished.length > 0);

		expect(failed.finished[0]).toMatchObject({ failed: true });
		expect(failed.finished[0]?.summary).toMatch(
			/ended unread: mycelium didn't end its wait\. They still stand/,
		);
		expect(none.finished[0]?.summary).toMatch(/no word of it will come/);
		expect(none.waited(), "nothing is waited on where no tray is").toEqual([]);
	});

	it("says nothing of a wait its job was stopped under, and lets the next begin", async () => {
		const { wait, change } = later();
		const { call, finished, stop, sensing } = cell({ waits: [wait] });
		await call({ action: "want", said: UNIT });
		await call({ action: "wait" });

		stop("j7");
		expect(await call({ action: "wait" }), "a stopped wait holds none").toMatch(
			/as j8/,
		);
		await until("the second wait's end", () => finished.length > 0);
		change(holding(record({ seq: 9 })));
		await new Promise((resolve) => setImmediate(resolve));

		expect(
			finished.map((one) => one.summary),
			"only the second wait, which found its time passed, speaks",
		).toEqual([expect.stringMatching(/^No word/)]);
		expect(sensing.state.after, "the stopped wait's answer is not read").toBe(
			0,
		);
	});

	// A reload replaces the cell's peer, and the job outlives the call
	// that began it: read from that call's peer, a sense wanted after the
	// reload was never one the wait had word of.
	it("reads the cell's senses as they stand when word comes, not as the call left them", async () => {
		const { wait, change } = later();
		const { call, finished, sensing, peer } = cell({ waits: [wait] });
		const after = localPeer(surroundingsAt(join(root, "reloaded")));
		Object.assign(sensing, { senses: () => after.senses });
		await call({ action: "want", said: UNIT });
		await call({ action: "wait" });

		const made = await sense(
			{ peer: after } as unknown as Local,
			{ action: "want", said: "changes/git.example/jsama/tern/13" },
			sensing,
		);
		change(holding(record({ seq: 9 })));
		await until("the wait's word", () => finished.length > 0);

		expect(made.content[0]?.text).toContain("tern/13");
		expect(peer.senses.map((one) => one.said)).toEqual([UNIT]);
		expect(finished[0]?.summary).toContain(
			`${FIRST}: changes/git.example/jsama/tern/13: taken`,
		);
	});

	// On plain pi one process keeps one state through every session it
	// runs; the last session's number would hide this one's records.
	it("keeps no record number from another session", async () => {
		const { call, waited, finished } = cell(
			{},
			{ session: "another-session", after: 40 },
		);
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(waited()).toEqual([["wait", 60, 0]]);
	});
});

describe("a wait a move carries", () => {
	it("is carried as when it ends and the last record read, and says nothing where it was", async () => {
		const { wait, change } = later();
		const { call, carries, finished, sensing } = cell({
			read: holding(record({ told: [] })),
			waits: [wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "read" });
		await call({ action: "wait", seconds: 120 });

		const work = carries[0]?.what();
		carries[0]?.handed();
		change(holding(record({ seq: 9 })));
		// The word it was handed on with is read here before anything
		// could be said of it, which is when a second saying would show.
		await until("the handed-on wait's answer", () => sensing.state.after === 7);
		await new Promise((resolve) => setImmediate(resolve));

		expect(work).toEqual({
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:42:00.000Z"),
			after: 7,
		});
		expect(sensing.state.waiting).toBeUndefined();
		expect(finished, "handed on, it says nothing here").toEqual([]);
		expect(carries[0]?.what(), "nothing is left to carry").toBeUndefined();
	});

	it("waits on where a move carried it to, for the time it had left", async () => {
		const { peer, waited, finished, sensing, start, call } = cell({
			read: holding(record({ told: [] })),
			waits: [holding(record({ seq: 9 }))],
		});
		await call({ action: "want", said: UNIT });
		const work = {
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:41:30.000Z"),
			after: 7,
		};

		const taking = takeUpWait(work, () => peer.senses, sensing);
		taking?.start(start());
		await until("the carried wait's word", () => finished.length > 0);

		expect(waited()).toEqual([["wait", 90, 7]]);
		expect(finished[0]?.summary).toContain("checks=passing");
		expect(
			takeUpWait({ kind: "review-checks" }, () => [], sensing),
			"another kind of work is not its to take up",
		).toBeUndefined();
	});

	// A time written by a clock ahead of this one, or a bad record, asked
	// mycelium for more than it allows, which reads as no tray at all.
	it("takes a carried wait up for no longer than a wait may last, and for a second where its time passed", async () => {
		const far = cell();
		await far.call({ action: "want", said: UNIT });
		takeUpWait(
			{ kind: "mesh-sense-wait", until: Date.parse("2027-01-01T00:00:00Z") },
			() => far.peer.senses,
			far.sensing,
		)?.start(far.start());
		await until("the far wait's end", () => far.finished.length > 0);

		const past = cell();
		await past.call({ action: "want", said: UNIT });
		takeUpWait(
			{ kind: "mesh-sense-wait", until: Date.parse("2026-12-04T23:00:00Z") },
			() => past.peer.senses,
			past.sensing,
		)?.start(past.start());
		await until("the past wait's end", () => past.finished.length > 0);

		expect(far.waited()).toEqual([["wait", 3600, 0]]);
		expect(past.waited()).toEqual([["wait", 1, 0]]);
		expect(
			takeUpWait(
				{ kind: "mesh-sense-wait", until: Number.NaN },
				() => [],
				past.sensing,
			),
			"a time that is no number is not taken up",
		).toBeUndefined();
	});
});

describe("what can't be waited on", () => {
	it("waits on nothing where the cell wants nothing, past an hour, or with no job host", async () => {
		const { call, sensing } = cell();

		expect(await call({ action: "wait" })).toMatch(/wants word of nothing/);
		await call({ action: "want", said: UNIT });
		expect(await call({ action: "wait", seconds: 4000 })).toMatch(/^⊘ .*3600/);
		expect(await call({ action: "wait", seconds: 0 })).toMatch(/^⊘ .*3600/);
		const bare: Sensing = { tray: sensing.tray, state: {} };
		const peer = localPeer(surroundingsAt(root));
		const answered = await sense(
			{ peer } as unknown as Local,
			{ action: "wait" },
			bare,
		);
		expect(answered.content[0]?.text).toMatch(/no job host/);
	});
});
