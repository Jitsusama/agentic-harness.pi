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
 * What is left open is a file written between this look and git's own
 * reading of it, as it starts. Past that, git writes the steps out
 * again after each one from what it read, so a step added while it
 * picks is lost, not run (lab 24). Only picks are carried on, which
 * is all a rebase of pi's keeps: a step that rewords or squashes has
 * git start an editor and look at its steps again.
 */

import { join } from "node:path";
import { readPlainSaying } from "../../core/work/plain-file.ts";
import { stands } from "./index-gitlinks.ts";
import { commandAt, says } from "./nested-gits.ts";

/** The most of a rebase's steps that is read: more is no rebase of pi's. */
const STEPS_LIMIT = 1024 * 1024;

/**
 * The steps git starts nothing for, by the words it takes for each:
 * a pick, a pick left out, and a branch moved along as it ends.
 * `exec` and `x` aren't among them, nor a step that has git start an
 * editor, nor a word git doesn't know.
 */
const RUNS_NOTHING = /^(pick|p|noop|drop|d|update-ref|u)([ \t]|$)/;

/** The series git keeps a strategy for in a file of options. */
const SERIES = new Set(["cherry-pick", "revert", "am"]);

/** The words that carry a halted series on. */
const CARRIES_ON = ["--continue", "--skip", "--edit-todo", "--resolved"];

/** The words that end a halted rebase, its stash coming back. */
const ENDS = ["--abort"];

/**
 * What in the rebase kept in `gitDir` git wouldn't have written for
 * steps that run nothing, or nothing where all of it is.
 */
function unwritten(gitDir: string): string | undefined {
	if (stands(join(gitDir, "rebase-apply"))) {
		return "it is kept as a series of patches, which pi doesn't read";
	}
	const folder = join(gitDir, "rebase-merge");
	if (!stands(folder)) return undefined;
	const steps = readPlainSaying(
		join(folder, "git-rebase-todo"),
		STEPS_LIMIT + 1,
		"latin1",
	);
	if (steps.kind !== "plain" || steps.text.length > STEPS_LIMIT) {
		return "its steps aren't one plain file pi could read whole";
	}
	const lines = steps.text.split("\n");
	const odd = lines.findIndex((line) => {
		const step = line.replace(/^[ \t]+/, "").replace(/\r$/, "");
		return step !== "" && !step.startsWith("#") && !RUNS_NOTHING.test(step);
	});
	if (odd >= 0) {
		return `step ${odd + 1} of its steps isn't a pick, which is all pi carries on: an \`exec\` runs a program`;
	}
	for (const name of ["strategy", "strategy_opts", "autostash"]) {
		if (stands(join(folder, name))) {
			return name === "autostash"
				? "it keeps a stash to bring back, whose tree a sandboxed command could have written"
				: `it names a merge strategy (\`${name}\`), which git runs as a program`;
		}
	}
	const signs = readPlainSaying(join(folder, "gpg_sign_opt"));
	if (signs.kind === "none") return undefined;
	return signs.kind === "plain" && signs.text.trim() === "-S"
		? undefined
		: "it names a key of its own to sign with (`gpg_sign_opt`)";
}

/**
 * Why git won't run `args` in the working folder `top`, whose git
 * folder `gitDir` a sandboxed command writes, where they carry on or
 * end what was halted there, or nothing where it may run.
 */
export function finishesWritten(
	top: string,
	gitDir: string,
	args: readonly string[],
): string | undefined {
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
		if (!asks(CARRIES_ON) && !options.includes("-r")) return undefined;
		return `${top} keeps what a halted ${command} carries on from in a git folder a sandboxed command can write, a merge strategy among it, which git runs as a program. So pi won't carry one on outside the sandbox. ${inside}.`;
	}
	if (command !== "rebase") return undefined;
	const kept = `${top} is part-way through a rebase kept in a git folder a sandboxed command can write, and`;
	if (asks(CARRIES_ON)) {
		const why = unwritten(gitDir);
		return why === undefined
			? undefined
			: `${kept} ${why}. Git would carry on from it outside the sandbox, so pi won't run this there. ${inside}, or give the rebase up (\`git rebase --abort\`).`;
	}
	// Giving it up runs no step: only a stash it brings back is in the way.
	const stash = ["rebase-merge", "rebase-apply"].some((folder) =>
		stands(join(gitDir, folder, "autostash")),
	);
	return asks(ENDS) && stash
		? `${kept} it keeps a stash to bring back, whose tree a sandboxed command could have written. Git would bring it back outside the sandbox, so pi won't run this there. ${inside}.`
		: undefined;
}
