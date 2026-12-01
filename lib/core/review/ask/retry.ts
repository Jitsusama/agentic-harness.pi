/**
 * Asking one reviewer of a round again, and what its answer does there.
 *
 * Apart from the run record because it changes for its own reasons: who
 * may be retried and under which settings, against which head, and how
 * a late answer or failure settles a round already on disk. The record
 * itself only says what was asked and what came back.
 */

import {
	type AskRun,
	askedOf,
	type ParticipantOutcome,
	type TreeRead,
} from "./run.ts";

/**
 * A retried outcome, carrying what the attempt it replaces cost.
 *
 * The findings are replaced, because the new attempt supersedes the
 * old one and the round should not show both. The money is not: it
 * was spent, and the reviewer being asked twice is precisely why the
 * round cost what it did. Replacing the usage as well made the total
 * fall after money had gone out, so the rounds with retries in them,
 * which are the expensive ones, were the ones that under-reported.
 */
function billedWith(
	outcome: ParticipantOutcome,
	replaced: ParticipantOutcome,
): ParticipantOutcome {
	const before = replaced.usage;
	if (before === undefined) return outcome;
	const tokens = sum(outcome.usage?.tokens, before.tokens);
	const cost = sum(outcome.usage?.cost, before.cost);
	if (tokens === undefined && cost === undefined) return outcome;
	return {
		...outcome,
		usage: {
			...(tokens === undefined ? {} : { tokens }),
			...(cost === undefined ? {} : { cost }),
		},
	};
}

/** Two numbers added, where absent still means not told. */
function sum(
	one: number | undefined,
	two: number | undefined,
): number | undefined {
	if (one === undefined) return two;
	return two === undefined ? one : one + two;
}

/**
 * Why a retry may not be given new settings, if it may not.
 *
 * A retry re-asks one participant and substitutes the answer into a
 * round that already recorded who it asked and what each was set to.
 * Asking on a different model puts one participant's answer into a run
 * whose ledger names another, and the identity ledger cannot catch it,
 * because the substitution keeps the held run's participants: nothing
 * ever claims the new configuration.
 *
 * The clocks are the exception, and they are the reason somebody is
 * retrying at all. How long a reviewer was allowed does not change
 * what its findings mean, the ledger does not record it against the
 * participant, and a reviewer stopped by a wall is refused the retry
 * outright unless that wall moves. Refusing the one setting that makes
 * the retry worth running would leave editing a committed file as the
 * only road.
 *
 * A predicate rather than a branch inside the tool, so the rule can be
 * read and tested without a round on disk to retry.
 */
export function retryCannotResettle(
	who: Record<string, object> | undefined,
	run: { id: string },
	participantId: string,
): string | undefined {
	if (who === undefined) return undefined;
	const resettles = Object.values(who).flatMap((over) =>
		Object.keys(over).filter((key) => !CLOCKS.has(key)),
	);
	if (resettles.length === 0) return undefined;
	return (
		`A retry re-asks "${participantId}" as round ${run.id} asked it, so ` +
		"it cannot take new settings: its answer is substituted into that " +
		"round, whose ledger records what it originally asked under. " +
		`${resettles.map((key) => `"${key}"`).join(", ")} would change that. ` +
		"Run a fresh council with who, or release the id and ask again. The " +
		"clocks are the exception and may be raised here, since how long a " +
		"reviewer was allowed does not change what it found."
	);
}

/**
 * Why a retry may not run against the change as it stands now, if it
 * may not.
 *
 * A retry reads the change's head as it is now, and substitutes its
 * answer into a round whose ledger says what its reviewers read. When
 * the change has moved since, the round would claim a commit the
 * retried reviewer never saw, or one the others never saw, and a gate
 * counting the round's read would count it for both. A round that
 * recorded nothing it read, from before rounds kept one, claims no
 * commit and is left to retry as it always did, as is a change whose
 * head could not be told, which cannot be said to have moved.
 *
 * A predicate rather than a branch inside the tool, so the rule can be
 * read and tested without a round on disk to retry.
 */
export function retryHeadMoved(
	run: Pick<AskRun, "id" | "witness" | "witnesses">,
	head: string | undefined,
): string | undefined {
	if (head === undefined) return undefined;
	const read = [
		...(run.witness === undefined ? [] : [run.witness]),
		// A torn ledger's witnesses may not be a list; they read nothing.
		...(Array.isArray(run.witnesses) ? run.witnesses : []),
	];
	if (read.length === 0 || read.includes(head)) return undefined;
	return (
		`The change's head moved from ${read.join(", ")} to ${head} since ` +
		`round ${run.id} was asked, so a retry would read a commit that ` +
		"round's reviewers never saw and record it as theirs. Ask a fresh " +
		"council of the change as it stands."
	);
}

/** The settings a retry may take, being the ones that change no meaning. */
const CLOCKS: ReadonlySet<string> = new Set([
	"backstopMs",
	"idleMs",
	"answerMs",
]);

/**
 * Replace one participant's outcome, returning a new run.
 *
 * This is what a retry does. The outcome keeps its position, since
 * a retry that moved a reviewer to the end would reorder every
 * report of the run for no reason a reader could see, and a
 * participant who had no outcome yet gets one appended.
 *
 * Substituting for somebody outside the roster throws rather than
 * refusing softly: it would make the run claim it asked somebody it
 * never did, and no caller has a sensible way to carry on from
 * that.
 *
 * What this attempt read is required rather than optional, since
 * omitting it means "the same tree the round had", which is the most
 * optimistic reading available and the wrong default for the case
 * that matters: a retry that fell back leaves the round less faithful
 * than it was. Pass an empty record to say there is nothing to add.
 */
export function substituteOutcome(
	run: AskRun,
	outcome: ParticipantOutcome,
	read: TreeRead,
): AskRun {
	if (askedOf(run, outcome.participantId) === undefined) {
		throw new Error(
			`This run never asked "${outcome.participantId}", so there is no outcome of theirs to replace. It asked ${run.participants.map((p) => p.id).join(", ")}.`,
		);
	}

	const at = run.outcomes.findIndex(
		(o) => o.participantId === outcome.participantId,
	);
	// A failure never stands over an answer. Two retries of one reviewer
	// into the same round land in either order, and the last to land
	// used to win, so a failed one erased the sibling's findings (the
	// #2464 council's F8 and F18). The answer stays, and the failed
	// attempt only adds to its bill; what that attempt read changes
	// nothing, since nothing it read is kept.
	const standing = run.outcomes[at];
	if (
		standing !== undefined &&
		standing.failure === undefined &&
		outcome.failure !== undefined
	) {
		return {
			...run,
			outcomes: run.outcomes.map((held, index) =>
				index === at ? billedWith(held, outcome) : held,
			),
		};
	}
	const outcomes =
		at === -1
			? [...run.outcomes, outcome]
			: run.outcomes.map((held, index) =>
					index === at ? billedWith(outcome, held) : held,
				);

	// Filling the last gap in an interrupted round settles it.
	//
	// Without this the flag is one-way and the recovery it points at
	// dead-ends: a session dies holding a council, every participant is
	// asked again, and the completed round still reports itself as
	// never settled forever. An alarm nobody can answer stops being
	// read, which costs the one case it was raised for.
	const waiting = run.participants.some(
		(asked) => !outcomes.some((held) => held.participantId === asked.id),
	);
	// A retry that fell back to the caller's checkout makes the round
	// less faithful than it was, and the run is the only place that can
	// say so. Told rather than inferred, since only the caller knows
	// which tree this attempt got, and one-way: a retry that happened
	// to be pinned does not clear a caveat earned by the reviewers
	// already in the round.
	const fell = read?.unpinned === undefined ? {} : { unpinned: read.unpinned };
	const based = baseAfterRetry(run, read, fell.unpinned);
	// A round closed unfinished whose every reviewer has now answered by
	// retries is a council that reported, so it stops saying closed:
	// every gate passes over a closed round, merge-net's among them, and a
	// round stopped after a reload and then retried counted for none of
	// them (Y2YBTS, 22 November). Only once no gap is left and none of
	// its outcomes failed, read from them all rather than this retry's,
	// so the order retries land in can't decide it: a stopped round holds
	// no outcomes, and one retry of several would else stand as the
	// council at its head.
	const answered =
		!waiting && outcomes.every((held) => held.failure === undefined);
	const held = answered ? unclosed(run) : run;
	const { open: _wasOpen, ...rest } = held;
	return waiting
		? { ...held, outcomes, ...fell, ...based }
		: { ...rest, outcomes, ...fell, ...based };
}

/**
 * What a retry's base adds to the round's record.
 *
 * A round recorded before ranges kept a base, or one opened before its
 * base resolved, takes the retry's, since merge-net counts a range
 * round's read only by its base. A retry that read from another base
 * than the round did leaves the round less faithful, said the way a
 * retry that fell back is, and one-way for the same reason.
 */
function baseAfterRetry(
	run: AskRun,
	read: TreeRead,
	fell: string | undefined,
): Pick<AskRun, "from" | "unpinned"> {
	if (read.from === undefined || read.from === run.from) return {};
	if (run.from === undefined) return { from: read.from };
	const moved = `A retry read from base ${read.from}, while the round read from ${run.from}, so its findings were formed against another range.`;
	const earlier = fell ?? run.unpinned;
	return { unpinned: earlier === undefined ? moved : `${earlier} ${moved}` };
}

/** `run` without its mark of being closed unfinished. */
function unclosed(run: AskRun): AskRun {
	const { closed: _wasClosed, ...rest } = run;
	return rest;
}
