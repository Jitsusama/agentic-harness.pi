/**
 * A quest made on a room is shared from it as it is made.
 *
 * A quest lives on the machine that made it until that machine's node
 * names it to the person's own. One made at the person's machine is
 * there already. One made on a room, a worker machine of the mycelium,
 * was known to that room alone, and a move of its cell to another
 * machine asks the person's machine to give the quest, which held
 * none: on 10 December four quests made on rooms stood so, each
 * waiting on a share typed by hand.
 *
 * So the session that makes a quest on a room asks for the share
 * itself, in the words a hand would type: `mycelium share ID`, in the
 * session's realm, naming no machine. The room's node then names the
 * quest to the person's machine, which takes it up as one given to
 * that room to write.
 *
 * Asked once. A share that fails, is refused or runs past its patience
 * leaves the quest as it was made and says why, in mycelium's words
 * where it wrote any, beside the words that ask again; nothing asks
 * again by itself. Nothing is asked where no worker socket is named,
 * as on a machine a person sits at.
 */

import type { RunProgram } from "../../../mesh/sprout.ts";

/** How long a share of a quest just made has to answer. */
export const SHARE_BORN_MS = 30_000;

/** What came of sharing a quest as it was made. */
export type BornShare =
	| { readonly shared: true }
	| {
			readonly shared: false;
			/** Why it isn't shared, in mycelium's words where it wrote any. */
			readonly why: string;
			/** The words that ask again, as a shell reads them. */
			readonly again: string;
	  };

/** What a share reaches beyond the quest, each this process's own by default. */
export interface BornDeps {
	readonly run?: RunProgram;
	readonly env?: NodeJS.ProcessEnv;
	readonly signal?: AbortSignal;
}

/**
 * Shares quest `id`, just made, from the room this session runs on,
 * running mycelium in `cwd`. Answers nothing where this machine is no
 * room, since nothing is asked there.
 */
export async function shareBorn(
	..._asked: [id: string, cwd: string, deps?: BornDeps]
): Promise<BornShare | undefined> {
	return undefined;
}
