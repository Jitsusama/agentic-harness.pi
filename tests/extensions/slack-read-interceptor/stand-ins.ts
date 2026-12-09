/**
 * Stand-ins for the tests of a watch for word of a Slack thread: what
 * the node tells of one, and a watch begun over the watcher, job host
 * and clock of `tests/support/sense-stand-ins.ts`.
 */

import type { SlackRead } from "../../../extensions/slack-read-interceptor/reads.ts";
import {
	takeUpSlackWord,
	watchSlackWord,
} from "../../../extensions/slack-read-interceptor/word.ts";
import type { Sensed } from "../../../lib/mesh/sensed.ts";
import type { WordEnd } from "../../../lib/mesh/unit-word.ts";
import {
	standInClock,
	standInJobs,
	standInWatcher,
	type Watched,
} from "../../support/sense-stand-ins.ts";

/** The thread these tests watch. */
export const UNIT = "slack/acme/channels/C0123ABCD/1744741123.450239";

/** The thread as its reads name it. */
export const READ: SlackRead = {
	unit: UNIT,
	label: "the Slack thread 1744741123.450239 in C0123ABCD",
	thread: true,
};

/** The channel it is in, as a read of the channel names it. */
export const CHANNEL: SlackRead = {
	unit: "slack/acme/channels/C0123ABCD",
	label: "the Slack channel C0123ABCD",
	thread: false,
};

/** How a thread stands, as a case says it. */
export interface Stood {
	readonly latest?: string;
	/** Its count of replies; null where the node tells none, as of a channel. */
	readonly replies?: string | null;
	/** The seconds of the minute the node took it at. */
	readonly at?: number;
	/** When the node took it, where a case says it whole. */
	readonly stamp?: string;
	/** Read since the want, so every field is named as changed. */
	readonly since?: boolean;
	/** The unit told of, where it is another than `UNIT`. */
	readonly unit?: string;
}

/** A record telling how a thread stands: the one at `UNIT`, unless said. */
export function record(stood: Stood = {}): Sensed {
	const fields: Record<string, string[]> = {
		latest: [stood.latest ?? "1744741200.000100"],
		...(stood.replies === null ? {} : { replies: [stood.replies ?? "3"] }),
	};
	return {
		want: "sense@2026-12-05T17:00:00.000Z",
		state: "taken",
		seq: 1,
		told: [
			{
				unit: stood.unit ?? UNIT,
				at:
					stood.stamp ??
					`2026-12-05T17:00:${String(stood.at ?? 0).padStart(2, "0")}Z`,
				changed: stood.since ? Object.keys(fields) : [],
				fields,
			},
		],
		unread: 0,
	};
}

/**
 * Tell `watched` how the node already had the thread, as a want newly
 * taken is told: nothing named as changed. Answers once what follows
 * has run.
 */
export async function stands(watched: Watched, stood: Stood = {}) {
	watched.heard.word(record(stood));
	await Promise.resolve();
}

/** Tell `watched` that the node read the thread moved since its want. */
export function moves(watched: Watched, stood: Stood = {}): void {
	watched.heard.word(record({ since: true, ...stood }));
}

/** A watch over stand-ins, keeping why it ended. */
export function watching() {
	const senses = standInWatcher();
	const jobs = standInJobs();
	const clock = standInClock();
	const ends: WordEnd[] = [];
	const deps = {
		watcher: () => senses.watcher,
		jobs: () => jobs.host,
		now: clock.now,
		later: clock.later,
	};
	const begin = (read: SlackRead = READ) =>
		watchSlackWord(read, deps, (why) => ends.push(why));
	const takeUp = (work: Record<string, unknown> & { kind: string }) =>
		takeUpSlackWord(
			work,
			deps,
			() => {},
			(_unit, why) => ends.push(why),
		);
	return { senses, jobs, clock, ends, deps, begin, takeUp };
}

/** A watch that must begin, and the one watch it asked for. */
export function begun(
	stage: ReturnType<typeof watching>,
	read: SlackRead = READ,
) {
	const word = stage.begin(read);
	if (typeof word === "string") throw new Error(`not watched: ${word}`);
	const [watched] = stage.senses.watches;
	if (watched === undefined) throw new Error("no sense was said");
	return { word, watched };
}

/** A watch the node has told of, so word is promised. */
export async function promised(
	stage: ReturnType<typeof watching>,
	read: SlackRead = READ,
) {
	const { word, watched } = begun(stage, read);
	await stands(watched, { unit: read.unit });
	if (!(await word.promised)) throw new Error("no word was promised");
	return { word, watched };
}
