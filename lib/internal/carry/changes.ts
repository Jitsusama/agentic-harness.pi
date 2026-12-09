/**
 * A tree's uncommitted changes as a patch, so work taken over on another
 * machine loses nothing that was never committed.
 *
 * `work carry` leaves such files behind and names them, which suits a
 * machine leaving for good whose person records them first. A takeover
 * moves a session mid-work instead, so its changes go too: every one,
 * untracked files included and ignored ones left out, as git sees them.
 *
 * The tree's own index and files are never touched. A copy of its index
 * takes `git add -A` (a copy rather than a fresh one, so git hashes only
 * what changed, and one kept at the index's own time, so git reads it
 * as it would the tree's: {@link copyIndex}), and git writes the diff of that copy against HEAD
 * straight to a file, binary changes and all, since a string would mangle
 * a file that isn't UTF-8. The file is written in the folder's
 * `.writing` and renamed into place, so it is there whole or not at all.
 *
 * The add is told `--sparse`. In a tree standing in a sparse checkout,
 * as World's do, git's add otherwise passes over an edit to a tracked
 * file the checkout leaves out and ends well, and refuses a file never
 * added there: the patch lacked the edit, the tree was said carried,
 * and letting it go deleted the file (run on git 2.56.1, 9 December,
 * in cones, cones in a sparse index and patterns that are no cones).
 *
 * Before the add, git looks once more at each file its index says to
 * assume unchanged (`update-index --really-refresh`, on the copy): an
 * edit to one shows in no status and goes with no add otherwise (run
 * on git 2.56.1). A submodule is not looked into for it, and neither a
 * conflict left in the index nor a file that changed stops it. It is
 * told to read no file ahead in threads (`core.preloadIndex`): from
 * about a thousand entries git does, and that reading marks each
 * assumed file as read, so the look passed every one over and the
 * edit went with no carry (run on git 2.56.1, 9 December: a tree of
 * 900 files carried it, one of 1,100 did not; council 000086 on
 * #3120). Its cost: the look reads each file's stat on one thread,
 * which a repository of millions of files in no sparse checkout
 * feels as seconds. It is told to ask no monitor either
 * (`core.fsmonitor`): in such a tree the person's own git marks an
 * assumed file as one its monitor vouches for, its edit and all, and
 * the look, its threads off, then passed it over (run on git 2.56.1,
 * 9 December: with the same monitor a tree of 20 files carried the
 * edit, one of 1,200 did not; council 000088 on #3120). Its cost is
 * the same stat of each entry, which a monitor would have spared.
 * Not held: a file so marked and then removed stays marked, so its
 * removal goes with no carry, as before.
 *
 * One file git still passes over, told or not: a file that stands
 * though its index entry says to skip it, where no sparse checkout
 * has git look for it: a person marked it by hand in a tree that is
 * not sparse, or git is told to expect files outside the patterns
 * (`sparse.expectFilesOutsideOfPatterns`), as the tree's settings can
 * say and as a carry on a cloud room says itself for a tree whose
 * sparse index keeps folders closed. {@link passedOver} names one,
 * for a tree holding it to be kept where it is.
 */

import { randomBytes } from "node:crypto";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	statSync,
	utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { isGone } from "../files/errno.ts";
import { tidyTree } from "../files/remove-tree.ts";
import { stands } from "../sandbox/index-gitlinks.ts";
import { WRITING } from "../write-whole.ts";
import { messageOf } from "./message.ts";

/** What patching a tree's changes did. */
export type Patched =
	| { readonly kind: "clean" }
	| { readonly kind: "patched"; readonly patch: string }
	| { readonly kind: "refused"; readonly reason: string };

/**
 * Writes the uncommitted changes of the tree at `treePath` into `into`
 * as `<name>.patch`, or nothing when it is clean.
 */
export async function patchChanges(
	exec: Exec,
	treePath: string,
	into: string,
	name: string,
): Promise<Patched> {
	const scratch = mkdtempSync(join(tmpdir(), "pi-carry-index-"));
	// Named by chance rather than by pid: a host runs every conversation
	// in one process, and two taking over at once must not share a file.
	const staged = join(
		into,
		WRITING,
		`${name}.patch.${randomBytes(4).toString("hex")}`,
	);
	try {
		const index = join(scratch, "index");
		const uncopied = await copyIndex(exec, treePath, index);
		if (uncopied !== undefined) return uncopied;
		// The work tree is said, so that no setting of the tree's names
		// another folder for the look and the add to read (own-top.ts):
		// one written since the carry looked would have its files hashed.
		const git = (args: readonly string[]) =>
			exec("env", [
				`GIT_INDEX_FILE=${index}`,
				"git",
				"-C",
				treePath,
				`--work-tree=${treePath}`,
				...args,
			]);
		const looked = await git([
			"-c",
			"core.preloadIndex=false",
			"-c",
			"core.fsmonitor=false",
			"update-index",
			"-q",
			"--unmerged",
			"--ignore-submodules",
			"--really-refresh",
		]);
		if (looked.code !== 0) return refused("take its changes", looked.stderr);
		const added = await git(["add", "-A", "--sparse"]);
		if (added.code !== 0) return refused("take its changes", added.stderr);
		mkdirSync(join(into, WRITING), { recursive: true });
		const diffed = await git([
			"diff",
			"--cached",
			"--binary",
			"--no-color",
			"--no-ext-diff",
			`--output=${staged}`,
			"HEAD",
		]);
		if (diffed.code !== 0) return refused("write its changes", diffed.stderr);
		if (statSync(staged).size === 0) return { kind: "clean" };
		const patch = `${name}.patch`;
		renameSync(staged, join(into, patch));
		return { kind: "patched", patch };
	} finally {
		tidyTree(scratch);
		rmSync(staged, { force: true });
	}
}

/**
 * Why the tree at `treePath` holds more than a patch of its changes
 * says: a path that stands there though git is told to pass over it,
 * its index entry saying to skip it (`S` or `s` in the listing), so
 * nothing written to it shows in a status or goes with an add.
 * Nothing where no such path stands. A folder a sparse index keeps
 * closed is one entry, never opened here.
 *
 * What it gives: letting such a tree go deletes that file with
 * whatever was written to it, which no carry took. A path that can't
 * be looked at, or whose name reached here as no text, counts as
 * standing: it may. Its cost: a file marked so and never edited keeps
 * its tree too, since nothing here reads whether it changed.
 *
 * No listing is asked for where git itself looks ({@link looksItself}).
 * Elsewhere the whole index is listed, and one longer than a command
 * may say keeps its tree, saying so: a repository of millions of files
 * in no sparse checkout, or in one told to expect files outside its
 * patterns.
 */
export async function passedOver(
	exec: Exec,
	treePath: string,
): Promise<string | undefined> {
	if (await looksItself(exec, treePath)) return undefined;
	const listed = await exec("git", [
		"-C",
		treePath,
		"ls-files",
		"-v",
		"--sparse",
		"-z",
	]);
	if (listed.code !== 0) {
		return `git couldn't list what it passes over: ${listed.stderr.trim()}`;
	}
	const held = listed.stdout
		.split("\0")
		.filter((entry) => /^[Ss] /u.test(entry))
		.map((entry) => entry.slice(2).replace(/\/$/u, ""))
		.find((path) => path.includes(NO_TEXT) || stands(join(treePath, path)));
	if (held === undefined) return undefined;
	const named = held.includes(NO_TEXT) ? "a path whose name isn't text" : held;
	return `It holds ${named}, which git is told to pass over, so nothing written there went with the carry. Take what it holds by hand or remove it, and the tree can go.`;
}

/** What stands in a name for bytes that were no text. */
const NO_TEXT = "\uFFFD";

/** The first git that looks for a file it is told to skip: 2.36. */
const LOOKS_FROM = [2, 36] as const;

/**
 * Whether git itself looks at each file the tree's index says to skip
 * and takes one that stands, so its add passes over none: in a sparse
 * checkout (`core.sparseCheckout`), unless told to expect files
 * outside the patterns, from git 2.36 (by its release notes; run on
 * 2.56.1 alone). Read through the same git as the add, so what a room
 * tells that git is read here too. A git that doesn't say, its
 * version or either setting, is taken not to look. Each setting is
 * asked with what to say where nothing sets it (`--default false`),
 * so only a git that ended well has answered: one that couldn't be
 * started ends 1 here (lib/core/exec/spawn.ts), as a git asked for a
 * setting nothing sets does without that word, and was read as "not
 * set", skipping the listing.
 *
 * What it gives: a sparse checkout of a large repository lists nearly
 * every file as skipped, and World's listing ran to 284,626,480
 * characters on a cloud room, past the 134,217,728 one command may
 * say, so every such tree was kept at every settle.
 */
async function looksItself(exec: Exec, treePath: string): Promise<boolean> {
	const git = (...args: string[]) => exec("git", ["-C", treePath, ...args]);
	const set = async (name: string) => {
		const said = await git(
			"config",
			"--type=bool",
			"--default",
			"false",
			"--get",
			name,
		);
		return said.code === 0 ? said.stdout.trim() === "true" : undefined;
	};
	if ((await set("core.sparseCheckout")) !== true) return false;
	if ((await set("sparse.expectFilesOutsideOfPatterns")) !== false) {
		return false;
	}
	const said = /^git version (\d+)\.(\d+)/u.exec((await git("version")).stdout);
	if (said === null) return false;
	const [major, minor] = [Number(said[1]), Number(said[2])];
	return (
		major > LOOKS_FROM[0] || (major === LOOKS_FROM[0] && minor >= LOOKS_FROM[1])
	);
}

/**
 * Copies the tree's index to `to`, so adding to the copy hashes only what
 * changed, answering a refusal where it couldn't; a tree with no index
 * yet leaves nothing, which git starts from, hashing every file.
 *
 * The copy is given the index's own time of last change, to the whole
 * second below it and read before the copy is made. Git reads again
 * each file whose entry is no older than its index, which is all that
 * tells an edit keeping a file's size and second. On a copy stamped
 * when it was made every entry looked older, so an edit of the same
 * length, made in the second its file was last added, went with no
 * carry, and letting the tree go, which copies the same way, deleted
 * it (run on git 2.56.1, 9 December; council 000091 on #3120). Its
 * cost: git reads the files last added in the index's last second,
 * as the tree's own git does.
 *
 * An index that is there and can't be copied, or one git can't name,
 * refuses. What it gives: with no copy git starts from nothing and
 * ends well, and in a sparse checkout that index holds only the files
 * that stand, so the patch said every file the checkout leaves out
 * was removed, which an arrival applies. Its cost: a carry refused
 * where its scratch folder has no room for the index.
 */
async function copyIndex(
	exec: Exec,
	treePath: string,
	to: string,
): Promise<Patched | undefined> {
	const said = await exec("git", [
		"-C",
		treePath,
		"rev-parse",
		"--git-path",
		"index",
	]);
	if (said.code !== 0) return refused("copy its index", said.stderr);
	const from = resolve(treePath, said.stdout.trim());
	try {
		// Before the copy: an index written between the two is then read
		// as older than it is, which only has git read more files.
		const written = Math.floor(statSync(from).mtimeMs / 1000);
		copyFileSync(from, to);
		utimesSync(to, written, written);
	} catch (error) {
		// No index yet: git builds the copy from nothing, hashing every file.
		if (isGone(error)) return undefined;
		return refused("copy its index", messageOf(error));
	}
	return undefined;
}

function refused(what: string, stderr: string): Patched {
	return { kind: "refused", reason: `git couldn't ${what}: ${stderr.trim()}` };
}
