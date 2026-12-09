/**
 * Stand-ins for the tests of a watch for word of a change: what the
 * node tells of one, and a watch begun over the watcher, job host and
 * clock of `tests/support/sense-stand-ins.ts`.
 */

import { watchWord } from "../../../extensions/change-read-interceptor/word.ts";
import type { Sensed } from "../../../lib/mesh/sensed.ts";
import type { WordEnd } from "../../../lib/mesh/unit-word.ts";
import {
	standInClock,
	standInJobs,
	standInWatcher,
	type Watched,
} from "../../support/sense-stand-ins.ts";

/** World's change these tests watch. */
export const UNIT = "changes/delta/shop/world/12";

/** The change as its reads name it. */
export const READ = { unit: UNIT, label: "shop/world#12" };

/** How a change stands, as a case says it. */
export interface Stood {
	readonly checks?: string;
	readonly state?: string;
	readonly queue?: string;
	/** The seconds of the minute the node took it at. */
	readonly at?: number;
	/** Read since the want, so every field is named as changed. */
	readonly since?: boolean;
	/** The change told of, where it is another than `UNIT`. */
	readonly unit?: string;
}

/** A record telling how a change stands: the one at `UNIT`, unless said. */
export function record(stood: Stood = {}): Sensed {
	const fields = {
		checks: [stood.checks ?? "pending"],
		state: [stood.state ?? "open"],
		queue: [stood.queue ?? "none"],
	};
	return {
		want: "sense@2026-12-05T17:00:00.000Z",
		state: "taken",
		seq: 1,
		told: [
			{
				unit: stood.unit ?? UNIT,
				at: `2026-12-05T17:00:${String(stood.at ?? 0).padStart(2, "0")}Z`,
				changed: stood.since ? Object.keys(fields) : [],
				fields,
			},
		],
		unread: 0,
	};
}

/**
 * Tell `watched` how the node already had the change, as a want newly
 * taken is told: nothing named as changed. Answers once what follows
 * has run.
 */
export async function passes(watched: Watched, stood: Stood): Promise<void> {
	watched.heard.word(record(stood));
	await Promise.resolve();
}

/** Tell `watched` what the node read of the change since its want. */
export function moves(watched: Watched, stood: Stood): void {
	watched.heard.word(record({ since: true, ...stood }));
}

/** A watch over stand-ins, keeping why it ended. */
export function watching(over: { jobs?: boolean } = {}) {
	const senses = standInWatcher();
	const jobs = standInJobs();
	const clock = standInClock();
	const ends: WordEnd[] = [];
	const deps = {
		watcher: () => senses.watcher,
		jobs: () => (over.jobs === false ? undefined : jobs.host),
		now: clock.now,
		later: clock.later,
	};
	const begin = () => watchWord(READ, deps, (why) => ends.push(why));
	return { senses, jobs, clock, ends, deps, begin };
}

/** A watch that must begin, and the one watch it asked for. */
export function begun(stage: ReturnType<typeof watching>) {
	const word = stage.begin();
	if (typeof word === "string") throw new Error(`not watched: ${word}`);
	const [watched] = stage.senses.watches;
	if (watched === undefined) throw new Error("no sense was said");
	return { word, watched };
}

/** A watch the node told of with its checks running, so word is promised. */
export async function promised(stage: ReturnType<typeof watching>, at = 0) {
	const { word, watched } = begun(stage);
	moves(watched, { checks: "pending", at });
	if (!(await word.promised)) throw new Error("no word was promised");
	return { word, watched };
}
