/**
 * Which pi is running a turn a person typed, said as a file of its own
 * pid in `$XDG_RUNTIME_DIR/pi/typed`, so the machine's traffic shaper can
 * send that turn's request ahead of the rest.
 *
 * Every call sends the whole conversation again, and on 30 October thirty
 * sessions doing so filled an upload of about 1.4 MB/s: a turn Joel typed
 * waited behind every autonomous session's request and hit pi's five
 * minute timeout twice. The shaper puts every pi with no file here in its
 * bulk class, and leaves one with a file at best effort, ahead of them.
 * A pid can't set its own socket marks from Node, so the file is the
 * whole contract; one whose pid has gone is ignored by the shaper.
 *
 * A host follows each conversation's turns apart, and the file, being the
 * process's, stays while a turn a person typed holds any of them
 * (pid-mark.ts).
 */

import { join } from "node:path";
import { followPidMark } from "./pid-mark.ts";

/**
 * Said on `pi.events` as the mesh delivers the person's own words from
 * the launcher (isPersonsTalk, lib/mesh/steer.ts). They arrive as an
 * extension's message, not typed input, yet the person waits on the turn
 * they start as on one typed. `intoRun` says they went into a run under
 * way rather than starting one, and `at`, an ISO time, when they were
 * written, which away mode reads as when they were typed.
 */
export const PERSON_TALKED = "priority:person-talked:v1";

/**
 * When the words a PERSON_TALKED says were written, never after `now`;
 * none when it says no time that reads, so nothing takes them as typed.
 */
export function talkedAt(
	said: unknown,
	now: number = Date.now(),
): Date | undefined {
	if (typeof said !== "object" || said === null || !("at" in said)) {
		return undefined;
	}
	if (typeof said.at !== "string") return undefined;
	const at = Date.parse(said.at);
	return Number.isNaN(at) ? undefined : new Date(Math.min(at, now));
}

/** The folder the files are in, or nothing with no runtime folder. */
export function typedDir(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const runtime = env.XDG_RUNTIME_DIR;
	return runtime ? join(runtime, "pi", "typed") : undefined;
}

/**
 * Follows one pi's turns: a turn is typed from the moment a person's
 * input arrives until the turn it started ends. A person's input that
 * arrives while a turn runs is read into that run, since pi's loop
 * drains what was queued before its end, so it keeps the file for the
 * next turn only where it was still waiting as the run ended, which pi
 * then gives a run of its own. A prompt typed while idle that an input
 * handler takes starts no run, so the next run marks nothing for it.
 * Errors writing are dropped: the shaper
 * then treats the turn as bulk, which is how it was before.
 */
export function typedTurns(dir: string | undefined, pid = process.pid) {
	const file = dir
		? followPidMark(dir, join(dir, String(pid)), "any")
		: undefined;
	let running = false;
	let typedInRun = false;
	let held = false;
	// A prompt the person typed while idle that has marked this pi and not
	// yet started its run: an input handler may take it, and then none does.
	let armed = false;
	const mark = () => {
		held = true;
		file?.hold(true);
	};
	const unmark = () => {
		held = false;
		file?.hold(false);
	};
	const typed = () => {
		armed = false;
		if (running) typedInRun = true;
		mark();
	};
	return {
		/** A person's input arrived, or a run started for them. */
		typed,
		/**
		 * A prompt the person typed arrived, `idle` when no run was under
		 * way to read it in. It marks at once, but an idle one is held to
		 * the run it starts, which pi starts only once every input handler
		 * has passed it; one an extension handled starts none.
		 */
		promptTyped(idle: boolean) {
			typed();
			armed = idle;
		},
		/** A prompt nobody typed arrived, `idle` as for `promptTyped`. */
		promptUntyped(idle: boolean) {
			if (!(idle && armed)) return;
			armed = false;
			unmark();
		},
		/**
		 * A run is starting, `byPrompt` when a prompt starts it rather than
		 * an extension's message. A prompt the person typed that started no
		 * run of its own marks no other.
		 */
		starting(byPrompt: boolean) {
			if (armed && !byPrompt) unmark();
			armed = false;
		},
		/**
		 * The person's words were read into the run under way, which pi
		 * does for a steer and a follow-up alike: the run is theirs to its
		 * end, and the next is not.
		 */
		steeredIn() {
			mark();
		},
		/** A turn began. */
		began() {
			running = true;
			typedInRun = false;
		},
		/**
		 * A turn ended, with messages still `waiting` for a run of their
		 * own or none; the file stays for that run when a person typed
		 * during this one.
		 */
		ended(waiting = false) {
			running = false;
			if (!(typedInRun && waiting)) unmark();
		},
		/** Whether a turn a person typed holds this pi now. */
		held: () => held,
		/** The session ends. */
		stop() {
			held = false;
			armed = false;
			file?.leave();
		},
	};
}
