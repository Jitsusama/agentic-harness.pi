/**
 * Watching a unit through the cell's senses, for code that would
 * otherwise look at it again and again.
 *
 * A watch of a change's checks read its forge every half minute for as
 * long as two hours, and the look at a change sent to a merge queue
 * read it every five minutes for as long as a week. On 4 December
 * the desktop made 2,917 reads of a change's state, 438 of them the review
 * tool's own, while the node's receptors already read each change once
 * for every cell (J181AW's count). Nothing said a sense unless a
 * session called mesh_sense by hand, so no watch went by one.
 *
 * A watcher is the one place such code asks: it says a sense in the
 * cell's presence, waits on the cell's tray, and tells each watch of a
 * unit when the node has word of it, so the watch reads its forge once
 * then and not on a clock. It holds one wait on the tray for every
 * watch of its session, since a node allows a session four at once and
 * a session may watch many changes.
 *
 * Nothing here is promised by a node: one from before the tray, one
 * that refuses a sense, or one that stops answering tells nothing. A
 * watch is then told it is lost, with why, and looks for itself as it
 * did before. A tray that kept no answer from the first is lost at
 * once; one that answered before is given a few minutes, as a node
 * restarting answers nothing for a moment.
 *
 * The watcher is found over pi's bus (`findSenseWatcher`), since the
 * cell is the mesh extension's and no extension imports another. It
 * lasts as long as the load that made it: ended with its session's
 * load (`end`), it loses every watch and lowers what it said, so a
 * reload leaves one watcher and one wait, the new load's. Each sense
 * it says is marked as a watch's, so one it never got to lower is
 * known for what it is.
 */

import { setTimeout as delay } from "node:timers/promises";
import type { EventBus } from "@earendil-works/pi-coding-agent";
import { type Sense, senseOf } from "./sense.ts";
import {
	heldBackLost,
	markOf,
	type Sensed,
	type Tray,
	WAIT_MOST_SECONDS,
} from "./sensed.ts";

/** The part of a cell's peer its senses are said through. */
export interface SensingCell {
	readonly senses: readonly Sense[];
	sense(sense: Sense): void;
	unsense(id: string): boolean;
}

/** What one watch of a unit is told. */
export interface Heard {
	/** The node has word of it: its record as it now stands. */
	readonly word: (record: Sensed) => void;
	/** Nothing here will tell of it any more, and why: look for yourself. */
	readonly lost: (why: string) => void;
}

/** Where code that would look at a unit again and again asks for word of it. */
export interface SenseWatcher {
	/**
	 * Want word of what `said` names, a sense's line. Answers how to stop
	 * wanting it, or why it can't be wanted here.
	 */
	watch(said: string, heard: Heard): (() => void) | string;
	/**
	 * Whether a watch still goes by the sense with this id, so whatever
	 * else holds that sense gives it back rather than lowering it.
	 */
	reads(id: string): boolean;
}

/** A watcher as the cell that made it holds it. */
export interface OwnSenseWatcher extends SenseWatcher {
	/** Lose every watch, saying `why`, lower what it said and watch no more. */
	end(why: string): void;
}

/** What a watcher runs by. */
export interface SenseWatching {
	/** The session's cell as it stands now; none before it has an address. */
	readonly cell: () => SensingCell | undefined;
	readonly tray: Tray;
	readonly now?: () => number;
	/** Let `ms` pass, or less once `signal` fires. */
	readonly pause?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** How long a tray that gave no answer is left before it is asked again. */
export const AWAY_MS = 60_000;

/** How long a tray that couldn't hold a wait is left before it is read again. */
export const READ_AGAIN_MS = 15_000;

/** The most rounds in a row that may come to nothing before every watch is lost. */
export const STUMBLES_MOST = 5;

/** A wait that ends sooner than this with nothing said wasn't held. */
const HELD_MS = 1_000;

/** One sense the watcher holds, and the watches of it. */
interface Held {
	readonly sense: Sense;
	readonly heard: Set<Heard>;
	/** How its record stood when its watches were last told. */
	mark?: string;
}

/** A round that came to nothing: why, and how long to leave the tray. */
interface Stumble {
	readonly why: string;
	readonly ms: number;
	/** Nothing here keeps a tray a watch can wait on: asking again says the same. */
	readonly none?: true;
}

/** A watcher for one session's cell, reading its tray. */
export function createSenseWatcher(options: SenseWatching): OwnSenseWatcher {
	const { tray } = options;
	const now = options.now ?? Date.now;
	const pause =
		options.pause ??
		((ms, stop) =>
			delay(ms, undefined, { signal: stop, ref: false }).then(
				() => undefined,
				() => undefined,
			));
	const held = new Map<string, Held>();
	let round: AbortController | undefined;
	let running = false;
	let ended: string | undefined;

	/**
	 * Lower the sense `one` holds, where it stands as a watch's: one
	 * the conversation said itself, before the watch or since, stands.
	 */
	const lower = (one: Held): void => {
		const cell = options.cell();
		const standing = cell?.senses.find((sense) => sense.id === one.sense.id);
		if (standing?.watch === true) cell?.unsense(one.sense.id);
	};

	const lose = (one: Held, why: string): void => {
		if (held.get(one.sense.id) !== one) return;
		held.delete(one.sense.id);
		lower(one);
		for (const heard of [...one.heard]) heard.lost(why);
	};

	const loseAll = (why: string): void => {
		for (const one of [...held.values()]) lose(one, why);
	};

	/** Lose each sense the session lowered under its watches. */
	const loseLowered = (): void => {
		const standing = new Set(options.cell()?.senses.map((one) => one.id));
		for (const one of [...held.values()]) {
			if (!standing.has(one.sense.id)) {
				lose(one, "this session lowered the sense it went by");
			}
		}
	};

	/** Tell each watch whose record changed, and lose what the node let go. */
	const tell = (records: readonly Sensed[]): void => {
		for (const record of records) {
			const one = held.get(record.want);
			if (one === undefined) continue;
			const mark = markOf(record);
			if (mark !== one.mark) {
				one.mark = mark;
				if (record.told.length > 0 || record.unread > 0) {
					for (const heard of [...one.heard]) heard.word(record);
				}
			}
			if (record.state === "refused") {
				lose(one, `the node refused it: ${record.why ?? "it gave no reason"}`);
			} else if (record.state === "ended") {
				lose(one, "the node tells no more of it");
			}
		}
	};

	/**
	 * Read every record, then wait on the tray past each change until
	 * `signal` fires or a round comes to nothing. `answered` is called
	 * once the tray is read, and `kept` for each wait it held or answered
	 * with something new.
	 */
	const cycle = async (
		signal: AbortSignal,
		answered: () => void,
		kept: () => void,
	): Promise<Stumble | undefined> => {
		const standing = await tray.read(undefined, signal);
		if (signal.aborted) return undefined;
		if ("unanswered" in standing) {
			return { why: standing.unanswered, ms: AWAY_MS };
		}
		// A node that keeps records from this session may never show a
		// watch's: lost, the watch looks for itself, as it did when such
		// an answer didn't read at all.
		if (standing.heldBack !== undefined) {
			return { why: heldBackLost(standing.heldBack), ms: AWAY_MS, none: true };
		}
		answered();
		tell(standing.records);
		let after = standing.last ?? 0;
		while (held.size > 0) {
			const began = now();
			const changed = await tray.wait(WAIT_MOST_SECONDS, after, signal);
			if (signal.aborted) return undefined;
			if ("unanswered" in changed) {
				// A wait refused beside a read that answers is a node that
				// keeps the tray and can't wait on it, not one restarting.
				const beside = changed.noTray
					? await tray.read(undefined, signal)
					: undefined;
				if (signal.aborted) return undefined;
				return {
					why: changed.unanswered,
					ms: AWAY_MS,
					...(beside && !("unanswered" in beside)
						? { none: true as const }
						: {}),
				};
			}
			if (changed.heldBack !== undefined) {
				return { why: heldBackLost(changed.heldBack), ms: AWAY_MS, none: true };
			}
			tell(changed.records);
			if (changed.last !== undefined && changed.last > after) {
				kept();
				after = changed.last;
				continue;
			}
			if (changed.last !== undefined) {
				return {
					why: `the tray answered a wait past ${after} with records no later`,
					ms: READ_AGAIN_MS,
				};
			}
			// Nothing said is the wait's time passing, where it was held.
			if (now() - began < HELD_MS) {
				return {
					why: "the tray held no wait: it ended at once with nothing said",
					ms: READ_AGAIN_MS,
				};
			}
			kept();
		}
		return undefined;
	};

	const run = async (): Promise<void> => {
		if (running) return;
		running = true;
		let stumbles = 0;
		let answered = false;
		try {
			while (held.size > 0) {
				loseLowered();
				if (held.size === 0) break;
				round = new AbortController();
				const { signal } = round;
				const stumble = await cycle(
					signal,
					() => {
						answered = true;
					},
					() => {
						stumbles = 0;
					},
				).catch(
					(error: unknown): Stumble => ({
						why: error instanceof Error ? error.message : String(error),
						ms: AWAY_MS,
					}),
				);
				if (stumble === undefined) continue;
				stumbles += 1;
				// A tray that never answered is none; one that did may be a
				// node restarting, which answers nothing for a moment.
				if (stumble.none || !answered || stumbles > STUMBLES_MOST) {
					loseAll(stumble.why);
					break;
				}
				await pause(stumble.ms, signal);
			}
		} finally {
			running = false;
			round = undefined;
		}
	};

	return {
		reads: (id) => held.has(id),
		end(why) {
			ended = why;
			loseAll(why);
			round?.abort();
		},
		watch(said, heard) {
			if (ended !== undefined) return ended;
			const cell = options.cell();
			if (cell === undefined) {
				return "this session has no address on the mesh yet";
			}
			const line = said.trim().split(/\s+/u).join(" ");
			// One the session said itself is watched as it stands, and left
			// standing when the watch ends.
			const standing = cell.senses.find((one) => one.said === line);
			let one = standing ? held.get(standing.id) : undefined;
			if (one === undefined) {
				const sense = standing ?? senseOf(line, new Date(now()), cell.senses);
				if (typeof sense === "string") return sense;
				const mine = standing ?? { ...sense, watch: true as const };
				if (standing === undefined) cell.sense(mine);
				one = { sense: mine, heard: new Set() };
				held.set(mine.id, one);
			}
			const watched = one;
			watched.heard.add(heard);
			// Read anew, so this watch hears how its unit stands now.
			watched.mark = undefined;
			round?.abort();
			void run();
			return () => {
				if (!watched.heard.delete(heard) || watched.heard.size > 0) return;
				if (held.get(watched.sense.id) !== watched) return;
				held.delete(watched.sense.id);
				lower(watched);
				if (held.size === 0) round?.abort();
			};
		},
	};
}

/** The event a watch asks for the session's watcher with. */
const WATCHER_ASK = "mesh:sense-watcher:ask:v1";

/** Whether a payload is a callback to answer into. */
function isAnswer(data: unknown): data is (watcher: SenseWatcher) => void {
	return typeof data === "function";
}

/**
 * The session's watcher, if its cell answers, found now. It only asks,
 * so any bus that can emit will do.
 */
export function findSenseWatcher(
	bus: Pick<EventBus, "emit">,
): SenseWatcher | undefined {
	let found: SenseWatcher | undefined;
	bus.emit(WATCHER_ASK, (watcher: SenseWatcher) => {
		found ??= watcher;
	});
	return found;
}

/** Answer every watch asking for a watcher. Returns a disposer. */
export function announceSenseWatcher(
	bus: EventBus,
	watcher: () => SenseWatcher | undefined,
): () => void {
	return bus.on(WATCHER_ASK, (data) => {
		const here = isAnswer(data) ? watcher() : undefined;
		if (here && isAnswer(data)) data(here);
	});
}
