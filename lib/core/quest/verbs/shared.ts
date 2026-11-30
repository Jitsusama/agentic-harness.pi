/**
 * Shared types and helpers for the quest verb modules.
 *
 * The portable subset of agentic-harness.pi's verbs/shared.ts:
 * `currentSessionId` and `isPersistedSession` are dropped, since
 * both duck-type pi's own `ctx.sessionManager` (its resident
 * session id and persistence flag) and have no equivalent in an
 * adapter with no such session manager. Each adapter supplies its
 * own answer to "what session am I" -- pi from its ExtensionContext,
 * a CLI-driven adapter from whatever it has (an env var, a flag, or
 * nothing at all).
 */

export interface QuestToolParams {
	action: string;
	id?: string;
	url?: string;
	title?: string;
	parent?: string;
	kind?: string;
	note?: string;
	/** The new text of a document section, without its heading. */
	body?: string;
	reason?: string;
	priority?: string;
	status?: string;
	target?: string;
	ref?: string;
	query?: string;
	since?: string;
	until?: string;
	field?: string;
	refType?: string;
	pattern?: string;
	role?: string;
	name?: string;
	layout?: string;
	/** spawn and reopen-sessions: the terminal to open in, by driver or launcher id. */
	terminal?: string;
	/** spawn: attended or background, to open the session in the realm's shared host. */
	host?: string;
	/** spawn and reopen-sessions: innermost or outermost, for a nested session. */
	nesting?: string;
	/** spawn: the machine to start the session on, held by its mycelium node. */
	machine?: string;
	/** spawn: what the machine must be, as `kind=value` or `cloud`, for the node to choose. */
	needs?: string[];
	/**
	 * spawn: the fence the session tells the node it runs in, fence or
	 * strict; need-add and need-remove: the quest's own.
	 */
	fence?: string;
	/** spawn: the model the session runs on, as provider/id or an id alone. */
	model?: string;
	/** spawn: the session's thinking level, off to xhigh. */
	thinking?: string;
	command?: string;
	cwd?: string;
	sessionId?: string;
	scope?: string;
	force?: boolean;
	dryRun?: boolean;
	limit?: number;
	offset?: number;
}

export type QuestResult =
	| { ok: true; message: string; details?: Record<string, unknown> }
	| { ok: false; guidance: string };

export const QUEST_KINDS_SET = new Set(["quest", "subquest", "sidequest"]);
export const DOCUMENT_KINDS_SET = new Set([
	"plan",
	"research",
	"brief",
	"report",
]);

/**
 * Build a structured refusal result.
 *
 * The mark goes on here, in the text the model reads, not only in the
 * colour a human sees. `⊘` was agentic-harness.pi's one mark for
 * no, shared by all its surfaces; reused here for the same reason.
 */
export function refuse(guidance: string): QuestResult {
	return { ok: false, guidance: `${REFUSED} ${guidance}` };
}

/** The shared mark for no. */
const REFUSED = "⊘";

/**
 * The entries of a comma-separated batch, each trimmed, blank ones
 * dropped: how every verb taking several ids or aliases reads them.
 */
export function commaList(input: string | undefined): string[] {
	return (input ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
}

/** Build a structured success result. */
export function ok(
	message: string,
	details?: Record<string, unknown>,
): QuestResult {
	return { ok: true, message, details };
}
