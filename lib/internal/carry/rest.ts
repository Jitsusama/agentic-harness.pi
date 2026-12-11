/**
 * What `pi-carry` carries of a quest once its steered sessions have
 * carried their own: each resting session (one nobody closed that no pi
 * runs or holds parked) without a done file yet, with the trees the work
 * broker's records say it holds, and then every tree of the quest no done
 * file names, under a done file named for the quest.
 *
 * A tree goes once: one a session's done file already names, as a
 * steered session's does, isn't carried again under another. A done
 * file whose session file the share refuses as too large, as an earlier
 * harness left one, counts as not written, so that session goes again.
 *
 * A tree the broker's records name a snapshot stays here, said with
 * why, where git reads no tree in it (carry-away.ts's `pinned`), so it
 * keeps neither its session nor the quest's other trees back.
 *
 * Each done file's carry is timed step by step and handed back under the
 * done file's name, the session's id or the quest's, so a line in
 * mycelium's timings log pairs with the arrival that takes it up.
 */

import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { readKept } from "../session/kept-wants.ts";
import { snapshotsAmong } from "../work-records.ts";
import { carryAway, carryQuestTrees, type TreeCarried } from "./carry-away.ts";
import { doneFileOf, doneNames, readHandover } from "./handover.ts";
import { folderNamed } from "./held-once.ts";
import { SHARE_TAKES, ZIPPED } from "./log-copy.ts";
import { looksAlong } from "./looks-along.ts";
import { messageOf } from "./message.ts";
import type { QuestHere } from "./quest-here.ts";
import type { RoomTrees } from "./room-git.ts";
import {
	type Reading,
	type Stopwatch,
	type Timed,
	timedAct,
} from "./timings.ts";

/** One line carrying the rest says, as `pi-carry` prints it. */
export type RestLine =
	| {
			readonly kind: "tree";
			/** The done file's name: a session's id, or the quest's. */
			readonly under: string;
			readonly path: string;
			readonly did: TreeCarried["kind"];
			readonly why?: string;
	  }
	| { readonly kind: "done"; readonly files: readonly string[] }
	/**
	 * Every tree refused, each with its why, said once at the end, since
	 * mycelium reads only a failed line for why `pi-carry` exited 1.
	 */
	| { readonly kind: "failed"; readonly why: string };

/** What carrying the rest needs. */
export interface CarryingRest {
	readonly exec: Exec;
	/** This machine's handover folder for the quest. */
	readonly into: string;
	readonly home: string;
	readonly here: QuestHere;
	/**
	 * The cloud room this machine is, where each tree's git runs with
	 * the tree's own settings put aside (room-git.ts); none elsewhere.
	 */
	readonly room?: RoomTrees | undefined;
	readonly say: (line: RestLine) => void;
	/** The time each carry is timed by; a test gives a fake one. */
	readonly clock: Reading;
	/**
	 * Takes how long each done file's carry took, step by step, once it
	 * ends, whole, refused or thrown, under the name of the done file: the
	 * session's id, or the quest's for its own trees, as arriving names it.
	 */
	readonly timed: (subject: string, timed: Timed) => undefined;
	/**
	 * The largest file the share takes, a session's gzipped log or a
	 * tree's bundle or patch; `SHARE_TAKES` unless a test names one, which
	 * then is also the size past which a log goes gzipped.
	 */
	readonly largestFile?: number;
	/**
	 * Where this machine keeps what each session waits on its person
	 * for; its state's own folder (../session/kept-wants.ts) unless a
	 * test names one.
	 */
	readonly wantsFrom?: string;
	/**
	 * This machine's looks folder, where each session's standing looks
	 * are read (looks-along.ts); its own unless a test names one.
	 */
	readonly looksFrom?: string;
}

/**
 * Carries what the quest's steered sessions left, ending with the done
 * files written; answers whether every tree went.
 */
export async function carryRest(carrying: CarryingRest): Promise<boolean> {
	const { exec, into, home, here, say } = carrying;
	const largest = carrying.largestFile ?? SHARE_TAKES;
	const already = doneNames(listing(into)).filter(
		(name) => !tooLargeToShare(into, name, largest),
	);
	// By the folder each leads to, since two records may spell one
	// folder two ways and a done file names it a third (held-once.ts).
	const handled = new Set(
		already
			.filter((name) => name !== here.quest)
			.flatMap((name) => readHandover(doneFileOf(into, name))?.trees ?? [])
			.map((tree) => folderNamed(tree.path, home)),
	);
	const files: string[] = [];
	const refused: string[] = [];
	// Each tree is said once, and tried once, whatever became of it: but
	// a snapshot a session's carry left here whose work the quest's
	// earlier carry holds, which the quest's carry is refused for too.
	const tell = (under: string, trees: readonly TreeCarried[]) => {
		for (const tree of trees) {
			if (tree.kind === "refused") refused.push(`${tree.path}: ${tree.why}`);
			handled.add(folderNamed(tree.path, home));
			say({
				kind: "tree",
				under,
				path: tree.path,
				did: tree.kind,
				...(tree.kind === "carried" ? {} : { why: tree.why }),
			});
		}
	};
	const unhandled = (path: string) => !handled.has(folderNamed(path, home));
	const pinned = snapshotsAmong(here.held);
	for (const session of here.resting) {
		if (already.includes(session.id)) continue;
		const trees = here.held
			.filter((tree) => tree.sessions.includes(session.id))
			.map((tree) => tree.path)
			.filter(unhandled);
		let away: Awaited<ReturnType<typeof carryAway>>;
		try {
			away = await timing(carrying, session.id, (watch) =>
				carryAway({
					exec,
					into,
					home,
					quest: here.quest,
					session,
					trees,
					room: carrying.room,
					pinned,
					above: here.above,
					// As its file says, though no pi runs it; one that kept no
					// file says nothing, and a roll's record still speaks for
					// it where it lands.
					wants: readKept(session.id, carrying.wantsFrom),
					// Its looks stand in this machine's folder whether a pi runs it.
					looks: looksAlong(session.id, carrying.looksFrom, session.file),
					largestFile: largest,
					watch,
				}),
			);
		} catch (error) {
			// Its trees wait for it here, unhandled, so they aren't carried
			// under the quest without it.
			for (const tree of trees) handled.add(folderNamed(tree, home));
			refused.push(`session ${session.id}: ${messageOf(error)}`);
			continue;
		}
		files.push(away.file);
		tell(session.id, away.trees);
	}
	const left = [
		...new Set([
			...here.trees,
			...here.held
				.filter((tree) => tree.sessions.some((one) => here.sessions.has(one)))
				.map((tree) => tree.path),
		]),
	].filter(unhandled);
	try {
		// Only a done file written, or a failure, is timed: with no tree
		// left, or every tree skipped, nothing will arrive to pair with it.
		const quest = await timing(
			carrying,
			here.quest,
			(watch: Stopwatch) =>
				carryQuestTrees(
					exec,
					left,
					into,
					home,
					here.quest,
					largest,
					watch,
					pinned,
					carrying.room,
				),
			(carried) => carried.file !== undefined,
		);
		tell(here.quest, quest.trees);
		if (quest.file !== undefined) files.push(quest.file);
	} catch (error) {
		// Its earlier carry was put back; mycelium hears why from the failed line.
		refused.push(`the quest's own trees: ${messageOf(error)}`);
	}
	say({ kind: "done", files });
	if (refused.length === 0) return true;
	say({
		kind: "failed",
		why: `${refused.length === 1 ? "one thing was" : `${refused.length} things were`} refused, so the carry isn't whole: ${refused.join("; ")}`,
	});
	return false;
}

/**
 * Runs `carry` on a stopwatch of its own, handing what it timed to
 * `carrying`'s `timed` under `subject` as {@link timedAct} does, where
 * it fails or answers what `timesIt` takes.
 */
function timing<T>(
	carrying: CarryingRest,
	subject: string,
	carry: (watch: Stopwatch) => Promise<T>,
	timesIt?: (answer: T) => boolean,
): Promise<T> {
	return timedAct(
		carrying.clock,
		(timed) => carrying.timed(subject, timed),
		carry,
		timesIt,
	);
}

/**
 * Whether the done file `name` names a session file left as it is that
 * is larger than the share carries, so it never reached the other side.
 */
function tooLargeToShare(into: string, name: string, largest: number): boolean {
	const file = readHandover(doneFileOf(into, name))?.sessionFile;
	if (file === undefined || file.endsWith(ZIPPED)) return false;
	try {
		return statSync(join(into, file)).size > largest;
	} catch {
		// Gone: nothing too large is left to share.
		return false;
	}
}

function listing(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		// No handover yet: nothing has been carried from here.
		return [];
	}
}
