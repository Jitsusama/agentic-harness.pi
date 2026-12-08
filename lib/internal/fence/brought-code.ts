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
 * (folder-code.ts) that the tree's head changed since the commit it
 * shares with the trunk the checkout itself tracks, and those the
 * carried changes write. Only those are marked, by name, and a plain pi
 * answers no only for a folder whose own .pi still holds one
 * (extensions/work-integration/tree-trust.ts).
 *
 * The trunk is origin's as this checkout reads it: `origin/HEAD`, else
 * `origin/main`, else `origin/master`. A carry's bundle is fetched to a
 * branch of the tree's own and never to a ref of origin's, and the done
 * file's words are not asked, so what the trunk holds is not the
 * carry's to say. Where no trunk can be read, or the head shares no
 * commit with it, nothing tells the carry's code from the repository's,
 * and the tree is marked whole: every code entry a folder holds counts.
 *
 * The mark is the arrival's own, under the work state beside the
 * broker's records and never one of them: a sweep removes the trees
 * those name. A fenced command can't write it, since the fence keeps
 * pi's state from it.
 *
 * Not told apart: a trunk ref older than the tree's base reads the
 * trunk's own later .pi changes as brought, which costs one line and
 * one `--approve`; and a .pi entry that is on trunk a link to code
 * elsewhere in the tree is compared as the link, not as what it leads
 * to.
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

/** git run in the tree, as an arrival hears it. */
export type BroughtGit = (
	...args: string[]
) => Promise<{ code: number; stdout: string; stderr: string }>;

/** The most files a mark keeps by name; a carry that brought more is marked whole. */
export const MOST_BROUGHT = 200;

/** The refs origin's trunk is read from, first found first. */
const TRUNKS = ["HEAD", "main", "master"].map(
	(name) => `refs/remotes/origin/${name}`,
);

/** Every path with a `.pi` in it, at any depth, as git matches them. */
const IN_A_PI = [":(glob,icase)**/.pi", ":(glob,icase)**/.pi/**"];

/** The entries of a .pi that count as code, in small letters. */
const CODE = new Set<string>([...CODE_ENTRIES, "settings.json"]);

/** Where arrivals keep their marks. */
export function broughtDir(): string {
	return join(stateDir("work"), "brought");
}

/**
 * Whether `file`, a path in a tree, is some folder's .pi code: the .pi
 * itself where it is a file or a link, or anything at or under one of
 * its code entries. Read without case, as a disk without case would.
 */
function isPiCode(file: string): boolean {
	const parts = file.toLowerCase().split("/");
	return parts.some(
		(part, at) =>
			part === ".pi" &&
			(at === parts.length - 1 || CODE.has(parts[at + 1] ?? "")),
	);
}

/**
 * The ref origin's trunk is read from here, by the branch it names
 * where git can say it; nothing where no such ref holds a commit.
 */
async function trunkOf(git: BroughtGit): Promise<string | undefined> {
	for (const ref of TRUNKS) {
		const read = await git("rev-parse", "-q", "--verify", `${ref}^{commit}`);
		if (read.code !== 0) continue;
		const named = await git("symbolic-ref", "-q", ref);
		return named.code === 0 && named.stdout.trim() !== ""
			? named.stdout.trim()
			: ref;
	}
	return undefined;
}

/** The names in git's NUL-ended listing `said`. */
function namesIn(said: string): string[] {
	return said.split("\0").filter((name) => name !== "");
}

/**
 * What the carry brought of the tree's .pi code, read once the tree
 * stands as carried: what its head changed since the commit it shares
 * with origin's trunk, and what the changes in `patch` write.
 */
export async function codeBrought(
	git: BroughtGit,
	patch?: string,
): Promise<Brought> {
	const trunk = await trunkOf(git);
	if (trunk === undefined) {
		return {
			whole:
				"its repository's trunk couldn't be read here (no origin/HEAD, origin/main or origin/master)",
		};
	}
	const shared = await git("merge-base", "HEAD", trunk);
	if (shared.code !== 0) {
		return {
			whole: `its head shares no commit with its repository's trunk (${trunk.slice("refs/remotes/".length)})`,
		};
	}
	const changed = await git(
		"diff",
		"--name-only",
		"-z",
		"--no-renames",
		"--no-ext-diff",
		"--diff-filter=d",
		shared.stdout.trim(),
		"HEAD",
		"--",
		...IN_A_PI,
	);
	if (changed.code !== 0) {
		return {
			whole: `git couldn't compare it with its repository's trunk: ${changed.stderr.trim()}`,
		};
	}
	const written: string[] = [];
	if (patch !== undefined) {
		const read = await git("apply", "--numstat", "-z", patch);
		if (read.code !== 0) {
			return {
				whole: `git couldn't read the changes the carry brought: ${read.stderr.trim()}`,
			};
		}
		// Each is "added, removed, name", and a rename is said by its new name.
		for (const row of namesIn(read.stdout)) {
			written.push(row.split("\t").slice(2).join("\t"));
		}
	}
	const files = [
		...new Set([...namesIn(changed.stdout), ...written].filter(isPiCode)),
	].sort();
	return files.length > MOST_BROUGHT
		? {
				whole: `the carry brought ${files.length} files of .pi code, more than the ${MOST_BROUGHT} kept by name`,
			}
		: { files };
}

/** `folder` as the disk names it, or as written where the disk can't say. */
function asNamed(folder: string): string {
	try {
		return realpathSync(folder);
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

/** Takes the mark at `file` away; whether one stood there. */
function unmark(file: string): boolean {
	const stood = there(file);
	rmSync(file, { force: true });
	return stood;
}

/**
 * Leaves the arrival's mark of what a carry brought to `tree`, in place
 * of any earlier one, or takes it away where it brought nothing. The
 * marks of trees that have since gone are dropped on the way.
 */
export function markBrought(
	tree: string,
	brought: Brought,
	dir: string = broughtDir(),
): void {
	const named = asNamed(tree);
	const file = markOf(named, dir);
	if ("files" in brought && brought.files.length === 0) {
		unmark(file);
		return;
	}
	mkdirSync(dir, { recursive: true });
	for (const name of readdirSync(dir)) {
		const other = join(dir, name);
		const read = readMark(other);
		if (read !== undefined && "tree" in read && !there(read.tree)) {
			rmSync(other, { force: true });
		}
	}
	// Written beside and renamed, so a reader never finds half a mark.
	const writing = `${file}.${randomUUID()}.writing`;
	writeFileSync(writing, `${JSON.stringify({ tree: named, ...brought })}\n`);
	renameSync(writing, file);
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

/** The brought `files` as a line names them: all, or five and a count. */
export function namedBrought(files: readonly string[]): string {
	// One file counted saves no words over naming it.
	return files.length > MOST_NAMED + 1
		? `${files.slice(0, MOST_NAMED).join(", ")} and ${files.length - MOST_NAMED} more`
		: files.join(", ");
}

/** A mark as written: the tree it is of, and what was brought. */
type Mark = Brought & { readonly tree: string };

/** Why a mark that can't be read counts whole. */
const UNREAD = "the mark its arrival left of what was brought can't be read";

/**
 * The mark at `file`: nothing where none stands, and one that counts
 * whole where it can't be read, since an arrival left it for a reason.
 */
function readMark(file: string): Mark | { whole: string } | undefined {
	let text: string;
	try {
		text = readFileSync(file, "utf8");
	} catch (error) {
		return isGone(error) ? undefined : { whole: UNREAD };
	}
	try {
		const parsed: unknown = JSON.parse(text);
		if (!isRecord(parsed) || typeof parsed.tree !== "string") {
			return { whole: UNREAD };
		}
		if (typeof parsed.whole === "string") {
			return { tree: parsed.tree, whole: parsed.whole };
		}
		const files = parsed.files;
		return Array.isArray(files) &&
			files.every((one): one is string => typeof one === "string")
			? { tree: parsed.tree, files }
			: { whole: UNREAD };
	} catch {
		return { whole: UNREAD };
	}
}

/** The marked tree `folder` is or lies in, as the disk names it, with its mark. */
function markedAbove(
	folder: string,
	dir: string,
): { tree: string; file: string; mark: Brought } | undefined {
	let tree = asNamed(folder);
	for (;;) {
		const file = markOf(tree, dir);
		const mark = readMark(file);
		if (mark !== undefined) return { tree, file, mark };
		const above = dirname(tree);
		if (above === tree) return undefined;
		tree = above;
	}
}

/**
 * Lifts the mark of the tree `folder` is or lies in, as the person's
 * `--approve` there does; whether one stood.
 */
export function liftBrought(
	folder: string,
	dir: string = broughtDir(),
): boolean {
	const marked = markedAbove(folder, dir);
	return marked === undefined ? false : unmark(marked.file);
}

/**
 * What a carry brought of the code `cwd`'s own .pi holds now, where
 * `held` names its code entries as folder-code.ts says them: the
 * brought files still there whose entry is among them, each as its
 * place in `cwd`; why every entry counts, for a tree marked whole; and
 * nothing where no marked tree holds `cwd` or none of it is left.
 */
export function broughtHeld(
	cwd: string,
	held: readonly string[],
	dir: string = broughtDir(),
): Brought | undefined {
	const marked = markedAbove(cwd, dir);
	if (marked === undefined) return undefined;
	if ("whole" in marked.mark) return { whole: marked.mark.whole };
	const entries = new Set(
		held.map((entry) => (entry.split(" ")[0] ?? "").toLowerCase()),
	);
	const below = relative(marked.tree, asNamed(cwd)).split(sep).join("/");
	const pi = `${below === "" ? "" : `${below}/`}.pi`.toLowerCase();
	const files = marked.mark.files
		.filter((file) => {
			const small = file.toLowerCase();
			if (small === pi) return true;
			if (!small.startsWith(`${pi}/`)) return false;
			const entry = small.slice(pi.length + 1).split("/")[0] ?? "";
			return entries.has(`.pi/${entry}`);
		})
		.filter((file) => there(join(marked.tree, file)))
		.map((file) => (below === "" ? file : file.slice(below.length + 1)));
	return files.length === 0 ? undefined : { files };
}
