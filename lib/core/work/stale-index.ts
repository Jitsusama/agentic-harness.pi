/**
 * Whether a tree's index would commit changes to files its sparse
 * checkout doesn't hold, and what is done about it.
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
 * tree doesn't hold, so `work record` looks before it stages anything.
 * A merge, a squash, a pick, a revert or a rebase under way brings in
 * such files of its own and is let by, known by what git leaves
 * standing for it: a file, or where refs are kept in a reftable a ref
 * asked by its exact name, never a tag or a branch of that name.
 *
 * An index that is, whole, the tree of a commit the branch came
 * through holds nothing staged by hand: it stands behind the branch
 * and nothing else. That one is brought up as a checkout moves a tree
 * with edits in it (`git read-tree -m -u OLDER HEAD`), which keeps
 * every edit to a file that stands and changes nothing where such an
 * edit is to a file the branch changed too; there the refusal names
 * the way that keeps both. Git protects nothing else: it takes a file
 * that is gone for one up to date and writes the branch's over it, and
 * writes over whatever stands where the branch adds a file, exiting 0
 * (our own council, 7 December, then tried against git 2.56). So the
 * tree is looked at first, and a bringing up that would do either is
 * refused, as is going on after one git had anything to say of. The
 * look reads no file as moved, since git then names only the name it
 * was moved from, and follows no link on the way to a path, since git
 * takes such a link away to make a folder there (our own council
 * again, tried against the same git). It
 * would be the same index after a soft reset forward to the branch,
 * which nobody makes to undo the branch in one commit, so it is read
 * as stale, and the answer says what was done.
 *
 * Any other index holds something staged by hand, and no commit says
 * which part: it is refused, with no way out that a reset is part of.
 * Our own council found the way out first named here, a patch of what
 * is unstaged and a hard reset, dropped every edit already staged, and
 * that the package's own guard refuses a hard reset besides.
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
import { atRisk } from "./stale-index-risk.ts";

/**
 * What git leaves standing in its folder while a commit that brings
 * in files of its own is under way: the first two always as files,
 * the next three as files where refs are files, the last two as
 * folders while a rebase runs.
 */
const LEFT_STANDING = [
	"MERGE_HEAD",
	"SQUASH_MSG",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"REBASE_HEAD",
	"rebase-merge",
	"rebase-apply",
];

/** The three of those a reftable keeps as refs, where no file shows. */
const LEFT_AS_REFS = ["CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD"];

/** The most paths one `ls-files` is asked about. */
const AT_ONCE = 200;

/** The most files named; the rest are counted. */
const MOST_NAMED = 5;

/** The most of one file's name that is said. */
const MOST_OF_A_NAME = 120;

/** The most of what git said that is said on. */
const MOST_SAID = 400;

/** How many commits back along the branch an index is looked for. */
const MOST_BEHIND = 5000;

/**
 * A line git says where it looked, found a file it won't change and
 * changed nothing: it looks at every file before it writes any. Held
 * to the whole line, since a line holds file names, which could say
 * these words themselves. Git's English, which the work tool's git
 * is told to speak (unattended-exec.ts).
 */
const GIT_REFUSED =
	/^error: (?:Entry '.*' (?:not uptodate\. Cannot merge\.|would be overwritten by merge\. Cannot merge\.|not uptodate\. Cannot update sparse checkout\.)|Untracked working tree file '.*' would be (?:overwritten|removed) by merge\.|Updating '.*' would lose untracked files in it|Working tree file '.*' would be (?:overwritten|removed) by sparse checkout update\.)$/;

/** A warning or a hint of git's, which says nothing of how it ended. */
const GIT_ASIDE = /^(?:warning|hint): /;

/**
 * Whether what a git that ended badly said on `stderr` is refusals
 * and nothing else, its warnings and hints aside. Any other line, as
 * a fatal one, or none at all, may have come while it wrote.
 */
function gitChangedNothing(stderr: string): boolean {
	const lines = stderr
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !GIT_ASIDE.test(line));
	return lines.length > 0 && lines.every((line) => GIT_REFUSED.test(line));
}

/** The mode git lists a submodule's entry with. */
const A_SUBMODULE = "160000";

/** The mark a name is read with where its bytes aren't text. */
const NOT_TEXT = "\ufffd";

/** Each stretch of a name that was no text. */
const UNREAD_RUN = /\ufffd+/;

/** What a pattern of git's reads as more than itself. */
const PATTERN_MARKS = /[\\*?[]/g;

/** A tree's or a commit's name as git prints one. */
const AN_OBJECT = /^[0-9a-f]{40,64}$/;

/** What a look at a tree's index found, where it isn't as its branch has it. */
export type IndexFound =
	/** Why nothing is recorded, and what was changed, if anything was. */
	| { readonly refused: string }
	/** It stood behind its branch and was brought up, edits kept: what to say of that. */
	| { readonly broughtUp: string };

/** A file's name as it is said: quoted as data, and cut. */
function named(path: string): string {
	return JSON.stringify(
		path.length > MOST_OF_A_NAME ? `${path.slice(0, MOST_OF_A_NAME)}...` : path,
	);
}

/** Up to {@link MOST_NAMED} of `paths` by name, and how many more. */
function namedAmong(paths: readonly string[]): string {
	const more = paths.length - MOST_NAMED;
	const shown = paths.slice(0, MOST_NAMED).map(named).join(", ");
	return more > 0 ? `${shown} and ${more} more` : shown;
}

/**
 * A pattern git matches against each name `path` may be the reading
 * of: its text as it is, and any bytes where it had none.
 */
function asPattern(path: string): string {
	const text = path
		.split(UNREAD_RUN)
		.map((part) => part.replace(PATTERN_MARKS, "\\$&"));
	return `:(glob)${text.join("*")}`;
}

/** What git said, on one line and cut. */
function saidBy(result: ExecResult): string {
	const lines = result.stderr
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "");
	return (lines.join(" / ") || `git exit ${result.code}`).slice(0, MOST_SAID);
}

/**
 * What stands in the way of committing the index of the tree at
 * `treePath` as it is, or nothing: it changes files the sparse
 * checkout skips, with no merge, squash, pick, revert or rebase under
 * way. Asked before a record stages anything. An index that is the
 * tree of an older commit of the branch is brought up to the branch
 * here, the tree's edits kept, and the answer says so; one that git
 * won't bring up, or that is no commit's tree, is refused. Nothing,
 * too, before a first commit, where there is no HEAD to hold the
 * index against. Throws where git was stopped or can't be read.
 */
export async function indexBehind(
	exec: Exec,
	treePath: string,
): Promise<IndexFound | undefined> {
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
		// A file read as moved is named once, by the name it was moved
		// from; the name it was moved to is the one git writes.
		"--no-renames",
		// A setting names what differs from the folder git is asked
		// in, and leaves out all that is above it.
		"--no-relative",
		// A setting can leave a submodule the branch moved on out of a
		// diff, and git holds nothing against what stands at one.
		"--ignore-submodules=dirty",
		"-z",
		"HEAD",
	);
	if (differs.code !== 0) {
		// Before a first commit there is nothing for an index to be
		// behind: git runs here, and says there is no HEAD. A git that
		// couldn't be started says neither, and is no such answer.
		const runs = await git(treePath, "rev-parse", "--is-inside-work-tree");
		const head = await git(
			treePath,
			"rev-parse",
			"--verify",
			"--quiet",
			"HEAD^{commit}",
		);
		if (
			runs.code === 0 &&
			runs.stdout.trim() === "true" &&
			head.code === 1 &&
			head.stdout.trim() === ""
		) {
			return undefined;
		}
		throw unread("what is staged", differs);
	}
	const staged = differs.stdout.split("\0").filter((path) => path !== "");
	if (staged.length === 0) return undefined;
	// Git names what is staged from the tree's top, wherever it is asked,
	// and names what it leaves standing from where it is asked.
	const where = await git(
		treePath,
		"rev-parse",
		"--show-toplevel",
		...LEFT_STANDING.flatMap((name) => ["--git-path", name]),
	);
	const [top, ...standing] = where.stdout
		.split("\n")
		.filter((line) => line !== "");
	if (where.code !== 0 || top === undefined) throw unread("the top", where);
	if (standing.some((path) => existsSync(resolve(treePath, path)))) {
		return undefined;
	}
	const unheld: string[] = [];
	const held = new Set<string>();
	// What git holds against the tree before it writes there (atRisk).
	const sure = new Set<string>();
	// The submodules among them (atRisk).
	const modules = new Set<string>();
	// Every entry listed, and those the diff named itself that are no
	// submodule's and read as text (atRisk).
	const inIndex = new Set<string>();
	const named = new Set<string>();
	const differing = new Set(staged);
	for (let at = 0; at < staged.length; at += AT_ONCE) {
		// NUL-separated and literal, so a name git would quote, or one
		// with a pathspec's magic in it, reads as itself. Each entry is
		// its mark, mode, object and stage, a tab and its name: `S`
		// marks a file the sparse checkout skips. A folder's name
		// lists every entry below it, those the diff never named too.
		const listed = await git(
			top,
			"--literal-pathspecs",
			"ls-files",
			"-t",
			"-s",
			"-z",
			"--",
			...staged.slice(at, at + AT_ONCE),
		);
		if (listed.code !== 0) throw unread("which files are held", listed);
		for (const entry of listed.stdout.split("\0")) {
			const tab = entry.indexOf("\t");
			if (tab < 0) continue;
			const [mark, mode] = entry.slice(0, tab).split(" ");
			const path = entry.slice(tab + 1);
			inIndex.add(path);
			if (
				mode !== A_SUBMODULE &&
				differing.has(path) &&
				!path.includes(NOT_TEXT)
			) {
				named.add(path);
			}
			if (mark === "S") unheld.push(path);
			else if (mark === "H") {
				held.add(path);
				if (mode === A_SUBMODULE) modules.add(path);
				else if (named.has(path)) sure.add(path);
			}
		}
	}
	// A name that isn't text is asked for as another name, which git
	// lists nothing under. Asked for by a pattern, whatever reads as
	// that name answers whether the tree holds it. What stands there
	// can't be looked at so (git 2.56 wrote the branch's file over a
	// seat's own at such a name, exit 0), so it is never sure. Told
	// by its environment to read every path as a name, git lists
	// nothing for a pattern, at exit 0: so it is told otherwise here.
	const unnamed = staged.filter((path) => path.includes(NOT_TEXT));
	for (let at = 0; at < unnamed.length; at += AT_ONCE) {
		const matched = await git(
			top,
			"--no-literal-pathspecs",
			"ls-files",
			"-t",
			"-s",
			"-z",
			"--",
			...unnamed.slice(at, at + AT_ONCE).map(asPattern),
		);
		if (matched.code !== 0) throw unread("which files are held", matched);
		for (const entry of matched.stdout.split("\0")) {
			// The pattern takes in other names too, and a name that
			// holds the mark itself was listed above.
			const path = entry.slice(entry.indexOf("\t") + 1);
			if (
				entry.startsWith("S ") &&
				differing.has(path) &&
				!unheld.includes(path)
			) {
				unheld.push(path);
			}
		}
	}
	if (unheld.length === 0) return undefined;
	// Asked only now, since it costs a git each: `show-ref --verify`
	// answers for the exact name alone, where `rev-parse` would take a
	// tag or a branch of that name for it.
	const asRefs = await Promise.all(
		LEFT_AS_REFS.map((name) =>
			git(top, "show-ref", "--verify", "--quiet", "--", name),
		),
	);
	if (asRefs.some((asked) => asked.code === 0)) return undefined;
	const files = `${count(unheld.length, "file")} this sparse tree doesn't hold (${namedAmong(unheld)})`;
	const at = await standsAt(git, top, unread);
	if (at === undefined) {
		return {
			refused: [
				`The index of ${tree} changes ${files}, and no edit here makes such a change.`,
				`It is the tree of none of the last ${MOST_BEHIND} commits of its branch, so it isn't simply behind it: something is staged here by hand, as \`git add\`, a pick without its commit or a soft reset leave it, or a command stopped midway.`,
				"Nothing of this record was staged or committed.",
				"If you staged those files yourself, commit with git.",
				"If you staged only edits of your own, its index may stand behind its branch as well, as when the branch was started from a ref a fetch moved meanwhile, and a commit would undo what the branch has in those files: `git diff --cached --stat HEAD` shows all that a commit would change.",
				"No reset is a way out of that: a hard one drops your edits, and any other leaves what the branch changed inside the tree reading as edits of yours that undo it.",
				"Cut a fresh tree at the branch and make your edits again there.",
			].join(" "),
		};
	}
	const behind = `${count(at.behind, "commit")} behind its branch, at ${at.commit.slice(0, 12)}, as when a branch is started from a ref a fetch moved meanwhile`;
	const bring = `git read-tree -m -u --no-recurse-submodules ${at.commit} HEAD`;
	// A file only meant to be added is listed as one the tree holds,
	// and git holds nothing of it. This diff reads such an entry as
	// none, said outright rather than left to git's own choice, so
	// it names it among what the index lacks of the branch's.
	const meant = await git(
		top,
		"diff",
		"--cached",
		"--name-only",
		"--no-renames",
		"--no-relative",
		"--ignore-submodules=dirty",
		"--ita-invisible-in-index",
		"--diff-filter=D",
		"-z",
		"HEAD",
	);
	if (meant.code !== 0) {
		throw unread("which files are only meant to be added", meant);
	}
	// (An entry below a file of the branch's is in no commit of it, so
	// none of `named` that matters is among these.)
	// One of them that the index lists all the same is only meant to
	// be added, under whatever mark git lists it.
	const onlyMeant = new Set(
		meant.stdout.split("\0").filter((path) => inIndex.has(path)),
	);
	for (const path of meant.stdout.split("\0")) sure.delete(path);
	// A submodule the branch moved on is one the branch has as a
	// submodule too. One it made a file or a link is looked at as any
	// other the tree holds.
	const moved = [...modules];
	for (let from = 0; from < moved.length; from += AT_ONCE) {
		const has = await git(
			top,
			"--literal-pathspecs",
			"ls-tree",
			"-z",
			"HEAD",
			"--",
			...moved.slice(from, from + AT_ONCE),
		);
		if (has.code !== 0) {
			throw unread("what the branch has where a submodule is", has);
		}
		const still = new Set(
			has.stdout
				.split("\0")
				.filter((entry) => entry.startsWith(`${A_SUBMODULE} `))
				.map((entry) => entry.slice(entry.indexOf("\t") + 1)),
		);
		for (const path of moved.slice(from, from + AT_ONCE)) {
			if (!still.has(path)) modules.delete(path);
		}
	}
	const risk = atRisk(
		top,
		staged,
		held,
		sure,
		modules,
		inIndex,
		named,
		onlyMeant,
	);
	const is = (paths: readonly string[]) => (paths.length === 1 ? "is" : "are");
	// A file the branch takes away as well comes back to nothing.
	const takenAway =
		risk.gone.length === 0
			? new Set<string>()
			: await branchLacks(git, top, risk.gone, unread);
	const gone = risk.gone.filter((path) => !takenAway.has(path));
	// Whatever the branch did with the file: git won't take a folder
	// away that holds anything, nor say how to go on.
	const turned = risk.turned;
	if (
		gone.length > 0 ||
		turned.length > 0 ||
		risk.inTheWay.length > 0 ||
		risk.links.length > 0 ||
		risk.filled.length > 0 ||
		risk.below.length > 0 ||
		risk.meant.length > 0 ||
		unnamed.length > 0
	) {
		const stands = (paths: readonly string[]) =>
			paths.length === 1 ? "stands" : "stand";
		return {
			refused: [
				`The index of ${tree} changes ${files}, and no edit here makes such a change.`,
				`It stands ${behind}, and a commit would undo what the branch has there.`,
				"It wasn't brought up, for what stands in this tree:",
				...(gone.length > 0
					? [
							`${count(gone.length, "file")} the branch changed ${is(gone)} gone from this tree (${namedAmong(gone)}) and would have come back, your taking away undone.`,
						]
					: []),
				...(turned.length > 0
					? [
							`${count(turned.length, "file")} the branch changed ${turned.length === 1 ? "has a folder standing in its place" : "have folders standing in their places"} (${namedAmong(turned)}), which git brings nothing up over.`,
						]
					: []),
				...(risk.inTheWay.length > 0
					? [
							`${count(risk.inTheWay.length, "file")} ${stands(risk.inTheWay)} here where the branch has one of its own (${namedAmong(risk.inTheWay)}) and would have been written over.`,
						]
					: []),
				...(risk.links.length > 0
					? [
							`${count(risk.links.length, "link")} ${stands(risk.links)} here on the way to a file the branch changed (${namedAmong(risk.links)}) and would have been taken away for a folder of the branch's.`,
						]
					: []),
				...(risk.below.length > 0
					? [
							`${count(risk.below.length, "file")} of the branch's ${risk.below.length === 1 ? "has an entry of this index below its name" : "have entries of this index below their names"} (${namedAmong(risk.below)}) that git doesn't hold against the tree, as one only meant to be added, a submodule's or one whose name isn't text, so the branch's file could have been left out of the index, for a commit to take away.`,
						]
					: []),
				...(risk.meant.length > 0
					? [
							`${count(risk.meant.length, "file")} of the branch's ${is(risk.meant)} only meant to be added in this index (${namedAmong(risk.meant)}), which git holds no words of, so the branch's file could have been left out of the index, for a commit to take away.`,
						]
					: []),
				...(risk.filled.length > 0
					? [
							`${count(risk.filled.length, "submodule")} the branch moved on ${is(risk.filled)} checked out here (${namedAmong(risk.filled)}), which git brings nothing up in, so the record's staging would have put ${risk.filled.length === 1 ? "it back where it stands" : "them back where they stand"}, the branch's move undone.`,
						]
					: []),
				...(unnamed.length > 0
					? [
							`${count(unnamed.length, "file")} the branch changed ${unnamed.length === 1 ? "has a name that isn't" : "have names that aren't"} text (${namedAmong(unnamed)}), so what stands there can't be looked at.`,
						]
					: []),
				"Nothing was changed, staged or committed.",
				...(gone.length > 0 || turned.length > 0
					? [
							`\`git checkout-index -- FILE\` puts a FILE that is gone back as the index has it${turned.length > 0 ? ", once a folder standing in its place is moved out of the tree" : ""}; take it away again after the record, against what the branch now has in it.`,
						]
					: []),
				...(risk.inTheWay.length > 0 || risk.links.length > 0
					? [
							"Move what stands in the way out of the tree, and hold it against the branch's own file after the record.",
						]
					: []),
				...(risk.below.length > 0
					? [
							"`git ls-files -s -- NAME/` lists what the index holds below a NAME. One only meant to be added there, `git rm --cached --sparse -- FILE` takes out of the index and leaves standing; past a submodule's entry (mode 160000) or a name that isn't text, cut a fresh tree at the branch and make your edits again there.",
						]
					: []),
				...(risk.meant.length > 0
					? [
							"`git rm --cached --sparse -- FILE` takes a FILE only meant to be added out of the index and leaves it standing; move it out of the tree too, and hold it against the branch's own file after the record.",
						]
					: []),
				...(risk.filled.length > 0
					? [
							"Move a submodule's checkout out of the tree, and after the record put it back and bring it to the branch's commit.",
						]
					: []),
				unnamed.length > 0
					? "No record here gets past a name that isn't text. Cut a fresh tree at the branch and make your edits again there."
					: "Then record again, which brings the index up.",
			].join(" "),
		};
	}
	// Git holds a file's time against the index's, and takes one written
	// again with the words it had for an edit until told to look again.
	// Whatever it answers, the bringing up is what is judged.
	await git(top, "update-index", "-q", "--refresh");
	// As a checkout moves a tree with edits in it: every edit is kept,
	// and nothing is changed where one is to a file the branch changed.
	const up = await exec("git", [
		"-C",
		top,
		"read-tree",
		"-m",
		"-u",
		// Whatever the tree's settings say: told to go into submodules,
		// git writes over what stands in one's folder, at exit 0.
		"--no-recurse-submodules",
		at.commit,
		"HEAD",
	]);
	if (up.code === EXIT_ABORTED) {
		throw new Error(
			`Stopped while bringing the index of ${tree} up to its branch, so it may stand part way: read \`git status\` there before anything else. Nothing was staged or committed by this record.`,
		);
	}
	if (up.code === 0 && up.stderr.trim() !== "") {
		// Git exits 0 from a bringing up it wrote over a file in, saying
		// only that it wouldn't: nothing it says here is a footnote.
		return {
			refused: `The index of ${tree} stood ${behind}, and was brought up to its branch, and git said of it: ${saidBy(up)}. Read \`git status\` there before anything else, since a file here may have been written over. Nothing was staged or committed by this record.`,
		};
	}
	if (up.code === 0) {
		// A file gone here that the branch has no more may be one it
		// moved, which then stands again under the name it was moved to.
		const both = risk.gone.filter((path) => takenAway.has(path));
		const moved =
			both.length > 0
				? ` ${count(both.length, "file")} gone from this tree ${is(both)} gone from the branch as well (${namedAmong(both)}); where the branch moved one, it stands here again under its new name.`
				: "";
		return {
			broughtUp: `The index of ${tree} stood ${behind}, so a commit would have undone what the branch has in ${files}. It was brought up to the branch before anything was staged (\`${bring}\`), and every edit here was kept as it was.${moved}`,
		};
	}
	if (!gitChangedNothing(up.stderr)) {
		return {
			refused: `The index of ${tree} stood ${behind}. Git ended while bringing it up (${saidBy(up)}), so the tree may stand part way between the two, with files of the branch's in it that read as edits of yours. Read \`git status\` there before anything else. Nothing was staged or committed by this record.`,
		};
	}
	return {
		refused: [
			`The index of ${tree} changes ${files}, and no edit here makes such a change.`,
			`It stands ${behind}, and a commit would undo what the branch has there.`,
			`Git wouldn't bring it up as it stands (${saidBy(up)}), as it won't where an edit here is to a file the branch changed too.`,
			"Nothing was changed, staged or committed.",
			`To bring it up and keep both, with PATCH a file outside the tree: \`git diff-files -p --binary > PATCH\` saves your edits, none of which is staged; \`git apply -R PATCH\` takes them out of the tree's files; \`git update-index -q --refresh\` has git look at those files again; \`${bring}\` brings the index and the files up to the branch; \`git apply --3way PATCH\` puts your edits back over the branch's own lines and marks each place the two meet.`,
			"Run them from the tree's top. Mend what the last marks, then record again.",
		].join(" "),
	};
}

/**
 * Which of `paths` the branch's head has no file at, asked in one git
 * a chunk: `ls-tree` names those it has.
 */
async function branchLacks(
	git: (at: string, ...args: string[]) => Promise<ExecResult>,
	top: string,
	paths: readonly string[],
	unread: (what: string, result: ExecResult) => Error,
): Promise<Set<string>> {
	const lacks = new Set(paths);
	for (let at = 0; at < paths.length; at += AT_ONCE) {
		const has = await git(
			top,
			"--literal-pathspecs",
			"ls-tree",
			"-r",
			"-z",
			"--name-only",
			"--full-tree",
			"HEAD",
			"--",
			...paths.slice(at, at + AT_ONCE),
		);
		if (has.code !== 0) throw unread("what the branch has", has);
		for (const path of has.stdout.split("\0")) lacks.delete(path);
	}
	return lacks;
}

/**
 * The commit whose tree the index at `top` is, whole, and how many
 * commits behind the branch's head it is, looking back along the
 * branch's first parents; nothing where the index is no such tree,
 * as one with anything staged by hand is, or can't be written as one.
 */
async function standsAt(
	git: (at: string, ...args: string[]) => Promise<ExecResult>,
	top: string,
	unread: (what: string, result: ExecResult) => Error,
): Promise<{ commit: string; behind: number } | undefined> {
	const written = await git(top, "write-tree");
	const tree = written.stdout.trim();
	if (written.code !== 0 || !AN_OBJECT.test(tree)) return undefined;
	const log = await git(
		top,
		"log",
		"--first-parent",
		"-n",
		String(MOST_BEHIND),
		"--format=%H %T",
		"HEAD",
	);
	if (log.code !== 0) throw unread("the commits", log);
	const lines = log.stdout.split("\n");
	const behind = lines.findIndex((line) => line.endsWith(` ${tree}`));
	const commit = behind > 0 ? (lines[behind]?.split(" ")[0] ?? "") : "";
	return AN_OBJECT.test(commit) ? { commit, behind } : undefined;
}
