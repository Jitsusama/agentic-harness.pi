/**
 * The .pi code a carry brought to a tree that its repository's trunk
 * doesn't hold, and the mark an arrival leaves of it.
 *
 * A carry can put a tree in a checkout under home, which pi may hold a
 * yes for, and a plain pi started there would run what the tree's .pi
 * holds outside the fence: the carry's bundle and changes come from a
 * handover folder a fenced session can write. But a .pi that is the
 * repository's own is the person's code, and leaving it out at every
 * carry home would cost them their skills, prompts and settings for
 * nothing. So an arrival compares: the files of any folder's .pi code
 * (folder-code.ts) that the tree holds, committed or not, past the
 * commit its head shares with the trunk the checkout itself tracks,
 * and those the carried changes write. Only those are marked, by name,
 * and a plain pi answers no only for a folder whose own .pi still holds
 * one (extensions/work-integration/tree-trust.ts).
 *
 * The trunk is origin's as this checkout reads it: the branch its
 * `origin/HEAD` names, or where it names none, the one origin itself
 * says is its trunk when asked. It is never guessed by a name such as
 * main, which any session that pushes branches can give one, and each
 * ref is read as written, never as a branch of the tree's own that the
 * done file named after it. Where no trunk can be read, or the head
 * shares no commit with it, nothing tells the carry's code from the
 * repository's, and the tree is marked whole: every code entry a folder
 * holds counts.
 *
 * A mark only grows at an arrival, since what an earlier carry brought
 * may still stand on another branch or in a file git doesn't track.
 * Only the person's `--approve` takes from it, for the folder they gave
 * it in: that is the .pi pi then loaded.
 *
 * The mark is the arrival's own, under the work state beside the
 * broker's records and never one of them: a sweep removes the trees
 * those name. A fenced command can't write it, since the fence keeps
 * pi's state from it.
 *
 * Not told apart, so still open:
 * - code outside any .pi that the trunk's own .pi runs: a file an
 *   extension imports, a path its settings name, a command its
 *   mcp.json starts, or what a .pi entry links to. A carry that
 *   changes only those is marked as having brought nothing;
 * - a tree cloned here from an origin only the done file names, whose
 *   trunk is then that origin's to say;
 * - what anything but a carry writes into the checkout afterwards, the
 *   arrived session's own commands among it: a brought file renamed
 *   is no longer the file marked;
 * - an arrival stopped between placing the tree and marking it;
 * - a trunk ref older than the tree's base reads the trunk's own
 *   later .pi changes as brought, and a mark is not read against the
 *   trunk again once the branch has merged: each costs one line and
 *   one `--approve`;
 * - a tree marked whole because it couldn't be read stays whole when
 *   a later arrival reads it, until each folder is approved;
 * - names are told apart by their folded form, so two that differ
 *   only by case on a disk that keeps case are lifted as one, and a
 *   code point a disk drops from names isn't folded away;
 * - a branch named HEAD pushed to origin is read as no trunk by the
 *   git this was run on, and older gits are unchecked.
 * The extension's README lists the rest.
 */

import { createHash, randomUUID } from "node:crypto";
import {
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { isGone } from "../files/errno.ts";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { CODE_ENTRIES, codeHeld } from "./folder-code.ts";

/**
 * What a carry brought of a tree's .pi code: the files, each as its
 * place in the tree, or why every code entry counts whole.
 */
export type Brought =
	| { readonly files: readonly string[] }
	| { readonly whole: string };

/** What git answers a command with. */
interface GitSaid {
	readonly code: number;
	readonly stdout: string;
	readonly stderr: string;
}

/** git run in the tree, as an arrival hears it. */
export type BroughtGit = (...args: string[]) => Promise<GitSaid>;

/** The most files a mark keeps by name; a tree with more is marked whole. */
export const MOST_BROUGHT = 200;

/** The ref a checkout keeps origin's trunk under. */
const ORIGINS_HEAD = "refs/remotes/origin/HEAD";

/** Every path with a `.pi` in it, at any depth, as git matches them. */
const IN_A_PI = [":(glob,icase)**/.pi", ":(glob,icase)**/.pi/**"];

/** The entries of a .pi that count as code, in small letters. */
const CODE = new Set<string>([...CODE_ENTRIES, "settings.json"]);

/** Where arrivals keep their marks. */
export function broughtDir(): string {
	return join(stateDir("work"), "brought");
}

/**
 * `name` as a disk without case compares names, or more loosely: its
 * compatibility form in small letters, so that a letter such a disk
 * takes for a plain one, as the long s for an s, reads as that one.
 */
function folded(name: string): string {
	return name.normalize("NFKC").toLowerCase();
}

/**
 * Whether `file`, a path in a tree, is some folder's .pi code: the .pi
 * itself where it is a file or a link, or anything at or under one of
 * its code entries. Read without case, as a disk without case would.
 */
function isPiCode(file: string): boolean {
	const parts = folded(file).split("/");
	return parts.some(
		(part, at) =>
			part === ".pi" &&
			(at === parts.length - 1 || CODE.has(parts[at + 1] ?? "")),
	);
}

/** The longest a failed git's words run in a reason. */
const MOST_SAID = 200;

/** A line of git's that holds a server's own words, or git's advice. */
const NOT_GITS_OWN = /^\s*(remote|hint):|\bremote error:/u;

/**
 * What a failed git said, on one line and in quotes, without what a
 * screen would act on: its words may quote a file the carry wrote, and
 * they are read beside the ask to approve. What origin's server said
 * and git's hints are left out, since whoever holds origin writes the
 * first.
 */
function saidBy(git: GitSaid): string {
	const words = git.stderr
		.split("\n")
		.filter((line) => !NOT_GITS_OWN.test(line))
		.join(" ")
		.replace(/[^\x20-\x7e]+/gu, " ")
		.replace(/["\\]/gu, "'")
		.replace(/ +/gu, " ")
		.trim();
	if (words === "") return `it ended ${git.code}`;
	return `"${words.length > MOST_SAID ? `${words.slice(0, MOST_SAID)}...` : words}"`;
}

/** A trunk read: the commit it is at and how it is said, or why not. */
type Trunk =
	| { readonly commit: string; readonly name: string }
	| { readonly whole: string };

/**
 * The commit the ref `ref` is at, read as written and never as a
 * branch or tag whose name it is; nothing where no such ref stands.
 */
async function commitAt(
	git: BroughtGit,
	ref: string,
): Promise<string | undefined | { whole: string }> {
	const read = await git(
		"for-each-ref",
		"--format=%(objectname) %(refname)",
		ref,
	);
	if (read.code !== 0) {
		return {
			whole: `git couldn't read its repository's trunk: ${saidBy(read)}`,
		};
	}
	// A pattern also matches every ref under it, so only its own line counts.
	for (const line of read.stdout.split("\n")) {
		const [commit, name] = line.trim().split(" ");
		if (name === ref && commit !== undefined) return commit;
	}
	return undefined;
}

/**
 * The branch the `ref: <target>\tHEAD` line of an `ls-remote --symref`
 * names, if any. Only HEAD's own line counts. The carry's own reading
 * of that line is not used here: the fence reaches into no carry.
 */
function headIn(said: string): string | undefined {
	for (const line of said.split("\n")) {
		if (!line.startsWith("ref: ")) continue;
		const [target, ref] = line.slice("ref: ".length).trim().split(/\s+/u);
		if (ref === "HEAD" && target?.startsWith("refs/heads/")) {
			return target.slice("refs/heads/".length);
		}
	}
	return undefined;
}

/**
 * Origin's trunk as the checkout holds it: what `origin/HEAD` is at,
 * or where the checkout names none, the branch origin says when
 * `asks` asks it. Where `keeps`, that answer is written as the
 * checkout's `origin/HEAD`, as a clone of origin would have, so origin
 * is asked once for a tree and not at each arrival.
 */
async function trunkOf(
	git: BroughtGit,
	asks: BroughtGit,
	keeps: boolean,
): Promise<Trunk> {
	const head = await commitAt(git, ORIGINS_HEAD);
	if (typeof head === "object") return head;
	if (head !== undefined) {
		const named = await git("symbolic-ref", "-q", ORIGINS_HEAD);
		const name = named.code === 0 ? named.stdout.trim() : "";
		return {
			commit: head,
			name: (name === "" ? ORIGINS_HEAD : name).slice("refs/remotes/".length),
		};
	}
	const asked = await asks("ls-remote", "--symref", "origin", "HEAD");
	if (asked.code !== 0) {
		return {
			whole: `its origin wouldn't say which branch is its trunk (${saidBy(asked)})`,
		};
	}
	const branch = headIn(asked.stdout);
	if (branch === undefined) {
		return { whole: "its origin names no branch as its trunk" };
	}
	const ref = `refs/remotes/origin/${branch}`;
	const at = await commitAt(git, ref);
	if (typeof at === "object") return at;
	if (at === undefined) {
		return {
			whole: `its origin's trunk (${plain(branch)}) isn't fetched here`,
		};
	}
	// One that can't be written is asked for again at the next arrival.
	if (keeps) await git("symbolic-ref", ORIGINS_HEAD, ref);
	return { commit: at, name: `origin/${branch}` };
}

/** The commit `head` shares with the trunk, or why the tree counts whole. */
async function sharedWith(
	git: BroughtGit,
	head: string,
	trunk: { readonly commit: string; readonly name: string },
): Promise<string | { whole: string }> {
	const shared = await git("merge-base", head, trunk.commit);
	if (shared.code === 0) return shared.stdout.trim();
	// git answers 1 and says nothing where there is none.
	return {
		whole:
			shared.code === 1 && shared.stderr.trim() === ""
				? `its head shares no commit with its repository's trunk (${plain(trunk.name)})`
				: `git couldn't find the commit it shares with its repository's trunk: ${saidBy(shared)}`,
	};
}

/** How the tree stands that is read for what a carry brought. */
interface Standing {
	/** Whether the file at this place in the tree is there; all by default. */
	readonly stands?: (file: string) => boolean;
	/** Whether the arrival made the tree, so nothing else put a file there. */
	readonly made?: boolean;
	/**
	 * The carried head, where the checkout's own may not have moved to
	 * it: a checkout that ended partway wrote files of it all the same.
	 */
	readonly carried?: string;
	/** Whether the trunk origin names is kept as the checkout's; not by default. */
	readonly keeps?: boolean;
}

/** The names in git's NUL-ended listing `said`. */
function namesIn(said: string): string[] {
	return said.split("\0").filter((name) => name !== "");
}

/**
 * What the carry brought of the tree's .pi code, read once the tree
 * stands as carried: what it holds, committed or not, past the commit
 * its head shares with origin's trunk, and what the changes in `patch`
 * write. The tree is read as well as the patch, since the handover the
 * patch lies in is a fenced session's to write again, and the patch as
 * well as the tree, since a file git ignores shows in no listing.
 * Origin is asked through `asks`, and only where the checkout doesn't
 * name its trunk.
 *
 * A file the changes name counts only where it `stands`: one they took
 * out is its trunk's own once restored. In a tree the arrival `made`
 * nothing else ever put a file, so one git ignores is the carry's
 * whatever the changes name now; in a tree that stood, such a file may
 * be the person's own, and only the changes say which the carry wrote.
 * Where the checkout's head may not be the `carried` one, that head's
 * commits are read as well: the files a checkout wrote before it ended
 * may be ones git ignores there, which no listing of the tree shows.
 */
export async function codeBrought(
	git: BroughtGit,
	patch?: string,
	asks: BroughtGit = git,
	{ stands = () => true, made = false, carried, keeps = false }: Standing = {},
): Promise<Brought> {
	const trunk = await trunkOf(git, asks, keeps);
	if ("whole" in trunk) return trunk;
	const base = await sharedWith(git, "HEAD", trunk);
	if (typeof base === "object") return base;
	const past = [
		"diff",
		"--name-only",
		"-z",
		// Each file under the name it now has, whatever the person's git
		// is set to pair up.
		"--no-renames",
		"--no-ext-diff",
		"--diff-filter=d",
	];
	const found: string[] = [];
	// Its commits, then the files as they stand, which a sparse tree
	// doesn't all hold.
	const compared = [[base, "HEAD"], [base]];
	if (carried !== undefined) {
		const before = await sharedWith(git, carried, trunk);
		if (typeof before === "object") return before;
		compared.push([before, carried]);
	}
	for (const between of compared) {
		const changed = await git(...past, ...between, "--", ...IN_A_PI);
		if (changed.code !== 0) {
			return {
				whole: `git couldn't compare it with its repository's trunk: ${saidBy(changed)}`,
			};
		}
		found.push(...namesIn(changed.stdout));
	}
	const untracked = await git(
		"ls-files",
		"--others",
		...(made ? [] : ["--exclude-standard"]),
		"-z",
		"--",
		...IN_A_PI,
	);
	if (untracked.code !== 0) {
		return {
			whole: `git couldn't list the files it holds that git doesn't track: ${saidBy(untracked)}`,
		};
	}
	found.push(...namesIn(untracked.stdout));
	if (patch !== undefined) {
		const read = await git("apply", "--numstat", "-z", patch);
		if (read.code !== 0) {
			return {
				whole: `git couldn't read the changes the carry brought: ${saidBy(read)}`,
			};
		}
		// Each is "added, removed, name", and a rename is said by its new name.
		for (const row of namesIn(read.stdout)) {
			const file = row.split("\t").slice(2).join("\t");
			if (stands(file)) found.push(file);
		}
	}
	const files = [...new Set(found.filter(isPiCode))].sort();
	return files.length > MOST_BROUGHT
		? {
				whole: `the carry brought ${files.length} files of .pi code, more than the ${MOST_BROUGHT} kept by name`,
			}
		: { files };
}

/**
 * `folder` as the disk names it, in the case the disk keeps, or as
 * written where the disk can't say.
 */
function asNamed(folder: string): string {
	try {
		return realpathSync.native(folder);
	} catch {
		// Gone or unreadable: its written form is all there is to compare.
		return resolve(folder);
	}
}

/** The mark's file for the tree the disk names `tree`. */
function markOf(tree: string, dir: string): string {
	return join(dir, `${createHash("sha256").update(tree).digest("hex")}.json`);
}

/** Whether anything stands at `path`. */
function there(path: string): boolean {
	try {
		return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
	} catch (error) {
		// Unreadable counts as there: pi may still load what lies behind it.
		return !isGone(error);
	}
}

/**
 * A mark as kept: the tree it is of; the files its carries brought;
 * why every entry counts, where one of them couldn't be read by its
 * files; the folders, each as its place in the tree, the person
 * approved while it counted whole; and when its last carry came.
 */
interface Mark {
	readonly tree: string;
	readonly files: readonly string[];
	readonly whole?: string;
	readonly lifted: readonly string[];
	readonly at: number;
}

/** Why a mark that can't be read counts whole. */
const UNREAD = "the mark its arrival left of what was brought can't be read";

/** `said` where it is a list of strings, else nothing. */
function strings(said: unknown): string[] | undefined {
	return Array.isArray(said) &&
		said.every((one): one is string => typeof one === "string")
		? said
		: undefined;
}

/**
 * The mark at `file`, which is of `tree`: one that counts whole where
 * it can't be read, since an arrival left it for a reason.
 */
function readMark(file: string, tree: string): Mark {
	const unread: Mark = { tree, files: [], whole: UNREAD, lifted: [], at: 0 };
	try {
		const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
		if (!isRecord(parsed) || typeof parsed.tree !== "string") return unread;
		const { whole } = parsed;
		const files = strings(parsed.files);
		const lifted = strings(parsed.lifted);
		// One part out of shape, or left out, leaves nothing to trust the
		// rest by: an arrival writes every part.
		if (files === undefined || lifted === undefined) return unread;
		if (whole !== undefined && typeof whole !== "string") return unread;
		if (typeof parsed.at !== "number") return unread;
		return {
			tree: parsed.tree,
			files,
			...(whole === undefined ? {} : { whole }),
			lifted,
			at: parsed.at,
		};
	} catch {
		return unread;
	}
}

/**
 * The names in the marks' folder `dir`: none where it can't be listed,
 * as where no arrival ever left a mark, so a pi that can't read its
 * own state leaves no folder's .pi out for it.
 */
function marksIn(dir: string): Set<string> {
	try {
		return new Set(readdirSync(dir));
	} catch {
		return new Set();
	}
}

/** Writes `mark` at `file`, beside and renamed, so a reader never finds half of one. */
function writeMark(file: string, mark: Mark): void {
	const writing = `${file}.${randomUUID()}${WRITING}`;
	writeFileSync(writing, `${JSON.stringify(mark)}\n`);
	renameSync(writing, file);
}

/** What a mark being written ends in. */
const WRITING = ".writing";

/** How long a half-written mark is left for the arrival writing it. */
const WRITING_MS = 60_000;

/**
 * How long after its last carry came a tree that isn't there counts as
 * gone for good: one on a disk that isn't there just now reads as gone
 * too, and its mark is all that says its code was brought.
 */
export const GONE_FOR_GOOD_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Drops the marks in `dir` of trees long gone, and marks left half
 * written long ago. Nothing it fails at is this arrival's to answer
 * for.
 */
function tidy(dir: string, now: number): void {
	try {
		for (const name of readdirSync(dir)) {
			const other = join(dir, name);
			if (name.endsWith(WRITING)) {
				const half = statSync(other, { throwIfNoEntry: false });
				if (half !== undefined && now - half.mtimeMs > WRITING_MS) {
					rmSync(other, { force: true });
				}
				continue;
			}
			const read = readMark(other, "");
			const long = now - read.at > GONE_FOR_GOOD_MS;
			if (read.tree !== "" && long && !there(read.tree)) {
				rmSync(other, { force: true });
			}
		}
	} catch {
		// Another tree's mark that can't be tidied costs this one nothing.
	}
}

/**
 * Leaves the arrival's mark of what a carry brought to `tree` at
 * `now`, beside what earlier carries brought there: a mark is never
 * made smaller by an arrival, since what an earlier one brought may
 * still stand. A carry that brought nothing leaves the mark as it was,
 * and none where none stood. The marks of trees long gone are dropped
 * once this one is written.
 */
export function markBrought(
	tree: string,
	brought: Brought,
	dir: string = broughtDir(),
	now: number = Date.now(),
): void {
	if ("files" in brought && brought.files.length === 0) return;
	const named = asNamed(tree);
	const file = markOf(named, dir);
	mkdirSync(dir, { recursive: true });
	const earlier = there(file) ? readMark(file, named) : undefined;
	const files = [
		...new Set([
			...(earlier?.files ?? []),
			...("files" in brought ? brought.files : []),
		]),
	].sort();
	const many = files.length > MOST_BROUGHT;
	const whole =
		"whole" in brought
			? brought.whole
			: (earlier?.whole ??
				(many
					? `its carries brought ${files.length} files of .pi code, more than the ${MOST_BROUGHT} kept by name`
					: undefined));
	// A folder approved while the tree counted whole counts again once a
	// carry is marked whole after, or its names are dropped: its word was
	// on what stood then, and nothing kept says what came since.
	const lifted = "whole" in brought || many ? [] : (earlier?.lifted ?? []);
	writeMark(file, {
		tree: named,
		files: many ? [] : files,
		...(whole === undefined ? {} : { whole }),
		lifted,
		at: now,
	});
	tidy(dir, now);
}

/**
 * Marks `tree` with what its arrival found the carry brought, and
 * answers what a plain pi started at its root would now be told of it:
 * nothing where its own .pi holds none of that code.
 */
export function markArrived(
	tree: string,
	brought: Brought,
	dir: string = broughtDir(),
): Brought | undefined {
	markBrought(tree, brought, dir);
	const held = codeHeld(tree);
	return held.length === 0 ? undefined : broughtHeld(tree, held, dir);
}

/** The most brought files a line names before it counts the rest. */
const MOST_NAMED = 5;

/** The longest a name is said. */
const LONGEST_NAME = 120;

/**
 * `name` as a line says it: as it is where it holds only what a path
 * usually does, and otherwise cut, quoted and escaped, since a carry
 * chose it and a line is read by a person at a screen. One holding a
 * space is quoted, or the words after it would read as the line's own.
 */
function plain(name: string): string {
	if (name.length <= LONGEST_NAME && /^[\w./@+-]+$/u.test(name)) return name;
	const cut =
		name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME)}...` : name;
	return JSON.stringify(cut).replace(
		/[^\x20-\x7e]/gu,
		(one) => `\\u${(one.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`,
	);
}

/** The brought `files` as a line names them: all, or five and a count. */
export function namedBrought(files: readonly string[]): string {
	const named = files.map(plain);
	// One file counted saves no words over naming it.
	return named.length > MOST_NAMED + 1
		? `${named.slice(0, MOST_NAMED).join(", ")} and ${named.length - MOST_NAMED} more`
		: named.join(", ");
}

/** The marked tree `folder` is or lies in, as the disk names it, with its mark. */
function markedAbove(
	folder: string,
	dir: string,
): { file: string; mark: Mark; below: string } | undefined {
	const names = marksIn(dir);
	if (names.size === 0) return undefined;
	const from = asNamed(folder);
	let tree = from;
	for (;;) {
		const file = markOf(tree, dir);
		if (names.has(file.slice(dir.length + 1))) {
			return {
				file,
				mark: readMark(file, tree),
				below: relative(tree, from).split(sep).join("/"),
			};
		}
		const above = dirname(tree);
		if (above === tree) return undefined;
		tree = above;
	}
}

/** Whether `file`, folded, is or lies in the .pi of the folder at `below`. */
function inPiOf(file: string, below: string): boolean {
	const pi = folded(`${below === "" ? "" : `${below}/`}.pi`);
	return file === pi || file.startsWith(`${pi}/`);
}

/**
 * Lifts what a carry brought to `folder`'s own .pi from the mark of
 * the tree it is or lies in, as the person's `--approve` there does,
 * and whether anything was lifted. Only that folder's: it is the .pi
 * pi then loaded, and the rest of the tree stays marked. A mark an
 * arrival left after `began`, when the pi asking started, stays whole:
 * the person's word was on what stood when they gave it. So does the
 * name of a brought file that isn't there, as `stands` says: pi loaded
 * none of it, and it may stand again on another branch.
 */
export function liftBrought(
	folder: string,
	dir: string = broughtDir(),
	began: number = Number.POSITIVE_INFINITY,
	stands: (path: string) => boolean = there,
): boolean {
	const marked = markedAbove(folder, dir);
	if (marked === undefined || marked.mark.at > began) return false;
	const { mark, below, file } = marked;
	const small = folded(below);
	const files = mark.files.filter(
		(one) => !inPiOf(folded(one), below) || !stands(join(mark.tree, one)),
	);
	const wasWhole = mark.whole !== undefined && !mark.lifted.includes(small);
	if (files.length === mark.files.length && !wasWhole) return false;
	if (mark.whole === undefined && files.length === 0) {
		rmSync(file, { force: true });
		return true;
	}
	writeMark(file, {
		...mark,
		files,
		lifted: wasWhole ? [...mark.lifted, small] : mark.lifted,
	});
	return true;
}

/**
 * What a carry brought of the code `cwd`'s own .pi holds now, where
 * `held` names its code entries as folder-code.ts says them: the
 * brought files still there whose entry is among them, each as its
 * place in `cwd`; why every entry counts, for a tree marked whole that
 * the person hasn't approved this folder of; and nothing where no
 * marked tree holds `cwd` or none of it is left. `stands` says whether
 * a file is there, as the disk does.
 */
export function broughtHeld(
	cwd: string,
	held: readonly string[],
	dir: string = broughtDir(),
	stands: (path: string) => boolean = there,
): Brought | undefined {
	const marked = markedAbove(cwd, dir);
	if (marked === undefined) return undefined;
	const { mark, below } = marked;
	if (mark.whole !== undefined && !mark.lifted.includes(folded(below))) {
		return { whole: mark.whole };
	}
	const entries = new Set(
		held.map((entry) => folded(entry.split(" ")[0] ?? "")),
	);
	const pi = folded(`${below === "" ? "" : `${below}/`}.pi`);
	const depth = below === "" ? 0 : below.split("/").length;
	const files = mark.files
		.filter((file) => {
			const small = folded(file);
			if (small === pi) return true;
			if (!inPiOf(small, below)) return false;
			const entry = small.slice(pi.length + 1).split("/")[0] ?? "";
			return entries.has(`.pi/${entry}`);
		})
		.filter((file) => stands(join(mark.tree, file)))
		.map((file) => file.split("/").slice(depth).join("/"));
	return files.length === 0 ? undefined : { files };
}
