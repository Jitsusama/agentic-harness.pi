/**
 * The tree a session left in a room's shared trees when it was carried
 * on, as its arrival back finds it ([`room-tree.ts`](room-tree.ts)).
 *
 * A tree an arrival made stays where it stands once its session is
 * carried on: it is a repository of its own, whose branches lie nowhere
 * else, so nothing lets it go. A carry back with work since then found
 * it behind what was carried and was refused, after the session had
 * ended where it left. Writing the carried work into it would run git
 * outside any fence in a tree every fenced command on the room can
 * write, hooks and settings included. So it is put aside instead: the
 * carried tree is made as any is, where no fenced command writes, and
 * the earlier one is renamed whole into the room's folder for trees put
 * aside, as the carried one is renamed into its place. Nothing in it is
 * read to decide that, written or removed, whatever it holds: it is
 * most often left with the changes it was carried away with, and what
 * it holds beyond the carried tree is still there to be read.
 *
 * Only the arriving session's own tree is put aside, since moving a
 * tree from under another session would cost that session its place:
 * one the work broker's records say a carry made
 * ([`arrival-holds.ts`](arrival-holds.ts)) and that session alone
 * holds, with nothing on the machine working in it, by `/proc` and the
 * hosts' rosters, and with no pi here running that session by now.
 * One folder may be filed under two keys, and spelled by its links or
 * as they lead, so every record of the folder is read: one must say a
 * carry made it, and none may name another session.
 *
 * A tree the room's own work tool cut has no carry's record: its
 * session left the room with it and comes back to it. It is put
 * aside too where the carried tree builds on it, which git says in
 * the carried clone, never in the tree that stands there: it is on
 * the carried branch, at a commit the carried head has behind it. So
 * what comes holds every commit that tree stands at, and the tree is
 * kept whole all the same. One that was committed in since it left,
 * or stands on another branch or none, or that the carried tree
 * comes back to with nothing committed since, stays, and the
 * arrival is refused as before: the cost is that a first return with
 * only unsaved edits is still refused on the room that cut its tree.
 * Once it has come back, what stands there is a folder an arrival
 * made, and the work tool's record is told so as a carry's is: the
 * folder, and each carry that came to it. From then on it is judged
 * as any tree an arrival made, by those and never by what git says
 * of it, so a carry that came before moves nothing however the
 * tree's branch was wound since, and a later return with only
 * unsaved edits has it put aside.
 *
 * That holds while the work tool's record names the folder standing
 * there. A return stopped between its rename and its record's
 * write, or one whose write failed, leaves the record naming the
 * folder put aside, or none; a record a person mended may say
 * anything. Such a word says nothing of the folder that stands, so
 * where no carry's own record names the place the tree is judged
 * as before any arrival, by what the carried tree builds on: it
 * gives the session its way back, and the record is told of the
 * folder this arrival makes. Only its word of the folder is read
 * past: the carries it lists came to this place whichever folder
 * stood there, so one of them started again still moves nothing,
 * and a carry whose done file says no time is refused as an
 * honest record refuses it. A carry it doesn't list is still
 * known only by git, and the carry whose own write was lost is
 * one of those: started again once the session has wound its
 * branch back, it puts the tree aside, kept whole.
 * It costs what a first return costs, a return there with only
 * unsaved edits being refused, and one thing more: a folder made
 * again at the place since, by anyone, reads as a stale word
 * does, so where it stands on the carried branch at a commit the
 * carried head has behind it, it is put aside as the session's
 * own, kept whole. A carry's own record is the only word there is
 * of a tree no work tool cut, so one beside it is never read
 * past. Where a folder's time of making can't be read and its
 * time of change stands in for it ([`stands-as.ts`](stands-as.ts)),
 * a rename changes what a folder reads as, so there every such
 * record reads as stale, and each return there is put back and
 * refused.
 *
 * The records name a path, and a path outlives what stood at it. So
 * the record must also say which folder its arrival made
 * ([`stands-as.ts`](stands-as.ts)), and the one standing there must
 * be that one: a tree put at the place since, by anyone, stays,
 * save where the work tool's own record is read past as above. And
 * the carry arriving must be one that hasn't arrived in that folder
 * before, by its done file's own time, which the record keeps for
 * each that did. One that arrived an hour ago and parked works in
 * its tree with no process standing in it and no pi running, and an
 * arrival of its carry started again, or of an older carry it has
 * since moved on from, would else move the tree from under it and
 * put an older one in its place. Any other stays, and the arrival is
 * refused as before, saying which of those it failed.
 *
 * Only the folder that was judged is left put aside. A fenced command
 * on the room can put another folder, or a link above it, at the
 * place between the look and the rename, so the folder judged is
 * known by the disk's own number for it and the time it was made,
 * and what the rename moved is looked at again: anything else is
 * moved back, and nothing is put aside. The folder the place lies in
 * is held open for both renames ([`held-folder.ts`](held-folder.ts)),
 * so neither takes a folder from, or puts one, wherever a link put
 * above the place since would lead: what is moved comes out of the
 * folder that was opened and goes back into it. A folder that isn't
 * the one judged is still moved for the length of two renames, and
 * where the second fails it stays in the folder for trees put aside.
 * That is said, and on the tree's line too, as `stranded` and never
 * as the session's `earlier` tree: it is somebody else's folder,
 * lying where their commands can't write, so the session is steered
 * to tell a person and not to read its own work there. On a system
 * that names no open file as a path, the renames go by the place's
 * name as before, and one that led elsewhere by the second is said.
 *
 * What it doesn't do: remove a tree put aside, ever, so each return
 * with work since costs the room one more checkout's files until
 * someone takes them out, and one put aside carries no name of whose
 * it was beyond its place and time; see a process that works in the
 * tree from another pid namespace, or one that enters it between the
 * look and the rename, which then works on in the tree put aside; put
 * aside a tree the records don't name, as one the room's node seated a
 * session in is, or one an arrival made before arrivals wrote down
 * which folder they made; see a second session that came to work in
 * the very folder the arrival made and is neither on record nor
 * running; tell its own short-lived git from another arrival's, so
 * two arrivals of one carry that read the tree in the same instant
 * can each refuse for the other's; or tell an older carried tree
 * from a newer one that stands there where the older one's carry
 * never arrived in that folder, so a session carried back with less
 * than it left has the tree with more put aside, kept whole. A done
 * file lies where a fenced command can write one, time and all, so
 * the carries a record keeps hold an honest arrival started twice,
 * not a forged one.
 */

import { lstatSync, mkdirSync, renameSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { workingIn } from "../../core/internal/quest/workspace.ts";
import { FROM_MACHINE, sessionAddress } from "../../mesh/address.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { CARRIED } from "../work-records.ts";
import {
	type ArrivalMemory,
	arrivedOf,
	followed,
	madeByArrival,
	memoryOf,
} from "./arrival-holds.ts";
import {
	type HeldFolder,
	heldFolder,
	NOT_HELD,
	OPEN_FILES,
	saidOfHeld,
} from "./held-folder.ts";
import { checkoutSaid } from "./last-copy.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";
import { entryAt, standsAs } from "./stands-as.ts";

/** What works in a folder: processes by pid, hosted conversations by session. */
export type Working = (folder: string) => readonly (number | string)[];

/**
 * Said after a reason no later arrival clears, so that whoever reads
 * the line, a mover that would ask again among them, knows asking
 * again fares no better and what does.
 */
const STAYS = "which stays until a person moves it out of the place";

/** Whose arrival asks, and where the work broker's records of trees lie. */
interface Asking {
	readonly records: string;
	readonly session: string;
	/** The carry arriving, by its done file's time; nothing where it says none. */
	readonly carry?: string;
	/** The arrival's one memory of those records, where it keeps one. */
	readonly memory?: ArrivalMemory;
}

/**
 * Why the tree the records name `named`, standing at `at`, isn't the
 * arriving session's own to put aside; nothing where it is: a carry
 * made the folder that stands there, that session alone holds it,
 * the carry arriving hasn't arrived in it before, no pi here `runs`
 * the session and nothing works in it. Every record of the folder is
 * read, however it spells it: one session's work tool may file it as
 * its links lead and another's as a done file names it. Whether a pi
 * runs the session is the caller's to say, each time: left to a
 * default, a caller that forgot would move a running session's tree.
 * `seen` is the folder its caller looked at there and will hold the
 * move to ({@link standsAs}): the records are matched against that
 * one, so a folder swapped in and out around this asking isn't put
 * aside on another's record. Left out, what stands there is looked at.
 *
 * A tree the room's own work tool cut has that tool's record and no
 * carry's. It is the session's own all the same where `builtOn` says
 * the carried tree builds on it: it stands on the carried branch at a
 * commit the carried head has behind it, so what comes is that tree
 * with more. Then no record says which folder an arrival made or
 * which carries came, so those are not asked: the session alone must
 * hold it, with no pi running it and nothing working in it. Once an
 * arrival has made the folder there, its record says both
 * ({@link madeByArrival}), and they are asked as of a carry's, while
 * the record names the folder that stands: one that names another,
 * or none, says nothing of this one, and where no carry's own
 * record names the place it is `builtOn` that is asked again,
 * with the carries the record lists.
 * Where nothing there can be looked at as a folder, nothing says
 * the word is stale, so it is asked as it stands and refuses.
 */
export function notOwnEarlier(
	asking: Asking,
	named: string,
	at: string,
	runs: () => boolean,
	working: Working = workingIn,
	seen?: string,
	builtOn = false,
): string | undefined {
	const { session, carry } = asking;
	let held: ReturnType<ArrivalMemory["recall"]>;
	try {
		held = memoryOf(asking).recall();
	} catch (error) {
		return `the work tool's records couldn't be read: ${messageOf(error)}`;
	}
	const real = followed(at);
	const trees = held.filter(
		(one) =>
			one.path === named || one.path === at || followed(one.path) === real,
	);
	if (trees.length === 0) {
		return `the work tool's records name no tree there, as of one an arrival made before arrivals wrote any, ${STAYS}`;
	}
	const made = trees.filter(madeByArrival).map(arrivedOf);
	const stands = seen ?? standsAs(at);
	const cut = trees.every((tree) => tree.providerId !== CARRIED);
	const byRecord =
		made.length > 0 &&
		(!cut || stands === undefined || made.some((one) => one.stood === stands));
	if (!byRecord && !builtOn) {
		return made.length === 0
			? "the work tool's records don't say a carry made it, nor does it stand on the carried tree's branch at a commit the carried one builds on"
			: "the work tool's records don't say an arrival made the folder that stands there, nor does it stand on the carried tree's branch at a commit the carried one builds on";
	}
	const alone = (sessions: unknown) =>
		Array.isArray(sessions) && sessions.length === 1 && sessions[0] === session;
	if (!trees.every((tree) => alone(tree.sessions))) {
		return `the work tool's records don't say this session alone holds it, ${STAYS}`;
	}
	const unmade = byRecord ? notMadeBy(made, stands) : undefined;
	if (unmade !== undefined) return unmade;
	const came = made.length > 0 ? cameBefore(made, carry) : undefined;
	if (came !== undefined) return came;
	if (runs()) {
		return "a pi on this machine runs this session by now, or its record here can't say that none does, so the tree may be the one it works in";
	}
	const there = working(at).map((one) =>
		typeof one === "number" ? `process ${one}` : `session ${one}`,
	);
	if (there.length === 0) return undefined;
	return `${there.join(" and ")} ${there.length === 1 ? "works" : "work"} in it`;
}

/**
 * Why the folder that `stands` isn't one the arrivals on record
 * `made`; nothing where it is one of theirs.
 */
function notMadeBy(
	made: readonly ReturnType<typeof arrivedOf>[],
	stands: string | undefined,
): string | undefined {
	if (stands === undefined || !made.some((one) => one.stood === stands)) {
		return `the work tool's records don't say an arrival made the folder that stands there, so it may be one put there since, ${STAYS}`;
	}
	return undefined;
}

/**
 * Why the `carry` arriving can't be told from one the arrivals on
 * record `made` list as having come to the place before; nothing
 * where it is new to them.
 */
function cameBefore(
	made: readonly ReturnType<typeof arrivedOf>[],
	carry: string | undefined,
): string | undefined {
	if (carry === undefined) {
		return "its done file doesn't say when it was written, so this carry can't be told from one that arrived here before";
	}
	if (made.some((one) => one.carries.includes(carry))) {
		return "this carry arrived here before, so what stands there holds what the session did since";
	}
	return undefined;
}

/** Whether `path` is a folder, not a link to one. */
function isFolder(path: string): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Why no tree is put aside in the room's folder for that at `aside`:
 * it, or the folder it lies in, is no folder of its own, so a link
 * there would send the rename wherever it leads; or it can't be made.
 * Nothing where it stands ready.
 */
export function asideUnready(aside: string): string | undefined {
	for (const level of [dirname(aside), aside]) {
		try {
			mkdirSync(level);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				return `The room's folder for trees put aside couldn't be made at ${level}: ${messageOf(error)}`;
			}
		}
		if (!isFolder(level)) {
			return `The room's folder for trees put aside lies past a link at ${level}, which would send what an arrival writes wherever it leads, so no tree is put aside through it.`;
		}
	}
	return undefined;
}

/** How a folder that wasn't the one judged is refused, once it is put back. */
export const NOT_JUDGED =
	"What stood there when it came to be put aside isn't the tree judged this session's own, or its disk couldn't say it is, so it was put back and nothing is put aside.";

/** Why a tree wasn't put aside, and where what was moved lies where it didn't go back. */
interface NotAside {
	readonly refused: string;
	/** Where the folder moved still lies, in the folder for trees put aside. */
	readonly lies?: string;
}

/**
 * Renames the tree at `path` whole into `aside`, under its place
 * within `trees` and the time `at`; answers where it lies now, or why
 * it couldn't be moved, which leaves it where it stood. A name already
 * taken there by a folder that holds anything refuses the rename, and
 * so does a place whose folder is no folder of its own at that path
 * by now, as where a link was put above it: the rename would take a
 * folder from wherever that leads, one no fence may grant its
 * session. That folder is held open from then on ({@link heldFolder},
 * with `open` where open files are named), so a link put there since
 * changes nothing of what is moved.
 * What was moved is looked at again: where it isn't the folder
 * `judged` ({@link standsAs}), as where another took the place since,
 * it goes back into the folder it came out of and nothing is put
 * aside. Where that folder lies elsewhere by then, or what was moved,
 * a folder or not, isn't what lies there, that is said; and where it
 * couldn't go back, the answer names where it `lies`.
 */
export function putAside(
	path: string,
	trees: string,
	aside: string,
	at: number,
	judged: string,
	open: string | null = OPEN_FILES,
): { readonly at: string } | NotAside {
	const name = relative(trees, path).split(sep).join("+");
	const kept = join(aside, `${name}.earlier-${at}`);
	const folder = heldFolder(dirname(path), open);
	if (folder === undefined) {
		return {
			refused: `The folder its place lies in, ${dirname(path)}, ${NOT_HELD}, so the tree this session left there before isn't moved through it.`,
		};
	}
	try {
		return movedAside(folder, path, kept, judged);
	} finally {
		folder.close();
	}
}

/** {@link putAside}, once the `folder` the place lies in is held. */
function movedAside(
	folder: HeldFolder,
	path: string,
	kept: string,
	judged: string,
): { readonly at: string } | NotAside {
	const place = join(folder.at, basename(path));
	try {
		renameSync(place, kept);
	} catch (error) {
		return {
			refused: `The tree this session left there before couldn't be put aside at ${kept}: ${saidOfHeld(folder, dirname(path), error)}`,
		};
	}
	if (standsAs(kept) === judged) return { at: kept };
	// What was moved may be no folder at all, so it is known again by
	// its number alone.
	const moved = entryAt(kept);
	try {
		renameSync(kept, place);
	} catch (error) {
		return {
			refused: `What stood there when it came to be put aside isn't the tree judged this session's own, and it couldn't be put back, so it lies at ${kept}: ${saidOfHeld(folder, dirname(path), error)}`,
			lies: kept,
		};
	}
	const lies = folder.lies();
	if (
		moved !== undefined &&
		entryAt(place) === moved &&
		lies === dirname(path)
	) {
		return { refused: NOT_JUDGED };
	}
	const unjudged =
		"What stood there when it came to be put aside isn't the tree judged this session's own.";
	if (folder.byName) {
		return {
			refused: `${unjudged} It was moved back by the name of its place, ${path}, which led elsewhere by then, so it lies wherever that name led and not where it stood.`,
		};
	}
	const where =
		lies === undefined
			? "which lies nowhere that can be named by now"
			: `which lies at ${checkoutSaid(lies)} by now`;
	return {
		refused: `${unjudged} It was moved back into the folder it came out of, ${where}, not at ${dirname(path)}.`,
	};
}

/**
 * Puts the tree kept at `kept` back at `path`, where the carried one
 * couldn't take its place; answers where it is left where it couldn't
 * be, or nothing. It goes into the folder its place lies in, held as
 * {@link putAside} holds it, and not at all where that is no folder
 * of its own at that path by now: by the name alone, a link put there
 * would have the session's tree land wherever it leads.
 */
export function putBack(
	kept: string,
	path: string,
	open: string | null = OPEN_FILES,
): string | undefined {
	const folder = heldFolder(dirname(path), open);
	if (folder === undefined) {
		return `${keptAt(kept)}, since the folder its place lies in, ${dirname(path)}, ${NOT_HELD}, and nothing is moved through it`;
	}
	try {
		renameSync(kept, join(folder.at, basename(path)));
		return undefined;
	} catch (error) {
		return `${keptAt(kept)}, since it couldn't be put back: ${saidOfHeld(folder, dirname(path), error)}`;
	} finally {
		folder.close();
	}
}

/** What is said of a tree put aside that stays there. */
export function keptAt(kept: string): string {
	return `the tree this session left there before is kept whole at ${kept}`;
}

/** A line an arrival said, as far as it says a tree was put aside. */
interface Said {
	readonly kind: string;
	/** A tree's place. */
	readonly path?: string;
	/** How making the carried tree there went. */
	readonly did?: string;
	/** Where the tree that stood there before is kept. */
	readonly earlier?: string;
	/** Where a folder that isn't the session's lies, moved and not put back. */
	readonly stranded?: string;
}

/**
 * Tells the arriving session, through its own steer inbox under `root`,
 * where each tree it left here before is kept, by the lines its
 * arrival `said`, as the machine's pi-carry rather than the person:
 * what it left there beyond what it was carried with is nowhere else.
 * One whose carried tree was refused once it was put aside is said
 * too, with its place left empty. A folder that was moved and isn't
 * the session's (`stranded`) is said as that, in words of its own,
 * since nobody else is told where it went. A place is a done file's
 * word and a folder's name, so each is said in quotes, on one line
 * and bounded. Answers the steer's file name, or nothing where no
 * line says a folder was moved.
 */
export function tellEarlier(
	root: string,
	session: string,
	said: readonly Said[],
): string | undefined {
	const aside = said.flatMap(({ kind, path, did, earlier }) =>
		kind === "tree" && path !== undefined && earlier !== undefined
			? [
					`the one that stood at ${checkoutSaid(path)} is kept at ${checkoutSaid(earlier)}, ${
						did === "refused"
							? "and the carried one couldn't be put in its place"
							: "with the carried one in its place"
					}`,
				]
			: [],
	);
	const astray = said.flatMap(({ kind, path, stranded }) =>
		kind === "tree" && path !== undefined && stranded !== undefined
			? [`from ${checkoutSaid(path)} to ${checkoutSaid(stranded)}`]
			: [],
	);
	const told = [
		...(aside.length === 0
			? []
			: [
					`This session was carried back to a machine it had left a tree on. Each tree that still stood at its place there was put aside whole for the carried one: ${aside.join("; ")}. The carried trees hold what this session was carried with; anything else it wants from one put aside is read there. Nothing removes a tree put aside.`,
				]),
		...(astray.length === 0
			? []
			: [
					`As this session arrived on this machine, a folder that is not its tree was moved out of the place its tree takes and couldn't be moved back: ${astray.join("; ")}. It is whole, and may be another session's work, which that session's commands can't reach where it lies. Nothing else says where it went, so tell the person.`,
				]),
	];
	if (told.length === 0) return undefined;
	return giveSteer(root, sessionAddress(session), {
		text: told.join(" "),
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}
