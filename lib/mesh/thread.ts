/**
 * Threads: how messages answer and replace one another.
 *
 * A message may say it answers another (`re`), which is how a peer
 * knows an answer to its own question is for it wherever it was sent,
 * and how far a conversation has run, since two peers answering each
 * other's answers is the loop that wears both out. A message may also
 * replace one its sender sent earlier (`supersedes`), which is how a
 * withdrawal reaches everyone who heard what it withdraws: River
 * repeated withdrawn advice 55 and 92 minutes after the fix, because
 * the fix reached only those who went looking for it.
 */

import { ALL } from "./group.ts";
import { fromOwnProcess, type Message } from "./message.ts";

/** Reads a message by id, as a transport does. */
export type Reader = (id: string) => Message | undefined;

/** Who a peer is when asking whether a message answers it. */
export interface Self {
	readonly addresses: readonly string[];
	readonly pid: number;
	readonly hosted?: boolean;
}

/**
 * How far past this the reply depth is never counted; a thread that
 * deep is already deeper than any limit on it.
 */
const DEEPEST_COUNTED = 16;

/** How far up a thread an answer is followed to what it answers. */
export const MOST_THREAD_DEPTH = 20;

/**
 * How many answers deep a message is: none for one that answers
 * nothing, one for an answer, two for an answer to that. An answer to
 * a message that cannot be read counts the one step it can see.
 */
export function depthOf(message: Message, read: Reader): number {
	let depth = 0;
	const seen = new Set([message.id]);
	let next = message.re;
	while (next !== undefined && depth < DEEPEST_COUNTED) {
		depth += 1;
		if (seen.has(next)) break;
		seen.add(next);
		next = read(next)?.re;
	}
	return depth;
}

/**
 * The messages a reply answers: none for one that only proposes an
 * answer, else the one it names and, since a proposal answers nothing,
 * whatever each proposal above it in turn was proposed for, when the
 * replier is among those it was asked of. So the asked peer confirming
 * a proposal answers the ask, and nobody else's reply under it does,
 * the proposer's own follow-up among them. `replier` says every address
 * its sender goes by, asked only once the walk reaches an ask, since
 * looking a sender up may read every presence.
 */
export function answeredBy(
	message: Message,
	read: Reader,
	replier: () => readonly string[] = () => [message.from],
): string[] {
	if (message.proposes || message.re === undefined) return [];
	const answered = [message.re];
	const seen = new Set(answered);
	let above = read(message.re);
	while (
		above?.proposes &&
		above.re !== undefined &&
		!seen.has(above.re) &&
		seen.size < MOST_THREAD_DEPTH
	) {
		seen.add(above.re);
		const ask = read(above.re);
		if (ask && askedOf(ask, replier)) answered.push(above.re);
		above = ask;
	}
	return answered;
}

/**
 * Whether a message was asked of one of the addresses `replier` says, or
 * of a group alone, which asks anyone in it.
 */
export function askedOf(
	ask: Message,
	replier: () => readonly string[],
): boolean {
	const named = ask.to.filter((group) => group.startsWith("@"));
	if (named.length === 0) return true;
	const addresses = replier();
	return named.some((group) => addresses.includes(group.slice(1)));
}

/**
 * The named groups a question may not go to: every one in `to` but
 * the machine's, whose own refusal says what it takes, and those in
 * `allowed`, where the hold it answers or the question it puts right
 * went. A member of a named group is asked whoever else the question
 * names (`asksEach`), so a peer named beside a group saves no turn.
 * Nothing for any other intent.
 */
export function askedWhole(
	intent: string,
	to: readonly string[],
	allowed: readonly string[],
): readonly string[] {
	if (intent !== "question") return [];
	return to.filter(
		(group) =>
			group.startsWith("#") && group !== ALL && !allowed.includes(group),
	);
}

/** Whether this message answers one this peer sent. */
export function answers(message: Message, read: Reader, self: Self): boolean {
	if (message.re === undefined) return false;
	const answered = read(message.re);
	return answered !== undefined && sentBy(answered, self);
}

/**
 * Whether this message answers a question this peer asked, which the
 * peer is waiting on whatever intent the answer was sent with.
 */
export function answersQuestion(
	message: Message,
	read: Reader,
	self: Self,
): boolean {
	if (message.re === undefined) return false;
	const asked = read(message.re);
	return asked?.intent === "question" && sentBy(asked, self);
}

/**
 * Whether this peer sent it: by address, or by process for a plain peer
 * whose pid names one, as `reaches` asks (see `fromOwnProcess`).
 */
export function sentBy(message: Message, self: Self): boolean {
	return fromOwnProcess(message, self) || self.addresses.includes(message.from);
}

/**
 * Whether a message may supersede this one: only its own sender may
 * replace what it said.
 */
export function mayReplace(replacement: Message, original: Message): boolean {
	return (
		replacement.id > original.id &&
		sentBy(original, {
			addresses: [replacement.from],
			pid: replacement.pid,
			hosted: replacement.hosted,
		})
	);
}

/**
 * The message an id names, written whole or as its last part (the
 * eight characters after its final dash), when exactly one matches.
 */
export function idNamed(
	written: string,
	ids: readonly string[],
): string | undefined {
	const one = written.trim();
	if (one === "") return undefined;
	if (ids.includes(one)) return one;
	const matching = ids.filter((id) => id.endsWith(`-${one}`));
	return matching.length === 1 ? matching[0] : undefined;
}
