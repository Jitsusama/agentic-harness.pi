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
 * shares. Making a tree writes nothing in the store, so nothing there
 * keeps what the tree stands on, as nothing does for the trees the
 * room seats.
 *
 * What its bundle left out must be in the store, with all it stands
 * on. Where a commit isn't, the store is asked to fetch the branch of
 * origin its done file names for it, once
 * ([`room-store.ts`](room-store.ts)), which is all an arrival writes
 * there; and where that brings no such commit the tree is refused, to
 * arrive again once the store has caught up. A commit the
 * bundle left out is held as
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
import { count } from "../../ui/count.ts";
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
import { COMMIT, type HandedTree } from "./handover.ts";
import { heldFolder, NOT_HELD, saidOfHeld } from "./held-folder.ts";
import { messageOf } from "./message.ts";
import { gitIn, saidOf, type ViewGit } from "./origin-view.ts";
import {
	type Asked,
	askedOfOrigin,
	branchNamed,
	holdsWhole,
	type Store,
	storeOf,
} from "./room-store.ts";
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
			/** What its store fetched from origin for it, and how long each took. */
			readonly asked?: string;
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

/** How a refusal ends that the store catching up with origin would mend. */
const ONCE_CAUGHT_UP =
	"so arrive again once the store has caught up with origin.";

/** How long a clone may lie in the arrivals' folder before it counts as left. */
const LEFT_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * The tree made at `path`, its place as its links lead, from the room's
 * store, or left where it stands there as carried; or why not. `left`
 * says the seconds the tree still has to reach origin in, for a commit
 * the store lacks. `astray`
 * judges its place again once it is made, since a link above it may
 * have moved meanwhile, or another's work come to lie beside it.
 * `notOwn` says why a tree standing there behind the carried one isn't
 * the arriving session's own to put aside, or nothing where it is; left
 * out, as for trees no session held, none is put aside. It is handed
 * the folder that was looked at there before the tree was read, which
 * is the one the move is held to, where one was, and whether the
 * carried tree builds on the one that stands there: on its branch,
 * at a commit the carried head has behind it.
 */
export async function roomTree(
	exec: Exec,
	tree: HandedTree,
	from: string,
	path: string,
	room: Room,
	left: () => number,
	astray: () => string | undefined,
	notOwn?: (seen: string | undefined, builtOn: boolean) => string | undefined,
): Promise<Made> {
	const standing = () => notAsCarried(exec, tree, from, path, room);
	// Why what stands there stays; nothing where it is put aside.
	const stays = (
		other: Other,
		builtOn: boolean,
		seen?: string,
	): string | undefined => {
		if (other.behind !== true || notOwn === undefined) return other.why;
		const why = notOwn(seen, builtOn);
		return why === undefined ? undefined : `${other.why} ${NOT_ASIDE}: ${why}.`;
	};
	const returns = existsSync(path);
	if (returns) {
		const other = await standing();
		if (other === undefined) return { did: "fetched" };
		// Whether the carried tree builds on it is only known once that
		// tree's commits are here, so this first look takes its word for
		// it and the look after the clone is made asks git.
		const why =
			stays(other, other.at !== undefined) ?? asideUnready(room.aside);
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
		(await settled(exec, git, tree, from, store, left));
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
		const builtOn =
			other.at !== undefined && (await ancestor(git, other.at, tree.head));
		const why = stays(other, builtOn, seen);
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
			return await unput(saidOfHeld(into, folder, error));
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
			...(settling?.asked === undefined ? {} : { asked: settling.asked }),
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
	const own = join(path, ".git");
	if (!isFolder(own) || existsSync(join(own, "commondir"))) {
		return {
			why: `What stands there is no git tree of its own, ${NEVER_WRITTEN}`,
		};
	}
	const aside = ownSettingsAside(path, [`--git-dir=${own}`], {
		written: (named) => within(named, room.trees),
	});
	if ("refused" in aside) {
		return {
			why: `${aside.refused} So what stands there isn't read, ${NEVER_WRITTEN}`,
		};
	}
	// Read only: git would else write its index afresh as it looks.
	const reading = [...aside.args, "--no-optional-locks"];
	const git = gitIn(
		(command, args) =>
			exec(command, command === "git" ? [...reading, ...args] : args),
		path,
	);
	if ((await git.said("config", "--get", "remote.origin.url")) !== tree.origin)
		return {
			why: `The tree that stands there has another origin, ${NEVER_WRITTEN}`,
		};
	if (await standsAsCarried(git, tree, from)) return undefined;
	const on = await git.said("symbolic-ref", "-q", "--short", "HEAD");
	const head = on === tree.branch ? await git.said("rev-parse", "HEAD") : "";
	const at =
		head !== undefined && head !== tree.head && COMMIT.test(head)
			? { at: head }
			: {};
	return {
		why: `The tree that stands there isn't as it was carried: it is on another branch or commit, or holds work of its own, ${NEVER_WRITTEN}`,
		behind: true,
		...at,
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
	/**
	 * The commit it stands at, where it is on the carried tree's branch
	 * at another commit than the carried one: what the carried tree may
	 * build on. A fenced command can write the tree, so it is a word to
	 * be checked against the carried commits, never one git is run on
	 * in the tree itself.
	 */
	readonly at?: string;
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

/** How a done file names a branch of origin's: a tree arriving is given that remote alone. */
const OF_ORIGIN = "origin/";

/** A tree that stands as carried, and what it claims less of than its done file said. */
interface Settled {
	readonly unsure?: string;
	/** What its store fetched from origin for it, where it asked. */
	readonly asked?: string;
}

/**
 * Gives the tree what its bundle left out, from the store, then its
 * bundle, its branch at its head and its changes; why not, or how it
 * stands once it stands as carried. A commit the store lacks, or holds
 * without all it stands on, is asked of origin through the store, each
 * branch of origin its done file names once, within the `left` seconds
 * the tree has. A commit it names on another remote is asked of none:
 * a done file names one only where origin held none of the commit.
 */
async function settled(
	exec: Exec,
	git: ViewGit,
	tree: HandedTree,
	from: string,
	store: Store,
	left: () => number,
): Promise<string | Settled> {
	const has = ({ commit, on }: HandedTree["needs"][number]) =>
		holdsWhole(exec, store, commit, on === undefined ? on : branchOf(on));
	const asked = new Map<string, Asked>();
	const fetched: string[] = [];
	for (const need of tree.needs) {
		if (await has(need)) continue;
		const inPart = await git.ok("cat-file", "-e", `${need.commit}^{commit}`);
		const lacks = `It needs ${need.commit}${need.on ? ` from ${need.on}` : ""}, which the room's store ${inPart ? "holds without all it stands on" : "doesn't hold yet"}`;
		const branch = need.on?.startsWith(OF_ORIGIN)
			? need.on.slice(OF_ORIGIN.length)
			: undefined;
		if (branch === undefined || !(await branchNamed(exec, branch))) {
			return `${lacks}, and its done file names no branch of origin to ask for it, ${ONCE_CAUGHT_UP}`;
		}
		// What its one fetch said stands for each commit of the branch.
		const before = asked.get(branch);
		const went = before ?? (await askedOfOrigin(exec, store, branch, left));
		asked.set(branch, went);
		if (before === undefined && "as" in went) {
			fetched.push(
				`Its store fetched ${branch} from origin as ${went.as} in ${count(went.seconds, "second")}, for ${need.commit}.`,
			);
		}
		// Read again whatever the fetch said: another arrival's may have
		// brought it while this one's failed.
		if (await has(need)) continue;
		return "as" in went
			? `${lacks}, and origin's ${branch} doesn't hold it either, so it can't be made here until it does.`
			: `${lacks}, and its store couldn't fetch ${branch} from origin: ${went.failed}, ${ONCE_CAUGHT_UP}`;
	}
	const held = await heldByName(exec, git, tree, store);
	if (typeof held === "string") return held;
	return (
		(await takeBundle(git, tree, from)) ??
		(await standOnBranch(git, tree, from)) ?? {
			...held,
			...(fetched.length === 0 ? {} : { asked: fetched.join(" ") }),
		}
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
