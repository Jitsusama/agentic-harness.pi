/**
 * The harness's own turns wait a moment for a reload that is waiting.
 *
 * A reload runs between runs, once the session has been still for a
 * second (transitions.ts's `untilStill`). In a busy session that second
 * never came: on 29 October a reload asked at 07:47:37Z landed at
 * 08:22:25Z, because each time a run ended, a background job's result,
 * a mesh message or the away nudge started the next one at once. Each
 * of those is the harness's own, and each is said again by the runtime
 * a reload starts, so holding it a moment loses nothing.
 *
 * So a delivery that would start a turn asks first. It is held while a
 * reload is asked for and not yet under way, from the first moment it
 * was otherwise free to go, and for at most {@link HOLD_FOR_RELOAD_MS}
 * of that moment: a reload that does not come then holds nothing back.
 * A pause in asking, as a run that started some other way makes, ends
 * the moment, so a long run never spends the hold before it ends.
 *
 * A reload the session's install asks of it goes only on the session's
 * turn in the machine's line, one session at a time (turn.ts), and
 * until that turn comes nothing is asked for, so nothing was held. On
 * 7 December a session handed a message every few seconds ended a run
 * with its install moved, and a question started its next run four
 * seconds on: it went on running code from days before. So a delivery
 * is held while the session waits for that turn too, for at most
 * {@link HOLD_FOR_TURN_MS}, and then the reload's own moment once it is
 * asked for.
 *
 * A message that resumes a run cut short, as a compaction's does, is
 * not one to hold. A reload at its wait takes the compaction's still
 * moment instead, so no resume is sent, and the runtime it starts
 * resumes the run from the log (../session/still.ts).
 *
 * A delivery the new runtime would say without a turn, as mesh's
 * catch-up does, is said now instead, without its turn, and the turn is
 * owed to the reload's landing ({@link oweTurnToReload}). If no reload
 * takes it within the hold, the delivery starts the turn itself
 * ({@link createPutOff}). Only a delivery that finds pi at rest is put
 * off: one that reaches a run under way is steered into it, and that
 * run reads it.
 */

import { reloadSlot } from "./slot.ts";

/** How long a moment a delivery is held for a waiting reload. */
export const HOLD_FOR_RELOAD_MS = 10_000;

/**
 * How long a delivery is held for a reload that waits its turn in the
 * machine's line: on 7 December one machine's reloads came 18 to 24
 * seconds apart, so the turn after the one being taken comes within
 * it.
 */
export const HOLD_FOR_TURN_MS = 30_000;

/**
 * How long a delivery may go unasked before its next ask is a new
 * moment: a few of the job outbox's one-second looks.
 */
export const MOMENT_GAP_MS = 3_000;

/** Asked when a delivery is otherwise free to go: whether it waits. */
export type ReloadHold = () => boolean;

/** A hold for one delivery, with a clock of its own. */
export function createReloadHold(
	now: () => number = () => Date.now(),
): ReloadHold {
	const moment = createMoment(now);
	let asked: number | undefined;
	return () => {
		const at = now();
		if (asked === undefined || at - asked > MOMENT_GAP_MS) moment.over();
		asked = at;
		return moment.left() > 0;
	};
}

/** One moment's hold: how long it still has, and its end. */
interface Moment {
	/** How long, in ms, a delivery asked now is still held; 0 once it goes. */
	left(): number;
	/** The moment is over: the next ask starts another. */
	over(): void;
}

/**
 * A moment that starts at its first ask with a reload waiting. It lasts
 * {@link HOLD_FOR_TURN_MS} while the reload waits its turn in the
 * machine's line and {@link HOLD_FOR_RELOAD_MS} from the ask that first
 * finds it asked for, and never longer than both together. A clock
 * set back under it, as one corrected after a sleep is, starts the
 * moment again from the ask that finds it, so it holds for one hold
 * more and not for the length of the step.
 */
function createMoment(now: () => number): Moment {
	let since: number | undefined;
	let asked: number | undefined;
	const over = () => {
		since = undefined;
		asked = undefined;
	};
	return {
		over,
		left() {
			const at = now();
			const slot = reloadSlot();
			const underWay = slot.reloading === true;
			const askedFor = !underWay && slot.request !== undefined;
			const inLine = !underWay && slot.awaitingTurn === true;
			if (!askedFor && !inLine) {
				over();
				return 0;
			}
			if (since !== undefined && at < since) over();
			since ??= at;
			if (!askedFor) {
				asked = undefined;
				return Math.max(0, since + HOLD_FOR_TURN_MS - at);
			}
			asked ??= at;
			const whole = since + HOLD_FOR_TURN_MS + HOLD_FOR_RELOAD_MS;
			return Math.max(0, Math.min(asked + HOLD_FOR_RELOAD_MS, whole) - at);
		},
	};
}

/** A turn was put off for the waiting reload: its landing starts one. */
export function oweTurnToReload(): void {
	reloadSlot().turnOwed = true;
}

/**
 * Whether a turn is still owed, taking it: the landing asks, and so does
 * the delivery that put it off, once its hold has passed.
 */
export function takeOwedTurn(): boolean {
	const slot = reloadSlot();
	if (slot.turnOwed !== true) return false;
	slot.turnOwed = undefined;
	return true;
}

/** What a put-off turn needs of the session it is put off in. */
export interface PutOffSession {
	/** Whether pi rests; it throws from a runtime a reload replaced. */
	idle(): boolean;
	/** Start the turn that reads what was said without one. */
	start(): void;
	/** The clock, in epoch ms; the machine's by default. */
	now?(): number;
	/**
	 * Run `due` after `ms`, answering what calls it off; by default a
	 * timer that keeps no process alive.
	 */
	after?(ms: number, due: () => void): () => void;
}

/** The turns a session's deliveries put off for a waiting reload. */
export interface PutOff {
	/**
	 * Whether the turn a delivery would start now is put off: said
	 * without it, and owed to the reload's landing.
	 */
	put(): boolean;
	/**
	 * A run began some other way: it reads what was said without a
	 * turn, so none is owed, and the next delivery is held afresh.
	 */
	ran(): void;
}

/** A timer that keeps no process alive, and what calls it off. */
function unrefTimer(ms: number, due: () => void): () => void {
	const timer = setTimeout(due, ms);
	timer.unref?.();
	return () => clearTimeout(timer);
}

/**
 * Put off the turns a session's deliveries would start while a reload
 * waits, on one clock for all of them. The turn is owed to the reload's
 * landing; where the hold passes with no reload under way, it starts
 * here, once, for every delivery put off. A run that began in between
 * says so ({@link PutOff.ran}) and reads them. Where pi is unrested as
 * the hold passes with no run begun, as under a compaction, the turn
 * stays owed and is looked at again; where pi refuses its start, as a
 * stale one does, it stays owed to the landing.
 *
 * Each delivery once armed a clock of its own, ten seconds long. One
 * armed before a run fired after it, and took the turn of a delivery
 * put off since, inside the second the reload needed.
 */
export function createPutOff(session: PutOffSession): PutOff {
	// The clock is read as it stands at each ask, never kept as it was.
	const moment = createMoment(session.now ?? (() => Date.now()));
	const after = session.after ?? unrefTimer;
	let callOff: (() => void) | undefined;
	const arm = (ms: number) => {
		// Looked at again within the reload's own moment, since what the
		// reload waits on can change under a longer hold.
		callOff = after(Math.min(ms, HOLD_FOR_RELOAD_MS), due);
	};
	const due = () => {
		callOff = undefined;
		let idle = false;
		let left = 0;
		try {
			idle = session.idle();
			// Under way, its landing takes the turn: looked at again in case
			// it never lands.
			left =
				reloadSlot().reloading === true ? HOLD_FOR_RELOAD_MS : moment.left();
		} catch {
			// A stale context: the reload landed, and its landing took the turn.
			return;
		}
		if (left > 0) {
			arm(left);
			return;
		}
		if (reloadSlot().turnOwed !== true) {
			moment.over();
			return;
		}
		if (!idle) {
			// No run began, or it would have called this clock off: what
			// keeps pi unrested, as a compaction does, is waited out.
			arm(HOLD_FOR_RELOAD_MS);
			return;
		}
		moment.over();
		try {
			session.start();
		} catch {
			// A stale pi: a reload replaced it, and its landing starts the
			// turn, which stays owed.
			return;
		}
		takeOwedTurn();
	};
	return {
		put() {
			// Under way, the reload carries the delivery over as it did.
			if (reloadSlot().reloading === true) return false;
			try {
				// A run under way reads what is steered into it.
				if (!session.idle()) return false;
			} catch {
				// A stale context: the delivery is its own runtime's to say.
				return false;
			}
			const left = moment.left();
			if (left <= 0) {
				// The turn this delivery starts reads what was put off before it.
				if (callOff !== undefined) {
					callOff();
					callOff = undefined;
					takeOwedTurn();
				}
				moment.over();
				return false;
			}
			oweTurnToReload();
			if (callOff === undefined) arm(left);
			return true;
		},
		ran() {
			callOff?.();
			callOff = undefined;
			moment.over();
			takeOwedTurn();
		},
	};
}
