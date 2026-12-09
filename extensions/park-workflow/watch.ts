/**
 * Watching a session for the still moment it may park, and parking it.
 *
 * Long because the watch is one closure whose look timer, holds, wakes
 * and step-off between turns share the same state, and splitting it
 * would hand that state across files for every change to when it parks.
 */

import { existsSync, writeFileSync } from "node:fs";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { isHeavy } from "../../host/engine/heavy.ts";
import {
	isParkRefused,
	PARK_REFUSED_EVENT,
} from "../../lib/core/session/host.ts";
import { hosted } from "../../lib/core/session/index.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import {
	askBegins,
	askedWithin,
} from "../../lib/internal/reload/begins-asked.ts";
import {
	againCommand,
	BEGINS_CARRIED_ENV,
	type BeginsCarried,
	KEEPS_SESSIONS_ENV,
	startMisses,
} from "../../lib/internal/reload/laid.ts";
import { type Holding, whatHolds } from "../../lib/internal/session/free.ts";
import { whyWriting } from "../../lib/internal/session/hand-over.ts";
import {
	AGAIN_ENV,
	BACKGROUND_PARK_AFTER_MS,
	clearEase,
	clearOutlivedAwake,
	clearOutlivedParks,
	clearParked,
	EASED_PARK_AFTER_MS,
	flagsLost,
	heldDirectly,
	holderCommand,
	holderRecord,
	isEased,
	isParkNowAsk,
	isRestartAsk,
	noteWake,
	OLD_PARK_AFTER_MS,
	OLD_PI_MS,
	PARK_ASK,
	PARK_ENV,
	PARK_NOW_ASK,
	PARK_OUT_OF_SIGHT,
	PARKED_EXIT,
	PARKING,
	type ParkAsk,
	type Parked,
	type Parking,
	type ParkOutOfSight,
	parkAfterMs,
	RESTART_ASK,
	type RestartAsk,
	readParked,
	restartCommand,
	SESSION_WOKEN,
	STEERS_ENV,
	sayParked,
	switchNames,
	switchOff,
	switchStays,
	tellHolderSteers,
	WAKE_ENV,
	type Wake,
	whyNotPark,
	writeAwake,
	writeParked,
} from "../../lib/internal/session/park.ts";
import {
	type Desk,
	inSight,
	leaveScreen,
	leftOf,
	machineDesk,
	onNiri,
} from "../../lib/internal/session/park-desktop.ts";
import {
	type HeldWindow,
	heldWindowsOf,
} from "../../lib/internal/session/park-window.ts";
import { exitWith } from "../../lib/internal/session/parked-exit.ts";
import { askQuit } from "../../lib/internal/session/quit-asker.ts";
import {
	restartCarried,
	startsAgainOn,
} from "../../lib/internal/session/restart-carries.ts";
import {
	logWritten,
	restartRefused,
} from "../../lib/internal/session/restart-checks.ts";
import {
	onTurnEnd,
	type TurnOver,
} from "../../lib/internal/session/turn-end.ts";
import {
	isCarriedShell,
	withinWatch,
} from "../../lib/internal/shell/carried.ts";
import { CALL_VARIABLE } from "../../lib/internal/shell/reap.ts";
import { writeWhole } from "../../lib/internal/write-whole.ts";
import { findJobHost, type JobHost } from "../../lib/jobs/host.ts";
import {
	endOwnHold,
	HELD_FOR_WAKE,
	keepOwnHold,
} from "../../lib/mesh/own-hold.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";
import { awakeNote } from "./awake.ts";
import { answerParkNow } from "./park-now.ts";
import { niriFocused, restartNamed, restartWith, shownIn } from "./restart.ts";
import { spokeAtIn, wroteLately } from "./spoke.ts";
import {
	type FailedPark,
	heldByFailure,
	ParkLeftHalfDone,
	undoPark,
} from "./undo.ts";

/**
 * Why a hosted conversation whose host can't park it stays awake.
 * Parking plain pi ends the whole process, which in a host is every
 * conversation it runs, so only a host that parks one conversation
 * (`Host.park`) lets it sleep.
 */
export const HOST_PARKS = "its host parks it";

/** Why a start again nobody asked for by hand is refused under `PI_PARK=off`. */
const KEPT_AS_IT_RUNS = "PI_PARK=off keeps it as it runs";

/** Why one is refused while the switch says `stay`, or can't be read. */
const SWITCH_STAYS =
	"the park switch holds every start again nobody asked for by hand";

/**
 * What every child host since 19 November is started with, naming its
 * slot (host/service/child.ts, `childSlot`); a shared host has none.
 */
const CHILD_KEY_ENV = "PI_HOST_CHILD_KEY";

/**
 * Tell the watch `current` answers of each turn's end, through the
 * session's one turn-end listener, saying whether pi asks the model
 * again for what the turn's tools answered.
 */
export function heedTurnEnds(
	pi: ExtensionAPI,
	current: () => Pick<Watch, "turnEnded"> | undefined,
): void {
	onTurnEnd(pi, (turn) => {
		current()?.turnEnded(asksAgain(turn));
	});
}

/**
 * Whether pi asks the model again after `turn` for what its tools
 * answered: they ran, it went as asked, and the listener said the run
 * goes on. A run stepped off after its last turn, as a tool that ends
 * the run makes it, would be woken at the drain's end with nothing to
 * carry on. A turn with no tools that pi follows with another carries a
 * queued message, so it's only looked at, as is a turn that can't say
 * whether the run goes on: neither steps off between turns.
 */
function asksAgain(turn: TurnOver): boolean {
	return (
		turn.toolResults.length > 0 &&
		turn.outcome === "completed" &&
		turn.endsRun === false
	);
}

/** The host this conversation runs in, when that host can park it alone. */
function parkingHost(): { park(sessionId: string): void } | undefined {
	const host = hosted();
	const park = host?.park;
	return host && park ? { park: (id) => park.call(host, id) } : undefined;
}

/**
 * The jobs that keep a conversation awake, named where its job host can
 * say which. Where its park would carry its bash calls (`carried`), a
 * call out within its watch holds it no longer; one past its time limit
 * or a day old, whose watch would wake it at once, still does, as do any
 * other job and an end not yet said. So does a heavy run (`isHeavy`): a
 * drain lists heavy runs only from conversations awake, so a parked
 * one's would be cut by a drained restart. A job host from before
 * `holds` counts every pending job.
 */
function jobsHolding(
	jobs: JobHost | undefined,
	carried: boolean,
	now: number,
): Pick<Holding, "jobs" | "heldBy"> {
	const pending = jobs?.pending?.() ?? 0;
	if (!jobs?.holds || !jobs.running) return { jobs: pending };
	const held = jobs.holds(
		carried
			? (work) => isCarriedShell(work) && withinWatch(work, now)
			: () => false,
	);
	const heavy = jobs
		.running()
		.filter(
			(job) => isHeavy(job.label) && !held.some((hold) => hold.id === job.id),
		);
	const heldBy = [...held, ...heavy];
	const unsaid = Math.max(0, pending - jobs.running().length);
	return {
		jobs: heldBy.length + unsaid,
		...(heldBy.length > 0 && unsaid === 0 ? { heldBy } : {}),
	};
}

/**
 * Whether this conversation's host is a background one, whose key ends
 * in its kind as `realm-background`, and parks it alone. Never on macOS:
 * on 21 November four Mac holders were lost as their sessions parked,
 * so a Mac keeps the usual limit until its holder survives a park.
 */
function inBackgroundHost(
	platform: NodeJS.Platform = process.platform,
): boolean {
	return (
		platform !== "darwin" &&
		parkingHost() !== undefined &&
		hosted()?.key.endsWith("-background") === true
	);
}

/** How often a session asks itself whether it may park. */
export const LOOK_EVERY_MS = 60_000;

/**
 * How long a look keeps what a room's launcher's program answered of
 * where a carried seat's start begins: each ask starts that program.
 * The seat asks afresh as it parks, whatever a look kept.
 */
const BEGINS_KEPT_MS = 5 * 60_000;

/** What parking is given of pi: its bus. */
export interface Bus {
	emit(channel: string, data: unknown): void;
	on(channel: string, handler: (data: unknown) => void): () => void;
}

/** The parts of a context parking reads and acts through. */
export type Parkable = Pick<
	ExtensionContext,
	| "hasUI"
	| "sessionManager"
	| "isIdle"
	| "hasPendingMessages"
	| "shutdown"
	| "cwd"
> & { readonly ui: Pick<ExtensionContext["ui"], "getEditorText"> };

/**
 * Why the idle clock parks no seat its room's node keeps: nothing but
 * a steer wakes one there yet, so a mesh message to it would wait
 * (KP0L6A's bound, 6 December, lifted on KP0L6A's word alone). A
 * seat the switch names by its session id is the one exception, as
 * off a room: that is how a wake is proved on one seat.
 */
export const ROOM_PARKS_ASKED =
	"on a room only its person's Park parks it, since no message would wake it there yet";

/**
 * What holds a park its room's node already marked the hold for: said
 * after what holds it, until the first moment nothing does.
 */
export const OWES_PARK =
	"its hold is marked parked, so it parks once nothing holds it";

/**
 * Why a room's seat isn't parked where its launcher keeps no
 * conversation across a start (`PI_ROOM_KEEPS_SESSIONS`): the reload
 * path refuses the same naming there for the same reason.
 */
export const ROOM_KEEPS_NONE =
	"its room keeps no conversation across a start, so a wake would open an empty one";

/** How long a quit waits on its room's node to end a hold it marked. */
const QUIT_ENDS_WITHIN_MS = 2_000;

/**
 * Whether this session is a seat on a room: a room tells its sessions
 * a worker socket. Never a conversation in a host, whose hold is the
 * host's, nor a pi a seat's command started, which inherits the
 * socket: its node finds the hold by the asker's forebears, so its
 * park would name and mark the seat's.
 */
function onRoom(env: NodeJS.ProcessEnv): boolean {
	return (
		!env[CALL_VARIABLE] &&
		workerSocket(env) !== undefined &&
		hosted() === undefined
	);
}

/**
 * Whether its room's node keeps this session's hold: its node names
 * what a wake starts and marks the hold parked when asked
 * (lib/mesh/own-hold.ts). So on a room, unless a holder named a wake
 * file and runs this very pi, `pid`, itself. A room's hold names one
 * too, and runs its seat through the room's fence program, in a pid
 * space of its own, where the holder's record can never name it and
 * may not be readable: on 7 December no seat on a proof room could
 * park for that.
 */
function keptByNode(env: NodeJS.ProcessEnv, pid: number): boolean {
	const wake = env[WAKE_ENV];
	return onRoom(env) && !(wake && heldDirectly(wake, pid));
}

/**
 * Whether this session may ever park: one its person sees, not a
 * subagent, and held by a holder that said where it watches for its
 * wake (`MYCELIUM_WAKE`), or by its room's node. A pi with no holder
 * that parked would just end.
 * In a host, only one that parks a conversation alone, which says where
 * it watches for the wake in the conversation's own environment.
 */
export function mayPark(
	ctx: Pick<ExtensionContext, "hasUI">,
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	if (hosted() && !parkingHost()) return false;
	return isPersons(ctx, env) && (Boolean(env[WAKE_ENV]) || onRoom(env));
}

/** Whether a session is one its person sees, rather than a subagent. */
function isPersons(
	ctx: Pick<ExtensionContext, "hasUI">,
	env: NodeJS.ProcessEnv,
): boolean {
	if (!ctx.hasUI) return false;
	return !(env.SUBAGENT_SUPERVISOR === "1" || env.SUBAGENT_RUN_ID);
}

/**
 * Say why a person's session that may never park stays awake: its host
 * parks it, or no holder said where it watches for a wake. Answers whether it said so, for the
 * caller to clear as the session ends.
 */
export function noteNeverParks(
	ctx: Pick<ExtensionContext, "hasUI" | "sessionManager">,
	env: NodeJS.ProcessEnv = process.env,
	folder?: string,
	now: () => number = Date.now,
): boolean {
	if (!isPersons(ctx, env)) return false;
	const inHost = hosted() !== undefined && !parkingHost();
	if (!inHost && (env[WAKE_ENV] || onRoom(env))) return false;
	// A session that never watches never sweeps, so it clears what dead
	// sessions left as it says its own.
	clearOutlivedAwake(folder);
	try {
		writeAwake(
			{
				session: ctx.sessionManager.getSessionId(),
				why: inHost ? HOST_PARKS : "no holder would wake it",
				since: new Date(now()).toISOString(),
				pid: process.pid,
			},
			folder,
		);
		return true;
	} catch {
		// A park folder that can't be written says nothing; the session runs.
		return false;
	}
}

/** Why a background conversation idle past its five minutes is awake, when its person's line is why. */
export const KEPT_BY_LINE =
	"its person wrote to it within the hour, so it waits as one a window views";

/** A session watched for parking. */
export interface Watch {
	/** Something happened in the session: count idle from now. */
	stirred(): void;
	/** A prompt for its person opened or closed. */
	prompting(open: boolean): void;
	/** Its person pressed a key, clicked or scrolled in its window. */
	present(): void;
	/**
	 * Its person wrote to it at `at`, typed to it or sent from the
	 * launcher: for an hour a background conversation waits as one a
	 * window views does (spoke.ts). It counts idle from now. Answers
	 * whether a line is weighed here at all, which only a background
	 * host's conversation does, so nothing else keeps one in its log.
	 */
	spoke(at: number): boolean;
	/** Look now whether it may park, and park it if so; answers why not. */
	look(): string | undefined;
	/**
	 * A turn ended, between its answer and the next ask of the model. While
	 * its host drains or its code is stale and no window views it, a run
	 * under way holds it no longer: it parks here, its wake written at once,
	 * and durable carries the run on in the next start, on current code.
	 * `asksAgain` ({@link heedTurnEnds}), pi asks the model again; a turn
	 * that ended the run is only looked at, since pi may not yet read as
	 * idle as it ends, and the next look parks it once it does. The host
	 * parks it just after this returns, so the next request may already
	 * have gone out. That relies on durable keeping an answer only once
	 * it's whole, so the cut-off request is asked again in the next start;
	 * no test here drives that race. Answers why not.
	 */
	turnEnded(asksAgain: boolean): string | undefined;
	/**
	 * End now for its holder to start it again at once on `sessionFile`,
	 * if nothing holds it; answers why not. A rollover asks it on the bus
	 * ({@link RESTART_ASK}), and the watch answers there too. `asked`, its
	 * person asked for it, so neither their being at its window holds it
	 * nor `PI_PARK=off` nor the switch's `stay`.
	 */
	restartInto(sessionFile: string, asked?: boolean): string | undefined;
	/**
	 * Park now, as its person asked from outside its window, however
	 * briefly it has been idle, if nothing else holds it; answers why not.
	 * The mesh asks it on the bus ({@link PARK_NOW_ASK}), and the watch
	 * answers there too.
	 */
	parkNow(): string | undefined;
	/**
	 * Whether this watch ended pi's process for its holder to start again,
	 * parked or restarting, rather than a host's conversation.
	 */
	endedItsProcess(): boolean;
	/**
	 * pi quits for good. Where its room's node marked its hold parked and
	 * the park is still owed, or is still being asked to, the node is
	 * asked to end the hold first, so the exit is an end rather than a
	 * park nothing lists. Not where its node was asked to start it again
	 * at once, which that exit does.
	 */
	quitting(): Promise<void>;
	/**
	 * Stop watching, as the session ends. An ask to park soon stays: a
	 * host's stop and a reload both go on as the same conversation, and an
	 * ask nobody answers lapses on its own.
	 */
	stop(): void;
}

/** What a watch is given, beyond the session. */
export interface WatchOptions {
	readonly env?: NodeJS.ProcessEnv;
	readonly switchPath?: string;
	readonly folder?: string;
	/** The folder a room's start made again reads its conversation from. */
	readonly startReads?: string;
	/**
	 * Put a room's launcher's question of where a start made again
	 * begins a carried session, to the program the launcher asks.
	 */
	readonly asksBegins?: (session: string) => string | undefined;
	readonly now?: () => number;
	/** pi's own arguments, which a holder naming no restart runs again. */
	readonly args?: readonly string[];
	/** Set the code pi exits with, once it exits. */
	readonly exitWith?: (code: number) => void;
	/** Look on a clock; false for tests that look by hand. */
	readonly clock?: boolean;
	/** This process, which its holder's record must name to park. */
	readonly pid?: number;
	/** The operating system it runs on, which a background limit weighs. */
	readonly platform?: NodeJS.Platform;
	/** When this process started, by `now`'s clock, which an old one parks sooner by. */
	readonly startedAt?: number;
	/**
	 * The app id of the window the desktop has focused, or null when it
	 * can't be told; asked only as a restart is weighed.
	 */
	readonly focusedWindow?: () => string | null;
	/**
	 * Start this process again in place on `sessionFile`, once pi exits,
	 * running `fallback` where it can't be.
	 */
	readonly restartWith?: (sessionFile: string, fallback: () => void) => void;
	/** Set the code pi exits with, from within its exit. */
	readonly setExitCode?: (code: number) => void;
	/**
	 * Told, as it parks, that this park judged the line its person wrote
	 * within the hour, for its log to say (spoke.ts).
	 */
	readonly judged?: (at: number) => void;
	/** Told, as it starts, the wake it noted where a park just ended (woke.ts). */
	readonly woke?: (wake: Wake) => void;
	/**
	 * Say a line in its window, from within its exit or as a park its
	 * node refused goes on; stdout unless given.
	 */
	readonly say?: (line: string) => void;
	/**
	 * Say a line to its person while pi runs on, as a park its node
	 * refused or put off does; `say` unless given, which writes under a
	 * live screen.
	 */
	readonly tell?: (line: string) => void;
	/** Keeps a room seat's own hold for a wake; `keepOwnHold` unless given. */
	readonly keepOwn?: typeof keepOwnHold;
	/**
	 * Has a room's node end the seat's hold, within so long;
	 * `endOwnHold` unless given.
	 */
	readonly endOwn?: (
		env: NodeJS.ProcessEnv,
		withinMs: number,
	) => Promise<string | undefined>;
	/**
	 * The desktop its window is closed through as it parks, under niri;
	 * this machine's unless given.
	 */
	readonly desk?: Desk;
	/**
	 * Sweep the markers a reboot outlived, and the awake notes a reboot
	 * or a dead process did, from `folder`; {@link sweepOutlived} unless
	 * given, which tests replace to see a failed sweep never stops a start.
	 */
	readonly sweep?: (folder: string | undefined) => void;
}

/**
 * How long since its person was last at a window before a restart may
 * blank it, as WCJQSG set on 10 November [e7c3cbbf]: never the window
 * Joel has focused, nor one he was in within ten minutes.
 */
export const UNWATCHED_MS = 10 * 60_000;

/**
 * Tell a holder that watches steers (`file`, from {@link STEERS_ENV})
 * where this session's land and which wake it, as the mesh said while
 * it parked. A holder told nothing wakes it for a steer only as a
 * running peer asks, within a minute, so a write that fails doesn't
 * hold up the park.
 */
function tellSteers(file: string, parking: Parking): void {
	if (file === "") return;
	try {
		tellHolderSteers(file, parking.steers);
	} catch {
		// Untold, its holder wakes it as a running peer asks: a minute on.
	}
}

/**
 * When the session last did anything, as its log says: the newest
 * message on its branch. A mesh note is no message, as it stirs nothing
 * once the session runs either.
 */
function lastMessageAt(ctx: Parkable): number | undefined {
	const branch = ctx.sessionManager.getBranch?.() ?? [];
	for (let at = branch.length - 1; at >= 0; at -= 1) {
		const entry = branch[at];
		if (entry?.type !== "message") continue;
		const when = Date.parse(entry.timestamp);
		return Number.isNaN(when) ? undefined : when;
	}
	return undefined;
}

/**
 * Clear the awake notes and park markers that outlived what wrote them.
 * The notes go first: their sweep never throws, so a marker sweep that
 * fails still leaves them true.
 */
function sweepOutlived(folder: string | undefined): void {
	clearOutlivedAwake(folder);
	clearOutlivedParks(folder);
}

/**
 * Watch this session, clearing any marker an earlier park left, and any
 * marker or awake note on the machine that outlived what wrote it.
 */
export function watch(
	ctx: Parkable,
	bus: Bus,
	options: WatchOptions = {},
): Watch {
	const now = options.now ?? Date.now;
	const startedAt = options.startedAt ?? now() - process.uptime() * 1000;
	const env = options.env ?? process.env;
	const pid = options.pid ?? process.pid;
	// Kept by its room's node, which wakes its hold itself: the wake
	// file a room's hold names is not this pi's to write or to name.
	const room = keptByNode(env, pid);
	const wake = room ? "" : (env[WAKE_ENV] ?? "");
	// Nor is the again file: a restart asked there is refused as it was
	// before a room's hold named one, since only its node starts it again.
	const again = room ? "" : (env[AGAIN_ENV] ?? "");
	const args = options.args ?? process.argv.slice(2);
	const session = ctx.sessionManager.getSessionId();
	// Only a launcher that says it begins a carried session's start
	// where it arrived is asked where; a look keeps its answer a while.
	const asksBegins = options.asksBegins ?? askBegins;
	const begins = (asks: BeginsCarried["asks"]): BeginsCarried | undefined =>
		env[BEGINS_CARRIED_ENV] === "1" ? { session, asks } : undefined;
	const lookBegins = begins(askedWithin(asksBegins, BEGINS_KEPT_MS, now));
	const folder = options.folder;
	// Markers a reboot outlived name sessions no holder will wake. Swept
	// first, so a marker of its own the sweep puts back from aside is read
	// as the wake it was and cleared with the rest (F21, F25, F30 of
	// #2521's second round, F38 of its third). Whatever the sweep fails
	// on, this session's own marker is still read and cleared below, so
	// a failed sweep never keeps it parked (F39); a clear that fails on
	// its own still fails the start, as it always has (F7 on #2535).
	try {
		(options.sweep ?? sweepOutlived)(folder);
	} catch {
		// What it couldn't sweep stays for the next start's sweep.
	}
	// Started again, it is parked no more; its holder clears the wake.
	const marker = readParked(session, folder);
	const woke = marker !== undefined;
	// Kept for a day, so how often a park rule wakes its sessions can be
	// counted, and how long each rested.
	if (marker) {
		try {
			const host = hosted()?.key;
			const wake = noteWake(
				session,
				{
					parkedAt: marker.parkedAt,
					afterMs: marker.afterMs,
					goesOn: marker.goesOn,
					...(host ? { host } : {}),
				},
				folder,
				now,
			);
			options.woke?.(wake);
		} catch {
			// A wake it couldn't note or say is one fewer counted, never a
			// start that fails with its marker still saying it is parked.
		}
	}
	clearParked(session, folder);
	// Woken, it was asked to park soon and did; the node asks again should
	// its machine still read over.
	if (woke) clearEase(session, folder);
	if (woke) bus.emit(SESSION_WOKEN, { session });
	// Idle counts from its log, not from this start: every install that
	// moves reloads every session, and on 6 November installs moved about
	// every half hour, so a clock started here never reached its hour. A
	// session just woken counts from now, or a key that woke it, with
	// nothing sent yet, would see it park again within a minute.
	let last = woke ? now() : Math.min(now(), lastMessageAt(ctx) ?? now());
	// Its person last wrote to it, as its log says, so a reload or a
	// wake starts this watch knowing it. A park that judged it is in the
	// log too, and ends it there (spoke.ts).
	let spokeAt = spokeAtIn(ctx.sessionManager.getBranch?.() ?? [], now());
	// Whether its person's line is all that keeps it past the five
	// minutes a background conversation waits, for its note to say.
	let lineKeeps = false;
	let prompts = 0;
	let parked = false;
	// Ended pi's own process, as a host's conversation never does.
	let endedProcess = false;
	let failed: FailedPark | undefined;
	// A park its room's node marked the hold for, not yet made.
	let owed:
		| { afterMs: number | undefined; sessionFile: string; stands: string }
		| undefined;
	// Its node is being asked to name and mark the hold, not yet answered.
	let asking = false;
	// Why its node refused its person's last Park, until its node
	// answers their next.
	let refusal: string | undefined;
	// Its node was asked to start it again at once (reload-workflow's
	// room.ts), which says so here and unsays it where the quit didn't hold.
	let startingAgain: RestartAsk | undefined;
	// The watch was stopped: a reload in place, a switch of session, a quit.
	let stopped = false;
	// The windows the park under way closed, for a take-back to say.
	let closedWindows = 0;
	// Its person was last at its window, as far as this process saw.
	let presentAt = Number.NEGATIVE_INFINITY;
	// The watch began, which a roll counts as its person's last presence,
	// since the reload an install move brings starts it afresh under a
	// person who may still be there.
	const watchedFrom = now();
	// `carries`: a start again on its own log, which takes its bash
	// calls with it (lib/internal/session/restart-carries.ts).
	const holding = (carries = false): Holding => ({
		agentIdle: ctx.isIdle(),
		pendingMessages: ctx.hasPendingMessages(),
		...jobsHolding(
			findJobHost(bus),
			carries ||
				(inBackgroundHost(options.platform) &&
					hosted()?.carries?.(session) === true &&
					// A roll carries them under a window too, since the window
					// follows the conversation onto its fresh child.
					(hosted()?.viewed?.(session) !== true ||
						hosted()?.rolling?.(session) === true)),
			now(),
		),
		prompting: prompts > 0,
		typed: ctx.ui.getEditorText().trim() !== "",
	});
	// The windows its holder shows it in, which close as it parks: none
	// off niri, and none in a host, which keeps its conversations' windows.
	const closable = (): readonly HeldWindow[] => {
		if (!onNiri(env) || parkingHost()) return [];
		return heldWindowsOf(holderRecord(wake)) ?? [];
	};
	const desk = (): Desk => options.desk ?? machineDesk(folder);
	const unheld = (): string | undefined => {
		if (room) return undefined;
		if (wake === "") return "no holder would wake it";
		// A host holds its conversations itself, in its own process.
		if (parkingHost()) return undefined;
		if (!heldDirectly(wake, pid)) {
			return "its holder runs it through another program";
		}
		return undefined;
	};
	// Why a park under a window waits, or nothing: parking stops pi's
	// screen, so an open panel, a gate or a draft in the person's own
	// editor would go with it, whatever the park is for.
	const screenBusy = (): string | undefined => {
		const host = hosted();
		if (host?.viewed?.(session) !== true) return undefined;
		return host.rests?.(session) === false
			? "its screen isn't at rest"
			: undefined;
	};
	// Why a roll under a window waits, or nothing: its window follows it
	// onto a fresh child and redraws, losing an open panel, a gate or a
	// draft in the person's own editor, so it waits for the rest a host
	// restart waits for, and for its person to have left it as long as a
	// restart in place waits (UNWATCHED_MS). Waiting, it parks as any
	// conversation a window views does.
	const rollWaits = (): string | undefined => {
		const busy = screenBusy();
		if (busy !== undefined || hosted()?.viewed?.(session) !== true) return busy;
		// A host that can't say its screen rests, as one started before it
		// could, may hold a draft: it parks at its usual time instead.
		if (hosted()?.rests === undefined)
			return "its host can't say its screen rests";
		return now() - Math.max(presentAt, watchedFrom) < UNWATCHED_MS
			? "its person was at its window in the last ten minutes"
			: undefined;
	};
	// How long it waits idle before it parks: not at all while its host
	// drains for a restart, since on 16 November the background host's 17
	// conversations took turns that overlapped for over an hour, and no
	// moment came with none running. Nor while its host's code is stale,
	// since on 22 November 15 children ran host code 34 hours old, and its
	// next wake starts it on current code. PI_PARK=off keeps it awake still.
	const dueAfterMs = (): number | undefined => {
		lineKeeps = false;
		const usual = parkAfterMs(session, options.env, options.switchPath);
		if (env[PARK_ENV] === "off") return usual;
		if (parkingHost()) {
			if (hosted()?.draining?.(session) === true) return 0;
			if (hosted()?.rolling?.(session) === true && rollWaits() === undefined)
				return 0;
			if (!inBackgroundHost(options.platform)) return usual;
			// One a window views may be read by the person, whose next key
			// would wait out its wake, so it waits as an attended one does,
			// asked to ease or not.
			if (hosted()?.viewed?.(session) === true) return usual;
			// Asked to ease while its machine reads over, nobody watching, it
			// parks two minutes idle, unless the switch says `off`: memory
			// alone outranks a line its person wrote.
			if (!switchOff(options.switchPath) && isEased(session, folder, now()))
				return EASED_PARK_AFTER_MS;
			if (usual === undefined) return usual;
			// Nobody watches a background conversation wake, and what it holds
			// goes as it parks: its own process in a child, its share of the
			// host's in the host. One its person wrote to within the hour
			// they may come back to, so it waits as one a window views.
			lineKeeps =
				wroteLately(spokeAt, now()) && usual > BACKGROUND_PARK_AFTER_MS;
			return lineKeeps ? usual : Math.min(usual, BACKGROUND_PARK_AFTER_MS);
		}
		if (usual === undefined) return usual;
		// A plain pi parks sooner once its process is old, since its wake
		// starts a fresh one.
		return now() - startedAt >= OLD_PI_MS
			? Math.min(usual, OLD_PARK_AFTER_MS)
			: usual;
	};
	const end = () => {
		parked = true;
		// Parked, it has done what an ask to park soon asked.
		clearEase(session, folder);
		// A host parks this conversation alone, keeping its window and wake.
		const host = parkingHost();
		if (host) {
			host.park(session);
			return;
		}
		endedProcess = true;
		sayParked(env, options.pid ?? process.pid);
		(options.exitWith ?? exitWith)(PARKED_EXIT);
		askQuit("park-workflow, parking");
		void ctx.shutdown();
	};
	// Whether a run under way may step off at a turn's end: its host drains
	// or its code is stale, so the start that wakes it runs current code,
	// and no window views it, where the person would see the run stop; and
	// its host would hold the wake it leaves, rather than wake it here at
	// once, as past a drain's ceiling. Answers why not.
	const moving = (): boolean => {
		const host = hosted();
		return (
			host?.draining?.(session) === true || host?.rolling?.(session) === true
		);
	};
	const keepsRunning = (): string | undefined => {
		const host = hosted();
		if (!(host && parkingHost())) return "no host parks it mid-run";
		if (host.viewed?.(session) === true) return "a window views its run";
		if (!moving()) return "its host neither drains nor rolls";
		// A child older than wakeHeld, its watch reloaded onto this one,
		// holds every wake while its host drains and none while it only
		// rolls: its drain says, since a child never passes a ceiling. A
		// shared host does, letting wakes through while its drain stands,
		// so one older than wakeHeld keeps its runs going.
		const held = host.wakeHeld
			? host.wakeHeld(session)
			: Boolean(env[CHILD_KEY_ENV]) && host.drains?.() === true;
		return held ? undefined : "its host would wake it again here at once";
	};
	// The person's Park counts no idle time, only what holds it, so long
	// as parking is on at all.
	// On a room the idle rule is off whatever the switch says, so only
	// the switch's `off` and `PI_PARK=off` refuse the person there.
	const askedAfterMs = (): number | undefined => {
		const off = room
			? env[PARK_ENV] === "off" || switchOff(options.switchPath)
			: dueAfterMs() === undefined;
		return off ? undefined : 0;
	};
	const say = (line: string): void =>
		(
			options.say ?? ((said: string) => process.stdout.write(`\r\n${said}\r\n`))
		)(line);
	const tell = (line: string): void => (options.tell ?? say)(line);
	// A park its room's node keeps: the node names what a wake starts and
	// marks the hold before anything says it parks, so a refusal leaves
	// nothing said and the session goes on.
	const throughNode = async (
		afterMs: number | undefined,
		sessionFile: string,
	): Promise<void> => {
		let stands: string | undefined;
		asking = true;
		try {
			stands = await (options.keepOwn ?? keepOwnHold)({
				env,
				cwd: ctx.cwd,
				command: againCommand(
					session,
					restartCommand(session, args, "pi").slice(3),
				),
			});
		} catch (error) {
			parked = false;
			// A watch stopped meanwhile says nothing more of this session.
			if (stopped) return;
			refusal = messageOf(error);
			// Held as any failed park is, so the clock that parks a seat the
			// switch names asks its node again half an hour on, not each look.
			failed = { at: now(), error };
			tell(`It wasn't parked, and goes on here: ${refusal}.`);
			note(roomWaits());
			return;
		} finally {
			asking = false;
		}
		parked = false;
		// Stopped meanwhile, it parks nothing: at a quit its node was asked
		// to end the hold, and a reload in place or a switch of session
		// loses the park owed (README).
		if (stopped) return;
		failed = undefined;
		owed = { afterMs, sessionFile, stands: stands ?? HELD_FOR_WAKE };
		const why = settle(true);
		if (why === undefined) return;
		tell(`Not parked yet: ${why}.`);
		note(why);
	};
	// What the idle clock says of a room's seat: only its person parks
	// it, and why its node refused when they last asked.
	const roomWaits = (): string =>
		refusal === undefined
			? ROOM_PARKS_ASKED
			: `${ROOM_PARKS_ASKED}; its last wasn't made: ${refusal}`;
	// Its node marked its hold, and nothing takes that mark back: its
	// next exit parks it, whatever the code and however far off (VTE40Q,
	// 6 December). So it parks at the first moment nothing holds it, a
	// turn or a typed line begun while the node was asked, or what
	// another extension refuses a park for, such as a carry begun since,
	// and says nothing as parked until then. A marker that couldn't be
	// written holds the clock's tries, not its person's Park. Answers
	// what holds it.
	const settle = (asked = false): string | undefined => {
		const owing = owed;
		if (owing === undefined) return undefined;
		const stuck = asked ? undefined : heldByFailure(failed, now());
		if (stuck !== undefined) return stuck;
		const ask: ParkAsk = { session, refusals: [] };
		bus.emit(PARK_ASK, ask);
		const held = whatHolds(holding()) ?? ask.refusals[0];
		if (held !== undefined) return `${held}; ${OWES_PARK}`;
		owed = undefined;
		try {
			judge(true, owing.afterMs);
			mark(false, owing.afterMs, owing.sessionFile, []);
			end();
			return undefined;
		} catch (error) {
			owed = owing;
			let thrown = error;
			try {
				takeBack(error);
			} catch (after) {
				thrown = after;
			}
			return `${messageOf(thrown)}; ${owing.stands}`;
		}
	};
	// A check answers what would refuse a park once the run settles, and
	// parks nothing, writing nothing its holder would read.
	const decide = (
		goesOn = false,
		asked = false,
		check = false,
	): string | undefined => {
		if (parked) return "parking already";
		// Its hold is marked already: nothing is asked again, of anyone.
		if (owed !== undefined) return check ? undefined : settle(asked);
		// The switch naming this very seat parks it on the clock, as off
		// a room; `on` alone parks none there.
		if (room && !asked && !switchNames(session, options.switchPath)) {
			return roomWaits();
		}
		if (room && env[KEEPS_SESSIONS_ENV] !== "1") return ROOM_KEEPS_NONE;
		// One a carry brought: its node would wake it as a bare id, which
		// finds no conversation where its record lies (laid.ts).
		const misses = room
			? startMisses(
					ctx.sessionManager.getSessionFile(),
					options.startReads,
					lookBegins,
				)
			: undefined;
		if (misses !== undefined) return misses;
		// A drain or a roll waits on this park to restart its host, so a
		// failure holds only the clock's own tries.
		const stuck = asked || moving() ? undefined : heldByFailure(failed, now());
		if (stuck !== undefined) return stuck;
		// A watch begun before a host was installed still never ends it.
		if (hosted() && !parkingHost()) return HOST_PARKS;
		const ask: ParkAsk = {
			session,
			refusals: [],
			...(goesOn ? { goesOn: true } : {}),
			...(check ? { check: true } : {}),
		};
		const afterMs = asked ? askedAfterMs() : dueAfterMs();
		// Others are asked only once it is due, since asking reads the board.
		if (afterMs !== undefined && now() - last >= afterMs) {
			bus.emit(PARK_ASK, ask);
		}
		const still = {
			...holding(),
			// Between turns, the run holds nothing the next start loses; a
			// check is asked of a run about to be stopped.
			...(goesOn || check ? { agentIdle: true } : {}),
			afterMs,
			refusals: ask.refusals,
		};
		const why = whyNotPark({ ...still, idleMs: now() - last });
		// Idle past a background conversation's five minutes and short of
		// its usual limit, with nothing else holding it, it is their line
		// that keeps it: a run, a job or a draft says itself instead.
		if (
			!asked &&
			lineKeeps &&
			afterMs !== undefined &&
			now() - last < afterMs &&
			now() - last >= BACKGROUND_PARK_AFTER_MS &&
			whyNotPark({ ...still, idleMs: afterMs }) === undefined
		) {
			return KEPT_BY_LINE;
		}
		if (why !== undefined) return why;
		// Its person asking is the moment, as for the windows below.
		const busy = asked || !parkingHost() ? undefined : screenBusy();
		if (busy !== undefined) return busy;
		const away = unheld();
		if (away !== undefined) return away;
		const sessionFile = ctx.sessionManager.getSessionFile() ?? "";
		// Naming its next start tells its holder, so a check asks only what
		// refuses it for certain; its first answer has yet to write its log.
		if (check) {
			return room || parkingHost()
				? undefined
				: restartRefused(again, args, session, sessionFile);
		}
		// A host wakes it from its log as it resumes it; plain pi's holder
		// has to be told how to start it again.
		const unnamed =
			room || parkingHost()
				? logWritten(sessionFile)
				: restartNamed(again, args, session, sessionFile, env);
		if (unnamed !== undefined) return unnamed;
		if (room) {
			// Asked afresh as it goes: what a look kept may be minutes old.
			const missesNow = startMisses(
				ctx.sessionManager.getSessionFile(),
				options.startReads,
				begins(asksBegins),
			);
			if (missesNow !== undefined) return missesNow;
			parked = true;
			// What its node answered is said by then; a context gone stale
			// under a stopped watch throws, and is no longer this one's.
			void throughNode(afterMs, sessionFile).catch(() => undefined);
			return undefined;
		}
		// Asked last, since it reads the screen: a window Joel is at or can
		// see keeps its session awake rather than closing.
		// Its person asking is the moment, as a restart they ask for is,
		// though leaving the screen still keeps a window they clicked into.
		const windows = closable();
		const seen = asked ? undefined : inSight(windows, desk());
		if (seen !== undefined) return seen;
		// Woken as it parks: a drain or a stale host holds the wake until it
		// ends, and the next start carries the run on. Written before the
		// park, since the host reads a wake written ahead of its watch.
		if (goesOn) {
			try {
				writeWhole(
					wake,
					JSON.stringify({ session, at: new Date(now()).toISOString() }),
				);
			} catch (error) {
				// Unwoken, it would rest mid-run until a message came, so it
				// stays awake and its run goes on here.
				return `its wake couldn't be written: ${whyWriting(wake, error)}`;
			}
		}
		try {
			judge(asked, afterMs);
			mark(goesOn, afterMs, sessionFile, windows);
			end();
		} catch (error) {
			takeBack(error);
		}
		return undefined;
	};
	// Still up, it reads as awake again, and a later park may go.
	const takeBack = (error: unknown): never => {
		const saidToHolder = endedProcess;
		parked = false;
		endedProcess = false;
		const pid = options.pid ?? process.pid;
		const windowsClosed = closedWindows;
		closedWindows = 0;
		const half = { session, folder, wake, windowsClosed };
		try {
			return undoPark(error, { ...half, saidToHolder, env, pid, bus });
		} catch (thrown) {
			// What it threw, so the clock's hold says any part left standing.
			failed = { at: now(), error: thrown };
			throw thrown;
		}
	};
	// A park that judged it ends what its person's line gave it, said in
	// its log so no later start reads the line back: their own Park, an
	// ask to ease or the idle rule. One its host's drain or roll made,
	// waiting no idle time at all, judged nothing and leaves it standing.
	const judge = (asked: boolean, afterMs: number | undefined): void => {
		const moved = !asked && afterMs === 0 && moving();
		if (moved || !wroteLately(spokeAt, now())) return;
		spokeAt = undefined;
		try {
			options.judged?.(now());
		} catch {
			// Unsaid, the line is read back at a later start and may keep it
			// half an hour once more; the park itself still goes ahead.
		}
	};
	// Say it parks, to the mesh and in its marker, before its holder ends it.
	const mark = (
		goesOn: boolean,
		afterMs: number | undefined,
		sessionFile: string,
		windows: readonly HeldWindow[],
	): void => {
		closedWindows = 0;
		// Its room's node wakes its hold itself, so no wake file is said.
		const parking: Parking = {
			session,
			addresses: [],
			...(room ? {} : { wake }),
		};
		bus.emit(PARKING, parking);
		// A host watches its conversations' inboxes itself (host/engine),
		// and a room's node wakes its hold for a steer itself: the file its
		// hold names lies in the node's own folder, which a seat can't write.
		if (!parkingHost() && !room) tellSteers(env[STEERS_ENV] ?? "", parking);
		const marker: Parked = {
			session,
			sessionFile,
			cwd: ctx.cwd,
			addresses: parking.addresses,
			...(parking.quest ? { quest: parking.quest } : {}),
			parkedAt: new Date(now()).toISOString(),
			// What it parked under, so a drain's wakes aren't the rule's churn.
			...(afterMs === undefined ? {} : { afterMs }),
			pid: process.pid,
			wake,
			...(goesOn ? { goesOn: true } : {}),
		};
		writeParked(marker, folder);
		// Its holder outlives the window; whatever stays open stays parked,
		// its marker saying why, so a sleeper's window still there explains
		// itself.
		if (windows.length > 0) {
			const left = leftOf(leaveScreen(session, windows, desk()));
			closedWindows = left.closed.length;
			writeParked({ ...marker, windows: left }, folder);
			// Every window it showed in is closed, each found unfocused as it
			// went, so its presence may say it is out of sight, which is all
			// a node reads of a sleeper. One left open says nothing: what the
			// desktop said before may no longer be so.
			if (left.closed.length === windows.length) {
				const unseen: ParkOutOfSight = { session };
				bus.emit(PARK_OUT_OF_SIGHT, unseen);
			}
		}
	};
	// Whether its person may be looking: the blank a restart leaves for
	// a few seconds is a bump only where nobody sees it.
	const watched = (): string | undefined => {
		if (now() - presentAt < UNWATCHED_MS) {
			return "its person was at its window in the last ten minutes";
		}
		const windows = shownIn(wake);
		if (windows === undefined) return "its holder doesn't say where it shows";
		if (windows.length === 0) return undefined;
		const focused = (options.focusedWindow ?? niriFocused)();
		if (focused === null)
			return "the desktop can't say which window is focused";
		if (windows.some((id) => id === "" || id === focused)) {
			return "its window may be the one focused";
		}
		return undefined;
	};
	// Not a park: no marker, since it starts again at once, in place, or
	// else through its holder, on the wake it writes itself. So it goes
	// where the switch or the default leaves parking off: on 7 December
	// 19 sessions on one machine kept code whose links had moved for that
	// alone [a10f592b]. PI_PARK=off holds it, as it holds a session
	// through its host's drain, and so does a line `stay` in the switch,
	// which a person can write while sessions run; neither holds one
	// its person asks for by hand.
	/** Whether `log` is the log this session runs on now. */
	const runsOn = (log: string): boolean => {
		try {
			return ctx.sessionManager.getSessionFile() === log;
		} catch {
			// A context gone stale names no log: nothing is carried.
			return false;
		}
	};
	const restartInto = (fresh: string, asked = false): string | undefined => {
		if (parked) return "parking already";
		if (hosted()) return HOST_PARKS;
		if (!asked && env[PARK_ENV] === "off") return KEPT_AS_IT_RUNS;
		if (!asked && switchStays(options.switchPath)) return SWITCH_STAYS;
		const ask: ParkAsk = { session, refusals: [], restart: true };
		bus.emit(PARK_ASK, ask);
		// On the log it runs on, the start reads what this quit writes of
		// its bash calls and takes them up, so one out within its watch
		// holds it no longer. A rollover's fresh log is another log, whose
		// start would read nothing of them: there every job holds.
		// Only where the job workflow on this bus says it carries them:
		// one loaded from before it would stop them at the quit, unsaid.
		const carries = runsOn(fresh) && restartCarried(bus, session);
		const why = whatHolds(holding(carries)) ?? ask.refusals[0] ?? unheld();
		if (why !== undefined) return why;
		if (!existsSync(fresh)) return "its fresh log isn't written";
		// A holder that takes no command would run the one that opened the
		// log just left.
		if (again === "") return "its holder would start it on the log it left";
		const lost = flagsLost(args);
		if (lost.length > 0) return `starting again would drop ${lost.join(", ")}`;
		// Its person asking is the settled moment a restart waits for.
		const seen = asked ? undefined : watched();
		if (seen !== undefined) return seen;
		// Named before pi ends, as a park names it, so whatever starts it
		// next opens the fresh log: one that couldn't be named would wake
		// at a key on the log it left, or as a new conversation, so it
		// stays. The holder reads it only once its program ends, so a
		// restart in place still shows it no exit.
		try {
			writeWhole(again, JSON.stringify(holderCommand(fresh, args, env)));
		} catch (error) {
			return `its holder couldn't be told how to start it again: ${whyWriting(again, error)}`;
		}
		const throughHolder = () => {
			// Its holder starts the named command at once when woken. Unwoken,
			// the window stays parked and a key starts it, still on the fresh
			// log, as the window says.
			try {
				writeFileSync(
					wake,
					`${JSON.stringify({ session, restart: fresh, at: new Date(now()).toISOString() })}\n`,
				);
			} catch (error) {
				(
					options.say ??
					((line: string) => process.stdout.write(`\r\n${line}\r\n`))
				)(
					`It stays parked until a key starts it again, since its holder couldn't be woken: ${whyWriting(wake, error)}.`,
				);
			}
			const setCode =
				options.setExitCode ??
				((code: number) => {
					process.exitCode = code;
				});
			setCode(PARKED_EXIT);
		};
		parked = true;
		endedProcess = true;
		// Said now, so a shutdown that hangs and ends by a signal before
		// the exit, or an execve that aborts, still leaves its holder a
		// park, as a park says it. Replaced in place, the pi it becomes
		// takes it back as it loads (takeBackRestartPark), since its holder
		// saw no exit and never clears it.
		sayParked(env, options.pid ?? process.pid);
		// Marked as its exit is armed, past every refusal: from here each
		// quit of this process starts `fresh` again, so one on that log
		// carries its calls however long it takes to come.
		startsAgainOn(fresh);
		(options.restartWith ?? restartWith)(fresh, throughHolder);
		askQuit("park-workflow, restarting onto fresh code");
		void ctx.shutdown();
		return undefined;
	};
	const parkNow = (): string | undefined => {
		const why = decide(false, true);
		note(why);
		return why;
	};
	const unparked = bus.on(PARK_NOW_ASK, (data) => {
		if (!isParkNowAsk(data) || data.session !== session) return;
		answerParkNow(data, () => decide(false, true, true), parkNow);
	});
	const unrefused = bus.on(PARK_REFUSED_EVENT, (data) => {
		if (!isParkRefused(data) || data.session !== session || !parked) return;
		try {
			takeBack(new Error(data.why));
		} catch (error) {
			// The person's Park answered parked, so its note says at once why
			// it runs on, rather than at the clock's next look.
			note(heldByFailure(failed, now(), moving()));
			// Its host already said why it runs on; pi's bus says what a
			// listener throws, so only what may still read parked goes there.
			if (error instanceof ParkLeftHalfDone && error.readsParked) throw error;
		}
	});
	const unasked = bus.on(RESTART_ASK, (data) => {
		if (!isRestartAsk(data) || data.session !== session) return;
		// Arranged already: a room's seat asked its node to start it again
		// and says so for the mesh to hear (reload-workflow's room.ts).
		if (data.restarting === true) {
			startingAgain = data;
			return;
		}
		const why = restartInto(data.sessionFile, data.asked === true);
		if (why === undefined) data.restarting = true;
		else data.why = why;
	});
	const note = awakeNote(session, folder, now, options.pid ?? process.pid);
	const look = (): string | undefined => {
		const why = decide();
		note(why);
		return why;
	};
	const turnEnded = (asksAgain: boolean): string | undefined => {
		if (!asksAgain || ctx.isIdle()) return look();
		// Not noted: a look between turns says why it waits, as before.
		const running = keepsRunning();
		if (running !== undefined) return running;
		const why = decide(true);
		note(why);
		return why;
	};
	const clock =
		options.clock === false
			? undefined
			: setInterval(() => {
					try {
						look();
					} catch {
						// A session switched out from under its clock is no longer
						// this one's to park; the next start watches afresh.
					}
				}, LOOK_EVERY_MS);
	clock?.unref?.();
	return {
		stirred() {
			last = now();
		},
		prompting(open) {
			prompts = Math.max(0, prompts + (open ? 1 : -1));
			last = now();
		},
		present() {
			presentAt = now();
		},
		spoke(at) {
			last = now();
			if (!inBackgroundHost(options.platform)) return false;
			const said = Math.min(at, now());
			spokeAt = Math.max(spokeAt ?? said, said);
			return true;
		},
		look,
		turnEnded,
		restartInto,
		parkNow,
		endedItsProcess: () => endedProcess,
		async quitting() {
			// Its node may be marking the hold as pi quits: an end asked now
			// makes that exit an end whichever answer comes.
			if (owed === undefined && !asking) return;
			// That exit starts it again, as its node was asked to.
			if (startingAgain?.restarting === true) return;
			owed = undefined;
			const why = await (
				options.endOwn ??
				((of: NodeJS.ProcessEnv, withinMs: number) =>
					endOwnHold(of, undefined, withinMs))
			)(env, QUIT_ENDS_WITHIN_MS);
			if (why === undefined) return;
			say(
				`Its hold is marked parked and its node wouldn't end it (${why}), so this exit parks it and a wake starts this session again.`,
			);
		},
		stop() {
			stopped = true;
			unasked();
			unparked();
			unrefused();
			clearInterval(clock);
			note(undefined);
		},
	};
}
