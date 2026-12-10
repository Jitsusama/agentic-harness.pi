/**
 * A room's store of a repository's objects, as an arrival that makes a
 * tree from it ([`room-tree.ts`](room-tree.ts)) reads it, and the one
 * thing it asks origin to add there.
 *
 * The store is the room's copy of origin: it names origin's address as
 * a remote, with whatever settings the room reaches that remote by.
 * So a branch the store is behind on is fetched by the store itself,
 * from the remote it names, under its own view of that remote: the
 * address asked is the store's, never one a done file gave, and what
 * one tree needed is there for the next, where a fetch into each
 * tree's own clone would bring the same commits once a tree. Nothing
 * else in the store is written: no branch of its own, whatever its
 * settings map origin's branches onto, no tag, no setting, no name
 * through a pointer to another, and it packs and prunes nothing for
 * the fetch. What a fetch brings is kept as one pack or not at all,
 * so one stopped part-way leaves no commit there without what it is
 * made of; and a commit counts as held only with all it stands on
 * ({@link holdsWhole}), so one left so by anything else is asked for
 * like a missing one.
 *
 * What it costs: an arrival, which runs outside any fence, writes one
 * name in the store every tree on the room borrows, on the word of a
 * done file a fenced command may have written. The name is only ever
 * origin's own branch of that name, as origin has it.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { BOUNDED, saidOf, timed } from "./origin-view.ts";

/** A room's store that trees of one origin are made from. */
export interface Store {
	/** Its git folder. */
	readonly at: string;
	/** The names it gives the remotes at that origin's address. */
	readonly remotes: readonly string[];
}

/** How every refusal of a store ends. */
const ONLY_FROM_STORE =
	"and a tree in a room's shared trees is only made from its store, so it isn't made.";

/** What git reads as a setting said to be off; anything else it reads as on. */
const SAID_OFF = /^(false|no|off|0|)$/i;

/**
 * The room's store as one to make a tree of `origin` from, with the
 * remotes it names at that address; or why it is none: its settings
 * can't be read, none of the remotes they name is at that address, or
 * it keeps only part of its repository, so a tree borrowing it would
 * lack what it left out and fail later in git's own words. Its
 * settings are read as a file.
 */
export async function storeOf(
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
 * Whether the store holds `commit` with every commit, tree and file it
 * stands on: git's own walk after a fetch, which ends at once where a
 * name in the store already holds the commit. One that is there
 * without them checks out, or doesn't, by which of them are missing,
 * and no later arrival would ask origin for it.
 *
 * That walk is against every name the store holds, and on a store of
 * several hundred thousand it ran to gigabytes for one commit. So the
 * few names likeliest to hold the commit are asked first
 * ({@link underNamed}), `branch` being the one its done file names for
 * it, and every name only where none of those holds it. Either way a
 * commit under a name is taken for whole, as it always was.
 */
export async function holdsWhole(
	exec: Exec,
	store: Store,
	commit: string,
	branch?: string,
): Promise<boolean> {
	if (await underNamed(exec, store, commit, branch)) return true;
	const walked = await exec("git", [
		`--git-dir=${store.at}`,
		"rev-list",
		"--objects",
		"--quiet",
		`${commit}^{commit}`,
		"--not",
		"--all",
	]);
	return walked.code === 0;
}

/**
 * Whether `commit` is at or before where one of a few of the store's
 * names stands: the branch it is on, its own branch named `branch`,
 * and its view of that branch under each remote at the tree's origin
 * ({@link standsAt}). A walk of commits alone from those, whatever
 * else the store holds.
 */
async function underNamed(
	exec: Exec,
	store: Store,
	commit: string,
	branch: string | undefined,
): Promise<boolean> {
	const tips = branch === undefined ? [] : await standsAt(exec, store, branch);
	// Git passes over only what follows `--ignore-missing`: a store on a
	// branch with no commit yet is passed over, and a commit the store
	// lacks, named ahead of it, still fails the walk.
	const beyond = await exec("git", [
		`--git-dir=${store.at}`,
		"rev-list",
		"-n",
		"1",
		`${commit}^{commit}`,
		"--not",
		"--ignore-missing",
		"HEAD",
		...tips,
	]);
	// It says the commit where none of them holds it, and nothing where
	// one does.
	return beyond.code === 0 && beyond.stdout.trim() === "";
}

/** A letter no ref's name holds, which for-each-ref reads as a pattern's. */
const PATTERN = /[*?[\\]/;

/**
 * The commits the store's names for `branch` stand at: its own branch
 * of that name and its view of it under each remote at the tree's
 * origin, each read as a ref and nothing else.
 *
 * A name handed to git as a revision is read in other ways where no
 * ref has it: as what `git describe` prints, `x-1-g<commit>` names
 * that commit itself, and git takes it for a branch's name. A done
 * file may be one a fenced command wrote, so by such a name a store
 * would hold a commit under a branch it never had. So the store lists
 * its refs, and only one whose name is exactly the one asked counts:
 * for-each-ref takes each word as a pattern, which matches what lies
 * under it too, so a name that reads as one, or ends at a slash, is
 * asked of nothing.
 */
export async function standsAt(
	exec: Exec,
	store: Store,
	branch: string,
): Promise<readonly string[]> {
	const names = [
		`refs/heads/${branch}`,
		...store.remotes.map((remote) => `refs/remotes/${remote}/${branch}`),
	].filter((name) => !PATTERN.test(name) && !name.endsWith("/"));
	if (names.length === 0) return [];
	const listed = await exec("git", [
		`--git-dir=${store.at}`,
		"for-each-ref",
		"--format=%(objectname) %(refname)",
		...names,
	]);
	if (listed.code !== 0) return [];
	return listed.stdout.split("\n").flatMap((line) => {
		const [at, name] = line.split(" ");
		return at !== undefined && name !== undefined && names.includes(name)
			? [at]
			: [];
	});
}

/** Why origin isn't asked: the time the tree had to reach it is spent. */
const OUT_OF_TIME =
	"the time its tree had to reach origin ran out before it was asked";

/** How asking origin went: why it failed, or the name it was fetched under and how long it took. */
export type Asked =
	| { readonly failed: string }
	| { readonly as: string; readonly seconds: number };

/**
 * Has the store fetch origin's `branch`, from the first remote it names
 * at the tree's origin and under its view of that remote, stopped once
 * the `left` seconds its tree has pass. `branch` is one git takes as a
 * branch's name ({@link branchNamed}).
 */
export async function askedOfOrigin(
	exec: Exec,
	store: Store,
	branch: string,
	left: () => number,
): Promise<Asked> {
	const [remote] = store.remotes;
	if (remote === undefined)
		return { failed: "its store names no remote there" };
	const seconds = left();
	if (seconds <= 0) return { failed: OUT_OF_TIME };
	const as = `refs/remotes/${remote}/${branch}`;
	// A store made by a plain clone keeps its remote's HEAD as a pointer
	// to its view of the trunk: a fetch into that name moves the trunk's.
	const points = await exec("git", [
		`--git-dir=${store.at}`,
		"symbolic-ref",
		"-q",
		as,
	]);
	if (points.code === 0) {
		return {
			failed: `it keeps ${as} as a pointer to another name, which a fetch would write through`,
		};
	}
	const began = Date.now();
	const fetched = await timed(seconds, () =>
		exec("git", [
			`--git-dir=${store.at}`,
			// The store packs and prunes on its room's word, not an arrival's.
			"-c",
			"gc.auto=0",
			"-c",
			"maintenance.auto=false",
			// Kept as a pack however few it brings, which is there whole or
			// not at all: unpacked one by one, a commit lands before its trees.
			"-c",
			"fetch.unpackLimit=1",
			...BOUNDED,
			"fetch",
			"-q",
			"--no-tags",
			"--no-write-fetch-head",
			// Else git also moves whatever the store's own settings map the
			// branch onto, as a mirror's own branch of that name.
			"--refmap=",
			// Past `--`, so a remote's name is never read as a flag.
			"--",
			remote,
			`+refs/heads/${branch}:${as}`,
		]),
	);
	return fetched.code === 0
		? { as, seconds: Math.ceil((Date.now() - began) / 1000) }
		: { failed: saidOf(fetched).replace(/\.$/, "") };
}

/**
 * Whether git takes `branch` as a branch's name: a done file is one a
 * fenced command may have written, and what it names is put in what
 * the store is asked to fetch.
 */
export async function branchNamed(
	exec: Exec,
	branch: string,
): Promise<boolean> {
	const checked = await exec("git", [
		"check-ref-format",
		`refs/heads/${branch}`,
	]);
	return checked.code === 0;
}
