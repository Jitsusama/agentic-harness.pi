/**
 * What every `review_ask` round shares before anybody is asked: what a
 * call passes, which ids mean which participants, the round's place in
 * this session's sequence, the change and its diff, each participant's
 * charter, and the findings an earlier round raised.
 *
 * Apart from the rounds in `ask-council.ts`, `ask-weigh.ts` and
 * `ask-stack.ts` because these change with what a round is asked about,
 * not with how any one kind of round runs.
 */

import {
	macRoundRoom,
	type RoundRoom,
} from "../../../lib/core/review/ask/mac-room.ts";
import {
	awaitCouncilStart,
	type CouncilStart,
	type RoomHeld,
	type StartClaim,
} from "../../../lib/core/review/ask/start-spacing.ts";
import {
	type AskRun,
	type ChangeRef,
	createFindingStore,
	createIdentityLedger,
	type DiffModel,
	type Finding,
	lensesFor,
	type Participant,
	type ParticipantOverride,
	type Roster,
	type RunStore,
	touchedBy,
} from "../../../lib/core/review/index.ts";
import { loadPackageConfig } from "../../../lib/internal/config/loader.ts";
import {
	type KeptBack,
	machineShort,
} from "../../../lib/internal/machine/room.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import { REVIEW_SLUG } from "../config.ts";
import {
	councilStartsPath,
	findingDir,
	personaDir,
	runArtifactDir,
	sessionKey,
} from "../engine.ts";
import { rangeProposal } from "../range.ts";
import { builtInPersonaDir, roundsNotHere } from "../roster.ts";
import {
	type ClaimedStart,
	claimRosterStart,
	keptForYoung,
	type RunningRound,
	rosterRoundsRunning,
} from "../round-running.ts";
import { roundToRead } from "../round-to-read.ts";
import type { ReadableTree } from "../work.ts";
import type { RoundAsks } from "./ask-roster.ts";
import {
	type Answer,
	type boundFor,
	refuse,
	say,
	type TargetParams,
} from "./shared.ts";

/** What the tool can be asked to do. */
type AskAction =
	| "council"
	| "start"
	| "stop"
	| "judge"
	| "critique"
	| "audit"
	| "stack"
	| "runs"
	| "roster"
	| "collect"
	| "retry"
	| "release";

/**
 * Which ids mean what, for as long as this module is loaded.
 *
 * A session's worth of rounds is the scope that matters: within one,
 * a reader comparing two findings by their reviewer id has to be able
 * to trust the comparison. Across sessions the ledger is rebuilt, and
 * the findings themselves still carry the run they came from.
 */
const ledger = createIdentityLedger();

/** What a call of `review_ask` passes. */
export interface AskParams extends TargetParams {
	action?: AskAction;
	intent?: string;
	participant?: string;
	run?: string;
	set?: string;
	/** Who asked for the round, when another session did, and by when. */
	owed?: { asker: string; question?: string; promised?: string };
	who?: Record<string, ParticipantOverride>;
}

/**
 * Free an id, so it can mean something else.
 *
 * The escape hatch the refusal names. It is deliberately explicit
 * rather than automatic: releasing one costs the ability to tell which
 * participant older findings came from, and that is a person's call
 * rather than a convenience the tool applies quietly.
 */
export function releaseIdentity(params: AskParams): Answer {
	if (params.participant === undefined) {
		return refuse(
			"Say which participant id to release. Releasing one lets it mean a different model, at the cost of its existing findings no longer identifying who raised them.",
		);
	}
	if (!ledger.release(params.participant)) {
		return say(
			`Nothing holds "${params.participant}", so it is already free to mean whatever the roster says.`,
			{ released: false },
		);
	}
	return say(
		`Released "${params.participant}". Findings already attributed to it keep that name, so they no longer say which participant raised them.`,
		{ released: true },
	);
}

/**
 * Hold every participant to what its id means, before asking any.
 *
 * Checked up front rather than per participant, so a round either runs
 * whole or refuses whole. Discovering the conflict after four of six
 * models had answered would leave a round nobody can read, and a bill
 * for it.
 */
export async function claimIdentities(
	change: ChangeRef,
	role: "reviewer" | "judge",
	participants: readonly Participant[],
): Promise<void> {
	const raised = await createFindingStore(findingDir()).list(change);
	for (const participant of participants) {
		const outcome = ledger.claim(role, participant, raised);
		if ("refusal" in outcome) throw new Error(outcome.refusal);
	}
}

/**
 * The next round's place among those this session has started.
 *
 * A run's id is its kind, the millisecond it started and this, and
 * each round here used to pass 1. Two rounds started in the same
 * millisecond, which a script starting several at once does, then had
 * one id: their reviewers shared one artifact directory and one lease
 * apiece, so some would not start and the rest wrote over each other.
 * Counted for the session, so a round's sequence is also how many this
 * session has started; two sessions in one millisecond stay possible
 * and are far rarer.
 */
let roundsStarted = 0;
export function nextSeq(): number {
	roundsStarted += 1;
	return roundsStarted;
}

/** The rounds that ask the whole roster at once. */
export type RosterRound = "council" | "stack" | "critique";

/**
 * The place a call took in the record of starts when it was asked,
 * before its snapshot and diff, and whom its round is owed to: carried
 * to its start, so the round keeps that place rather than taking
 * another.
 */
export type TakenPlace = Pick<
	StartClaim,
	"held" | "owed" | "onLate" | "onEnded"
>;

/**
 * Takes the start of a round that asks the whole roster at once (a
 * council, a stack or a critique), at once: it waits on no other
 * round, no spacing and no reading of the machine. The person ruled
 * the waiting out on 4 December, after a round sat five minutes on a
 * Mac's memory: rounds run side by side, and a machine that can't
 * carry them sends its reviewers to a room (`review.room`).
 *
 * Where the round's reviewers run here and the machine reads short of
 * memory or CPU as it starts, the answer says so, so the person can
 * tell why a machine slowed; nothing is held for it. A reading that
 * fails says nothing.
 *
 * Called last, once nothing else refuses the round. A judge, an audit
 * and a retry each ask one participant, and take no start.
 *
 * On a machine whose config says it runs no roster rounds (`notHere`),
 * a round whose reviewers would run here is stopped at once, saying
 * those words; one sent to a room starts.
 */
export async function awaitRosterStart(
	change: string,
	signal: AbortSignal | undefined,
	kind: RosterRound,
	room: RosterRoom = roundRoom(process.platform),
	place: TakenPlace = {},
	notHere: () => Promise<string | undefined> = configuredNotHere,
): Promise<CouncilStart> {
	if (room.away !== true) {
		const said = await notHere();
		if (said !== undefined) {
			return { cancelled: `This machine runs no review rounds: ${said}` };
		}
	}
	// Read before the start is claimed, so the round isn't counted in its
	// own reading.
	const short = await room.short().catch(() => undefined);
	const start = await awaitCouncilStart(
		councilStartsPath(),
		{ by: sessionKey(), change, kind, ...place },
		signal,
	);
	// Told only once the start is claimed, so telling can't hold it
	// unseen, and told still when the claim fails and the start goes back.
	const { tellEnded, ...held } = await claimed(start, change, room).catch(
		async (error: unknown) => {
			await start.tellEnded?.();
			throw error;
		},
	);
	await tellEnded?.();
	if (held.cancelled !== undefined) return held;
	return withSaid(held, [
		short === undefined ? undefined : startedShort(short),
		room.startedUnjudged(),
	]);
}

/**
 * What a round's answer says of a machine that read short as the round
 * started on it all the same.
 */
export function startedShort(short: RoomHeld): string {
	return `It started though this machine read short: ${short.said}. No round waits on that now; one whose reviewers should run elsewhere names a room in the review config.`;
}

/**
 * The start, claimed for its round until the round's folder comes, on
 * a machine whose reading counts its young rounds, so a start a minute
 * later reads it however long its reviewers take to be handed out. A
 * round sent to a room, or a start that was stopped, claims nothing; giving the start back drops the
 * claim with it, and naming the round's run ties the claim to its
 * folder. A claim that can't be written gives the start back and says
 * why, since a round started unclaimed would leave the next start's
 * reading without it.
 */
export async function claimed(
	start: CouncilStart,
	change: string,
	room: Pick<RosterRoom, "claimsStarts" | "away">,
	claim: (change: string) => Promise<ClaimedStart> = (asked) =>
		claimRosterStart(runArtifactDir(), asked),
): Promise<CouncilStart> {
	if (
		room.claimsStarts !== true ||
		room.away === true ||
		start.cancelled !== undefined
	) {
		return start;
	}
	let held: ClaimedStart;
	try {
		held = await claim(change);
	} catch (error) {
		await start.release?.();
		const why = error instanceof Error ? error.message : String(error);
		throw new Error(
			`The round couldn't claim its start on this machine, so it gave the start back: ${why}`,
		);
	}
	return {
		...start,
		release: async () => {
			await held.drop();
			await start.release?.();
		},
		named: held.named,
	};
}

/**
 * Names `start`'s claim for the run a round asks in, once whatever its
 * first ask: called before each reviewer is asked, so the claim is tied
 * to the run before its folder can come. A claim that can't be named
 * still ends five minutes after it was taken, so a failure here costs
 * the next start's reading a round counted twice, never the round.
 */
export function namesItsStart(
	start: Pick<CouncilStart, "named">,
): (runId: string) => Promise<void> {
	let named: string | undefined;
	return async (runId) => {
		if (start.named === undefined || named === runId) return;
		named = runId;
		try {
			await start.named(runId);
		} catch {
			// The claim ends by itself, as the doc above says.
		}
	};
}

/**
 * `ask`, naming `start`'s claim for the run it asks in before it asks,
 * as a round that waits on its reviewers asks each.
 */
export function askNamingItsStart<
	P,
	Q,
	C extends { readonly runId: string },
	R,
>(
	ask: (participant: P, prompt: Q, context: C) => Promise<R>,
	start: Pick<CouncilStart, "named">,
): (participant: P, prompt: Q, context: C) => Promise<R> {
	const name = namesItsStart(start);
	return async (participant, prompt, context) => {
		await name(context.runId);
		return await ask(participant, prompt, context);
	};
}

/**
 * The start's answer with what `said` adds of how it started, each a
 * sentence of its own, where any does.
 */
export function withSaid(
	start: CouncilStart,
	said: readonly (string | undefined)[],
): CouncilStart {
	const words = [start.said, ...said].filter(
		(each): each is string => each !== undefined && each !== "",
	);
	if (words.length === 0) return start;
	return { ...start, said: words.join(" ") };
}

/**
 * The reading a round's answer may name on `platform`, never one its
 * start waits on: a Mac reads the queue's rule for a Mac, since it
 * keeps no pressure file (`mac`); Linux reads its memory and CPU
 * pressure and available memory (`linux`), the last less what each
 * young round's reviewers will take, and so claims each start for its
 * round, for the next start's reading to count before its folder
 * comes.
 */
export function roundRoom(
	platform: NodeJS.Platform,
	mac: () => RoundRoom = macRoundRoom,
	running: () => Promise<readonly RunningRound[]> = roundsRunningHere,
	linux: (kept: KeptBack | undefined) => Promise<RoomHeld | undefined> = (
		kept,
	) => machineShort(undefined, kept),
): RosterRoom {
	if (platform === "darwin") {
		const room = mac();
		return {
			short: async () => {
				const short = await room.short();
				return short === undefined
					? undefined
					: { said: short, readings: [MAC_ROOM], passable: false };
			},
			startedUnjudged: () => room.startedUnjudged(),
		};
	}
	return {
		short: async () => linux(keptForYoung(await running())),
		claimsStarts: true,
		startedUnjudged: () => undefined,
	};
}

/**
 * The reading of a round whose reviewers run on a room: none of this
 * machine's, since its reviewers load and think there, so its answer
 * says nothing of this machine.
 */
export const ROOM_ROUND: RosterRoom = {
	short: async () => undefined,
	startedUnjudged: () => undefined,
	away: true,
};

/**
 * What a roster round reads of the machine it starts on, for its
 * answer to say.
 */
export interface RosterRoom extends Omit<RoundRoom, "short" | "freePercent"> {
	/** What the machine reads short of now, or nothing when it has room. */
	readonly short: () => Promise<RoomHeld | undefined>;
	/**
	 * Whether a start claims its round until the round's folder comes,
	 * since this machine's reading counts the rounds not yet settled.
	 */
	readonly claimsStarts?: boolean;
	/** Whether the round's reviewers run on another machine. */
	readonly away?: boolean;
}

/** The name of what a Mac reads short of. */
const MAC_ROOM = "the Mac's memory";

/** The roster rounds still running on this machine, newest first. */
function roundsRunningHere(): Promise<readonly RunningRound[]> {
	return rosterRoundsRunning(runArtifactDir());
}

/**
 * What this machine's config says to a round it runs no roster rounds
 * for, or undefined where it runs them or the config can't be read, so
 * an unreadable file never stops a round.
 */
async function configuredNotHere(): Promise<string | undefined> {
	const loaded = await loadPackageConfig();
	if (!loaded.ok) return undefined;
	const review = loaded.config.sections[REVIEW_SLUG];
	return roundsNotHere(isRecord(review) ? review.ask : undefined);
}

/**
 * Each participant's charter, from the operator's personas and the
 * repo's own agents together.
 *
 * The composition itself lives in `lenses.ts`, where it can be driven
 * against a directory. What stays here is the one decision this side
 * owns: where an operator's personas live, which is an environment
 * question and not a review one.
 */
export function chartersFor(
	roster: Roster,
	tree: ReadableTree,
	// The same word the roster was read under, so a round binds lenses
	// for the half it asks and no other. A judge-only round refusing
	// over a reviewer's missing lens is a refusal about somebody who was
	// never going to be asked.
	asks: RoundAsks,
	// What the change touches, or why that is not known. A lens the
	// change itself wrote is refused rather than obeyed: a charter is
	// the reviewer's standing instruction, and the tree it is read from
	// is the commit under review.
	touched: DiffModel | { unknown: string },
): Promise<Map<string, string>> {
	const judge = asks === "reviewers" ? undefined : roster.judge;
	// Yours first, so a charter you wrote under a built-in's name
	// replaces the one the package ships.
	const dirs = [personaDir(), builtInPersonaDir()];
	return lensesFor(
		{
			reviewers: asks === "judge" ? [] : roster.reviewers,
			...(judge === undefined ? {} : { judge }),
		},
		dirs,
		"unknown" in touched ? touched : touchedBy(touched),
		tree,
	);
}

/**
 * The change and its diff, which every round needs. A local range has no
 * proposal of its own to read, so its commits stand in for one.
 */
export async function material(bound: Awaited<ReturnType<typeof boundFor>>) {
	const [hosted, diff] = await Promise.all([
		bound.proposal(),
		bound.diffModel(),
	]);
	const proposal = hosted ?? (await rangeProposal(bound));
	if (!proposal) {
		throw new Error(
			"This provider cannot read the change itself, so there is nothing to put to a reviewer.",
		);
	}
	return { proposal, diff };
}

/**
 * What the council a judge consolidated raised, for that judge being
 * asked again: the one it recorded, or the latest for a judge recorded
 * before it said.
 *
 * A retried judge has to see the same material it saw the first time,
 * or it is answering a different question and its substituted outcome
 * would not be comparable to the one it replaced.
 */
export async function councilFindingsBehind(
	change: ChangeRef,
	store: RunStore,
	basis: string | undefined,
): Promise<Finding[]> {
	const chosen = await roundToRead(store, change, "council", basis);
	return "run" in chosen ? await findingsOf(change, chosen.run) : [];
}

/** The findings one round raised, in the order it raised them. */
export async function findingsOf(
	change: ChangeRef,
	run: AskRun,
): Promise<Finding[]> {
	const all = await createFindingStore(findingDir()).list(change);
	const wanted = new Set(run.outcomes.flatMap((o) => o.findingIds));
	return all.filter((finding) => wanted.has(finding.id));
}

/** Findings as a judge reads them, attribution and all. */
export function renderFindings(findings: Finding[]): string {
	return findings
		.map((finding) => {
			const who =
				finding.origin.kind === "hand" ? "hand" : finding.origin.reviewerId;
			const where =
				finding.anchor.subject === "change"
					? "the change as a whole"
					: finding.anchor.subject === "file"
						? finding.anchor.path
						: `${finding.anchor.path}:${finding.anchor.line}`;
			return [
				`[F${finding.id}] ${who} · ${finding.label} · ${where}`,
				finding.subject,
				finding.discussion,
			].join("\n");
		})
		.join("\n\n");
}
