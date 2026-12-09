/**
 * A carried tree made in the trees folder a room's sessions share, as
 * [`arrive-tree.ts`](arrive-tree.ts) asks where its done file places it
 * there ([`arrival-place.ts`](arrival-place.ts)).
 *
 * A room keeps one store of a repository's objects, which the trees
 * seated in it borrow, and its sessions share one trees folder. So such
 * a tree is made as a repository of its own that borrows the store's
 * objects, where the store names the tree's origin as a remote: never a
 * clone of origin, which for a repository the size the store is kept
 * for is refused or takes an hour, and never a worktree of the store,
 * which would add a branch and a checkout to what every session there
 * shares. The store is only read: nothing is written to it, so nothing
 * there keeps what the tree stands on, as nothing does for the trees
 * the room seats.
 *
 * It asks origin for nothing. What its bundle left out must already be
 * in the store, and where it isn't the tree is refused, to arrive again
 * once the store has caught up. A commit the bundle left out is held as
 * the tree's view of origin's branch only where the store holds it
 * under a branch of that name, its own or its view of a remote at the
 * tree's origin: the store is the room's copy of origin, and a done
 * file is one a fenced command may have written. Any other is held
 * aside, claimed as no remote's, and the tree's line says so, since a
 * carry onward then bundles it and nothing in the store keeps it.
 *
 * Every fenced command on a room can write its shared trees, and the
 * arrival's git runs outside any fence. So the tree is made where no
 * fenced command writes, in the room's folder for arriving trees, on
 * its branch with its changes, and only then renamed into its place:
 * no hook or setting is planted in it while git works there, and it is
 * whole or not there. What already stands at its place is never written
 * into. It is taken where it stands exactly as carried, as arriving
 * again finds it, read with its own settings put aside
 * ([`own-settings.ts`](../sandbox/own-settings.ts)). The tree the
 * arriving session left there itself, behind what it is carried back
 * with, is put aside whole for the carried one
 * ([`earlier-tree.ts`](earlier-tree.ts)). Anything else is refused.
 *
 * What it doesn't do: tell a store that prunes from one that doesn't.
 */

import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	renameSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { ownSettingsAside } from "../sandbox/own-settings.ts";
import { within } from "../sandbox/tree-git.ts";
import {
	andLeft,
	claimed,
	emptied,
	letGoOf,
	takenOutOf,
} from "./clone-aside.ts";
import { asideUnready, keptAt, putAside, putBack } from "./earlier-tree.ts";
import type { HandedTree } from "./handover.ts";
import { heldFolder, NOT_HELD } from "./held-folder.ts";
import { messageOf } from "./message.ts";
import { gitIn, saidOf, type ViewGit } from "./origin-view.ts";
import { standOnBranch, standsAsCarried, takeBundle } from "./settle-tree.ts";
import { standSparse } from "./sparse.ts";
import { standsAs } from "./stands-as.ts";
import { cloneMadeAt, cloningAt } from "./twin.ts";

/** A room's own folders, as an arrival on it reads them. */
export interface Room {
	/** The trees folder its sessions share. */
	readonly trees: string;
	/** The store of objects its trees borrow: a git folder. */
	readonly store: string;
	/**
	 * The folder its arrivals make trees in before each is put in place,
	 * which no fenced command on the room writes.
	 */
	readonly making: string;
	/**
	 * The folder its arrivals put a returning session's earlier tree
	 * aside in, which no fenced command on the room writes either.
	 */
	readonly aside: string;
}

/** How making a tree went, as arriving says it of the tree. */
type Made =
	| {
			readonly did: "cloned";
			readonly unsure?: string;
			/** Where the tree the session left there before is kept. */
			readonly earlier?: string;
			/**
			 * Which folder was made (stands-as.ts), looked at where it was
			 * made, which no fenced command writes, before it was put in
			 * place: what stands at its place a moment later may be another.
			 */
			readonly stood?: string;
	  }
	| {
			readonly did: "fetched";
			/**
			 * Where the tree the session left there is kept, where another
			 * arrival's tree took the place once this one had put it aside.
			 */
			readonly earlier?: string;
	  }
	| {
			readonly did: "refused";
			readonly why: string;
			/** Where the tree the session left there is kept all the same. */
			readonly earlier?: string;
			/**
			 * Where a folder that isn't the session's lies, moved as its
			 * earlier tree was to be put aside and not moved back.
			 */
			readonly stranded?: string;
	  };

/** Where a commit the bundle left out waits, claimed as no remote's. */
const NEEDED = "refs/carry/needed/";

/** What a tree made here is told, so nothing in it prunes or packs by itself. */
const SETTINGS: readonly (readonly [string, string])[] = [
	["gc.auto", "0"],
	["maintenance.auto", "false"],
	["remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"],
];

/** How every refusal of what stands at a tree's place ends. */
const NEVER_WRITTEN =
	"and in a room's shared trees an arrival only makes a tree, never writes into one.";

/**
 * What a tree that isn't the arriving session's own to put aside is
 * told beside its refusal, before which of the conditions it failed.
 */
const NOT_ASIDE =
	"Nor is it put aside for the carried one, so that no tree another may be working in is moved from under it";

/** What a tree is told whose folder was moved from its place as it was put in. */
const FOLDER_MOVED =
	"The folder its place lies in was moved from there as it was put in, so it isn't left in it.";

/** How every refusal of a store ends. */
const ONLY_FROM_STORE =
	"and a tree in a room's shared trees is only made from its store, so it isn't made.";

/** What git reads as a setting said to be off; anything else it reads as on. */
const SAID_OFF = /^(false|no|off|0|)$/i;

/** How long a clone may lie in the arrivals' folder before it counts as left. */
const LEFT_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * The tree made at `path`, its place as its links lead, from the room's
 * store, or left where it stands there as carried; or why not. `astray`
 * judges its place again once it is made, since a link above it may
 * have moved meanwhile, or another's work come to lie beside it.
 * `notOwn` says why a tree standing there behind the carried one isn't
 * the arriving session's own to put aside, or nothing where it is; left
 * out, as for trees no session held, none is put aside. It is handed
 * the folder that was looked at there before the tree was read, which
 * is the one the move is held to, where one was.
 */
export async function roomTree(
	exec: Exec,
	tree: HandedTree,
	from: string,
	path: string,
	room: Room,
	astray: () => string | undefined,
	notOwn?: (seen?: string) => string | undefined,
): Promise<Made> {
	const standing = () => notAsCarried(exec, tree, from, path, room);
	// Why what stands there stays; nothing where it is put aside.
	const stays = (other: Other, seen?: string): string | undefined => {
		if (other.behind !== true || notOwn === undefined) return other.why;
		const why = notOwn(seen);
		return why === undefined ? undefined : `${other.why} ${NOT_ASIDE}: ${why}.`;
	};
	const returns = existsSync(path);
	if (returns) {
		const other = await standing();
		if (other === undefined) return { did: "fetched" };
		const why = stays(other) ?? asideUnready(room.aside);
		if (why !== undefined) return { did: "refused", why };
	}
	const store = await storeOf(exec, room.store, tree.origin);
	if ("refused" in store) return { did: "refused", why: store.refused };
	const unheld = unmade(room.making);
	if (unheld !== undefined) return { did: "refused", why: unheld };
	const making = cloningAt(join(room.making, basename(path)), Date.now());
	const unclaimed = claimed(making);
	if (unclaimed !== undefined) return { did: "refused", why: unclaimed };
	// From here the clone is this arrival's own, so it goes with a refusal.
	const no = (
		why: string,
		...left: (string | undefined)[]
	): Extract<Made, { did: "refused" }> => ({
		did: "refused",
		why: andLeft(why, letGoOf(making), ...left),
	});
	const git = gitIn(exec, making);
	const settling =
		(await borrowing(exec, git, making, room.store, tree.origin)) ??
		(tree.sparse === undefined
			? undefined
			: await standSparse(git.run, tree.sparse)) ??
		(await settled(exec, git, tree, from, store));
	if (typeof settling === "string") return no(settling);
	// The folder judged the session's own to put aside, by the disk's
	// number for it, looked at before it is read: only that one is moved.
	let judged: string | undefined;
	// Another arrival of the same carry may have put it there meanwhile.
	const taken = async (): Promise<Made | undefined> => {
		if (!existsSync(path)) return undefined;
		const seen = standsAs(path);
		const other = await standing();
		if (other === undefined) {
			// Its own clone goes; one the disk won't let go is taken out by a
			// later arrival, as any left there is.
			letGoOf(making);
			return { did: "fetched" };
		}
		if (!returns) return no("Something arrived there while it was made.");
		// The session's earlier tree is judged again, since something may
		// have come to work in it while the carried one was made.
		// The records are asked about the folder seen before it was read,
		// the one the move is held to, not whichever stands there by now.
		const why = stays(other, seen);
		if (why !== undefined) return no(why);
		judged = seen;
		return undefined;
	};
	const there = await taken();
	if (there !== undefined) return there;
	const moved = astray();
	if (moved !== undefined) return no(moved);
	// The folder a tree's src lies in is made only now, so it stands
	// empty in the shared trees for no longer than the rename takes.
	const folder = dirname(path);
	const madeFolder = makes(folder);
	// What still stands there is the session's earlier tree, judged its
	// own just now: it makes way whole, and nothing in it is touched.
	let kept: string | undefined;
	if (judged !== undefined && existsSync(path)) {
		const put = putAside(path, room.trees, room.aside, Date.now(), judged);
		if ("refused" in put) {
			if (put.lies !== undefined) {
				return { ...no(put.refused), stranded: put.lies };
			}
			// Another arrival of the same carry may have put the earlier tree
			// aside and the carried one there since that look, so it is what
			// was moved and put back: the place is looked at again before the
			// session is told its work didn't come.
			const since = await taken();
			return since?.did === "fetched" ? since : no(put.refused);
		}
		kept = put.at;
	}
	const stood = standsAs(making);
	// The folder its place lies in is held open as the earlier tree's
	// was (held-folder.ts), for the rename in and for the look after it:
	// a link put at that folder since the last look takes the carried
	// tree nowhere, and one sent astray is removed in the folder it went
	// into, never wherever its place's name leads by then.
	const into = heldFolder(folder);
	const unput = async (error: unknown): Promise<Made> => {
		const gone = madeFolder ? emptied(folder) : undefined;
		const why = `It couldn't be put in place: ${messageOf(error)}`;
		// Another arrival's tree may stand there by now, in the moment the
		// place stood empty: left there, with the earlier one kept.
		const since = await taken();
		if (kept === undefined) return since ?? no(why, gone);
		if (since?.did === "refused") {
			const said = andLeft(since.why, keptAt(kept));
			return { did: "refused", why: said, earlier: kept };
		}
		if (since !== undefined) return { did: "fetched", earlier: kept };
		const left = putBack(kept, path);
		return {
			...no(why, gone, left),
			...(left === undefined ? {} : { earlier: kept }),
		};
	};
	if (into === undefined) {
		return unput(new Error(`${folder} ${NOT_HELD}`));
	}
	try {
		try {
			renameSync(making, join(into.at, basename(path)));
		} catch (error) {
			// The folder is said by its place: its open file's path names a
			// process that is gone by the time anyone reads this.
			return await unput(messageOf(error).replaceAll(into.at, folder));
		}
		const aside = kept === undefined ? undefined : keptAt(kept);
		// Its place is judged once more, and the folder it went into must
		// lie where it did: where either fails, the tree is removed in that
		// folder, where it lies, and said.
		const sent =
			astray() ?? (into.lies() === folder ? undefined : FOLDER_MOVED);
		if (sent !== undefined) {
			return {
				did: "refused",
				why: andLeft(sent, takenOutOf(into, basename(path)), aside),
				...(kept === undefined ? {} : { earlier: kept }),
			};
		}
		return {
			did: "cloned",
			...(settling?.unsure === undefined ? {} : { unsure: settling.unsure }),
			...(kept === undefined ? {} : { earlier: kept }),
			...(stood === undefined ? {} : { stood }),
		};
	} finally {
		into.close();
	}
}

/**
 * Why no tree is made in the arrivals' folder at `making`: it, or the
 * folder it lies in, is no folder of its own, so a link there would
 * send the arrival's writes wherever it leads; or it can't be made.
 * Nothing where it stands ready. Clones left there over a day ago, by
 * arrivals that were killed, are taken out first, so a room's disk
 * isn't filled by them: only arrivals write there.
 */
function unmade(making: string): string | undefined {
	for (const level of [dirname(making), making]) {
		try {
			mkdirSync(level);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				return `The room's folder for arriving trees couldn't be made at ${level}: ${messageOf(error)}`;
			}
		}
		if (!isFolder(level)) {
			return `The room's folder for arriving trees lies past a link at ${level}, which would send what an arrival writes wherever it leads, so no tree is made through it.`;
		}
	}
	try {
		const before = Date.now() - LEFT_AFTER_MS;
		for (const name of readdirSync(making)) {
			const at = cloneMadeAt(name);
			// One the disk won't let go is tried again by the next arrival.
			if (at !== undefined && at < before) letGoOf(join(making, name));
		}
	} catch (error) {
		return `The room's folder for arriving trees at ${making} couldn't be read: ${messageOf(error)}`;
	}
	return undefined;
}

/** Makes `folder` where nothing stands; whether this made it. */
function makes(folder: string): boolean {
	try {
		mkdirSync(folder);
		return true;
	} catch {
		// It stands already, or can't be made, which the rename into it says.
		return false;
	}
}

/**
 * Why what stands at `path` isn't the tree as carried: a git tree of
 * its own with the same origin, on its branch at its head with its
 * changes, as an arrival before left it; nothing where it is. A fenced
 * command on the room can write what stands there, its settings and
 * hooks included, so git reads it with those put aside, and reads
 * nothing of one whose settings name a program that can't be. It is
 * another session's as far as an arrival knows, so nothing in it is
 * written, git's own index included.
 */
async function notAsCarried(
	exec: Exec,
	tree: HandedTree,
	from: string,
	path: string,
	room: Room,
): Promise<Other | undefined> {
	const reading = readOnly(path, room);
	if ("none" in reading) return { why: `${reading.none}, ${NEVER_WRITTEN}` };
	if ("refused" in reading) {
		return {
			why: `${reading.refused} So what stands there isn't read, ${NEVER_WRITTEN}`,
		};
	}
	const git = gitIn(withArgs(exec, reading.args), path);
	if ((await git.said("config", "--get", "remote.origin.url")) !== tree.origin)
		return {
			why: `The tree that stands there has another origin, ${NEVER_WRITTEN}`,
		};
	return (await standsAsCarried(git, tree, from))
		? undefined
		: {
				why: `The tree that stands there isn't as it was carried: it is on another branch or commit, or holds work of its own, ${NEVER_WRITTEN}`,
				behind: true,
			};
}

/** Why what stands at a tree's place isn't the tree as carried. */
interface Other {
	readonly why: string;
	/**
	 * It is a tree of the carried one's origin that only stands
	 * elsewhere than carried, as one its session left there does.
	 */
	readonly behind?: true;
}

/** Why git reads nothing of what is no repository of its own. */
const NO_TREE = "What stands there is no git tree of its own";

/**
 * Git's arguments to only read the tree at `path` in the room's shared
 * trees, its own settings put aside and nothing written, its index
 * included, which git would else write afresh as it looks; or why git
 * reads nothing there: it is no git tree of its own, or its settings
 * name a program that can't be put aside.
 */
function readOnly(
	path: string,
	room: Room,
):
	| { readonly args: readonly string[] }
	| { readonly none: string }
	| { readonly refused: string } {
	const own = join(path, ".git");
	if (!isFolder(own) || existsSync(join(own, "commondir"))) {
		return { none: NO_TREE };
	}
	const aside = ownSettingsAside(path, [`--git-dir=${own}`], {
		written: (named) => within(named, room.trees),
	});
	return "refused" in aside
		? aside
		: { args: [...aside.args, "--no-optional-locks"] };
}

/** `exec` with `first` put before the words of each git it runs. */
function withArgs(exec: Exec, first: readonly string[]): Exec {
	return (command, args) =>
		exec(command, command === "git" ? [...first, ...args] : args);
}

/**
 * `exec` for reading the tree that stands at `path` in the room's
 * shared trees, once an arrival made it or took it as carried: a
 * fenced command can have written its settings since, so each git it
 * runs reads the tree as {@link notAsCarried} does, its own settings
 * aside and nothing written. The settings are read afresh for each
 * git, since one of them may wait on origin for a minute, which is
 * time enough to name a program in them. Where they can't be put
 * aside that git doesn't run, and is answered as failed with why, so
 * that no program a fenced command named starts outside the fence.
 */
export function readingRoomTree(exec: Exec, path: string, room: Room): Exec {
	return (command, args) => {
		if (command !== "git") return exec(command, args);
		const reading = readOnly(path, room);
		if ("args" in reading) return exec(command, [...reading.args, ...args]);
		const stderr = "none" in reading ? `${reading.none}.` : reading.refused;
		return Promise.resolve({ code: 1, stdout: "", stderr });
	};
}

/** Whether `path` is a folder, not a link to one. */
function isFolder(path: string): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch {
		return false;
	}
}

/** A room's store that trees of one origin are made from. */
interface Store {
	/** Its git folder. */
	readonly at: string;
	/** The names it gives the remotes at that origin's address. */
	readonly remotes: readonly string[];
}

/**
 * The room's store as one to make a tree of `origin` from, with the
 * remotes it names at that address; or why it is none: its settings
 * can't be read, none of the remotes they name is at that address, or
 * it keeps only part of its repository, so a tree borrowing it would
 * lack what it left out and fail later in git's own words. Its
 * settings are read as a file.
 */
async function storeOf(
	exec: Exec,
	store: string,
	origin: string,
): Promise<Store | { readonly refused: string }> {
	const no = (why: string) => ({ refused: `${why}, ${ONLY_FROM_STORE}` });
	const listed = await exec("git", [
		"config",
		"--file",
		join(store, "config"),
		"--list",
		"-z",
	]);
	if (listed.code !== 0) {
		return no(
			`The settings of the room's store at ${store} couldn't be read: ${saidOf(listed)}`,
		);
	}
	// Each as git says it: a section's and a key's name in small letters,
	// a remote's name as written, which is the name its view lies under,
	// and a key with no value, which git reads as on, with none.
	const settings = listed.stdout.split("\0").map((said) => {
		const cut = said.indexOf("\n");
		return cut < 0
			? ([said, "true"] as const)
			: ([said.slice(0, cut), said.slice(cut + 1)] as const);
	});
	const remotes = settings.flatMap(([key, value]) => {
		const name = /^remote\.(.+)\.url$/.exec(key)?.[1];
		return name === undefined ? [] : [{ name, url: value }];
	});
	const there = remotes
		.filter(({ url }) => addressOf(url) === addressOf(origin))
		.map(({ name }) => name);
	if (there.length === 0) {
		const named =
			remotes.length === 0
				? ""
				: `, only ${remotes.map(({ name }) => name).join(" and ")}`;
		return no(
			`The room's store at ${store} names no remote at ${origin}${named}`,
		);
	}
	const partial = settings.some(
		([key, value]) =>
			key === "extensions.partialclone" ||
			/^remote\..+\.partialclonefilter$/.test(key) ||
			(/^remote\..+\.promisor$/.test(key) && !SAID_OFF.test(value)),
	);
	if (partial || existsSync(join(store, "shallow"))) {
		return no(
			`The room's store at ${store} keeps only part of its repository, so a tree borrowing it would lack what it left out`,
		);
	}
	return { at: store, remotes: there };
}

/**
 * A remote's address as the machine and path it names, so one
 * repository reads the same however it is reached: with or without a
 * login, over https, ssh or git's own protocol, with or without a last
 * `.git` or slash. Any other address, as a folder's path is, is taken
 * letter for letter.
 */
function addressOf(url: string): string {
	const scp = /^(?:[^@/:]+@)?([^/:@]+):(?!\/)(.+)$/.exec(url);
	const web = /^(?:https?|ssh|git):\/\/(?:[^@/]*@)?([^/]+)\/(.+)$/i.exec(url);
	const [, machine, path] = web ?? scp ?? [];
	if (machine === undefined || path === undefined) return url;
	return `${machine.toLowerCase()}/${path.replace(/\/+$/, "").replace(/\.git$/, "")}`;
}

/**
 * Makes the empty folder at `making` a repository of its own that
 * borrows the store's objects, with `origin` its remote; why not, or
 * nothing.
 */
async function borrowing(
	exec: Exec,
	git: ViewGit,
	making: string,
	store: string,
	origin: string,
): Promise<string | undefined> {
	const made = await exec("git", ["init", "-q", making]);
	if (made.code !== 0) {
		return `git couldn't make a repository at ${making}: ${saidOf(made)}`;
	}
	try {
		const info = join(making, ".git", "objects", "info");
		mkdirSync(info, { recursive: true });
		writeFileSync(join(info, "alternates"), `${join(store, "objects")}\n`);
	} catch (error) {
		return `It couldn't be told to borrow the room's store: ${messageOf(error)}`;
	}
	for (const [key, value] of [...SETTINGS, ["remote.origin.url", origin]]) {
		const set = await git.run("config", key, value);
		if (set.code !== 0) return `git couldn't set its ${key}: ${saidOf(set)}`;
	}
	return undefined;
}

/** A tree that stands as carried, and what it claims less of than its done file said. */
interface Settled {
	readonly unsure?: string;
}

/**
 * Gives the tree what its bundle left out, from the store alone, then
 * its bundle, its branch at its head and its changes; why not, or how
 * it stands once it stands as carried.
 */
async function settled(
	exec: Exec,
	git: ViewGit,
	tree: HandedTree,
	from: string,
	store: Store,
): Promise<string | Settled> {
	for (const need of tree.needs) {
		if (await git.ok("cat-file", "-e", `${need.commit}^{commit}`)) continue;
		return `It needs ${need.commit}${need.on ? ` from ${need.on}` : ""}, which the room's store doesn't hold yet, so arrive again once the store has caught up with origin.`;
	}
	const held = await heldByName(exec, git, tree, store);
	if (typeof held === "string") return held;
	return (
		(await takeBundle(git, tree, from)) ??
		(await standOnBranch(git, tree, from)) ??
		held
	);
}

/**
 * Holds each commit the bundle left out under a name in the tree, which
 * a bundle needs of what it stands on: as the tree's view of origin's
 * branch where the done file names a remote's branch and the store
 * holds the commit under a branch of that name, at the latest of
 * several on one branch; and aside, claiming nothing, otherwise.
 * Answers why not,
 * or which it could only hold aside though the done file named a
 * branch for them.
 */
async function heldByName(
	exec: Exec,
	git: ViewGit,
	tree: HandedTree,
	store: Store,
): Promise<string | Settled> {
	const view = new Map<string, string>();
	const aside: string[] = [];
	const unclaimed: string[] = [];
	for (const need of tree.needs) {
		const branch = need.on === undefined ? undefined : branchOf(need.on);
		const kept =
			branch !== undefined &&
			(await storeHolds(exec, git, store, branch, need.commit));
		if (!kept) {
			aside.push(need.commit);
			if (need.on !== undefined) {
				unclaimed.push(
					`${need.commit}, which its done file says ${need.on} held`,
				);
			}
			continue;
		}
		const ref = `refs/remotes/origin/${branch}`;
		const at = view.get(ref);
		if (at === undefined || (await ancestor(git, at, need.commit))) {
			view.set(ref, need.commit);
		} else if (!(await ancestor(git, need.commit, at))) {
			// Both on the branch, neither before the other: one name holds one.
			aside.push(need.commit);
		}
	}
	const held = [
		...view,
		...aside.map((commit) => [`${NEEDED}${commit}`, commit] as const),
	];
	for (const [ref, commit] of held) {
		const set = await git.run("update-ref", ref, commit);
		if (set.code !== 0) {
			return `git couldn't hold ${commit} as ${ref}: ${saidOf(set)}`;
		}
	}
	return unclaimed.length === 0
		? {}
		: {
				unsure: `The room's store holds under no branch of that name ${unclaimed.join(", nor ")}, so it is held aside as no remote's: a carry onward bundles it, and nothing in the store keeps it.`,
			};
}

/**
 * The branch a remote's branch `on` names, past the remote's own name;
 * nothing where it names no remote. One that ends at its remote's name
 * names a branch of no letters, which no store holds.
 */
function branchOf(on: string): string | undefined {
	const cut = on.indexOf("/");
	return cut <= 0 ? undefined : on.slice(cut + 1);
}

/**
 * Whether the store holds `commit` under a branch named `branch`: its
 * own, as the image it came with left it, or its view of a remote at
 * the tree's origin, which is what a room's fetches move. The store is
 * read for where each stands, and the tree, which borrows its objects,
 * for whether that holds the commit.
 */
async function storeHolds(
	exec: Exec,
	git: ViewGit,
	store: Store,
	branch: string,
	commit: string,
): Promise<boolean> {
	const names = [
		`refs/heads/${branch}`,
		...store.remotes.map((remote) => `refs/remotes/${remote}/${branch}`),
	];
	for (const name of names) {
		const tip = await exec("git", [
			`--git-dir=${store.at}`,
			"rev-parse",
			"--verify",
			"-q",
			`${name}^{commit}`,
		]);
		if (tip.code === 0 && (await ancestor(git, commit, tip.stdout.trim()))) {
			return true;
		}
	}
	return false;
}

/** Whether `commit` is `tip` or a commit before it. */
function ancestor(git: ViewGit, commit: string, tip: string): Promise<boolean> {
	return git.ok("merge-base", "--is-ancestor", commit, tip);
}
