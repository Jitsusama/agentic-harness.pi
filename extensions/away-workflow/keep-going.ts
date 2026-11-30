/**
 * Whether an unattended run has really finished, and what to tell it
 * when it has not.
 *
 * Once the person has said they are away, a run may end in three ways
 * only: its last line starts `Done:` (the goal is met), `Blocked:`
 * (everything left needs the person) or `Waiting:` (everything left
 * waits on a peer, a job or a time, and nothing on the person). Any
 * other ending (a summary, a question, an error) is answered with the
 * goal again.
 *
 * The bounds are what stop this becoming a machine that spends all
 * night. A run that makes no tool calls at all is idle, and three idle
 * runs in a row stop the nudging; so do fifty nudges in one absence,
 * however busy the runs. A stop is said, not silent, so the person can
 * see in the morning why the work rested.
 *
 * A `Blocked:` or `Waiting:` run rests only once something will wake
 * it when what it waits on happens: a background job or watched check of its own, a
 * question of its own awaiting an answer, a hold it waits on, a call
 * held for the person, or a Needs You item it filed. Nothing wakes a
 * session for a pull request merging, main going green or a time, and
 * from 8 to 10 November 20 runs that rested blocked with nothing of
 * their own out sat half an hour or more, 124 hours in all. So a
 * resting run with nothing out is sent back once per line, naming the
 * ways to be woken; said again unchanged, the line rests, so a wait no
 * waker fits is not sent back every run.
 */

import type { PlanProgress } from "../../lib/internal/away/state.ts";
import {
	type Ending,
	endingOf,
	lastLineOf,
} from "../../lib/internal/session/ending.ts";

/** Idle runs in a row before the nudging stops. */
export const MAX_IDLE_RUNS = 3;

/** Nudges in one absence before the nudging stops regardless. */
export const MAX_NUDGES = 50;

/** What one run, from prompt to settling, did. */
export interface RunSummary {
	/** The text of the last assistant message. */
	readonly lastText: string;
	/** Tool calls made across the run. */
	readonly toolCalls: number;
	/** Whether its last assistant message was stopped by the person. */
	readonly aborted: boolean;
}

/** The absence the decision is made in. */
export interface Absence {
	readonly since: string;
	readonly goal?: string;
	readonly held: number;
	readonly progress?: PlanProgress;
	/**
	 * What will wake the session when what it waits on happens, each in a
	 * phrase. Left out when nobody asked, and then a resting run rests.
	 */
	readonly wakers?: readonly string[];
}

/** What the nudger remembers between runs of one absence. */
export interface KeepGoingMemory {
	absence?: string;
	idleRuns: number;
	nudges: number;
	/** The plan a premature `Done:` was already sent back for. */
	doneChallenged?: string;
	/** The resting line last sent back for having nothing to wake it. */
	blockedChallenged?: string;
	/** Set once the nudging has stopped for this absence. */
	stopped: boolean;
}

/** What to do at the end of a run. */
export type Verdict =
	| { readonly kind: "nudge"; readonly text: string }
	| { readonly kind: "rest"; readonly why: Ending }
	| { readonly kind: "stop"; readonly note: string }
	| { readonly kind: "quiet" };

/** A nudger that has seen nothing yet. */
export function freshMemory(): KeepGoingMemory {
	return { idleRuns: 0, nudges: 0, stopped: false };
}

function goalLine(absence: Absence): string {
	return absence.goal
		? `The user is away and asked you to keep working until this is done: ${absence.goal}`
		: "The user is away and asked you to keep working.";
}

function progressLine(progress: PlanProgress | undefined): string {
	if (!progress) return "";
	const next = progress.next ? ` Next: ${progress.next}` : "";
	return `${progress.document}: ${progress.done} of ${progress.total} items done.${next}`;
}

function heldLine(held: number): string {
	if (held === 0) return "";
	return `${held} ${held === 1 ? "call is" : "calls are"} held for their return; carry on with work that does not need ${held === 1 ? "it" : "them"}.`;
}

/** What is out, nothing of which will wake the session. */
const NOTHING_OUT =
	"nothing is set to wake this session when what it waits on happens: no background job, watched check, question awaiting an answer, hold, held call or Needs You item of its own is out, and nothing else wakes it for a pull request merging, main going green or a time.";

/** The ways to set a waker up that need nobody but a peer. */
const SET_ONE_UP =
	"a background poll of what you wait on (a loop checking a PR's state, main's head or the clock, run with background: true), so its end wakes you; a question to the peer whose work you wait on, so its answer does";

/** Why a run that rests on something was sent back: nothing will wake it. */
function nothingWakes(label: "Blocked:" | "Waiting:"): string {
	if (label === "Waiting:")
		return `You ended with Waiting:, but ${NOTHING_OUT} Before resting, set one up: ${SET_ONE_UP}. Or take the plan's next item. Until one is set, a Waiting: line does not end the run; if what is left needs the user after all, end with Blocked: naming it.`;
	return `You ended with Blocked:, but ${NOTHING_OUT} Before resting, set one up: ${SET_ONE_UP}; or a Needs You item (mesh_wait) for what only the user can do. Or take the plan's next item. If none fits, end with the same Blocked: line and the run rests.`;
}

/** What a nudge opens with: why this ending did not end the run. */
function openingFor(
	ending: Ending | undefined,
	progress: PlanProgress | undefined,
	open: number,
): string {
	if (ending === "blocked") return nothingWakes("Blocked:");
	if (ending === "waiting") return nothingWakes("Waiting:");
	if (ending === "done" && progress) {
		return `You ended with Done:, but ${progress.document} still has ${open} open ${open === 1 ? "item" : "items"}. Finish them, or say why they are out of scope, then end with Done: again.`;
	}
	return "Your last reply did not end with a `Done:`, `Blocked:` or `Waiting:` line, so the run is not over. Carry on.";
}

const RULE =
	"If a choice is reversible, make it and say what you chose. End a run only with a last line starting `Done:` when the goal is met, `Blocked:` naming what needs the user, or `Waiting:` naming the peer, job or time everything left waits on when nothing needs the user, once nothing within your reach is left.";

/**
 * Decide what follows a run that settled while the person is away.
 * Updates `memory`.
 */
export function afterRun(
	run: RunSummary,
	absence: Absence,
	memory: KeepGoingMemory,
): Verdict {
	if (memory.absence !== absence.since) {
		Object.assign(memory, freshMemory(), { absence: absence.since });
	}
	const ending = endingOf(run.lastText);
	// Stopped sends nothing back, yet a Blocked: ask still rests as one,
	// so it reaches the person however the absence went before it.
	if (memory.stopped)
		return ending === "blocked"
			? { kind: "rest", why: "blocked" }
			: { kind: "quiet" };

	memory.idleRuns = run.toolCalls === 0 ? memory.idleRuns + 1 : 0;
	if (ending === "blocked" || ending === "waiting") {
		const line = lastLineOf(run.lastText);
		// A Blocked: line said again rests, since it reaches the person. A
		// Waiting: line reaches nobody, so it never rests without a waker,
		// or it would rest unseen for good: the idle and nudge bounds end
		// it instead, with the quiet note that it rests.
		const challenged =
			ending === "blocked" && memory.blockedChallenged === line;
		if (absence.wakers === undefined || absence.wakers.length > 0 || challenged)
			return { kind: "rest", why: ending };
		// Only a Blocked: line is remembered, so a Waiting: between two of
		// the same ask never costs the ask its rest.
		if (ending === "blocked") memory.blockedChallenged = line;
	}

	const { progress } = absence;
	const open = progress ? progress.total - progress.done : 0;
	if (ending === "done") {
		if (!progress || open <= 0 || memory.doneChallenged === progress.document)
			return { kind: "rest", why: "done" };
		memory.doneChallenged = progress.document;
	}

	if (memory.idleRuns >= MAX_IDLE_RUNS) {
		memory.stopped = true;
		return {
			kind: "stop",
			note: `Away mode stopped sending the run back to work: its last ${MAX_IDLE_RUNS} runs made no tool calls. Calls held so far stay held for the user.`,
		};
	}
	if (memory.nudges >= MAX_NUDGES) {
		memory.stopped = true;
		return {
			kind: "stop",
			note: `Away mode stopped sending the run back to work after ${MAX_NUDGES} nudges in this absence. Calls held so far stay held for the user.`,
		};
	}
	memory.nudges += 1;

	const opening = openingFor(ending, progress, open);
	const lastChance =
		memory.idleRuns === MAX_IDLE_RUNS - 1
			? "Your last runs made no tool calls; one more and away mode stops sending you back until the user returns."
			: "";
	return {
		kind: "nudge",
		text: [
			goalLine(absence),
			progressLine(progress),
			heldLine(absence.held),
			opening,
			RULE,
			lastChance,
		]
			.filter(Boolean)
			.join("\n"),
	};
}

/** What a run did, read from the messages pi hands `agent_end`. */
export function summarize(messages: readonly unknown[]): RunSummary {
	let lastText = "";
	let toolCalls = 0;
	let aborted = false;
	for (const message of messages) {
		if (
			typeof message !== "object" ||
			message === null ||
			!("role" in message) ||
			message.role !== "assistant" ||
			!("content" in message) ||
			!Array.isArray(message.content)
		)
			continue;
		const texts: string[] = [];
		for (const part of message.content) {
			if (typeof part !== "object" || part === null || !("type" in part))
				continue;
			if (part.type === "toolCall") toolCalls += 1;
			if (
				part.type === "text" &&
				"text" in part &&
				typeof part.text === "string"
			)
				texts.push(part.text);
		}
		lastText = texts.join("\n");
		aborted = "stopReason" in message && message.stopReason === "aborted";
	}
	return { lastText, toolCalls, aborted };
}

/** Two runs' worth, as one: a run can end more than once before it settles. */
export function combine(earlier: RunSummary, later: RunSummary): RunSummary {
	return {
		lastText: later.lastText,
		toolCalls: earlier.toolCalls + later.toolCalls,
		aborted: later.aborted,
	};
}

/**
 * Whether pi says the run was aborted. Its settled event carries the
 * flag from pi 1.1; older versions do not, which is why the run's own
 * last message is read as well.
 */
export function settledAborted(event: unknown): boolean {
	return (
		typeof event === "object" &&
		event !== null &&
		"aborted" in event &&
		event.aborted === true
	);
}
