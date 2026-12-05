/**
 * When an absent person is reached, and with what.
 *
 * Away mode keeps work going without the person, but some of it needs
 * them all the same: a call a gate held for their return, or a run with
 * nothing left in its reach that ends `Blocked:`. Said only in the
 * session's own transcript, either waits until they happen to look at
 * that window, and with many sessions running that can be the morning.
 * A desktop notification reaches them wherever they look, while the
 * session carries on with what does not need them.
 *
 * Each absence reaches them once for held calls, however many are held,
 * since the first says there is something to approve and the rest are
 * listed when they come back. A `Blocked:` reaches them once for each
 * thing it names, so a run that ends blocked on the same thing again is
 * not said twice. A session that stops being sent back to work says so
 * quietly, since nothing is broken; it only rests early.
 */

import type { Notice } from "../../lib/internal/away/notify.ts";
import { blockedLine } from "../../lib/internal/session/ending.ts";
import { oneLine } from "../../lib/mesh/one-line.ts";
import { count } from "../../lib/ui/count.ts";

/** What has already reached the person in this absence. */
export interface ReachMemory {
	absence?: string;
	heldSaid: boolean;
	blockedSaid: Set<string>;
	stopSaid: boolean;
}

/** A memory that has reached nobody yet. */
export function freshReach(): ReachMemory {
	return { heldSaid: false, blockedSaid: new Set(), stopSaid: false };
}

/** Longest body a notification carries; the session has the rest. */
export const MOST_SAID = 240;

function inAbsence(memory: ReachMemory, since: string): void {
	if (memory.absence === since) return;
	Object.assign(memory, freshReach(), { absence: since });
}

function clipped(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length <= MOST_SAID ? flat : `${flat.slice(0, MOST_SAID - 1)}…`;
}

/**
 * The notice for calls held in this absence, the first time any is.
 * Updates `memory`.
 */
export function heldNotice(
	where: string,
	since: string,
	held: number,
	memory: ReachMemory,
): Notice | undefined {
	inAbsence(memory, since);
	// None held now, as when the last was taken back: its notice is
	// withdrawn, so the next call held raises one again.
	if (held === 0) memory.heldSaid = false;
	if (held === 0 || memory.heldSaid) return undefined;
	memory.heldSaid = true;
	return {
		title: `${where} holds a call for you`,
		body: "A gate held a call for your approval. The session carries on with the rest, and lists what was held when you are back.",
		urgency: "normal",
	};
}

/**
 * What the session's want says of the calls held in this absence, or
 * nothing when none is. Unlike the notice, said again as calls are held,
 * since a launcher shows the latest line rather than interrupting.
 */
export function heldWant(
	held: readonly { readonly title: string }[],
): string | undefined {
	const latest = held.at(-1);
	if (!latest) return undefined;
	if (held.length === 1) return `Holds a call for you: ${latest.title}`;
	return `Holds ${count(held.length, "call")} for you, the latest: ${latest.title}`;
}

/**
 * Every call held in this absence, a line each, for the want to carry
 * beside its line, which names only the latest; nothing for one or none.
 */
export function heldAsk(
	held: readonly { readonly title: string }[],
): string | undefined {
	if (held.length < 2) return undefined;
	return [
		`Holds ${count(held.length, "call")} for you:`,
		// A title the model wrote could break a line and forge a held call.
		...held.map((one) => `- ${oneLine(one.title)}`),
	].join("\n");
}

/**
 * The notice for a run that rests blocked, once for each thing it is
 * blocked on. Updates `memory`.
 */
export function blockedNotice(
	where: string,
	since: string,
	lastText: string,
	memory: ReachMemory,
): Notice | undefined {
	inAbsence(memory, since);
	const line = blockedLine(lastText);
	if (line === undefined) return undefined;
	const said = clipped(line);
	if (memory.blockedSaid.has(said)) return undefined;
	memory.blockedSaid.add(said);
	return {
		title: `${where} needs you`,
		body: said || "Everything left needs you.",
		urgency: "normal",
	};
}

/**
 * The notice for a session that stopped being sent back to work, once
 * an absence. Updates `memory`.
 */
export function stopNotice(
	where: string,
	since: string,
	note: string,
	memory: ReachMemory,
): Notice | undefined {
	inAbsence(memory, since);
	if (memory.stopSaid) return undefined;
	memory.stopSaid = true;
	return { title: `${where} is resting`, body: clipped(note), urgency: "low" };
}
