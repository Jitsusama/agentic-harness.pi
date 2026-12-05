/**
 * Changes this session sent to a merge queue, said landed once they merge.
 *
 * A change merged when asked is said landed at once (offer-merge.ts). One sent to
 * a queue, as every World change is, by a `/merge` comment or a merge the
 * backend answers as enqueued, merges minutes or hours later, after its
 * batch's checks. Nothing said those: on 8 November the landings record
 * held 320 changes and not one of World's, though one World quest alone had
 * put up 32 (80ECO2 [a624bb26]), so tokens per landing couldn't be measured
 * for most of the spend.
 *
 * So each one is noted here, in a file of this session's that a reload
 * keeps, and looked at every few minutes. Once it shows merged it is said
 * landed as a direct merge is, by this session, whose presence carries its
 * quest into the record; once it shows closed it is said closed, so a look
 * at it stops waiting. One still queued after a week is let go.
 *
 * Where the machine's node senses a queued change
 * (`lib/mesh/sense-watch.ts`) it is looked at when the node has word
 * that it is no longer open, and otherwise only every half hour, as a
 * fail-safe for word that never came: a change can sit in a queue for
 * hours, and a look every five minutes read it dozens of times to learn
 * one thing. A change no node tells of is looked at as before.
 */

import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { EventBus, ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type {
	BoundTarget,
	Change,
	ChangeRef,
} from "../../lib/core/review/index.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { areasOf } from "../../lib/internal/session/changed-areas.ts";
import { sayClosed, sayLanded } from "../../lib/internal/session/landings.ts";
import { writeWhole } from "../../lib/internal/write-whole.ts";
import { findSenseWatcher } from "../../lib/mesh/sense-watch.ts";
import { changeSense, changeStillOpen } from "../../lib/mesh/sensed-change.ts";
import { changedPaths } from "./changed-paths.ts";
import { reviewEngine, sessionKey } from "./engine.ts";

/** A comment that sends a change to World's merge queue. */
export const MERGE_COMMAND = /^\s*\/merge\s*$/;

/** How often the queued changes are looked at. */
export const QUEUED_LOOK_MS = 5 * 60_000;

/**
 * How often a queued change the node tells of is looked at: a fail-safe
 * for word that never came.
 */
export const QUEUED_SENSED_MS = 30 * 60_000;

/** How long a change may sit queued before it is let go. */
export const QUEUED_FOR_MS = 7 * 24 * 60 * 60_000;

/** A change sent to a queue, and the line its merge carries. */
export interface Queued {
	readonly change: ChangeRef;
	/** When it was sent, as an ISO time. */
	readonly since: string;
	/** What it means to the session's person, when the merge said. */
	readonly person?: string;
}

/**
 * What a look at a queued change finds of it, with the files its diff
 * touched once it has merged, when that could be read.
 */
export type Seen =
	| (Pick<Change, "state" | "title" | "url"> &
			Partial<Pick<Change, "mergeCommit" | "base">> & {
				readonly files?: readonly string[];
			})
	| null;

/** Where this session keeps what it queued. */
function queuedFile(session = sessionKey()): string {
	const name = session.replace(/[^A-Za-z0-9-]/g, "_");
	return join(stateDir("review"), "queued", `${name}.json`);
}

function isQueued(value: unknown): value is Queued {
	if (typeof value !== "object" || value === null) return false;
	const { change, since } = value as Record<string, unknown>;
	return (
		typeof since === "string" &&
		typeof change === "object" &&
		change !== null &&
		typeof (change as Record<string, unknown>).label === "string"
	);
}

/** What this session has queued and not yet seen land. */
export function queuedHere(): Queued[] {
	try {
		const read: unknown = JSON.parse(readFileSync(queuedFile(), "utf8"));
		return Array.isArray(read) ? read.filter(isQueued) : [];
	} catch {
		// Nothing queued yet, or a file a crash cut short: nothing to watch.
		return [];
	}
}

function keep(list: readonly Queued[]): void {
	const file = queuedFile();
	if (list.length === 0) rmSync(file, { force: true });
	else writeWhole(file, JSON.stringify(list));
}

/** Note a change sent to a queue, so it is said landed once it merges. */
export function noteQueued(
	change: ChangeRef,
	person?: string,
	now: number = Date.now(),
): void {
	const others = queuedHere().filter(
		(one) => one.change.label !== change.label,
	);
	keep([
		...others,
		{
			change,
			since: new Date(now).toISOString(),
			...(person ? { person } : {}),
		},
	]);
}

/**
 * Look at each queued change that is `due` once: say landed what merged
 * and closed what closed, let go what has waited past
 * {@link QUEUED_FOR_MS}, and keep the rest. A change that can't be read
 * now is kept for the next look.
 */
export async function settleQueued(
	read: (change: ChangeRef) => Promise<Seen>,
	bus: Pick<EventBus, "emit">,
	now: number = Date.now(),
	due: (one: Queued) => boolean = () => true,
): Promise<void> {
	const done = new Set<string>();
	for (const one of queuedHere()) {
		if (!due(one)) continue;
		let seen: Seen;
		try {
			seen = await read(one.change);
		} catch {
			// The host didn't answer: look again next time.
			continue;
		}
		const label = one.change.label;
		if (seen?.state === "merged") {
			sayLanded(bus, {
				ref: label.slice(label.lastIndexOf("/") + 1),
				what: seen.title || `${label} merged`,
				...(seen.url ? { url: seen.url } : {}),
				...(one.person ? { person: one.person } : {}),
				...(seen.mergeCommit ? { commit: seen.mergeCommit } : {}),
				...(seen.base ? { onto: seen.base } : {}),
				areas: areasOf(seen.files ?? []),
			});
			done.add(label);
		} else if (seen?.state === "closed") {
			if (seen.url) sayClosed(bus, seen.url);
			done.add(label);
		} else if (now - Date.parse(one.since) > QUEUED_FOR_MS) {
			done.add(label);
		}
	}
	// Read again, so a change queued while these were looked at stays.
	if (done.size > 0) {
		keep(queuedHere().filter((one) => !done.has(one.change.label)));
	}
}

/**
 * A queued change as it is now, with the paths it touched once it has
 * merged, so its landing can say its areas; a change still queued is
 * never diffed.
 */
export async function seenOf(bound: BoundTarget): Promise<Seen> {
	const seen = await bound.proposal();
	if (seen?.state !== "merged") return seen;
	const files = await changedPaths(bound);
	return files.length > 0 ? { ...seen, files } : seen;
}

/** What the looks at a session's queued changes go by. */
export interface QueuedLooks {
	/** A queued change as it is now. */
	readonly read: (change: ChangeRef) => Promise<Seen>;
	/** What a node's receptors name a change, where its backend says. */
	readonly unitOf: (change: ChangeRef) => Promise<string | undefined>;
	/** The session's bus: landings are said on it, its sense watcher found. */
	readonly bus: Pick<EventBus, "emit">;
	readonly now?: () => number;
}

/** A queued change the node tells of. */
interface SensedChange {
	readonly stop: () => void;
	/** When it was last looked at. */
	looked: number;
	/**
	 * The node's last word of it didn't say it is open: read at each
	 * look until it lands or word says it is open, since a forge may be
	 * a moment behind the node.
	 */
	due: boolean;
	/** Its last read failed: read at the next look. */
	failed: boolean;
}

/**
 * The looks at this session's queued changes: `look` once on each
 * turn of the clock, which reads the changes no node tells of and, of
 * those one does, only what it had word of or what was last read
 * {@link QUEUED_SENSED_MS} ago. `stop` lets every sense go.
 */
export function queuedLooks(looks: QueuedLooks): {
	look(): Promise<void>;
	stop(): void;
} {
	const now = looks.now ?? Date.now;
	const sensed = new Map<string, SensedChange>();
	// Changes no node will tell of under this load: no unit, a sense
	// refused, or one lost.
	const unsensed = new Set<string>();
	let looking = false;
	// A look was asked for while one was out.
	let again = false;

	/** Ask for word of each queued change not yet asked of. */
	const sense = async (queued: readonly Queued[]): Promise<void> => {
		const watcher = findSenseWatcher(looks.bus);
		if (watcher === undefined) return;
		for (const { change } of queued) {
			const { label } = change;
			if (sensed.has(label) || unsensed.has(label)) continue;
			const unit = await looks.unitOf(change).catch(() => undefined);
			const stop =
				unit === undefined
					? undefined
					: watcher.watch(changeSense(unit), {
							word: (record) => {
								const one = sensed.get(label);
								if (one === undefined) return;
								one.due = !changeStillOpen(record, unit);
								if (one.due) void look(true);
							},
							// Nothing tells of it any more: look as before.
							lost: () => {
								if (sensed.delete(label)) unsensed.add(label);
							},
						});
			if (typeof stop === "function") {
				// Looked at once now, as a change newly queued always was.
				sensed.set(label, {
					stop,
					looked: Number.NEGATIVE_INFINITY,
					due: false,
					failed: false,
				});
			} else unsensed.add(label);
		}
	};

	/**
	 * Look once. One the node's word began (`byWord`) reads only what
	 * word made due; the clock's own reads the changes no node tells of
	 * too. One asked for while a look is out is made after it as word's,
	 * for what word made due meanwhile: the clock's own turn then reads
	 * nothing more, as a turn that met a look always did.
	 */
	const look = (byWord = false): Promise<void> =>
		once(byWord).catch(() => {
			// A look that fails is made again next time.
		});

	const once = async (byWord: boolean): Promise<void> => {
		if (looking) {
			again = true;
			return;
		}
		looking = true;
		try {
			const queued = queuedHere();
			const labels = new Set(queued.map((one) => one.change.label));
			for (const [label, one] of sensed) {
				if (labels.has(label)) continue;
				one.stop();
				sensed.delete(label);
			}
			for (const label of unsensed) {
				if (!labels.has(label)) unsensed.delete(label);
			}
			if (queued.length === 0) return;
			await sense(queued);
			const at = now();
			// A read that fails leaves its change due, as one a look
			// couldn't read was always read again at the next.
			const read = async (change: ChangeRef): Promise<Seen> => {
				try {
					return await looks.read(change);
				} catch (error) {
					const told = sensed.get(change.label);
					if (told) told.failed = true;
					throw error;
				}
			};
			await settleQueued(read, looks.bus, at, (one) => {
				const told = sensed.get(one.change.label);
				if (told === undefined) return !byWord;
				const waits = !told.due && !told.failed;
				if (waits && at - told.looked < QUEUED_SENSED_MS) return false;
				told.looked = at;
				told.failed = false;
				return true;
			});
		} finally {
			looking = false;
			if (again) {
				again = false;
				void look(true);
			}
		}
	};

	return {
		look: () => look(),
		stop: () => {
			for (const one of sensed.values()) one.stop();
			sensed.clear();
		},
	};
}

/**
 * Look at this session's queued changes every {@link QUEUED_LOOK_MS}
 * until it shuts down, so a reload's new copy is the only one looking.
 */
export function watchQueued(pi: ExtensionAPI): void {
	const bound = async (change: ChangeRef): Promise<BoundTarget> => {
		const { engine } = await reviewEngine(pi);
		return engine.bound(change);
	};
	const looks = queuedLooks({
		read: async (change) => seenOf(await bound(change)),
		unitOf: async (change) =>
			(await bound(change)).provider.changes?.unit?.(change),
		bus: pi.events,
	});
	const timer = setInterval(() => void looks.look(), QUEUED_LOOK_MS);
	timer.unref();
	pi.on("session_shutdown", () => {
		clearInterval(timer);
		looks.stop();
	});
}
