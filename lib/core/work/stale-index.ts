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
 * tree doesn't hold, so an index that does is most likely behind its
 * branch, and `work record` refuses before it stages anything, which
 * leaves the tree's own edits apart from what the index is behind by.
 * A merge, a squash, a pick, a revert or a rebase under way brings in
 * such files of its own and is let by, known by the file git leaves
 * standing for it and never by a ref of that name. A pick made without
 * its commit, or a soft reset, leaves no such file, so the refusal says
 * how to commit those.
 *
 * It is a net and no proof: where main moved only inside the tree's
 * cone, or only added files outside it, nothing here shows. Where git
 * can't be read it throws, since a net that reads a failed git as
 * nothing staged lets by the very commit it is for.
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { count } from "../../ui/count.ts";
import { displayPath } from "../../ui/path.ts";
import { EXIT_ABORTED, type Exec, type ExecResult } from "../exec/index.ts";

/** What git leaves standing while a commit that brings in files of its own is under way. */
const UNDER_WAY = [
	"MERGE_HEAD",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"REBASE_HEAD",
	"SQUASH_MSG",
];

/** The most paths one `ls-files` is asked about. */
const AT_ONCE = 200;

/** The most files the refusal names; the rest it counts. */
const MOST_NAMED = 5;

/** The most of one file's name the refusal says. */
const MOST_OF_A_NAME = 120;

/** The most of what a failed git said that is said on. */
const MOST_SAID = 400;

/** A file's name as the refusal says it: quoted as data, and cut. */
function named(path: string): string {
	return JSON.stringify(
		path.length > MOST_OF_A_NAME ? `${path.slice(0, MOST_OF_A_NAME)}...` : path,
	);
}

/**
 * Why the index of the tree at `treePath` isn't committed as it
 * stands, or nothing: it changes files the sparse checkout skips, with
 * no merge, squash, pick, revert or rebase under way. Asked before a
 * record stages anything. Nothing, too, before a first commit, where
 * there is no HEAD to hold the index against. Throws where git was
 * stopped or can't be read.
 */
export async function indexBehind(
	exec: Exec,
	treePath: string,
): Promise<string | undefined> {
	const tree = displayPath(treePath);
	const git = async (at: string, ...args: string[]) => {
		const result = await exec("git", ["-C", at, ...args]);
		if (result.code === EXIT_ABORTED) {
			throw new Error(
				`Stopped while reading what ${tree} would commit; nothing was staged or committed.`,
			);
		}
		return result;
	};
	const unread = (what: string, result: ExecResult) =>
		new Error(
			`Couldn't read ${what} of ${tree} (git exit ${result.code}: ${(result.stderr.trim() || "it said nothing").slice(0, MOST_SAID)}), so whether its index stands behind its branch isn't known, and nothing was staged or committed.`,
		);
	const differs = await git(
		treePath,
		"diff",
		"--cached",
		"--name-only",
		"-z",
		"HEAD",
	);
	if (differs.code !== 0) {
		const head = await git(
			treePath,
			"rev-parse",
			"--verify",
			"--quiet",
			"HEAD^{commit}",
		);
		// Before a first commit there is nothing for an index to be behind.
		if (head.code === 1 && head.stdout.trim() === "") return undefined;
		throw unread("what is staged", differs);
	}
	const staged = differs.stdout.split("\0").filter((path) => path !== "");
	if (staged.length === 0) return undefined;
	// Git names what is staged from the tree's top, wherever it is asked,
	// and names the files it leaves standing from where it is asked.
	const where = await git(
		treePath,
		"rev-parse",
		"--show-toplevel",
		...UNDER_WAY.flatMap((name) => ["--git-path", name]),
	);
	const [top, ...standing] = where.stdout
		.split("\n")
		.filter((line) => line !== "");
	if (where.code !== 0 || top === undefined) throw unread("the top", where);
	if (standing.some((path) => existsSync(resolve(treePath, path)))) {
		return undefined;
	}
	const unheld: string[] = [];
	for (let at = 0; at < staged.length; at += AT_ONCE) {
		// NUL-separated and literal, so a name git would quote, or one
		// with a pathspec's magic in it, reads as itself. `S` marks a
		// file the sparse checkout skips.
		const listed = await git(
			top,
			"--literal-pathspecs",
			"ls-files",
			"-t",
			"-z",
			"--",
			...staged.slice(at, at + AT_ONCE),
		);
		if (listed.code !== 0) throw unread("which files are held", listed);
		for (const entry of listed.stdout.split("\0")) {
			if (entry.startsWith("S ")) unheld.push(entry.slice(2));
		}
	}
	if (unheld.length === 0) return undefined;
	const more = unheld.length - MOST_NAMED;
	const shown = unheld.slice(0, MOST_NAMED).map(named).join(", ");
	const names = more > 0 ? `${shown} and ${more} more` : shown;
	return [
		`The index of ${tree} changes ${count(unheld.length, "file")} this sparse tree doesn't hold (${names}), and no edit here makes such a change.`,
		"Unless you staged them yourself, as a pick without its commit or a soft reset does, its index stands behind its branch, as when the branch was started from a ref a fetch moved meanwhile, and a commit would undo what the branch has there.",
		"Nothing of this record was staged or committed.",
		"To bring a stale index up and keep your work, with PATCH a file outside the tree: `git diff --binary > PATCH` saves your edits to the files git tracks (untracked files stay where they are; copy aside any new file you added with git yourself), `git reset --hard HEAD` brings the index and the files up to the branch, and `git apply --3way PATCH` puts your edits back over the branch's own lines, marking any place the two meet. Then record again.",
		"If you did stage them yourself, commit with git.",
	].join(" ");
}
