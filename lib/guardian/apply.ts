/**
 * Applying the policy at the moment a guard fires.
 *
 * A redirect knows what it would refuse and why; whether it does is
 * the policy's call. This keeps that decision in one place so every
 * guard says the same thing in each mode.
 */

import { createHash } from "node:crypto";
import { sessionSlot } from "../core/session/index.ts";
import { hold, isAway } from "../internal/away/state.ts";
import { noPersonGate, noPersonHere } from "../internal/session/no-person.ts";
import { guardMode } from "./policy.ts";
import { OVERRIDE_HINT, reportGuard } from "./report.ts";
import type { GuardianResult } from "./types.ts";
import { type AskInTime, askInTime, titleSaid } from "./unanswered.ts";

/**
 * How many refusals are remembered for an override. An override is
 * nearly always the very next call, so a handful would do; the bound is
 * there so a long session cannot grow the set without end.
 */
const REMEMBERED = 64;

/** The refusals said in this conversation and not yet overridden. */
function redirects(): Set<string> {
	return sessionSlot("pi:guard-redirects", undefined, () => new Set<string>());
}

/** Forget every refusal waiting for an override, as a new session does. */
export function forgetRedirects(): void {
	redirects().clear();
}

/**
 * One refusal, as the call that drew it. A digest, so a long PR body
 * costs the set forty characters rather than its own length.
 */
function signature(guard: string, reason: string, subject = ""): string {
	const digest = createHash("sha1")
		.update(reason)
		.update("\0")
		.update(subject)
		.digest("hex");
	return `${guard}\0${digest}`;
}

/**
 * A gate's verdict under the named guard's mode.
 *
 * - block: the refusal is returned as it is, every time.
 * - redirect: the refusal is returned with a line saying how to go
 *   ahead anyway. When the same refusal comes back for the same call, the
 *   call goes through and the person is shown the override. It is spent
 *   then, so the same mistake made later is said again.
 * - off: the refusal is reported to the person and the call goes ahead.
 *
 * Every refusal returned leaves a report of kind refused, drawn nowhere
 * since the tool's result already says it, so each guard's log counts
 * what it stopped beside what it let through.
 *
 * Anything that is not a refusal passes through untouched. The title
 * names what was refused in the report. The subject is the call itself,
 * such as the command, so that a changed call is a new one even when
 * the guard would say the same thing about it; without one the reason
 * stands for the call. The key, when given, stands for the reason in
 * that, for a reason that names something moving between tries, as who
 * is busy, so the same refusal is known again.
 */
export function refusalUnder<R extends GuardianResult>(
	guard: string,
	verdict: R,
	title: string,
	subject?: string,
	key?: string,
): R | undefined {
	if (!verdict || !("block" in verdict)) return verdict;
	const mode = guardMode(guard);
	if (mode === "block") {
		countRefusal(guard, title, verdict.reason);
		return verdict;
	}
	if (mode === "off") {
		reportGuard({ guard, kind: "waved", title, body: verdict.reason });
		return undefined;
	}
	const said = redirects();
	const known = signature(guard, key ?? verdict.reason, subject);
	if (said.delete(known)) {
		reportGuard({ guard, kind: "overridden", title, body: verdict.reason });
		return undefined;
	}
	said.add(known);
	if (said.size > REMEMBERED) {
		const oldest = said.values().next().value;
		if (oldest !== undefined) said.delete(oldest);
	}
	countRefusal(guard, title, verdict.reason);
	return { ...verdict, reason: `${verdict.reason}\n\n${OVERRIDE_HINT}` };
}

/** Count a refusal about to be returned in the guard's report. */
function countRefusal(guard: string, title: string, reason: string): void {
	reportGuard({ guard, kind: "refused", title, body: reason });
}

/**
 * A gate's verdict under the named guard's mode, for a guard that can
 * make the call safe itself rather than refuse it: `mend` does so and
 * says what it did in a line, or answers nothing when it can't.
 *
 * - redirect: the call is mended and goes, the person shown what was
 *   fixed; one that can't be mended is refused as `refusalUnder` would.
 * - block: the refusal is returned as it is, every time.
 * - off: the refusal is reported to the person and the call goes ahead
 *   unmended.
 *
 * What it answers is the refusal to return, if any, and the line the
 * mend said, for the tool's result.
 */
export function mendUnder<R extends GuardianResult>(
	guard: string,
	verdict: R,
	title: string,
	mend: () => string | undefined,
	subject?: string,
): { readonly refusal?: R; readonly mended?: string } {
	if (!verdict || !("block" in verdict)) return {};
	if (guardMode(guard) !== "redirect") {
		const refusal = refusalUnder(guard, verdict, title, subject);
		return refusal === undefined ? {} : { refusal };
	}
	const mended = mend();
	if (mended === undefined) {
		const refusal = refusalUnder(guard, verdict, title, subject);
		return refusal === undefined ? {} : { refusal };
	}
	reportGuard({ guard, kind: "fixed", title, body: mended });
	return { mended };
}

/** A refusal of what can't be brought back, and how it ends in each mode. */
export interface KeptRefusal {
	/** What was refused, for the report. */
	readonly title: string;
	readonly reason: string;
	/** Its last line under redirect: what the refusal gives. */
	readonly gives: string;
	/** Its last line under block: the way past it. */
	readonly blocked: string;
}

/** A call with a step before it that keeps a copy of what it loses. */
export interface KeptCall {
	readonly call: string;
	/** What the person is shown of it. */
	readonly title: string;
	readonly body: string;
}

/**
 * A gate's verdict under the named guard's mode, for a guard over
 * what can't be brought back, which can keep a copy first for some
 * calls: `keep` answers the call with the step that keeps one before
 * it, or nothing where it can't.
 *
 * - redirect: the call that keeps a copy goes in the call's place, the
 *   person shown it. One no copy can be kept for is refused every
 *   time, the refusal ending with what it gives: sent again it would
 *   lose the same work, so a repeat is no word to go ahead.
 * - block: the refusal every time, ending with the way past it.
 * - off: the refusal is reported to the person and the call goes ahead
 *   as written.
 */
export function keepUnder(
	guard: string,
	refused: KeptRefusal,
	keep: () => KeptCall | undefined,
): {
	readonly refusal?: { readonly block: true; readonly reason: string };
	readonly kept?: string;
} {
	const mode = guardMode(guard);
	if (mode === "off") {
		reportGuard({
			guard,
			kind: "waved",
			title: refused.title,
			body: refused.reason,
		});
		return {};
	}
	const kept = mode === "redirect" ? keep() : undefined;
	if (kept !== undefined) {
		reportGuard({ guard, kind: "fixed", title: kept.title, body: kept.body });
		return { kept: kept.call };
	}
	const last = mode === "redirect" ? refused.gives : refused.blocked;
	const reason = `${refused.reason}\n${last}`;
	countRefusal(guard, refused.title, reason);
	return { refusal: { block: true, reason } };
}

/**
 * A gate's verdict under the named guard's mode, for a guard whose
 * call is the person's to make and whose worth is what it tells the
 * session: it changes nothing and holds nothing.
 *
 * - redirect: the call goes. `say` reports what the guard saw and
 *   answers `line` for the tool's result; the caller calls it once
 *   every later check has let the call through, so a call another
 *   check refuses is never reported as one that ran.
 * - block: the refusal is returned as it is, every time.
 * - off: the refusal is reported to the person and the call goes ahead
 *   with nothing said.
 */
export function sayUnder<R extends GuardianResult>(
	guard: string,
	verdict: R,
	title: string,
	line: string,
	subject?: string,
): { readonly refusal?: R; readonly say?: () => string } {
	if (!verdict || !("block" in verdict)) return {};
	if (guardMode(guard) !== "redirect") {
		const refusal = refusalUnder(guard, verdict, title, subject);
		return refusal === undefined ? {} : { refusal };
	}
	return {
		say: () => {
			reportGuard({ guard, kind: "said", title, body: line });
			return line;
		},
	};
}

/**
 * Whether an approval should ask a person. A blocking guard asks. Any
 * other puts what it would have shown in the transcript and lets the
 * action go: the agent wrote what the panel shows, so there is nothing
 * in it for the agent to learn, and the content gates that could refuse
 * it have their own guards. The body is a thunk so a guard that will
 * ask never pays to render it twice.
 */
export function asksUnder(
	guard: string,
	title: string,
	body?: () => string,
): boolean {
	if (guardMode(guard) === "block") return true;
	const markdown = body?.();
	reportGuard({
		guard,
		kind: "shown",
		title,
		...(markdown ? { body: markdown } : {}),
	});
	return false;
}

/**
 * What an approval gate should do.
 *
 * - ask: show the panel through `asked`, which takes it back and
 *   refuses the call when nobody answers it, keeping it nowhere, or
 *   holds it when the person goes away meanwhile (see `unanswered.ts`).
 * - go: approve without asking.
 * - held: the person is away, so refuse with the reason, which says
 *   the call is held for their return and what happens then. In a
 *   session started with no person nothing is held, since nobody
 *   returns to it: the reason says so, to take no other way round,
 *   and who to tell.
 */
export type Approval =
	| { readonly kind: "ask"; readonly asked: AskInTime }
	| { readonly kind: "go" }
	| {
			readonly kind: "held";
			readonly reason: string;
			/**
			 * Refused for want of any person, and kept for no return: a
			 * gate that lets a session with no screen through, as a
			 * commit's does, lets this through there too.
			 */
			readonly nobody?: true;
	  };

const GO: Approval = { kind: "go" };

/**
 * Why a write that waits on the person's yes was not made: nobody is at
 * the session to give it. A gate with no screen, in a subagent, print or
 * RPC mode, or a host running pi with no terminal, once approved every
 * Slack message and email it was handed (OSPHT4 [70f3e526], 9 November),
 * against the rule that nothing is sent without the person saying so. It
 * refuses instead, unless its guard was turned off, which is the person
 * saying so ahead of time.
 */
export function unattendedRefusal(what: string): string {
	return `Not done: ${what} waits on the person's yes, and no one is at this session to give it, since it has no screen. It is refused so that nothing is done in the person's name by a run nobody is watching. Hand what you would have sent to the session's person, or to your orchestrator, for them to send.`;
}

/**
 * What an approval gate should do under its guard's mode and the
 * person's presence. Off and redirect behave as `asksUnder` does. A
 * blocking guard asks when the person is here; while they are away it
 * holds the call instead, so nothing waits on them. Nothing is ever
 * approved on the strength of a hold: once the person is back, a call
 * made again asks like any other.
 *
 * The body is a thunk for the same reason as in `asksUnder`.
 */
export function approvalUnder(
	guard: string,
	title: string,
	body?: () => string,
): Approval {
	if (!asksUnder(guard, title, body)) return GO;
	if (noPersonHere()) {
		return { kind: "held", reason: noPersonGate(title), nobody: true };
	}
	if (!isAway()) {
		return {
			kind: "ask",
			asked: askInTime({
				guard,
				title,
				...(body ? { body } : {}),
				heldAway: () => (isAway() ? heldAway(guard, title, body) : undefined),
			}),
		};
	}
	return { kind: "held", reason: heldAway(guard, title, body) };
}

/**
 * A gate that names no guard asks whenever the person is here, and its
 * panel is taken back unanswered as a guard's is. While they are away
 * it is refused without a panel and kept nowhere, since only a guard
 * holds a call for their return.
 */
export function askedUnguarded(title: string): AskInTime {
	return askInTime({ title, heldAway: () => undefined });
}

/** Keep a call for the person's return, answering what the model is told. */
function heldAway(
	guard: string,
	title: string,
	body: (() => string) | undefined,
): string {
	const markdown = body?.();
	const held = hold({
		guard,
		title,
		...(markdown !== undefined ? { body: markdown } : {}),
	});
	reportGuard({
		guard,
		kind: "held",
		title: `#${held.id} ${title}`,
		...(markdown ? { body: markdown } : {}),
	});
	return heldReason(held.id, guard, title);
}

/**
 * What the model is told when its call is held, on a room as at a
 * desk: the hold is said as a want in the session's own presence,
 * which reaches the person's launcher from either.
 */
function heldReason(id: number, guard: string, title: string): string {
	return [
		`Held as #${id} (${titleSaid(title)}): the user is away, and the ${guard} guard needs them to approve this. It is held, so that the rest of the work carries on instead of waiting on a panel nobody is at. Nothing was sent.`,
		"Carry on with work that does not depend on it, and do not try another way round the gate.",
		"When they are back they will see it listed; if it is still wanted then, make the call again and they will be asked.",
		`If it stops being wanted, take it back with the away tool (withdraw: ${id}), so it waits on them no longer.`,
	].join(" ");
}

/** Plain text fenced as markdown, so a report shows it verbatim. */
export function fenced(text: string): string {
	return `\`\`\`text\n${text.trimEnd()}\n\`\`\``;
}
