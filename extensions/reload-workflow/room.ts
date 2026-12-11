/**
 * A room's seat follows the harness its node lays: when the node's
 * harness link leads to another harness than the one this pi runs, the
 * seat asks its node to start it again on its own conversation, between
 * runs, and quits as parked (see lib/internal/reload/laid.ts for why a
 * reload can't do it, and for the ask).
 *
 * It asks only where the room's launcher says it keeps a seat's
 * conversation across a start, since one started again anywhere else
 * opens an empty conversation; only where its record lies where that
 * start reads it, which one a carry brought does not (laid.ts's
 * `startMisses`); only where the folder it runs in still stands and
 * is the one it began in, since its node starts it again there
 * (`folderMisses`); only where the tree a sprout's seat runs in still
 * stands on its sprout's branch, since its room takes no other
 * (sprout-tree.ts's `treeMoved`); and only once
 * nothing would be lost: no
 * run under way, no prompt open, no background job out, no reload
 * waiting, no work being carried. Only the seat itself follows: a pi
 * started from a seat's command is not its hold's program, and one run
 * from a tree runs no harness its node laid. An idle
 * seat waits its place in the spread the install's follower keeps, so a
 * room's seats start again one after another. A seat its node can't
 * start again keeps the code it runs, writes why once in its log and
 * tells its session.
 *
 * A start that came back on another harness than the one laid is not
 * asked for again: the entry it left names what was laid, and a seat
 * that finds the same still laid and still not running stays as it is,
 * or it would start again every look.
 *
 * An ordered carry can't wait out a seat's place in the spread, and a
 * seat that leaves on the harness it runs leaves without what the
 * laid one's leaving side does. So the follower also answers an ask
 * to start again now (lib/internal/reload/start-again.ts): by the
 * same checks, whatever its place, saying whether it is leaving or
 * what keeps it.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted, sessionCell } from "../../lib/core/session/index.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import { carryHoldsYet } from "../../lib/internal/carry/under-way.ts";
import {
	askBegins,
	askedWithin,
} from "../../lib/internal/reload/begins-asked.ts";
import {
	BEGINS_ROADS,
	beginsElsewhere,
} from "../../lib/internal/reload/begins-held.ts";
import {
	FOLLOW_ENV,
	SPREAD_MS,
	spreadOf,
	type Unwatch,
} from "../../lib/internal/reload/follow.ts";
import {
	type AgainAnswer,
	againCommand,
	askAgain,
	BEGINS_CARRIED_ENV,
	type BeginsCarried,
	folderMisses,
	fromBeforeAgain,
	KEEPS_SESSIONS_ENV,
	LAID_HARNESS,
	laidElsewhere,
	roomStartReads,
	startMisses,
	takeBackAgain,
} from "../../lib/internal/reload/laid.ts";
import type { Loaded } from "../../lib/internal/reload/loaded.ts";
import { reloadSlot } from "../../lib/internal/reload/slot.ts";
import { treeMoved } from "../../lib/internal/reload/sprout-tree.ts";
import {
	offerStartAgain,
	type StartAgainAnswer,
	withdrawStartAgain,
} from "../../lib/internal/reload/start-again.ts";
import { heldByRun, whatHolds } from "../../lib/internal/session/free.ts";
import { moveWaiting } from "../../lib/internal/session/move-waiting.ts";
import {
	PARKED_EXIT,
	RESTART_ASK,
	type RestartAsk,
	restartCommand,
} from "../../lib/internal/session/park.ts";
import {
	exitWith,
	takeBackExit,
} from "../../lib/internal/session/parked-exit.ts";
import {
	askQuit,
	takeBackQuit,
} from "../../lib/internal/session/quit-asker.ts";
import { sitsInRemoved } from "../../lib/internal/session/remade-folder.ts";
import { logWritten } from "../../lib/internal/session/restart-checks.ts";
import { CALL_VARIABLE } from "../../lib/internal/shell/reap.ts";
import { findJobHost } from "../../lib/jobs/host.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";
import {
	type Follower,
	isSubagent,
	RESTARTING_ENTRY,
	WAITING_ENTRY,
} from "./follow.ts";
import { HELD_MS } from "./held.ts";
import {
	type Keeps,
	REFUSED,
	roadsOf,
	type Stands,
	telling,
	toldBefore,
} from "./kept-said.ts";

/** How often the seat reads its node's harness link. */
const LOOK_EVERY_MS = 30_000;

/**
 * How long a look keeps what the launcher's program answered of where
 * a carried seat's start begins: each ask starts that program. The
 * seat asks afresh as it goes, whatever a look kept.
 */
const BEGINS_KEPT_MS = 5 * 60_000;

/** Who asks pi to quit as the seat starts again. */
const QUIT_BY = "reload-workflow, starting again on the harness its node laid";

/** The seat's one follower of its node's link, so a reload replaces it. */
const ROOM_CELL = "agentic-harness.reload.room-follower";

/** Stop this session's follower of its node's harness link. */
export function stopFollowingLaid(ctx: ExtensionContext): void {
	const cell = sessionCell<Unwatch>(ROOM_CELL, ctx);
	cell.get()?.();
	cell.clear();
}

/** Why a seat whose runtime has gone stays, said to an ask of it. */
const GONE = "its runtime has gone";

/** Why a seat stays whose node knows no ask to start it again. */
const OLDER =
	"its node is from before a seat could ask to be started again and take that back";

/** A room's seat following its node's link. */
export interface RoomFollower extends Follower {
	/** Whether it has ended this pi for its hold to start it again. */
	leaving(): boolean;
	/**
	 * Where it stands as the run under way ends: nothing where it runs
	 * the harness laid, else that harness, and what but the run itself
	 * keeps the seat from starting again on it, where something does.
	 */
	atRunsEnd(): Stands | undefined;
}

/** What the follower takes from its room, each replaceable by a test. */
export interface RoomOptions {
	readonly env?: NodeJS.ProcessEnv;
	/** The node's harness link. */
	readonly link?: string;
	/**
	 * The folder a start made again reads its conversation from: pi's
	 * sessions folder itself, as a room's launcher names it.
	 */
	readonly startReads?: string;
	/** Whether the kernel names the folder this pi sits in removed. */
	readonly sitsRemoved?: () => boolean;
	/**
	 * Put the launcher's question of where a start made again begins a
	 * carried session, to the program the launcher asks.
	 */
	readonly asksBegins?: (session: string) => string | undefined;
	readonly spreadMs?: number;
	readonly lookMs?: number;
	/** How long a refusal that may pass holds off the next ask. */
	readonly heldMs?: number;
	readonly now?: () => number;
	/** The words this pi was started with, whose model flags a start keeps. */
	readonly args?: readonly string[];
	/** Ask the node to start the seat's hold again on a command. */
	readonly ask?: (
		socket: string,
		command: readonly string[],
	) => Promise<AgainAnswer>;
	/** Ask the node to take back what the seat's hold was named to start. */
	readonly takeBack?: (socket: string) => Promise<AgainAnswer>;
	/**
	 * Say that this pi exits as parked whatever ends it, while its node
	 * is asked; answers how to take that back.
	 */
	readonly arm?: () => () => void;
	/**
	 * End this pi as parked, for its hold to start the command named;
	 * `stayed` is called where the quit doesn't hold and it stays up.
	 */
	readonly quit?: (ctx: ExtensionContext, stayed: () => void) => void;
	/**
	 * Whether a run has started since the last one settled, by the run's
	 * own events: pi's idle flag turns only after a settle is said.
	 */
	readonly underWay?: () => boolean;
	/** Whether a prompt is open for the person. */
	readonly prompting?: () => boolean;
	/**
	 * Say something to the session itself, which reads it with its next
	 * turn and is started no turn by it; `details` go with it into the
	 * conversation, where a later runtime reads what was told.
	 */
	readonly tell?: (text: string, details: Record<string, unknown>) => void;
}

/**
 * Follow the harness this room's node lays. Returns nothing where this
 * pi is no room's seat: off a room, in a host, in a subagent, started
 * from another pi's command, with no screen, or told not to follow.
 */
export function followLaid(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	running: () => Loaded,
	{
		env = process.env,
		link = LAID_HARNESS,
		startReads = roomStartReads(),
		sitsRemoved = sitsInRemoved,
		asksBegins = askBegins,
		spreadMs = SPREAD_MS,
		lookMs = LOOK_EVERY_MS,
		heldMs = HELD_MS,
		now = Date.now,
		args = process.argv.slice(2),
		ask = askAgain,
		takeBack = takeBackAgain,
		arm = () => exitWith(PARKED_EXIT),
		quit = quitAsParked,
		underWay = () => false,
		prompting = () => false,
		tell = () => {},
	}: RoomOptions = {},
): RoomFollower | undefined {
	stopFollowingLaid(ctx);
	const socket = workerSocket(env);
	if (
		socket === undefined ||
		hosted() !== undefined ||
		!ctx.hasUI ||
		isSubagent(env) ||
		// A pi a seat's command started is not the program its hold runs:
		// its exit would reach the shell, and its ask would name the seat's
		// hold a conversation that isn't the seat's.
		env[CALL_VARIABLE] !== undefined ||
		env[FOLLOW_ENV]?.trim() === "off"
	) {
		return undefined;
	}
	const session = ctx.sessionManager.getSessionId();
	// Only a launcher that says it begins a carried session's start
	// where it arrived is asked where; a look keeps its answer a while.
	const begins = (asks: BeginsCarried["asks"]): BeginsCarried | undefined =>
		env[BEGINS_CARRIED_ENV] === "1" ? { session, asks } : undefined;
	const lookBegins = begins(askedWithin(asksBegins, BEGINS_KEPT_MS, now));
	const place = spreadOf(session, spreadMs);
	// When this runtime first saw another harness laid, the start of an
	// idle seat's place in the spread.
	let heardAt: number | undefined;
	let heardFor: string | undefined;
	// Not asked again before this, after a refusal that may pass.
	let retryAt = 0;
	let asking = false;
	// This pi is on its way out.
	let done = false;
	let leaving = false;
	// The harness laid when its node proved to be from before a seat
	// could ask: not asked again for that one, and asked for the next,
	// since a node is laid again too.
	let olderFor: string | undefined;
	// Whether nothing this seat named stands at its node, by the node's
	// own word: not known before the first ask, and not so from a naming
	// the seat didn't leave by until the node has taken it back.
	let clear = false;

	// Each reason is written once for a harness laid: a seat that stayed
	// through three lays on 11 December had written nothing of two of
	// them, and nobody reading its log or asking it could say which
	// harness it ran or why. The session is told each lasting reason
	// once for a lay and one passing hold, so a hold that came and went
	// never silences what the session itself must mend; and what an
	// earlier runtime told in this conversation is not told again.
	const said = new Set<string>();
	const told = new Set<string>();
	const sayWhy = (
		reason: string,
		data: Record<string, unknown> & { laid: string },
		keeps: Keeps,
	) => {
		const once = `${data.laid}\n${reason}`;
		if (said.has(once)) return;
		said.add(once);
		try {
			pi.appendEntry(WAITING_ENTRY, {
				reason,
				...data,
				at: new Date().toISOString(),
			});
			const { of, text } = telling(keeps, data.laid, running().root);
			const once = `${data.laid}\n${of}`;
			if (told.has(once)) return;
			told.add(once);
			if (toldBefore(ctx.sessionManager.getBranch(), data.laid, of)) return;
			tell(text, { laid: data.laid, of });
		} catch {
			// A stale runtime has no log to write to.
		}
	};

	// What starting again now would lose, if anything: a run, a message
	// not yet read, a job out, a prompt open, words typed, a reload
	// waiting, work carried or moving. A settle is said before pi counts
	// itself idle, so a run begun since is read from the run's own events.
	// `afterRun` reads it as the run under way would leave it: the run
	// reads the messages that wait and answers the prompt it opened.
	const held = (settled: boolean, afterRun = false): string | undefined =>
		whatHolds({
			agentIdle: afterRun || (!underWay() && (settled || ctx.isIdle())),
			pendingMessages: !afterRun && ctx.hasPendingMessages(),
			jobs: findJobHost(pi.events)?.pending?.() ?? 0,
			prompting: !afterRun && prompting(),
			typed: ctx.ui.getEditorText().trim() !== "",
		}) ??
		heldHere() ??
		heldElsewhere(session);

	// Asks its node to start it again and quits as parked, running
	// `before` just ahead of the quit; answers why it stays, where it does.
	const startAgain = async (
		laid: string,
		settled: boolean,
		before?: () => void,
	): Promise<string | undefined> => {
		asking = true;
		try {
			const sessionFile = ctx.sessionManager.getSessionFile();
			const unwritten = logWritten(sessionFile ?? "");
			if (sessionFile === undefined || unwritten !== undefined) {
				const unlogged = unwritten ?? "its conversation has no log yet";
				sayWhy(
					`another harness is laid, and ${unlogged}`,
					{ laid },
					{ why: unlogged, passing: true },
				);
				return unlogged;
			}
			const refused = (why: string): string => {
				if (fromBeforeAgain(why)) {
					olderFor = laid;
					sayWhy(
						`another harness is laid, and ${OLDER}`,
						{ laid },
						{ why: OLDER },
					);
					return OLDER;
				}
				retryAt = now() + heldMs;
				const wont = `its node wouldn't start it again: ${why}`;
				sayWhy(
					`another harness is laid, and ${wont}`,
					{ laid },
					{ why: REFUSED, passing: true },
				);
				return wont;
			};
			// A naming can only be asked for where it can be taken back, so
			// the take-back is asked first: it tells a node that knows none,
			// and clears what an earlier ask of this seat's left standing.
			if (!clear) {
				const back = await takeBack(socket);
				if (!back.ok) return refused(back.why);
				clear = true;
				const holds = held(settled);
				if (holds !== undefined) return holds;
			}
			// The conversation is named by its id and the start keeps only its
			// model flags, not every word this pi was started with: a room's
			// launcher adds the harness, the session folder and the fence
			// itself, takes a session by a bare id alone and refuses any option
			// it doesn't name (9R6RA6's reading of pi-in-session, 5 December).
			const command = againCommand(
				session,
				restartCommand(session, args, "pi").slice(3),
			);
			// Armed before the node is asked, not once it says Ok: pi catches
			// a TERM or a HUP and exits 0 by its own hand, which under a naming
			// would end the hold and its window, where the parked code starts
			// the command named (VTE40Q, 5 December).
			const disarm = arm();
			let answer: AgainAnswer & { ok: true };
			let goes = false;
			try {
				const answered = await ask(socket, command);
				if (!answered.ok) return refused(answered.why);
				answer = answered;
				clear = false;
				// What began while the node was asked goes on: the naming is
				// taken back, and the next look or the run's end asks again.
				const holds = held(settled);
				if (holds !== undefined) {
					clear = (await takeBack(socket)).ok;
					return holds;
				}
				// Asked afresh, last of all: what a look kept may be minutes
				// old, and a record laid since, or another program under the
				// launcher's name, would leave this quit with no start to
				// follow it.
				const afresh = begins(askedWithin(asksBegins, BEGINS_KEPT_MS, now));
				const misses = startMisses(sessionFile, startReads, afresh);
				if (misses !== undefined) {
					clear = (await takeBack(socket)).ok;
					retryAt = now() + heldMs;
					sayWhy(
						`another harness is laid, and ${misses}, so it keeps the code it runs`,
						{ laid, lies: sessionFile, reads: startReads },
						{ why: misses },
					);
					return misses;
				}
				// And the folder that start begins in, which may have gone
				// while the node was asked.
				const runsIn = ctx.cwd;
				const nowhere = folderMisses(runsIn, { removed: sitsRemoved });
				if (nowhere !== undefined) {
					clear = (await takeBack(socket)).ok;
					retryAt = now() + heldMs;
					sayWhy(
						`another harness is laid, and ${nowhere}, so it keeps the code it runs`,
						{ laid, folder: runsIn },
						{ why: nowhere },
					);
					return nowhere;
				}
				// And the tree, which a run may have moved to another branch
				// while the node was asked.
				const moved = treeMoved(runsIn, env);
				if (moved !== undefined) {
					clear = (await takeBack(socket)).ok;
					retryAt = now() + heldMs;
					sayWhy(
						`another harness is laid, and ${moved}, so it keeps the code it runs`,
						{ laid, folder: runsIn },
						{ why: moved, roads: roadsOf(moved) },
					);
					return moved;
				}
				// And what vouches for where that start begins: a tree that
				// went while the node was asked names nowhere.
				const elsewhere = beginsElsewhere(
					{
						folder: runsIn,
						record: sessionFile,
						reads: startReads,
						begins: afresh,
					},
					env,
				);
				if (elsewhere !== undefined) {
					clear = (await takeBack(socket)).ok;
					retryAt = now() + heldMs;
					sayWhy(
						`another harness is laid, and ${elsewhere}, so it keeps the code it runs`,
						{ laid, folder: runsIn },
						{ why: elsewhere, roads: BEGINS_ROADS },
					);
					return elsewhere;
				}
				// Run last, with no wait between it and the quit, so no run can
				// begin on what it leaves for the start to find.
				try {
					before?.();
				} catch (error) {
					// The start would find nothing to take up, so it stays.
					clear = (await takeBack(socket)).ok;
					return `what its start was to find couldn't be left: ${messageOf(error)}`;
				}
				goes = true;
			} finally {
				// It stays up: a later quit is a quit, not a park.
				if (!goes) disarm();
			}
			done = true;
			pi.appendEntry(RESTARTING_ENTRY, {
				laid,
				from: running().root,
				held: answer.held,
				at: new Date().toISOString(),
			});
			// Said for the mesh, which then keeps the seat's talks for the
			// start to carry on with, as for a restart in place; its presence
			// still says it ended, until the start says it again. Nothing
			// else answers it.
			const restart: RestartAsk = { session, sessionFile, restarting: true };
			pi.events.emit(RESTART_ASK, restart);
			leaving = true;
			quit(ctx, () => {
				// The quit didn't hold: it is up after all, follows again later,
				// and a quit after this is a quit.
				done = false;
				leaving = false;
				restart.restarting = false;
				retryAt = now() + heldMs;
				void takeBack(socket).then((back) => {
					clear = back.ok;
				});
				try {
					pi.appendEntry(RESTARTING_ENTRY, {
						laid,
						stayed: true,
						at: new Date().toISOString(),
					});
				} catch {
					// A stale runtime has no log to write to.
				}
			});
			return undefined;
		} catch {
			// A stale context belongs to a runtime that has gone.
			return GONE;
		} finally {
			asking = false;
		}
	};

	// The harness laid, where it is another than this pi runs, and what
	// keeps the seat from starting again on it now, where something does.
	// `asked` is a question of where it would stand as the run under
	// way ends: it writes nothing, tells nothing and moves no clock.
	const judge = (
		settled: boolean,
		asked = false,
	): { laid?: string; why?: string } => {
		const laid = laidElsewhere(running().root, link);
		if (laid === undefined) {
			if (!asked) heardAt = undefined;
			return {};
		}
		// Its place is counted from when it heard of this harness: one it
		// stayed through an earlier lay for would otherwise ask at once,
		// and every such seat of a room with it.
		if (!asked && (heardAt === undefined || heardFor !== laid)) {
			heardAt = now();
			heardFor = laid;
		}
		// Written once in its log and told to its session, and answered
		// to whoever asked.
		const keeps = (
			why: string,
			data: Record<string, unknown> = {},
			more: Omit<Keeps, "why"> = {},
		) => {
			if (!asked) {
				sayWhy(
					`another harness is laid, and ${why}, so it keeps the code it runs`,
					{ laid, ...data },
					{ why, ...more },
				);
			}
			return { laid, why };
		};
		if (olderFor === laid) return { laid, why: OLDER };
		if (env[KEEPS_SESSIONS_ENV] !== "1") {
			return keeps("its room keeps no conversation across a start");
		}
		try {
			// One a carry brought, whose start made again would find no
			// conversation: it would quit and nothing would come back.
			// One with no record named yet is held below, for its log.
			const lies = ctx.sessionManager.getSessionFile();
			const misses =
				lies === undefined
					? undefined
					: startMisses(lies, startReads, lookBegins);
			if (misses !== undefined) {
				return keeps(misses, { lies, reads: startReads });
			}
			// One whose folder was removed under it, as a finished seat's
			// is: its node would have nowhere to start it again.
			const runsIn = ctx.cwd;
			const nowhere = folderMisses(runsIn, { removed: sitsRemoved });
			if (nowhere !== undefined) return keeps(nowhere, { folder: runsIn });
			// One a sprout started whose tree has left its sprout's branch:
			// its room would refuse to take the tree and begin outside it.
			const moved = treeMoved(runsIn, env);
			if (moved !== undefined) {
				return keeps(moved, { folder: runsIn }, { roads: roadsOf(moved) });
			}
			// One nothing vouches for: its start may begin in another
			// folder, at pi's own question, which nobody answers.
			const elsewhere = beginsElsewhere(
				{
					folder: runsIn,
					record: lies,
					reads: startReads,
					begins: lookBegins,
				},
				env,
			);
			if (elsewhere !== undefined) {
				return keeps(elsewhere, { folder: runsIn }, { roads: BEGINS_ROADS });
			}
			if (startedFor(ctx.sessionManager.getBranch(), laid)) {
				const why =
					"it started again for the harness laid and still runs another";
				if (!asked) {
					sayWhy(
						`${why}, so it keeps the code it runs`,
						{ laid, runs: running().root },
						{ why },
					);
				}
				return { laid, why };
			}
			const holds = held(settled, asked);
			// A run under way is left unsaid: its own end asks again, and
			// every look of a working seat would otherwise write of it.
			if (holds !== undefined) {
				return heldByRun(holds)
					? { laid, why: holds }
					: keeps(holds, {}, { passing: true });
			}
		} catch {
			// A stale context belongs to a runtime that has gone.
			stop();
			return { laid, why: GONE };
		}
		// Asked again once a refusal that may pass has had its time.
		return now() < retryAt
			? {
					laid,
					why: `it was kept from starting again less than ${heldMs / 1000} s ago`,
				}
			: { laid };
	};

	const consider = (settled = false) => {
		if (asking || done) return;
		// Kept, it is looked at again at the next look, or as the run ends.
		const { laid, why } = judge(settled);
		if (laid === undefined || why !== undefined) return;
		// An idle seat waits its place in the spread; one whose run has
		// just ended goes now, since runs end at their own times.
		if (!settled && (heardAt ?? now()) + place > now()) return;
		void startAgain(laid, settled);
	};

	// An ask to start again now, as an ordered carry makes: whatever
	// its place in the spread, by the same checks.
	const startNow = async (before?: () => void): Promise<StartAgainAnswer> => {
		if (leaving) {
			try {
				before?.();
			} catch {
				// It quits all the same, and what its first ask left is there.
			}
			return { leaving: true };
		}
		if (asking) {
			return { leaving: false, why: "its node is being asked already" };
		}
		if (done) return { leaving: false, why: "it is on its way out" };
		const { laid, why } = judge(false);
		if (laid === undefined) return { leaving: false };
		if (why !== undefined) return { leaving: false, why };
		const stayed = await startAgain(laid, false, before);
		return stayed === undefined
			? { leaving: true }
			: { leaving: false, why: stayed };
	};

	const look = setInterval(() => consider(), lookMs);
	look.unref?.();
	const stop = () => clearInterval(look);
	// Stopped from outside, it answers no ask either. Only what this
	// follower left is withdrawn: off a room another's lies in the cell.
	sessionCell<Unwatch>(ROOM_CELL, ctx).set(() => {
		stop();
		withdrawStartAgain(ctx);
	});
	offerStartAgain({ now: startNow }, ctx);
	consider();
	const atRunsEnd = (): Stands | undefined => {
		const { laid, why } = judge(false, true);
		if (laid === undefined) return undefined;
		return why === undefined ? { laid } : { laid, why };
	};
	return { consider, leaving: () => leaving, atRunsEnd };
}

/** What this process is in the middle of that a new one wouldn't carry. */
function heldHere(): string | undefined {
	const slot = reloadSlot();
	if (slot.request !== undefined) return "a reload waits";
	return slot.rolling ? "its log is rolling over" : undefined;
}

/** What holds a session's work outside this process, if anything does. */
function heldElsewhere(session: string): string | undefined {
	const carrying = carryHoldsYet(session);
	if (carrying !== undefined) return `its work is being carried to ${carrying}`;
	const moving = moveWaiting(session);
	return moving === undefined ? undefined : `a move to ${moving} waits`;
}

/**
 * Whether the newest entry a start-again left in `branch` was for the
 * harness at `laid`: this process is then the one that start made, and
 * it runs another all the same. One that says the seat stayed, its quit
 * not having held, was left by this process and is no start.
 */
function startedFor(branch: readonly unknown[], laid: string): boolean {
	for (let at = branch.length - 1; at >= 0; at--) {
		const entry = branch.at(at);
		if (
			typeof entry !== "object" ||
			entry === null ||
			!("type" in entry) ||
			entry.type !== "custom" ||
			!("customType" in entry) ||
			entry.customType !== RESTARTING_ENTRY
		) {
			continue;
		}
		const data = "data" in entry ? entry.data : undefined;
		return (
			typeof data === "object" &&
			data !== null &&
			"laid" in data &&
			data.laid === laid &&
			!("stayed" in data && data.stayed === true)
		);
	}
	return false;
}

/**
 * End this pi with the code that says it parked: its node wrote the
 * hold's wake with the command it named, so that exit starts the
 * command at once, and any other exit would end the hold and its window.
 */
function quitAsParked(ctx: ExtensionContext, stayed: () => void): void {
	// It stays up after all: a later quit is a quit, not a park.
	const takeBack = () => {
		takeBackExit();
		takeBackQuit(QUIT_BY);
		stayed();
	};
	exitWith(PARKED_EXIT);
	askQuit(QUIT_BY);
	try {
		void Promise.resolve(ctx.shutdown()).catch(takeBack);
	} catch {
		takeBack();
	}
}
