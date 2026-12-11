/**
 * A session's life on its quest: what its start loads, records and
 * says, what a park or an ended quest does to it, and what its
 * shutdown stamps and releases. It changes when what a session leaves
 * on its quest at either end does.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted } from "../../../lib/core/session/host.ts";
import { launchHints } from "../../../lib/core/session/index.ts";
import {
	clearDiscoveryCache,
	discoverQuests,
	questsWalked,
	readyQuests,
	refreshQuests,
	signingGaveUp,
	withDiscoveryHeld,
} from "../../../lib/internal/quest/discovery/discovery.ts";
import { keepLayoutFaults } from "../../../lib/internal/quest/discovery/layout-faults.ts";
import { setJournalSession } from "../../../lib/internal/quest/fields/structural-journal.ts";
import {
	forgetDoing,
	keepDoingSaid,
} from "../../../lib/internal/quest/sessions/doing.ts";
import { formatRelativeAge } from "../../../lib/internal/quest/sessions/session-liveness.ts";
import { saySessionQuest } from "../../../lib/internal/quest/sessions/session-quest.ts";
import {
	isParking,
	isParkUndone,
	PARK_ASK,
	PARK_UNDONE,
	PARKING,
} from "../../../lib/internal/session/park.ts";
import { count } from "../../../lib/ui/count.ts";
import type { BudgetKeeper } from "../budget.ts";
import {
	LOOK_EVERY_MS,
	questHasEnded,
	refuseParkOnceEnded,
	stopWatchingForQuestEnd,
	watchForQuestEnd,
} from "../ends-with-quest.ts";
import { stopFirstTurnWatches } from "../first-turn-watch.ts";
import {
	attachCurrentSession,
	captureSessionIdentity,
	logOf,
	persist,
	prunePhantomSessionsOnLoaded,
	questsAStartKnows,
	reconcileSessionMembership,
	releaseSessionOnShutdown,
	resolveStartup,
	type StartupResolution,
	sayFirstWords,
} from "../lifecycle.ts";
import { recentSessionHints } from "../lookup.ts";
import { sayPeersOnStartup } from "../peers.ts";
import { keepDesktopListsCurrent } from "../quest-index.ts";
import {
	endReasonForShutdown,
	followHostStamps,
	handOverSession,
	lostSessionCount,
	recordSessionEnd,
	refreshRestoreFile,
	setSignalStampSession,
	settleMoveNote,
	startedWith,
	stopHeartbeat,
	trackSession,
} from "../session-registry.ts";
import { sayFirstRead } from "../sessions/first-read.ts";
import { shareOnceStarted } from "../sessions/shared-at-start.ts";
import { hushReplayedSprout, startSprouted } from "../sessions/sprout-start.ts";
import type { QuestState } from "../state.ts";
import {
	currentSessionId,
	isPersistedSession,
	sessionLogOf,
} from "../verbs/shared.ts";
import { keepQuestWeights } from "../weights.ts";
import { updateScoreboard } from "./scoreboard.ts";

/**
 * Record this session on the quest it loaded, as its start does, so
 * the sessions frontmatter says where work happens; a quest its log
 * named that loaded only later is settled on the same way.
 */
export function settleOnLoadedQuest(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
): void {
	if (!state.questId) return;
	// Garbage-collect no-log phantoms here too: most reopens go through
	// this autoload/restore path rather than the explicit load verb, so
	// pruning only there would rarely fire. The no-op case is cheap (it
	// skips the write).
	prunePhantomSessionsOnLoaded(state);
	// Before attaching, which writes this process over the record.
	sayPeersOnStartup(state, pi, ctx);
	sayFirstRead(state, pi, ctx);
	const sid = currentSessionId(ctx, undefined);
	attachCurrentSession(state, {
		id: sid,
		cwd: ctx.cwd,
		persisted: isPersistedSession(ctx),
		...captureSessionIdentity(),
	});
	// Reconcile on the launch path too, not only the explicit load verb:
	// a resumed or spawned session lands here, and without this it would
	// re-attach while still reading active on a straggler quest from an
	// earlier run.
	if (sid && isPersistedSession(ctx)) {
		reconcileSessionMembership(state, sid, state.questId);
	}
	// Said in the log now, not first at a tool's result, so a pi ended
	// before its first call still leaves the quest for its resume.
	persist(state, pi, ctx);
}

/**
 * Record this session in the registry restore and the mesh read, on
 * its quest where it has one, and say that quest on the bus: the mesh
 * made this session's peer before the record named its quest, and
 * reads its work again when told. Answers the session recorded, or
 * nothing where it is no tab a person could want back. Only a
 * persisted interactive session is resumable: a fan-out runs without
 * a session and a print run has no tab. The record is re-dated on a
 * heartbeat and stamped by the signal that takes the tab away, since
 * pi reports a closed tab as a quit.
 */
export function recordHere(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
): string | undefined {
	const sid = currentSessionId(ctx, undefined);
	if (!sid || !isPersistedSession(ctx) || !(ctx.hasUI || hosted())) {
		return undefined;
	}
	const sessionFile = sessionLogOf(ctx);
	trackSession(
		{
			sessionId: sid,
			cwd: ctx.cwd,
			...(sessionFile ? { sessionFile } : {}),
			...(state.questId ? { questId: state.questId } : {}),
			...captureSessionIdentity(),
			...startedWith(),
		},
		() => releaseSessionOnShutdown(state, sid),
	);
	if (state.questId && pi.events) saySessionQuest(pi.events, state.questId);
	return sid;
}

/**
 * Answer the session's start, park and shutdown for its quest.
 * `stayed` is why a launched spawn stayed in this pi, said once the
 * first start has a screen.
 */
export function followSessionLife(
	pi: ExtensionAPI,
	state: QuestState,
	budgets: BudgetKeeper,
	stayed: string | undefined,
): void {
	let stayedBecause = stayed;
	/** What a spawn left this session to say, sent once start is done. */
	let firstWords: (() => void) | undefined;
	let stopHostStamp: (() => void) | undefined;
	/** Ends the start's ask that its room share its quest. */
	let stopShare: (() => void) | undefined;
	let running: string | undefined;
	// A session parking quits to give back its memory, and its record
	// says it parked, so a boot that ends while it sleeps offers it back.
	let parking: string | undefined;

	// The start's every discovery after its first reads that walk, plus
	// its own writes (withDiscoveryHeld), rather than signing the tree again.
	pi.on("session_start", async (event, ctx) => {
		// Taken once, here, so the quest a spawn asks for is read first.
		const hints = launchHints(ctx);
		const behind = !(await readyForStart(
			state,
			questsAStartKnows(state, ctx, hints),
		));
		const begin = (): StartupResolution["source"] => {
			// What a start restores and records rests on its quest as it is:
			// the one it had, here, and the one it resolves, once chosen.
			const had = state.questId;
			refreshQuests(state.questsRoot, [had]);
			if (stayedBecause && ctx.hasUI) ctx.ui.notify(stayedBecause, "warning");
			stayedBecause = undefined;
			// What this session journals is its own, for its own undo.
			setJournalSession(currentSessionId(ctx, undefined));
			running = currentSessionId(ctx, undefined);
			// A park said before this start is over: it parked, or never did.
			parking = undefined;
			stopHostStamp?.();
			if (hosted()) {
				const session = currentSessionId(ctx, undefined);
				if (session)
					stopHostStamp = followHostStamps(pi.events, session, () =>
						releaseSessionOnShutdown(state, session),
					);
			}
			// A quest out of the layout is skipped from the index. The faults
			// go to the health record, and a new one to the journal, never to
			// the screen: every start and reload finds the same ones, so a
			// notice asked nothing new of the person and read as the reload
			// failing. The keeping never rejects, so the start needn't wait.
			const { index, errors } = discoverQuests(state.questsRoot);
			void keepLayoutFaults(state.questsRoot, errors);
			// From the walk just made, so it walks nothing more, and it catches
			// a priority edited by hand while no session was running.
			keepQuestWeights(state.questsRoot, index);
			void keepDesktopListsCurrent(state.questsRoot);

			// Resolve which quest to load through the one startup
			// pipeline: an explicit spawn request wins, then this
			// session's persisted history (a /reload restores the last
			// loaded quest and focused document), then the cwd for a
			// fresh session launched inside a quest or its tree.
			const { source } = resolveStartup(state, pi, ctx, hints, behind);
			if (state.questId !== had) {
				refreshQuests(state.questsRoot, [state.questId]);
			}
			return source;
		};
		const finish = (): void => {
			// Asked now, waited on before the first model call
			// (before_agent_start, in turns.ts).
			budgets.keep(ctx).catch(() => {
				// Nothing awaits this ask, and an unwatched rejection ends pi;
				// before_agent_start keeps again and is awaited.
			});
			// A session a spawn started sets to work on its quest by itself,
			// once start is done (resources_discover, below).
			firstWords = sayFirstWords(pi, ctx, currentSessionId(ctx, undefined));
			if (state.questId) settleOnLoadedQuest(state, pi, ctx);
			// Record every tab a person could want back, quest or not, so a
			// later restart can reconstruct what was open together, and say
			// its quest: the first turn's note then says who orchestrates it.
			const sid = recordHere(state, pi, ctx);
			if (sid) {
				settleMoveNote(sid, {
					hosted: hosted() !== undefined,
					reason: event.reason,
				});
				// Off the start path: the launcher's list of what the last boot's
				// end took away, now without this session if it was one of them.
				setImmediate(() => refreshRestoreFile(state.questsRoot)).unref();
			}
			updateScoreboard(state, ctx);
			keepDoingSaid(state, currentSessionId(ctx, undefined), ctx.ui);
			// A session on screen ends itself once its quest has ended and
			// nothing is left in it, so its window closes with it.
			// It asks for the session's necromass line before it ends it.
			if (ctx.hasUI || hosted())
				watchForQuestEnd(state, ctx, LOOK_EVERY_MS, {
					ask: (text) =>
						pi.sendUserMessage(
							text,
							(ctx.isIdle?.() ?? true) ? undefined : { deliverAs: "followUp" },
						),
				});
			// A passive pointer, nothing more: list the few most recently
			// active sessions so a fresh shell can see where work was without
			// probing history or loading anything. The authoritative, probed
			// view is `quest recent`.
			showSessionHint(state, ctx);
		};
		// A sprout makes its quest between the two halves, waiting on its
		// link's page; every other start runs whole under one walk.
		const sprouting = withDiscoveryHeld(() => {
			const source = begin();
			if (source !== "sprout") {
				hushReplayedSprout(
					state,
					ctx,
					(type, data) => pi.appendEntry(type, data),
					event.reason,
				);
				finish();
				// A quest made on a room before a create asked for it is
				// shared by the first start on it; a sprout's own start asks
				// as it makes its quest. Only a session a person could want
				// back asks, never a run that reads and ends.
				stopShare?.();
				stopShare = undefined;
				if (ctx.hasUI || hosted())
					stopShare = shareOnceStarted(
						state.questsRoot,
						state.questId,
						{
							session: currentSessionId(ctx, undefined) ?? "",
							entries: logOf(ctx),
							write: (type, data) => pi.appendEntry(type, data),
						},
						// A screen draws over standard error; a host's is its log.
						ctx.hasUI && !hosted()
							? { say: (line) => ctx.ui.notify(line, "warning") }
							: {},
					);
			}
			return source === "sprout";
		});
		if (!sprouting) return;
		try {
			await startSprouted(state, pi, ctx);
		} finally {
			// Whatever the sprout came to, the start finishes: a throw there
			// still leaves its words said, its session tracked and kept.
			// The quest it made is one the start's walk never read.
			refreshQuests(state.questsRoot, [state.questId]);
			withDiscoveryHeld(finish);
		}
	});

	// pi asks for resources once every extension's session_start has
	// finished, so the first request carries the tool set they settled.
	pi.on("resources_discover", () => {
		const say = firstWords;
		firstWords = undefined;
		if (say) setImmediate(say);
	});

	pi.events?.on(PARKING, (data: unknown) => {
		if (isParking(data)) parking = data.session;
	});
	// Taken back, its park never ends it: a later shutdown is what it says.
	pi.events?.on(PARK_UNDONE, (data: unknown) => {
		if (isParkUndone(data) && data.session === parking) parking = undefined;
	});
	// One whose quest has ended ends instead, even woken to (ends-with-quest.ts).
	pi.events?.on(PARK_ASK, (data: unknown) =>
		refuseParkOnceEnded(data, running, () => questHasEnded(state)),
	);

	pi.on("session_shutdown", async (event, ctx) => {
		budgets.forget();
		stopHostStamp?.();
		stopHostStamp = undefined;
		stopShare?.();
		stopShare = undefined;
		const sid = currentSessionId(ctx, undefined);
		// Stop beating before stamping: a tick that landed afterwards
		// would touch the file again and re-date a session that has
		// already ended.
		stopHeartbeat();
		stopFirstTurnWatches();
		stopWatchingForQuestEnd();
		// End the session's registry record, but only for the reasons
		// that actually end something. A reload keeps the same session
		// running in the same process, so stamping it would date a tab
		// as closed while it is still on screen.
		const ended = endReasonForShutdown(
			event.reason,
			sid !== undefined && parking === sid,
		);
		if (sid && ended) {
			recordSessionEnd(sid, ended);
			forgetDoing(sid);
		}
		// A swap hands the process to another conversation, so a later
		// signal is no longer this session's to take: it is the
		// successor's, whose record is opened now in case its own start
		// never comes. A quit keeps following this one: pi reports a
		// signal as a quit, and the listener that runs right after this is
		// what corrects the record.
		if (ended === "swapped") {
			const sessionFile = ctx.sessionManager.getSessionFile();
			const successor =
				sid && isPersistedSession(ctx) && ctx.hasUI && !hosted()
					? handOverSession(
							{
								sessionId: sid,
								cwd: ctx.cwd,
								...(state.questId ? { questId: state.questId } : {}),
								...(sessionFile ? { sessionFile } : {}),
								...captureSessionIdentity(),
								...startedWith(),
							},
							event.targetSessionFile,
						)
					: undefined;
			if (!successor) setSignalStampSession(undefined);
		}
		// Mark this session detached on the loaded quest so its
		// liveness reads correctly after the process exits. Only when
		// something ended, for the same reason as the record: a reload
		// keeps the session running in this process.
		if (sid && ended) releaseSessionOnShutdown(state, sid);
		// The discovery memo is the process's and outlives this code. The
		// code a reload brings may shape the index differently, so it
		// starts from an empty memo rather than reading this one.
		if (event.reason === "reload") clearDiscoveryCache();
	});
}

/**
 * On a host, bring the tree up to now before a start resolves its
 * quest, off the thread: the quests it can know (`known`: the one it
 * had, its log's and its spawn's) are read again, and the rest of the
 * tree comes from a walk under a minute old, or a signing when there is
 * none. A folder another process added in that minute draws its quest
 * from the cwd only once the next walk reads it. When the disk gives
 * no answer in time, the start reads the quests it can know by name,
 * goes on from the last walk for the rest, and the journal says so.
 * With no walk at all, which only a signing on the thread could give,
 * it waits on the next signing instead, holding only itself, until
 * {@link START_TRIES} have given up, as a disk that hangs does.
 * Resolves whether the walk caught up; one that didn't may be behind
 * the disk, so a quest it lacks may yet be there.
 */
async function readyForStart(
	state: QuestState,
	known: readonly (string | null | undefined)[],
): Promise<boolean> {
	const root = state.questsRoot;
	for (let tries = 1; ; tries++) {
		try {
			await readyQuests(root, known, false);
			return true;
		} catch (error) {
			if (!signingGaveUp(error)) throw error;
			const walked = questsWalked(root);
			if (walked || tries >= START_TRIES) {
				refreshQuests(root, known);
				const reads = walked
					? "reads the last walk of"
					: `signs on the thread, after ${tries} waits gave up,`;
				process.stderr.write(
					`[quest-workflow] a session's start ${reads} ${root}: ${error.message}\n`,
				);
				// With no walk, the read just made signed the tree on the thread,
				// so only a start reading the last walk may be behind.
				return !walked;
			}
			process.stderr.write(
				`[quest-workflow] a session's start waits on a first walk of ${root}: ${error.message}\n`,
			);
		}
	}
}

/**
 * How many waits on a tree never walked a start makes before it signs
 * it on the thread: each is up to a minute, so about as long as a
 * signing holds its root before its disk is taken to hang.
 */
const START_TRIES = 5;

/** The most recent sessions the passive start hint will name. */
const SESSION_HINT_ROWS = 3;

/**
 * Show a passive, one-shot hint naming the few most recently active
 * sessions, so a fresh shell can see where work was without probing
 * history or loading anything. Reads only cheap log activity; it
 * never probes liveness, never loads a quest and never mutates a
 * record. Silent when there is nothing recent to point at.
 */
function showSessionHint(
	state: QuestState,
	ctx: { ui: { notify(message: string, level: "info"): void } },
): void {
	// Lead with what was lost. The moment restore is most needed is
	// the moment nobody thinks to run it: after a crash you are busy
	// reconstructing, not remembering which verb exists.
	const lost = lostSessionCount();
	if (lost > 0) {
		ctx.ui.notify(
			`${count(lost, "quest session")} went with a crash or a closed terminal. Run \`quest reopen-sessions\` to see them, or \`quest reopen-sessions force\` to reopen them.`,
			"info",
		);
	}
	const hints = recentSessionHints(state, SESSION_HINT_ROWS);
	if (hints.length === 0) return;
	const now = new Date();
	const lines = hints.map((h) => {
		const age = formatRelativeAge(h.lastActivity, now);
		const when = age ? ` (${age})` : "";
		const where = h.cwd ? ` ${h.cwd}` : "";
		return `- ${h.questId} ${h.title ?? ""}${where}${when}`.trimEnd();
	});
	ctx.ui.notify(
		`Recent quest sessions:\n${lines.join("\n")}\nRun \`quest recent\` for the live view.`,
		"info",
	);
}
