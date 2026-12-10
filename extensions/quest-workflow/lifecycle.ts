/**
 * Lifecycle operations for the quest workflow: load,
 * unload, focus, unfocus, restore on session start, persist
 * back to disk. The state object owns the projections; this
 * module bridges between disk artifacts and that state.
 *
 * The state-only mutations (refresh, focus/unfocus, document
 * stage, journey entries, aliasing, reordering, priority/
 * status/kind, session attach/detach, worktree inventory) are
 * re-exported from agentic-harness.core -- see that package's
 * quest/lifecycle.ts for the full set and why they moved.
 * What stays here needs pi's own ExtensionAPI (to set the
 * session name), pi's session log (to persist and restore the
 * loaded quest across a pi session and to prune phantom
 * sessions against it), neither of which any other adapter has.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	captureSessionIdentity,
	detachSessionIfOwner,
	findQuestEntry,
	focusDocument,
	refreshProgress,
	stampQuestUpdated,
	unfocusDocument,
	unloadQuest,
} from "../../lib/core/quest/lifecycle.ts";
import { type LaunchHints, launchHints } from "../../lib/core/session/index.ts";
import { sessionSlot } from "../../lib/core/session/slot.ts";
import { sessionsDir } from "../../lib/internal/paths.ts";
import {
	discoverQuests,
	refreshQuests,
} from "../../lib/internal/quest/discovery/discovery.ts";
import { questIdForCwd } from "../../lib/internal/quest/discovery/resolve-cwd.ts";
import { appendJourneyByPath } from "../../lib/internal/quest/documents/append-journey.ts";
import { appendHarnessLog } from "../../lib/internal/quest/documents/harness-log.ts";
import { mutateQuestFrontMatter } from "../../lib/internal/quest/fields/mutate.ts";
import {
	beganWith,
	takeFirstWords,
} from "../../lib/internal/quest/sessions/first-words.ts";
import {
	begunIn,
	wasSprouted,
} from "../../lib/internal/quest/sessions/kept-seed.ts";
import {
	indexSessionFiles,
	prunePhantomSessions,
} from "../../lib/internal/quest/sessions/session-liveness.ts";
import { sproutSeedFrom } from "../../lib/internal/quest/sessions/sprout-seed.ts";
import { firstPromptPending } from "../../lib/internal/session/first-prompt.ts";
import { getLastEntry } from "../../lib/internal/session/state.ts";
import { questSessionName } from "./render.ts";
import { readRecord } from "./sessions/records.ts";
import { noteStartedOn } from "./sessions/started-on.ts";
import type { QuestState } from "./state.ts";
import { orchestrate } from "./verbs/orchestrate.ts";

export {
	attachCurrentSession,
	attachSessionInQuestDir,
	captureSessionIdentity,
	createDocument,
	detachSessionFromLoaded,
	detachSessionIfOwner,
	detachSessionInQuestDir,
	ensureQuestsRoot,
	findQuestEntry,
	focusDocument,
	inventoryWorktrees,
	listAllQuests,
	reconcileSessionMembership,
	refreshLoadedSlice,
	refreshProgress,
	renameSessionInQuestDir,
	sealQuestDocuments,
	setLoadedKind,
	setLoadedStatus,
	setQuestPriorityByDir,
	stampQuestUpdated,
	unfocusDocument,
	unloadQuest,
	writeDocumentStage,
} from "../../lib/core/quest/lifecycle.ts";

/**
 * Add an entry to the loaded quest's Journey and stamp it updated.
 * The harness's own rather than core's, which still writes into the
 * README: this one writes the Journey file (see
 * lib/internal/quest/documents/journey.ts).
 */
export function appendJourneyEntry(state: QuestState, prose: string): boolean {
	if (!state.questDir) return false;
	// A quest with no README is one discovery reports at session start,
	// through the screen; saying it again here would go to the console,
	// which lands in pi's editor (lib/ui/aside.ts).
	if (!appendJourneyByPath(state.questDir, prose)) return false;
	stampQuestUpdated(state);
	return true;
}

/**
 * Note bookkeeping the harness did for the loaded quest in its
 * harness log, which keeps it out of the Journey sessions read.
 */
export function logHarnessEntry(state: QuestState, text: string): boolean {
	if (!state.questDir) return false;
	return appendHarnessLog(state.questDir, text);
}

/**
 * Mark a session detached on the loaded quest as its process shuts
 * down, unless another process has since taken it over.
 *
 * The lease compares the instance id attach stored with this
 * process's own, so both have to come from the same place. Attach
 * captures it through core's `captureSessionIdentity`, so this does
 * too. Reading it from the extension's own copy of the liveness module
 * gave a different id per copy, which made every shutdown believe
 * another process owned the session and left every README showing
 * its tabs active after they were gone.
 */
export function releaseSessionOnShutdown(
	state: QuestState,
	sessionId: string,
): void {
	if (!state.questDir) return;
	const { instanceId } = captureSessionIdentity(sessionId);
	detachSessionIfOwner(state.questDir, sessionId, instanceId);
}

/** Load a quest into state by id. */
export function loadQuest(
	state: QuestState,
	pi: ExtensionAPI,
	id: string,
): { ok: true } | { ok: false; guidance: string } {
	const entry = findQuestEntry(state, id);
	if (!entry) {
		return {
			ok: false,
			guidance: `No quest with id "${id}" under ${state.questsRoot}.`,
		};
	}
	state.questDir = entry.dir;
	state.questId = entry.doc.frontMatter.id;
	state.questTitle = entry.doc.title ?? null;
	state.questKind = entry.doc.frontMatter.kind;
	state.questStatus = entry.doc.frontMatter.status;
	state.questPriority = entry.doc.frontMatter.priority;
	state.questVerify = entry.doc.frontMatter.verify ?? null;
	state.scratchDir = entry.doc.frontMatter.scratchDir ?? null;
	state.documentPath = null;
	state.documentId = null;
	state.documentKind = null;
	state.documentTitle = null;
	state.documentStage = "idle";
	refreshProgress(state);
	const sessionName = questSessionName(entry.dir, entry.doc);
	if (sessionName) pi.setSessionName?.(sessionName);
	// Whatever loads a quest, the session is on one again by somebody's word.
	leftOnPurpose.delete(state);
	return { ok: true };
}

/**
 * The quest each session left on purpose, by detaching itself from it.
 * A start whose log names no quest walks up from its folder for one,
 * and a session mostly stands in its quest's own tree, so without this
 * the walk took it straight back onto the quest it had left.
 */
const leftOnPurpose = new WeakMap<QuestState, string>();

/**
 * Record the quest a session left on purpose, which the folder walk of
 * its later starts passes over. Set by a session detaching itself;
 * cleared by loading any quest.
 */
export function setLeftOnPurpose(
	state: QuestState,
	questId: string | undefined,
): void {
	if (questId) leftOnPurpose.set(state, questId);
	else leftOnPurpose.delete(state);
}

/**
 * Customtype tag used to persist the loaded quest and
 * focused document into the session history. The pi
 * session entries are the durable store; `restore` reads
 * the most recent entry on session_start and re-hydrates
 * the in-memory state from it. Same channel pr-workflow
 * uses for its roster, judge config and last run state.
 */
export const SESSION_KEY = "quest-workflow";

/** Snapshot persisted across reloads. */
interface PersistedState {
	/** The id of the loaded quest, when one is loaded. */
	questId: string | null;
	/**
	 * The absolute on-disk path of the focused document
	 * under the loaded quest. The path is the stable
	 * identifier inside the quest dir; the kind, stage and
	 * title get re-derived from the document's own
	 * frontmatter when restoring.
	 */
	documentPath: string | null;
	/**
	 * The session's working directory at persist time, so a
	 * resumed session has the cwd without re-deriving it from
	 * the tree or session store.
	 */
	cwd: string | null;
	/**
	 * The loaded quest's verification command, mirrored from its
	 * frontmatter so a peer extension can read it from this entry
	 * without parsing the quest.
	 */
	verify?: string | null;
	/**
	 * True when the person or the agent unfocused the plan on purpose,
	 * so a reload does not focus it again behind their back.
	 */
	unfocused?: true;
	/**
	 * The quest the session detached itself from, said only while it has
	 * none loaded, so a start standing in that quest's tree leaves it down.
	 */
	left?: string;
}

function snapshot(state: QuestState, cwd: string | null): PersistedState {
	const left = leftOnPurpose.get(state);
	return {
		questId: state.questId,
		documentPath: state.documentPath,
		cwd,
		verify: state.questVerify,
		...(!state.documentPath && unfocusedOnPurpose.has(state)
			? { unfocused: true as const }
			: {}),
		...(!state.questId && left !== undefined ? { left } : {}),
	};
}

/** Sessions whose plan was unfocused deliberately rather than never focused. */
const unfocusedOnPurpose = new WeakMap<QuestState, true>();

/**
 * Record whether the focused plan was put down on purpose. Set by
 * `unfocus`; cleared by `focus` and by loading a quest.
 */
export function setUnfocusedOnPurpose(state: QuestState, on: boolean): void {
	if (on) unfocusedOnPurpose.set(state, true);
	else unfocusedOnPurpose.delete(state);
}

/** Stages in which a plan is still being worked. */
const ACTIVE_STAGES: ReadonlySet<string> = new Set(["think", "draft", "build"]);

/** What {@link autoFocusPlan} did. */
export type AutoFocus =
	| { kind: "focused"; id: string; stage: string }
	| { kind: "choose"; ids: string[] }
	| { kind: "none" };

/**
 * Focus the plan this quest is being worked through, when there is
 * one to name: its primary plan while that is still active, otherwise
 * its only active plan. Several active plans and no usable primary is
 * a choice for whoever is working, so it is said rather than guessed.
 *
 * Work used to run with a quest loaded and no plan focused, because
 * loading a quest always cleared the focus and nothing put it back.
 */
export function autoFocusPlan(state: QuestState): AutoFocus {
	if (!state.questId || state.documentPath) return { kind: "none" };
	const entry = findQuestEntry(state, state.questId);
	if (!entry) return { kind: "none" };
	const active = entry.documents.filter(
		(d) =>
			d.doc.frontMatter.kind === "plan" &&
			ACTIVE_STAGES.has(d.doc.frontMatter.stage),
	);
	const primaryId = entry.doc.frontMatter.primaryPlanId;
	const chosen =
		active.find((d) => d.doc.frontMatter.id === primaryId) ??
		(active.length === 1 ? active[0] : undefined);
	if (chosen) {
		if (!focusDocument(state, chosen.path).ok) return { kind: "none" };
		return {
			kind: "focused",
			id: chosen.doc.frontMatter.id,
			stage: chosen.doc.frontMatter.stage,
		};
	}
	if (active.length > 1) {
		return { kind: "choose", ids: active.map((d) => d.doc.frontMatter.id) };
	}
	return { kind: "none" };
}

/** One sentence saying what {@link autoFocusPlan} did, or nothing. */
export function autoFocusSaid(focus: AutoFocus): string | undefined {
	if (focus.kind === "focused") {
		const next =
			focus.stage === "build"
				? ""
				: `; it is in ${focus.stage}, so \`build\` before implementing`;
		return `Focused plan ${focus.id}${next}.`;
	}
	if (focus.kind === "choose") {
		return `${focus.ids.length} active plans (${focus.ids.join(", ")}); focus the one being worked.`;
	}
	return undefined;
}

/**
 * Persist the current loaded-quest and focused-document
 * pointers into the session history.
 *
 * Skips the append when the snapshot equals the most
 * recent persisted entry. The tool_result hook fires on
 * every tool, so a long session that never touches the
 * quest tool used to accumulate dozens of identical
 * entries; the restore path only reads the latest one, so
 * everything past the first was dead weight. The skip
 * preserves restore semantics because `restore` still
 * reads the same data; it just doesn't have a fresh
 * copy of it on every keystroke.
 *
 * Dedup uses an in-memory key on QuestState (O(1)) when
 * one is set, falling back to a one-time `getLastEntry`
 * disk read when the cache is empty (fresh session). The
 * cache stays write-only inside `persist`: once we've
 * appended, we update it; every subsequent call within
 * the session compares against it without touching disk.
 *
 * Wired centrally from the tool_result hook in the
 * extension entry point, mirroring the pr-workflow
 * pattern.
 */
export function persist(
	state: QuestState,
	pi: ExtensionAPI,
	ctx?: ExtensionContext,
): void {
	// Until a quest the log names loads, nothing is written over the
	// log's word for it; retryPendingQuest tries it again.
	if (state.questId) letPendingGo(state);
	else if (state.pendingQuest) return;
	const current = snapshot(state, ctx?.cwd ?? null);
	const key = snapshotKey(current);
	if (state.lastPersistedKey === key) return;
	if (state.lastPersistedKey === undefined && ctx) {
		const prev = getLastEntry<PersistedState>(ctx, SESSION_KEY);
		if (prev && snapshotsEqual(prev, current)) {
			state.lastPersistedKey = key;
			return;
		}
	}
	pi.appendEntry(SESSION_KEY, current);
	state.lastPersistedKey = key;
}

function snapshotKey(s: PersistedState): string {
	return `${s.questId ?? ""}|${s.documentPath ?? ""}|${s.cwd ?? ""}|${s.verify ?? ""}|${s.unfocused ? "u" : ""}|${s.left ?? ""}`;
}

/**
 * Structural equality on persisted snapshots. Compares
 * by the full set of `PersistedState` keys so adding a
 * field later doesn't silently break the dedup behaviour.
 */
function snapshotsEqual(a: PersistedState, b: PersistedState): boolean {
	const aKeys = Object.keys(a) as (keyof PersistedState)[];
	const bKeys = Object.keys(b) as (keyof PersistedState)[];
	if (aKeys.length !== bKeys.length) return false;
	for (const key of aKeys) {
		if (a[key] !== b[key]) return false;
	}
	return true;
}

/**
 * Restore the persisted slice on session_start. Returns
 * true when something was hydrated, false when no entry
 * was recorded or the quest can't be loaded. On false the
 * caller falls through to its other restore paths (the
 * record, then the cwd walk) only when nothing was left
 * pending, which it checks on `state.pendingQuest`.
 * `behind` says the start's walk may be behind the disk, as one
 * whose signing gave up is: a quest it can't find is then held
 * pending rather than taken as gone. A caller that can't tell
 * passes nothing, and the tries' bound lets a gone one go.
 */
export function restore(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	behind = true,
): boolean {
	const saved = getLastEntry<PersistedState>(ctx, SESSION_KEY);
	if (!saved?.questId) return false;
	const named = {
		questId: saved.questId,
		...(saved.documentPath ? { documentPath: saved.documentPath } : {}),
		...(saved.unfocused ? { unfocused: true } : {}),
	};
	if (hydrate(state, pi, named)) return true;
	if (!behind) return false;
	// The walk a start reads may be stale, as a host's is when its
	// signings time out: the quest is held, not forgotten. A quest this
	// pi had loaded for an earlier conversation is not this one's, and
	// would otherwise be written over the log's word at the next persist.
	if (state.questId) unloadQuest(state);
	state.pendingQuest = named;
	state.pendingRetryAt = Date.now() + PENDING_RETRY_MS;
	state.pendingTries = 1;
	process.stderr.write(
		`[quest-workflow] a session waits for ${named.questId}, which its log names, while the walk of ${state.questsRoot} is behind\n`,
	);
	return false;
}

/**
 * How long a quest still waiting to load waits between tries. On a
 * host each try reads the quest's own folder again, and signs the
 * tree off the thread only when that can't catch it up.
 */
export const PENDING_RETRY_MS = 60_000;

/**
 * How many tries, the start's among them, a quest waiting to load gets
 * before it is taken as gone. Tries come at a tool's result, at least
 * PENDING_RETRY_MS apart, so the last is nine minutes after the start
 * at the earliest, longer than a signing holds its root before its disk
 * is taken to hang, and later for a session making fewer calls.
 */
export const PENDING_TRIES = 10;

/** What a try at the quest a session's log names came to. */
export type PendingTry = "loaded" | "waiting" | "gone";

/**
 * Try once more to load the quest this session's log names, at most
 * once in PENDING_RETRY_MS, reading its folder again first. `loaded`:
 * the caller then does what a start does for a quest it loaded.
 * `gone`: PENDING_TRIES found no such quest, so it is let go, and the
 * session is free to persist and load another. `waiting` otherwise,
 * and for a session with nothing pending.
 */
export function retryPendingQuest(
	state: QuestState,
	pi: ExtensionAPI,
	now = Date.now(),
): PendingTry {
	const pending = state.pendingQuest;
	if (!pending || state.questId) return "waiting";
	if (now < (state.pendingRetryAt ?? 0)) return "waiting";
	state.pendingRetryAt = now + PENDING_RETRY_MS;
	refreshQuests(state.questsRoot, [pending.questId]);
	if (hydrate(state, pi, pending)) return "loaded";
	const tries = (state.pendingTries ?? 1) + 1;
	if (tries < PENDING_TRIES) {
		state.pendingTries = tries;
		return "waiting";
	}
	letPendingGo(state);
	process.stderr.write(
		`[quest-workflow] a session lets go of ${pending.questId}, which its log names: ${tries} tries found no such quest\n`,
	);
	return "gone";
}

function letPendingGo(state: QuestState): void {
	delete state.pendingQuest;
	delete state.pendingRetryAt;
	delete state.pendingTries;
}

/**
 * Load the quest a session's log names and focus what it focused,
 * saying whether the quest loaded; one that did is no longer pending.
 */
function hydrate(
	state: QuestState,
	pi: ExtensionAPI,
	saved: NonNullable<QuestState["pendingQuest"]>,
): boolean {
	if (!loadQuest(state, pi, saved.questId).ok) return false;
	letPendingGo(state);
	if (saved.documentPath) {
		// The quest is loaded; try to restore the focused
		// document. A missing or unparsable document is not
		// fatal: the quest stays loaded and the user re-focuses
		// if they care to. A plan concluded since is not worth
		// focusing again; the active one is.
		focusDocument(state, saved.documentPath);
		if (state.documentPath && !ACTIVE_STAGES.has(state.documentStage)) {
			unfocusDocument(state);
		}
	}
	if (saved.unfocused && !state.documentPath) {
		setUnfocusedOnPurpose(state, true);
	} else {
		autoFocusPlan(state);
	}
	return true;
}

/** How the startup resolver chose the quest to load. */
export interface StartupResolution {
	source: "explicit" | "persisted" | "record" | "sprout" | "cwd" | "none";
	questId: string | null;
}

/**
 * The one startup resolution pipeline, with an explicit precedence:
 *
 * 1. An explicit request wins. A spawn ships the target quest id in
 *    an env var, and that intent must beat this session's persisted
 *    history, so a spawned tab that resumes a session lands on the
 *    quest it was opened for rather than the one that session last
 *    held.
 * 2. Persisted session history next. A /reload reuses the same
 *    session, so the last loaded quest and focused document are
 *    exactly the right thing to restore. A log that never said falls
 *    back to the quest whose README lists the session as active.
 *    Either way the session's attach then writes this pi over the
 *    entry, so its clean end lets the entry go.
 * 3. The cwd last. A fresh session with no history resolves from the
 *    quest directory or working tree it launched inside. A session
 *    handed a sprout's seed takes none of these while it has not
 *    begun: it makes its own quest (sessions/sprout-start.ts).
 *
 * Consumes and clears the env var so the hint never carries across an
 * in-process session restart; a caller that took them already, to
 * read the quests they name first, passes them as `hints`. `behind`
 * is restore's: whether the walk may be behind the disk. A spawn's
 * quest is never held pending: the start read it by name first, so
 * one it can't load is passed over for the log's, the record's or
 * the cwd's.
 */
export function resolveStartup(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	hints: LaunchHints = launchHints(ctx),
	behind = true,
): StartupResolution {
	// What an earlier conversation in this pi waited for, or last wrote to
	// its own log, is not this one's: a key it left would let a write this
	// log needs, as a quest let go, pass as already said.
	letPendingGo(state);
	state.lastPersistedKey = undefined;
	pendingWords(ctx).hints = hints;
	const autoloadId = hints.questId;
	const orchestrating = hints.orchestrate;
	const startsOn =
		autoloadId && loadQuest(state, pi, autoloadId).ok ? autoloadId : undefined;
	// Kept once: what a spawn from inside a sandbox is held to.
	noteStartedOn(ctx, startsOn);
	if (startsOn) {
		autoFocusPlan(state);
		if (orchestrating) orchestrate(state, { action: "orchestrate" }, true);
		return { source: "explicit", questId: state.questId };
	}
	// A log whose last word is that the session left a quest keeps
	// saying so: an earlier conversation's leaving is not this one's.
	const logged = getLastEntry<PersistedState>(ctx, SESSION_KEY);
	setLeftOnPurpose(
		state,
		!logged?.questId && typeof logged?.left === "string"
			? logged.left
			: undefined,
	);
	if (restore(state, pi, ctx, behind)) {
		return { source: "persisted", questId: state.questId };
	}
	// A log that names a quest has said; the record answers only one
	// that never did.
	if (!state.pendingQuest && restoreFromRecord(state, pi, ctx)) {
		return { source: "record", questId: state.questId };
	}
	// A sprout makes its own quest (sessions/sprout-start.ts), so it never takes
	// on the quest of whatever tree it was started in. Only a session that
	// has not begun is one: a start made again on a conversation is handed
	// the same seed, and would take up a quest the session left or make a
	// second where its seed names no sprout.
	if (sproutSeedFrom(hints.sprout) && !begunIn(logOf(ctx))) {
		return { source: "sprout", questId: null };
	}
	// Nor does a sprouted session started again, handed its seed or
	// keeping it in its log: its folder may be a tree another quest
	// owns, as a reviewer's is its change's author's, and joining that
	// one would hide that its own has ended.
	const session = ctx.sessionManager?.getSessionId?.() ?? "";
	if (wasSprouted(hints.sprout, logOf(ctx), session)) {
		return { source: "none", questId: null };
	}
	// The cwd walk is the only path that attaches a fresh session
	// it never chose. When the user disables it, a fresh session
	// stays idle rather than adopting whatever quest happens to
	// own the working tree, which keeps unrelated sessions off the
	// quest's session list. A session whose log names a quest not yet
	// loaded keeps waiting for it rather than taking its folder's.
	if (state.autoloadFromCwd && !state.pendingQuest) {
		restoreFromCwd(state, pi, ctx);
		autoFocusPlan(state);
	}
	return {
		source: state.questId ? "cwd" : "none",
		questId: state.questId,
	};
}

/** Every entry of the session's log, or none where it has no log to read. */
export function logOf(ctx: ExtensionContext): readonly unknown[] {
	return ctx.sessionManager?.getEntries?.() ?? [];
}

/**
 * The quests a start can know before it resolves one: the one it had,
 * the one its log last named and the one its spawn asks for, so a host
 * reads those again rather than signing its whole tree.
 */
export function questsAStartKnows(
	state: QuestState,
	ctx: ExtensionContext,
	hints: LaunchHints,
): (string | null | undefined)[] {
	const logged = getLastEntry<PersistedState>(ctx, SESSION_KEY)?.questId;
	return [state.questId, logged, hints.questId];
}

/**
 * The launch hints this start read and has yet to say, which a sprout's
 * start reads and leaves its own first words in.
 */
export function pendingWords(ctx: ExtensionContext): { hints?: LaunchHints } {
	return sessionSlot(
		"agentic-harness.quest-workflow.launch-words",
		ctx,
		() => ({}),
	);
}

/**
 * Take what a spawn left a session it started to say first
 * (lib/internal/quest/sessions/first-words.ts), and answer the send that makes
 * it a turn of its own, so it sets to work without being poked. Words
 * left for it are taken either way, so none wait for a later start; a
 * session whose own command line gave pi a first prompt is told
 * nothing more, since that prompt is its first turn, and gets no send.
 * Either way it leaves word that it took them, for the spawn that
 * looks for its first turn.
 *
 * Words are said as they were left, a user message as every turn the
 * harness starts is (lib/internal/automated.ts). Whoever wrote them
 * marked them, never this send, which can't tell whose they are: a quest
 * spawn's and a sprout's come under the automated header
 * (sessions/sprout-start.ts), and a host's may be words the person
 * typed in the launcher, which a send past its first-prompt window must
 * not say are no one's.
 *
 * The caller sends once every extension's session_start has finished,
 * not merely the next turn of the event loop. pi awaits each handler
 * in turn, so a prompt sent on the next turn went out while later ones
 * still awaited: before codemode, the gateway's helpers and neovim's
 * surface were settled. The tool set then changed after the first
 * turn, and the whole of it was declared again into a prefix that kept
 * the first copy too, about 21,700 tokens on every turn until the first
 * compaction, in 76 of 87 fresh sessions from 3 to 4 November.
 */
export function sayFirstWords(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	sessionId: string | undefined,
	pending: () => boolean = firstPromptPending,
	dir?: string,
): (() => void) | undefined {
	const slot = pendingWords(ctx);
	const hints = slot.hints ?? launchHints(ctx);
	delete slot.hints;
	const token = hints.firstWordsToken;
	const putOff = pending();
	const again =
		hints.firstWords !== undefined && beganWith(logOf(ctx), hints.firstWords);
	// The node's file is taken even when words were settled already (a
	// sprout's, or none on a replay), so it's removed and its .taken
	// record left, rather than waiting to be said to another start. It
	// records a turn said only when one goes out: none on a hushed replay.
	const taken = takeFirstWords([token, sessionId], dir, Date.now(), {
		...(sessionId ? { sessionId } : {}),
		said: !putOff && !again && hints.firstWords !== "",
	});
	const words = hints.firstWords ?? taken;
	if (!words || putOff || again) return undefined;
	return () => {
		const idle = ctx.isIdle?.() ?? true;
		pi.sendUserMessage(words, idle ? undefined : { deliverAs: "followUp" });
	};
}

/**
 * Load the quest whose README lists this session as active, when its own
 * log never said which it had: a pi ended before its first tool call
 * writes no history, so a pi resumed on that log loaded nothing, and its
 * quest kept the dead pi's entry. On 7 November drill session 01a1b947
 * was spawned at 22:50, killed a minute on, resumed at 23:15 with no
 * quest, and when that pi was ended cleanly the entry stayed active and
 * cadence started it again (80ECO2).
 *
 * Where several list it, the quest its registry record says it had
 * loaded wins, and only then the newest entry, should a straggler list
 * it too. An attach lists a session on a quest it carries without
 * loading it, and its entry is the newest: on 28 November RTOIMQ's
 * session, attached to 5D8E64's quest at 18:20, resumed at 20:14 onto
 * that quest, so it signed as 5D8E64 and its five lanes' messages to
 * RTOIMQ went unheard until a reload. Answers whether a quest was
 * loaded.
 */
export function restoreFromRecord(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
): boolean {
	const sessionId = ctx.sessionManager?.getSessionId?.();
	if (!sessionId) return false;
	const { index } = discoverQuests(state.questsRoot);
	const listing = [...index.quests.values()]
		.flatMap((entry) =>
			entry.doc.frontMatter.sessions
				.filter((s) => s.id === sessionId && s.status === "active")
				.map((s) => ({
					id: entry.doc.frontMatter.id,
					started: s.started ?? "",
				})),
		)
		.sort((a, b) => b.started.localeCompare(a.started));
	const had = readRecord(sessionId)?.quest;
	const chosen = listing.find((entry) => entry.id === had) ?? listing[0];
	if (!chosen) return false;
	if (!loadQuest(state, pi, chosen.id).ok) return false;
	autoFocusPlan(state);
	return true;
}

/** Restore on session_start by re-reading from disk if a quest dir was remembered. */
export function restoreFromCwd(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
): void {
	const rawCwd = ctx.cwd;
	if (!rawCwd) return;
	const { index } = discoverQuests(state.questsRoot);
	const questId = questIdForCwd(index, rawCwd);
	// The quest the session detached itself from is not taken up again
	// for standing in its tree; a spawn for it, or a load, still is.
	if (questId && questId !== leftOnPurpose.get(state)) {
		loadQuest(state, pi, questId);
	}
}

/**
 * Drop no-log phantom sessions from the loaded quest's frontmatter.
 *
 * Ephemeral fan-outs that predate the attach guard left detached
 * ids with no log behind; this garbage-collects them when a quest
 * is loaded, so a quest self-heals on next touch. Only provable
 * phantoms go (detached and log-less); active and logged sessions
 * are untouched. No-ops when nothing is prunable.
 */
export function prunePhantomSessionsOnLoaded(state: QuestState): {
	removed: number;
} {
	if (!state.questDir) return { removed: 0 };
	const index = indexSessionFiles(sessionsDir());
	let removed = 0;
	mutateQuestFrontMatter(state.questDir, (fm) => {
		const { kept, removed: gone } = prunePhantomSessions(fm.sessions, (id) =>
			index.has(id),
		);
		removed = gone.length;
		// Return undefined when nothing changed so the write is
		// skipped: a no-op prune must not rewrite the README or
		// bump `updated` on every load.
		if (gone.length === 0) return undefined;
		return { ...fm, sessions: kept };
	});
	return { removed };
}
