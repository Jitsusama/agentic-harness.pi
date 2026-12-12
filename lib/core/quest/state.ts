/**
 * Runtime state for the quest workflow. Two layers:
 *
 * 1. The loaded quest: which campaign we're currently in.
 *    There can be at most one at a time.
 * 2. The focused document: which plan, research, brief or
 *    report under that quest the agent is currently driving
 *    through the stage machine. At most one at a time.
 *
 * Both layers are caches derived from disk. The quest README
 * and the focused document are the real sources of truth;
 * the state holds enough projection to drive the status bar
 * and the discipline gates without re-reading on every turn.
 */

import type {
	DocumentKind,
	QuestKind,
	QuestPriority,
	QuestSession,
	QuestStatus,
} from "../../quest/types.ts";
import type { WorkspaceUsers } from "../internal/quest/workspace.ts";
import { DEFAULT_SESSION_RETENTION_DAYS } from "./config.ts";
import type { Stage } from "./machine.ts";

/** What a machine says of who else stands within a tree. */
export interface StoodIn {
	/**
	 * Why the tree's provider isn't told the tree's work has ended: what
	 * stands there and what frees it, or what couldn't be read.
	 */
	readonly why: string;
	/**
	 * Whether a live session is among what stands there, whoever's
	 * quest it is: the tree isn't taken from under one.
	 */
	readonly live: boolean;
}

/** Runtime state for the loaded quest and focused document. */
export interface QuestState {
	/**
	 * Where the quest tree lives on disk. Settled at
	 * extension startup; the user changes it through the
	 * config file.
	 */
	questsRoot: string;

	/**
	 * Whether a fresh session may auto-load a quest from its
	 * working directory at session start. When false, a fresh
	 * session stays idle until an explicit `quest load`; the
	 * spawn env-var hint and this session's persisted /reload
	 * history are unaffected. Settled at startup from config;
	 * defaults to true to preserve the cd-and-attach flow.
	 */
	autoloadFromCwd: boolean;

	/**
	 * How many days a closed session record is kept before being
	 * forgotten. Settled at startup from config.
	 */
	sessionRetentionDays: number;

	/**
	 * Who works in a folder, so a seal leaves a scratch folder one still
	 * uses. Unset, it reads this machine's `/proc`, which takes a quarter
	 * second on a machine running 2,000 processes, and the hosts' rosters.
	 */
	readonly inUse?: WorkspaceUsers;

	/**
	 * Why a session whose record says it left the quest still counts as
	 * standing in a tree, or nothing where no pi here runs it or will,
	 * so a tree isn't taken from under it. Only a suite sets this:
	 * unset, the machine itself is asked, by the session's id and by
	 * the process its record names.
	 */
	readonly sessionRuns?: (session: QuestSession) => string | undefined;

	/**
	 * What else on this machine stands within the tree at `path`,
	 * beyond the quest's own sessions, or what of the machine couldn't
	 * be read; nothing where nobody does. `own` is the quest that asks.
	 * Only a suite sets this: unset, the machine itself is asked, by its
	 * sessions' records, its hosts' rosters, the mesh and its processes.
	 */
	readonly standsWithin?: (
		path: string,
		own?: string,
	) => Promise<StoodIn | undefined>;

	/** Absolute path to the loaded quest's directory. */
	questDir: string | null;
	/** The loaded quest's id (QEST-...). */
	questId: string | null;
	/** The loaded quest's title (H1). */
	questTitle: string | null;
	/** The loaded quest's kind. */
	questKind: QuestKind | null;
	/** The loaded quest's status. */
	questStatus: QuestStatus | null;
	/** The loaded quest's priority bucket. */
	questPriority: QuestPriority | null;
	/**
	 * The loaded quest's verification command, or null when it
	 * declares none. Mirrored from the quest frontmatter so the
	 * verification workflow can read it from this session entry
	 * without parsing the quest itself.
	 */
	questVerify: string | null;

	/**
	 * The loaded quest's managed scratch directory, or null when it
	 * has none yet. Created on demand under the OS temp dir, recorded
	 * on the quest frontmatter and mirrored here so the gate can
	 * classify scratch writes without a disk read. Reaped on conclude
	 * and retire.
	 */
	scratchDir: string | null;

	/** Focused document path under the loaded quest, when one is focused. */
	documentPath: string | null;
	/** Focused document id (PLAN-/RSCH-/BRIF-/RPRT-...). */
	documentId: string | null;
	/** Focused document kind. */
	documentKind: DocumentKind | null;
	/** Focused document title (H1). */
	documentTitle: string | null;
	/** Focused document stage. */
	documentStage: Stage;

	/**
	 * Progress for the status bar. When a document is
	 * focused, these mirror that document's checkboxes.
	 * Otherwise they mirror the quest README's checkboxes.
	 */
	done: number;
	total: number;
	/**
	 * Verbatim prose of the first unchecked checkbox in the
	 * source the counter walked. Carried so the widget can
	 * paint `→ {item}` without re-parsing the body.
	 */
	currentItem?: string;

	/**
	 * Cache of the most recently persisted snapshot's
	 * `${questId ?? ""}|${documentPath ?? ""}` key. The
	 * tool_result hook fires on every tool call; comparing
	 * against this cache is O(1) and avoids reading the
	 * session history from disk to dedup. The cache is
	 * advisory: when it's missing (a fresh session), the
	 * dedup path falls back to `getLastEntry`.
	 */
	lastPersistedKey?: string;

	/**
	 * The quest this session's log last said it held, while it can't be
	 * loaded: a start on a host whose tree walk was stale or timed out
	 * found no such quest yet. Until it loads, the session loads or
	 * unloads a quest itself, or ten tries find no such quest
	 * (PENDING_TRIES), nothing is written over the log's word, so
	 * a slow disk can't make a session forget its quest. On 20 November a
	 * host restart's signings timed out and a session wrote `questId:
	 * null` over a quest it had held for two days.
	 */
	pendingQuest?: {
		readonly questId: string;
		readonly documentPath?: string;
		readonly unfocused?: boolean;
	};

	/** When the pending quest may next be tried, in ms since the epoch. */
	pendingRetryAt?: number;

	/** How many tries the pending quest has had, the start's among them. */
	pendingTries?: number;

	/**
	 * The documents of quests this session was shown through its
	 * machine's node, by id: the quest each belongs to and its name
	 * there, which a document's id alone doesn't say.
	 */
	shownElsewhere?: Map<string, { quest: string; name: string }>;
}

/**
 * Build a fresh, idle state. The caller resolves the
 * questsRoot from the package config (see
 * `resolveQuestsRoot` in config.ts) and passes it in, so
 * this stays a pure constructor with no environment or
 * filesystem side-effects.
 */
export function createQuestState(opts: {
	questsRoot: string;
	autoloadFromCwd?: boolean;
	sessionRetentionDays?: number;
	inUse?: WorkspaceUsers;
	sessionRuns?: (session: QuestSession) => string | undefined;
	standsWithin?: (path: string, own?: string) => Promise<StoodIn | undefined>;
}): QuestState {
	return {
		questsRoot: opts.questsRoot,
		...(opts.inUse ? { inUse: opts.inUse } : {}),
		...(opts.sessionRuns ? { sessionRuns: opts.sessionRuns } : {}),
		...(opts.standsWithin ? { standsWithin: opts.standsWithin } : {}),
		autoloadFromCwd: opts.autoloadFromCwd ?? true,
		sessionRetentionDays:
			opts.sessionRetentionDays ?? DEFAULT_SESSION_RETENTION_DAYS,
		questDir: null,
		questId: null,
		questTitle: null,
		questKind: null,
		questStatus: null,
		questPriority: null,
		questVerify: null,
		scratchDir: null,
		documentPath: null,
		documentId: null,
		documentKind: null,
		documentTitle: null,
		documentStage: "idle",
		done: 0,
		total: 0,
		currentItem: undefined,
		lastPersistedKey: undefined,
	};
}
