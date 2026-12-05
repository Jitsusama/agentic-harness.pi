/**
 * Every question on the mesh still waiting on a peer it named.
 *
 * On 2026-10-25 Joel noticed sessions sitting on questions before the
 * orchestrator did, since nothing showed what was open across the mesh:
 * each asker saw only its own. This lists them all, from any peer, so a
 * stuck session shows up as an old line here. A question counts as put
 * to each address it went to (`@` groups), and as answered for one once
 * a message from that peer, under any of its addresses, answers it or
 * anything in its thread: the orchestrator's first use of this view
 * listed 21 questions, most settled by an answer to a follow-up. One
 * the asker withdrew (`supersedes`) or moved on from, by asking again in
 * answer to it, is closed. One that crossed from another realm waits on
 * nobody, since no answer reaches back there. A reply that only
 * proposes an answer (`proposes`) answers nothing, so an ask to the
 * person stays open until the person's own answer comes. A message
 * also answers each message its text names by its short id, as if it
 * were `re` it: a send answers one message, and a lane on a room that
 * hears a question only as a relay's copy answers the copy, naming the
 * question it was put. At 05:01Z on 5 December the view listed 172
 * open, and of 31 old waits naming four room seats at most two were
 * unanswered. Only what the answering message itself names counts,
 * never what a message above it names, so a peer that acknowledges a
 * list of open questions has answered none of them. An
 * orchestrator sees only those of its own orchestration ({@link withinOrchestration}), since the rest of the
 * mesh is not its to unstick.
 */

import { type Message, shortId } from "./message.ts";
import { MOST_THREAD_DEPTH } from "./thread.ts";

/** How far back a question is still listed as open. */
export const UNANSWERED_WITHIN_MS = 2 * 60 * 60 * 1000;

/**
 * Every address a peer goes by, from any one of them, among these
 * presences: the signature and own address of each live one that signs
 * with it or owns it. A quest's address is signed with by each session
 * the quest has had, so the first that holds it may be one long ended:
 * on 3 December a room lane answering from its quest's address left its
 * questions open for an hour, since the first presence holding that
 * address was its quest's ended session of the night before, which
 * named another session's address (76BFA599). The older quests' addresses
 * between the two are left out: a session keeps every quest that lists
 * it, so they would make an answer from one quest close a question put
 * to another.
 */
export function aliasesIn(
	presences: readonly {
		readonly addresses: readonly string[];
		readonly ended?: string;
	}[],
): (address: string) => readonly string[] {
	return (address) => {
		const all = new Set<string>([address]);
		for (const one of presences) {
			if (one.ended !== undefined) continue;
			const signs = one.addresses[0];
			const own = one.addresses.at(-1);
			if (signs === undefined || own === undefined) continue;
			if (signs === address || own === address) {
				all.add(signs);
				all.add(own);
			}
		}
		return [...all];
	};
}

/** A short id as a message's text names one: eight hex digits alone. */
const NAMED_ID = /\b[0-9a-f]{8}\b/g;

/**
 * The ids of the messages a text names by their short ids, among those
 * `byShort` knows. A short id two messages share names neither.
 */
function namedIn(
	text: string,
	byShort: ReadonlyMap<string, string | undefined>,
): string[] {
	const named = new Set<string>();
	for (const [short] of text.matchAll(NAMED_ID)) {
		const id = byShort.get(short);
		if (id !== undefined) named.add(id);
	}
	return [...named];
}

/** A question, and the addresses it went to that have not answered. */
export interface Open {
	readonly message: Message;
	readonly waitingOn: readonly string[];
}

/**
 * The open questions that concern an orchestration: asked by one of its
 * sessions, or waiting on one. `members` holds every address they go by.
 */
export function withinOrchestration(
	open: readonly Open[],
	members: ReadonlySet<string>,
): Open[] {
	return open.filter(
		({ message, waitingOn }) =>
			members.has(message.from) ||
			waitingOn.some((address) => members.has(address)),
	);
}

/**
 * The open questions among these messages, oldest first. `aliases` gives
 * every address a peer goes by, from any one of them.
 */
export function unanswered(
	messages: readonly Message[],
	aliases: (address: string) => readonly string[],
	now: number = Date.now(),
): Open[] {
	const recent = messages.filter(
		(message) => now - Date.parse(message.at) <= UNANSWERED_WITHIN_MS,
	);
	const byId = new Map(messages.map((message) => [message.id, message]));
	const byShort = new Map<string, string | undefined>();
	for (const message of messages) {
		const short = shortId(message);
		byShort.set(short, byShort.has(short) ? undefined : message.id);
	}
	const sameAs = (one: string, other: string) =>
		one === other || aliases(one).includes(other);
	const withdrawn = new Set(
		recent.flatMap((message) =>
			message.supersedes ? [message.supersedes] : [],
		),
	);
	const answeredBy = new Map<string, Set<string>>();
	for (const message of recent) {
		// A suggested answer is never the answer, nor any above it.
		if (message.proposes) continue;
		const answers = (first: string | undefined, asksAgain: boolean) => {
			let re = first;
			for (
				let depth = 0;
				re !== undefined && depth < MOST_THREAD_DEPTH;
				depth++
			) {
				const above = byId.get(re);
				if (
					depth === 0 &&
					asksAgain &&
					above &&
					message.intent === "question" &&
					sameAs(message.from, above.from)
				) {
					withdrawn.add(re);
				}
				const by = answeredBy.get(re) ?? new Set<string>();
				for (const address of aliases(message.from)) by.add(address);
				by.add(message.from);
				answeredBy.set(re, by);
				re = above?.re;
			}
		};
		answers(message.re, true);
		// What its text names it answers too, and the thread above each;
		// naming its own earlier question in passing withdraws nothing.
		for (const named of namedIn(message.text, byShort)) {
			if (named !== message.id && named !== message.re) answers(named, false);
		}
	}
	const open: Open[] = [];
	for (const message of recent) {
		if (
			message.intent !== "question" ||
			message.fromRealm !== undefined ||
			withdrawn.has(message.id)
		) {
			continue;
		}
		const by = answeredBy.get(message.id) ?? new Set<string>();
		const waitingOn = message.to
			.filter((group) => group.startsWith("@"))
			.map((group) => group.slice(1))
			.filter((address) => address !== message.from && !by.has(address));
		if (waitingOn.length > 0) open.push({ message, waitingOn });
	}
	return open.sort(
		(a, b) => Date.parse(a.message.at) - Date.parse(b.message.at),
	);
}
