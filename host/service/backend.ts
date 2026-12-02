/**
 * The service's control backend: the order a conversation is held, started,
 * ended and resumed in, over the engine's live ownership and the durable
 * roster. A conversation is held durably before the engine registers it and
 * dropped only after a deliberate close or release commits, or after a wake's
 * hand-off to a hold of its own is noted where the next start reads it, so a
 * crash at any step leaves it held for the next start rather than lost.
 */
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { getHeapStatistics } from "node:v8";
import type { RosterEntry } from "../../lib/core/session/roster.ts";
import { settledWithin } from "../../lib/internal/settled.ts";
import { sessionAddress } from "../../lib/mesh/address.ts";
import { processHeap, pssBytesOf } from "../engine/quiet-collection.ts";
import type { HostChanges } from "../engine/session-host.ts";
import { attachWaits } from "./attach-waits.ts";
import { CHILD_SAID_UNSETTLED, leftRunning } from "./child-requests.ts";
import { oneReadAtOnce, PSS_WAIT_MS } from "./children.ts";
import { endedLine } from "./conversation-events.ts";
import {
	askedBy,
	type ControlBackend,
	type ControlReply,
	hostRefusal,
} from "./dispatch.ts";
import { type SnapshotPlaces, snapshotHeap } from "./heap-snapshot.ts";
import type { ControlRequest, Measured, SessionIdentity } from "./protocol.ts";
import { type Outcome, REPEAT_WINDOW_MS, repeats } from "./repeats.ts";
import type { HeldOrder } from "./resume-held.ts";
import type { AdmitAnother } from "./rollout.ts";
import type { HostRoster } from "./roster.ts";
import {
	failedStartLine,
	firstLine,
	namedConversation,
	type PhaseEnd,
	startLine,
} from "./status.ts";
import {
	OPEN_UNSETTLED,
	unsettledMessage,
	unsettledSession,
} from "./unsettled-open.ts";
import type { WakeHandOff } from "./wake-hand-off.ts";

/** How long a started hold mycelium doesn't list yet is given to show. */
const HAND_OFF_RECHECK_MS = 60_000;

/** An open request as the wire validated it. */
export type OpenRequest = Extract<ControlRequest, { op: "open" }>;
/** An adopt request as the wire validated it. */
export type AdoptRequest = Extract<ControlRequest, { op: "adopt" }>;

/** A conversation the engine named and created but has not registered. */
export interface Prepared {
	readonly sessionId: string;
	readonly file: string;
	readonly cwd: string;
	/**
	 * The environment the engine derived for the conversation from its
	 * request, held with it so a resume replays it exactly.
	 */
	readonly launch?: Readonly<Record<string, string>>;
}

/**
 * What the engine does for the service. Prepare names the pi id and file
 * without registering; start registers, loads extensions and, for open with
 * first words, resolves once the first durable submit commits; discard
 * undoes only what prepare created; resume re-registers a held conversation,
 * with the launch environment it was held with, and rejects with the reason
 * it can't; abort stops the current run and keeps ownership. watch, called
 * once before anything resumes or opens, hands the engine what to tell the
 * service when a conversation changes inside pi rather than over the wire.
 */
export interface ConversationEngine {
	prepare(request: OpenRequest | AdoptRequest): Promise<Prepared>;
	/** `mark` hears each phase of the start as it ends, as a resume's does. */
	start(
		prepared: Prepared,
		request: OpenRequest | AdoptRequest,
		mark?: (phase: StartPhase) => void,
	): Promise<void>;
	discard(prepared: Prepared): Promise<void>;
	/**
	 * `woken` when a person or a message asked for it from a park, rather
	 * than the host resuming what it held as it starts. `mark` hears each
	 * phase of the start as it ends, so a slow one can be told apart.
	 */
	resume(
		entry: RosterEntry,
		woken?: boolean,
		mark?: (phase: StartPhase) => void,
	): Promise<void>;
	/**
	 * A host starting asks first whether a conversation it holds parked
	 * before then, its park marker standing: if so the engine leaves it
	 * parked, watching for its wake, and answers true, building nothing
	 * until it is asked for; otherwise it does nothing and the start
	 * resumes it.
	 */
	restsParked?(entry: RosterEntry): boolean;
	/**
	 * A conversation the host still holds, whose child was given up before
	 * it ran there, rests as parked: its park marker is written naming the
	 * host's wake file, where none from this boot does, and it is taken on
	 * as `restsParked` takes one, so a message sent to it wakes it, and
	 * nothing is answered. Answers why, doing nothing, while the host runs
	 * it or another holder's marker stands. Never asked at a start, which
	 * still resumes one that never parked.
	 */
	restGivenUp?(entry: RosterEntry): string | undefined;
	/**
	 * Leave a resting conversation for the host's next start to resume,
	 * clearing its park marker where it names this host's wake, so that
	 * start's `restsParked` declines it; answers why, doing nothing, while
	 * the host runs it or another holder's marker stands. Asked by a stop
	 * that refused the wake of one whose child crashed mid-turn.
	 */
	leaveToStart?(entry: RosterEntry): string | undefined;
	/**
	 * A wake is about to start a held conversation: its presence says it
	 * runs at once. Answers what to call once the wake settles, which says
	 * it parked again where it still rests.
	 */
	waking?(sessionId: string): () => void;
	/**
	 * Whether a conversation the host holds has lost its session file, so
	 * nothing could ever resume it: a start drops it rather than keep it.
	 */
	lost?(entry: RosterEntry): boolean;
	/**
	 * A start is about to resume `held`, what the host holds: carry on none
	 * of the runs a restart cut off but those Joel waits on until resumed
	 * says it has resumed them all, so they go a few at a time in the whole
	 * start's order: his first, then the order they asked in, which is
	 * roughly the order held, since a few resume at once.
	 */
	resuming?(held: readonly string[]): void;
	/** The start has resumed everything it holds; every run it cut off may go. */
	resumed?(): void;
	abort(sessionId: string): Promise<void>;
	/**
	 * How much background work one conversation holds: commands, fleets
	 * and rounds still running, and results not yet said, which a host
	 * restart would end or lose.
	 */
	backgroundOf(sessionId: string): number;
	/**
	 * Whether any stop can keep the bash calls its conversations carry
	 * alive for the next host, so every stop carries them, not only a
	 * restart. An engine that leaves it out carries them only through its
	 * own restart.
	 */
	carries?(): boolean;
	/**
	 * As a stop that carries ends the host, once every conversation has
	 * parked: keep the bash calls they carried alive through the stop for
	 * the next host to take up.
	 */
	keepCarried?(): Promise<void>;
	/**
	 * Start or lift a drain for a restart: while it lasts each
	 * conversation parks as soon as its park rule holds, idle time aside,
	 * a wake through its file or a steer waits for the lift (or for its
	 * restart to pass the settle ceiling, `letWakesThrough`), and a heavy
	 * run holds the host's restart. Answers with the heavy runs going
	 * now, a line each. An engine that can't drain leaves it out.
	 */
	drain?(on: boolean): readonly string[];
	/** Whether a drain stands now, whoever asked for it. */
	drains?(): boolean;
	/**
	 * Once a park of the conversation under way has settled, at once when
	 * none is: until then it is still held, though it is no longer running.
	 */
	parkSettled?(sessionId: string): Promise<void>;
	/**
	 * Whether a parked conversation's park carried bash calls that only its
	 * resume here takes up, so no wake hands it to another holder.
	 */
	keepsCalls?(sessionId: string): boolean;
	watch?(events: ConversationEvents): void;
	/**
	 * A held conversation that wasn't running, such as a parked one, was
	 * closed or released: let go of what is kept for its wake, its screen's
	 * terminal and viewers among it, telling them `why` as a close does.
	 */
	dropped?(sessionId: string, why: string): Promise<void>;
	/**
	 * The conversation is about to be released to another holder, such as
	 * plain pi or another machine: its close, running or parked, keeps what
	 * its ended calls left running, as a stop does, where a close for good
	 * ends it.
	 */
	handsOn?(sessionId: string): void;
	/**
	 * A conversation this host held parked now runs in a child of its own:
	 * stop watching for its wake, warming its cache and holding its log,
	 * since the child does each now.
	 */
	movedOut?(sessionId: string): void;
}

/**
 * The conversations that run in children of their own (children.ts), as
 * the backend starts and wakes them; the host runs the rest itself.
 */
export interface BackendChildren {
	/** Whether this conversation goes to a child as it next wakes. */
	moves(sessionId: string): boolean;
	/** Whether a conversation opened or adopted now starts in a child. */
	opens(): boolean;
	/** The conversation as the child running it lists it; nothing when none does. */
	running(sessionId: string): SessionIdentity | undefined;
	/**
	 * Run a held conversation in a child, `woken` when its park's wake
	 * asked; `bounded` gives up on a child that hasn't listened within
	 * the listen time, starved or not, for a caller that can't wait.
	 */
	resume(
		entry: RosterEntry,
		woken: boolean,
		bounded?: boolean,
	): Promise<SessionIdentity>;
	/**
	 * Someone waits on this conversation's start, so one still waiting at
	 * the start gate goes ahead; nothing for one not starting.
	 */
	hurry?(sessionId: string): void;
	/**
	 * Start a conversation in a child, settling with the child's answer,
	 * within a begin's time of `taken`, when the host took the request.
	 */
	begin(
		request: OpenRequest | AdoptRequest,
		taken: number,
	): Promise<ControlReply>;
	/**
	 * Ask the child running a conversation a request that reached the host
	 * before its route did, answering as the child does or with its refusal.
	 */
	ask(sessionId: string, request: ControlRequest): Promise<unknown>;
	/**
	 * Settles once no child runs this conversation: every one that ran it
	 * has gone and its own slot is free, or runs what it became once the
	 * roster's write of that has landed (one that fails is reported and
	 * let go). Fails
	 * while one still runs it, or once the host stops watching, so the host never runs it beside one.
	 */
	left(sessionId: string): Promise<void>;
	/**
	 * Give up a resume of this conversation under way in a child that
	 * doesn't have it yet, stopping that child, so an end asked behind a
	 * wake waiting on a starved one answers at once rather than when the
	 * child does or its supervisor stops waiting. Nothing when none is.
	 */
	giveUp?(sessionId: string): void;
}

/**
 * What the engine tells the service about a conversation pi changed
 * itself. ended: the conversation itself ended (pi's quit, an extension's
 * shutdown, a replacement), after its close committed; never for the
 * host stopping, which parks conversations and keeps them held. became:
 * a held conversation is becoming another under a new id (pi's new, fork
 * or resume), awaited before the engine registers the new id, which it
 * must not register when this rejects. wake: a conversation the engine
 * parked is asked for (its wake file was written, or a viewer typed to
 * it): the service wakes it as an attach would, or says why not,
 * `byMessage` saying a message to it asked rather than a viewer.
 */
export interface ConversationEvents {
	ended(sessionId: string, why: string): Promise<void>;
	became(previousId: string, next: Prepared): Promise<void>;
	wake?(sessionId: string, byMessage?: boolean): Promise<void>;
}

/** The engine's live ownership, as SessionHost keeps it. */
export interface LiveHost {
	list(): readonly {
		readonly id: string;
		readonly file: string;
		readonly cwd: string;
		readonly state: SessionIdentity["state"];
		readonly since: string;
	}[];
	holds(id: string): SessionIdentity["state"] | undefined;
	close(id: string, why?: string, handedOn?: boolean): Promise<void>;
	/** Whether a window views this conversation now, live, starting or parked. */
	viewed?(id: string): boolean;
}

/** A held conversation the engine could not resume, and why. */
export interface Unresumed {
	readonly sessionId: string;
	readonly reason: unknown;
}

/** The control backend, and the one thing it does for the engine: wake. */
export interface HostBackend extends ControlBackend {
	/**
	 * Wake a parked conversation, held but not running, as its resume
	 * would: in the same turn as a close of it, so one closed while it
	 * slept stays closed, and through `admitAnother` beside any other
	 * conversation. One running already, or no longer held, is left alone;
	 * one whose build fails stays held, parked, as a failed open does, and
	 * a wake of it after says so. One still parking is woken once settled.
	 * One a message asked for (`byMessage`) may be handed to a hold of its
	 * own instead, where `handOff` says (wake-hand-off.ts).
	 */
	wake(sessionId: string, byMessage?: boolean): Promise<void>;
	/**
	 * Once every wake and end under way has finished, so a stop parks what
	 * they leave rather than racing a resume into a host it disposes. Only
	 * a stop asks it: a hand-off's recheck due after it looks at nothing,
	 * leaving its record for the next start.
	 */
	settled(): Promise<void>;
	/**
	 * A held conversation became another (pi's new, fork or resume), so a
	 * repeat of the open that made it answers with the one it became.
	 */
	became(previousId: string, nextId: string): void;
}

/**
 * The host's reads of its own Pss, off its thread as its children's are,
 * since its own mappings are walked under the same lock, and one read in
 * progress shared by every memory request meanwhile.
 */
const hostPss = oneReadAtOnce(pssBytesOf);

/**
 * Answer every control operation in the order that keeps holds durable.
 * With `admitAnother`, an open, adopt or wake while the host already
 * holds a conversation, or is starting one, must pass it first (as a
 * child's oneConversation, child.ts); a refusal prepares and holds nothing.
 */
export function hostBackend(options: {
	identity: ControlBackend["identity"];
	host: LiveHost;
	roster: HostRoster;
	engine: ConversationEngine;
	admitAnother?: AdmitAnother;
	now?: () => Date;
	/** Writes a line to the host's journal, as each close of one held but not running. */
	say?: (line: string) => void;
	/**
	 * The start's order, when the host listens while it resumes: a window,
	 * wake, end or abort of one the start still owes brings it forward and
	 * waits for the start's own resume, so none resumes twice.
	 */
	held?: Pick<HeldOrder, "ahead">;
	/**
	 * Hears a close or release of one held but not running, which no
	 * conversation's end brings, as a child whose one conversation parked
	 * away must, to end as closed or released rather than parked.
	 */
	changes?: Pick<HostChanges, "left">;
	/** How long an attach waits before the journal says on what: attach-waits.ts's ATTACH_SLOW_MS. */
	attachSlowMs?: number;
	/** Children to run conversations in; without, the host runs every one. */
	children?: BackendChildren;
	/** What memory the host itself takes now; its heap and Pss unless given. */
	own?: () => Measured | Promise<Measured>;
	/** How the host reads its own Pss, unless given as hostPss reads it. */
	ownPss?: () => Promise<number | undefined>;
	/** Where and how a heap snapshot is written, unless as heap-snapshot.ts writes one. */
	snapshots?: Omit<SnapshotPlaces, "say">;
	/**
	 * Whether this process is one conversation's own, a child's, so a heap
	 * snapshot stops nothing else. Without it, a snapshot is refused: on the
	 * host's own thread it would stop every conversation there and the
	 * watchdog's pings, and hold all their memory in its file.
	 */
	ownProcess?: boolean;
	/**
	 * Hands a background conversation a message wakes to a hold of its
	 * own rather than resuming it here; without it, every wake resumes here.
	 */
	handOff?: WakeHandOff;
	/**
	 * How long after a hold's start that answered, but that mycelium didn't
	 * list yet, its list is read again, unless a minute.
	 */
	handOffRecheckMs?: number;
	/**
	 * Hand-offs a host killed mid-way left whose hold mycelium didn't list
	 * as this one started: looked at again a recheck on, as a fresh one is,
	 * since the hold a killed start asked for may show yet (council 000037,
	 * B).
	 */
	handOffsUnsettled?: readonly RosterEntry[];
}): HostBackend {
	const { host, roster, engine, children } = options;
	const now = options.now ?? (() => new Date());
	const ownPss = options.ownPss ?? (() => hostPss(process.pid));
	const own =
		options.own ??
		(async (): Promise<Measured> => {
			const stats = getHeapStatistics();
			const { spaces, external, arrayBuffers } = processHeap();
			const at = now().toISOString();
			const pss = await settledWithin(ownPss(), PSS_WAIT_MS);
			return {
				heap: {
					used: stats.used_heap_size,
					limit: stats.heap_size_limit,
					at,
					spaces: [...spaces],
					external,
					arrayBuffers,
				},
				...(pss === undefined ? {} : { pss }),
			};
		});
	// Begins still in progress, so two opens at once on an empty host can't
	// both count themselves first.
	let beginning = 0;
	// Each open and adopt by its request id, so one asked again after its
	// answer was lost gets the first's conversation, not a twin: CWUEGJ's
	// retry of a spawn that timed out while it loaded made one of ZH3VLR
	// (IKQ63G, 20 November).
	// An answer stands while its conversation is still held, and a start
	// that failed after registering stands while that one is (F2, F3).
	// The journal says each repeat, since a spawn that reports success
	// while nothing new runs is otherwise unexplained there (F19).
	const asked = repeats(
		Date.now,
		REPEAT_WINDOW_MS,
		stillStands,
		(id, underWay) =>
			options.say?.(
				underWay
					? `Request ${id} was asked again while its start was under way; it joins that start`
					: `Request ${id} was asked again; it gets the answer its first ask got`,
			),
	);
	// Each failed start's error, by the conversation it left held.
	const leftHeld = new WeakMap<object, string>();
	// Each conversation that became another, by the one it became, so a
	// repeat of the open that made it answers with the one now running;
	// kept as long as a repeat is.
	const became = new Map<string, { next: string; at: number }>();
	// Each conversation's wakes and ends, one at a time, so a close never
	// lands between a wake's look at the roster and its resume.
	const turns = new Map<string, Promise<unknown>>();
	// Each conversation's ends asked but not yet in their turn, counted, so
	// a wake ahead of one starts no child it would wait out (F24).
	const ending = new Map<string, number>();
	// Each conversation a wake handed to a hold of its own, so an end asked
	// of it after says where it went rather than that it was never here.
	const handedAway = new Map<string, RosterEntry>();
	// Set once a stop waits for the backend to settle.
	let stopping = false;
	// Each of those whose hold isn't listed yet, looked at again a recheck
	// apart, and the end asked of one meanwhile, kept for that look: no
	// hold had, it ends as asked rather than resuming (council 000037, C).
	const rechecking = new Set<string>();
	const endedAway = new Map<string, string>();
	// When each hand-off whose start answered had it, its hold unlisted:
	// an adopt takes it back only a recheck's while on, as the recheck
	// itself resumes it (council 000119, C).
	const answeredAt = new Map<string, number>();
	const recheckMs = options.handOffRecheckMs ?? HAND_OFF_RECHECK_MS;
	// Each open or adopt from its roster hold until its start has settled.
	// The engine lists a conversation as it registers it, seconds before
	// its screen exists, and a join in place takes a listed conversation as
	// open: an attach inside those seconds found no screen, and its window
	// closed (QCXZEB's move in place, 11 November).
	const starts = new Map<string, Promise<void>>();

	function inTurn<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
		const before = turns.get(sessionId) ?? Promise.resolve();
		const turn = before.catch(() => undefined).then(work);
		const kept = turn.catch(() => undefined);
		turns.set(sessionId, kept);
		void kept.then(() => {
			if (turns.get(sessionId) === kept) turns.delete(sessionId);
		});
		return turn;
	}

	// Asked as the call comes, not in its turn, so the start resumes those
	// asked for in the order they were. The host's start may be resuming it
	// already, at the start gate behind others nobody waits on: whoever
	// waits on that resume (a wake, a window's attach, an abort) hurries it
	// as it asks, and one the start hasn't reached is hurried once it does.
	function startOwes(sessionId: string): Promise<void> {
		children?.hurry?.(sessionId);
		return options.held?.ahead(sessionId) ?? Promise.resolve();
	}

	function wake(sessionId: string, byMessage = false): Promise<void> {
		const owed = startOwes(sessionId);
		return inTurn(sessionId, async () => {
			await owed;
			await engine.parkSettled?.(sessionId);
			const holds = host.holds(sessionId);
			// Held and not running: its last start failed, or a park's stop failed
			// again as `parkSettled` tried it once more (parking.ts leaves it held
			// as a failed close does), and only a close lets it go.
			if (holds === "parked")
				throw new Error(
					`Conversation ${sessionId} is held but not running, since its last start failed, or its park's stop failed again as this wake tried it; close it and open it again`,
				);
			if (holds !== undefined || children?.running(sessionId)) return;
			// A child that just failed may still be writing its file, whichever
			// process runs the conversation next.
			await children?.left(sessionId);
			const entry = roster
				.entries()
				.find((held) => held.sessionId === sessionId);
			if (!entry) return;
			if (byMessage && (await handedOff(entry))) return;
			const another =
				roster.entries().some((held) => held.sessionId !== sessionId) ||
				beginning > 0;
			beginning += 1;
			// Running from now, to anyone reading its presence, rather than
			// parked until its start has passed every gate (#2483).
			const woke = engine.waking?.(sessionId);
			try {
				if (another) await options.admitAnother?.("wake");
				if (children?.moves(sessionId)) {
					// An end asked since takes it, held and not running, as it
					// would after a starved child; none is started to be given up.
					if (ending.has(sessionId)) return;
					await children.resume(entry, true);
					// One whose child already ended was rested again as it ended,
					// so the host keeps watching its wake.
					if (children.running(sessionId)) engine.movedOut?.(sessionId);
				} else await engine.resume(entry, true);
			} finally {
				beginning -= 1;
				woke?.();
			}
		});
	}

	/**
	 * Hand a woken conversation to a hold of its own, in the wake's turn,
	 * where the hand-off wants it, its park carried no calls and no end
	 * waits behind the wake. It is noted first, then let go of whole (the
	 * engine's hold on its log, then the roster), since a pi refuses a log
	 * its host still names (lib/internal/session/writer-hold.ts). Whatever
	 * the start answers, mycelium's list of holds says what came of it: a
	 * hold running its log has it; none after a start that failed, and it
	 * goes back on the roster to resume here as before; none after a start
	 * that answered, or a list that can't be read, leaves it to the hold it
	 * may have, never resumed beside it, and looked at again later.
	 */
	async function handedOff(entry: RosterEntry): Promise<boolean> {
		const handOff = options.handOff;
		if (!handOff) return false;
		const { sessionId } = entry;
		if (engine.keepsCalls?.(sessionId) === true) return false;
		// A close or release asked behind this wake takes it here, as the
		// child path leaves it to an end (council 000097, C).
		if (ending.has(sessionId)) return false;
		if (handOff.staysBecause(entry) !== undefined) return false;
		// A window still joined to it would close under the person as the
		// host lets it go, so one a window views wakes here for it (council
		// 000037, F).
		if (host.viewed?.(sessionId) === true) return false;
		const named = `${sessionAddress(sessionId)} (${sessionId})`;
		const asked = "handed to a hold of its own as a message woke it";
		// Noted before anything lets it go, so a host killed from here on
		// finds it at its next start rather than holding it nowhere.
		try {
			handOff.note(entry);
		} catch (error) {
			options.say?.(
				`${named}: its hand-off couldn't be noted (${messageOf(error)}), so it resumes here`,
			);
			return false;
		}
		// Everything this host keeps for it goes before the hold's pi starts,
		// since a pi refuses a log its host still names: its list, which a
		// settled park already left, its roster, and the log it held open.
		// Handed away from before its roster drop, so an adopt meanwhile waits
		// on this turn and then takes it back only once no hold runs it
		// (council 000242, B).
		handedAway.set(sessionId, entry);
		engine.handsOn?.(sessionId);
		try {
			await engine.dropped?.(sessionId, asked);
			await roster.drop(sessionId);
		} catch (error) {
			// Not let go, so no hold's pi is started: the claim and its note
			// are undone, and it is held here to resume as before (council
			// 000119, A). Its note is settled only once the roster's disk holds
			// it again: the roster's memory changes only after a write and its
			// sync both succeed, so a drop whose write landed and whose sync
			// threw leaves memory naming it and the disk not, and it is
			// written again in its place (council 000013, A). One the roster
			// can't write keeps its note, so the host's next start still finds
			// it rather than holding it nowhere (council 000186, A).
			let held = false;
			let unheld = "";
			try {
				if (rostered(sessionId)) await roster.replace(sessionId, entry);
				else await roster.hold(entry);
				held = true;
			} catch (holdError) {
				unheld = messageOf(holdError);
			}
			handedAway.delete(sessionId);
			if (held) handOff.settled(sessionId);
			options.say?.(
				held
					? `${named}: it couldn't be let go here (${messageOf(error)}), so it resumes here`
					: `${named}: it couldn't be let go here (${messageOf(error)}) nor held again (${unheld}), so it resumes here with its hand-off still noted, for this host's next start to find`,
			);
			return false;
		}
		let failed: string | undefined;
		try {
			await handOff.start(entry);
		} catch (error) {
			failed = messageOf(error);
		}
		// What the start answered says nothing of the hold a timeout or a
		// late failure may have left, so mycelium's list is read either way.
		const runs = await handOff.runs(entry);
		if (runs === true) {
			handOff.settled(sessionId);
			handedAway.set(sessionId, entry);
			const late = failed === undefined ? "" : ` (its start said: ${failed})`;
			options.say?.(
				endedLine(sessionId, `${asked}, held but not running${late}`),
			);
			return true;
		}
		if (failed === undefined) answeredAt.set(sessionId, now().getTime());
		if (runs === undefined) {
			// Never resumed here beside a hold it may have (council 000097,
			// B): its record stays, and its list is read again a while on, so an
			// unreadable list strands nothing until the host's next start.
			handedAway.set(sessionId, entry);
			lookAgain(entry);
			options.say?.(
				`${named}: ${asked}, but mycelium's holds can't be read to say it runs there${failed === undefined ? "" : ` (its start said: ${failed})`}, so it is left to that hold and looked at again in a minute`,
			);
			return true;
		}
		if (failed === undefined) {
			// Its start answered, so its hold may run it yet, unlisted: never
			// resumed here beside it (council 000085, B). Its list is read
			// again a while on, and only one that still names none resumes it.
			handedAway.set(sessionId, entry);
			lookAgain(entry);
			options.say?.(
				`${named}: ${asked}, but mycelium lists no hold on its log yet, so it is left to that hold and looked at again in a minute`,
			);
			return true;
		}
		// No hold runs it and its start failed: held here again, to resume
		// as before, and handed away till the roster holds it.
		try {
			await roster.hold(entry);
		} finally {
			handedAway.delete(sessionId);
		}
		handOff.settled(sessionId);
		options.say?.(
			`${named}: no hold of its own was had as it woke (${failed}), so it resumes here`,
		);
		return false;
	}

	/**
	 * Read mycelium's list again for a hand-off whose start answered but
	 * whose hold wasn't listed, or couldn't be read: listed now, it is the
	 * hold's; still none, its pi never took the log, so it is held here
	 * again and resumed in its own turn, unless an end was asked of it
	 * meanwhile, which it takes instead; unreadable, it is read again a
	 * recheck on for as long as the host runs, its record kept for the
	 * next start (council 000121, A). An end asked meanwhile is kept only
	 * in this host, so one a hold took, or a restart, leaves it unasked,
	 * and the journal says so (council 000121, B).
	 */
	function lookAgain(entry: RosterEntry): void {
		const handOff = options.handOff;
		if (!handOff) return;
		const { sessionId } = entry;
		const named = `${sessionAddress(sessionId)} (${sessionId})`;
		rechecking.add(sessionId);
		const done = () => {
			rechecking.delete(sessionId);
			endedAway.delete(sessionId);
			answeredAt.delete(sessionId);
		};
		const again = async (): Promise<boolean> => {
			// Taken back meanwhile, by an adopt here, or the host is stopping,
			// which leaves its record for the next start (council 000162, A):
			// nothing is left to look at.
			if (!rechecking.has(sessionId) || stopping) return false;
			const runs = await handOff.runs(entry);
			// Read again after the wait, which a stop may have begun during.
			if (!rechecking.has(sessionId) || stopping) return false;
			if (runs === true) {
				const ended = endedAway.get(sessionId);
				handOff.settled(sessionId);
				done();
				if (ended !== undefined)
					options.say?.(
						`${named}: a hold of its own runs it now, so the end asked of it here meanwhile (${ended}) was not done; end it through its hold`,
					);
				return false;
			}
			if (runs === undefined) {
				lookAgain(entry);
				return false;
			}
			const ended = endedAway.get(sessionId);
			done();
			if (ended !== undefined) {
				handedAway.delete(sessionId);
				handOff.settled(sessionId);
				options.say?.(
					endedLine(
						sessionId,
						`${ended} while handed to a hold that never took it`,
					),
				);
				return false;
			}
			// Still handed away till the roster holds it, so an adopt meanwhile
			// waits on this turn and is then refused as held (council 000188, B).
			try {
				await roster.hold(entry);
			} finally {
				handedAway.delete(sessionId);
			}
			handOff.settled(sessionId);
			options.say?.(
				`${named}: mycelium still lists no hold on its log, so it resumes here`,
			);
			return true;
		};
		setTimeout(() => {
			if (stopping) return;
			inTurn(sessionId, again)
				.then((resumes) => (resumes ? wake(sessionId) : undefined))
				.catch((error: unknown) =>
					options.say?.(
						`${named}: its hand-off couldn't be looked at again or resumed (${messageOf(error)}); a record it kept is settled at the host's next start`,
					),
				);
		}, recheckMs).unref();
	}

	// A window's attach: answered once its conversation can be shown, the
	// journal saying each wait that holds it past the bound, and then when
	// it is answered. A wait that passes at once says nothing.
	async function attachment(sessionId: string): Promise<SessionIdentity> {
		const waits = attachWaits(
			`${sessionAddress(sessionId)} (${sessionId})`,
			options.say,
			options.attachSlowMs,
		);
		try {
			waits.next("the host's start to resume it");
			await startOwes(sessionId);
			waits.next("its open to finish");
			await starts.get(sessionId);
			waits.next("its park to settle");
			await engine.parkSettled?.(sessionId);
			const inHost = host.holds(sessionId) !== undefined;
			if (!inHost && !children?.running(sessionId) && rostered(sessionId)) {
				waits.next("its wake");
				await wake(sessionId);
			}
			const shown = children?.running(sessionId) ?? live(sessionId);
			waits.answered();
			return shown;
		} catch (refusal) {
			waits.refused(refusal);
			throw refusal;
		}
	}

	function live(sessionId: string): SessionIdentity {
		const found = host.list().find((held) => held.id === sessionId);
		if (!found) throw new Error(`Conversation is not hosted: ${sessionId}`);
		const { id, file, cwd, state, since } = found;
		// A turn ended with its background work still running is busy to
		// anyone outside, who would end that work by restarting the host;
		// since still says when its turn last changed.
		const working =
			state === "idle" && engine.backgroundOf(id) > 0 ? "busy" : state;
		return { sessionId: id, file, cwd, state: working, since };
	}

	// Held but not running, as after a failed resume: listed parked, so a
	// person can see it and close it. One a child runs is the child's to list.
	function stranded(): SessionIdentity[] {
		return roster
			.entries()
			.filter(
				(held) =>
					host.holds(held.sessionId) === undefined &&
					!children?.running(held.sessionId),
			)
			.map(({ sessionId, file, cwd, since }) => ({
				sessionId,
				file,
				cwd,
				state: "parked",
				since,
			}));
	}

	function rostered(sessionId: string): boolean {
		return roster.entries().some((held) => held.sessionId === sessionId);
	}

	// The conversation `sessionId` is now, after each new, fork or resume
	// that made it another; a loop, which no replace makes, ends the walk.
	function nowCalled(sessionId: string): string {
		let current = sessionId;
		for (let step = 0; step <= became.size; step += 1) {
			const next = became.get(current)?.next;
			if (next === undefined) return current;
			current = next;
		}
		return current;
	}

	function stands(sessionId: string): boolean {
		const current = nowCalled(sessionId);
		return rostered(current) || children?.running(current) !== undefined;
	}

	function stillStands(outcome: Outcome): boolean {
		if (!outcome.ok) {
			const error = outcome.error;
			const held =
				typeof error === "object" && error !== null
					? leftHeld.get(error)
					: undefined;
			return held !== undefined && stands(held);
		}
		const opened = namedIn(outcome.value);
		return opened === undefined || stands(opened);
	}

	// A repeat's answer was taken as its first settled; what it opened may
	// have parked, stranded or become another since, so the answer says
	// the conversation as it is now (F27, F39).
	function asItIsNow(answer: unknown): unknown {
		const opened = namedIn(answer);
		if (opened === undefined) return answer;
		const current = nowCalled(opened);
		if (host.holds(current) !== undefined) return live(current);
		return (
			children?.running(current) ??
			stranded().find((held) => held.sessionId === current) ??
			answer
		);
	}

	async function begin(request: OpenRequest | AdoptRequest): Promise<unknown> {
		try {
			return asItIsNow(await asked.answer(request, () => beginOnce(request)));
		} catch (error) {
			if (error instanceof Error) throw refusedAsItIsNow(error);
			throw error;
		}
	}

	// A repeat's unsettled refusal was taken as its first settled; the
	// conversation it names may have become another since, so it names the
	// one running now, which is what the caller attaches to.
	function refusedAsItIsNow(error: Error): Error {
		const held = leftHeld.get(error);
		if (held === undefined) return error;
		const said = { code: OPEN_UNSETTLED, message: error.message };
		if (unsettledSession(said) !== held) return error;
		const current = nowCalled(held);
		if (current === held) return error;
		const refusal = hostRefusal(OPEN_UNSETTLED, unsettledMessage(current));
		leftHeld.set(refusal, current);
		return refusal;
	}

	async function beginOnce(
		request: OpenRequest | AdoptRequest,
	): Promise<unknown> {
		// A begin's time runs from here, so a gate's ask below comes out
		// of it: the caller's wait began when it asked (BEGINS_WITHIN_MS).
		const taken = Date.now();
		const another = roster.entries().length + beginning > 0;
		beginning += 1;
		try {
			if (another) await options.admitAnother?.();
			// Before a child's adopt too, which this host's start never sees
			// (council 000121, C).
			const handed = handedBack(request);
			// Awaited only when there is one, so a begin with none starts in the
			// same turn it was asked, as its repeats rely on.
			if (handed !== undefined)
				// In its turn, so a recheck of it never reads mycelium beside
				// this and resumes it too (council 000162, B).
				await inTurn(handed.sessionId, () => takenBack(handed));
			// After the take-back, so one a recheck resumed meanwhile is refused
			// as held here.
			heldElsewhere(request);
			if (children?.opens()) return await inChild(children, request, taken);
			return await started(request);
		} finally {
			beginning -= 1;
		}
	}

	// The hand-off an adopt would take back, when its log is one this host
	// handed to a hold of its own; it is taken back only once no hold runs
	// it, wherever it would run.
	function handedBack(
		request: OpenRequest | AdoptRequest,
	): RosterEntry | undefined {
		if (request.op !== "adopt") return undefined;
		// By the file itself, so an adopt naming its log through a link
		// still waits on the hand-off's turn (council 000119, B).
		const file = itself(request.sessionFile);
		for (const entry of handedAway.values())
			if (itself(entry.file) === file) return entry;
		return undefined;
	}

	/** The path a file is at once every link is followed, or as named. */
	function itself(path: string): string {
		try {
			return realpathSync(path);
		} catch {
			// A log not on disk yet has no links to follow; its path is its own.
			return resolve(path);
		}
	}

	// The engine refuses an adopt of a file it holds, but only as an
	// error the requester never reads, and a child holds nothing yet; so
	// the host refuses one its roster holds, wherever it would run, in
	// words the requester can act on, rather than start a second pi on
	// one file.
	function heldElsewhere(request: OpenRequest | AdoptRequest): void {
		if (request.op !== "adopt") return;
		const file = resolve(request.sessionFile);
		const holder = roster.entries().find((held) => resolve(held.file) === file);
		// Said to the requester, who can then attach to the one held.
		if (holder)
			throw hostRefusal(
				"already_held",
				`Conversation already held: ${holder.sessionId}`,
			);
	}

	// The child answers as a host would, so its answer is the caller's.
	async function inChild(
		moved: BackendChildren,
		request: OpenRequest | AdoptRequest,
		taken: number,
	): Promise<unknown> {
		const reply = await moved.begin(request, taken);
		if (reply.ok) return reply.result;
		const running = leftRunning(reply);
		// Only the host says a child runs a conversation all the same, since
		// its caller attaches to what that names; one a child said of itself,
		// which the host stopped, is a plain failure to open, in the host's
		// words: the child's would send its caller to attach to a
		// conversation that was stopped, or to one of the child's choosing.
		const saidOfItself =
			running === undefined && reply.error.code === OPEN_UNSETTLED;
		const refusal = saidOfItself
			? hostRefusal("operation_failed", CHILD_SAID_UNSETTLED)
			: hostRefusal(reply.error.code, reply.error.message);
		// The child runs a conversation all the same, so its repeat is told
		// the same, not given a second beside it (F24).
		if (running !== undefined) leftHeld.set(refusal, running);
		throw refusal;
	}

	// Each open and adopt says how long it took and where, as a resume
	// does: a fresh conversation took 17 s to take its first words on 23
	// November, and nothing said which part of its start took them.
	async function started(
		request: OpenRequest | AdoptRequest,
	): Promise<SessionIdentity> {
		const began = Date.now();
		const phases: PhaseEnd[] = [];
		const mark = (phase: StartPhase) => {
			phases.push({ phase, at: Date.now() });
		};
		let sessionId: string | undefined;
		let identity: SessionIdentity;
		try {
			identity = await startedTimed(request, mark, (id) => {
				sessionId = id;
			});
		} catch (error) {
			const line = failedStartLine(
				sessionId,
				request,
				began,
				phases,
				Date.now(),
				error,
			);
			try {
				options.say?.(line);
			} catch {
				// A journal that can't take the line never replaces the start's
				// own failure, which its caller still hears (F120).
			}
			throw error;
		}
		// Said once it is live, so a say that throws never reads as a failed
		// open of a conversation that runs (F53).
		options.say?.(
			startLine(identity.sessionId, request, began, phases, Date.now()),
		);
		return identity;
	}

	async function startedTimed(
		request: OpenRequest | AdoptRequest,
		mark: (phase: StartPhase) => void,
		named: (sessionId: string) => void,
	): Promise<SessionIdentity> {
		const prepared = await engine.prepare(request);
		named(prepared.sessionId);
		mark("prepare");
		let settle = (): void => undefined;
		starts.set(
			prepared.sessionId,
			new Promise<void>((done) => {
				settle = done;
			}),
		);
		try {
			return await startedAs(request, prepared, mark);
		} finally {
			starts.delete(prepared.sessionId);
			settle();
		}
	}

	async function startedAs(
		request: OpenRequest | AdoptRequest,
		prepared: Prepared,
		mark: (phase: StartPhase) => void,
	): Promise<SessionIdentity> {
		const entry: RosterEntry = {
			sessionId: prepared.sessionId,
			file: prepared.file,
			cwd: prepared.cwd,
			attended: request.attended,
			...(request.quest ? { quest: request.quest } : {}),
			since: now().toISOString(),
			...(prepared.launch ? { launch: prepared.launch } : {}),
		};
		try {
			await takenBack(entry);
			await roster.hold(entry);
		} catch (error) {
			await undoing(prepared, "discarding what it prepared", () =>
				engine.discard(prepared),
			);
			throw error;
		}
		mark("roster");
		try {
			await engine.start(prepared, request, mark);
		} catch (error) {
			// Registered and failed: the engine parked it, so it stays held for
			// a person to close. Never registered: nothing owns it, so undo.
			if (host.holds(prepared.sessionId) === undefined) {
				// Each on its own, so a discard that fails still drops its hold.
				await undoing(prepared, "discarding what it prepared", () =>
					engine.discard(prepared),
				);
				await undoing(prepared, "dropping its hold", () =>
					roster.drop(prepared.sessionId),
				);
			} else if (typeof error === "object" && error !== null) {
				// Its repeat is told the same, not given a second.
				leftHeld.set(error, prepared.sessionId);
			}
			throw error;
		}
		return live(prepared.sessionId);
	}

	/**
	 * Take back a conversation this host handed to a hold of its own, as
	 * an adopt or open of it asks, only once mycelium lists no hold on its
	 * log: one that runs it, or a list that can't be read, refuses, since
	 * two pis would write the one log (council 000037, F).
	 */
	async function takenBack(entry: RosterEntry): Promise<void> {
		const { sessionId } = entry;
		if (!(handedAway.has(sessionId) && options.handOff)) return;
		const runs = await options.handOff.runs(entry);
		// Taken back, or resumed by a recheck, while the list was read.
		if (!handedAway.has(sessionId)) return;
		const answered = answeredAt.get(sessionId);
		if (
			runs === false &&
			answered !== undefined &&
			now().getTime() - answered < recheckMs
		)
			throw new Error(
				`Conversation ${sessionId} was handed to a hold of its own whose start answered moments ago, which may run it before mycelium lists it, so it isn't opened here beside it; ask again in a minute`,
			);
		if (runs !== false)
			throw new Error(
				runs
					? `Conversation ${sessionId} was handed to a hold of its own, which still runs it; end it there before opening it here`
					: `Conversation ${sessionId} was handed to a hold of its own, and mycelium's holds can't be read to say it no longer runs there, so it isn't opened here beside it`,
			);
		const ended = endedAway.get(sessionId);
		handedAway.delete(sessionId);
		rechecking.delete(sessionId);
		endedAway.delete(sessionId);
		answeredAt.delete(sessionId);
		options.handOff.settled(sessionId);
		// Council 000162, C: the end its refusal promised is never done now.
		if (ended !== undefined)
			options.say?.(
				`${sessionAddress(sessionId)} (${sessionId}): taken back here to open, so the end asked of it while it was handed away (${ended}) was not done`,
			);
	}

	// Undoing a failed start that fails too is said, and the start's own
	// failure is still the one its caller and the journal hear (F52). Each
	// undo is named, so the journal says which one failed. An adopted
	// conversation's id comes from a file the requester names, so it is
	// named as the start's own line names it (F48; F1 on #2128).
	async function undoing(
		prepared: Prepared,
		step: string,
		undo: () => Promise<void>,
	) {
		try {
			await undo();
		} catch (error) {
			const why = firstLine(error);
			try {
				options.say?.(
					`${namedConversation(prepared.sessionId)}: undoing its failed start failed too, ${step}${why ? `: ${why}` : ", with no reason given"}`,
				);
			} catch {
				// A journal that can't take the line must not skip the next undo;
				// the start's own failure is still thrown to its caller.
			}
		}
	}

	// The reason it closes with names the caller, so the journal line the
	// engine's ended brings says who asked; one not running (parked, or
	// stranded) has no end to bring it, so it is said here.
	function end(request: Extract<ControlRequest, { op: "close" | "release" }>) {
		const { sessionId, by } = request;
		const why = request.op === "close" ? "closed" : "released";
		const owed = startOwes(sessionId);
		// A wake ahead of it in its turn may wait on a starved child for
		// minutes: that resume is given up, so the end comes at once.
		children?.giveUp?.(sessionId);
		ending.set(sessionId, (ending.get(sessionId) ?? 0) + 1);
		return inTurn(sessionId, async () => {
			const left = (ending.get(sessionId) ?? 1) - 1;
			if (left > 0) ending.set(sessionId, left);
			else ending.delete(sessionId);
			await owed;
			// A park under way holds it while no longer running: once settled,
			// it is closed as a parked one, its viewers told and the end said.
			await engine.parkSettled?.(sessionId);
			const running = host.holds(sessionId) !== undefined;
			// Moved into a child while this waited: the child ends it.
			if (!running && children?.running(sessionId))
				return children.ask(sessionId, request);
			if (!running && !rostered(sessionId) && rechecking.has(sessionId)) {
				endedAway.set(sessionId, why);
				throw new Error(
					`Conversation ${sessionId} was handed to a hold of its own as a message woke it, which mycelium doesn't list yet: if no hold has it at this host's next look, it is ${why} as asked rather than resumed here, but if a hold has it, or this host restarts first, the end isn't done, so end it through its hold`,
				);
			}
			if (!running && !rostered(sessionId) && handedAway.has(sessionId))
				throw new Error(
					`Conversation ${sessionId} was handed to a hold of its own as a message woke it, so this host no longer holds it; its own pi takes its end`,
				);
			if (!running && !rostered(sessionId))
				throw new Error(`Conversation is not hosted: ${sessionId}`);
			const asked = `${why}, asked by ${askedBy(by)}`;
			if (why === "released") engine.handsOn?.(sessionId);
			if (running) await host.close(sessionId, asked, why === "released");
			await roster.drop(sessionId);
			// A hand-off it came back from and couldn't be held again from
			// keeps its note, which would bring it back at the next start: an
			// end settles it (council 000013, B).
			try {
				options.handOff?.settled(sessionId);
			} catch (error) {
				options.say?.(
					`${sessionAddress(sessionId)} (${sessionId}): its hand-off's note couldn't be taken away (${messageOf(error)}), so this host's next start may bring it back`,
				);
			}
			if (!running) {
				// Said first: the roster has let it go, whatever its screen does.
				options.say?.(endedLine(sessionId, `${asked}, held but not running`));
				await engine.dropped?.(sessionId, asked);
				options.changes?.left(why, asked);
			}
			return { sessionId };
		});
	}

	// Said in the journal with who asked, since a drain parks conversations
	// a person may be about to come back to.
	function drain(on: boolean, by: string | undefined) {
		if (!engine.drain) throw new Error("This host can't drain");
		const heavy = engine.drain(on);
		const sessions = [
			...host.list().map((held) => live(held.id)),
			...stranded(),
		];
		const count = (state: SessionIdentity["state"]) =>
			sessions.filter((held) => held.state === state).length;
		const result = {
			draining: on,
			busy: count("busy"),
			idle: count("idle"),
			parked: count("parked"),
			heavy: [...heavy],
		};
		// Children outlive a restart, so a drain neither parks nor counts them.
		const inChildren = roster
			.entries()
			.filter((held) => children?.running(held.sessionId)).length;
		const apart =
			inChildren > 0
				? `; ${inChildren} in processes of their own, which run on`
				: "";
		options.say?.(
			`${on ? "Draining for a restart" : "Drain lifted"}, asked by ${askedBy(by)}: ${result.busy} busy, ${result.idle} idle, ${result.parked} parked${apart}; heavy runs: ${heavy.length > 0 ? heavy.join("; ") : "none"}`,
		);
		return result;
	}

	// A hand-off a stopped host left unsettled may have a start that
	// answered just before the stop, so an adopt waits a recheck's while
	// from this start as it would after that answer (council 000186, B).
	for (const entry of options.handOffsUnsettled ?? []) {
		handedAway.set(entry.sessionId, entry);
		answeredAt.set(entry.sessionId, now().getTime());
		lookAgain(entry);
	}

	return {
		identity: options.identity,
		wake,
		became(previousId, nextId) {
			const at = now().getTime();
			for (const [id, one] of became)
				if (at - one.at > REPEAT_WINDOW_MS) became.delete(id);
			became.delete(nextId);
			became.set(previousId, { next: nextId, at });
		},
		async settled() {
			// Asked by a stop: a recheck due after it looks at nothing, so no
			// resume races the host's dispose (council 000162, A).
			stopping = true;
			while (turns.size > 0) await Promise.all(turns.values());
		},
		async execute(request) {
			switch (request.op) {
				case "open":
				case "adopt":
					return begin(request);
				case "list":
					return {
						sessions: [
							...host.list().map((held) => live(held.id)),
							...stranded(),
						],
						host: options.identity,
					};
				case "memory":
					// A conversation on this thread has no memory of its own to
					// read apart from the host's, so it is named with none; one in
					// a child gets its child's beside it (children.ts).
					return {
						host: options.identity,
						own: await own(),
						sessions: [
							...host.list().map((held) => live(held.id)),
							...stranded(),
						].map(({ sessionId, state }) => ({ sessionId, state })),
					};
				case "heap-snapshot":
					// Only the process a conversation runs in can write its heap. The
					// server passes one a child runs to that child (server.ts), so
					// one reaching here unheld runs nowhere, as a parked one.
					if (host.holds(request.sessionId) === undefined)
						throw hostRefusal(
							"unsupported",
							`Conversation ${request.sessionId} runs in no process here, so it has no heap to snapshot; resume it first`,
						);
					if (options.ownProcess !== true)
						throw hostRefusal(
							"unsupported",
							`Conversation ${request.sessionId} runs on the host's own thread, beside every other conversation there and the watchdog, so a snapshot would stop them all; only one in a child of its own can be snapshot`,
						);
					return snapshotHeap(
						request.sessionId,
						live(request.sessionId).state,
						{ by: request.by, keepRaw: request.keepRaw },
						{
							...options.snapshots,
							...(options.say ? { say: options.say } : {}),
						},
					);
				case "close":
				case "release":
					return end(request);
				case "drain":
					return drain(request.on, request.by);
				case "watch":
					// Only a child host, one conversation to a process, is watched.
					throw hostRefusal("unsupported", "This host has no watch");
				case "abort":
					await startOwes(request.sessionId);
					if (
						host.holds(request.sessionId) === undefined &&
						children?.running(request.sessionId)
					)
						return children.ask(request.sessionId, request);
					live(request.sessionId);
					await engine.abort(request.sessionId);
					return { sessionId: request.sessionId };
				case "attach":
					// A window opened on a conversation still starting views it once
					// its screen exists, or is refused as its failed start is; one
					// opened on a parked conversation is its person asking for it,
					// as soon as a park under way has settled. One the host's start
					// has yet to resume goes next.
					await attachment(request.sessionId);
					return { sessionId: request.sessionId };
			}
		},
	};
}

// The conversation an answer names, or nothing for one naming none.
function namedIn(answer: unknown): string | undefined {
	if (typeof answer !== "object" || answer === null) return undefined;
	if (!("sessionId" in answer) || typeof answer.sessionId !== "string")
		return undefined;
	return answer.sessionId;
}

/** What an error says, as a journal line carries it. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * The phases of a conversation's start, each marked as it ends. A resume
 * has the start's own ask for more time, the gate on another one running,
 * then, for one the host runs itself, the wait until no child an earlier
 * host left still runs it (`letgo`, with the systemd queries and roster
 * writes that wait makes, marked too for a host with no children, whose
 * wait is then nothing; F4 on #2477), and the session file read (`log`,
 * which held that wait too until 28 November); an open has its
 * conversation prepared and held in the roster. Then both have an earlier
 * host's tools reaped, pi's runtime built (its model runtime, its services with
 * every extension loaded, its held log's view taken again over what they
 * leave behind, durable's store opened and pi's session made, then the
 * rest, its extensions' session start among it), its screen or headless
 * binding, durable's recovery begun and, for an open with first words,
 * those words held. A start whose screen asks the person answers
 * at the ask, marked `asked`: what it builds after is not timed, and a
 * failure after it is the engine's to say. A few resume at once on one
 * thread, so a phase's time may hold another's synchronous work.
 */
export type StartPhase =
	| "asked"
	| "ask"
	| "gate"
	| "letgo"
	| "log"
	| "prepare"
	| "roster"
	| "reap"
	| "models"
	| "services"
	| "retake"
	| "store"
	| "session"
	| "runtime"
	| "screen"
	| "recovery"
	| "first";
