/**
 * What one sweep did, in one line, for a runner with a journal.
 *
 * The sweep's log names every tree, and only a seat that can read it
 * knows what a run did. On 5 December the runner outside every host
 * ran for about 80 minutes at a time, and its unit's journal held
 * nothing of those runs. So a sweep that had its turn says one line
 * there: how it ended, how long its turn took and how long it waited
 * for it, what it took, kept and was refused, and the commonest reason
 * it kept a tree.
 *
 * A run its moment stopped leaves trees for the next, and says so
 * here: left out, a run cut short reads as one that finished, which
 * is what the line is asked. A wait is said beside the turn's own
 * time, since a runner that waited half an hour for the lock and stood
 * down otherwise says it took no time at all.
 *
 * A reason is another's words, git's or a provider's among them, so
 * it goes on the one line it is given and no longer than a journal's
 * line is read.
 */

import { count } from "../../ui/count.ts";
import type { SweepOutcome } from "./sweep.ts";

/** The most characters of a reason one line says. */
const REASON_CHARS = 160;

/** How one sweep went, beside what it did. */
export interface SweepRun {
	/** How it ended, in a word. */
	readonly end: string;
	/** How long its own turn took, the wait for it left out. */
	readonly ms: number;
	/** The commonest reason it kept a tree, and how many it kept for it. */
	readonly keptMostFor?: readonly [why: string, trees: number];
}

/** A reason on one line, cut where it runs long. */
function reason(text: string): string {
	const line = text.replace(/\s+/gu, " ").trim();
	const each = [...line];
	return each.length > REASON_CHARS
		? `${each.slice(0, REASON_CHARS).join("")}...`
		: line;
}

/** Whole seconds, as a journal's line says a time. */
function seconds(ms: number): string {
	return `${Math.round(ms / 1000)} s`;
}

/**
 * What a run its moment stopped, or one that stood down for an armed
 * act, left for the next; nothing for a run that did neither.
 */
function stopped(outcome: SweepOutcome): string[] {
	const left = [
		...(outcome.endedLeft === undefined
			? []
			: [count(outcome.endedLeft, "ended tree")]),
		...(outcome.othersLeft === undefined
			? []
			: [`${count(outcome.othersLeft, "folder")} of other providers' trees`]),
		...(outcome.idlePast ? ["its idle phase"] : []),
	];
	const leaving = left.length === 0 ? "" : `, leaving ${left.join(", ")}`;
	if (outcome.stoodDownFor !== undefined) {
		return [`stood down for ${reason(outcome.stoodDownFor)}${leaving}`];
	}
	return left.length === 0 ? [] : [`stopped judging at its moment${leaving}`];
}

/**
 * The trees a sweep left held though it saw no holder of them running,
 * since it couldn't say one had ended; nothing where there were none.
 */
function heldOnNoWord(outcome: SweepOutcome): string[] {
	return [
		...(outcome.heldUntold === undefined
			? []
			: [
					`left ${outcome.heldUntold} held whose holder only a sweep in the machine's first pid namespace can end`,
				]),
		...(outcome.heldUnseen === undefined
			? []
			: [
					`left ${outcome.heldUnseen} held whose holder it couldn't tell ended`,
				]),
	];
}

/** What a sweep that had its turn did: counts, or why it stood down. */
function did(outcome: SweepOutcome, run: SweepRun): string {
	if (outcome.skipped !== undefined) return reason(outcome.skipped);
	const idle =
		(outcome.idleLeft ?? 0) +
		(outcome.idleWorktreesLeft ?? 0) +
		(outcome.idleProvidedLeft ?? 0);
	const most = run.keptMostFor;
	return [
		`took ${count(outcome.taken.length, "tree")}`,
		`kept ${outcome.kept.length}${most === undefined ? "" : ` (${most[1]} because ${reason(most[0])})`}`,
		...(outcome.refused.length === 0
			? []
			: [`was refused ${outcome.refused.length}`]),
		...(idle === 0 ? [] : [`left ${idle} idle unjudged`]),
		...heldOnNoWord(outcome),
		...stopped(outcome),
	].join(", ");
}

/** One sweep in one line: how it ended, in how long, and what it did. */
export function sweepLine(outcome: SweepOutcome, run: SweepRun): string {
	const waited =
		outcome.waitedMs === undefined
			? ""
			: ` after waiting ${seconds(outcome.waitedMs)}`;
	return `${run.end} in ${seconds(run.ms)}${waited}: ${did(outcome, run)}`;
}
