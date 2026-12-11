/**
 * Whether the person is away, and what waited for them while they were.
 *
 * Being away is a mode rather than a convention the model has to
 * remember. While it is on, nothing waits on a person: an approval that
 * would have opened a panel is held instead, a question is answered with
 * the asker's recommendation, and both are kept here until the person is
 * back.
 *
 * Nothing here approves anything. A held call is a record of what the
 * model wanted to do; on the person's return it is listed for them, and
 * the model makes again the calls still wanted, each of which asks in
 * its own panel. So no approval can outlive the moment it was given, and
 * a call is never let through on the strength of an earlier one.
 *
 * Plain pi keeps its legacy global slot across reloads. On a host every
 * conversation keeps its own records, listeners and progress source;
 * the workflow follows the machine's shared absence separately.
 */

import { createHash } from "node:crypto";
import { type SessionRef, sessionSlot } from "../../core/session/index.ts";

/** A call a gate held instead of asking. */
export interface HeldCall {
	/** Numbered from 1 within an absence, as the model is told. */
	readonly id: number;
	readonly guard: string;
	/** What the panel would have been titled. */
	readonly title: string;
	/** What the panel would have shown, as markdown. */
	readonly body?: string;
	/** Guard, title and body, hashed: the same call held twice is one hold. */
	readonly fingerprint: string;
	/** ISO timestamp. */
	readonly at: string;
}

/** A question answered without the person. */
export interface Decision {
	readonly question: string;
	readonly answer: string;
	/** Whose answer it was: the asker's recommendation, or left to the model. */
	readonly by: "recommendation" | "model";
	readonly at: string;
}

/** Everything about an absence, as plain data that can be stored. */
export interface AwaySnapshot {
	/** ISO timestamp the absence began, or undefined when present. */
	readonly since?: string;
	/** What the person asked to have done while away, in their words. */
	readonly goal?: string;
	/**
	 * That the goal was said in this session, by its own tool or
	 * command, and not taken from a machine's word. Absent from a
	 * snapshot kept before 8 December, whose goal may be either.
	 */
	readonly goalSaid?: true;
	/**
	 * That the person said this absence in this session, with a goal or
	 * without, and it was not taken from a word said elsewhere. Absent
	 * from a snapshot kept before 10 December, whose absence may be
	 * either.
	 */
	readonly saidHere?: true;
	/**
	 * That a call began this absence in a run no line of the person's
	 * began or joined, so it is nobody's word that they left: the one
	 * absence a model's word may end where their own machine says they
	 * are here. Absent from one their line or command began, one they
	 * said again, and one begun before any run was known of.
	 */
	readonly unbidden?: true;
	readonly held: readonly HeldCall[];
	/**
	 * The highest number a call was held under in this absence, one
	 * taken back since among them, so no number is given twice. Absent
	 * from a snapshot kept before calls could be taken back.
	 */
	readonly heldEver?: number;
	readonly decided: readonly Decision[];
	/**
	 * When the machine's absence began that this conversation alone came
	 * back from, kept so a restart doesn't send it away again.
	 */
	readonly hereFrom?: string;
	/**
	 * When the person last typed here, as last saved: the line that came
	 * back changes the state, so it is saved with it, and a restart still
	 * knows who typed since the absence began.
	 */
	readonly typedAt?: string;
}

/** What waited, handed over when the person is back. */
export interface Return {
	readonly since: string;
	readonly goal?: string;
	readonly held: readonly HeldCall[];
	/**
	 * The highest number a call was held under in this absence, one
	 * taken back since among them, so no number is given twice. Absent
	 * from a snapshot kept before calls could be taken back.
	 */
	readonly heldEver?: number;
	readonly decided: readonly Decision[];
}

/** Where the work stands, as whoever tracks plans says. */
export interface PlanProgress {
	/** The document the progress is for, e.g. a plan id. */
	readonly document: string;
	readonly done: number;
	readonly total: number;
	/** The first item not yet done. */
	readonly next?: string;
}

type Listener = (snapshot: AwaySnapshot) => void;

interface AwayState {
	since?: string;
	goal?: string;
	goalSaid?: true;
	saidHere?: true;
	/** A call began the absence in a run no line of the person's was in. */
	unbidden?: true;
	/** A line of the person's waits for the next run to begin. */
	linePending?: boolean;
	/**
	 * Whether a line of the person's began or joined the run under way;
	 * undefined until a run begins, when nothing is known of it.
	 */
	lineInRun?: boolean;
	held: HeldCall[];
	/** The highest number a call was held under in this absence. */
	heldEver?: number;
	decided: Decision[];
	listeners: Set<Listener>;
	/**
	 * Told at each line the person types here. Absent from a state a
	 * copy from before it was kept made, which a reload hands on.
	 */
	typing?: Set<() => void>;
	progress?: () => PlanProgress | undefined;
	/** The run under way was stopped from outside its window. */
	stoppedFromOutside?: boolean;
	/** When the absence began that this conversation alone came back from. */
	hereFrom?: string;
	/** ISO timestamp the person last typed a line here. */
	typedAt?: string;
	/** ISO timestamp the last absence here ended, by the person's word. */
	backAt?: string;
	/** Whether anything here listens for the person's lines and returns. */
	heard?: boolean;
}

function freshState(): AwayState {
	return { held: [], decided: [], listeners: new Set(), typing: new Set() };
}

function state(ref?: SessionRef): AwayState {
	return sessionSlot("pi:away", ref, freshState);
}

function changed(): void {
	const now = snapshot();
	for (const listener of state().listeners) {
		try {
			listener(now);
		} catch {
			// A listener left by an extension copy a reload replaced holds a
			// stale `pi` that throws. The state changed regardless, and the
			// live copy's listener says so.
		}
	}
}

/**
 * Say that the run under way is being stopped from outside its window,
 * as a steer's stop or pause does, so the abort it ends with is not
 * taken for the person pressing Escape, which ends an absence. A steer
 * arrives from an inbox watch, outside any hosted dispatch, so its
 * caller names the conversation it stops.
 */
export function stoppingFromOutside(ref?: SessionRef): void {
	state(ref).stoppedFromOutside = true;
}

/**
 * Whether the run that just ended was stopped from outside its window,
 * clearing the mark so it speaks for that run alone.
 */
export function takeStoppedFromOutside(): boolean {
	const current = state();
	const was = current.stoppedFromOutside === true;
	current.stoppedFromOutside = false;
	return was;
}

/**
 * Say that the person came back to this conversation alone, by typing
 * in it or stopping its run, so the machine's word of the same absence
 * doesn't send it away again; every other conversation stays away until
 * the person says they are back.
 */
export function backHereAlone(from?: string): void {
	const current = state();
	const absence = from ?? current.since;
	if (absence !== undefined) current.hereFrom = absence;
}

/**
 * Say that the person typed a line here, at `now`; words taken late can
 * say an earlier time, which never moves back a later line's. A time
 * kept ahead of the clock, from a clock set back, is no line at all.
 */
export function sawTyping(now: Date = new Date()): void {
	const current = state();
	current.typedAt = laterOf(notAhead(current.typedAt), now.toISOString());
	// Theirs whether it joins the run under way or begins the next: it
	// counts for both, since which it did is not known here.
	current.linePending = true;
	if (current.lineInRun !== undefined) current.lineInRun = true;
	for (const listener of typingOf(current)) {
		try {
			listener();
		} catch {
			// As in `changed`: the line was typed whatever a listener makes
			// of it, and what follows the line here must still run.
		}
	}
}

/**
 * Say that a run began here: it is the person's where a line of
 * theirs came since the last one began, and nobody's otherwise, as
 * one a peer's message or a finished job woke.
 */
export function runBegan(): void {
	const current = state();
	current.lineInRun = current.linePending === true;
	current.linePending = false;
}

/**
 * Say that the model's call said the absence under way, which it
 * `began` or found under way. A call that begins one in a run no line
 * of the person's was in marks it unbidden; one in a run a line was
 * in, or that nothing is known of, makes the absence their own word
 * and unmarks it. An absence their command begins is never marked.
 */
export function calledAway(began: boolean): void {
	const current = state();
	if (current.since === undefined) return;
	const nobodys = current.lineInRun === false;
	const unbidden =
		nobodys && (began || current.unbidden === true) ? true : undefined;
	if (unbidden === current.unbidden) return;
	current.unbidden = unbidden;
	changed();
}

/** The listeners told of a line, made where an older copy's state has none. */
function typingOf(current: AwayState): Set<() => void> {
	current.typing ??= new Set();
	return current.typing;
}

/** Be told at each line the person types here. Returns the call that stops. */
export function onTyping(listener: () => void): () => void {
	const typing = typingOf(state());
	typing.add(listener);
	return () => typing.delete(listener);
}

/**
 * Say that this session listens for the person's lines and for their
 * return, so no line since a time means none was said. With `heard`
 * false it says nothing listens here. It is how the session is built,
 * not what happened in it, so it is said at every start: what an
 * earlier start said is still held after a reload, and a start with
 * no terminal must take it back.
 */
export function hearLines(heard = true): void {
	state().heard = heard;
}

/** Whether anything here listens for the person's lines and returns. */
export function linesHeard(): boolean {
	return state().heard === true;
}

/**
 * Whether the person typed a line here after `since`, an ISO timestamp:
 * the line that said they were leaving is no return, and nor is a time
 * kept ahead of the clock, which no line typed yet can have.
 */
export function typedSince(since: string): boolean {
	const typed = notAhead(state().typedAt);
	return typed !== undefined && typed > since;
}

/**
 * When the person last said they were here, as an ISO timestamp: a line
 * they typed or an absence they ended, wherever they said it, whichever
 * is later. A time kept ahead of the clock is none.
 */
export function saidHereAt(): string | undefined {
	const current = state();
	return laterOf(notAhead(current.typedAt), notAhead(current.backAt));
}

/** When the absence began that this conversation alone came back from. */
export function hereAloneFrom(): string | undefined {
	return state().hereFrom;
}

/**
 * Whether the person is away: for the conversation `ref` names, or
 * the ambient one where it names none.
 */
export function isAway(ref?: SessionRef): boolean {
	return state(ref).since !== undefined;
}

/**
 * Begin an absence. Returns false when one is already under way, in
 * which case a goal given now replaces the old one, since the person
 * said it more recently. `said` marks the goal as said in this
 * session, which a goal taken from a machine's word is not; the same
 * words said here mark a goal that was only taken. It marks the
 * absence as said here too, goal or none, and saying it again of an
 * absence under way makes that absence the person's own word here.
 */
export function goAway(
	goal?: string,
	now: Date = new Date(),
	said = false,
): boolean {
	const current = state();
	const mark = said && goal !== undefined ? true : undefined;
	if (current.since !== undefined) {
		if (said && current.saidHere !== true) {
			current.saidHere = true;
			changed();
		}
		const marks = mark === true && current.goalSaid !== true;
		if (goal && (goal !== current.goal || marks)) {
			current.goal = goal;
			current.goalSaid = mark;
			changed();
		}
		return false;
	}
	current.since = now.toISOString();
	current.goal = goal;
	current.goalSaid = mark;
	current.saidHere = said ? true : undefined;
	current.unbidden = undefined;
	current.hereFrom = undefined;
	current.held = [];
	current.heldEver = undefined;
	current.decided = [];
	changed();
	return true;
}

/** The goal of the absence under way, if one was given. */
export function awayGoal(): string | undefined {
	return state().goal;
}

/**
 * End the absence and hand over what waited. Undefined when the person
 * was not away.
 */
export function comeBack(): Return | undefined {
	const current = state();
	if (current.since === undefined) return undefined;
	const back: Return = {
		since: current.since,
		...(current.goal !== undefined ? { goal: current.goal } : {}),
		held: current.held,
		decided: current.decided,
	};
	current.since = undefined;
	current.goal = undefined;
	current.goalSaid = undefined;
	current.saidHere = undefined;
	current.unbidden = undefined;
	current.held = [];
	current.heldEver = undefined;
	current.decided = [];
	current.backAt = new Date().toISOString();
	changed();
	return back;
}

/** The fingerprint a gate's call is known by: guard, title and body. */
export function fingerprintOf(
	guard: string,
	title: string,
	body?: string,
): string {
	return createHash("sha256")
		.update(JSON.stringify([guard, title, body ?? ""]))
		.digest("hex");
}

/**
 * Hold a call for the person's return. The same call held twice is one
 * hold, so a model that retries does not pile up copies.
 */
export function hold(
	call: { guard: string; title: string; body?: string },
	now: Date = new Date(),
): HeldCall {
	const current = state();
	const fingerprint = fingerprintOf(call.guard, call.title, call.body);
	const existing = current.held.find((h) => h.fingerprint === fingerprint);
	if (existing) return existing;
	// One past the highest ever given in this absence: a number a call
	// was taken back under is never another's, so a take-back said twice,
	// or late, takes back nothing else.
	const id =
		Math.max(current.heldEver ?? 0, ...current.held.map((h) => h.id)) + 1;
	current.heldEver = id;
	const held: HeldCall = {
		id,
		guard: call.guard,
		title: call.title,
		...(call.body !== undefined ? { body: call.body } : {}),
		fingerprint,
		at: now.toISOString(),
	};
	current.held.push(held);
	changed();
	return held;
}

/**
 * Take back a call held in this absence that its session no longer
 * wants, so it stops waiting on the person: the call it names, or
 * nothing when none goes by that number. A hold stood until the person
 * came back, which on a cloud room nobody does: on 4 December a call a
 * lane no longer needed sat on the person's list with no way off it
 * (OA18TQ 8765ffc9).
 */
export function takeBackHeld(
	id: number,
	now: Date = new Date(),
): HeldCall | undefined {
	const current = state();
	const at = current.held.findIndex((h) => h.id === id);
	if (at < 0) return undefined;
	const [taken] = current.held.splice(at, 1);
	// Kept for the person's return among what was decided without them:
	// a gate held the call for their eyes, and a session that tried one
	// and took it back must not thereby take it out of what they are told.
	if (taken) {
		current.decided.push({
			question: `Held call #${taken.id}, ${taken.title} (${taken.guard})`,
			answer: "taken back as no longer wanted; it was not made",
			by: "model",
			at: now.toISOString(),
		});
	}
	changed();
	return taken;
}

/** Record a question answered without the person. */
export function decide(
	decision: Omit<Decision, "at">,
	now: Date = new Date(),
): void {
	state().decided.push({ ...decision, at: now.toISOString() });
	changed();
}

/** Calls held so far in this absence. */
export function heldCalls(): readonly HeldCall[] {
	return state().held;
}

/**
 * Say where the work stands, for the nudge that keeps an unattended run
 * going. Quest-workflow provides it; passing undefined withdraws it.
 */
export function setProgressSource(
	source: (() => PlanProgress | undefined) | undefined,
): void {
	state().progress = source;
}

/** Where the work stands, if anything tracks it. */
export function planProgress(): PlanProgress | undefined {
	try {
		return state().progress?.();
	} catch {
		// A source left by an extension copy a reload replaced may read
		// state that is gone. No progress is the honest answer.
		return undefined;
	}
}

/** Everything, as data to store. */
export function snapshot(): AwaySnapshot {
	const current = state();
	return {
		...(current.since !== undefined ? { since: current.since } : {}),
		...(current.goal !== undefined ? { goal: current.goal } : {}),
		...(current.goalSaid === true ? { goalSaid: true } : {}),
		...(current.saidHere === true ? { saidHere: true } : {}),
		...(current.unbidden === true ? { unbidden: true } : {}),
		held: [...current.held],
		...(current.heldEver !== undefined ? { heldEver: current.heldEver } : {}),
		decided: [...current.decided],
		...(current.hereFrom !== undefined ? { hereFrom: current.hereFrom } : {}),
		...(current.typedAt !== undefined ? { typedAt: current.typedAt } : {}),
	};
}

/** Put back what a snapshot holds, as a restored session does. */
export function restore(saved: AwaySnapshot): void {
	const current = state();
	current.since = saved.since;
	current.goal = saved.goal;
	// Anything but the mark itself reads as a goal nobody said here.
	current.goalSaid =
		saved.goal !== undefined && saved.goalSaid === true ? true : undefined;
	current.saidHere =
		saved.since !== undefined && saved.saidHere === true ? true : undefined;
	// Anything but the mark itself reads as an absence that is theirs.
	current.unbidden =
		saved.since !== undefined && saved.unbidden === true ? true : undefined;
	current.hereFrom = saved.hereFrom;
	// A line typed since the save outlives a reload's restore; a saved time
	// ahead of this clock, carried from another or kept before it was set
	// back, says no line was typed.
	current.typedAt = laterOf(notAhead(current.typedAt), notAhead(saved.typedAt));
	current.held = [...saved.held];
	current.heldEver = saved.heldEver;
	current.decided = [...saved.decided];
	changed();
}

/** An ISO timestamp `at`, unless it is later than now. */
function notAhead(at: string | undefined): string | undefined {
	return at !== undefined && Date.parse(at) <= Date.now() ? at : undefined;
}

/** The later of two ISO timestamps, either of which may be missing. */
function laterOf(
	one: string | undefined,
	other: string | undefined,
): string | undefined {
	if (one === undefined) return other;
	if (other === undefined) return one;
	return one > other ? one : other;
}

/** Be told whenever anything here changes. Returns a disposer. */
export function onAwayChange(listener: Listener): () => void {
	const listeners = state().listeners;
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Forget everything but the listeners, as a session nothing listens to. For tests. */
export function resetAway(): void {
	const current = state();
	current.since = undefined;
	current.goal = undefined;
	current.goalSaid = undefined;
	current.saidHere = undefined;
	current.unbidden = undefined;
	current.linePending = undefined;
	current.lineInRun = undefined;
	current.held = [];
	current.heldEver = undefined;
	current.decided = [];
	current.progress = undefined;
	current.stoppedFromOutside = false;
	current.hereFrom = undefined;
	current.typedAt = undefined;
	current.backAt = undefined;
	current.heard = undefined;
}
