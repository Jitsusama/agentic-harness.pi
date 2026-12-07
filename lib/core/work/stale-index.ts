/**
 * Whether a tree's index would commit changes to files its sparse
 * checkout doesn't hold.
 *
 * A sparse tree's index names every file of the repository, and a
 * commit records the index. On 7 December a seat started a branch with
 * `git switch -c NEW refs/remotes/origin/main` in a tree whose git
 * store other seats fetch into. Git reads a start point twice, once
 * for the files and the index and once more, by its name, for the
 * branch; a fetch moved the ref in between, so the index stood at the
 * older main and the branch at the newer, and the seat's first commit
 * undid 151 files of main that its tree never held, with no conflict
 * to say so.
 *
 * `work branch` now starts a branch from the commit it read once
 * (author.ts). This is the net under it, for a tree whose branch was
 * made some other way: no edit in a sparse tree changes a file the
 * tree doesn't hold, so an index that does is behind its branch, and
 * `work record` refuses to commit it. A merge, a pick, a revert or a
 * rebase under way brings in such files of its own and is let by. It
 * is a net and no proof: where main moved only inside the tree's cone,
 * or only added files outside it, nothing here shows.
 */

import { count } from "../../ui/count.ts";
import { displayPath } from "../../ui/path.ts";
import { EXIT_ABORTED, type Exec } from "../exec/index.ts";

/** What stands while a commit that brings in files of its own is under way. */
const UNDER_WAY = [
	"MERGE_HEAD",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"REBASE_HEAD",
];

/** The most paths one `ls-files` is asked about. */
const AT_ONCE = 200;

/** The most files the refusal names; the rest it counts. */
const MOST_NAMED = 5;

/**
 * Why the index of the tree at `treePath` isn't committed as it
 * stands, or nothing: it changes files the sparse checkout skips, with
 * no merge, pick, revert or rebase under way. Nothing, too, where git
 * can't hold the index against HEAD, as before a first commit, which
 * is the commit's own to say. A stopped git throws.
 */
export async function indexBehind(
	exec: Exec,
	treePath: string,
): Promise<string | undefined> {
	const git = async (...args: string[]) => {
		const result = await exec("git", ["-C", treePath, ...args]);
		if (result.code === EXIT_ABORTED) {
			throw new Error(
				`Stopped while reading what ${displayPath(treePath)} would commit; nothing was committed.`,
			);
		}
		return result;
	};
	const differs = await git("diff", "--cached", "--name-only", "-z", "HEAD");
	if (differs.code !== 0) return undefined;
	const staged = differs.stdout.split("\0").filter((path) => path !== "");
	const unheld: string[] = [];
	for (let at = 0; at < staged.length; at += AT_ONCE) {
		// NUL-separated and literal, so a name git would quote, or one
		// with a pathspec's magic in it, reads as itself. `S` marks a
		// file the sparse checkout skips.
		const listed = await git(
			"--literal-pathspecs",
			"ls-files",
			"-t",
			"-z",
			"--",
			...staged.slice(at, at + AT_ONCE),
		);
		if (listed.code !== 0) continue;
		for (const entry of listed.stdout.split("\0")) {
			if (entry.startsWith("S ")) unheld.push(entry.slice(2));
		}
	}
	if (unheld.length === 0) return undefined;
	for (const ref of UNDER_WAY) {
		const stands = await git("rev-parse", "--verify", "--quiet", ref);
		if (stands.code === 0) return undefined;
	}
	const more = unheld.length - MOST_NAMED;
	const named =
		more > 0
			? `${unheld.slice(0, MOST_NAMED).join(", ")} and ${more} more`
			: unheld.join(", ");
	return `The index of ${displayPath(treePath)} changes ${count(unheld.length, "file")} this sparse tree doesn't hold (${named}), which no edit here made: its index stands behind its branch, as when the branch was started from a ref a fetch moved meanwhile. Nothing was committed, since the commit would undo what the branch has there. Copy your own changed files aside, run \`git reset --hard HEAD\` in the tree, put them back and record again.`;
}
