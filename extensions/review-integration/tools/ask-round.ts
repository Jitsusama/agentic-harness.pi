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

import { existsSync } from "node:fs";
import { totalmem } from "node:os";
import { join } from "node:path";
import {
	macRoundRoom,
	type RoundRoom,
} from "../../../lib/core/review/ask/mac-room.ts";
import {
	awaitCouncilStart,
	COUNCIL_START_SPACING_MS,
	type CouncilStart,
	FEWEST_SPACING_MS,
	newestRosterStartIn,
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
	machineQuiet,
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
import {
	builtInPersonaDir,
	type MacLimits,
	macLimits,
	roundsNotHere,
	startSpacingMs,
} from "../roster.ts";
import {
	type ClaimedStart,
	claimRosterStart,
	keptForYoung,
	macQuiet,
	type RunningRound,
	rosterRoundsRunning,
	roundsHeld,
	roundTakesPercent,
} from "../round-running.ts";
import { roundToRead } from "../round-to-read.ts";
import type { ReadableTree } from "../work.ts";
import { isWorldWork, urgentMarks } from "./ask-line.ts";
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

/** The rounds that ask the whole roster at once, each waiting its own turn. */
export type RosterRound = "council" | "stack" | "critique";

/**
 * The place a call took in the start line when it was asked, before
 * its snapshot and diff, and whom its round is owed to: carried to the
 * wait, so the round keeps that place rather than joining at the back.
 */
export type TakenPlace = Pick<
	StartClaim,
	"held" | "owed" | "onLate" | "onEnded"
> & {
	/**
	 * Told the place a wait after the first holds, as after a room
	 * dropped, so a start that fails after it is judged by that place.
	 */
	readonly moved?: (held: NonNullable<StartClaim["held"]>) => void;
};

/**
 * Takes the machine's next start for a round that asks the whole
 * roster at once (a council, a stack or a critique) and waits for it,
 * answering what the round should say about the wait, or why it was
 * stopped while it waited.
 *
 * Called last, once nothing else refuses the round, so only a round
 * about to start its reviewers holds the slot. A judge, an audit and a
 * retry each ask one participant, so they start whenever they are asked.
 *
 * On a machine whose config says it runs no roster rounds (`notHere`),
 * a round whose reviewers would run here is stopped at once, saying
 * those words, rather than joining a line that may never move; one sent
 * to a room still waits its place.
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
	// A round a session on an older install started never joined the
	// line, but its reviewers' folder says when it began, read again at
	// each look since such rounds start while this one waits.
	const runs = join(runArtifactDir(), "runs");
	const line = councilStartsPath();
	const spacing = spacingAtLeast(
		spacingKeptAcrossFailedReads(configuredSpacing),
		room.spacingMs,
	);
	const start = await awaitCouncilStart(
		line,
		{
			by: sessionKey(),
			change,
			kind,
			leads: await isWorldWork(change),
			...place,
			...(room.away === true ? { away: true } : {}),
			urgent: () => urgentMarks(line),
			startedElsewhere: () => newestRosterStartIn(runs),
			room: () => room.short(),
			...(room.quiet === undefined ? {} : { quiet: room.quiet }),
			// Read at each look, so a spacing set while rounds wait reaches
			// them; never under the room's own, which a config can't narrow.
			spacing,
		},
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
	return withUnjudged(held, room.startedUnjudged());
}

/**
 * The start, claimed for its round until the round's folder comes, on
 * a machine whose room counts its young rounds, so a start a minute
 * later counts it however long its reviewers take to be handed out. A
 * round sent to a room, or a start that was stopped, claims nothing; giving the start back drops the
 * claim with it, and naming the round's run ties the claim to its
 * folder. A claim that can't be written gives the start back and says
 * why, since a round started unclaimed would let the next start pass
 * beside it unseen.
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
 * still ends five minutes after it was taken, so a failure
 * here costs the next start a wait, never the round.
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
 * The start's answer, saying too that the round started though its
 * room couldn't be judged, when `unjudged` says it did.
 */
export function withUnjudged(
	start: CouncilStart,
	unjudged: string | undefined,
): CouncilStart {
	if (unjudged === undefined) return start;
	return {
		...start,
		waited: [start.waited, unjudged].filter(Boolean).join(" "),
	};
}

/**
 * A spacing reader that never answers under `floor`, where one is
 * given: a config may widen a machine's own spacing, never narrow it.
 */
export function spacingAtLeast(
	read: () => Promise<number | undefined>,
	floor: number | undefined,
): () => Promise<number | undefined> {
	if (floor === undefined) return read;
	return async () => Math.max((await read()) ?? 0, floor);
}

/**
 * The least a Mac leaves between round starts, whatever its config
 * sets: the line's own floor, as on Linux. Each start claims its round
 * before the round's folder comes, and each young round keeps back
 * what its reviewers will take of the Mac's memory, so the next start
 * counts every round started before it and judges the room left after
 * them; that reading, not a fixed minute, keeps starts from piling into
 * one moment of reviewers loading. A fixed minute held 755 of 773
 * starts on 30 November for a minute or more while the Mac had room.
 * A config may set it wider.
 */
export const MAC_SPACING_MS = FEWEST_SPACING_MS;

/**
 * The room a round reads on `platform`: a Mac waits while the roster
 * rounds running there number the config's `review.mac.roundsAtOnce`,
 * one unless it says more, and below that while any of them is young
 * and its memory, less what each young round's reviewers will take
 * (`takes`, a share of the Mac's memory, else `review.mac.youngRoundGB`'s
 * share), reads under `review.mac.freeFloorPercent` free for another,
 * as `roundsHeld` judges, each limit read at every look (`limits`); then it reads the queue's rule for a Mac, since it keeps no
 * pressure file, and spaces its starts at least
 * {@link MAC_SPACING_MS} apart, wider where config says, or one look
 * apart while every round running has settled and leaves room, as
 * `macQuiet` judges; Linux
 * reads its memory and CPU pressure and available memory (`linux`),
 * the last less what each young round's reviewers will take, runs
 * rounds side by side, and alone keeps the readings a quiet machine is
 * judged on. Either claims each start for its round, so the next start
 * counts it as young before its folder comes.
 */
export function roundRoom(
	platform: NodeJS.Platform,
	mac: () => RoundRoom = macRoundRoom,
	running: () => Promise<readonly RunningRound[]> = roundsRunningHere,
	limits: () => Promise<MacLimits> = configuredMacLimits,
	takes?: number,
	linux: (kept: KeptBack | undefined) => Promise<RoomHeld | undefined> = (
		kept,
	) => machineShort(undefined, kept),
): RosterRoom {
	if (platform === "darwin") {
		const room = mac();
		return {
			short: async () => {
				const set = await limits();
				const held = await roundsHeld(
					await running(),
					set.atOnce,
					() => room.freePercent(),
					takes ?? roundTakesPercent(totalmem(), set.youngRoundBytes),
					set.freeFloorPercent,
				);
				if (held !== undefined) {
					const reading = held.by === "free" ? MAC_ROOM : MAC_ROUND_RUNNING;
					return macHeld(reading, held.said);
				}
				const short = await room.short();
				return short === undefined ? undefined : macHeld(MAC_ROOM, short);
			},
			startedUnjudged: () => room.startedUnjudged(),
			quiet: async () => {
				const set = await limits();
				return macQuiet(
					await running(),
					() => room.freePercent(),
					takes ?? roundTakesPercent(totalmem(), set.youngRoundBytes),
					set.freeFloorPercent,
				);
			},
			spacingMs: MAC_SPACING_MS,
			claimsStarts: true,
		};
	}
	return {
		short: async () => linux(keptForYoung(await running())),
		claimsStarts: true,
		startedUnjudged: () => undefined,
		quiet: () => machineQuiet(),
	};
}

/**
 * The room a round whose reviewers run on a room waits on: none of this
 * machine's, since its reviewers load and think there. It stands in the
 * line ahead of the rounds that wait on this machine's bars, since none
 * of those holds it, and keeps the spacing. On 27 November optimus's
 * line held 57 rounds behind its memory bar, which a round sent to a
 * room would have waited behind too.
 */
export const ROOM_ROUND: RosterRoom = {
	short: async () => undefined,
	startedUnjudged: () => undefined,
	away: true,
};

/**
 * The room a roster round waits on: what keeps it from starting, the
 * spacing its machine keeps when the config sets none, and whether the
 * machine is quiet enough to start sooner, where it can tell.
 */
export interface RosterRoom extends Omit<RoundRoom, "short" | "freePercent"> {
	/** What keeps a round from starting now, or nothing when there's room. */
	readonly short: () => Promise<RoomHeld | undefined>;
	/** The least spacing between starts, which the config may only widen. */
	readonly spacingMs?: number;
	/**
	 * Whether a start claims its round until the round's folder comes,
	 * since this machine's room counts the rounds not yet settled.
	 */
	readonly claimsStarts?: boolean;
	/** Whether the machine is quiet; left out where it can't be read. */
	readonly quiet?: () => Promise<boolean>;
	/** Whether the round's reviewers run on another machine. */
	readonly away?: boolean;
}

/** The names the line shows for what holds a Mac's round. */
const MAC_ROUND_RUNNING = "another round on this Mac";
const MAC_ROOM = "the Mac's memory";

/**
 * A Mac's hold, which is never passed in time: its rounds start as
 * many at a time as its config allows on what memory the queue's rule
 * reads, and a start past either runs the Mac out of it.
 */
function macHeld(reading: string, said: string): RoomHeld {
	return { said, readings: [reading], passable: false };
}

/** The roster rounds still running on this machine, newest first. */
function roundsRunningHere(): Promise<readonly RunningRound[]> {
	return rosterRoundsRunning(runArtifactDir());
}

/**
 * This Mac's limits as its config sets them, read at each look as the
 * spacing is, so a value set while rounds wait reaches them. A config
 * that can't be read, or a value out of bounds, keeps the last good
 * read's, so a config caught half-saved never loosens a limit set
 * tighter (council 000054, D); the defaults before any good read.
 */
const configuredMacLimits = macLimitsKeptAcrossFailedReads(async () => {
	const loaded = await loadPackageConfig();
	if (!loaded.ok) return undefined;
	const review = loaded.config.sections[REVIEW_SLUG];
	// A config with no review.mac sets none, which is no failed read.
	return (isRecord(review) ? review.mac : undefined) ?? {};
});

/**
 * A reader of the Mac's limits from `read`, which answers the config's
 * `review.mac` section or undefined when the config can't be read, that
 * answers the last good read where a read or a value fails.
 */
export function macLimitsKeptAcrossFailedReads(
	read: () => Promise<unknown>,
): () => Promise<MacLimits> {
	let kept: MacLimits | undefined;
	return async () => {
		const section = await read();
		if (section === undefined) return kept ?? macLimits(undefined);
		kept = macLimits(section, kept);
		return kept;
	};
}

/** A config read: what it set, or that it couldn't be read. */
type SpacingRead = { readonly ms: number | undefined } | undefined;

/**
 * A spacing reader that answers, when a read fails, what the last good
 * read said, so a config caught half-saved while rounds wait takes none
 * of them to the quickest pace. A first read that fails answers the
 * line's default, as though nothing were known, since the config may
 * set a wide spacing for what pressure can't show.
 */
export function spacingKeptAcrossFailedReads(
	read: () => Promise<SpacingRead>,
): () => Promise<number | undefined> {
	let kept: { readonly ms: number | undefined } | undefined;
	return async () => {
		kept = (await read()) ?? kept;
		return kept === undefined ? COUNCIL_START_SPACING_MS : kept.ms;
	};
}

/**
 * The spacing this machine's config sets between round starts, with ms
 * undefined for none, so rounds start on room, two a minute at most, or
 * quicker while the machine is quiet. Undefined when the config can't be
 * read, rather than stopping a round over a setting it may not even hold.
 */
async function configuredSpacing(): Promise<SpacingRead> {
	const loaded = await loadPackageConfig();
	if (!loaded.ok) return undefined;
	const review = loaded.config.sections[REVIEW_SLUG];
	return { ms: startSpacingMs(isRecord(review) ? review.ask : undefined) };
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

/** Where a change a round reads stands: its head and its base. */
interface ChangeStands {
	readonly head: string | undefined;
	readonly base: string | undefined;
}

/** Where each change a round reads stands, keyed by its label. */
export type RoundRefs = ReadonlyMap<string, ChangeStands>;

/** Where each of a round's changes stands, as its proposals say. */
export function refsOf(
	changes: readonly {
		readonly change: { readonly label: string };
		readonly proposal: {
			readonly headCommit?: string | undefined;
			readonly baseCommit?: string | undefined;
		};
	}[],
): RoundRefs {
	return new Map(
		changes.map(({ change, proposal }) => [
			change.label,
			{ head: proposal.headCommit, base: proposal.baseCommit },
		]),
	);
}

/**
 * What a round says of what changed while it waited for its start, or
 * nothing when all held still. Heads first: each that moved, and each
 * change that came into the round or left it. Else bases, since a still
 * head over a moved base is another diff. Else a tree a sweep took,
 * which building again cut afresh.
 */
export function waitChanged(
	before: RoundRefs,
	after: RoundRefs,
	treeWasGone: boolean,
): string | undefined {
	const labels = [...new Set([...before.keys(), ...after.keys()])];
	const heads = labels.flatMap((label) => {
		const from = before.get(label);
		const to = after.get(label);
		if (from === undefined) return [`${label} came in at ${short(to?.head)}`];
		if (to === undefined) return [`${label} left it`];
		return from.head === to.head
			? []
			: [`${label} from ${short(from.head)} to ${short(to.head)}`];
	});
	if (heads.length > 0) {
		const which = heads.length === 1 ? "a head" : `${heads.length} heads`;
		return `While it waited, ${which} moved, so it reads what is there now: ${heads.join("; ")}.`;
	}
	const bases = labels.flatMap((label) => {
		const from = before.get(label)?.base;
		const to = after.get(label)?.base;
		return from === to ? [] : [`${label} from ${short(from)} to ${short(to)}`];
	});
	if (bases.length > 0) {
		const which = bases.length === 1 ? "a base" : `${bases.length} bases`;
		return `While it waited, ${which} moved, so it reads the diff there is now: ${bases.join("; ")}.`;
	}
	return treeWasGone ? TREE_CUT_AGAIN : undefined;
}

/** A head as a round's answer names it: its first eight characters. */
function short(head: string | undefined): string {
	return head === undefined ? "nothing" : head.slice(0, 8);
}

/**
 * Whether the folder a round was to read is gone, as a snapshot cut
 * before an hours-long wait can be by its start. A reviewer started in a
 * folder that isn't there fails at once: Node says so as ENOENT on the
 * binary it spawned, not on the folder.
 */
export function treeGone(tree: ReadableTree): boolean {
	return !existsSync(tree.path);
}

/** What a round says when the tree it cut was gone by its start. */
const TREE_CUT_AGAIN =
	"While it waited, the tree it was to read was gone, so it was cut again.";

/**
 * What a round says when the change couldn't be read again after its
 * wait, so it starts nothing rather than reading what may be stale.
 */
export function rereadFailed(error: unknown): string {
	const why = error instanceof Error ? error.message : String(error);
	return `While it waited for its start, the change couldn't be read again, so it starts nothing rather than read what may have moved: ${why.replace(/\.$/, "")}. Its place in the line is given back; ask again once the change reads.`;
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

/**
 * Findings as a judge reads them, attribution and all, each part named
 * as its output contract names it: a judge records findings in the
 * shape it was shown them, and shown bare words it once filed the label
 * as a severity and the reviewer as a category. The location and who
 * raised it are shown in their wire form, side and range included, so
 * a copy of them is what the harvest reads.
 *
 * Only the header starts a line: the subject is kept to one line and
 * every line of the discussion is indented, so text a reviewer wrote
 * can't pass for another finding's header.
 */
export function renderFindings(findings: Finding[]): string {
	return findings
		.map((finding) => {
			const who =
				finding.origin.kind === "hand" ? "hand" : finding.origin.reviewerId;
			const raisedBy = JSON.stringify(finding.raisedBy ?? [who]);
			const severity =
				finding.severity === undefined
					? ""
					: ` · severity: ${finding.severity}`;
			const location = JSON.stringify(wireLocation(finding.anchor));
			const discussion = finding.discussion
				.split("\n")
				.map((line) => (line === "" ? line : `  ${line}`))
				.join("\n");
			return [
				`[F${finding.id}] raisedBy: ${raisedBy} · label: ${finding.label}${severity} · location: ${location}`,
				finding.subject.replace(/\s*\n\s*/g, " "),
				discussion,
			].join("\n");
		})
		.join("\n\n");
}

/** An anchor as the output contract writes a location. */
function wireLocation(anchor: Finding["anchor"]): Record<string, unknown> {
	if (anchor.subject === "change") return { kind: "global" };
	if (anchor.subject === "file") return { kind: "file", file: anchor.path };
	return {
		kind: "line",
		file: anchor.path,
		start: anchor.startLine ?? anchor.line,
		...(anchor.startLine === undefined ? {} : { end: anchor.line }),
		side: anchor.blob,
	};
}
