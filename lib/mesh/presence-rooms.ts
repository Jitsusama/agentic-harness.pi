/**
 * What a session says of rooms, as its presence holds it: why a carry
 * to any room would be refused for a tree it holds, in the words the
 * carry itself would refuse with (lib/internal/carry/room-takes.ts).
 *
 * A carry to a room is refused where the session stands, before
 * anything ends, when it holds a tree the room wouldn't take. That
 * refusal is only heard by asking, so whoever chooses which session to
 * move to a room, a node easing its machine among them, would order one
 * carry after another to learn each stays. Said here, it is read from
 * afar with the trees it is about, and written again as they change.
 *
 * A carry takes its quest's trees with it, all or none: the trees the
 * quest's README lists on this machine, and those the sessions it lists
 * hold. So they are judged too, and one no room takes is said where
 * every tree of the session's own is taken. Two kinds of session the
 * carry counts as the quest's (quest-here.ts) are not counted here,
 * since finding them would read every session's record at each
 * judging: one whose record names the quest and that the README
 * doesn't list, and one that moved on to another quest. Only where a
 * tree lies is judged, never whether git can carry it.
 *
 * For a quest's trees this line is the only word before a carry:
 * nothing at the ask judges them (the mesh workflow's carrying.ts
 * asks of a session's own trees alone), so a session it names for its
 * quest's tree still goes when asked, and what becomes of that tree is
 * settled on arrival. It may say more than a room would refuse: the
 * line judges a place with no room's own folders in hand, so a tree
 * under a room's shared trees reads as one no room takes though a
 * room that keeps that folder takes it, and a tree on no branch is
 * named though a carry leaves it here. Whoever reads the line to
 * choose a session to move passes over such a quest for nothing worse
 * than leaving it where it runs.
 *
 * It is one line, or absent: absent says nothing either way, as a
 * session whose records can't be read, one on a harness that doesn't
 * say, or one no room would refuse. It can't see a room, so it says
 * only what this machine's own folders show, and for a session's own
 * trees the refusal at the ask stays the answer.
 */

import { isAbsolute } from "node:path";
import {
	type LeavingFrom,
	refusesRooms,
} from "../internal/carry/room-takes.ts";
import { standing } from "../internal/carry/stays-here.ts";
import { sessionsRead } from "../internal/quest/sessions/seat-sessions.ts";
import {
	checkoutFolder,
	treesHere,
} from "../internal/quest/workspace/tree-place.ts";
import { keptTrees, keptTreesHeldBy } from "../internal/work-records.ts";
import type { QuestFrontMatter } from "../quest/types.ts";
import { cutWhole, oneLine } from "./one-line.ts";

/** The most characters of it a presence holds, before the mark of a cut. */
export const REFUSES_ROOMS_CHARS = 300;

/** What a presence read from disk says of rooms, held to its shape. */
export function refusesRoomsSaid(value: unknown): { refusesRooms?: string } {
	if (typeof value !== "string") return {};
	const said = cutWhole(oneLine(value), REFUSES_ROOMS_CHARS);
	return said === "" ? {} : { refusesRooms: said };
}

/** A session's quest as its README was last read. */
export interface QuestRead {
	/** The quest's folder, which a room keeps its own sessions in. */
	readonly dir: string;
	/** Its README's front matter, as the last refresh parsed it. */
	readonly frontMatter: QuestFrontMatter;
}

/**
 * What `quest`'s README lists that decides its trees, as one string:
 * the trees and the sessions, read from what is already parsed, so a
 * change in them is told at every publish without a look at the disk.
 * Not the parsed object itself, which is made again at each read of a
 * README written in the last three seconds (parsed-file.ts).
 */
function listedBy(quest: QuestRead | undefined): string {
	if (quest === undefined) return "";
	const { trees = [], sessions = [] } = quest.frontMatter;
	return JSON.stringify([
		quest.dir,
		trees.map((tree) => [tree.path, tree.host]),
		sessions.map((one) => one.id),
	]);
}

/**
 * The trees of `quest` on this machine that a carry of one of its
 * sessions takes: those its README lists here, each by the folder its
 * checkout stands in, and those the records in `dir` say a session it
 * lists holds, in the order of their paths. The asking session's own
 * may be among them: they are said first, as its own. The records are
 * read from the listing the process keeps alone (`keptTrees`), never
 * from the folder on the thread.
 *
 * A README is a file a share brings from other machines and any
 * session of the quest edits, where the records are this machine's
 * own. So a path it lists is named only whole, from the root, and
 * where something is seen to stand at it: never one read from wherever
 * this process runs, nor one that can't be told, which the line would
 * else say as written. It still says of a path that stands that it
 * does, to whoever reads the line.
 */
function questsTrees(quest: QuestRead | undefined, dir: string): string[] {
	if (quest === undefined) return [];
	const listed = treesHere(quest.frontMatter.trees ?? [])
		.map((tree) => checkoutFolder(tree.path))
		.filter((path) => isAbsolute(path) && standing(path).kind === "there");
	const sessions = new Set(
		sessionsRead(quest.dir, quest.frontMatter.sessions).map((one) => one.id),
	);
	const held = keptTrees(dir)
		.filter((tree) => tree.sessions.some((one) => sessions.has(one)))
		.map((tree) => tree.path);
	return [...new Set([...listed, ...held])].sort();
}

/**
 * What `session` says of rooms for the trees the broker's records in
 * `dir` say it holds, leaving `from`; nothing with no records. Asked at
 * every publish. The records are read as the trees themselves are
 * (scope.ts's `heldTreesOf`), off the thread, what its presence last
 * `said` standing until the process's first reading lands. Judging them
 * looks on the thread at whether each still stands, so the same trees
 * are judged once and again only {@link JUDGED_AGAIN_MS} on, and at
 * once when they change; until then a tree that came or went on disk
 * is said as it was. The trees are judged in the order of their paths,
 * so the one it names doesn't change between two publishes of the same
 * trees. `quest` answers its quest as last read, whose trees
 * ({@link questsTrees}) are judged with its own and read again only
 * when its README lists other trees or sessions ({@link listedBy}) or
 * the trees are judged again: a tree another session of the quest
 * took up or let go, and what a room keeps beside the README, are
 * seen that late. They are read only where every tree of its own is
 * taken, since its own is said first.
 */
export function roomsRefusedOf(
	session: string,
	dir: string | undefined,
	said: string | undefined,
	from?: LeavingFrom,
	now: () => number = Date.now,
	quest: () => QuestRead | undefined = () => undefined,
): () => { refusesRooms?: string } {
	if (dir === undefined) return () => ({});
	let judged:
		| {
				readonly trees: string;
				readonly listed: string;
				readonly at: number;
				readonly says: Said;
		  }
		| undefined;
	return () => {
		const held = keptTreesHeldBy(session, dir);
		if (held === undefined) return refusesRoomsSaid(said);
		const sorted = [...held].sort();
		const trees = sorted.join("\0");
		const at = now();
		const read = quest();
		const listed = listedBy(read);
		if (
			judged === undefined ||
			judged.trees !== trees ||
			judged.listed !== listed ||
			at - judged.at >= JUDGED_AGAIN_MS
		) {
			const says = refusesRoomsSaid(
				refusesRooms(sorted, from) ??
					refusesRooms(sorted, from, questsTrees(read, dir)),
			);
			judged = { trees, listed, at, says };
		}
		return judged.says;
	};
}

/** What a presence says of rooms: one line, or nothing. */
type Said = { refusesRooms?: string };

/** How long the same trees stand as judged before they are judged again. */
const JUDGED_AGAIN_MS = 30_000;
