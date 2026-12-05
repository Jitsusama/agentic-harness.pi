/**
 * Keeping a carried session's window: once its work is carried to
 * another machine, the pi its holder runs itself hands its window to the
 * carried join (scripts/carried-join.ts) rather than closing it, so the
 * window Joel had shows the session where it runs now, as a move hands
 * its window to the host's join (in-place.ts).
 *
 * Its holder is told before the close, then this pi goes quiet, so the
 * close's quit ends as a park and the holder starts the join at once on
 * the same terminal. A pi no holder runs itself, or one whose holder
 * takes no next command, has no window to keep: its carry closes the
 * window as before. A close that fails takes the telling back, so a
 * session left running here is never shown its own carried twin.
 *
 * A host's conversation has no window of its own: the windows viewing
 * it run the carried join once their attach ends
 * (lib/internal/session/host-holds.ts's viewingWords), so it leaves them
 * a carried note naming where it went ({@link carriedNoteOf}).
 */

import {
	CARRIED_JOIN_SCRIPT,
	carriedNotePath,
	noteCarried,
	unnoteCarried,
} from "../../lib/internal/session/carried-note.ts";
import {
	goQuiet,
	tellHolder,
	untellHolder,
} from "../../lib/internal/session/hand-over.ts";
import { JOIN_QUIET } from "../../lib/internal/session/host-holds.ts";
import { holderFiles } from "../../lib/internal/session/park.ts";
import type { HandOver } from "./in-place.ts";

/** What a pi needs to hand a carried session's window on. */
export interface CarriedWindowFacts {
	/** The variables it runs with. */
	readonly env: NodeJS.ProcessEnv;
	/** Its own process. */
	readonly pid: number;
	/** The session's id, which it keeps on the machine it went to. */
	readonly session: string;
	/**
	 * Go quiet on the terminal and end as a park, answering how to undo
	 * it; a test says otherwise.
	 */
	readonly quiet?: () => () => void;
}

/**
 * How this pi would hand its window to the join for its session carried
 * to `to`, or nothing when no holder of its own takes a next command.
 */
export function carriedHandOverOf(
	facts: CarriedWindowFacts,
	to: string,
): HandOver | undefined {
	const files = holderFiles(facts.env, facts.pid);
	if (files === undefined) return undefined;
	const command = carriedJoinCommand(facts.session, to);
	let unquiet: (() => void) | undefined;
	return {
		tell: () => {
			const told = tellHolder(files, command, {
				session: facts.session,
				carriedTo: to,
				at: new Date().toISOString(),
			});
			return told.told
				? undefined
				: `its holder couldn't be told the join: ${told.why}`;
		},
		// A close that failed leaves the session open here, so its window
		// reads and writes again rather than sitting silent for good.
		untell: () => {
			untellHolder(files);
			unquiet?.();
			unquiet = undefined;
		},
		quiet: () => {
			unquiet = (facts.quiet ?? goQuiet)();
		},
	};
}

/**
 * How a host's conversation carried to `to` leaves the windows viewing
 * it a carried note, so each joins it there once its host closed it:
 * the note is the telling, and there is no terminal of its own to quiet.
 */
export function carriedNoteOf(
	session: string,
	to: string,
	env: NodeJS.ProcessEnv = process.env,
): HandOver {
	const note = carriedNotePath(session, env);
	return {
		tell: () => {
			try {
				noteCarried(note, to);
				return undefined;
			} catch (error) {
				unnoteCarried(note);
				return `its carried note couldn't be written: ${error instanceof Error ? error.message : String(error)}`;
			}
		},
		untell: () => unnoteCarried(note),
		quiet: () => undefined,
	};
}

/**
 * The words that start the carried join for `session` on `to`: node with
 * the flag that keeps its module-type warning out of the window
 * ({@link JOIN_QUIET}), then the script with `--session` and `--to`.
 */
export function carriedJoinCommand(session: string, to: string): string[] {
	return [
		process.execPath,
		JOIN_QUIET,
		CARRIED_JOIN_SCRIPT,
		"--session",
		session,
		"--to",
		to,
	];
}
