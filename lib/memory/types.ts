/**
 * Types for cross-session memory: durable facts scoped to a
 * quest, a project, or globally, with lifecycle-based
 * retention rather than age-based eviction.
 */

/** Where a fact applies. Recall widens a quest or project scope to include global. */
export type Scope =
	| { readonly kind: "global" }
	| { readonly kind: "project"; readonly path: string }
	| { readonly kind: "quest"; readonly id: string };

/** A fact's lifecycle status. Only active facts are recalled. */
export type FactStatus = "active" | "invalidated" | "archived";

/** A durable, scoped fact the agent chose to remember. */
export interface Fact {
	readonly id: number;
	/** Serialized scope key (see serializeScope). */
	readonly scope: string;
	readonly text: string;
	readonly tags: readonly string[];
	readonly source?: string;
	readonly status: FactStatus;
	readonly createdAt: number;
	readonly recalledCount: number;
	readonly lastRecalledAt?: number;
}

/** Input to retain a new fact. */
export interface RetainInput {
	readonly scope: Scope;
	readonly text: string;
	readonly tags?: readonly string[];
	readonly source?: string;
}

/** A recall query: facts in a scope, optionally keyword-filtered. */
export interface RecallQuery {
	readonly scope: Scope;
	/** Keyword or tag substring to match. Omit for all facts in scope. */
	readonly text?: string;
	/** Widen to include global facts. Defaults to true. */
	readonly includeGlobal?: boolean;
	/** Maximum facts to return. Defaults to a small budget. */
	readonly limit?: number;
}

/** What a session's start is shown of a scope's facts. */
export interface NewestFacts {
	/** The newest of them, newest first. */
	readonly facts: readonly Fact[];
	/** How many older ones are kept and not among them. */
	readonly older: number;
}

/** The memory store's public surface. */
export interface MemoryStore {
	/** Store a durable fact and return it. */
	retain(input: RetainInput): Promise<Fact>;
	/** Recall active facts for a scope, bumping their recall stats. */
	recall(query: RecallQuery): Promise<Fact[]>;
	/**
	 * The newest active facts of a scope and of the global one, the last
	 * kept first whatever the clock said, and no more than `limit`, with
	 * how many older ones are kept past them. For a session's start,
	 * where nobody asked for them: it
	 * leaves their recall stats alone. On 7 December a quest's first
	 * twelve facts, shown once at a start, led every later start, since
	 * showing them had counted as a recall and the most recalled led; a
	 * fact kept after them never reached a start.
	 */
	newest(scope: Scope, limit: number): Promise<NewestFacts>;
	/**
	 * Every active fact in exactly this scope, oldest first, for
	 * carrying them elsewhere; it leaves their recall stats alone,
	 * since nobody recalled them.
	 */
	active(scope: Scope): Promise<Fact[]>;
	/** Synthesize a short answer over the facts matching a scope. */
	reflect(query: { scope: Scope; question: string }): Promise<string>;
	/** Amend a fact's text or tags. Returns the updated fact, or null. */
	edit(
		id: number,
		patch: { text?: string; tags?: readonly string[] },
	): Promise<Fact | null>;
	/** Retire a fact so it is never recalled again. */
	invalidate(id: number): Promise<void>;
	/**
	 * Marks facts as held on this machine, each with why, answering the
	 * ids newly marked. A fact marked before keeps its first reason, and
	 * an id the store has no fact for is not marked. The
	 * mark stays until the fact is invalidated or its scope concluded,
	 * whatever its text is amended to. Each newly marked is owed to the
	 * record of holds until {@link recorded} says it was written there.
	 */
	hold(
		holds: readonly { readonly id: number; readonly reason: string }[],
	): Promise<number[]>;
	/**
	 * The holds of facts in exactly this scope that the record of holds
	 * hasn't taken, each with its reason, by id, lowest first: whatever
	 * became of the fact since, its scope dropped too, and whichever
	 * session marked it.
	 */
	owed(
		scope: Scope,
	): Promise<{ readonly id: number; readonly reason: string }[]>;
	/** Says the record of holds took the holds of these facts, so none is owed. */
	recorded(ids: readonly number[]): Promise<void>;
	/**
	 * Which of these facts are marked held, by id, lowest first,
	 * whatever became of each since: one invalidated or archived, or
	 * dropped with its scope, keeps its mark, so a look that read it
	 * while it was active still finds it held.
	 */
	marked(ids: readonly number[]): Promise<number[]>;
	/**
	 * Archive or drop every fact in a scope, for when the scope's
	 * owner (a quest, say) concludes or retires. Returns the count
	 * affected.
	 */
	concludeScope(scope: Scope, mode: "archive" | "drop"): Promise<number>;
	/**
	 * The weakest active facts in a scope beyond a soft cap
	 * (least recalled, oldest first), surfaced for curation. Never
	 * deletes; a true old fact is never silently evicted.
	 */
	weakestBeyondCap(scope: Scope, cap: number): Promise<Fact[]>;
	/** Close the underlying database. */
	close(): Promise<void>;
}
