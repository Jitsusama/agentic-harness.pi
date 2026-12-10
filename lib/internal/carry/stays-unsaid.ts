/**
 * What a carry leaves on this machine and names in nothing that goes:
 * the files git ignores in each tree it takes, and the facts
 * remembered in the session's folder while no quest was loaded.
 *
 * A carry takes a tree's changes as git sees them, untracked files
 * included and ignored ones left out (changes.ts), and a quest's
 * facts alone (notes.ts). A tree's ignored files are what a session
 * wrote that no commit holds: a `.env`, a build's output, a folder of
 * installed packages. Once the tree has arrived its worktree here is
 * let go, its ignored files with it (settle.ts), and a cloud room is
 * turned down after its sessions are carried, so what stayed is then
 * gone, and nothing had said it was there.
 *
 * So the session is told, in its own conversation and before that is
 * carried, so that it reads it where it arrives: each tree's ignored
 * paths by name, a folder holding nothing else as one name, and how
 * many facts stay. Nothing is refused for them and none is carried:
 * an ignored file is as often a credential or a gigabyte of packages
 * as it is work, and which it is isn't the carry's to say. What that
 * costs is one listing a tree, which walks no folder git ignores
 * whole.
 */

import type { Exec } from "../../core/exec/index.ts";
import {
	type MemoryStore,
	memoryDbPath,
	openMemoryStore,
} from "../../memory/index.ts";
import { codesShown, oneLine } from "../../mesh/one-line.ts";
import { automatedText } from "../automated.ts";
import { messageOf } from "./message.ts";
import {
	ownSettingsAsideOnRoom,
	type RoomTrees,
	whyNotRun,
} from "./room-git.ts";
import { headOf } from "./stays-here.ts";

/** How many of a tree's ignored paths are named; the rest are counted. */
const NAMED = 8;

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
	readonly room?: RoomTrees | undefined;
	readonly to: string;
	readonly here: string;
	/** The folder its session works in. */
	readonly folder: string;
	/** How many facts are remembered in a folder under no quest. */
	readonly loose: (folder: string) => Promise<number>;
}

/** A carry about to go, its facts counted in this machine's store unless it says how. */
export type LeavingHere = Omit<Leaving, "loose"> & {
	readonly loose?: Leaving["loose"] | undefined;
};

/**
 * Tells the session of the carry `leaving`, through `note`, what it
 * leaves here unsaid; nothing where it leaves none, or is given no
 * way to say it. A carry never stops for what it says, so a read or
 * a note that throws says nothing and the work goes all the same.
 */
export async function tellWhatStays(
	leaving: LeavingHere,
	note: ((text: string) => void | Promise<void>) | undefined,
): Promise<void> {
	if (note === undefined) return;
	try {
		const said = await whatStaysUnsaid({
			...leaving,
			loose: leaving.loose ?? looseHere,
		});
		if (said === undefined) return;
		await note(automatedText("a carry takes none of these", said));
	} catch {
		// Said or not, the carry goes on: what stays is no reason to stay.
	}
}

/** How many facts this machine's memory store holds for `folder` under no quest. */
async function looseHere(folder: string): Promise<number> {
	const store = await openMemoryStore(await memoryDbPath());
	try {
		return await looseIn(store, folder);
	} finally {
		await store.close();
	}
}

/**
 * What the session of the carry `leaving` is told it leaves here
 * unsaid, or nothing where it leaves none. A tree on no branch isn't
 * read: it stays here whole, which the carry itself says.
 */
export async function whatStaysUnsaid(
	leaving: Leaving,
): Promise<string | undefined> {
	// As the carry's own git runs: on a room, a tree's settings put aside.
	const exec = ownSettingsAsideOnRoom(leaving.exec, leaving.room);
	const ignored: (IgnoredThere | Unlisted)[] = [];
	for (const tree of leaving.trees) {
		if ((await headOf(exec, tree)).kind !== "branch") continue;
		const there = await ignoredIn(exec, tree);
		if (there !== undefined) ignored.push(there);
	}
	const loose = await looseOf(leaving);
	return saidOfWhatStays({
		to: leaving.to,
		here: leaving.here,
		ignored,
		...(loose === undefined ? {} : { loose }),
	});
}

/** The facts in the session's folder under no quest, or why they weren't counted. */
async function looseOf({
	folder,
	loose,
}: Leaving): Promise<StaysUnsaid["loose"]> {
	try {
		const facts = await loose(folder);
		return facts > 0 ? { folder, facts } : undefined;
	} catch (error) {
		// A store that can't be read may hold some, so that is what is said.
		return { folder, unread: messageOf(error) };
	}
}

/**
 * What git ignores in the tree at `tree`, asked through `exec`;
 * nothing where it ignores none there.
 */
export async function ignoredIn(
	exec: Exec,
	tree: string,
): Promise<IgnoredThere | Unlisted | undefined> {
	const listed = await exec("git", [
		"-C",
		tree,
		// The folder entered, whatever its settings name as its work tree.
		"--work-tree=.",
		"ls-files",
		"--others",
		"--ignored",
		"--exclude-standard",
		// A folder git ignores whole is one name, and isn't walked.
		"--directory",
		"-z",
	]);
	// The carry that follows is refused in the same words.
	if (whyNotRun(listed) !== undefined) return undefined;
	if (listed.code !== 0) {
		return {
			tree,
			unread: listed.stderr.trim() || `git exited ${listed.code}`,
		};
	}
	const names = outermost(
		listed.stdout.split("\0").filter((name) => name !== ""),
	);
	if (names.length === 0) return undefined;
	return {
		tree,
		names: names.slice(0, NAMED),
		more: Math.max(0, names.length - NAMED),
	};
}

/**
 * `names` as git lists them, less each that lies in a folder listed
 * before it: git names a folder holding nothing but what it ignores,
 * then that folder's own names again.
 */
function outermost(names: readonly string[]): string[] {
	const kept: string[] = [];
	let folder: string | undefined;
	for (const name of names) {
		if (folder !== undefined && name.startsWith(folder)) continue;
		kept.push(name);
		if (name.endsWith("/")) folder = name;
	}
	return kept;
}

/**
 * How many facts `store` holds for the folder at `folder` under no
 * quest: what a session there remembered while none was loaded.
 */
export async function looseIn(
	store: MemoryStore,
	folder: string,
): Promise<number> {
	return (await store.active({ kind: "project", path: folder })).length;
}

/** What the session is told of `stays`, or nothing where nothing does. */
export function saidOfWhatStays(stays: StaysUnsaid): string | undefined {
	const lines = [...stays.ignored.map(ignoredLine), ...looseLine(stays.loose)];
	if (lines.length === 0) return undefined;
	const to = oneLine(stays.to);
	const here = oneLine(stays.here);
	return [
		`A carry to ${to} takes what git tracks or would add in each tree, and the quest's facts. These stay on ${here}, named in nothing that goes:`,
		...lines,
		`Make again on ${to} whatever of these is needed, or have it copied from ${here} while that machine stands.`,
	].join("\n");
}

/** `count` of a thing named `one`, as it is said. */
const counted = (count: number, one: string): string =>
	`${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * One tree's line. A path is written with its breaks as codes, so a
 * file named with a line break starts no line of its own.
 */
function ignoredLine(one: IgnoredThere | Unlisted): string {
	const tree = codesShown(one.tree);
	if ("unread" in one) {
		return `- ${tree}: git couldn't list what it ignores there: ${oneLine(one.unread)}`;
	}
	const named = one.names.map(codesShown).join(", ");
	const rest = one.more > 0 ? ` and ${one.more} more` : "";
	return `- ${tree}: ${counted(one.names.length + one.more, "path")} git ignores: ${named}${rest}`;
}

/** The line for the facts under no quest, where any stay or went uncounted. */
function looseLine(loose: StaysUnsaid["loose"]): string[] {
	if (loose === undefined) return [];
	const folder = codesShown(loose.folder);
	if ("unread" in loose) {
		return [
			`- the facts remembered in ${folder} while no quest was loaded couldn't be counted: ${oneLine(loose.unread)}`,
		];
	}
	return loose.facts > 0
		? [
				`- ${counted(loose.facts, "fact")} remembered in ${folder} while no quest was loaded`,
			]
		: [];
}
