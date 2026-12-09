/**
 * The lines sessions on this machine wrote that answer a recall: a
 * stub until the reader is written.
 */

import type { RecallAsk } from "./recall-ask.ts";
import type { Who } from "./wrote.ts";

/** One line found. */
export interface Found {
	/** The log's entry it is a line of. */
	readonly entry: string;
	/** Which of the entry's lines it is, from 0. */
	readonly nth: number;
	readonly who: Who;
	readonly text: string;
}

/** What one session wrote that answers. */
export interface Recalled {
	readonly id: string;
	/** The newest first. */
	readonly lines: readonly Found[];
	/** How many older lines answer too, or that more may. */
	readonly older: number | "more";
}

/** A recall's answer of one machine. */
export interface RecallAnswer {
	readonly recalled: readonly Recalled[];
	/** The sessions nothing was read of. */
	readonly unread: readonly string[];
}

/** Where the logs are, and what the read is held to. */
export interface RecallFrom {
	/** pi's sessions folder. */
	readonly folder: string;
	/** When the read stops, epoch ms. */
	readonly until: number;
	/** The clock, for tests. */
	readonly now?: () => number;
	/** The most bytes of text the answer holds, for tests. */
	readonly textMost?: number;
}

/** The folder pi keeps its sessions' logs in, as pi finds it. */
export function sessionsFolder(
	_env: Record<string, string | undefined>,
): string | undefined {
	return undefined;
}

/** What the sessions `ask` names wrote that answers it. */
export function recalled(ask: RecallAsk, _from: RecallFrom): RecallAnswer {
	return { recalled: [], unread: ask.sessions.map((one) => one.id) };
}
