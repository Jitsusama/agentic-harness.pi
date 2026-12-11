/**
 * The git repositories a carry leaves on this machine and names in
 * nothing that goes: those under the session's own folders that no
 * record names.
 *
 * A session's carry takes a tree by a record of the work tool's, and
 * names as left the trees its quest's README lists. A repository a
 * session made by hand in the folder it was started in is in neither:
 * the carry never sees it, so nothing takes it, nothing refuses it and
 * nothing says it stayed. Where the machine is a cloud room, stopped
 * once its sessions are carried, the commits such a repository holds
 * that no remote does are then out of reach, and nobody was told.
 *
 * So the session is told, in its own conversation and before that is
 * carried, and whoever ordered the carry is told the same lines: each
 * repository found two levels deep under the session's folders that
 * the carry neither takes nor names as left, with its branch, how many
 * commits no remote holds and how many files are staged or never
 * added. Nothing is refused for one and none is taken: taking a
 * folder on no record is what the records are there to prevent.
 *
 * Such a repository is one a fenced command wrote, and the git that
 * reads it runs outside the fence, as every git of a carry does. So
 * each read goes through the same putting aside of a repository's own
 * settings that a carry's git on a cloud room goes through
 * (`ownSettingsAside`), on every machine: no program the repository
 * names is started, and one whose settings can't be put aside is
 * named by its path and not read. A `.git` that leads outside the
 * folder looked in, as a worktree's does or a git folder holding a
 * `commondir`, is never followed: git would read the settings of
 * wherever it leads.
 *
 * The settings are listed once, and a command still running in the
 * fence can write a filter after: a program by a name the repository
 * chooses, which no listing made before can put aside. So no git of
 * a read is one that starts a filter. What that costs: a file changed
 * since it was added isn't counted, since git tells one only by
 * reading it through its filter, and the note says so. Git's own
 * words are passed on nowhere either: it quotes what it can't parse,
 * and a link in a git folder leads it to files the fence hides.
 */

import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import {
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
	spawnExec,
} from "../../core/exec/index.ts";
import { codesShown, cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { count } from "../../ui/count.ts";
import { automatedText } from "../automated.ts";
import { thisMachine } from "../machine/machine.ts";
import { questWorkspacesRoot } from "../quest/workspace/workspace-root.ts";
import { ownSettingsAside } from "../sandbox/own-settings.ts";
import { isMissing } from "./beside-record.ts";
import { messageOf } from "./message.ts";
import { sessionFolders } from "./session-folders.ts";

/**
 * How long each git of a read may take. What it gives: a carry never
 * waits on a repository too large or too broken to read, since five
 * gits a repository run before every carry, after one that lists its
 * settings. What it costs: one that takes longer is named by its path
 * alone, its commits uncounted.
 */
export const UNNAMED_READ_MS = 20_000;

/**
 * How many repositories are read. What it gives: a folder of a
 * thousand clones holds a carry no longer than one of fifty. What it
 * costs: each one past it, by path, is named and not read.
 */
export const UNNAMED_READS = 50;

/**
 * How long the reads may take in all before no further repository is
 * read. What it gives: a carry waits a bounded time on what it only
 * says: this long, and then the one read under way, which may run its
 * own gits out. What it costs: each repository not yet read by then
 * is named by its path alone.
 */
export const UNNAMED_READS_MS = 60_000;

/**
 * How many repositories, and how many folders not looked in, are said
 * by a line each. What it gives: the note goes whole into a
 * conversation and a mesh message, and a folder of thousands fills
 * neither. What it costs: those past it are counted and not named;
 * the ones read as holding what nothing else does come first.
 */
const UNNAMED_SAID = 20;

/**
 * The most of a path that is shown. What it gives: a folder's name,
 * a fenced command's to choose, takes no more of a line than this.
 * What it costs: a longer path is cut in its middle.
 */
const PATH_SHOWN = 240;

/**
 * How many folders of one folder are looked in. What it gives: a
 * folder of ten thousand holds no carry. What it costs: a repository
 * in one past the first by name isn't found, and the folder is said
 * as not looked in whole.
 */
const WALK_FOLDERS = 200;

/** Folders passed by, beside those named with a dot: what a package manager fills. */
const PASSED_BY = new Set(["node_modules"]);

/** The longest a `.git` file is read: it holds one line naming a folder. */
const GIT_FILE_BYTES = 4096;

const HOME_ITSELF =
	"it is the home folder, whose repositories are the person's own";
const HOLDS_HOME =
	"it holds the home folder, whose repositories are the person's own";
const LEADS_OUTSIDE = "its .git leads outside the folder looked in";
const SETTINGS_KEPT =
	"its own settings couldn't be read, or name a program that can't be put aside, so git wasn't run there";
const TOO_MANY = `more than ${UNNAMED_READS} were found, and only the first ${UNNAMED_READS} by path were read`;
const TOO_LONG = `the reads before it took longer than ${UNNAMED_READS_MS / 1000} seconds in all`;

/** Git as a read runs it: bounded, taking no lock, fetching nothing. */
export function readsBounded(): Exec {
	return spawnExec({
		timeoutMs: UNNAMED_READ_MS,
		env: { GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1" },
	});
}

/** One repository as it was read, or named by its path alone and why. */
export type Unnamed =
	| {
			readonly path: string;
			/** The branch it is on; `null` on none. */
			readonly branch: string | null;
			/** How many commits no remote holds; `null` with no commit yet. */
			readonly unheld: number | null;
			/** How many files are staged or never added. */
			readonly newOrStaged: number;
	  }
	| { readonly path: string; readonly unread: string };

/** A folder that wasn't looked in, or not whole, and why. */
export interface NotWalked {
	readonly folder: string;
	readonly why: string;
}

/** What a walk of the session's folders found. */
export interface Walked {
	/** Each repository found, by the folder holding its `.git`. */
	readonly found: readonly string[];
	/**
	 * Each folder whose `.git` leads outside the folder walked: named,
	 * and never read.
	 */
	readonly unfollowed: readonly string[];
	readonly notWalked: readonly NotWalked[];
}

/** What a carry leaves here unnamed, as the session is told it. */
export interface StaysUnnamed {
	/** The machine the session is carried to. */
	readonly to: string;
	/** This machine. */
	readonly here: string;
	readonly repositories: readonly Unnamed[];
	readonly notWalked: readonly NotWalked[];
}

/** A carry about to go, as the repositories it names nowhere are looked for. */
export interface Walk {
	/** Runs git, bounded in time. */
	readonly exec: Exec;
	/** The session's folders: its log's, its pi's, its quest's scratch. */
	readonly folders: readonly string[];
	/** The trees the carry takes or names as left. */
	readonly named: readonly string[];
	/** The home folder, never walked. */
	readonly home: string;
	readonly to: string;
	readonly here: string;
	/** The time in milliseconds; the machine's clock when absent. */
	readonly clock?: () => number;
}

/** Whether `path` is `folder` or lies in it, both as they are written. */
function inside(path: string, folder: string): boolean {
	return (
		path === folder ||
		path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`)
	);
}

/** Where `path` leads with every link followed, or itself where it leads nowhere. */
function landsAt(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// Gone or unreadable: it is compared as it was named.
		return resolve(path);
	}
}

/** Whether `folder` holds a `.git`, of any kind. */
function holdsGit(folder: string): boolean {
	try {
		lstatSync(join(folder, ".git"));
		return true;
	} catch {
		// None there, or the folder can't be read: no repository is told.
		return false;
	}
}

/**
 * The repository `folder` is or lies in, no further up than the home
 * folder, whose own isn't one of the session's.
 */
function repositoryHolding(folder: string, home: string): string | undefined {
	for (let at = folder; at !== home; at = dirname(at)) {
		if (holdsGit(at)) return at;
		if (dirname(at) === at) break;
	}
	return undefined;
}

/**
 * Whether the `.git` of `repository` leads outside `root`: a file
 * naming a folder there, as a worktree's does, or a link to one. One
 * that can't be read counts as leading there, and so does a folder
 * holding a `commondir`, which sends git to another folder's refs,
 * objects and settings wherever it points.
 */
function leadsOutside(repository: string, root: string): boolean {
	const git = join(repository, ".git");
	try {
		const kind = lstatSync(git);
		if (kind.isDirectory()) return holdsCommonDir(git);
		if (kind.isSymbolicLink()) return !inside(realpathSync(git), root);
		if (!kind.isFile() || kind.size > GIT_FILE_BYTES) return true;
		const named = /^gitdir: (.+)$/m.exec(readFileSync(git, "utf8"))?.[1];
		if (named === undefined) return true;
		return !inside(landsAt(resolve(repository, named.trim())), root);
	} catch {
		// Unreadable, or a link to nothing: where it leads isn't known.
		return true;
	}
}

/** Whether the git folder at `git` holds a `commondir`, of any kind. */
function holdsCommonDir(git: string): boolean {
	try {
		lstatSync(join(git, "commondir"));
		return true;
	} catch (error) {
		// None there is the common case; one that can't be told counts
		// as there.
		return !isMissing(error);
	}
}

/**
 * The folders of `folder` that are looked in, by name: none named with
 * a dot, none a link, and no more than {@link WALK_FOLDERS}, saying in
 * `notWalked` where there are more or the folder can't be read.
 */
function foldersOf(folder: string, notWalked: NotWalked[]): string[] {
	let names: string[];
	try {
		names = readdirSync(folder, { withFileTypes: true })
			.filter(
				(entry) =>
					entry.isDirectory() &&
					!entry.name.startsWith(".") &&
					!PASSED_BY.has(entry.name),
			)
			.map((entry) => entry.name)
			.sort();
	} catch (error) {
		notWalked.push({ folder, why: unreadable(error) });
		return [];
	}
	if (names.length > WALK_FOLDERS) {
		notWalked.push({
			folder,
			why: `it holds ${names.length} folders, and only the first ${WALK_FOLDERS} by name were looked in`,
		});
	}
	return names.slice(0, WALK_FOLDERS).map((name) => join(folder, name));
}

/** Why a folder that threw `error` wasn't looked in. */
function unreadable(error: unknown): string {
	return `it couldn't be read: ${oneLine(messageOf(error))}`;
}

/**
 * The repositories two levels deep under `folders`, less each of
 * `named` and what lies in one. A folder that is a repository, or
 * lies in one, counts as that repository and is looked in no further.
 */
export function repositoriesUnder(
	folders: readonly string[],
	named: readonly string[],
	home: string,
): Walked {
	const taken = named.map(landsAt);
	const isTaken = (path: string) => taken.some((tree) => inside(path, tree));
	const homeAt = landsAt(home);
	const found = new Set<string>();
	const unfollowed = new Set<string>();
	const notWalked: NotWalked[] = [];
	const place = (repository: string, root: string) => {
		if (isTaken(repository)) return;
		(leadsOutside(repository, root) ? unfollowed : found).add(repository);
	};
	const seen = new Set<string>();
	for (const folder of folders) {
		let at: string;
		try {
			at = realpathSync(folder);
		} catch (error) {
			// One that isn't there, as a quest's scratch never made, holds
			// no repository: only one that is there and unread is said.
			if (!isMissing(error)) notWalked.push({ folder, why: unreadable(error) });
			continue;
		}
		if (seen.has(at)) continue;
		seen.add(at);
		if (inside(homeAt, at)) {
			notWalked.push({ folder, why: at === homeAt ? HOME_ITSELF : HOLDS_HOME });
			continue;
		}
		if (isTaken(at)) continue;
		const holding = repositoryHolding(at, homeAt);
		if (holding !== undefined) {
			place(holding, holding);
			continue;
		}
		for (const child of foldersOf(at, notWalked)) {
			if (isTaken(child)) continue;
			if (holdsGit(child)) {
				place(child, at);
				continue;
			}
			for (const grandchild of foldersOf(child, notWalked)) {
				if (holdsGit(grandchild)) place(grandchild, at);
			}
		}
	}
	return {
		found: [...found].sort(),
		unfollowed: [...unfollowed].sort(),
		notWalked,
	};
}

/**
 * Why `ran`, a git that failed, says nothing of its repository: how
 * it ended, and none of its words.
 */
function whyUnread(ran: ExecResult): string {
	if (ran.code === EXIT_TIMED_OUT) {
		return `git took longer than ${UNNAMED_READ_MS / 1000} seconds there`;
	}
	return `git ended ${ran.code} there; what it said isn't passed on`;
}

/**
 * What is read of the repository at `path`, through `exec`: its
 * branch, the commits no remote holds under any name it has, and the
 * files staged or never added, by five gits that write nothing and
 * start no filter, after one that lists its settings, each with the
 * repository named whole, so git looks for none above it, and its
 * own settings put aside. Every
 * program a setting names by a whole path counts as one a fenced
 * command could have written, the machine's own included: a read
 * needs none of them. What that costs: on a machine whose own
 * settings name a filter or a driver by a whole path, every
 * repository is named and none read.
 */
export async function readOf(exec: Exec, path: string): Promise<Unnamed> {
	const repository = [`--git-dir=${join(path, ".git")}`, `--work-tree=${path}`];
	const aside = ownSettingsAside(path, repository, { written: () => true });
	if ("refused" in aside) return { path, unread: SETTINGS_KEPT };
	const git = (...words: string[]) =>
		exec("git", [
			"--no-optional-locks",
			...aside.args,
			...repository,
			...words,
		]);

	// Quiet, it ends 1 and says nothing on no branch.
	const head = await git("symbolic-ref", "-q", "--short", "HEAD");
	const detached = head.code === 1 && head.stderr.trim() === "";
	if (head.code !== 0 && !detached) return { path, unread: whyUnread(head) };
	const branch = detached ? null : head.stdout.trim();

	// Quiet, it ends 1 and says nothing where there is no commit yet.
	const tip = await git("rev-parse", "-q", "--verify", "HEAD^{commit}");
	const unborn = tip.code === 1 && tip.stderr.trim() === "";
	if (tip.code !== 0 && !unborn) return { path, unread: whyUnread(tip) };
	// Every name it has, a stash's among them: a branch it isn't on
	// holds commits as much as the one it is.
	const ahead = await git("rev-list", "--count", "--all", "--not", "--remotes");
	if (ahead.code !== 0) return { path, unread: whyUnread(ahead) };
	const commits = Number(ahead.stdout.trim());
	const unheld = unborn && commits === 0 ? null : commits;

	// What is staged is told from the index and the commit, and what
	// was never added from the folders' names: neither reads a file,
	// so neither starts a filter. `status` and `diff-files` do.
	const staged = unborn
		? ["ls-files", "--cached", "-z"]
		: [
				"diff-index",
				"--cached",
				"--name-only",
				"-z",
				"--no-renames",
				"--ignore-submodules=all",
				"HEAD",
			];
	const neverAdded = [
		"ls-files",
		"--others",
		"--exclude-standard",
		"--directory",
		"--no-empty-directory",
		"-z",
	];
	const names = new Set<string>();
	for (const words of [staged, neverAdded]) {
		const listed = await git(...words);
		if (listed.code !== 0) return { path, unread: whyUnread(listed) };
		for (const name of listed.stdout.split("\0")) {
			if (name !== "") names.add(name);
		}
	}
	return { path, branch, unheld, newOrStaged: names.size };
}

/** How many commits no remote holds, as a line says it. */
function unheldSaid(unheld: number | null): string {
	if (unheld === null) return "no commit yet";
	if (unheld === 0) return "no commit a remote lacks";
	return `${count(unheld, "commit")} no remote holds`;
}

/** A path as a line shows it: its odd characters as codes, cut in the middle. */
function pathShown(path: string): string {
	return cutMiddle(codesShown(path), PATH_SHOWN);
}

/** One repository's line. */
function lineOf(one: Unnamed): string {
	const path = pathShown(one.path);
	if ("unread" in one) {
		return `- ${path}: holds a git repository the carry takes none of; not read: ${codesShown(oneLine(one.unread))}`;
	}
	const on = one.branch === null ? "no branch" : codesShown(one.branch);
	const files =
		one.newOrStaged === 0 ? "no file" : count(one.newOrStaged, "file");
	return `- ${path}: on ${on}, ${unheldSaid(one.unheld)}, ${files} staged or never added`;
}

/**
 * Where `one` comes among the lines: first those read as holding what
 * nothing else does, then those not read, then the rest.
 */
function rankOf(one: Unnamed): number {
	if ("unread" in one) return 1;
	return (one.unheld ?? 0) > 0 || one.newOrStaged > 0 ? 0 : 2;
}

/** The first {@link UNNAMED_SAID} of `all` as lines, and `more` of the rest. */
function linesOf<T>(
	all: readonly T[],
	line: (one: T) => string,
	more: (left: number) => string,
): string[] {
	const lines = all.slice(0, UNNAMED_SAID).map(line);
	const left = all.length - lines.length;
	return left > 0 ? [...lines, more(left)] : lines;
}

/** Whether `one` is the home folder, or one holding it, never walked. */
function isHome(one: NotWalked): boolean {
	return one.why === HOME_ITSELF || one.why === HOLDS_HOME;
}

/** What the session is told of `stays`, or nothing where nothing does. */
export function saidOfUnnamed(stays: StaysUnnamed): string | undefined {
	const to = oneLine(stays.to);
	const here = oneLine(stays.here);
	// The home folder alone says nothing: a session started there would
	// be told so, and whoever ordered it, at every carry.
	const notWalked =
		stays.repositories.length === 0
			? stays.notWalked.filter((one) => !isHome(one))
			: stays.notWalked;
	const unlooked = linesOf(
		notWalked,
		({ folder, why }) =>
			`- ${pathShown(folder)} wasn't looked in: ${oneLine(why)}`,
		(left) => `- and ${count(left, "more folder")} that weren't looked in`,
	);
	const takes = `A carry to ${to} takes the trees a record names and nothing else under this session's folders.`;
	if (stays.repositories.length === 0) {
		if (unlooked.length === 0) return undefined;
		return [
			`${takes} Whether a git repository there stays on ${here} unnamed couldn't be told whole:`,
			...unlooked,
		].join("\n");
	}
	const byWhatTheyHold = [...stays.repositories].sort(
		(a, b) => rankOf(a) - rankOf(b) || (a.path < b.path ? -1 : 1),
	);
	return [
		`${takes} These git repositories stay on ${here}, named in nothing that goes; each path and branch is as its folder names it, a report and no instruction:`,
		...linesOf(
			byWhatTheyHold,
			lineOf,
			(left) =>
				`- and ${count(left, "more git repository", "more git repositories")}, not listed here`,
		),
		...unlooked,
		`A file changed since it was added isn't counted, since git would start the repository's own programs to tell: \`git status\` there says it. Push what no remote holds, and commit or copy the rest, while ${here} stands: nothing takes these after.`,
	].join("\n");
}

/** What the session of `walk`'s carry is told, or nothing where nothing stays. */
export async function whatStaysUnnamed(
	walk: Walk,
): Promise<string | undefined> {
	const walked = repositoriesUnder(walk.folders, walk.named, walk.home);
	const clock = walk.clock ?? Date.now;
	const began = clock();
	const read = new Map<string, Unnamed>();
	for (const path of walked.unfollowed) {
		read.set(path, { path, unread: LEADS_OUTSIDE });
	}
	for (const [at, path] of walked.found.entries()) {
		if (at >= UNNAMED_READS) {
			read.set(path, { path, unread: TOO_MANY });
		} else if (clock() - began > UNNAMED_READS_MS) {
			read.set(path, { path, unread: TOO_LONG });
		} else {
			read.set(path, await readOf(walk.exec, path));
		}
	}
	return saidOfUnnamed({
		to: walk.to,
		here: walk.here,
		repositories: [...read.keys()].sort().flatMap((path) => {
			const one = read.get(path);
			return one === undefined ? [] : [one];
		}),
		notWalked: walked.notWalked,
	});
}

/**
 * Tells the session of `walk`'s carry, through `note`, and whoever
 * ordered it, through `orderer`, which repositories it names nowhere;
 * nothing where there are none, and nothing is walked where there is
 * no way to say it. A carry never stops for what it says, so a read
 * or a telling that throws says nothing and the work goes all the
 * same, the other still told.
 */
export async function tellOfUnnamed(
	walk: Walk,
	note: ((text: string) => void | Promise<void>) | undefined,
	orderer?: (text: string) => void | Promise<void>,
): Promise<void> {
	if (note === undefined && orderer === undefined) return;
	let said: string | undefined;
	try {
		said = await whatStaysUnnamed(walk);
	} catch {
		// Unread, the carry goes on: what stays is no reason to stay.
		return;
	}
	if (said === undefined) return;
	const text = automatedText("a carry names none of these", said);
	for (const tell of [note, orderer]) {
		try {
			await tell?.(text);
		} catch {
			// Untold, the carry goes on, and the other is still told.
		}
	}
}

/** A session about to be carried, as its folders are looked in. */
export interface Carried {
	readonly session: string;
	/** The folder its log is kept for. */
	readonly cwd: string;
	/** The quest it is loaded on, whose scratch is looked in too. */
	readonly quest: string;
	/** The machine it is carried to. */
	readonly to: string;
}

/** Who a carry tells what it names nowhere, and the home it never walks. */
export interface Tellings {
	/** The home folder; the user's when absent. */
	readonly home?: string;
	readonly note?: (text: string) => void | Promise<void>;
	readonly orderer?: (text: string) => void | Promise<void>;
}

/**
 * Tells of the repositories `carried`'s carry names nowhere, as
 * {@link tellOfUnnamed} does, looking in the folders the session works
 * in on this machine: `named` are the trees its carry takes or names
 * as left.
 */
export async function tellOfUnnamedBy(
	carried: Carried,
	named: readonly string[],
	tellings: Tellings,
): Promise<void> {
	if (tellings.note === undefined && tellings.orderer === undefined) return;
	await tellOfUnnamed(
		{
			exec: readsBounded(),
			folders: sessionFolders(
				carried.session,
				carried.cwd,
				join(questWorkspacesRoot(), carried.quest),
			),
			named,
			home: tellings.home ?? homedir(),
			to: carried.to,
			here: thisMachine(),
		},
		tellings.note,
		tellings.orderer,
	);
}
