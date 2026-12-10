/**
 * Putting an ended tree's work aside whole, so the tree may go.
 *
 * A sweep kept every ended tree that held a change nobody committed, a
 * file git ignores, or a commit only its HEAD had stood at, since the
 * tree was the one place that work lived: on 9 December one machine
 * kept 39 trees so, each about 45 MB, with its disk past the person's
 * line. Here the work is given a place of its own first. Git stages
 * all the tree holds, ignored files that no build makes again
 * included, and writes it as a commit under `refs/pi-aside/` in the
 * tree's repository; a second commit beside it keeps what was staged
 * apart from what was not, and each commit only the tree's reflog
 * held is made a parent, so none is left for git to collect. The
 * commit's message says what it is and the commands that bring the
 * tree back as it stood, each word as a shell reads it back whole,
 * since a branch's name may hold what a shell would run.
 *
 * Git does the reading, by the tree's own index and through the
 * caller's `exec`, which holds pi's git to the folders it may run in:
 * a second index named by the environment would need a program that
 * is not git, which nothing holds. So the index is copied first and
 * put back whole unless the tree goes, a copy standing beside it
 * meanwhile, and a tree nothing may write to while that happens is
 * the caller's to arrange.
 *
 * What it will not hold keeps the tree, each said: a rebase, merge,
 * pick, revert or bisect part way, which no commit records; a
 * submodule or a repository inside it, whose own work git would not
 * read; a file git was told to assume unchanged, which staging passes
 * over; a file on disk that the tree's sparse checkout leaves out,
 * which git stages differently by its settings; more untracked and
 * ignored bytes than {@link ASIDE_MOST_BYTES}; and anything changed
 * since `stillSince`, which time alone lifts. A git that failed is
 * never read as one that found nothing: a reflog it could not read
 * keeps the tree, as any other question does, and where it gave no
 * answer at all, cut off by its clock, the keeping is no verdict for
 * a caller to remember ({@link NotAside.unanswered}).
 */

import { randomBytes } from "node:crypto";
import {
	closeSync,
	existsSync,
	lstatSync,
	lutimesSync,
	openSync,
	readdirSync,
	renameSync,
	rmSync,
	writeSync,
} from "node:fs";
import { basename, join } from "node:path";
import type { Exec, ExecResult } from "../exec/index.ts";
import { readPlainAll } from "./plain-file.ts";
import { plainWords } from "./stranded.ts";
import { madeAgain } from "./sweep-idle.ts";
import { unanswered } from "./sweep-idle-kept.ts";

/**
 * The most bytes of untracked and ignored files one tree's work may
 * hold to be put aside: they are written into the repository's own
 * store, so a tree holding a build's output under a name nothing here
 * knows would cost the disk what its removal frees. A tree is about
 * 45 MB whole; this is five of them.
 */
export const ASIDE_MOST_BYTES = 256 * 1024 * 1024;

/** The most commits a tree's HEAD reflog is read for. */
const REFLOG_MOST = 2000;

/** The most commits only its reflog holds that are kept as parents. */
const ALONE_MOST = 200;

/** What in a tree's git folder says a command of git's is part way. */
const PART_WAY = [
	"rebase-merge",
	"rebase-apply",
	"MERGE_HEAD",
	"CHERRY_PICK_HEAD",
	"REVERT_HEAD",
	"BISECT_LOG",
];

/** The copy of a tree's index as it was, kept beside it while it is staged. */
export const INDEX_BEFORE = "index.before-aside";

/** What a branch's ref begins with. */
const HEADS = "refs/heads/";

/** Who the commits are by: nobody's name is taken for them. */
const BY = ["-c", "user.name=pi", "-c", "user.email=pi@localhost"];

/** What to put aside, and where from. */
export interface AsideAsk {
	/** The tree, where it stands now. */
	tree: string;
	/** The git folder its repository keeps for it. */
	gitDir: string;
	/** The main checkout of its repository, where the ref is read back. */
	main: string;
	/** Where its sessions knew it, which the record names. */
	path: string;
	/** Why it was kept until now, which the record says. */
	why: string;
	/** The time nothing of its work may have changed after. */
	stillSince: number;
	now: number;
	/** The most untracked and ignored bytes held; {@link ASIDE_MOST_BYTES} unless given. */
	mostBytes?: number;
	/**
	 * Set for a tree a quest claimed: the quests, and the word their
	 * claim was counted spent by, both of which the record says.
	 */
	claim?: { quests: readonly string[]; by: string };
}

/** A tree's work, put aside. */
export interface PutAside {
	/** The ref that holds it, in the tree's repository. */
	ref: string;
	/** The commit the ref names. */
	commit: string;
	/** The commit the tree's HEAD stood at. */
	head: string;
	/** The branch it stood on, where it stood on one. */
	branch?: string;
	/** The tree of everything it held, as git wrote it. */
	work: string;
	/** How many files differ from its HEAD. */
	files: number;
	/** Git's arguments, in order, that bring the tree back as it stood. */
	restore: string[][];
}

/** Why a tree's work was not put aside. */
export interface NotAside {
	kept: string;
	/** Set where time alone lifts it, so no run remembers it. */
	settles?: true;
	/** Set where git gave no answer, which is no verdict to remember. */
	unanswered?: true;
}

/**
 * Put the work of the tree `ask` names aside under a new ref, or say
 * why not. Where it says why not, the tree and its index are as they
 * were and no ref is left.
 */
export async function putAside(
	exec: Exec,
	ask: AsideAsk,
): Promise<PutAside | NotAside> {
	// A git that gave no answer is no verdict on the tree, whatever
	// was then made of its silence.
	let silent = false;
	const heard: Exec = async (command, args) => {
		const result = await exec(command, args);
		if (unanswered(result)) silent = true;
		return result;
	};
	const answer = await asideOf(heard, ask);
	return silent && "kept" in answer
		? { kept: answer.kept, unanswered: true }
		: answer;
}

/** {@link putAside}, through an `exec` that hears each answer. */
async function asideOf(
	exec: Exec,
	ask: AsideAsk,
): Promise<PutAside | NotAside> {
	const git = (...args: string[]) => exec("git", ["-C", ask.tree, ...args]);
	const early = whyNotBeforeGit(ask);
	if (early !== undefined) return early;
	const head = await git("rev-parse", "--verify", "-q", "HEAD^{commit}");
	if (head.code !== 0)
		return { kept: `git can't read its HEAD: ${said(head)}` };
	const at = head.stdout.trim();
	// The ref's whole name: a short one reads "heads/topic" where a
	// tag has the branch's name. A HEAD on no branch is exit 1, silent.
	const on = await git("symbolic-ref", "-q", "HEAD");
	if (on.code !== 0 && !(on.code === 1 && on.stderr.trim() === "")) {
		return { kept: `git can't say which branch it stands on: ${said(on)}` };
	}
	const standsOn = on.code === 0 ? on.stdout.trim() : undefined;
	if (standsOn !== undefined && !standsOn.startsWith(HEADS)) {
		return { kept: "its HEAD names a ref that is no branch" };
	}
	const branch = standsOn?.slice(HEADS.length);
	const unheld = await whyIndexUnheld(git, ask.tree);
	if (unheld !== undefined) return { kept: unheld };
	const judged = await judgedStatus(git, ask);
	if ("kept" in judged) return judged;
	const index = join(ask.gitDir, "index");
	const before = readPlainAll(index);
	if (before === undefined) return { kept: "its index can't be read plainly" };
	const stamped = lstatSync(index);
	// A copy beside it too, until the index is back or the tree goes:
	// a run ended part way leaves what was staged there to be read.
	const copy = join(ask.gitDir, INDEX_BEFORE);
	writeWhole(copy, before);
	const undo = () => {
		writeWhole(index, before);
		// Its time too, so a tree left as it was reads as still as it
		// was; the file's own, never one a link there leads to.
		lutimesSync(index, stamped.atime, stamped.mtime);
		// A git of this module's that its clock ended leaves its lock.
		rmSync(`${index}.lock`, { force: true });
		rmSync(copy, { force: true });
	};
	try {
		const staged = await commitOf(git, "the index of", ask.path, [at]);
		if (typeof staged !== "string") return undone(undo, staged);
		const added = await git("add", "-A", "--sparse");
		if (added.code !== 0) {
			return undone(undo, { kept: `git couldn't stage it: ${said(added)}` });
		}
		for (const names of batches(judged.ignored)) {
			// Each name is taken as it is spelt, never as a pattern.
			const forced = await git(
				"--literal-pathspecs",
				"add",
				"-f",
				"--sparse",
				"--",
				...names,
			);
			if (forced.code !== 0) {
				return undone(undo, {
					kept: `git couldn't stage its ignored files: ${said(forced)}`,
				});
			}
		}
		const differs = await stagedAgainst(git, at);
		if (typeof differs !== "number") return undone(undo, differs);
		const left = await leftUnstaged(git, ask.tree);
		if (left !== undefined) return undone(undo, { kept: left });
		const work = await commitOf(git, "the work of", ask.path, [at, staged]);
		if (typeof work !== "string") return undone(undo, work);
		const tree = await git("rev-parse", "--verify", "-q", `${work}^{tree}`);
		const alone = await onlyInReflog(git);
		if (typeof alone === "string") return undone(undo, { kept: alone });
		const restore = restoreWords(ask, branch, at);
		const record = await git(
			...BY,
			"commit-tree",
			"--no-gpg-sign",
			tree.stdout.trim(),
			"-p",
			work,
			...alone.flatMap((commit) => ["-p", commit]),
			"-m",
			recordOf(ask, branch, at, restore),
		);
		if (tree.code !== 0 || record.code !== 0) {
			return undone(undo, {
				kept: `git couldn't write its record: ${said(record)}`,
			});
		}
		const commit = record.stdout.trim();
		const ref = `refs/pi-aside/${stampOf(ask.now)}-${safe(basename(ask.path))}-${randomBytes(4).toString("hex")}`;
		// Made only where nothing stands at the name, and read back by
		// the main checkout: what it reads there is what is kept.
		const made = await exec("git", [
			"-C",
			ask.main,
			"update-ref",
			ref,
			commit,
			"",
		]);
		const read = await exec("git", [
			"-C",
			ask.main,
			"rev-parse",
			"--verify",
			"-q",
			`${ref}^{tree}`,
		]);
		if (made.code !== 0 || read.stdout.trim() !== tree.stdout.trim()) {
			await exec("git", ["-C", ask.main, "update-ref", "-d", ref, commit]);
			return undone(undo, {
				kept: `its repository couldn't keep the ref: ${said(made)}`,
			});
		}
		return {
			ref,
			commit,
			head: at,
			...(branch === undefined ? {} : { branch }),
			work: tree.stdout.trim(),
			files: differs,
			restore,
		};
	} catch (error) {
		undo();
		throw error;
	}
}

/** The most names, and bytes of names, one git command is given. */
const BATCH_NAMES = 200;
const BATCH_BYTES = 64 * 1024;

/** `names` in runs short enough for one command's arguments. */
function batches(names: readonly string[]): string[][] {
	const runs: string[][] = [];
	let run: string[] = [];
	let bytes = 0;
	for (const name of names) {
		const size = Buffer.byteLength(name) + 1;
		const full = run.length >= BATCH_NAMES || bytes + size > BATCH_BYTES;
		if (full && run.length > 0) {
			runs.push(run);
			run = [];
			bytes = 0;
		}
		run.push(name);
		bytes += size;
	}
	if (run.length > 0) runs.push(run);
	return runs;
}

/** `why`, once the index is back as it was. */
function undone(undo: () => void, why: NotAside): NotAside {
	undo();
	return why;
}

/** What keeps a tree that git need not be asked for. */
function whyNotBeforeGit(ask: AsideAsk): NotAside | undefined {
	const partWay = PART_WAY.find((one) => present(join(ask.gitDir, one)));
	if (partWay !== undefined) {
		return {
			kept: "a rebase, merge, pick, revert or bisect is part way in it, which no commit records",
		};
	}
	if (present(join(ask.gitDir, "index.lock"))) {
		return { kept: "a git holds its index, or ended while holding it" };
	}
	if (present(join(ask.gitDir, INDEX_BEFORE))) {
		// Never written over: it may be all that says what was staged.
		return {
			kept: `a putting aside of it ended part way, and what was staged then is kept as ${INDEX_BEFORE} beside its index`,
		};
	}
	if (present(join(ask.tree, ".gitmodules"))) {
		return { kept: "it names submodules, whose own work git would not read" };
	}
	if (changedSince(join(ask.gitDir, "index"), ask.stillSince)) {
		return { kept: "git's index of it changed within the day", settles: true };
	}
	return undefined;
}

/**
 * Why git's staging would not hold all the index names, or nothing:
 * read from one listing of it, each entry with its tag.
 */
async function whyIndexUnheld(
	git: (...args: string[]) => Promise<ExecResult>,
	tree: string,
): Promise<string | undefined> {
	const listed = await git("ls-files", "-v", "--stage", "-z");
	if (listed.code !== 0) return `git can't list its index: ${said(listed)}`;
	for (const entry of listed.stdout.split("\0")) {
		const tab = entry.indexOf("\t");
		if (tab < 0) continue;
		const [tag, mode, , stage] = entry.slice(0, tab).split(" ");
		const name = entry.slice(tab + 1);
		if (mode === "160000") {
			return "it holds a submodule, whose own work git would not read";
		}
		if (tag === "M" || stage !== "0") {
			return "a merge left files unmerged in it";
		}
		if (tag !== undefined && tag !== tag.toUpperCase()) {
			return "git was told to assume a file of it unchanged, which staging passes over";
		}
		if (tag === "S" && present(join(tree, name))) {
			return "a file its sparse checkout leaves out is on disk, which git stages differently by its settings";
		}
	}
	return undefined;
}

/** What a tree's status said that staging must then hold. */
interface Judged {
	/** The ignored files and folders that no build makes again. */
	ignored: string[];
}

/**
 * The tree's status, read without writing its index, judged for what
 * time or size keeps it: a file changed since `stillSince`, or more
 * untracked and ignored bytes than may be held.
 */
async function judgedStatus(
	git: (...args: string[]) => Promise<ExecResult>,
	ask: AsideAsk,
): Promise<Judged | NotAside> {
	const entries = await statusOf(git);
	if (typeof entries === "string") return { kept: entries };
	const ignored: string[] = [];
	let bytes = 0;
	const most = ask.mostBytes ?? ASIDE_MOST_BYTES;
	for (const { code, name } of entries) {
		if (code === "!!" && madeAgain(ask.tree, `!! ${name}`)) continue;
		const file = join(ask.tree, name);
		if (changedUnder(file, ask.stillSince)) {
			return { kept: "a file of it changed within the day", settles: true };
		}
		if (code === "!!") ignored.push(name);
		if (code === "!!" || code === "??") {
			bytes += bytesUnder(file, most - bytes);
			if (bytes > most) {
				return {
					kept: `its untracked and ignored files are more than ${Math.round(most / (1024 * 1024))} MB, more than is put aside unasked`,
				};
			}
		}
	}
	return { ignored };
}

/** One entry of git's status: its two letters and the file's name. */
interface StatusEntry {
	code: string;
	name: string;
}

/** A tree's status, ignored files included, or why git gave none. */
async function statusOf(
	git: (...args: string[]) => Promise<ExecResult>,
): Promise<StatusEntry[] | string> {
	const status = await git(
		"--no-optional-locks",
		"status",
		"--porcelain=v1",
		"-z",
		"--no-renames",
		"--untracked-files=all",
		"--ignored=matching",
		"--ignore-submodules=none",
	);
	if (status.code !== 0) return `git can't read its status: ${said(status)}`;
	return status.stdout
		.split("\0")
		.filter((entry) => entry.length > 3)
		.map((entry) => ({ code: entry.slice(0, 2), name: entry.slice(3) }));
}

/**
 * What is on disk that the index still doesn't hold once everything
 * was staged, said as why the tree is kept, or nothing: anything but
 * a staged entry, or an ignored one a build makes again.
 */
async function leftUnstaged(
	git: (...args: string[]) => Promise<ExecResult>,
	tree: string,
): Promise<string | undefined> {
	const entries = await statusOf(git);
	if (typeof entries === "string") return entries;
	const left = entries.filter(({ code, name }) =>
		code === "!!" ? !madeAgain(tree, `!! ${name}`) : code[1] !== " ",
	);
	return left.length === 0
		? undefined
		: `git's staging left ${left.length} of its files out, so its work isn't all held`;
}

/**
 * How many files the index differs from `head` by, or why the tree is
 * kept: a repository inside it would be staged as a link to a commit,
 * and the commit lives only in the tree.
 */
async function stagedAgainst(
	git: (...args: string[]) => Promise<ExecResult>,
	head: string,
): Promise<number | NotAside> {
	const differs = await git(
		"diff-index",
		"--cached",
		"--raw",
		"--no-renames",
		"-z",
		head,
	);
	if (differs.code !== 0) {
		return { kept: `git couldn't compare it with its HEAD: ${said(differs)}` };
	}
	// Each entry is its modes and ids, a NUL, then its name and a NUL.
	const facts = differs.stdout
		.split("\0")
		.filter((part) => part.startsWith(":"));
	if (facts.some((fact) => fact.split(" ")[1] === "160000")) {
		return {
			kept: "it holds another repository, whose own work git would not read",
		};
	}
	return facts.length;
}

/**
 * The commits the tree's HEAD has stood at that no branch, remote or
 * tag holds, or why the tree is kept: more than a record keeps.
 */
async function onlyInReflog(
	git: (...args: string[]) => Promise<ExecResult>,
): Promise<string[] | string> {
	// A tree with no reflog answers 0 and says nothing; a git that
	// failed has not said its reflog is empty.
	const reflog = await git("reflog", "--format=%H", "HEAD");
	if (reflog.code !== 0) return `git can't read its reflog: ${said(reflog)}`;
	const been = [
		...new Set(reflog.stdout.split("\n").filter((line) => line !== "")),
	];
	if (been.length === 0) return [];
	if (been.length > REFLOG_MOST) {
		return `its HEAD has stood at more than ${REFLOG_MOST} commits, more than are read`;
	}
	const alone = await git(
		"rev-list",
		"--ignore-missing",
		`--max-count=${ALONE_MOST + 1}`,
		...been,
		"--not",
		"--branches",
		"--remotes",
		"--tags",
	);
	if (alone.code !== 0) {
		return `git can't say which commits only its reflog holds: ${said(alone)}`;
	}
	const commits = alone.stdout.split("\n").filter((line) => line !== "");
	return commits.length > ALONE_MOST
		? `more than ${ALONE_MOST} commits are held by its reflog alone, more than a record keeps`
		: commits;
}

/**
 * A commit of the index as it stands, on `parents`, saying `what` of
 * the tree at `path`; or why git made none.
 */
async function commitOf(
	git: (...args: string[]) => Promise<ExecResult>,
	what: string,
	path: string,
	parents: readonly string[],
): Promise<string | NotAside> {
	const tree = await git("write-tree");
	if (tree.code !== 0) {
		return { kept: `git couldn't write ${what} it: ${said(tree)}` };
	}
	const commit = await git(
		...BY,
		"commit-tree",
		"--no-gpg-sign",
		tree.stdout.trim(),
		...parents.flatMap((parent) => ["-p", parent]),
		"-m",
		`${what} ${path}`,
	);
	return commit.code === 0
		? commit.stdout.trim()
		: { kept: `git couldn't write ${what} it: ${said(commit)}` };
}

/**
 * Git's arguments that bring the tree back: cut it again at the
 * commit it stood at, write every file it held, stage what was
 * staged, then stand it on its branch again where it stood on one.
 * In that order: the files are written from a commit that holds the
 * unstaged ones too, and the tree is cut at the commit, on no branch,
 * so it comes back where its branch has moved or gone since.
 */
function restoreWords(
	ask: AsideAsk,
	branch: string | undefined,
	head: string,
): string[][] {
	const ref = "REF";
	return [
		["-C", ask.main, "worktree", "add", "--detach", ask.path, head],
		["-C", ask.path, "restore", `--source=${ref}^1`, "--worktree", "--", "."],
		["-C", ask.path, "restore", `--source=${ref}^1^2`, "--staged", "--", "."],
		...(branch === undefined ? [] : [["-C", ask.path, "switch", branch]]),
	];
}

/** `word` as a POSIX shell reads it back whole, whatever it holds. */
function quoted(word: string): string {
	return /^[A-Za-z0-9_@%+=:,./-]+$/.test(word)
		? word
		: `'${word.replaceAll("'", "'\\''")}'`;
}

/** The most quests a record names as having claimed its tree. */
const QUESTS_MOST = 8;

/**
 * The record's line of a tree a quest claimed: which quests, each a
 * name another wrote and so said on this line alone, and the word
 * their claim was counted spent by.
 */
function claimSaid(claim: NonNullable<AsideAsk["claim"]>): string {
	const named = claim.quests
		.slice(0, QUESTS_MOST)
		.map((quest) => plainWords(quest));
	const more = claim.quests.length - named.length;
	const quests = [...named, ...(more > 0 ? [`${more} more`] : [])].join(", ");
	return `A quest claimed it${quests === "" ? "" : ` (${quests})`}, and its work went aside because ${claim.by}.`;
}

/** The record a put-aside commit carries as its message. */
function recordOf(
	ask: AsideAsk,
	branch: string | undefined,
	head: string,
	restore: readonly string[][],
): string {
	return [
		`the work of ${ask.path}, put aside`,
		"",
		`pi's sweep removed this ended worktree on ${new Date(ask.now).toISOString()}.`,
		`It was kept until then because ${ask.why}.`,
		...(ask.claim === undefined ? [] : [claimSaid(ask.claim)]),
		`It stood ${branch === undefined ? "on no branch" : `on ${branch}`}, at ${head}.`,
		"",
		"This commit's tree is every file it held, ignored ones included",
		"but for what a build makes again. Its first parent is the same on",
		"the commit it stood at, and that one's second parent is what was",
		"staged. The other parents are commits only its reflog held.",
		"",
		"To bring it back, with REF the ref that names this commit:",
		"",
		...restore.map((args) => `    git ${args.map(quoted).join(" ")}`),
		"",
		...(branch === undefined
			? []
			: [
					"Where its branch has gone since, the last of those is switch -c",
					"in place of switch, which makes the branch again where it stood.",
				]),
		"Then delete the ref: git update-ref -d REF",
	].join("\n");
}

/** `now` as a ref's name may carry it: the day and the time, in UTC. */
function stampOf(now: number): string {
	return new Date(now)
		.toISOString()
		.replace(/\.\d+Z$/, "Z")
		.replace(/[-:]/g, "");
}

/** `name` with every character a ref's name may not hold made a dash. */
function safe(name: string): string {
	return name.replace(/[^A-Za-z0-9_]+/g, "-").replace(/^-+|-+$/g, "") || "tree";
}

/**
 * Whether the file at `path`, or any below it where it is a folder,
 * was changed after `since`: a folder git ignores whole is listed as
 * one name, and its own time moves only as names come and go in it.
 */
function changedUnder(path: string, since: number): boolean {
	const waiting = [path];
	for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
		try {
			const stat = lstatSync(next);
			if (stat.mtimeMs > since) return true;
			if (!stat.isDirectory()) continue;
			for (const name of readdirSync(next)) waiting.push(join(next, name));
		} catch {
			// Gone since it was listed: nothing of it changed.
		}
	}
	return false;
}

/** Whether the file at `path` was changed after `since`; one not there was not. */
function changedSince(path: string, since: number): boolean {
	try {
		return lstatSync(path).mtimeMs > since;
	} catch {
		return false;
	}
}

/**
 * The bytes of the file at `path`, or of every file under it, counted
 * no further than just past `most`.
 */
function bytesUnder(path: string, most: number): number {
	let bytes = 0;
	const waiting = [path];
	while (waiting.length > 0 && bytes <= most) {
		const next = waiting.pop();
		if (next === undefined) break;
		try {
			const stat = lstatSync(next);
			if (!stat.isDirectory()) {
				bytes += stat.size;
				continue;
			}
			for (const name of readdirSync(next)) waiting.push(join(next, name));
		} catch {
			// Gone since it was listed: it has no bytes to hold.
		}
	}
	return bytes;
}

/**
 * Write `bytes` as the file at `path`, whole or not at all: under a
 * name nobody can guess and only where nothing stands, then renamed
 * over it, so a link left at either name is never written through.
 */
function writeWhole(path: string, bytes: Buffer): void {
	const next = `${path}.${randomBytes(8).toString("hex")}.back`;
	const fd = openSync(next, "wx", 0o600);
	try {
		try {
			writeSync(fd, bytes);
		} finally {
			closeSync(fd);
		}
		renameSync(next, path);
	} catch (error) {
		rmSync(next, { force: true });
		throw error;
	}
}

function present(path: string): boolean {
	return existsSync(path);
}

/** What a failed git said, on whichever stream, as one plain line. */
function said(result: ExecResult): string {
	const words = result.stderr.trim() || result.stdout.trim();
	return plainWords(words === "" ? `exit ${result.code}` : words);
}
