/**
 * A quest this room wasn't given, read through its node.
 *
 * A room's quests are the files its node shares with every lane: the
 * quests the room was given. A session there that named any other (its
 * orchestrator's, a peer's, the plan a message cites) was told no
 * quest or document had the id, though the machine the room hangs from
 * keeps it. So where this machine's own files hold nothing by an id
 * and it names a node's worker socket, `show` asks the node for that
 * one quest (lib/mesh/hyphae.ts), and the node asks that machine.
 *
 * What comes back is read and never written: nothing is laid on the
 * room's disk, no verb that edits takes such an id, and `load` says
 * where to read it, asking nothing. The ask may wait a minute and
 * three quarters on a slow link, so it is made after the quest tool's
 * shared turn, where it holds no other conversation's calls, and a
 * stopped call ends it. A document is asked by its quest and its name, and a
 * document's id alone names no quest, so the documents of each quest
 * shown this way are remembered for the session, and `show` of one of
 * their ids then finds it.
 *
 * On a machine that names no worker socket nothing is asked: its own
 * files are every quest it has.
 */

import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { isId } from "../../../lib/internal/quest/creation/id.ts";
import {
	askHypha,
	type Hypha,
	type HyphaRecord,
	isQuestId,
} from "../../../lib/mesh/hyphae.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";
import { count } from "../../../lib/ui/count.ts";
import type { QuestState } from "../state.ts";
import { addressOf } from "./address.ts";
import { readText } from "./document.ts";
import { subdirForDocumentId } from "./queries.ts";
import {
	ok,
	type QuestResult,
	type QuestToolParams,
	refuse,
} from "./shared.ts";

/** Asks a node for a quest's record, and one document's text beside it. */
export type FarAsk = (
	quest: string,
	document?: string,
	signal?: AbortSignal,
) => Promise<Hypha>;

const askNode: FarAsk = (quest, document, signal) =>
	askHypha(workerSocket(), quest, document, undefined, signal);

/** `here`, the machine's own refusal, with `more` said after it. */
function saidAfter(here: QuestResult, more: string): QuestResult {
	return here.ok ? here : { ok: false, guidance: `${here.guidance} ${more}` };
}

/** The quest a document shown through the node belongs to, and its name. */
interface Named {
	readonly quest: string;
	readonly name: string;
}

/** How many documents are remembered; the oldest go first. */
const SEEN_MOST = 4_096;

/** How many of a quest's documents a showing lists. */
const DOCUMENTS_LISTED = 60;

/** Where an outline says a document read this way is kept. */
const KEPT_ELSEWHERE =
	"kept on another machine and read through this room's node";

function seen(state: QuestState): Map<string, Named> {
	state.shownElsewhere ??= new Map();
	return state.shownElsewhere;
}

/** The id a document's name gives it, where it is named as one. */
function documentId(name: string): string | undefined {
	const id = /^[a-z]+\/([A-Z]{4}-\d{8}-[0-9A-Z]{6})\.md$/u.exec(name)?.[1];
	return id !== undefined &&
		isId(id) &&
		name === `${subdirForDocumentId(id)}/${id}.md`
		? id
		: undefined;
}

function remember(state: QuestState, record: HyphaRecord): void {
	const known = seen(state);
	for (const { name } of record.documents) {
		const id = documentId(name);
		if (id === undefined) continue;
		known.delete(id);
		known.set(id, { quest: record.id, name });
	}
	for (const id of known.keys()) {
		if (known.size <= SEEN_MOST) break;
		known.delete(id);
	}
}

/**
 * Whether `id` is one to ask this machine's node for: it names nothing
 * in this machine's own files, and the machine names a worker socket.
 */
export function asksNode(state: QuestState, id: string | undefined): boolean {
	const named = id?.trim();
	if (!named || workerSocket() === undefined) return false;
	return "refusal" in addressOf(state, named, { focused: false });
}

/** Why a document's text stays on the machine that keeps it. */
function keptWhy(word: string): string {
	switch (word) {
		case "Home":
			return "its quest keeps its documents at home";
		case "Token":
			return "it holds something shaped like a token";
		case "Long":
			return "it is too long to send";
		default:
			return `the node's word for why is ${word}`;
	}
}

/** What a node's no comes to; nothing for a node from before the ask. */
function failed(id: string, heard: Hypha): QuestResult | undefined {
	if ("unanswered" in heard) {
		return refuse(
			`This room's files hold no ${id}, and its node couldn't be asked for it: ${heard.unanswered}.`,
		);
	}
	if ("refused" in heard) {
		return refuse(
			`This room's files hold no ${id}, and its node says: ${heard.refused}`,
		);
	}
	return undefined;
}

function recordLines(record: HyphaRecord): string[] {
	const standing = [
		record.status ? `status ${record.status}` : undefined,
		record.priority ? `priority ${record.priority}` : undefined,
		record.parent ? `under ${record.parent}` : undefined,
	].filter(Boolean);
	const listed = record.documents.slice(0, DOCUMENTS_LISTED);
	const unlisted =
		record.documents.length - listed.length + Math.max(0, record.more);
	return [
		`${record.id}: ${record.title ?? "(untitled)"}`,
		`  ${[...standing, KEPT_ELSEWHERE].join(", ")}. It is read here, never written or loaded.`,
		"",
		`${count(record.documents.length + Math.max(0, record.more), "document")}, with their sizes in bytes:`,
		...listed.map((one) => {
			const id = documentId(one.name);
			return `- ${one.name} (${one.size.toLocaleString("en-CA")})${id ? `: show it with id ${id}` : ""}`;
		}),
		...(unlisted > 0 ? [`- and ${unlisted} more, not named here.`] : []),
	];
}

/**
 * Show the quest or document `params.id` names by asking this
 * machine's node, where `here` is the machine's own refusal of it. It
 * answers `here` where the id is none a node is asked for or the node
 * is one from before the ask.
 */
export async function showFar(
	state: QuestState,
	params: QuestToolParams,
	here: QuestResult,
	ask: FarAsk = askNode,
	signal?: AbortSignal,
): Promise<QuestResult> {
	const id = params.id?.trim();
	if (!id) return here;
	const quest = isQuestId(id);
	const named: Named | undefined = quest
		? { quest: id, name: "README.md" }
		: seen(state).get(id);
	if (named === undefined) {
		return isId(id) && subdirForDocumentId(id)
			? saidAfter(
					here,
					"If it is a document of a quest kept on another machine, show that quest by its id first: its record names its documents, and this then finds it.",
				)
			: here;
	}
	const heard = await ask(named.quest, named.name, signal);
	if (!("record" in heard)) return failed(id, heard) ?? here;
	const { record, document } = heard;
	remember(state, record);
	const section = Boolean(params.title?.trim() || params.query?.trim());
	const text =
		document && "said" in document
			? readText(
					{
						name: id,
						where: KEPT_ELSEWHERE,
						text: document.said,
						readOnly: true,
					},
					params,
				)
			: undefined;
	if (!quest || section) {
		if (text) {
			return text.ok
				? ok(text.message, { ...text.details, far: record.id, readOnly: true })
				: text;
		}
		return refuse(
			document && "kept" in document
				? `${id}'s text stays on the machine that keeps it: ${keptWhy(document.kept)}. Its node answers only that it is there.`
				: `This room's node answered for ${named.quest} with no text of ${named.name}.`,
		);
	}
	const lines = recordLines(record);
	if (text?.ok) lines.push("", "Its README:", "", text.message);
	else if (document && "kept" in document) {
		lines.push(
			"",
			`Its README's text stays on the machine that keeps it: ${keptWhy(document.kept)}.`,
		);
	}
	return ok(lines.join("\n"), { far: record.id, record, readOnly: true });
}

/**
 * `here`, the machine's own refusal to load `id`, saying too where a
 * quest this room wasn't given is read. It asks the node nothing: the
 * load is refused whatever the node would say. It names the share that
 * lets a session work on the quest on `machine`, this one, word for
 * word: on 5 December a seat told only that it needed a share asked
 * home for a bare one, which gave it the quest to read only (K205V7).
 */
export function loadFar(
	here: QuestResult,
	id: string | undefined,
	machine: string = thisMachine(),
): QuestResult {
	const named = id?.trim();
	if (!named || !isQuestId(named)) return here;
	return saidAfter(
		here,
		`If another machine keeps it, \`quest show\` reads it through this room's node. Working on it here takes a share of it given to this room for its seat: a session on the machine that keeps it gives one with \`quest spawn\`, or by hand with \`mycelium share ${named} --to ${machine} --seat\`. Shared without \`--seat\`, the quest is here to read only.`,
	);
}
