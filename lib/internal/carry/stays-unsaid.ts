/**
 * What a carry leaves on this machine and names in nothing that goes:
 * the files git ignores in each tree it takes, and the facts
 * remembered in the session's folder while no quest was loaded.
 *
 * A carry takes a tree's changes as git sees them, untracked files
 * included and ignored ones left out (changes.ts), and a quest's
 * facts alone (notes.ts). A tree's ignored files are what a session
 * wrote that no commit holds: a `.env`, a build's output, a folder of
 * installed packages. The tree that went is let go here once it has
 * arrived, and a cloud room is turned down after its sessions are
 * carried, so what stayed is then gone, and nothing had said it was
 * there.
 *
 * So the session is told, in its own conversation and before that is
 * carried, so that it reads it where it arrives: each tree's ignored
 * paths by name, a folder git ignores whole as one name, and how many
 * facts stay. Nothing is refused for them and none is carried: an
 * ignored file is as often a credential or a gigabyte of packages as
 * it is work, and which it is isn't the carry's to say.
 */

import type { Exec } from "../../core/exec/index.ts";
import type { MemoryStore } from "../../memory/index.ts";
import type { RoomTrees } from "./room-git.ts";

/** What git ignores in one tree a carry takes. */
export interface IgnoredThere {
	readonly tree: string;
	/** The first of them, a folder ignored whole as one name ending `/`. */
	readonly names: readonly string[];
	/** How many there are past those named. */
	readonly more: number;
}

/** A tree whose ignored files git couldn't list, and why. */
export interface Unlisted {
	readonly tree: string;
	readonly unread: string;
}

/** What a carry leaves here unsaid, as the session is told it. */
export interface StaysUnsaid {
	/** The machine the session is carried to. */
	readonly to: string;
	/** This machine. */
	readonly here: string;
	readonly ignored: readonly (IgnoredThere | Unlisted)[];
	/**
	 * The facts remembered in `folder` under no quest, where any are, or
	 * why they couldn't be counted.
	 */
	readonly loose?:
		| { readonly folder: string; readonly facts: number }
		| { readonly folder: string; readonly unread: string };
}

/** A carry about to go, as what it leaves unsaid is read for it. */
export interface Leaving {
	readonly exec: Exec;
	/** The trees it takes. */
	readonly trees: readonly string[];
	/** The room's shared trees, on a cloud room. */
	readonly room?: RoomTrees;
	readonly to: string;
	readonly here: string;
	/** The folder its session works in. */
	readonly folder: string;
	/** How many facts are remembered in a folder under no quest. */
	readonly loose: (folder: string) => Promise<number>;
}

/**
 * What the session of the carry `leaving` is told it leaves here
 * unsaid, or nothing where it leaves none. A tree on no branch isn't
 * read: it stays here whole, which the carry itself says.
 */
export async function whatStaysUnsaid(
	_leaving: Leaving,
): Promise<string | undefined> {
	return undefined;
}

/**
 * What git ignores in the tree at `tree`, asked through `exec`;
 * nothing where it ignores none there.
 */
export async function ignoredIn(
	_exec: Exec,
	_tree: string,
): Promise<IgnoredThere | Unlisted | undefined> {
	return undefined;
}

/**
 * How many facts `store` holds for the folder at `folder` under no
 * quest: what a session there remembered while none was loaded.
 */
export async function looseIn(
	_store: MemoryStore,
	_folder: string,
): Promise<number> {
	return 0;
}

/** What the session is told of `stays`, or nothing where nothing does. */
export function saidOfWhatStays(_stays: StaysUnsaid): string | undefined {
	return undefined;
}
