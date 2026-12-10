/**
 * The store a machine makes its trees from, as one a bundle asks.
 *
 * A bundle made for a machine whose trees come from a store of its
 * own is told the leaving machine's store ({@link bundleTree} in
 * carry.ts). This is that store as something to ask: which of its
 * branches to ask about, for a tree that views a remote's branches
 * and for one that views none, and a reading git didn't finish said
 * as that, never as a store with nothing to say.
 */

import { join } from "node:path";
import type { Exec } from "../exec/index.ts";

/** A store whose branches can say which of them holds a commit. */
export interface Asked {
	/** The store's folder. */
	readonly store: string;
	/**
	 * Its own branch of each name the tree views, its view of any
	 * remote's, and so for the branch it is on.
	 */
	readonly refs: readonly string[];
	/** The branch the store itself is on, where it is on one. */
	readonly trunk?: string;
}

/**
 * A reading git didn't finish: what it was of, and what git said.
 * It is no reading of nothing: taken for one, a tree that views no
 * remote's branch goes as the whole of what its store holds.
 */
export interface Unread {
	readonly unread: string;
	readonly why: string;
}

/** The one remote a tree arriving is given, so the one a need is fetched from. */
export const ORIGIN = "origin";

/** What a git that didn't answer said, or how it ended where it said nothing. */
export const whyNot = (
	said: { readonly code: number; readonly stderr: string },
	unsaid = "",
): string =>
	said.stderr.trim() || (said.code === 0 ? unsaid : `git exited ${said.code}`);

/** A reading of `unread` that the git which said `said` didn't finish. */
export const unreadOf = (
	unread: string,
	said: { readonly code: number; readonly stderr: string },
): Unread => ({ unread, why: whyNot(said) });

/**
 * Whether a git asked for one thing answered: with it, or, ending 1
 * and saying nothing, that there is none. A git that never started
 * ends 1 as well, but with why it didn't.
 */
const answered = (said: {
	readonly code: number;
	readonly stdout: string;
	readonly stderr: string;
}): boolean =>
	said.code === 0 ||
	(said.code === 1 && `${said.stdout}${said.stderr}`.trim() === "");

/**
 * A remote's name whose view of a branch is not one remote's alone:
 * with a slash it reads as another branch's, and git reads the rest
 * as a pattern.
 */
const NO_ONE_REMOTE = /[/*?[\\]/;

/**
 * The store at `store` as one to ask which of its branches holds a
 * commit: its own branch of each name in `viewed`, its view of any
 * remote's, and so for the branch it is on.
 */
export async function askedOf(
	exec: Exec,
	store: string,
	viewed: readonly string[],
): Promise<Asked> {
	// A store on no branch says none, so none is added. Its whole name
	// is asked: git shortens one only as far as it stays one thing's, and
	// a tag of the branch's name would leave `heads/` before it.
	const on = await exec("git", [
		`--git-dir=${store}`,
		"symbolic-ref",
		"-q",
		"HEAD",
	]);
	const trunk = /^refs\/heads\/(.+)$/.exec(on.stdout.trim())?.[1];
	const branches = trunk === undefined ? viewed : [...viewed, trunk];
	const refs = [
		...new Set(
			branches.flatMap((branch) => [
				`refs/heads/${branch}`,
				`refs/remotes/*/${branch}`,
			]),
		),
	];
	return { store, refs, ...(trunk === undefined ? {} : { trunk }) };
}

/**
 * The store at `store` as one to ask what a tree that views no
 * remote's branch may leave out: the branch the store is on, and its
 * view of that branch on each remote it names at the very address the
 * tree at `treePath` names as its origin.
 *
 * Such a tree is made borrowing the store's objects, with nothing
 * fetched into it, so `--remotes` names nothing in it and a bundle
 * leaving that out is the whole of its history: every commit the
 * store holds, for a tree with one commit of its own or none. So its
 * bundle leaves out what the store's branch holds, and the store is
 * asked which of these holds what that leaves it needing. What only
 * another branch of the store's holds, or its view of a remote at
 * another address, is bundled with the tree's own: left out, it would
 * be needed under no branch of origin's, and a machine lacking it
 * could not fetch it and would refuse the tree where it arrives,
 * after it has left.
 *
 * That takes the store's own branch for origin's, as it is taken for
 * any tree. An address written another way than the tree writes it is
 * passed over, as is a remote whose name holds a slash, whose view
 * reads as another branch's: each costs a larger bundle and never a
 * need the arriving side won't count. So is a remote whose name git
 * would read as a pattern, which could match the view of a remote at
 * another address. A store that says it is on no branch, or on none
 * the tree can read, leaves the tree bundled whole as before, and a
 * tree that says it names no origin leaves out the store's own branch
 * alone. A reading git didn't finish, of the store or of the tree's
 * origin, is answered as unread: so a tree that views no remote is
 * never sent whole, nor past the store's own branch, for a git that
 * failed. A failed reading may still widen the bundle of a tree that
 * views a remote, which goes by its views.
 */
export async function storeTrunk(
	exec: Exec,
	store: string,
	treePath: string,
): Promise<Asked | Unread> {
	const on = await exec("git", [
		`--git-dir=${store}`,
		"symbolic-ref",
		"-q",
		"HEAD",
	]);
	// On no branch, git ends 1 and says nothing; any other end is no answer.
	if (!answered(on)) {
		return unreadOf(`which branch the store at ${store} is on`, on);
	}
	const trunk = /^refs\/heads\/(.+)$/.exec(on.stdout.trim())?.[1];
	if (trunk === undefined) return { store, refs: [] };
	const named = await exec("git", [
		"-C",
		treePath,
		"config",
		"--get",
		`remote.${ORIGIN}.url`,
	]);
	// With no origin named, git ends 1 and says nothing, as above.
	if (!answered(named)) return unreadOf("where its tree's origin is", named);
	const origin = named.stdout.trim();
	const own = { store, refs: [`refs/heads/${trunk}`], trunk };
	if (origin === "") return own;
	// The file alone is read, as the arriving side reads it, so nothing
	// it includes is; and the store is named, so git looks for no
	// repository where this process sits.
	const listed = await exec("git", [
		`--git-dir=${store}`,
		"config",
		"--file",
		join(store, "config"),
		"--list",
		"-z",
	]);
	if (listed.code !== 0) {
		return unreadOf(`which remotes the store at ${store} names`, listed);
	}
	const remotes = listed.stdout.split("\0").flatMap((said) => {
		const cut = said.indexOf("\n");
		const name = /^remote\.(.+)\.url$/.exec(said.slice(0, cut))?.[1];
		const at = said.slice(cut + 1);
		return name !== undefined && !NO_ONE_REMOTE.test(name) && at === origin
			? [name]
			: [];
	});
	return {
		...own,
		refs: [
			...own.refs,
			...remotes.map((remote) => `refs/remotes/${remote}/${trunk}`),
		],
	};
}
