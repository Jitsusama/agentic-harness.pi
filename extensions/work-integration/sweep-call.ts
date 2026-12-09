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

import { armedAct } from "../../lib/core/work/sweep-armed.ts";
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
 * How long a run asks and judges for, from its turn: the few minutes
 * above, or no bound of its own where a person started it by hand.
 * The minutes keep a run nobody asked for out of its person's way,
 * and a run he asked for is the work he is waiting on: on 9 December
 * a machine's runs each left 70 ended worktrees and 232 other folders
 * unjudged, ninety minutes apart, and a run by hand could take no
 * more than they did. Lifted, a run still ends inside the moment its
 * runner gives every run, stands down for a call or an armed act,
 * and pauses between trees and takes as any run does.
 */
export function sweepMoment(byHand: boolean): {
	asksWithinMs?: number;
	judgesWithinMs?: number;
} {
	if (byHand) return {};
	return {
		asksWithinMs: SWEEP_ASKS_WITHIN_MS,
		judgesWithinMs: SWEEP_JUDGES_WITHIN_MS,
	};
}

/** Whether this run was started by hand: a stub, as the runner reads it. */
export function runByHand(env: NodeJS.ProcessEnv): boolean {
	return (env.PI_SWEEP_BY_HAND ?? "") !== "";
}

/** What a run is held to, and what its runner says of that. */
export interface SweepMinutes {
	says?: string;
	bounds: {
		asksWithinMs?: number;
		judgesWithinMs?: number;
		othersFirstWithinMs: number;
	};
}

/** A run's minutes: a stub that lifts them for every run by hand. */
export function sweepMinutes(
	env: NodeJS.ProcessEnv,
	_callUnasked: boolean,
): SweepMinutes {
	return {
		bounds: { ...sweepMoment(runByHand(env)), othersFirstWithinMs: 60 * 1000 },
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
