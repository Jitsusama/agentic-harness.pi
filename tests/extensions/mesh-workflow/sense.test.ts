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

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-sense-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A tray that answers what a test gives it, keeping what it was asked. */
function trayOf(answers: { read?: TrayAnswer; wait?: Promise<TrayAnswer> }) {
	const asked: unknown[][] = [];
	const tray: Tray = {
		read: async (after) => {
			asked.push(["read", after]);
			return answers.read ?? { records: [] };
		},
		wait: async (seconds, after) => {
			asked.push(["wait", seconds, after]);
			return (await answers.wait) ?? { records: [] };
		},
	};
	return { tray, asked };
}

/** A job host's job, keeping what it finished with. */
function jobOf() {
	const finished: JobOutcome[] = [];
	const job: Job = {
		id: "j7",
		signal: new AbortController().signal,
		finish: (outcome) => {
			finished.push(outcome);
		},
		onDelivered: () => {},
		withdraw: () => false,
	};
	return { job, finished };
}

/** A cell on the mesh, and its tool called with `params`. */
function cell(answers: Parameters<typeof trayOf>[0] = {}) {
	const peer = localPeer(surroundingsAt(root));
	const { tray, asked } = trayOf(answers);
	const { job, finished } = jobOf();
	const labels: string[] = [];
	const carries: JobCarry[] = [];
	const sensing: Sensing = {
		tray,
		now: () => new Date("2026-12-04T23:40:00.000Z"),
		state: {},
		hold: (label, carry) => {
			labels.push(label);
			carries.push(carry);
			return job;
		},
	};
	const call = async (params: SenseParams) => {
		const answered = await sense({ peer } as unknown as Local, params, sensing);
		return answered.content[0]?.text ?? "";
	};
	return { peer, call, asked, finished, labels, carries, sensing, job };
}

/** A record of the first want a cell says in these tests. */
const record = (over: Partial<Sensed> = {}): Sensed => ({
	want: "sense@2026-12-04T23:40:00.000Z",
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

describe("saying and dropping what a cell wants word of", () => {
	it("says a sense in the cell's presence, and how word of it comes", async () => {
		const { peer, call } = cell();

		const said = await call({ action: "want", said: `${UNIT} on=checks` });

		expect(peer.senses.map((one) => one.said)).toEqual([`${UNIT} on=checks`]);
		expect(said).toContain("sense@2026-12-04T23:40:00.000Z");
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

	it("drops a sense by its id or by what it said, and names those held when none matches", async () => {
		const { peer, call } = cell();
		await call({ action: "want", said: UNIT });
		await call({ action: "want", said: "changes/git.example/jsama/tern/13" });

		expect(await call({ action: "drop", id: "sense@nothing" })).toMatch(
			/^⊘ .*sense@2026-12-04T23:40:00.000Z/,
		);
		await call({ action: "drop", id: "sense@2026-12-04T23:40:00.000Z" });
		await call({ action: "drop", said: "changes/git.example/jsama/tern/13" });

		expect(peer.senses).toEqual([]);
	});
});

describe("reading and waiting on the tray", () => {
	it("shows each want with what the node told of it, as outside data", async () => {
		const { call } = cell({ read: { records: [record()] } });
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

	it("hands the wait to a job, and says the changed record as that job's result", async () => {
		let change: (answer: TrayAnswer) => void = () => {};
		const wait = new Promise<TrayAnswer>((resolve) => {
			change = resolve;
		});
		const { call, asked, finished, labels } = cell({
			read: { records: [record({ told: [] })] },
			wait,
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "read" });

		const said = await call({ action: "wait", seconds: 120 });
		expect(said).toMatch(/j7/);
		expect(labels).toEqual(["word of 1 sense"]);
		expect(finished, "nothing is said until the tray changes").toEqual([]);
		expect(await call({ action: "wait" })).toMatch(/already/);

		change({ records: [record({ seq: 9 })] });
		await until("the wait's word", () => finished.length > 0);

		expect(asked.at(-1), "past the last record read").toEqual(["wait", 120, 7]);
		expect(finished).toHaveLength(1);
		expect(finished[0]?.summary.split("\n")[1]).toBe(OUTSIDE_DATA);
		expect(finished[0]?.summary).toContain("checks=passing");
	});

	it("says that no word came when the time passes, and waits again when asked", async () => {
		const { call, finished } = cell({ wait: Promise.resolve({ records: [] }) });
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(finished[0]?.summary).toMatch(/No word in 60 seconds/);
		expect(await call({ action: "wait", seconds: 60 })).toMatch(/j7/);
	});

	// Waiting on word is how a cell rests while its change is in CI, so a
	// wait must never hold its session where it is.
	it("is carried by a move as when it ends and the last record read, and says nothing where it was", async () => {
		let change: (answer: TrayAnswer) => void = () => {};
		const wait = new Promise<TrayAnswer>((resolve) => {
			change = resolve;
		});
		const { call, carries, finished, sensing } = cell({
			read: { records: [record({ told: [] })] },
			wait,
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "read" });
		await call({ action: "wait", seconds: 120 });

		const work = carries[0]?.what();
		carries[0]?.handed();
		change({ records: [record({ seq: 9 })] });
		await until("the wait to be over here", () => !sensing.state.waiting);

		expect(work).toEqual({
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:42:00.000Z"),
			after: 7,
		});
		expect(finished, "handed on, it says nothing here").toEqual([]);
		expect(carries[0]?.what(), "nothing is left to carry").toBeUndefined();
	});

	it("waits on where a move carried it to, for the time it had left", async () => {
		const { peer, asked, finished, sensing, job, call } = cell({
			wait: Promise.resolve({ records: [record({ seq: 9 })] }),
		});
		await call({ action: "want", said: UNIT });
		const work = {
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:41:30.000Z"),
			after: 7,
		};

		const taking = takeUpWait(work, () => peer.senses, sensing);
		taking?.start(job);
		await until("the carried wait's word", () => finished.length > 0);

		expect(asked.at(-1)).toEqual(["wait", 90, 7]);
		expect(finished[0]?.summary).toContain("checks=passing");
		expect(
			takeUpWait({ kind: "review-checks" }, () => [], sensing),
			"another kind of work is not its to take up",
		).toBeUndefined();
	});

	it("waits on nothing where the cell wants nothing, past an hour, or with no job host", async () => {
		const { call, sensing } = cell();

		expect(await call({ action: "wait" })).toMatch(/wants word of nothing/);
		await call({ action: "want", said: UNIT });
		expect(await call({ action: "wait", seconds: 4000 })).toMatch(/^⊘ .*3600/);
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
