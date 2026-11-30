/**
 * Public types for the quest library.
 *
 * A `Quest` is one node in the hierarchy: a top-level
 * quest, a subquest under another quest, or a free-standing
 * sidequest. A `QuestDocument` is one of the four kinds of
 * focused-work artifact (plan, research, brief, report) that
 * lives under a quest's directory.
 */

import type { TickedOwner } from "../internal/process-ticks.ts";

export type QuestKind = "quest" | "subquest" | "sidequest";

export type QuestStatus =
	| "active"
	| "paused"
	| "blocked"
	| "concluded"
	| "retired";

export type QuestPriority =
	| "driving"
	| "active"
	| "queued"
	| "bench"
	| "someday";

export type DocumentKind = "plan" | "research" | "brief" | "report";

export type DocumentStage =
	| "think"
	| "draft"
	| "build"
	| "concluded"
	| "retired";

/** Alias to an external system entity. */
export interface QuestAlias {
	type: string;
	value: string;
}

/** Lifecycle status of a pi session attached to a quest. */
export type SessionStatus = "active" | "detached";

/**
 * A working tree the quest owns. The tree's path is the
 * canonical identifier; the other fields let `quest show`
 * render useful state without crawling git.
 */
export interface QuestTree {
	/** Absolute path to the tree's working directory. */
	path: string;
	/** Branch checked out in the tree, when applicable. */
	branch?: string;
	/** Origin repo's root, when the provider knows it. */
	repoRoot?: string;
	/**
	 * Id of the tree provider that created this tree. The
	 * prune side uses this to look up the same provider
	 * later, even when registry order has changed.
	 */
	providerId: string;
	/**
	 * Zones loaded into the tree's sparse checkout, when
	 * the provider supports it. The built-in git-worktree
	 * provider leaves this empty; the world dev-tree
	 * provider tracks `tec checkout add` results here.
	 */
	zones?: string[];
	/**
	 * How this tree came to be on the quest. `scaffolded`
	 * means the tool created it (via `tree-add`) and may
	 * auto-prune it on conclude or retire. `adopted` means a
	 * pre-existing tree the quest only references; it is
	 * never auto-pruned. An absent marker (legacy or
	 * hand-registered) is treated as keep, never auto-pruned.
	 * Whatever its mark, an older tree in the working layer's own
	 * folder goes by the sweep's idle rules while the quest lives,
	 * since the broker cut it and a session working there adopted it.
	 *
	 * This is advisory ownership state, not a trust boundary: it
	 * lives in the quest README, which the agent may write, so an
	 * already-compromised agent could restamp it. The destructive
	 * prune still refuses a dirty or unmerged tree unless forced, so
	 * the marker is one layer of a defence in depth, not the only
	 * guard on deletion.
	 */
	origin?: "scaffolded" | "adopted";
	/**
	 * The machine the tree was cut or adopted on, as `hostname()` names
	 * it. A quest shared between machines lists both machines' trees,
	 * and only this one acts on its own (see `treePlace`). Absent on a
	 * tree recorded before machines were named.
	 */
	host?: string;
}

/**
 * A prune attempt blocked on safety: dirty state, unmerged
 * branch, attached session. Persisted on the quest so the
 * workflow can resume the conversation after a restart.
 *
 * Stored as an array on `QuestFrontMatter.pendingPrune` so
 * a quest can carry several blocked trees at once (a
 * `retire` may surface more than one).
 */
export interface PendingPrune {
	/** Path of the tree the user is trying to prune. */
	path: string;
	/** Human-readable reason: "dirty", "unmerged", etc. */
	reason: string;
	/** When the prune was attempted. ISO 8601. */
	detectedAt: string;
}

/**
 * A pi session that has driven a quest. The session id is the
 * canonical identifier; the other fields are convenience
 * metadata so a `quest show` can render a useful list without
 * having to cross-reference pi's session log.
 */
export interface QuestSession {
	id: string;
	name?: string;
	cwd?: string;
	started?: string;
	status?: SessionStatus;
	/**
	 * Whether it was attached by hand, with `session-attach`, rather
	 * than by loading the quest. A session keeps such a record active
	 * beside the quest it has loaded: the start's reconcile, which
	 * detaches the session from every other quest, spares it, where
	 * before a deliberate attach to a second quest read detached at the
	 * next reload or resume (CGFUHT, at 19:36 and 20:23). A detach clears
	 * it. Written only when true.
	 */
	deliberate?: boolean;
	/**
	 * Id minted once per pi process start, identifying which process
	 * holds this session so the lease can be released only by its owner.
	 */
	instanceId?: string;
	/**
	 * The OS process identity captured at attach, so liveness can be
	 * probed later. A bare pid is not enough; the host and start token
	 * guard against pid reuse and remote processes.
	 */
	process?: {
		hostId: string;
		pid: number;
		startToken: string;
		/**
		 * The boot the process was observed under. A reboot invalidates
		 * every pid at once, so a session recorded under an earlier boot
		 * is dead whatever now holds its pid. Absent on records written
		 * before this was captured, and on hosts that publish no token.
		 */
		bootToken?: string;
		/**
		 * The process's start in clock ticks since boot, where the machine
		 * counts them (Linux). Unlike the start token it never moves
		 * with the clock or a suspend, so within one boot it names the
		 * process exactly.
		 */
		startTicks?: number;
		/** A hosted conversation and the owner published in its host list. */
		hosted?: {
			host: string;
			session: string;
			owner: TickedOwner;
		};
	};
	/**
	 * The terminal surface the session ran in, as a probeable handle.
	 * `scope` is the mux socket that makes `value` (a pane id)
	 * meaningful across terminal instances and hosts.
	 */
	terminal?: {
		driverId: string;
		value: string;
		scope?: string;
		/**
		 * Host the terminal was captured on. Carried on the terminal
		 * itself so a pane stays probeable even when no process
		 * identity was captured (a host where the start token could not
		 * be read).
		 */
		hostId?: string;
	};
}

/** Frontmatter for a quest README. */
export interface QuestFrontMatter {
	id: string;
	/**
	 * The quest's short name: what it is about in two or three words,
	 * such as "Agentic loop". It names the session, and so the
	 * terminal's window title, in place of the id and the long title.
	 */
	short?: string;
	/**
	 * Whether the quest orchestrates: the live session that has it loaded
	 * is the orchestrator of every quest below it, up to the next quest
	 * below that orchestrates too.
	 */
	orchestrator?: boolean;
	/**
	 * The quest that orchestrates this one when it is not the nearest
	 * orchestrating quest above it, as for work an orchestrator takes on
	 * from outside its tree. It wins over the walk up `parent`.
	 */
	orchestratedBy?: string;
	/**
	 * Whether the quest is the person's steward: the live session that has
	 * it loaded carries what needs the person from every quest below it,
	 * up to the next quest below that is a steward too, and nothing else.
	 * Kept apart from `orchestrator`, which says who orders work, so the
	 * person's path never doubles as where work questions go.
	 */
	steward?: boolean;
	/**
	 * How its sessions hear the mesh. `addressed` hears in full only what
	 * is put to them (their address, an answer, a hold, their
	 * orchestrator's pivot) and glances at the rest, as Joel's router
	 * does; unset, they hear as every peer does.
	 */
	hears?: "addressed";
	/**
	 * The realm the quest was made in, as its session's `MYCELIUM_REALM`
	 * named it. What reads quests across realms lets only a marked one
	 * cross; an unmarked quest never does.
	 */
	realm?: string;
	kind: QuestKind;
	parent: string | null;
	status: QuestStatus;
	priority: QuestPriority;
	rank: number;
	started: string;
	updated: string;
	due?: string;
	eta?: string;
	aliases: QuestAlias[];
	sessions: QuestSession[];
	trees?: QuestTree[];
	pendingPrune?: PendingPrune[];
	/**
	 * Absolute path to the quest's managed scratch directory, created
	 * on demand under the OS temp dir. Persisted so it survives across
	 * sessions and can be reaped on conclude or retire.
	 */
	scratchDir?: string;
	/**
	 * Bag of unrecognised top-level frontmatter keys we read
	 * back from disk so we can write them out unchanged. The
	 * README is human-editable; user-added fields survive
	 * round-trip.
	 */
	_extra?: Record<string, unknown>;
	/**
	 * Document id of the plan the agent first drafts on this
	 * quest. The build-stage tree gate consults this so the
	 * "primary plan" definition is deterministic across
	 * file-system orderings.
	 */
	primaryPlanId?: string;
	/**
	 * Verification command for work on this quest, run by the
	 * verification workflow's medium layer in preference to a
	 * project script. Lets a quest that spans a subdirectory or
	 * a single zone name the exact check that proves its work,
	 * rather than the whole repo's.
	 */
	verify?: string;
}

/** Frontmatter for a quest document (plan, research, etc.). */
export interface DocumentFrontMatter {
	id: string;
	kind: DocumentKind;
	quest: string;
	stage: DocumentStage;
	updated: string;
	/**
	 * Round counter for a research doc that records repeated
	 * passes against the same subject (e.g. council reviews).
	 * Persisted in frontmatter so consumers don't have to
	 * count headings in the body to know which round they are
	 * appending.
	 */
	rounds?: number;
	/** Subject tag, e.g. "pr-review". Used for round-trip matching. */
	subject?: string;
	/** Bag of unrecognised top-level keys, mirrored from QuestFrontMatter. */
	_extra?: Record<string, unknown>;
}

/** A parsed quest README. */
export interface QuestDoc {
	frontMatter: QuestFrontMatter;
	body: string;
	/** Title from the body's H1, or undefined when absent. */
	title?: string;
}

/** A parsed quest document (plan/research/brief/report). */
export interface QuestDocumentDoc {
	frontMatter: DocumentFrontMatter;
	body: string;
	title?: string;
}

/** A cast bullet parsed out of a quest README's Cast section. */
export interface CastEntry {
	/** Role keyword (e.g. "owner", "reviewer"). Lowercase. */
	role: string;
	/** The person's name or handle as it appears in the bullet. */
	subject: string;
	/** Prose after the subject, including any inline links. */
	prose: string;
}

/** A journey entry parsed out of the Journey section. */
export interface JourneyEntry {
	date: string;
	prose: string;
}
