/**
 * Which of a command's steps walk World's git objects, read by following
 * the folder each step runs in through its `cd`s and the variables set
 * on the way. It changes with what the shell does to a folder; what a
 * walk then does, and the searches beside it, are world-walk.ts's.
 */

import { isAbsolute, join, resolve } from "node:path";
import { type RunStep, throughSubshells } from "./steps.ts";
import type { Where } from "./world-walk.ts";

/**
 * The words that open a step's subshell, group or branch, which the
 * command after them runs past: steps.ts marks where each ends, so a
 * `cd` after them moves what runs within it alone.
 */
export const OPENING = /^(?:\(+\s*|\{\s+|(?:then|do|else|!)\s+)+/;

/** World's checkouts, its git and its trees, as a folder of the home. */
export const WORLD_FOLDER = "world";

/**
 * A git command that walks a repository's objects, past options such as
 * `-C <dir>` and `-c <key>=<value>`: a push (the LFS pre-push hook runs
 * `git rev-list --objects` over what it sends), a fetch or pull, a
 * clone, the repacks, and what merges trees or fills a sparse checkout:
 * a rebase, a cherry-pick, a revert, a merge and `sparse-checkout`. Two World
 * rebases held 3.8 and 3.9 GB each beside other walks at 06:08 on 21
 * November, with no turn (80ECO2). What only steers one of those or
 * reads where it stands walks nothing, and goes free, so a checkout
 * stuck mid-rebase can be put back while memory is pressed: `--abort`,
 * `--quit`, `--show-current-patch` and `--edit-todo`, `sparse-checkout`
 * alone, its `list` and `check-rules`, and help, asked before or after
 * any of these subcommands. `--continue` and `--skip` go on applying
 * commits, so they walk. Options are kept, to read the folders `-C`,
 * `--git-dir` and `--work-tree` name, then the subcommand, and the rest,
 * to read a path it fetches from or clones and what it fetches. Each
 * option reads one way only: `-c`, `-C`, `--git-dir`, `--work-tree` and
 * `--namespace` take the word after them unless they hold it after an
 * `=`, and no other option is read as one of them, so a long run of
 * options can't make the match backtrack.
 */
export const GIT_WALK =
	/(?<![\w.-])git((?:\s+(?:-C\s+\S+|-c\s+\S+|--(?:git-dir|work-tree|namespace)(?:=\S+|\s+\S+)|--(?!(?:git-dir|work-tree|namespace|help)(?![\w-]))\w[\w-]*(?:=\S+)?|-(?![cCh](?:\s|$))\w[\w-]*(?:=\S+)?))*)\s+(push|fetch|pull|clone|gc|repack|pack-objects|(?:rebase|cherry-pick|revert|merge)(?!\s+--(?:abort|quit|show-current-patch|edit-todo)(?![\w-]))|sparse-checkout(?!\s+(?:list|check-rules)(?![\w-])|\s*$))(?!\s+(?:--help|-h)(?![\w-]))(?![\w.=-])(.*)$/;

/** A variable set as a step's first word, as `T=~/world/trees/a/src`. */
const SETS = /^(?:export\s+)?([A-Za-z_]\w*)=(\S*)(?:\s+|$)/;

/** A variable, as `$T` or `${T}`. */
const VARIABLE = /\$(?:\{(\w+)\}|(\w+))/g;

/**
 * The walks of World's git objects a command's steps run: each step
 * running {@link GIT_WALK} in a World checkout, by the folder it runs in, a `cd`
 * before it or its own `-C`, or naming a path in one, as a fetch from
 * or a clone of `~/world/git` does. Each step's folder is followed from
 * the command's own, through each `cd` and the variables set on the
 * way; a folder named through any other variable is unknown, so it
 * counts only for the paths the step names outright. Every other
 * repository's git is left alone.
 */
export function worldWalks(
	steps: readonly RunStep[],
	where: Where,
): RegExpExecArray[] {
	return worldWalkSteps(steps, where).map(({ walk }) => walk);
}

/**
 * The walks {@link worldWalks} reads, each with the place among the
 * steps of the step that runs it, read in one pass over the steps.
 */
export function worldWalkSteps(
	steps: readonly RunStep[],
	where: Where,
): { readonly at: number; readonly walk: RegExpExecArray }[] {
	const world = join(where.home, WORLD_FOLDER);
	const inWorld = (path: string | undefined) =>
		path !== undefined && (path === world || path.startsWith(`${world}/`));
	const start: Walking = {
		folder: where.cwd,
		also: [],
		variables: new Map([["HOME", where.home]]),
	};
	// `cd -` and popd go back where no folder here says, so no cd in a
	// command holding one is read as surely run (F51 of c894782c's round).
	const goesBack = steps.some(({ step }) =>
		/^(?:popd|cd\s+-)(?:\s|$)/.test(step.trim().replace(OPENING, "")),
	);
	const walks = throughSubshells(steps, start, (run, walking) => {
		const {
			step: whole,
			inArray,
			inBranch,
			guarded,
			afterSuccess,
			andToEnd,
		} = run;
		// An array's line holds words, not a command (F77, F91 of ce03a6df's
		// round on #2506).
		if (inArray) return [undefined, walking] as const;
		const variables = new Map(walking.variables);
		const pathOf = (word: string, from: string | undefined) =>
			pathIn(word, from, variables, where.home);
		let step = whole.trim().replace(OPENING, "");
		for (let set = SETS.exec(step); set !== null; set = SETS.exec(step)) {
			const [matched, name = "", raw = ""] = set;
			const value = raw.startsWith("$(") ? undefined : pathOf(raw, "/");
			if (value === undefined) variables.delete(name);
			else variables.set(name, value);
			step = step.slice(matched.length);
			// A substitution that runs on past this step starts a command of
			// its own, which steps.ts keeps to its subshell, as `X=$(cd ~/w &&
			// git push)` pushes from ~/w; one closed in the step moves nothing.
			if (raw.startsWith("$(") && !`${raw}${step}`.includes(")")) {
				step = `${raw.slice(2)} ${step}`.trim();
				break;
			}
		}
		const words = step.split(/\s+/);
		// A negated cd's `&&` runs where it failed (F50 of c894782c's round).
		const negated = /(?:^|\s)!\s/.test(OPENING.exec(whole.trim())?.[0] ?? "");
		// A cd after `&&` with only `&&` after it, to the command's end, is
		// where every step after it runs, if any does, as `mkdir -p x && cd
		// x && git push` pushes from x alone (F28, F30 of c521532b's round).
		// What its `||` or `;` runs may run where it stayed, as may what
		// follows `y || cd x &&` (F41-F49, F63 of the rounds after). A
		// subshell's end puts the walk back, and a branch's body ends at a
		// `;` or line before its closing word, so neither needs a check.
		const surely = afterSuccess && andToEnd && !negated && !goesBack;
		if (words[0] === "cd" || words[0] === "pushd") {
			const to = (from: string | undefined) =>
				words[1] ? pathOf(words[1], from) : where.home;
			const folder = to(walking.folder);
			const others = walking.also.map(to);
			const went = { folder, also: maybeFolders(others, folder) };
			if (surely || !(inBranch || guarded || negated)) {
				return [undefined, { ...went, variables }] as const;
			}
			// A body that may never run, as `if false; then cd /tmp; fi` has,
			// moves the walk only into World, so a push that may be World's
			// is read as one (F76 of ce03a6df's round on #2506), and so does
			// one behind a test, as `[ -d x ] && cd /tmp` has. The folder it
			// may have gone to is kept too, so a relative cd after it into
			// World is read from both (F2, F23 of 63969155's round).
			const stays = inWorld(folder) ? folder : walking.folder;
			const also = [...walking.also, ...others, walking.folder, folder];
			return [
				undefined,
				{ folder: stays, also: maybeFolders(also, stays), variables },
			] as const;
		}
		const after = { folder: walking.folder, also: walking.also, variables };
		const walk = GIT_WALK.exec(step);
		if (walk === null) return [undefined, after] as const;
		if (walk[2] === "push" && pushesNothing(walk[3] ?? "")) {
			return [undefined, after] as const;
		}
		const options = (walk[1] ?? "").trim().split(/\s+/);
		const walksFrom = (from: string | undefined) => {
			let at = from;
			const named: (string | undefined)[] = [];
			options.forEach((option, index) => {
				const next = options[index + 1] ?? "";
				if (option === "-C") at = pathOf(next, at);
				if (option === "--git-dir" || option === "--work-tree") {
					named.push(pathOf(next, at));
				}
				const dir = /^--(?:git-dir|work-tree)=(.+)$/.exec(option)?.[1];
				if (dir !== undefined) named.push(pathOf(dir, at));
			});
			for (const word of (walk[3] ?? "").trim().split(/\s+/)) {
				if (/^(?:[/~.$]|file:\/\/)/.test(word)) named.push(pathOf(word, at));
			}
			return inWorld(at) || named.some(inWorld);
		};
		const walks = [walking.folder, ...walking.also].some(walksFrom);
		return [walks ? walk : undefined, after] as const;
	});
	return walks.flatMap((walk, at) =>
		walk === undefined ? [] : [{ at, walk }],
	);
}

/**
 * Whether a push's words, after `push`, surely make it a dry run with
 * its hooks off, which sends nothing and runs no LFS scan, so walks no
 * objects: publish's dry run to see whether a branch is already there
 * is one. Its last say on each must be `-n` or `--dry-run`, and
 * `--no-verify`, and every word before a `--` must be one git reads
 * only as itself: an option it knows that takes no value, one of
 * {@link VALUED} with the word it takes, a plain name, or a redirection.
 * Anything else could hide a value the words misread, as `-o x
 * --dry-run` would were `-o` not known to take one, or an expansion that
 * becomes options, so it reads as a walk, as every push did before.
 */
function pushesNothing(rest: string): boolean {
	const words = rest.trim().split(/\s+/);
	let dry = false;
	let hooks = true;
	for (let at = 0; at < words.length; at += 1) {
		const word = words[at] ?? "";
		if (word === "--") break;
		if (REDIRECTION.test(word)) {
			if (/[>&]$/.test(word)) at += 1;
			continue;
		}
		if (!PLAIN.test(word)) return false;
		if (word === "-n" || word === "--dry-run") dry = true;
		else if (word === "--no-dry-run") dry = false;
		else if (word === "--no-verify") hooks = false;
		else if (word === "--verify") hooks = true;
		else if (VALUED.has(word)) {
			if (!PLAIN.test(words[at + 1] ?? "")) return false;
			at += 1;
		} else if (word.startsWith("-") && !BARE.test(word)) return false;
	}
	return dry && !hooks;
}

/** A word the shell passes as it is, with no quote, expansion or glob. */
const PLAIN = /^[\w./:@+=,^~-]+$/;

/** A redirection, as `2>&1`, `>log` or `>` before its file. */
const REDIRECTION = /^(?:\d|&)?>>?/;

/** The push options that take the next word as their value. */
const VALUED: ReadonlySet<string> = new Set([
	"-o",
	"--push-option",
	"--repo",
	"--receive-pack",
	"--exec",
	"--recurse-submodules",
]);

/**
 * The push options that take no next word: a value of their own comes
 * only after an `=`, and an option given in full, since git also takes a
 * prefix such as `--rep` for `--repo`, which then takes the next word.
 */
const BARE =
	/^(?:-[qvfud46]|--(?:no-)?(?:quiet|verbose|force|all|branches|mirror|tags|follow-tags|atomic|thin|progress|force-if-includes|ipv4|ipv6|porcelain|prune|delete|set-upstream|signed|force-with-lease)(?:=[\w./:@+,^~-]*)?|--(?:repo|receive-pack|exec|push-option|recurse-submodules)=[\w./:@+,^~-]+)$/;

/**
 * What {@link worldWalkSteps} carries from step to step: the folder the
 * shell is in, when known, and the variables set on the way.
 */
interface Walking {
	readonly folder: string | undefined;
	/** The other folders a cd that may not have run leaves it maybe in. */
	readonly also: readonly string[];
	readonly variables: ReadonlyMap<string, string>;
}

/**
 * The most folders a walk keeps as maybe: each guarded cd adds one, so a
 * long chain of them is held to its latest few rather than growing.
 */
const MAYBE_FOLDERS = 8;

/** The known `folders` other than `folder`, once each, the latest kept. */
function maybeFolders(
	folders: readonly (string | undefined)[],
	folder: string | undefined,
): string[] {
	const known = folders.filter(
		(each): each is string => each !== undefined && each !== folder,
	);
	return [...new Set(known)].slice(-MAYBE_FOLDERS);
}

/**
 * A path a step names, as the shell would expand it from `from`, its
 * `~` and its variables read from `variables`; nothing when a variable
 * it names is unknown, or it is relative to a folder that is.
 */
function pathIn(
	word: string,
	from: string | undefined,
	variables: ReadonlyMap<string, string>,
	home: string,
): string | undefined {
	let unknown = false;
	const expanded = word
		.replace(/^file:\/\//, "")
		.replace(/^~(?=\/|$)/, home)
		.replace(VARIABLE, (_, braced, bare) => {
			const value = variables.get(braced ?? bare);
			if (value === undefined) unknown = true;
			return value ?? "";
		});
	if (unknown) return undefined;
	if (isAbsolute(expanded)) return resolve(expanded);
	return from === undefined ? undefined : resolve(from, expanded);
}
