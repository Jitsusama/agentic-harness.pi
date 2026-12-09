/**
 * Keeps pi's git out of a repository a command made inside the one it
 * was asked to run in.
 *
 * The guard (`tree-git.ts`) reads one repository: the one the folder
 * answers to. Git reads more. Where the index names a folder as a
 * submodule (a gitlink) and that folder holds a `.git`, `git status`,
 * `diff` and `add` each start `git status` inside it, and that one
 * reads the inner repository's own settings, attributes and hooks. A
 * sandboxed command can make such a repository anywhere in its working
 * folder, with a filter of its own, and put it in the index itself or
 * leave pi's `add --all` to; git asks for no `.gitmodules` and no
 * submodule setting. The inner program then runs outside the sandbox.
 *
 * So one rule: pi's git starts no git in any repository but the one the
 * guard read. Before git runs, the index's gitlinks are read, and each
 * whose folder holds a `.git` must be a submodule as git checks one
 * out: a `.git` file leading into `modules` in the repository's own git
 * folder, which the fence keeps read-only, settings and all. Anything
 * else there, a `.git` folder or a file leading elsewhere, is one a
 * command could have made, and git won't run. A submodule's own index
 * is read the same way, since git goes on down.
 *
 * Everything here is read as git reads it, or git doesn't run: a name
 * that isn't text, an index that isn't one plain file, a `.git` file in
 * any shape but the one git writes each count as unread, since a
 * reading that differs from git's is a way through.
 *
 * The look and git's start are two moments, and a command can put a
 * repository there between them, in a folder that stood empty. So git
 * enters a submodule only where none stands empty, at any depth
 * (`unfilled`); elsewhere
 * it is told not to go looking (`NOT_ENTERED`); a
 * `.gitmodules` in the working folder outranks that setting, so the
 * commands that take it as an option are given the option, and an
 * `add` or a `status` is told to leave out each gitlink's folder that
 * stood empty (`keptOut`): nothing of the outer repository's is in
 * one, and git then never looks there. `describe --dirty` and a
 * `stash` that reads the working tree take neither, so where a folder
 * stands empty they aren't run (`entersRegardless`), and no git is
 * while a stash waits there to come back. What is left open
 * is a command that swaps a kept submodule's `.git` for one of its
 * own in that instant, where every submodule is filled and so entered.
 * In a work tree, whose index a command writes, it needs no submodule
 * of the person's for that: it names one in the index itself, over a
 * `.git` file that leads to a kept git folder (round 000004 on #2705,
 * F21). Only an index the fence keeps from it ends that.
 *
 * The gitlinks are read with git itself and kept while the index file
 * stands unchanged (`index-gitlinks.ts`). What stands at each folder
 * is looked at every time, since a command can fill one in without
 * touching the index.
 */

import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { readPlainSaying } from "../../core/work/plain-file.ts";
import { errnoOf } from "../files/errno.ts";
import {
	type Gitlinks,
	gitlinksOf,
	listed,
	stands,
	textOf,
} from "./index-gitlinks.ts";

/** Whether `path` lies inside `folder`, neither's links followed. */
function inside(path: string, folder: string): boolean {
	const between = relative(folder, path);
	return !(
		between === "" ||
		between === ".." ||
		between.startsWith(`..${sep}`) ||
		isAbsolute(between)
	);
}

/** The most of a `.git` file that is read: git's own paths are shorter. */
const GITFILE_MOST = 4096;

/**
 * Where the `.git` file in `folder` leads git, links followed as the
 * system follows them, or nothing where it isn't in the one shape git
 * writes: `gitdir: `, a path of text, and at most a newline. Git takes
 * the path as it is spelled, a leading space included, and a `..` in
 * it after whatever link comes before, so nothing here trims or
 * shortens it.
 */
export function ledTo(folder: string): string | undefined {
	const read = readPlainSaying(join(folder, ".git"), GITFILE_MOST, "latin1");
	if (read.kind !== "plain" || read.text.length >= GITFILE_MOST) {
		return undefined;
	}
	const spelled = /^gitdir: ([^\n\r\0]+)\n?$/.exec(read.text)?.[1];
	if (spelled === undefined) return undefined;
	const named = textOf(Buffer.from(spelled, "latin1"));
	if (named === undefined) return undefined;
	try {
		return realpathSync.native(
			named.startsWith("/") ? named : `${folder}/${named}`,
		);
	} catch {
		return undefined;
	}
}

/**
 * What stands at a gitlink's folder: nothing git would enter, a
 * submodule whose git folder lies in `modules`, or anything else.
 */
function standsAt(
	folder: string,
	modules: string | undefined,
): "empty" | "other" | { readonly gitDir: string } {
	const dotGit = join(folder, ".git");
	let file: boolean;
	try {
		file = lstatSync(dotGit).isFile();
	} catch (error) {
		const code = errnoOf(error);
		// Only a folder that isn't there, or holds no .git, is empty: one
		// that can't be looked at is not known to be.
		return code === "ENOENT" || code === "ENOTDIR" ? "empty" : "other";
	}
	if (!file || modules === undefined) return "other";
	const gitDir = ledTo(folder);
	return gitDir !== undefined && inside(gitDir, modules) ? { gitDir } : "other";
}

/** How many submodules are read before git is refused rather than read on. */
const MOST = 256;

/** A path that reads the same in a sentence as on disk. */
export const PLAIN = /^[A-Za-z0-9_.@+/-]+$/;

/** What git is told where it enters no repository inside this one. */
export const NOT_ENTERED = [
	"-c",
	"diff.ignoreSubmodules=dirty",
	"-c",
	"submodule.recurse=false",
	"-c",
	"fetch.recurseSubmodules=false",
	"-c",
	"push.recurseSubmodules=no",
] as const;

/** Git's options that take the word after them as their value. */
const TAKES_A_WORD = new Set([
	"-C",
	"-c",
	"--git-dir",
	"--work-tree",
	"--namespace",
	"--config-env",
	"--attr-source",
]);

/** The commands whose every word after the options is a pathspec. */
const TAKES_ONLY_PATHS = new Set(["add", "status"]);

/** The commands that take, as an option, what `.gitmodules` can't outrank. */
const TAKES_THE_OPTION = new Set([
	"status",
	"diff",
	"diff-index",
	"diff-files",
]);

/** An `add`'s options that have it take the whole tree with no pathspec. */
const ADDS_ALL =
	/^(--all|--update|--no-ignore-removal|-[a-zA-Z]*[Au][a-zA-Z]*)$/;

/**
 * Whether an `add`'s words after it, `rest`, say what to add. One that
 * says nothing adds nothing, and a pathspec leaving folders out would
 * turn it into one adding everything else (85PKB2 on #2670). It reads
 * the spellings pi's own callers use; an add spelled another way, an
 * abbreviated `--al` or a pathspec file, runs as it was asked, with no
 * folder left out, rather than as one it never was.
 */
function saysWhat(rest: readonly string[]): boolean {
	const end = rest.indexOf("--");
	const options = end < 0 ? rest : rest.slice(0, end);
	return (
		(end >= 0 && end < rest.length - 1) ||
		options.some((word) => !word.startsWith("-") || ADDS_ALL.test(word))
	);
}

/** Where git's command stands in `args`, past git's own options. */
export function commandAt(args: readonly string[]): number {
	let at = 0;
	while (at < args.length && args[at]?.startsWith("-")) {
		at += TAKES_A_WORD.has(args[at] ?? "") ? 2 : 1;
	}
	return at;
}

/**
 * Git's own options in `args`, before its command, without the words
 * they take: a word past the command is the command's, however it is
 * spelled.
 */
export function optionsBefore(args: readonly string[]): readonly string[] {
	const options: string[] = [];
	let at = 0;
	while (at < args.length && args[at]?.startsWith("-")) {
		options.push(args[at] ?? "");
		at += TAKES_A_WORD.has(args[at] ?? "") ? 2 : 1;
	}
	return options;
}

/**
 * `args` with git's command said by the name the guard reads it by:
 * `stage` is git's other name for `add`, and went as some other
 * command past everything an `add` is held to before it runs (round
 * 000005 on #2706, F3, F11, F17, F25).
 */
export function byOneName(args: readonly string[]): readonly string[] {
	const at = commandAt(args);
	return args[at] === "stage"
		? [...args.slice(0, at), "add", ...args.slice(at + 1)]
		: args;
}

/** The command `args` asks git for, or nothing where they name none. */
export function commandOf(args: readonly string[]): string | undefined {
	return args[commandAt(args)];
}

/**
 * Whether `word` says the long option `option` as git reads one: in
 * full or cut short, with or without a value. Git takes any start of
 * an option that could be no other, so every start counts here, one
 * git itself would refuse as unclear among them.
 */
export function says(word: string, option: string): boolean {
	const [name = ""] = word.split("=");
	return name.length > 2 && option.startsWith(name);
}

/**
 * Whether `args` ask git for a command that enters every submodule
 * whatever it is told: a `describe` that looks for changes, a `stash`
 * that reads or writes the working tree, and any command asked to
 * stash that tree first, as a rebase or a pull can be. None takes the
 * option or a pathspec that keeps the others out, and a `.gitmodules`
 * outranks the setting (council 000005 on #2673, F4, F5, F18, F22).
 */
export function entersRegardless(args: readonly string[]): boolean {
	const at = commandAt(args);
	const rest = args.slice(at + 1);
	const end = rest.indexOf("--");
	const options = end < 0 ? rest : rest.slice(0, end);
	if (STASHES_FIRST.has(args[at] ?? "")) {
		return options.some((word) => says(word, "--autostash"));
	}
	if (args[at] === "describe") {
		return options.some(
			(word) => says(word, "--dirty") || says(word, "--broken"),
		);
	}
	if (args[at] !== "stash") return false;
	// Only the word straight after `stash` names what it does: any other
	// start, an option among them, has git stash the working tree.
	const [what] = rest;
	return what === undefined || !STASH_READS_NO_TREE.has(what);
}

/** The commands that stash the working tree first when asked to. */
const STASHES_FIRST = new Set(["rebase", "pull", "merge"]);

/** The `stash` commands that look at no working tree. */
const STASH_READS_NO_TREE = new Set(["list", "show", "drop", "clear"]);

/**
 * Where git keeps a stash it made before a merge or a rebase, to bring
 * back when that ends: by a commit, a `--continue`, an `--abort`, a
 * `--skip`. It comes back whatever git is told then, and entered a
 * repository put in an empty folder meanwhile (lab 21 on git 2.56.1:
 * a `commit` and a `rebase --abort` under pi's own words ran a
 * planted filter; council 000013 on #2683, F4, F13, F24).
 */
const STASH_WAITS = [
	"MERGE_AUTOSTASH",
	"rebase-merge/autostash",
	"rebase-apply/autostash",
] as const;

/**
 * What git is told besides, where a submodule's folder stands empty:
 * to stash no working tree before a rebase or a merge, whatever the
 * person's own settings say, since the stash enters every submodule.
 */
export const NOT_STASHED = [
	"-c",
	"rebase.autoStash=false",
	"-c",
	"merge.autoStash=false",
] as const;

/**
 * A caller's own word on what a submodule's folder holds, which pi's
 * replaces: said in full, cut short, or turned off. A status takes it
 * cut as short as `--ignore-`, which could be no other option of its
 * own (council 000013 on #2683, F8, F15, F26).
 */
const ON_SUBMODULES = /^--(no-)?ignore-(s(u[a-z]*)?)?(=|$)/;

/**
 * `args` as git is given them so it stays out of what stood empty at
 * the look: a `status`, or an `add` that says what to add, leaves out
 * each of `empty`, folders from the repository's top, named from the
 * top and as spelled, whatever folder git runs in; and where git
 * enters no submodule at all (`entered` false), the commands that take
 * the option are told to pass by what a submodule's folder holds. An
 * `add` leaves out each of `holding` too, the repository's own
 * submodules that hold an empty folder: it takes no option, and the
 * git it starts in one enters what that submodule's `.gitmodules`
 * says to (council 000005 on #2673, F17). Any other command's are as
 * they were.
 */
export function keptOut(
	args: readonly string[],
	empty: readonly string[],
	entered: boolean,
	holding: readonly string[] = [],
): readonly string[] {
	const at = commandAt(args);
	const command = args[at] ?? "";
	const told =
		!entered && TAKES_THE_OPTION.has(command)
			? [
					...args.slice(0, at + 1),
					"--ignore-submodules=dirty",
					// Git takes the last one said, so a caller's own goes: one
					// asking for `none` would have git enter each after all.
					...args
						.slice(at + 1)
						.filter(
							(word, i, rest) =>
								!ON_SUBMODULES.test(word) || rest.slice(0, i).includes("--"),
						),
				]
			: args;
	const left = command === "add" ? [...empty, ...holding] : empty;
	if (!TAKES_ONLY_PATHS.has(command) || left.length === 0) return told;
	if (command === "add" && !saysWhat(args.slice(at + 1))) return told;
	const out = left.map((path) => `:(exclude,literal,top)${path}`);
	return told.includes("--", at) ? [...told, ...out] : [...told, "--", ...out];
}

/** The repository pi's git is about to run in. */
export interface Outer {
	/** Its working folder, which a refusal names. */
	readonly top: string;
	/** The git folder holding its index. */
	readonly gitDir: string;
	/** What names it to git. */
	readonly naming: readonly string[];
	/**
	 * Whether its git folder is one a sandboxed command writes, a
	 * worktree's own or a room repository's: what a halted rebase
	 * keeps there is then read before git carries on from it
	 * (`halted-git.ts`).
	 */
	readonly written?: true;
	/**
	 * The parts of its git folders sandboxed commands write, where git
	 * follows a link as it writes: git runs only where none stands in
	 * them (`planted-links.ts`).
	 */
	readonly lent?: readonly string[];
	/**
	 * The `modules` folder the fence keeps read-only, as it really is,
	 * where a submodule's git folder may lie; nothing where the fence
	 * keeps none for this repository.
	 */
	readonly modules?: string;
	/** Whether a submodule the person absorbs would lie in `modules`. */
	readonly absorbs?: boolean;
}

/**
 * Whether git may enter the submodules of `outer`, each one read as
 * the fence keeps it, and the folders its own index names that stood
 * empty; or why git won't run there: a repository inside it that a
 * command could have made, or an index that can't be read.
 *
 * Git enters them only where no submodule's folder stands empty at any
 * depth (`unfilled`): a command can fill an empty one with a
 * repository of its own after this look, and a git that enters one
 * submodule enters that one too, from the outer repository or from a
 * submodule that holds it, where no pathspec of the outer one reaches
 * (council 000002 on #2670, F14, F25, F32). Where one stands empty
 * git is told to enter none, so what a kept submodule's folder holds
 * goes unread there. `seen` is told the gitlinks the repository's own
 * index names, for a git that stages to be looked behind
 * (`staged-back.ts`).
 */
export function nestedGits(
	outer: Outer,
	list: Gitlinks = listed,
	now: () => number = Date.now,
	seen?: (named: readonly string[]) => void,
):
	| {
			readonly entered: boolean;
			readonly empty: readonly string[];
			readonly unfilled: boolean;
			/**
			 * The repository's own submodules that hold, at any depth, a
			 * folder that stands empty: an `add` starts a git in each, and
			 * that one enters what is put in the folder after this look.
			 */
			readonly holding: readonly string[];
			/**
			 * Whether an index read keeps a folder closed, or its
			 * repository's settings let git close one at its own read.
			 */
			readonly closed?: true;
	  }
	| {
			readonly refused: string;
			readonly curable?: true;
	  } {
	const { top, modules } = outer;
	const unread = {
		refused: `${top}'s index couldn't be read for the repositories inside it: it isn't one plain file pi could open and write out, git failed to list it, it names a folder in a way that isn't text, or it names a path that leads out of the tree or into a git folder. So git won't run there for pi outside the sandbox: git would start in each, with settings a sandboxed command can write.`,
	};
	const waiting: {
		at: string;
		gitDir: string;
		naming: readonly string[];
		under: string;
		/** The repository's own submodule this one is, or lies in. */
		within?: string;
	}[] = [{ at: top, gitDir: outer.gitDir, naming: outer.naming, under: "" }];
	let read = 0;
	let unfilled = false;
	let keepsClosed = false;
	const empty: string[] = [];
	const holding = new Set<string>();
	for (let next = waiting.shift(); next; next = waiting.shift()) {
		const links = gitlinksOf(next.at, next.gitDir, next.naming, list, now());
		if (links === undefined) return unread;
		if ("shut" in links) {
			const path = join(next.under, links.shut);
			const where = PLAIN.test(path) ? ` at ${path}` : "";
			return {
				curable: true,
				refused: `${top} holds a folder its sparse index keeps closed${where}. Git left to open it reads every closed folder's trees and enters any repository one names inside, and git told to leave it closed passes over what changed there. So git won't run there for pi outside the sandbox. Remove that folder, or open it (\`git sparse-checkout add\`).`,
			};
		}
		if (links.closed) keepsClosed = true;
		if (next.at === top) seen?.(links.links);
		for (const link of links.links) {
			const folder = join(next.at, link);
			const found = standsAt(folder, modules);
			if (found === "empty") {
				unfilled = true;
				if (next.within === undefined) empty.push(link);
				else holding.add(next.within);
				continue;
			}
			const path = join(next.under, link);
			if (found !== "other" && ++read > MOST) {
				return {
					refused: `${top} holds more than ${MOST} submodules, more than are read before git runs, so git won't run there for pi outside the sandbox.`,
				};
			}
			if (found === "other") {
				const where = PLAIN.test(path) ? ` at ${path}` : "";
				// The person's case first: a model that removed their
				// submodule's .git undid it (round 000005 on #2706, F1, F19).
				// Whether it is theirs is the person's to say: absorbing a
				// command's would put its settings where pi trusts them, and
				// a submodule the session filled is in the index by right
				// (round 000006 on #2708, F3, F12, F17). What they are asked
				// is whether they put the repository there: a folder can be
				// a submodule of theirs and hold a command's repository
				// (round 000007 on #2710, F16). And pi's git takes the folder
				// out of the index only once nothing stands there (F5, F11), and
				// by force, the index then matching neither the folder nor
				// the last commit.
				const theirs = outer.absorbs
					? "it is taken once its git folder lies in the repository's (`git submodule absorbgitdirs` of it, outside the sandbox), and pi's git then runs by that repository's settings"
					: "it isn't taken here, where the git folder it would lie in is a sandboxed command's to write, and is worked on in a checkout whose git folder the sandbox keeps read-only";
				return {
					curable: true,
					refused: `${top} holds a repository of its own${where}, in a folder its index names as a submodule, so git would start there too, with settings and hooks a sandboxed command can write, and pi runs git outside the sandbox. If this session didn't make that repository, leave it as it is and tell the person, who alone can say whether they put that repository there: where they did, as a submodule of theirs, ${theirs}. If a command of this session's made it, remove that folder's .git; where the index shouldn't name the folder at all, pi's \`git rm --cached -f\` of it takes it out once that .git has gone.`,
				};
			}
			waiting.push({
				at: folder,
				gitDir: found.gitDir,
				naming: [`--git-dir=${found.gitDir}`],
				under: path,
				within: next.within ?? link,
			});
		}
	}
	if (unfilled && STASH_WAITS.some((at) => stands(join(outer.gitDir, at)))) {
		return {
			curable: true,
			refused: `${top} holds a submodule's folder that stands empty, and a stash that waits in its git folder to come back when a merge or a rebase ends. Git brings it back by entering every submodule, whatever it is told, and a sandboxed command could fill that folder with a repository of its own first. So git won't run there for pi outside the sandbox. End the merge or rebase as a command of your own, inside the sandbox.`,
		};
	}
	return {
		// A closed folder's tree may name a gitlink no listing shows, and a
		// git that walks every gitlink, as a fetch does, would enter what
		// stands there by then (lab 17; F23).
		entered: read > 0 && !unfilled && !keepsClosed,
		empty,
		unfilled,
		holding: [...holding],
		...(keepsClosed ? { closed: true as const } : {}),
	};
}
