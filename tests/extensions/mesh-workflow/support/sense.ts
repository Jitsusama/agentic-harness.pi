/**
 * A cell and its tray for the tests of mesh_sense: a tray that answers
 * what a test gives it, a job host's jobs, the cell's tool on a pinned
 * clock, and the records a tray holds.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import type { Local } from "../../../../extensions/mesh-workflow/tools/local.ts";
import {
	type SenseParams,
	type SenseState,
	type Sensing,
	sense,
} from "../../../../extensions/mesh-workflow/tools/sense.ts";
import type { Job, JobCarry, JobOutcome } from "../../../../lib/jobs/index.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import type { Sensed, Tray, TrayAnswer } from "../../../../lib/mesh/sensed.ts";
import { surroundingsAt } from "../../../lib/mesh/presence/support/presences.ts";

/** The unit these tests want word of. */
export const UNIT = "changes/git.example/jsama/tern/12";

/** The first want a cell says in these tests, by the clock they pin. */
export const FIRST = "sense@2026-12-04T23:40:00.000Z";

let root: string;

/** Give each test of the calling file a fresh mesh for its cells. */
export function useCells(): void {
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "mesh-sense-"));
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});
}

/** What a test's tray answers: each read and each wait the next in turn. */
export interface Answers {
	/** What every read answers, past the last of `reads`. */
	read?: TrayAnswer;
	/** The first reads' answers, in turn. */
	reads?: TrayAnswer[];
	/** What every read answers once a wait was asked: a node that went away under it. */
	gone?: TrayAnswer;
	/** A wait past the last of these finds the time passed. */
	waits?: (TrayAnswer | Promise<TrayAnswer>)[];
}

/** A tray that answers what a test gives it, keeping what it was asked. */
function trayOf(answers: Answers) {
	const asked: unknown[][] = [];
	const signals: (AbortSignal | undefined)[] = [];
	const waits = [...(answers.waits ?? [])];
	const reads = [...(answers.reads ?? [])];
	let waited = false;
	const tray: Tray = {
		read: async (after) => {
			asked.push(["read", after]);
			if (waited && answers.gone) return answers.gone;
			return reads.shift() ?? answers.read ?? { records: [] };
		},
		wait: async (seconds, after, signal) => {
			asked.push(["wait", seconds, after]);
			signals.push(signal);
			waited = true;
			return (await waits.shift()) ?? { records: [] };
		},
	};
	return { tray, asked, signals };
}

/** A job host's jobs, each keeping what it finished with. */
function jobsOf() {
	const finished: JobOutcome[] = [];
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
			withdraw: () => false,
		};
	};
	return { start, finished, stop: (id: string) => stops.get(id)?.abort() };
}

/** A cell on the mesh, and its tool called with `params`. */
export function cell(
	answers: Answers = {},
	state: SenseState = {},
	judgedWithin = 0,
) {
	const peer = localPeer(surroundingsAt(root));
	const { tray, asked, signals } = trayOf(answers);
	const jobs = jobsOf();
	const labels: string[] = [];
	const carries: JobCarry[] = [];
	const paused: number[] = [];
	let afterPause = (): void => {};
	let now = Date.parse("2026-12-04T23:40:00.000Z");
	const sensing: Sensing = {
		tray,
		judgedWithin,
		now: () => new Date(now),
		pause: async (ms) => {
			paused.push(ms);
			now += ms;
			afterPause();
		},
		state,
		hold: (label, carry) => {
			labels.push(label);
			carries.push(carry);
			return jobs.start();
		},
	};
	const call = async (params: SenseParams, signal?: AbortSignal) => {
		const answered = await sense(
			{ peer } as unknown as Local,
			params,
			sensing,
			signal,
		);
		return answered.content[0]?.text ?? "";
	};
	/** The waits the tray was asked for, as seconds and the number asked past. */
	const waited = () => asked.filter(([what]) => what === "wait");
	/** Let `seconds` pass on the cell's clock. */
	const pass = (seconds: number) => {
		now += seconds * 1000;
	};
	return {
		peer,
		call,
		asked,
		waited,
		signals,
		labels,
		carries,
		paused,
		/** Do this as each pause ends. */
		onPause: (then: () => void) => {
			afterPause = then;
		},
		/** Let what is already settled run on, as a wait's own callbacks. */
		settled: () => new Promise((resolve) => setImmediate(resolve)),
		pass,
		sensing,
		...jobs,
	};
}

/** A record of the first want, told of its unit's checks. */
export const record = (over: Partial<Sensed> = {}): Sensed => ({
	want: FIRST,
	said: UNIT,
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
	unread: 0,
	...over,
});

/** A record of the first want the node took and has told nothing yet. */
export const taken = (seq: number): Sensed => record({ seq, told: [] });

/** What a tray holding nothing new answers. */
export const QUIET: TrayAnswer = { records: [] };

/** What the tray answers with `records`, the highest number among them said. */
export const holding = (...records: Sensed[]): TrayAnswer => ({
	records,
	last: Math.max(...records.map((one) => one.seq ?? 0)),
});
