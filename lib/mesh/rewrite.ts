/**
 * What a shell command's git does to a checkout's files: which
 * checkout it rewrites, whether it throws away work nobody committed,
 * and whether the history guard's step stands before it to keep a
 * copy. Read from the command's text alone, so a lease can be taken
 * and a peer told before it runs.
 */

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { checkoutOf } from "./scope.ts";

/** A heredoc's body, from the line after `<<WORD` to WORD alone. */
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2[ \t]*(?=\n|$)/g;

/** A quoted string: single quotes, or double with its escapes. */
const QUOTED = /'[^']*'|"(?:[^"\\]|\\.)*"/g;

/** A git command that rewrites a checkout's files, and the checkout. */
export interface Rewrite {
	/** The checkout's path. */
	readonly checkout: string;
	/** The git command, as it was written. */
	readonly command: string;
	/** Whether it only brings the branch up to date, as a pull does. */
	readonly catchesUp: boolean;
	/**
	 * Whether it throws away work nobody committed, in the files it
	 * names or all of them: git leaves such work alone on a plain
	 * switch, rebase, merge or pull, and a stash keeps it.
	 */
	readonly discards: boolean;
	/**
	 * Whether the history guard's step goes before it, which keeps a
	 * copy of that work before the command throws it away.
	 */
	readonly keptFirst: boolean;
}

/** What marks a word the shell works out before the command sees it. */
const WORKED_OUT = /[$`'"*?[\\]/;

/**
 * A word that is no commit's name: one the shell writes out as others
 * before git sees it, opening with a tilde or holding braces with a
 * comma or a range between them, whatever else they hold; or one that
 * opens with a colon, as git's own words for a path do. A commit named
 * `main~1` or `main@{1}` is none of these.
 */
const WRITTEN_OUT = /^[~:]|\{.*(?:,|\.\.).*\}/;

/**
 * Where a shell command's parts end, so each is read on its own: an
 * and, an or, a semicolon, a pipe, a newline, or the lone ampersand
 * that sends one to the background, which is none of `2>&1`, `>&2`
 * or `&>`.
 */
const PARTS = /(&&|\|\||[;|\n]|(?<![<>&])&(?![>&]))/;

/**
 * The history guard's step as it is written before a command: its
 * script, then the command's own words, joined to the command by
 * `&&`. Known by the script's place in the package, read before the
 * quotes are blanked, so another script handed the same words is not
 * taken for it.
 */
const KEPT_STEP = /bash '[^'\n]*\/history-guardian\/aside\.sh'(?= )/g;

/** What stands for the step once it is found. No command holds it. */
const KEPT = "\u0000kept";

/** A part's words, however they were spaced. */
const worded = (part: string) => part.trim().split(/\s+/).join(" ");

/** What may follow a command's words that the step is not handed. */
const AFTER_WORDS = /^(?:\d*[<>]|&>|#)/;

/**
 * Whether `step` is the guard's step for `command`: the step's mark,
 * then the command's words, the command going on at most with where
 * its output is sent or a comment, neither of which the step is given.
 */
function stepFor(step: string, command: string): boolean {
	if (!step.startsWith(`${KEPT} `)) return false;
	const words = step.slice(KEPT.length + 1);
	if (command === words) return true;
	return (
		command.startsWith(`${words} `) &&
		AFTER_WORDS.test(command.slice(words.length + 1))
	);
}

/** What stash does that leaves the files alone. */
const STASH_READS = new Set(["list", "show", "drop", "clear", "create"]);

/**
 * The git command in a shell command that rewrites a checkout's
 * files, read where the shell runs it as for heavy work: switching a
 * branch, a hard reset, a stash, a rebase, a merge or a pull, a
 * restore, a forced clean, a cherry-pick, a revert or an am. It runs in
 * the checkout `-C` names, else the last `cd` before it, else `cwd`.
 * A new branch made where the checkout stands rewrites nothing. A
 * folder the shell works out, from a variable, a substitution, quotes
 * or `cd -`, is unknown until a `cd` to a plain absolute path, and git
 * run there is missed: that claims too little, never too much. Read as
 * a path, `cd $C` was a folder inside `cwd`, so a rebase in another
 * worktree was claimed as one in the session's own checkout.
 *
 * It says too whether the history guard's step stands before the
 * command, which keeps a copy of what it throws away. Only the step
 * for these very words counts, joined so the command runs only where
 * the step ended well.
 *
 * Of several on one line one is answered, the one with most to
 * lose: the first that throws work away with no step before it,
 * wherever it runs; else the first that does more than catch up, so a
 * switch before a kept restore is still told; else the first. A step
 * before one command keeps nothing for the next, so a line is kept
 * first only where each that throws work away is. The others are not
 * answered: a line that rewrites two checkouts claims one.
 *
 * A `cd` in a pipeline moves a shell of its own and is not followed.
 * One after an or may not have run, and one after an and may not have
 * once its run of ands ends: the folder it names is still taken for
 * the checkout, and from there on every word of a checkout is read as
 * a path, until a `cd` that runs whatever came before it.
 */
export function rewriteIn(command: string, cwd: string): Rewrite | undefined {
	const all = rewritesIn(command, cwd);
	return (
		all.find((one) => one.discards && !one.keptFirst) ??
		all.find((one) => !one.catchesUp) ??
		all[0]
	);
}

/** Each git command on the line that rewrites a checkout, in order. */
function rewritesIn(command: string, cwd: string): Rewrite[] {
	const found: Rewrite[] = [];
	const runs = command
		.replace(HEREDOC, "\n")
		.replace(KEPT_STEP, KEPT)
		.replace(QUOTED, "''");
	let dir: string | undefined = cwd;
	// Whether the shell is surely in `dir`, and whether it stops being
	// sure once the run of ands a `cd` stands in has ended.
	let sure = true;
	let sureInRun = false;
	const pieces = runs.split(PARTS);
	for (let index = 0; index < pieces.length; index += 2) {
		const part = pieces[index] ?? "";
		const before = pieces[index - 1];
		const words = part.trim().split(/\s+/);
		if (sureInRun && before !== "&&") {
			sure = false;
			sureInRun = false;
		}
		if (words[0] === "cd") {
			if (before === "|" || pieces[index + 1] === "|") continue;
			dir = words.length === 1 ? homedir() : movedTo(dir, words.slice(1));
			sure = before !== "||" && (sure || before !== "&&");
			sureInRun = sure && before === "&&";
			continue;
		}
		let at = words.findIndex((word) => !/^\w+=/.test(word));
		if (words[at] !== "git") continue;
		let runsIn = dir;
		for (at += 1; words[at]?.startsWith("-"); at += 1) {
			if (words[at] === "-C" || words[at] === "-c") {
				if (words[at] === "-C" && words[at + 1]) {
					runsIn = movedTo(runsIn, [words[at + 1] ?? ""]);
				}
				at += 1;
			}
		}
		if (runsIn === undefined) continue;
		if (!rewrites(words[at] ?? "", words.slice(at + 1))) continue;
		const checkout = checkoutOf(runsIn);
		if (checkout) {
			found.push({
				checkout,
				command: part.trim(),
				catchesUp: words[at] === "pull",
				discards: discardsWork(
					words[at] ?? "",
					words.slice(at + 1),
					sure ? runsIn : undefined,
				),
				keptFirst:
					pieces[index - 1] === "&&" &&
					stepFor(worded(pieces[index - 2] ?? ""), worded(part)),
			});
		}
	}
	return found;
}

/** Whether this git subcommand, with these arguments, rewrites files. */
function rewrites(verb: string, args: readonly string[]): boolean {
	switch (verb) {
		case "checkout":
			return !(/^-[bB]$|^--orphan$/.test(args[0] ?? "") && args.length <= 2);
		case "switch":
			return !(/^-[cC]$|^--create$/.test(args[0] ?? "") && args.length <= 2);
		case "reset":
			return args.some((arg) => /^--(?:hard|merge|keep)$/.test(arg));
		case "stash":
			return !STASH_READS.has(args[0] ?? "");
		case "clean":
			return (
				args.some((arg) => /^-\w*f|^--force$/.test(arg)) &&
				!args.some((arg) => /^-\w*n|^--dry-run$/.test(arg))
			);
		case "restore":
		case "rebase":
		case "merge":
		case "pull":
		case "cherry-pick":
		case "revert":
		case "am":
			return true;
		default:
			return false;
	}
}

/**
 * Whether this rewriting git subcommand throws away uncommitted work.
 * A checkout names a branch or paths in the same place, so an argument
 * that is a path in `dir` is read as one: a branch named as a folder
 * is then read as discarding, which claims too much, never too little.
 * Where `dir` isn't known, every argument that is no option is read
 * as a path, for the same reason, and so is one the shell works out
 * wherever it is: a variable, a pattern, a word in quotes, braces or
 * a tilde it opens with, and one that opens with a colon. A clean is
 * always read as throwing work away: which does is git's to say, by
 * its force, its dry run and its own setting, and the step asks it.
 */
export function discardsWork(
	verb: string,
	args: readonly string[],
	dir: string | undefined,
): boolean {
	const forced = args.some((arg) => /^-[a-zA-Z]*f|^--force$/.test(arg));
	switch (verb) {
		case "restore":
			return (
				!args.some((arg) => /^-[a-zA-Z]*S|^--staged$/.test(arg)) ||
				args.some((arg) => /^-[a-zA-Z]*W|^--worktree$/.test(arg))
			);
		case "checkout":
			if (forced) return true;
			if (args.some((arg) => /^-[bB]$|^--orphan$/.test(arg))) return false;
			return args.some(
				(arg) =>
					arg === "--" ||
					arg === "." ||
					(!arg.startsWith("-") &&
						(dir === undefined ||
							WORKED_OUT.test(arg) ||
							WRITTEN_OUT.test(arg) ||
							existsSync(resolve(dir, arg)))),
			);
		case "switch":
			return forced || args.includes("--discard-changes");
		case "reset":
			return args.some((arg) => /^--(?:hard|merge)$/.test(arg));
		case "clean":
			return true;
		default:
			return false;
	}
}

/**
 * The folder `cd` or `git -C` with these arguments moves to from `dir`,
 * or unknown where the shell would work it out: from a variable, a
 * substitution, a glob, quotes (blanked to `''` by then), `-`, or more
 * than one argument. A plain absolute path is known from anywhere.
 */
export function movedTo(
	dir: string | undefined,
	args: readonly string[],
): string | undefined {
	const [path] = args;
	if (args.length !== 1 || !path || path === "-") return undefined;
	if (WORKED_OUT.test(path)) return undefined;
	const expanded = expandHome(path);
	if (isAbsolute(expanded)) return resolve(expanded);
	return dir === undefined ? undefined : resolve(dir, expanded);
}

function expandHome(path: string): string {
	return path === "~" || path.startsWith("~/")
		? join(homedir(), path.slice(1))
		: path;
}
