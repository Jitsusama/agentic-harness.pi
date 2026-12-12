/**
 * What the looks clock does each minute to the person's look list on
 * this session's behalf: looks he opened that he can't answer in place
 * leave, opened looks get the time they were opened, and this session's
 * or its quest's looks past their time expire, with the agent told
 * which, so it knows they are no longer in front of him (WCJQSG, 12 and
 * 25 November).
 */

import { readdirSync } from "node:fs";
import { isRecord } from "../../lib/internal/record.ts";
import type { GivenAnswer } from "../../lib/internal/session/wants.ts";
import type { LookCopy } from "../../lib/mesh/looks/copy.ts";
import {
	expireLooks,
	heldBy,
	keepLookCopy,
	type Look,
	leaveSeenLooks,
	looksIn,
	type Pointer,
	stampOpenedLooks,
} from "../../lib/mesh/looks/looks.ts";
import type { Peer } from "../../lib/mesh/peer.ts";

/**
 * Keep the look list in `dir` current for `owner`, a session and its
 * quest; answers the looks of theirs it expired. A list that can't be
 * read or written now is kept on the next tick.
 */
export function keepLooks(
	dir: string,
	owner: Pointer,
	now: Date = new Date(),
): Look[] {
	try {
		leaveSeenLooks(dir, now);
		stampOpenedLooks(dir, now);
		return expireLooks(dir, (look) => heldBy(look, owner), now);
	} catch {
		// Unreadable or unwritable now: the next tick keeps it.
		return [];
	}
}

/** What the agent reads of its looks that expired, or nothing for none. */
export function expiredText(looks: readonly Look[]): string | undefined {
	if (looks.length === 0) return undefined;
	const titles = (some: readonly Look[]) =>
		some.map((look) => `"${look.title}"`).join(", ");
	const opened = looks.filter((look) => look.openedAt !== undefined);
	const unopened = looks.filter((look) => look.openedAt === undefined);
	const said = [
		...(unopened.length > 0
			? [`${titles(unopened)}: each asked nothing back and went a day unopened`]
			: []),
		...(opened.length > 0
			? [`${titles(opened)}: each went a day unanswered after they opened it`]
			: []),
	];
	return `[Off the person's look list, past its time: ${said.join("; ")}. Point at one again only if it matters to them now, with words true now.]`;
}

/**
 * How many times a call of each peer's session said its looks, so a
 * tick that listed the folder before one of them can tell its listing
 * is the older. Kept by the peer, and gone with it.
 */
const said = new WeakMap<object, number>();

/** How many times a call has said `peer`'s looks so far. */
export function looksSays(peer: object): number {
	return said.get(peer) ?? 0;
}

/**
 * Whether `dir` reads as a folder of looks: one not there yet reads as
 * none, and one that can't be listed now doesn't read at all.
 */
function folderReads(dir: string): boolean {
	try {
		readdirSync(dir);
		return true;
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT";
	}
}

/**
 * Tell `peer` the looks of `listed` that `pointer` holds. A folder
 * that can't be read now leaves what was last said, since no looks
 * read is not no looks standing; and a presence that can't be written
 * fails nothing, since the look is laid and the next tick says it.
 */
function tell(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	listed: readonly Look[],
): void {
	try {
		if (listed.length === 0 && !folderReads(dir)) return;
		peer.setLooks(listed.filter((look) => heldBy(look, pointer)));
	} catch {
		// Said at the clock's next tick.
	}
}

/**
 * Say the looks `pointer` holds in `dir`, as they stand, in `peer`'s
 * presence: done the moment a session's own call lays one or takes
 * one back, so a reader of presences on any machine lists it then and
 * not at the clock's next tick. What the person does to a look (opens
 * it, clears it, answers it) is said at that tick. It never throws:
 * the call it is part of has already laid the look.
 */
export function sayLooks(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
): void {
	said.set(peer, looksSays(peer) + 1);
	tell(peer, dir, pointer, looksIn(dir));
}

/**
 * Keep on `look`'s record in `dir` where the whole of its file lies,
 * and say `pointer`'s looks again, so the presence names the place
 * and a list on another machine opens the file from its own copy of
 * the quest's record. The look was said once already as it was laid:
 * the place is known only once its raise has kept the file. It never
 * throws, and a look changed meanwhile is said as it stands.
 */
export function sayLookCopy(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	look: Look,
	copy: LookCopy,
): void {
	try {
		keepLookCopy(dir, look, copy);
	} catch {
		// Unwritable now: the look stands, said without the place.
	}
	sayLooks(peer, dir, pointer);
}

/** Lowers the want a look at a thing raised, where one stands. */
type Lower = (kind: string, target: string) => void;

/**
 * End `look` in `dir` as the person's pick on its want ended it, and
 * say `pointer`'s looks at once.
 */
export function endPickedLook(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	_look: Look,
	_given: GivenAnswer,
	_now: Date = new Date(),
): void {
	sayLooks(peer, dir, pointer);
}

/**
 * Say `pointer`'s looks in `dir` as an answer from away left them,
 * lowering through `lower` the want of each that no longer stands.
 */
export function sayEndedLooks(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	_lower: Lower,
	_now: Date = new Date(),
): void {
	sayLooks(peer, dir, pointer);
}

/**
 * Say the looks of `listed` that `pointer` holds, a listing of `dir`
 * read off the thread when `peer`'s calls had said its looks `before`
 * times. Where a call has said them since, that listing may lack the
 * look it laid, so the folder is read again as it stands.
 */
export function sayListedLooks(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	listed: readonly Look[],
	before: number,
	_lower: Lower = () => undefined,
): void {
	if (looksSays(peer) === before) tell(peer, dir, pointer, listed);
	else tell(peer, dir, pointer, looksIn(dir));
}
