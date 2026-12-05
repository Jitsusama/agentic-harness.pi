/**
 * A room's seat follows the harness its node lays: when the node's
 * harness link leads to another harness than the one this pi runs, the
 * seat asks its node to start it again on its own conversation, between
 * runs, and quits as parked (see lib/internal/reload/laid.ts for why a
 * reload can't do it, and for the ask).
 *
 * It asks only where the room's launcher says it keeps a seat's
 * conversation across a start, since one started again anywhere else
 * opens an empty conversation; and only once nothing would be lost: no
 * run under way, no background job out, no work being carried. An idle
 * seat waits its place in the spread the install's follower keeps, so a
 * room's seats start again one after another. A seat its node can't
 * start again keeps the code it runs and says why once, in its log.
 *
 * A start that came back on another harness than the one laid is not
 * asked for again: the entry it left names what was laid, and a seat
 * that finds the same still laid and still not running stays as it is,
 * or it would start again every look.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted, sessionCell } from "../../lib/core/session/index.ts";
import { carryUnderWay } from "../../lib/internal/carry/under-way.ts";
import {
	FOLLOW_ENV,
	SPREAD_MS,
	spreadOf,
	type Unwatch,
} from "../../lib/internal/reload/follow.ts";
import {
	type AgainAnswer,
	askAgain,
	fromBeforeAgain,
	KEEPS_SESSIONS_ENV,
	LAID_HARNESS,
	laidElsewhere,
} from "../../lib/internal/reload/laid.ts";
import type { Loaded } from "../../lib/internal/reload/loaded.ts";
import { whatHolds } from "../../lib/internal/session/free.ts";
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
import { logWritten } from "../../lib/internal/session/restart-checks.ts";
import { findJobHost } from "../../lib/jobs/host.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";
import {
	type Follower,
	HELD_MS,
	isSubagent,
	RESTARTING_ENTRY,
	WAITING_ENTRY,
} from "./follow.ts";

/** How often the seat reads its node's harness link. */
const LOOK_EVERY_MS = 30_000;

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

/** A room's seat following its node's link. */
export interface RoomFollower extends Follower {
	/** Whether it has ended this pi for its hold to start it again. */
	leaving(): boolean;
}

/** What the follower takes from its room, each replaceable by a test. */
export interface RoomOptions {
	readonly env?: NodeJS.ProcessEnv;
	/** The node's harness link. */
	readonly link?: string;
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
	/** End this pi as parked, for its hold to start the command named. */
	readonly quit?: (ctx: ExtensionContext) => void;
}

/**
 * Follow the harness this room's node lays. Returns nothing where this
 * pi is no room's seat: off a room, in a host, in a subagent, with no
 * screen, or told not to follow.
 */
export function followLaid(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	running: () => Loaded,
	{
		env = process.env,
		link = LAID_HARNESS,
		spreadMs = SPREAD_MS,
		lookMs = LOOK_EVERY_MS,
		heldMs = HELD_MS,
		now = Date.now,
		args = process.argv.slice(2),
		ask = askAgain,
		quit = quitAsParked,
	}: RoomOptions = {},
): RoomFollower | undefined {
	stopFollowingLaid(ctx);
	const socket = workerSocket(env);
	if (
		socket === undefined ||
		hosted() !== undefined ||
		!ctx.hasUI ||
		isSubagent(env) ||
		env[FOLLOW_ENV]?.trim() === "off"
	) {
		return undefined;
	}
	const session = ctx.sessionManager.getSessionId();
	const place = spreadOf(session, spreadMs);
	// When this runtime first saw another harness laid, the start of an
	// idle seat's place in the spread.
	let heardAt: number | undefined;
	// Not asked again before this, after a refusal that may pass.
	let retryAt = 0;
	let asking = false;
	// The node can't be asked at all, or this pi is on its way out.
	let done = false;
	let leaving = false;

	const said = new Set<string>();
	const sayWhy = (reason: string, data: Record<string, unknown>) => {
		if (said.has(reason)) return;
		said.add(reason);
		try {
			pi.appendEntry(WAITING_ENTRY, {
				reason,
				...data,
				at: new Date().toISOString(),
			});
		} catch {
			// A stale runtime has no log to write to.
		}
	};

	// What starting again now would lose, if anything: a run, a message
	// not yet read, a job out, words typed, work carried or moving.
	const held = (settled: boolean): string | undefined =>
		whatHolds({
			agentIdle: settled || ctx.isIdle(),
			pendingMessages: ctx.hasPendingMessages(),
			jobs: findJobHost(pi.events)?.pending?.() ?? 0,
			prompting: false,
			typed: ctx.ui.getEditorText().trim() !== "",
		}) ?? heldElsewhere(session);

	const startAgain = async (laid: string) => {
		asking = true;
		try {
			const sessionFile = ctx.sessionManager.getSessionFile();
			const unwritten = logWritten(sessionFile ?? "");
			if (sessionFile === undefined || unwritten !== undefined) {
				sayWhy(`another harness is laid, and ${unwritten}`, { laid });
				return;
			}
			const answer = await ask(socket, restartCommand(session, args, "pi"));
			if (!answer.ok) {
				if (fromBeforeAgain(answer.why)) {
					done = true;
					sayWhy(
						"another harness is laid, and its node is from before a seat could ask to be started again",
						{ laid },
					);
					return;
				}
				retryAt = now() + heldMs;
				sayWhy(
					`another harness is laid, and its node wouldn't start it again: ${answer.why}`,
					{ laid },
				);
				return;
			}
			// What began while the node was asked goes on: its end asks again,
			// and the command the node holds is the same one.
			if (held(false) !== undefined) return;
			done = true;
			pi.appendEntry(RESTARTING_ENTRY, {
				laid,
				from: running().root,
				held: answer.held,
				at: new Date().toISOString(),
			});
			// Said for the mesh, whose presence then reads as a session that
			// starts again, not one that ended; nothing else answers it.
			const restart: RestartAsk = { session, sessionFile, restarting: true };
			pi.events.emit(RESTART_ASK, restart);
			leaving = true;
			quit(ctx);
		} catch {
			// A stale context belongs to a runtime that has gone.
		} finally {
			asking = false;
		}
	};

	const consider = (settled = false) => {
		if (asking || done) return;
		const laid = laidElsewhere(running().root, link);
		if (laid === undefined) {
			heardAt = undefined;
			return;
		}
		heardAt ??= now();
		if (env[KEEPS_SESSIONS_ENV] !== "1") {
			sayWhy(
				"another harness is laid, and its room keeps no conversation across a start, so it keeps the code it runs",
				{ laid },
			);
			return;
		}
		let holds: string | undefined;
		try {
			if (startedFor(ctx.sessionManager.getBranch(), laid)) {
				sayWhy(
					"it started again for the harness laid and still runs another, so it keeps the code it runs",
					{ laid, runs: running().root },
				);
				return;
			}
			holds = held(settled);
		} catch {
			// A stale context belongs to a runtime that has gone.
			stop();
			return;
		}
		// Looked at again at the next look, or as the run ends.
		if (holds !== undefined || now() < retryAt) return;
		// An idle seat waits its place in the spread; one whose run has
		// just ended goes now, since runs end at their own times.
		if (!settled && heardAt + place > now()) return;
		void startAgain(laid);
	};

	const look = setInterval(() => consider(), lookMs);
	look.unref?.();
	const stop = () => clearInterval(look);
	sessionCell<Unwatch>(ROOM_CELL, ctx).set(stop);
	consider();
	return { consider, leaving: () => leaving };
}

/** What holds a session's work outside this process, if anything does. */
function heldElsewhere(session: string): string | undefined {
	const carrying = carryUnderWay(session);
	if (carrying !== undefined) return `its work is being carried to ${carrying}`;
	const moving = moveWaiting(session);
	return moving === undefined ? undefined : `a move to ${moving} waits`;
}

/**
 * Whether the newest entry a start-again left in `branch` was for the
 * harness at `laid`: this process is then the one that start made, and
 * it runs another all the same.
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
			data.laid === laid
		);
	}
	return false;
}

/**
 * End this pi with the code that says it parked: its node wrote the
 * hold's wake with the command it named, so that exit starts the
 * command at once, and any other exit would end the hold and its window.
 */
function quitAsParked(ctx: ExtensionContext): void {
	// It stays up after all: a later quit is a quit, not a park.
	const takeBack = () => {
		takeBackExit();
		takeBackQuit(QUIT_BY);
	};
	exitWith(PARKED_EXIT);
	askQuit(QUIT_BY);
	try {
		void Promise.resolve(ctx.shutdown()).catch(takeBack);
	} catch {
		takeBack();
	}
}
