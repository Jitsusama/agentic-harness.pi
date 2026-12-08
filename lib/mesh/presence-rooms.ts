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
 * every tree of the session's own is taken. A session whose record
 * names the quest and that the README doesn't list is not counted:
 * finding it would read every session's record at each judging. Only
 * where a tree lies is judged, never whether git can carry it.
 *
 * It is one line, or absent: absent says nothing either way, as a
 * session whose records can't be read, one on a harness that doesn't
 * say, or one no room would refuse. It can't see a room, so it says
 * only what this machine's own folders show, and the refusal at the
 * ask stays the answer.
 */

import {
	type LeavingFrom,
	refusesRooms,
} from "../internal/carry/room-takes.ts";
import { sessionsRead } from "../internal/quest/sessions/seat-sessions.ts";
import {
	checkoutFolder,
	treesHere,
} from "../internal/quest/workspace/tree-place.ts";
import { keptTreesHeldBy, recordedTrees } from "../internal/work-records.ts";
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
	/**
	 * Its README's front matter, the same object for as long as the
	 * README reads the same (parsed-file.ts), which is how a change in
	 * it is told without reading its trees at every publish.
	 */
	readonly frontMatter: QuestFrontMatter;
}

/**
 * The trees of `quest` on this machine that a carry of one of its
 * sessions takes: those its README lists here, each by the folder its
 * checkout stands in, and those the records in `dir` say a session it
 * lists holds, in the order of their paths. The asking session's own
 * may be among them: they are said first, as its own.
 */
function questsTrees(quest: QuestRead | undefined, dir: string): string[] {
	if (quest === undefined) return [];
	const listed = treesHere(quest.frontMatter.trees ?? []).map((tree) =>
		checkoutFolder(tree.path),
	);
	const sessions = new Set(
		sessionsRead(quest.dir, quest.frontMatter.sessions).map((one) => one.id),
	);
	const held = recordedTrees(dir)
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
 * when its README reads differently or the trees are judged again: what
 * a room keeps beside the README is seen that late.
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
				readonly readme: QuestFrontMatter | undefined;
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
		const readme = read?.frontMatter;
		if (
			judged === undefined ||
			judged.trees !== trees ||
			judged.readme !== readme ||
			at - judged.at >= JUDGED_AGAIN_MS
		) {
			const says = refusesRoomsSaid(
				refusesRooms(sorted, from, questsTrees(read, dir)),
			);
			judged = { trees, readme, at, says };
		}
		return judged.says;
	};
}

/** What a presence says of rooms: one line, or nothing. */
type Said = { refusesRooms?: string };

/** How long the same trees stand as judged before they are judged again. */
const JUDGED_AGAIN_MS = 30_000;
