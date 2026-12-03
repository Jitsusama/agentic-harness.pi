/**
 * Judges what a halted rebase keeps in its git folder, for the guard
 * on pi's git outside the sandbox (`tree-git.ts`).
 *
 * A rebase that halts keeps its steps and settings as files in the git
 * folder, and git carries on from them as they stand. In a worktree
 * that folder is the session's own, which its sandboxed commands
 * write, and git ran what one wrote there (lab 23 on git 2.56.1;
 * council 000014 on #2683, F47, F61): an `exec` line added to the
 * steps, on `--continue` and on `--skip`, and a program in the tree,
 * named through a `strategy` file. So pi's git carries a rebase on
 * only where what is kept is what git writes for steps that run
 * nothing, and carries on no series of picks, reverts or patches at
 * all: those keep a strategy the same way, and pi runs none.
 *
 * A stash kept there comes back as the rebase ends, by its own tree,
 * which can name a repository the index doesn't (F57), so a rebase
 * that keeps one is neither carried on nor given up.
 *
 * A git that waits its turn in the machine's queue, as a World rebase
 * does, starts long after this look, so it is held to what was read
 * (`Halted`) and reads it again as its turn comes
 * (`../priority/halted-git.sh`; council 000016 on #2688, F19).
 *
 * What is left open is a file written between the last look and git's
 * own reading of it, as it starts. Past that, git writes the steps out
 * again after each one from what it read, so a step added while it
 * picks is lost, not run (lab 24). Only picks are carried on, which
 * is all a rebase of pi's keeps: a step that rewords or squashes has
 * git start an editor and look at its steps again.
 */

import { createHash } from "node:crypto";
import { join } from "node:path";
import { readPlainSaying } from "../../core/work/plain-file.ts";
import { stands } from "./index-gitlinks.ts";
import { commandAt, says } from "./nested-gits.ts";

/** The most of a rebase's steps that is read: more is no rebase of pi's. */
const STEPS_LIMIT = 1024 * 1024;

/**
 * The steps git starts nothing for, by the words it takes for each: a
 * pick and a pick left out. `exec` and `x` aren't among them, nor a
 * step that has git start an editor, nor one that moves a branch
 * other than the one rebased, nor a word git doesn't know.
 */
const RUNS_NOTHING = /^(pick|p|noop|drop|d)([ \t]|$)/;

/** The series git keeps a strategy for in a file of options. */
const SERIES = new Set(["cherry-pick", "revert", "am"]);

/** The words that carry a halted series on. */
const CARRIES_ON = ["--continue", "--skip", "--edit-todo", "--resolved"];

/** The words that end a halted rebase, its stash coming back. */
const ENDS = ["--abort"];

/** What a rebase carried on mustn't keep, and why, as the queue's shell reads them too. */
const NEVER_KEPT = [
	[
		"strategy",
		"it names a merge strategy (`strategy`), which git runs as a program",
	],
	[
		"strategy_opts",
		"it names a merge strategy (`strategy_opts`), which git runs as a program",
	],
	[
		"update-refs",
		"it moves branches other than the one rebased (`update-refs`), which no rebase of pi's does",
	],
	[
		"autostash",
		"it keeps a stash to bring back, whose tree a sandboxed command could have written",
	],
] as const;

/**
 * What a git that carries on or ends a rebase must find kept in the
 * git folder `git` as its turn comes, where it waits for one: the
 * print its steps had (their bytes' SHA-256), `none` where no rebase
 * was kept, or `-` for a git that ends the rebase and runs no step.
 */
export interface Halted {
	readonly git: string;
	readonly print: string;
}

/**
 * The print of the steps the rebase kept in `gitDir` holds, or `none`
 * where it keeps no rebase, or why git wouldn't have written what is
 * kept there for steps that run nothing.
 */
function kept(gitDir: string): { print: string } | { why: string } {
	if (stands(join(gitDir, "rebase-apply"))) {
		return { why: "it is kept as a series of patches, which pi doesn't read" };
	}
	const folder = join(gitDir, "rebase-merge");
	if (!stands(folder)) return { print: "none" };
	const steps = readPlainSaying(
		join(folder, "git-rebase-todo"),
		STEPS_LIMIT + 1,
		"latin1",
	);
	if (steps.kind !== "plain" || steps.text.length > STEPS_LIMIT) {
		return { why: "its steps aren't one plain file pi could read whole" };
	}
	const lines = steps.text.split("\n");
	const odd = lines.findIndex((line) => {
		const step = line.replace(/^[ \t]+/, "").replace(/\r$/, "");
		return step !== "" && !step.startsWith("#") && !RUNS_NOTHING.test(step);
	});
	if (odd >= 0) {
		return {
			why: `line ${odd + 1} of its steps isn't a pick, which is all pi carries on: an \`exec\` runs a program`,
		};
	}
	const never = NEVER_KEPT.find(([name]) => stands(join(folder, name)));
	if (never !== undefined) return { why: never[1] };
	// Git writes `-S` and a line's end where the person's settings sign
	// every commit, and a key's name after it only where one was asked
	// for: read whole, since git takes the whole line (F1, F16).
	const signs = readPlainSaying(join(folder, "gpg_sign_opt"), 8, "latin1");
	if (
		signs.kind !== "none" &&
		!(signs.kind === "plain" && (signs.text === "-S\n" || signs.text === "-S"))
	) {
		return { why: "it names a key of its own to sign with (`gpg_sign_opt`)" };
	}
	const print = createHash("sha256")
		.update(Buffer.from(steps.text, "latin1"))
		.digest("hex");
	return { print };
}

/**
 * Whether git may run `args` in the working folder `top`, whose git
 * folder `gitDir` a sandboxed command writes, where they carry on or
 * end what was halted there: why not, or what such a git is held to
 * while it waits its turn, which is nothing for any other git.
 */
export function finishesWritten(
	top: string,
	gitDir: string,
	args: readonly string[],
): { refused: string } | { held?: Halted } {
	const at = commandAt(args);
	const command = args[at] ?? "";
	const rest = args.slice(at + 1);
	const end = rest.indexOf("--");
	const options = end < 0 ? rest : rest.slice(0, end);
	const asks = (words: readonly string[]) =>
		options.some((word) => words.some((each) => says(word, each)));
	const inside = "Run it as a command of your own, inside the sandbox";
	if (SERIES.has(command)) {
		// `am -r` says `--resolved`.
		if (!asks(CARRIES_ON) && !options.includes("-r")) return {};
		return {
			refused: `${top} keeps what a halted ${command} carries on from in a git folder a sandboxed command can write, a merge strategy among it, which git runs as a program. So pi won't carry one on outside the sandbox. ${inside}.`,
		};
	}
	if (command !== "rebase") return {};
	const halted = `${top} is part-way through a rebase kept in a git folder a sandboxed command can write, and`;
	if (asks(CARRIES_ON)) {
		const found = kept(gitDir);
		return "why" in found
			? {
					refused: `${halted} ${found.why}. Git would carry on from it outside the sandbox, so pi won't run this there. ${inside}, or give the rebase up (\`git rebase --abort\`).`,
				}
			: { held: { git: gitDir, print: found.print } };
	}
	if (!asks(ENDS)) return {};
	// Giving it up runs no step: only a stash it brings back is in the way.
	const stash = ["rebase-merge", "rebase-apply"].some((folder) =>
		stands(join(gitDir, folder, "autostash")),
	);
	return stash
		? {
				refused: `${halted} it keeps a stash to bring back, whose tree a sandboxed command could have written. Git would bring it back outside the sandbox, so pi won't run this there. ${inside}.`,
			}
		: { held: { git: gitDir, print: "-" } };
}
