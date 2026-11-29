/**
 * The order walks of World's objects wait in among themselves. It
 * changes with what World's push gate and its callers need first,
 * rather than with the rules of who gets a turn (next-turn.ts).
 */

import type { Job } from "./job.ts";
import { pushClassOfJob } from "./push-class.ts";

/** Where a push, a fetch of main or a branch's own walk stands in its class. */
const LEADS = 0;

/** Where any other walk stands in its class, behind those that lead. */
const FOLLOWS = 1;

/** Where a walk waiting past {@link CLASS_HOLDS_FOR_MS} stands: first. */
const AGED = 0;

/** Where a walk that has not waited that long stands, behind those. */
const FRESH = 1;

/**
 * How long a walk waits by the class its caller gave World's push gate
 * before it goes ahead of every walk that has waited less, whatever it
 * was given and whatever it walks, so a stream of sooner classes, or of
 * pushes and fetches of main of its own class, can't hold it with no
 * end, as class-1 fetches of other branches could hold a push given no
 * class. None of the queue's bounds
 * fits: each says how long something runs or is held, not how long a
 * class may be passed. Fetches of main from 4 to 5 November ran a median
 * 108 s, and nine in ten under 11 minutes, so 20 minutes leaves the
 * sooner walks already waiting room to take their turns, and is a third
 * of the 61 minutes a push of Joel's waited on 5 November.
 */
export const CLASS_HOLDS_FOR_MS = 20 * 60_000;

/**
 * The line, with its walks of World's objects reordered among the
 * places walks hold. First those that have waited past
 * {@link CLASS_HOLDS_FOR_MS} at `now`, by the class their caller gave
 * World's push gate, 0 first (see push-class.ts), less one for each
 * further {@link CLASS_HOLDS_FOR_MS} a walk has waited, so aged walks
 * keep their classes' order and none waits without end: ranking them
 * by class alone would let a stream of aged class-0 walks hold an aged
 * class-2 walk as long as it ran, as on 5 November. Aged walks of one
 * rank keep the line's order, its awaited sessions and first quests
 * among them. A walk's wait counts from when it asked, so time it was
 * held on a call or on memory (next-turn.ts's holders) lifts it too:
 * after a long stall the lift decides most of the order, and a class-2
 * fetch asked when a two-hour call began (2 - 5 = -3) goes ahead of an
 * awaited session's class-0 push asked 45 minutes before it ended
 * (0 - 1 = -1). That is the order of recovery, not a walk held without
 * end, and review fetches run seconds. Then the
 * rest by that class, and within a class pushes, fetches of
 * main and a branch's own rebases, cherry-picks, reverts, merges and
 * sparse-checkouts first, then the rest, as fetches of other people's
 * branches, each group in the order it had.
 * Other work keeps its order among itself. The n-th walk placed takes
 * the n-th place walks held, or its own if that was sooner, and lands
 * ahead of all other work behind that place, once the walks placed
 * before it have. So a walk put back lands behind other work that was
 * behind it only where a walk placed ahead of it, asked after that
 * work, goes first: with a class-1 walk, other work, then two class-0
 * walks, the second class-0 walk and the class-1 walk both land behind
 * the other work. No order would do better there: class order puts the
 * class-1 walk last, and keeping it ahead of the other work would put
 * that work behind both class-0 walks asked after it, which a stream of
 * sooner walks could keep doing until the class ages.
 * On 5 November a push of Joel's waited 61
 * minutes behind review fetches of single branches (80ECO2), and at
 * 17:24 on 27 November a class-0 fetch waited 2052 s behind class-1
 * walks.
 */
export function walksLeadingFirst(line: readonly Job[], now: number): Job[] {
	const placed = line.map((job, at) => ({ job, at }));
	const isWalk = ({ job }: { job: Job }) => job.kind === "world-walk";
	const waited = (job: Job) => now - Date.parse(job.since);
	const age = (job: Job) => (waited(job) > CLASS_HOLDS_FOR_MS ? AGED : FRESH);
	const leads = (job: Job) =>
		job.walk !== undefined && job.walk !== "other" ? LEADS : FOLLOWS;
	// An aged walk's class, less one for each further hold it has waited;
	// a fresh walk's class, then whether it leads. A sort keeps the order
	// the line came in among equals (next-turn.ts's `waitingInOrder`).
	const rank = (job: Job) =>
		age(job) === AGED
			? pushClassOfJob(job) - Math.floor(waited(job) / CLASS_HOLDS_FOR_MS - 1)
			: pushClassOfJob(job);
	const after = (one: Job, other: Job) =>
		age(one) === AGED ? 0 : leads(one) - leads(other);
	const walks = placed
		.filter(isWalk)
		.sort(
			(one, other) =>
				age(one.job) - age(other.job) ||
				rank(one.job) - rank(other.job) ||
				after(one.job, other.job),
		);
	// The places walks held, soonest first: the n-th walk placed takes the
	// n-th of them unless its own was sooner.
	const places = walks.map(({ at }) => at).sort((one, other) => one - other);
	const others = placed.filter((one) => !isWalk(one));
	const reordered: Job[] = [];
	let walk = 0;
	let other = 0;
	for (;;) {
		const nextWalk = walks[walk];
		const nextOther = others[other];
		if (nextWalk === undefined || nextOther === undefined) break;
		const due = Math.min(places[walk] ?? nextWalk.at, nextWalk.at);
		if (due < nextOther.at) {
			reordered.push(nextWalk.job);
			walk += 1;
		} else {
			reordered.push(nextOther.job);
			other += 1;
		}
	}
	for (const { job } of [...walks.slice(walk), ...others.slice(other)]) {
		reordered.push(job);
	}
	return reordered;
}
