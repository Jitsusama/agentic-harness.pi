/**
 * What the looks clock does each minute to the person's look list on
 * this session's behalf: looks he opened that he can't answer in place
 * leave, opened looks get the time they were opened, and this session's
 * or its quest's looks past their time expire, with the agent told
 * which, so it knows they are no longer in front of him (WCJQSG, 12 and
 * 25 November).
 */

import {
	expireLooks,
	heldBy,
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
 * Say the looks `pointer` holds in `dir`, as they stand, in `peer`'s
 * presence: done the moment a session lays one or takes one back, so
 * a reader of presences on any machine lists it then and not at the
 * clock's next tick. What the person does to a look (opens it, clears
 * it, answers it) is said at that tick.
 */
export function sayLooks(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
): void {
	peer.setLooks(looksIn(dir).filter((look) => heldBy(look, pointer)));
}
