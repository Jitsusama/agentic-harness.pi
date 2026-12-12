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
import { type GivenAnswer, SEEN } from "../../lib/internal/session/wants.ts";
import type { LookCopy } from "../../lib/mesh/looks/copy.ts";
import {
	answerLook,
	clearLook,
	expireLooks,
	heldBy,
	keepLookCopy,
	type Look,
	leaveSeenLooks,
	looksIn,
	type Pointer,
	seeLook,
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

/**
 * Whether `look` still stands on the person's list, unopened or opened.
 * Read here and not asked of looks.ts, whose own reading is not said
 * outside it: that file is among those the host's own code is told by,
 * and a word added there restarts every host for no change to it.
 */
function stands(look: Look): boolean {
	return look.state === "waiting" || look.state === "opened";
}

/**
 * Lowers the want a look at a thing raised, where one stands, told the
 * showing of the look that ended.
 */
type Lower = (kind: string, target: string, showing?: number) => void;

/**
 * Write on `look`'s record in `dir` what the person's pick on its want
 * gave, held to the showing the want was raised for: the choice its
 * label names or his own words answer it; word that he saw one that
 * asks nothing back opens it, and it leaves as what he opens does. A
 * pick the record takes neither way (he only saw one that asked for
 * his words) clears it, as he clears one: its want is gone, so left
 * standing it would be a row he could no longer answer.
 */
function endAs(dir: string, look: Look, given: GivenAnswer, now: Date): void {
	const showing = look.raised;
	if ("other" in given) {
		if (answerLook(dir, look.id, given, now, showing)) return;
	} else {
		// A want's choice is said by its label, a look's kept by its value.
		const picked = look.choices?.find((one) => one.label === given.value);
		if (picked) {
			const answer = { value: picked.value };
			if (answerLook(dir, look.id, answer, now, showing)) return;
		} else if (given.value === SEEN && seeLook(dir, look.id, now, showing)) {
			leaveSeenLooks(dir, now);
			return;
		}
	}
	const still = looksIn(dir).find((one) => one.id === look.id);
	if (still && stands(still) && still.raised === showing) {
		clearLook(dir, look.id, now);
	}
}

/**
 * End `look` in `dir` as the person's pick on its want ended it, and
 * say `pointer`'s looks at once: on a machine whose looks cross as
 * wants (look-want.ts) the want is his row for the look, and a pick
 * that lowered it left the look's record waiting, said so in presence
 * to every reader (12 December). A look pointed at again since its
 * want was raised is another showing, and stands. It never throws:
 * the pick is told and its want lowered by then, and a record that
 * can't be written now stands until the clock or he ends it.
 */
export function endPickedLook(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	look: Look,
	given: GivenAnswer,
	now: Date = new Date(),
): void {
	try {
		endAs(dir, look, given, now);
	} catch {
		// Unwritable now: said as it stands.
	}
	sayLooks(peer, dir, pointer);
}

/**
 * Lower through `lower` the want of each look of `listed` that
 * `pointer` holds and that no longer stands, unless a look of theirs
 * stands at the same thing, whose want that is. The other half of the
 * tie: a look that ends by any road but its want (an answer by its id,
 * its time, its change merging, its quest ending) would leave the want
 * a row he could answer for a look no longer his to answer. Each is
 * lowered by the showing that ended: a record pointed at again by a
 * road that raises no want is another look, and the want of the first
 * stands as it did. A lowering that throws is tried again as the looks
 * are next said.
 */
function lowerEnded(
	listed: readonly Look[],
	pointer: Pointer,
	lower: Lower,
): void {
	const held = listed.filter((look) => heldBy(look, pointer));
	const standing = held.filter(stands);
	for (const gone of held) {
		// One that stands is at its own thing, so its want is left as well.
		const stood = standing.some(
			(one) => one.kind === gone.kind && one.target === gone.target,
		);
		if (stood) continue;
		try {
			lower(gone.kind, gone.target, gone.raised);
		} catch {
			// Its want stands until the looks are next said.
		}
	}
}

/**
 * Say `pointer`'s looks in `dir` as an answer from away left them, at
 * once and not at the clock's next tick: what he saw leaves his list
 * first, as the tick would have it leave, and the want of each look
 * that no longer stands is lowered through `lower`. It never throws:
 * the answer is taken by then.
 */
export function sayEndedLooks(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	lower: Lower,
	now: Date = new Date(),
): void {
	try {
		leaveSeenLooks(dir, now);
	} catch {
		// Unwritable now: it leaves at the clock's next tick.
	}
	said.set(peer, looksSays(peer) + 1);
	const listed = looksIn(dir);
	tell(peer, dir, pointer, listed);
	lowerEnded(listed, pointer, lower);
}

/**
 * Say the looks of `listed` that `pointer` holds, a listing of `dir`
 * read off the thread when `peer`'s calls had said its looks `before`
 * times. Where a call has said them since, that listing may lack the
 * look it laid, so the folder is read again as it stands. The want of
 * each that no longer stands is lowered through `lower`, by the same
 * reading, so a look pointed at again while the tick read keeps the
 * want its new showing raised.
 */
export function sayListedLooks(
	peer: Pick<Peer, "setLooks">,
	dir: string,
	pointer: Pointer,
	listed: readonly Look[],
	before: number,
	lower: Lower = () => undefined,
): void {
	const now = looksSays(peer) === before ? listed : looksIn(dir);
	tell(peer, dir, pointer, now);
	lowerEnded(now, pointer, lower);
}
