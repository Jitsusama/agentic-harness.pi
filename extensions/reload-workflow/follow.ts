/**
 * A session that follows its install: when a package it runs from an
 * install moves, it reloads itself at the first moment that loses
 * nothing, and says what came in (see lib/internal/reload/follow.ts
 * for why, and for the moments).
 *
 * Only a session somebody sits at follows. A subagent or a print-mode
 * run is short and doing one thing, and reloading it would only cut
 * that short. Every conversation of a host that can reload one follows,
 * whether a screen is attached or not, since each is a session in its
 * own right; each has its own follower, and reloads through its host
 * (hosted.ts), which reloads that conversation alone. Without this a
 * hosted conversation kept the code it started with until something
 * asked it to reload, where plain pi moved on by itself.
 *
 * One session on the machine reloads at a time (see
 * lib/internal/reload/turn.ts). A session whose moment has come and
 * whose turn has not keeps the code it runs and asks again shortly,
 * and at its next run's end; the runtime a reload starts keeps the
 * turn a moment more, then gives it back.
 *
 * A plain pi whose extension links moved onto other code since it
 * started is started again through its holder rather than reloaded,
 * since a reload would resolve those extensions through their first
 * targets (lib/internal/reload/extension-links.ts). A link made again
 * onto a store folder the same as its first, still there, loads the
 * same code through a reload but not what it imports from outside its
 * folder, so such a pi still starts again where its holder can, and
 * reloads where it can't, saying why. One whose links moved onto other
 * code and that its holder can't start again keeps the code it runs,
 * and says why. A runtime that starts
 * with such links came up through a reload, which loaded them half
 * stale, so it starts again too once idle, install moved or not: the
 * first swap after this lands reaches every pi through the reload of
 * the follower it replaces.
 *
 * What the session runs and whether it follows is also said on the bus
 * (lib/internal/session/code.ts), for its presence: as it starts, once
 * a move is heard, with each reason it waits for, and that it cannot
 * follow where only a start again would bring it up. A session that
 * follows nothing says the version alone, as does a room's seat. Each
 * saying carries when the code was loaded (code-said.ts), which only a
 * reload moves.
 *
 * A carry that can't wait out the spread asks the follower to reload
 * the session now (follow-now.ts), through what it leaves in the
 * session's cell; a room's seat leaves its own there (room.ts).
 *
 * Long because the follower is one closure over a session's state:
 * its moments, its turn, and its hand-over to a host, a prompt or a
 * holder all read and write what the others do.
 */

import { join } from "node:path";
import {
	type ExtensionAPI,
	type ExtensionContext,
	getAgentDir,
} from "@earendil-works/pi-coding-agent";
import {
	hosted,
	sessionCell,
	sessionKeyOf,
	withSession,
} from "../../lib/core/session/index.ts";
import { behindItsInstall } from "../../lib/internal/carry/current-code.ts";
import { carryHoldsYet } from "../../lib/internal/carry/under-way.ts";
import { packageRoot } from "../../lib/internal/fence/installed-only.ts";
import {
	type LinkChange,
	linkChanges,
	linksMovedSince,
	namedWithVerdicts,
} from "../../lib/internal/reload/extension-links.ts";
import {
	cameIn,
	dependenciesReady,
	FOLLOW_ENV,
	type Moved,
	missedMove,
	SPREAD_MS,
	spreadOf,
	type Unwatch,
	watchHeads,
	whenToReload,
} from "../../lib/internal/reload/follow.ts";
import {
	installOfVersion,
	isSwapped,
	type Loaded,
	runsOf,
} from "../../lib/internal/reload/loaded.ts";
import type { PackageSettings } from "../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../lib/internal/reload/slot.ts";
import {
	offerStartAgain,
	withdrawStartAgain,
} from "../../lib/internal/reload/start-again.ts";
import {
	askAgainAt,
	giveTurnBack,
	giveTurnBackAfter,
	OWED_RETRY_MS,
	passTurnOn,
	SETTLE_MS,
	TURN_RETRY_MS,
	takeTurn,
} from "../../lib/internal/reload/turn.ts";
import type { FollowState } from "../../lib/internal/session/code.ts";
import { moveWaiting } from "../../lib/internal/session/move-waiting.ts";
import {
	RESTART_ASK,
	type RestartAsk,
} from "../../lib/internal/session/park.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";
import { codeTeller } from "./code-said.ts";
import { reloadNow } from "./follow-now.ts";
import { HELD_MS, lettingGoOfHeld } from "./held.ts";
import {
	hostedReloadAsker,
	hostReloads,
	reloadThroughHost,
	retellHostedReload,
} from "./hosted.ts";
import { canonical } from "./lifecycle.ts";
import { installedRoots } from "./roots.ts";
import { COMMAND, RELOAD_ARG, RESTART_ARG } from "./transitions.ts";

/**
 * How often a reload that is waiting on an install looks again, and how
 * often the follower reads the install's link itself, in case its watch
 * was lost.
 */
const RECHECK_MS = 30_000;

/**
 * The entry that says, once for each reason, why a session that heard
 * its install move isn't asking to reload: it runs a tree, another
 * reload is waiting, a move waits, or its context has gone. On 30
 * October three idle sessions stayed six hours on the code the 08:26
 * restore loaded and said nothing of why.
 */
export const WAITING_ENTRY = "reload-waiting";

/** Its reason for a move taken while git was asked what came in. */
export const MOVE_TAKEN_AS_ASKED = "a move waits, taken as git was asked";

/** Why the follower left a host's reload, which a move taken as the run ended held off. */
export const MOVE_TOOK_HOSTS = "a move waits, taken as the run ended";

/**
 * The entry a session writes as its holder is about to start it again,
 * naming the extension links that moved and what came in.
 */
export const RESTARTING_ENTRY = "reload-restarting";

/**
 * The session's one follower, so a reload replaces it rather than adding
 * one. On plain pi it is the process's, under the key it always had; in
 * a host each conversation has its own, so B's start can't stop A's.
 */
const FOLLOWER_CELL = "agentic-harness.reload.follower";

/**
 * Stop this session's follower. A hosted conversation's close calls it,
 * since the close frees its slots and with them the way to stop it.
 */
export function stopFollowing(ctx: ExtensionContext): void {
	const cell = sessionCell<Unwatch>(FOLLOWER_CELL, ctx);
	cell.get()?.();
	cell.clear();
}

/** The follower a runtime hands the reload-workflow extension. */
export interface Follower {
	/**
	 * Look again at whether a waiting reload can happen; `settled` when
	 * a run has just ended, which pi does not yet count as idle.
	 */
	consider(settled?: boolean): void;
}

/** Whether this process is a subagent rather than a session. */
export function isSubagent(env: NodeJS.ProcessEnv): boolean {
	return env.SUBAGENT_SUPERVISOR === "1" || Boolean(env.SUBAGENT_RUN_ID);
}

/**
 * Follow the installs this session runs. Returns nothing when this
 * session does not follow, which the caller reads as nothing to ask.
 * A conversation of a host that can't reload one never follows, since
 * its reload would be the whole process's.
 */
export async function follow(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	settings: PackageSettings,
	running: () => Loaded,
	{
		env = process.env,
		quietMs,
		spreadMs = SPREAD_MS,
		extensions = join(getAgentDir(), "extensions"),
		startedAt = performance.timeOrigin,
		settleMs = SETTLE_MS,
		turnRetryMs = TURN_RETRY_MS,
		owedRetryMs = OWED_RETRY_MS,
		behind = () => behindItsInstall(packageRoot()),
	}: {
		env?: NodeJS.ProcessEnv;
		quietMs?: number;
		spreadMs?: number;
		/** The folder of extension links whose moves need a new process. */
		extensions?: string;
		/** When this process started, epoch ms. */
		startedAt?: number;
		/** How long a runtime a reload started keeps its session's turn. */
		settleMs?: number;
		/** How soon a session refused its turn asks again. */
		turnRetryMs?: number;
		/** How soon it asks again while a turn put off waits on its reload. */
		owedRetryMs?: number;
		/** Why a carry may not go on the code it runs, where it is too far behind. */
		behind?: () => string | undefined;
	} = {},
): Promise<Follower | undefined> {
	const inHost = hosted() !== undefined;
	/** This session's id, which a carry under way or a move waiting holds. */
	const sessionId = (() => {
		try {
			return ctx.sessionManager?.getSessionId?.();
		} catch {
			// A context with no session yet has no carry or move to wait on.
			return undefined;
		}
	})();
	// What this session runs and whether it follows, said for its presence:
	// the version alone on a room's seat, since its room follows for it
	// (room.ts) and tells nothing yet.
	const {
		tell,
		following,
		stop: quiet,
	} = codeTeller(pi.events, sessionId, () => runsOf(running()), {
		versionAlone: workerSocket(env) !== undefined,
	});
	if (inHost && !hostReloads()) {
		tell();
		return undefined;
	}
	stopFollowing(ctx);
	if (
		(!inHost && !ctx.hasUI) ||
		isSubagent(env) ||
		env[FOLLOW_ENV]?.trim() === "off"
	) {
		tell();
		return undefined;
	}
	// One that runs a tree follows no install, from its start.
	if (isSwapped(running())) tell("waiting", "it runs a tree");
	else tell("following");

	// The first HEAD seen of each root that moved, so a second move
	// before the reload says everything since the code that runs. Kept
	// after dispatch, since a reload waits for the session to be still
	// and more can land meanwhile; the next runtime starts with none.
	const moved = new Map<string, Moved>();
	let recheck: NodeJS.Timeout | undefined;
	// Stops the watch, the look and the recheck, whichever are in place.
	let unwatch: Unwatch | undefined;
	let look: NodeJS.Timeout | undefined;
	// Whether this follower left what answers an ask to reload now.
	let offered = false;
	const stop = () => {
		stopped = true;
		if (offered) withdrawStartAgain(key);
		awaitsTurn(false);
		quiet();
		unwatch?.();
		clearInterval(look);
		if (recheck) clearTimeout(recheck);
	};
	// When this runtime first heard of a move it hasn't reloaded for, the
	// start of an idle session's place in the spread.
	let heardAt: number | undefined;
	const hear = () => {
		heardAt ??= Date.now();
	};
	/** Who this session is to the spread and to the machine's turns. */
	const holder = sessionId ?? String(process.pid);
	/** This session's place in the spread, fixed by its id. */
	const place = spreadOf(holder, spreadMs);
	// A runtime a reload started keeps its session's turn through its
	// first moments, which cost the most, then gives it back; one that
	// holds none gives nothing back. Only a turn taken before `since`
	// goes: one this runtime takes later is its next reload's.
	giveTurnBackAfter(holder, Date.now(), settleMs);
	// Set as the follower is stopped, after which it asks for no turn
	// and arms no look of its own.
	let stopped = false;
	// Refused its turn, and idle since: its place in the spread is behind it.
	let refused = false;
	/**
	 * Say in the session's slot whether its reload waits its turn in the
	 * machine's line or is being handed on, so what would start a run is
	 * held (hold.ts). Not in a host, which reloads a conversation itself,
	 * and never over a link moved onto other code, which no reload can
	 * follow; one made again onto the same code a reload does follow.
	 */
	const awaitsTurn = (waits: boolean) => {
		if (inHost) return;
		// The links are read only to say it waits, never to say it doesn't.
		const follows =
			waits &&
			linkChanges(extensions, startedAt).every(
				(change) => change.verdict === "same",
			);
		reloadSlot().awaitingTurn = follows ? true : undefined;
	};
	/**
	 * Take this session's turn to reload, or say once that another
	 * session has it and look again shortly.
	 */
	const turnTaken = (): boolean => {
		if (stopped) return false;
		const taken = takeTurn(holder);
		refused = !taken;
		awaitsTurn(true);
		if (taken) return true;
		sayWhy("another session on this machine is reloading");
		if (recheck) clearTimeout(recheck);
		// A turn put off waits on this reload for one hold alone (hold.ts),
		// so while one is owed the turn is asked for again much sooner,
		// and the hold pays at the next turn given back. A host's
		// conversation puts none off, and its slot is no timer's to read.
		askAgainAt(
			Date.now() + turnRetryMs + spreadOf(holder, turnRetryMs),
			() => consider(),
			(timer) => {
				recheck = timer;
			},
			inHost ? undefined : owedRetryMs,
			() => reloadSlot().turnOwed === true,
		);
		return false;
	};

	// Read once, as the runtime starts: links made after the process
	// started mean a reload brought it up on them. In a host no holder
	// starts one conversation again; core.nix's
	// pi-host-extension-realpath patch has its loads take real paths.
	const reloadedStale =
		!inHost && linksMovedSince(extensions, startedAt).length > 0;
	// Heard now, so an idle session's place in the spread counts from
	// here; unheard, each look counted it afresh and it never came.
	if (reloadedStale) hear();
	const reasonNow = async () => {
		if (moved.size === 0) return "a reload loaded extensions whose links moved";
		const named = (
			await Promise.all(
				[...moved.values()].map((one) => cameIn(one.root, one.from, one.to)),
			)
		).flat();
		return named.length > 0 ? named.join("; ") : "the install moved";
	};

	/** A dispatched reload of our own, not yet under way, says what came in since. */
	const retell = async () => {
		// A hosted one waits in the conversation's own slot (hosted.ts), and
		// is read back inside its session, since git is asked outside it.
		if (inHost) {
			const reason = await reasonNow();
			within(() => retellHostedReload(ctx, reason));
			return;
		}
		const slot = reloadSlot();
		if (slot.request?.by !== "self" || slot.reloading) return;
		const reason = await reasonNow();
		if (slot.request?.by !== "self" || slot.reloading) return;
		slot.request = { ...slot.request, reason };
	};

	// Asking git for the reason can take seconds, and the session can be
	// replaced meanwhile (a rollover, a reload), leaving this pi stale. A
	// stale pi throws, and a throw from this unwatched promise takes pi
	// down, as one from a reload's landing did on 22 October. So the send
	// is guarded, and a request it could not send is taken back for the
	// runtime that replaced this one to make.
	// One at a time: considers that overlap while git is asked would each
	// ask it again, and one landing late would make a request nobody sent.
	let dispatching = false;
	// A hosted conversation's reload that its host failed is tried again
	// only after this, epoch ms, so a failure isn't said every look.
	let retryAt = 0;
	// Why it waits until then, as an ask to reload now is answered.
	let retryWhy = "";
	// `going` is an asker's, called just before the reload is handed on.
	const dispatch = async (going?: () => void) => {
		if (dispatching) return;
		dispatching = true;
		try {
			// A reload already with its host takes no second turn.
			if (inHost && hostedReloadAsker(ctx) !== undefined) return;
			// The turn comes before git is asked, so a session that waits
			// for one forks nothing each time it looks.
			if (!turnTaken()) return;
			// Kept only by a reload or a start that was truly handed on.
			let handed = false;
			try {
				handed = await handOver(going);
			} finally {
				if (!handed) giveTurnBack(holder);
				// Asked for by now, or not going: it waits no turn either way.
				awaitsTurn(false);
			}
		} finally {
			dispatching = false;
		}
	};

	/**
	 * Hand this session's reload on, under the turn it holds: to its host,
	 * to its own prompt, or as a start to its holder; whether it was.
	 */
	const handOver = async (going?: () => void): Promise<boolean> => {
		{
			const reason = await reasonNow().catch(() => "the install moved");
			// A move asked while git was is waited on as any is, by the next
			// look: the move restarts the session on current code anyway.
			const moveNow = () =>
				sessionId === undefined ? undefined : moveWaiting(sessionId);
			const waiting = moveNow();
			if (waiting !== undefined) {
				sayWhy(MOVE_TAKEN_AS_ASKED, { to: waiting });
				return false;
			}
			// The host waits for the run to end and reloads this conversation
			// alone; its new runtime says it landed, as plain pi's does.
			if (inHost) {
				// Asked for while git was: that one's own, and it takes no turn.
				if (hostedReloadAsker(ctx) !== undefined) return false;
				// A carry begun while git was asked is waited on as any is, by
				// the next look, not taken for a host that failed: the host
				// refuses a reload under one.
				const carried = () =>
					sessionId !== undefined && carryHoldsYet(sessionId) !== undefined;
				if (carried()) return false;
				// A move taken during the run holds the host's reload off too, as
				// the run ends, and is waited on as any is. What the host said is
				// kept in the log: the follower asks again once the move lets go,
				// and the move restarts the session on current code anyway.
				const underMove = (why: string) => {
					const to = moveNow();
					if (to === undefined) return false;
					sayWhy(MOVE_TOOK_HOSTS, { to, why });
					return true;
				};
				going?.();
				const asked = Date.now();
				const reloaded = await reloadThroughHost(
					ctx,
					{ reason, by: "self" },
					undefined,
					underMove,
				);
				// Reloaded, the runtime it started gives the turn back, and so
				// does this one, in case that one follows nothing.
				if (reloaded) giveTurnBackAfter(holder, asked + 1, settleMs);
				if (!(reloaded || carried() || moveNow() !== undefined)) {
					retryAt = Date.now() + HELD_MS;
					retryWhy = "its host could not reload it";
					// The host's own words stay in its notice; these are the follower's.
					tell("waiting", retryWhy);
				}
				return reloaded;
			}
			return handOn(reason, going);
		}
	};

	/**
	 * Hand a plain pi's reload to its own prompt, or its start to its
	 * holder; whether either was handed on.
	 */
	const handOn = (reason: string, going?: () => void): boolean => {
		{
			// A link made again onto the same store folder loads the same
			// code through a reload, but not what it imports from outside its
			// folder, so the session starts again where its holder can and
			// reloads only where it can't (extension-links.ts).
			const changes = linkChanges(extensions, startedAt);
			if (changes.length > 0) {
				const same = changes.every((change) => change.verdict === "same");
				startingAgain = false;
				if (reloadSlot().turnOwed === true) {
					// A start again would lose the turn a delivery put off for
					// this reload, which only a reload's landing starts.
					if (!turnOwedOver(changes, same)) return false;
				} else if (restartOver(changes, reason, { orReload: same, going })) {
					return startingAgain;
				}
			}
			const slot = reloadSlot();
			if (slot.request !== undefined) return false;
			going?.();
			slot.request = { reason, by: "self" };
			slot.dispatched = true;
			slot.dispatchedAt = Date.now();
			try {
				pi.sendUserMessage(`/${COMMAND} ${RELOAD_ARG}`, {
					expandPromptTemplates: true,
				});
				return true;
			} catch {
				slot.request = undefined;
				slot.dispatched = false;
				return false;
			}
		}
	};
	// Whether the holder said it starts this session again.
	let startingAgain = false;

	/**
	 * Say why a session with a turn put off for its reload asks its
	 * holder for no start over links that changed; whether it reloads.
	 * Over links made again onto the same code it does. Over links moved
	 * onto other code it waits: the delivery that put the turn off starts
	 * it once this session waits no turn, and the look after that run
	 * asks for the start.
	 */
	const turnOwedOver = (changes: LinkChange[], same: boolean): boolean => {
		const { links, verdicts } = namedWithVerdicts(changes);
		sayWhy(
			same
				? `its extension links were made again onto the same code (${links.join(", ")}), and a turn put off waits on it, which a start again would lose, so it reloads`
				: `its extension links moved (${links.join(", ")}), and a turn put off waits on it, which a start again would lose, so it starts that turn first`,
			{ links, verdicts },
		);
		return same;
	};

	/**
	 * Have the holder start this session again on its own log, since a
	 * reload would load the moved links' extensions half from their first
	 * targets. The park watch answers only when nothing holds the session
	 * (a bash call within its watch doesn't: it goes with the start) and
	 * nobody may be looking at it, and it carries the fence and the
	 * spawner (#1345). Refused, the session keeps the code it runs, asks
	 * again after {@link HELD_MS}, and says why once for each reason;
	 * or, `orReload`, where every link was made again onto the same store
	 * folder, says why once and reloads. Answers whether that was handled
	 * here, so false means reload.
	 */
	const restartOver = (
		changes: LinkChange[],
		reason: string,
		{
			orReload = false,
			going,
		}: { orReload?: boolean; going?: () => void } = {},
	): boolean => {
		const { links, verdicts } = namedWithVerdicts(changes);
		let ask: RestartAsk;
		try {
			const sessionFile = ctx.sessionManager.getSessionFile();
			if (sessionFile === undefined) {
				if (orReload) {
					sayWhy(
						`its extension links were made again onto the same code (${links.join(", ")}), and it has no log to start on, so it reloads`,
						{ links, verdicts },
					);
					return false;
				}
				retryAt = Date.now() + HELD_MS;
				retryWhy = "its extension links moved, and it has no log to start on";
				sayWhy(retryWhy, { links, verdicts }, "cannot");
				return true;
			}
			ask = { session: ctx.sessionManager.getSessionId(), sessionFile };
		} catch {
			// A stale context belongs to a runtime that has gone.
			sayWhy("its context has gone", {}, null);
			return true;
		}
		going?.();
		pi.events.emit(RESTART_ASK, ask);
		if (ask.restarting === true) {
			startingAgain = true;
			// The process ends and another starts: the turn outlives it.
			passTurnOn(holder);
			try {
				pi.appendEntry(RESTARTING_ENTRY, {
					links,
					verdicts,
					reason,
					at: new Date().toISOString(),
				});
			} catch {
				// A stale runtime has no log to write to; the restart goes on.
			}
			return true;
		}
		if (orReload) {
			sayWhy(
				`its extension links were made again onto the same code (${links.join(", ")}), and it can't start again, so it reloads: ${ask.why ?? "nothing here starts it again"}`,
				{ links, verdicts },
			);
			return false;
		}
		retryAt = Date.now() + HELD_MS;
		const why = `its extension links moved (${links.join(", ")}), and it can't start again: ${ask.why ?? "nothing here starts it again"}`;
		retryWhy = why;
		// Said again once it holds again, though the log has it already.
		tell("cannot", why);
		if (waitingNoted.has(why)) return true;
		sayWhy(why, { links, verdicts }, "cannot");
		try {
			ctx.ui.notify(
				`${why.charAt(0).toUpperCase()}${why.slice(1)}. It keeps the code it runs; /${COMMAND} ${RESTART_ARG} starts it again to load them afresh.`,
				"warning",
			);
		} catch {
			// A context with no screen; the entry still says it.
		}
		return true;
	};

	// Read at start, and again while unread: a read that failed as thirty
	// sessions started at once would leave nothing to follow for good.
	let roots = installedRoots(settings);
	const waitingNoted = new Set<string>();
	// The last reason said, which answers an ask whose hand-over didn't go.
	let whyNot: string | undefined;
	// Each reason once, and one a host gave once for each thing it said,
	// so a later failure waited out under a move is logged too. Its
	// presence is told each time the reason comes to hold, as `state`;
	// null where the runtime has gone and another speaks for the session.
	const sayWhy = (
		reason: string,
		data: Record<string, unknown> = {},
		state: FollowState | null = "waiting",
	) => {
		const noted =
			typeof data.why === "string" ? `${reason}: ${data.why}` : reason;
		whyNot = noted;
		if (state !== null) tell(state, noted);
		if (waitingNoted.has(noted)) return;
		waitingNoted.add(noted);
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
	/**
	 * What runs, with its install read again when the start couldn't read
	 * it, since a runtime with no install reads as running a tree.
	 */
	const runningNow = (): Loaded => {
		const loaded = running();
		if (loaded.install !== undefined) return loaded;
		// A version of an install the settings name is that install, behind
		// or not, so it runs its install.
		const ours = installOfVersion(canonical(loaded.root));
		const named = installedRoots(settings).some(
			(root) =>
				ours !== undefined && installOfVersion(canonical(root)) === ours,
		);
		return named ? { ...loaded, install: loaded.root } : loaded;
	};

	// Its own reload, handed on and never run, is asked again (held.ts).
	const letGoIfHeld = lettingGoOfHeld(pi);

	/** Read each install's link for a move the watch missed; whether any moved. */
	const behindNow = (): boolean => {
		if (roots.length === 0) roots = installedRoots(settings);
		for (const root of roots) {
			if (moved.has(root)) continue;
			const missed = missedMove(running().root, root);
			if (missed) {
				moved.set(root, missed);
				hear();
			}
		}
		return moved.size > 0 || reloadedStale;
	};

	const considerNow = (settled = false) => {
		if (!behindNow()) return;
		// Behind from here, said before any reason of its own for waiting.
		if (following() === "following") {
			tell(
				"waiting",
				moved.size === 0
					? "a reload loaded extensions whose links moved"
					: "its install moved",
			);
		}
		const slot = reloadSlot();
		// Said again by a look that finds the turn another's; kept while handed on.
		if (!dispatching) awaitsTurn(false);
		// A rollover is switching logs: the fresh session's follower takes
		// the move up, or this one does once the switch was called off.
		if (slot.rolling) {
			if (recheck) clearTimeout(recheck);
			recheck = setTimeout(() => consider(), RECHECK_MS);
			recheck.unref?.();
			return;
		}
		// Somebody else's reload is waiting or under way, and it loads
		// the install anyway unless it was asked for a tree.
		if (slot.request !== undefined && !letGoIfHeld()) {
			if (slot.request?.by !== "self") {
				sayWhy("another reload is waiting", { by: slot.request?.by });
			}
			return;
		}
		// A hosted conversation's reload waits in its own slot (hosted.ts).
		const asker = inHost ? hostedReloadAsker(ctx) : undefined;
		if (asker !== undefined) {
			if (asker !== "self") sayWhy("another reload is waiting", { by: asker });
			return;
		}
		if (Date.now() < retryAt) {
			if (recheck) clearTimeout(recheck);
			recheck = setTimeout(() => consider(), retryAt - Date.now());
			recheck.unref?.();
			return;
		}
		if (recheck) clearTimeout(recheck);
		recheck = undefined;
		let idle = false;
		let carrying: string | undefined;
		let moving: string | undefined;
		try {
			idle = settled || ctx.isIdle();
			carrying = sessionId === undefined ? undefined : carryHoldsYet(sessionId);
			moving = sessionId === undefined ? undefined : moveWaiting(sessionId);
		} catch {
			// A stale context belongs to a runtime that has gone.
			sayWhy("its context has gone", {}, null);
			// A host goes on running after a conversation's runtime has gone,
			// so its follower stops rather than look every 30 seconds for good.
			if (inHost) stop();
			return;
		}
		if (!idle) refused = false;
		const afterRun = settled || refused;
		const now = runningNow();
		const swapped = isSwapped(now);
		// Each is logged; its presence is told the last alone, so two that
		// hold together aren't said in turn at every look.
		const last = (later?: string) => (later === undefined ? "waiting" : null);
		if (swapped) {
			const tree = { root: now.root, install: now.install };
			sayWhy("it runs a tree", tree, last(carrying ?? moving));
		}
		if (carrying !== undefined) {
			sayWhy("its work is being carried", { to: carrying }, last(moving));
		}
		if (moving !== undefined) sayWhy("a move waits", { to: moving });
		const moment = whenToReload({
			swapped,
			idle,
			carrying: carrying !== undefined,
			moving: moving !== undefined,
			ready: [...moved.values()].every((one) =>
				dependenciesReady(one.root, one.at),
			),
		});
		if (moment === "never") {
			refused = false;
			moved.clear();
			heardAt = undefined;
			return;
		}
		if (moment === "wait") {
			recheck = setTimeout(() => consider(), RECHECK_MS);
			recheck.unref?.();
			return;
		}
		// An idle session waits its place in the spread; one whose run has
		// just ended goes now, since runs end at their own times.
		const left = (heardAt ?? Date.now()) + place - Date.now();
		if (moment === "now" && !afterRun && left > 0) {
			recheck = setTimeout(() => consider(), left);
			recheck.unref?.();
			return;
		}
		// After a run, the settle calls consider again, idle by then.
		if (moment === "now") void dispatch();
	};
	// A host's slots are found by the conversation each call runs in, and
	// a watch or a timer may call back outside it, where a slot read
	// would throw and take every conversation down with the host. Once
	// stopped, nothing that calls back is heard.
	const key = inHost ? sessionKeyOf(ctx) : undefined;
	const within = (fn: () => void) =>
		stopped || (key === undefined ? fn() : withSession(key, fn));
	const consider = (settled = false) => within(() => considerNow(settled));
	/** In the session, as a slot read needs, whoever calls. */
	const inSession = <T>(fn: () => T): T =>
		key === undefined ? fn() : withSession(key, fn);

	/** Why no reload can be handed on for now, as an ask is answered. */
	const heldNow = (): string | undefined => {
		if (reloadSlot().rolling) return "a rollover is switching its log";
		if (Date.now() < retryAt) return retryWhy;
		if (isSwapped(runningNow())) return "it runs a tree";
		const waits = (of: (id: string) => string | undefined) =>
			sessionId !== undefined && of(sessionId) !== undefined;
		if (waits(carryHoldsYet)) return "its work is being carried";
		if (waits(moveWaiting)) return "a move waits";
		const ready = [...moved.values()].every((one) =>
			dependenciesReady(one.root, one.at),
		);
		return ready ? undefined : "what its install has now isn't ready yet";
	};
	// A room's seat is started again by its room's follower (room.ts),
	// which leaves its own answer; every other session reloads.
	if (workerSocket(env) === undefined) {
		offerStartAgain(
			reloadNow({
				moved: () => inSession(behindNow),
				onItsWay: () =>
					dispatching ||
					startingAgain ||
					inSession(() =>
						inHost
							? hostedReloadAsker(ctx) !== undefined
							: reloadSlot().request !== undefined ||
								reloadSlot().reloading === true,
					),
				held: () => inSession(heldNow),
				handOn: (going) => {
					whyNot = undefined;
					return inSession(() => dispatch(going));
				},
				whyNot: () => whyNot,
				tooFarBehind: behind,
			}),
			key,
		);
		offered = true;
	}

	// In place before the watch starts, which takes a moment: a runtime
	// that replaces this one meanwhile stops it, and it closes the watch.
	sessionCell<Unwatch>(FOLLOWER_CELL, ctx).set(stop);
	unwatch = await watchHeads(
		roots,
		(one) =>
			within(() => {
				const earlier = moved.get(one.root);
				moved.set(one.root, earlier ? { ...one, from: earlier.from } : one);
				hear();
				const ours = inHost
					? hostedReloadAsker(ctx) === "self"
					: reloadSlot().request?.by === "self";
				if (ours) void retell();
				else consider();
			}),
		quietMs,
	);
	if (stopped) return void unwatch();
	// Read the link itself every so often, whether or not the watch hears.
	look = setInterval(() => consider(), RECHECK_MS);
	look.unref?.();
	return { consider };
}
