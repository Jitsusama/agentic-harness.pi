/**
 * What every sweep's runner gives it so it stays out of its person's
 * way: a watch for a call on this machine, and a few minutes a run.
 *
 * On 8 December a sweep read 53.8 GB off a laptop's disk in 33 minutes,
 * through its person's fourth call and into the fifth, and a session's
 * own hourly sweep walked 564 trees for twenty minutes and held a
 * switch off its quiet read. Each had looked at the machine once,
 * before it began, and neither had a bound counted from its turn. So a
 * run asks of the call before it begins and every few seconds while it
 * runs, and asks and judges for minutes, not for as long as there are
 * trees: the next run goes on from what is left.
 */

import { armedAct, looksForArmed } from "../../lib/core/work/sweep-armed.ts";
import { aloneInCgroup } from "../../lib/core/work/sweep-tally.ts";
import { askCall, type CallTrouble } from "../../lib/internal/calls/probe.ts";
import { type CallWatch, watchCall } from "../../lib/internal/calls/watch.ts";

/** What a sweep stands down for while its person is on a call. */
export const ON_A_CALL = "a call the person is on";

/**
 * How long a run asks ended trees their status, counted while it asks
 * and not while it judges. The trees asked by then are still judged
 * and taken.
 */
export const SWEEP_ASKS_WITHIN_MS = 2 * 60 * 1000;

/**
 * How long a run judges and takes, from when its turn came. A take or
 * a provider's call begun by then still runs to its end.
 */
export const SWEEP_JUDGES_WITHIN_MS = 5 * 60 * 1000;

/**
 * How long a run judges the other providers' ended trees, World's dev
 * trees chief among them, before its idle phase, judging the rest after
 * it. Judged only after it, they got none of a run's 80 minutes once
 * the ended worktrees and the idle phase had spent them: the runs ending
 * 02:15, 05:15 and 08:15 on 1 December left 666, 489 and 688 unjudged,
 * while 1,962 cut records had every owner gone. A minute of a run's
 * five, where it was twenty of its eighty.
 */
const SWEEP_OTHERS_FIRST_MS = 60 * 1000;

/**
 * That share in a run by hand that judges past its minutes: twenty of
 * its eighty again. A minute of them would be the share that left
 * those hundreds unjudged on 1 December, in the one run a person
 * starts to take them.
 */
const BY_HAND_OTHERS_FIRST_MS = 20 * 60 * 1000;

/** The setting whoever starts the sweep's runner by hand gives it. */
const BY_HAND = "PI_SWEEP_BY_HAND";

/**
 * Whether this run was started by hand: the setting holds anything but
 * nothing or `0`. Such a run says nothing of starting here, since that
 * word stands sessions down for a week, on a machine with no timer
 * too; it rests after no sweep, and may judge past a run's minutes
 * ({@link sweepMinutes}).
 */
export function runByHand(env: NodeJS.ProcessEnv): boolean {
	const set = env[BY_HAND] ?? "";
	return set !== "" && set !== "0";
}

/** Why a run by hand says nothing of its reads, said once as it starts. */
const READS_UNCOUNTED =
	"counts no reads by step: its cgroup holds other programs or cgroups, whose reads would be laid on its steps; a unit of its own gives the count";

/**
 * Whether this run counts where its reads went, by what its cgroup
 * says it read, as a sweep is asked it: the runner as its timer starts
 * it, whose cgroup is its unit's, and a run by hand only where its
 * cgroup holds it alone (`alone`). A unit may start the runner by hand
 * to take a backlog, and its cgroup is as much the run's own; a
 * shell's holds whatever else the login runs, and would lay those
 * reads on the sweep's steps. A run by hand that counts is asked
 * again at its end, since a cgroup alone at the start may fill in the
 * hour after; one that doesn't count is `told` why, since a night's
 * journal that says nothing of its reads says nothing of the cause.
 */
export function readsAsked(
	env: NodeJS.ProcessEnv,
	{
		alone = aloneInCgroup,
		told,
	}: { alone?: () => boolean; told?: (why: string) => void } = {},
): { readsTallied: boolean; readsStillOwn?: () => boolean } {
	if (!runByHand(env)) return { readsTallied: true };
	if (alone()) return { readsTallied: true, readsStillOwn: alone };
	told?.(READS_UNCOUNTED);
	return { readsTallied: false };
}

/** What a run is held to, and what its runner says of that. */
export interface SweepMinutes {
	/** What a run by hand tells its journal of its minutes. */
	says?: string;
	bounds: {
		asksWithinMs?: number;
		judgesWithinMs?: number;
		othersFirstWithinMs: number;
	};
}

/**
 * How long a run asks and judges for, from its turn: the few minutes
 * above, or no bound of its own where a person started it by hand.
 * The minutes keep a run nobody asked for out of its person's way,
 * and a run he asked for is the work he is waiting on: on 9 December
 * a machine's runs each left 70 ended worktrees and 232 other folders
 * unjudged, ninety minutes apart, and a run by hand could take no
 * more than they did. Lifted, a run still ends its judging at the
 * moment its runner gives every run, stands down for a call or an
 * armed act, pauses between trees and takes as any run does, and
 * keeps its runner's bounds on the idle phase.
 *
 * A run by hand keeps the minutes where it can't stand down: where
 * `callUnasked` says its first look for a call got no answer, or where
 * it has no place to look for an armed act. Both fail open, and the
 * minutes were then all that ended a run: without them it would read
 * through a call for most of an hour, as the run of 8 December did.
 */
export function sweepMinutes(
	env: NodeJS.ProcessEnv,
	callUnasked: boolean,
): SweepMinutes {
	const held = {
		asksWithinMs: SWEEP_ASKS_WITHIN_MS,
		judgesWithinMs: SWEEP_JUDGES_WITHIN_MS,
		othersFirstWithinMs: SWEEP_OTHERS_FIRST_MS,
	};
	if (!runByHand(env)) return { bounds: held };
	const minutes = SWEEP_JUDGES_WITHIN_MS / 60_000;
	let blind: string | undefined;
	if (callUnasked) blind = "it can't ask whether the person is on a call";
	else if (!looksForArmed(env)) {
		blind = "it has no place to look for an armed act";
	}
	if (blind !== undefined) {
		return {
			says: `it keeps a run's ${minutes} minutes, though run by hand: ${blind}`,
			bounds: held,
		};
	}
	return {
		says: `it judges past a run's ${minutes} minutes, as a person asked for it`,
		bounds: { othersFirstWithinMs: BY_HAND_OTHERS_FIRST_MS },
	};
}

/** How long `a-call-is-on` may take to say before it counts as unknown. */
const CALL_ASK_MS = 5_000;

/**
 * A watch for a call on this machine, as its queue asks it: `--here`,
 * since a sweep here hurts only a call here. `cannotAsk` hears, on
 * each ask that meets it, why no answer came: the program can't be
 * asked at all, or it gave none in its time. A run with no answer
 * sweeps as though no call were on, so each is one its runner says.
 */
export function sweepCallWatch(
	cannotAsk?: (trouble: CallTrouble) => void,
): CallWatch {
	return watchCall(async () => {
		let told = false;
		const onCall = await askCall({
			args: ["--here"],
			timeoutMs: CALL_ASK_MS,
			cannotAsk: (trouble) => {
				told = true;
				cannotAsk?.(trouble);
			},
		});
		if (onCall === undefined && !told) {
			cannotAsk?.({
				kind: "broken",
				why: `a-call-is-on didn't say within ${CALL_ASK_MS / 1000} s`,
			});
		}
		return onCall;
	});
}

/**
 * Why a sweep should read and take nothing more now: the act the
 * machine has armed, else the call `calls` last saw.
 */
export function standsDownNow(
	calls: CallWatch,
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	return armedAct(env, Date.now()) ?? (calls.on() ? ON_A_CALL : undefined);
}
