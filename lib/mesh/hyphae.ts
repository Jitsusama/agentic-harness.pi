/**
 * A quest read through a room's node: mycelium's hyphae ask.
 *
 * A room holds the quests it was given, as files its node shares with
 * every lane. Any other quest is kept by the machine the room hangs
 * from, and a session on the room couldn't read it at all: `quest show`
 * said no quest went by the id. The node's worker socket answers one
 * quest's record, and one document's text beside it, and where its own
 * index holds none it asks that machine (Jitsusama/mycelium #939 and
 * #1060; FCF1K1's shapes of 5 December). This is that ask and the
 * reading of its answer.
 *
 * The answer is text another machine wrote, so it is taken by shape
 * alone: a record is the quest that was asked for or it is no answer,
 * each field is the kind of word it should be or is left out, and a
 * refusal is said on one line of bounded length. A document's text is
 * handed on whole up to {@link SAID_MOST}, for the caller to frame as
 * what it is.
 */

import { isId, prefixOf } from "../internal/quest/creation/id.ts";
import { isRecord } from "../internal/record.ts";
import { hearAt } from "./node.ts";
import { cutWhole, oneLine } from "./one-line.ts";

/**
 * How long the node has to answer. It waits up to ten seconds for a
 * turn and up to ninety on the machine it hangs from (FCF1K1 ff8f1fc4),
 * so anything sooner would read a slow link as silence.
 */
export const HYPHA_PATIENCE_MS = 105_000;

/** How much of a refusal's words is said. */
const REFUSAL_CHARS = 400;

/** How much of a quest's title is said. */
const TITLE_CHARS = 200;

/**
 * How many of a record's documents are read. Those past it, and those
 * whose name is none to take, are counted with the ones the node didn't
 * name.
 */
const DOCUMENTS_MOST = 2_048;

/**
 * The longest text taken of one document, in characters: the node sends
 * a megabyte at most, and one that sent more is read as too long.
 */
export const SAID_MOST = 1_048_576;

/** A document a quest's record names: its path from the quest's folder. */
export interface HyphaDocument {
	readonly name: string;
	readonly size: number;
}

/** What a node holds of one quest. */
export interface HyphaRecord {
	readonly id: string;
	readonly title?: string;
	readonly status?: string;
	readonly priority?: string;
	readonly parent?: string;
	readonly documents: readonly HyphaDocument[];
	/** How many more documents the quest has than are named. */
	readonly more: number;
}

/**
 * A document as the node answered it: its whole text, or the word for
 * why it stays where it is kept (`Home`, `Token`, `Long`, or one this
 * version doesn't know, read as kept all the same).
 */
export type HyphaText = { readonly said: string } | { readonly kept: string };

/** What asking a node for a quest comes to. */
export type Hypha =
	| { readonly record: HyphaRecord; readonly document?: HyphaText }
	/** The node's own words for why not, on one line. */
	| { readonly refused: string }
	/** No node answered, or what answered can't be read. */
	| { readonly unanswered: string }
	/** The node is one from before the ask, so it has nothing to say. */
	| { readonly older: true };

/** Whether `id` is shaped as a quest's id, which is all a node is asked. */
export function isQuestId(id: string): boolean {
	return isId(id) && prefixOf(id) === "QEST";
}

/** A document's name as a record may give it: a plain path downward. */
const DOCUMENT_NAME =
	/^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/u;

/** A status or a priority: one lower-case word. */
const WORD = /^[a-z][a-z-]{0,23}$/u;

/** The documents `value` names that can be taken, and how many it has. */
function documentsIn(value: unknown): {
	readonly documents: HyphaDocument[];
	readonly given: number;
} {
	if (!Array.isArray(value)) return { documents: [], given: 0 };
	const documents: HyphaDocument[] = [];
	for (const one of value.slice(0, DOCUMENTS_MOST)) {
		if (!isRecord(one)) continue;
		const { name, size } = one;
		if (typeof name !== "string" || !DOCUMENT_NAME.test(name)) continue;
		if (name.length > 255) continue;
		documents.push({
			name,
			size:
				typeof size === "number" && Number.isSafeInteger(size) && size > 0
					? size
					: 0,
		});
	}
	return { documents, given: value.length };
}

function recordIn(value: unknown, quest: string): HyphaRecord | undefined {
	if (!isRecord(value) || value.id !== quest) return undefined;
	const { title, status, priority, parent, more } = value;
	const said =
		typeof title === "string" ? cutWhole(oneLine(title), TITLE_CHARS) : "";
	const { documents, given } = documentsIn(value.documents);
	const unnamed =
		typeof more === "number" && Number.isSafeInteger(more) && more > 0
			? more
			: 0;
	return {
		id: quest,
		...(said ? { title: said } : {}),
		...(typeof status === "string" && WORD.test(status) ? { status } : {}),
		...(typeof priority === "string" && WORD.test(priority)
			? { priority }
			: {}),
		...(typeof parent === "string" && isQuestId(parent) ? { parent } : {}),
		documents,
		more: unnamed + given - documents.length,
	};
}

function textIn(value: unknown): HyphaText | undefined {
	if (!isRecord(value)) return undefined;
	if (typeof value.Said === "string") {
		return value.Said.length > SAID_MOST
			? { kept: "Long" }
			: { said: value.Said };
	}
	if ("Kept" in value) {
		const why = value.Kept;
		return {
			kept:
				typeof why === "string" && /^[A-Za-z]{1,24}$/u.test(why) ? why : "kept",
		};
	}
	return undefined;
}

/**
 * How a node from before the ask refuses it: the worker socket's own
 * sentence for an ask it doesn't know (as `worker-leases.ts` reads it
 * for Leases), or a request its parser knows no variant for.
 */
const FROM_BEFORE =
	/^(?:not an ask of the worker socket\b|not a request: unknown variant `Hyphae`)/u;

/** What a node's answering `line` says of `quest`. */
export function hyphaFrom(line: string, quest: string): Hypha {
	let answer: unknown;
	try {
		answer = JSON.parse(line);
	} catch {
		return { unanswered: "its node's answer wasn't one it could read" };
	}
	if (!isRecord(answer)) {
		return { unanswered: "its node's answer wasn't one it could read" };
	}
	if (typeof answer.Err === "string") {
		if (FROM_BEFORE.test(answer.Err)) return { older: true };
		const why = cutWhole(oneLine(answer.Err), REFUSAL_CHARS);
		return { refused: why || "its node refused, saying nothing of why" };
	}
	const ok = isRecord(answer.Ok) ? answer.Ok.Hypha : undefined;
	const record = isRecord(ok) ? recordIn(ok.record, quest) : undefined;
	if (!isRecord(ok) || record === undefined) {
		return { unanswered: `its node's answer held no record of ${quest}` };
	}
	const document = textIn(ok.document);
	return { record, ...(document ? { document } : {}) };
}

/**
 * Asks the node serving the worker socket `socket` for `quest`'s record,
 * and for the text of its `document` where one is named. A `signal`
 * that stops ends the wait and rejects as the stop it is.
 */
export async function askHypha(
	socket: string | undefined,
	quest: string,
	document?: string,
	patience: number = HYPHA_PATIENCE_MS,
	signal?: AbortSignal,
): Promise<Hypha> {
	if (socket === undefined) {
		return { unanswered: "this machine names no node's worker socket" };
	}
	// A stop, before the ask or during it, ends the wait as no answer.
	const heard = await hearAt(
		socket,
		{ Hyphae: { quest, ...(document === undefined ? {} : { document }) } },
		patience,
		signal,
	);
	signal?.throwIfAborted();
	if (heard.kind === "answered") return hyphaFrom(heard.line, quest);
	if (heard.kind === "unreached") {
		return { unanswered: "no node answers at this machine's worker socket" };
	}
	return {
		unanswered: heard.hungUp
			? "its node took the ask and hung up without answering"
			: `its node took the ask and said nothing in ${Math.round(patience / 1000)} seconds`,
	};
}
