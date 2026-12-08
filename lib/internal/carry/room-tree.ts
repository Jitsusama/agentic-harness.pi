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
 * shares. Nothing is written to the store.
 *
 * It asks origin for nothing. What its bundle left out must already be
 * in the store, and where it isn't the tree is refused, to arrive again
 * once the store has caught up. Each commit the bundle left out is held
 * as the tree's view of the remote branch its done file says held it,
 * so the bundle's commits stand on something the tree holds by name,
 * and a carry onward bundles only the tree's own commits again.
 *
 * The folder is every session's on the room, so the tree is whole or
 * not there: made under a name of its own beside its place, settled on
 * its branch with its changes, and only then renamed in. What already
 * stands at its place is never written into: it is taken where it
 * stands exactly as carried, as arriving again finds it, and refused
 * otherwise.
 */

import {
	existsSync,
	mkdirSync,
	realpathSync,
	renameSync,
	rmdirSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { andLeft, claimed, letGoOf } from "./clone-aside.ts";
import type { HandedTree } from "./handover.ts";
import { messageOf } from "./message.ts";
import { gitIn, saidOf, type ViewGit } from "./origin-view.ts";
import { standOnBranch, standsAsCarried, takeBundle } from "./settle-tree.ts";
import { standSparse } from "./sparse.ts";
import { cloningAt } from "./twin.ts";

/** A room's own folders, as an arrival on it reads them. */
export interface Room {
	/** The trees folder its sessions share. */
	readonly trees: string;
	/** The store of objects its trees borrow: a git folder. */
	readonly store: string;
}

/** How making a tree went, as arriving says it of the tree. */
type Made =
	| { readonly did: "cloned" | "fetched" }
	| { readonly did: "refused"; readonly why: string };

/** Where a commit the bundle left out waits, where no remote branch is named for it. */
const NEEDED = "refs/carry/needed/";

/** What a tree made here is told, so nothing in it prunes or packs by itself. */
const SETTINGS: readonly (readonly [string, string])[] = [
	["gc.auto", "0"],
	["maintenance.auto", "false"],
	["remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"],
];

/**
 * The tree made at `path`, its place as its links lead, from the room's
 * store, or left where it stands there as carried; or why not. `astray`
 * judges its place again once it is made, since a link above it may
 * have moved meanwhile, or another's work come to lie beside it.
 */
export async function roomTree(
	exec: Exec,
	tree: HandedTree,
	from: string,
	path: string,
	room: Room,
	astray: () => string | undefined,
): Promise<Made> {
	if (existsSync(path)) {
		return (await standsHere(gitIn(exec, path), tree, from, path))
			? { did: "fetched" }
			: {
					did: "refused",
					why: "Something already stands there, and in a room's shared trees an arrival only makes a tree, never writes into one.",
				};
	}
	const unheld = await notOf(exec, room.store, tree.origin);
	if (unheld !== undefined) return { did: "refused", why: unheld };
	// The folder a tree's src lies in is made here, and goes again with a
	// tree that is refused; one that stood is left.
	const folder = dirname(path);
	const madeFolder = makes(folder);
	const making = cloningAt(path, Date.now());
	const folderGone = () => (madeFolder ? emptied(folder) : undefined);
	const unclaimed = claimed(making);
	if (unclaimed !== undefined) {
		return { did: "refused", why: andLeft(unclaimed, folderGone()) };
	}
	// From here the clone is this arrival's own, so it goes with a refusal.
	const no = (why: string): Made => ({
		did: "refused",
		why: andLeft(why, letGoOf(making), folderGone()),
	});
	const git = gitIn(exec, making);
	const why =
		(await borrowing(exec, git, making, room.store, tree.origin)) ??
		(tree.sparse === undefined
			? undefined
			: await standSparse(git.run, tree.sparse)) ??
		(await settled(git, tree, from));
	if (why !== undefined) return no(why);
	if (existsSync(path)) return no("Something arrived there while it was made.");
	const moved = astray();
	if (moved !== undefined) return no(moved);
	try {
		renameSync(making, path);
	} catch (error) {
		return no(`It couldn't be put in place: ${messageOf(error)}`);
	}
	return { did: "cloned" };
}

/** Makes `folder` where nothing stands; whether this made it. */
function makes(folder: string): boolean {
	try {
		mkdirSync(folder);
		return true;
	} catch {
		// It stands already, or can't be made, which claiming the tree's
		// own name in it says.
		return false;
	}
}

/**
 * Takes out the folder an arrival made for a tree it then refused,
 * where nothing else came to lie in it; says where it is left where the
 * disk won't let it go.
 */
function emptied(folder: string): string | undefined {
	try {
		rmdirSync(folder);
		return undefined;
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		// Another arrival's clone, or a tree, came to lie in it: theirs now.
		if (code === "ENOTEMPTY" || code === "ENOENT") return undefined;
		return `the folder it made at ${folder} is left empty, since it couldn't be taken out: ${messageOf(error)}`;
	}
}

/**
 * Whether what stands at `path` is the tree as carried: a git tree of
 * its own with the same origin, on its branch at its head with its
 * changes, as an arrival before left it.
 */
async function standsHere(
	git: ViewGit,
	tree: HandedTree,
	from: string,
	path: string,
): Promise<boolean> {
	const top = await git.said("rev-parse", "--show-toplevel");
	if (top === undefined || realpathSync(top) !== realpathSync(path)) {
		return false;
	}
	if ((await git.said("config", "--get", "remote.origin.url")) !== tree.origin)
		return false;
	return standsAsCarried(git, tree, from);
}

/**
 * Why the room's store is no store of `origin`: none of the remotes its
 * settings name is at that address; nothing where one is. Its settings
 * are read as a file, so nothing is asked of the store as a repository.
 */
async function notOf(
	exec: Exec,
	store: string,
	origin: string,
): Promise<string | undefined> {
	const listed = await exec("git", [
		"config",
		"--file",
		join(store, "config"),
		"--get-regexp",
		"^remote\\..*\\.url$",
	]);
	const named = listed.stdout
		.split("\n")
		.map((line) => line.slice(line.indexOf(" ") + 1));
	return named.includes(origin)
		? undefined
		: `The room's store at ${store} names no remote at ${origin}, and a tree in a room's shared trees is only made from its store, so it isn't made.`;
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

/**
 * Gives the tree what its bundle left out, from the store alone, then
 * its bundle, its branch at its head and its changes; why not, or
 * nothing once it stands as carried.
 */
async function settled(
	git: ViewGit,
	tree: HandedTree,
	from: string,
): Promise<string | undefined> {
	for (const need of tree.needs) {
		if (await git.ok("cat-file", "-e", `${need.commit}^{commit}`)) continue;
		return `It needs ${need.commit}${need.on ? ` from ${need.on}` : ""}, which the room's store doesn't hold yet, so arrive again once the store has caught up with origin.`;
	}
	return (
		(await heldByName(git, tree)) ??
		(await takeBundle(git, tree, from)) ??
		(await standOnBranch(git, tree, from))
	);
}

/**
 * Holds each commit the bundle left out under a name in the tree, which
 * a bundle needs of what it stands on: as the tree's view of the remote
 * branch the done file says held it, the latest where several were on
 * one branch, and aside, claiming nothing, where it names none or the
 * branch is held at another already. Answers why not, or nothing.
 */
async function heldByName(
	git: ViewGit,
	tree: HandedTree,
): Promise<string | undefined> {
	const view = new Map<string, string>();
	const aside: string[] = [];
	for (const need of tree.needs) {
		const ref = need.on === undefined ? undefined : `refs/remotes/${need.on}`;
		const at = ref === undefined ? undefined : view.get(ref);
		if (ref === undefined) aside.push(need.commit);
		else if (at === undefined || (await within(git, at, need.commit))) {
			view.set(ref, need.commit);
		} else if (!(await within(git, need.commit, at))) aside.push(need.commit);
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
	return undefined;
}

/** Whether `commit` is `tip` or a commit before it. */
function within(git: ViewGit, commit: string, tip: string): Promise<boolean> {
	return git.ok("merge-base", "--is-ancestor", commit, tip);
}
