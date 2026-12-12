/**
 * Where pi may run git outside the fence, and how.
 *
 * Git runs a repository's settings and hooks as their owner: a
 * `core.fsmonitor` in its config is a program git starts. pi runs git
 * outside the fence (the work tool, the review tools, the write
 * classifier), so a folder whose git a fenced command could shape is a
 * way out of it. The fence keeps each repository's settings, hooks and
 * `worktrees` read-only where `gitFolders` finds it, but a tree's `.git`
 * file, and any repository elsewhere, stays writable inside.
 *
 * So before pi runs git in a folder, this finds the git that folder
 * answers to. A tree's `.git` file is taken only when its own folder in
 * a repository's `worktrees` points back at it and names that
 * repository, which a fenced command can't arrange, and git is then
 * told that folder outright, so a `.git` file changed later counts for
 * nothing. The repository must also be one the fence guards for a tree
 * where the work tool cuts them, and for anything at all when this
 * session's own commands run fenced. A repository's git folder that
 * holds a `commondir` of its own is refused, since git would read its
 * settings from wherever that names, and every git that runs has
 * `core.fsmonitor` off. On a cloud room, whose checkouts and trees no
 * fence guards, git runs with every program the repository's own
 * settings could name put aside (`own-settings.ts`). Git also starts in
 * a repository inside the one it runs in, where the index names it, so
 * a held git runs only where each such one is a submodule the fence
 * keeps (`nested-gits.ts`).
 *
 * A folder with no git at or above it gets git as asked, since git
 * finds nothing there to run, but only as it stands now: a command can
 * put a `.git` there while the git waits for the machine's queue. So
 * where the work tool cuts trees, which each must be a worktree, such
 * a folder is refused, and elsewhere the git carries the folder, so
 * the queue looks again when its turn comes (`queued-exec.ts`).
 *
 * Each of git's files is read only when plain and without waiting,
 * since a fenced command chooses what stands at a tree's `.git`, and a
 * fifo there would hold every git pi runs and reclaim's survey.
 *
 * Long because it makes one decision, where pi's git may run and as
 * what, from one reading of the folder: a checkout, a tree and a
 * room's repository are told apart by the same facts, and the reading
 * ahead and the held run are that decision asked two more ways.
 */

import { lstatSync, realpathSync, statSync } from "node:fs";
import {
	basename,
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
	sep,
} from "node:path";
import type { Exec, ExecResult } from "../../core/exec/index.ts";
import { readPlain } from "../../core/work/plain-file.ts";
import { guardsGitFolder } from "../fence/fence.ts";
import type { Disk } from "../fence/fence-disk.ts";
import {
	namedHomeDoubt,
	namedRepositoryHomes,
} from "../fence/fence-repository-homes.ts";
import { finishesWritten, type Halted } from "./halted-git.ts";
import {
	type Gitlinks,
	KEPT_CLOSED,
	keptAhead,
	listed,
} from "./index-gitlinks.ts";
import { landsAt } from "./leads-to.ts";
import {
	byOneName,
	commandOf,
	entersRegardless,
	keptOut,
	NOT_ENTERED,
	NOT_STASHED,
	nestedGits,
	type Outer,
	optionsBefore,
	PLAIN,
} from "./nested-gits.ts";
import { ownSettingsAside } from "./own-settings.ts";
import { lentOf, type Planted, plantedLink } from "./planted-links.ts";
import {
	lookedBehind,
	type Name,
	type Staging,
	type Why,
} from "./staged-back.ts";

/** A path as it really is, or as given when it can't be resolved. */
export function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}

/**
 * Whether `path` is `folder` or lies inside it, each where it leads past
 * its links, made yet or not, as a Mac's /tmp leads to /private/tmp
 * (leads-to.ts). Where either's links can't be followed it is judged as
 * far as they lead and spelled past that, where realpath's failure once
 * left the whole path spelled: callers ask this both to let a path in and
 * to refuse one, so no answer here would be the safe one for all of them,
 * and the fence's own checks refuse such a path outright
 * (sandbox-files.ts). A walk past the system's path length is one such:
 * the system may still follow it, so where it lands is not what this
 * says, though what a fenced command may write is held by the fence.
 */
export function within(path: string, folder: string): boolean {
	return lies(landsAt(path), landsAt(folder));
}

/**
 * Whether `path` is `folder` or lies inside it, both taken as they are,
 * no link in either followed: where each already says where it leads, or
 * where a link itself lies, which a command writing `folder` may take out.
 */
export function lies(path: string, folder: string): boolean {
	const between = relative(folder, path);
	// A child named `..x` lies inside; only `..` and what climbs past it don't.
	return !(
		between === ".." ||
		between.startsWith(`..${sep}`) ||
		isAbsolute(between)
	);
}

/**
 * The folder a `.git` file names, read from `tree`, as it really is;
 * nothing when `tree` has no plain `.git` file naming one.
 */
export function namedGitFolder(tree: string): string | undefined {
	const named = /^gitdir: (.+)$/m.exec(
		readPlain(join(tree, ".git")) ?? "",
	)?.[1];
	return named ? real(resolve(tree, named.trim())) : undefined;
}

/**
 * The worktree's own folder in its repository's `worktrees` that the
 * `.git` file in `tree` names, when that folder points back at this
 * `.git`; nothing otherwise. A command writes the `.git` file, but not
 * another tree's way back, so a `.git` planted to name another tree's
 * folder names nothing.
 */
export function ownWorktreeFolder(tree: string): string | undefined {
	const own = namedGitFolder(tree);
	if (!own || basename(dirname(own)) !== "worktrees") return undefined;
	const back = readPlain(join(own, "gitdir"))?.trim();
	if (!back) return undefined;
	return real(resolve(own, back)) === real(join(tree, ".git"))
		? own
		: undefined;
}

/**
 * The git folder of the repository `cwd` is a worktree of, or nothing
 * when it isn't one.
 *
 * The `.git` file naming it lies in the working folder, which commands
 * write, so it is taken only when the folder it names is a worktree's
 * own, in its repository's `worktrees`, and points back at this `.git`;
 * a command can make neither outside its work. A repository holding the
 * home folder is never given.
 */
export function worktreeRepository(
	cwd: string,
	home: string,
): string | undefined {
	try {
		const own = ownWorktreeFolder(cwd);
		if (!own) return undefined;
		const repository = dirname(dirname(own));
		if (!statSync(join(repository, "objects")).isDirectory()) return undefined;
		return within(home, repository) ? undefined : repository;
	} catch {
		// No .git file here, or one naming no worktree of a repository.
		return undefined;
	}
}

/** A worktree's git: its own folder, and its repository's git folder. */
export interface TreeGit {
	readonly gitDir: string;
	readonly common: string;
}

/**
 * The git of the worktree at `tree`, when its `.git` file, its git
 * folder's way back and that folder's `commondir` all agree on one
 * repository outside the home folder; nothing otherwise.
 */
export function treeGit(tree: string, home: string): TreeGit | undefined {
	const common = worktreeRepository(tree, home);
	if (common === undefined) return undefined;
	try {
		const own = namedGitFolder(tree);
		if (!own) return undefined;
		const named = readPlain(join(own, "commondir"))?.trim();
		if (!named) return undefined;
		return real(resolve(own, named)) === real(common)
			? { gitDir: own, common }
			: undefined;
	} catch {
		// A git folder with no commondir is no worktree git cut.
		return undefined;
	}
}

/** What git must hold to, for the session asking. */
export interface GitRules {
	/** The home folder, as it really is. */
	readonly home: string;
	/** Whether this session's commands run fenced or sandboxed. */
	readonly fenced: boolean;
	/** Where the work tool cuts trees, each of which must be a worktree. */
	readonly trees: string;
	readonly disk?: Disk;
	/** A cloud room's root, `/world` unless a test names another. */
	readonly room?: string;
}

/**
 * How git may run: with these arguments, or not at all, and why, with
 * the top of the repository it found, which a refusal still knows.
 */
export type GitRun =
	| {
			readonly args: readonly string[];
			/**
			 * The folder, as it really is, where no git stood at or above
			 * when this was answered, which must still hold none when git
			 * starts.
			 */
			readonly unrooted?: string;
			/**
			 * Set where these arguments answer a reading of the repository's
			 * own settings, which a sandboxed command can write: a git that
			 * waits before it starts must find them as they were read.
			 */
			readonly settled?: Settled;
			/**
			 * Set where these arguments carry on or end a rebase kept in a
			 * git folder a sandboxed command writes: a git that waits before
			 * it starts must find what is kept as it was read.
			 */
			readonly halted?: Halted;
			/**
			 * The parts of the git folders sandboxed commands write, where no
			 * link stood: a git that waits before it starts must find none.
			 */
			readonly linkless?: readonly string[];
			/**
			 * Set for a git that stages, where a sandboxed command writes
			 * the working folder: what the look read of the repository, for
			 * the look behind it once it ends (`stagedBack`).
			 */
			readonly staged?: Staging;
	  }
	| {
			readonly refused: string;
			readonly top: string;
			/**
			 * Set where the tree's own session can end the refusal from
			 * inside it, so the tree isn't one nothing can read: reclaim and
			 * release leave it be.
			 */
			readonly curable?: true;
	  };

/** The git `folder` answers to, as git would find it walking up. */
/** A reading of a repository's own settings a waiting git looks at again. */
export interface Settled {
	/** The git folder the settings were read from. */
	readonly git: string;
	/** The print of what a sandboxed command can write of them. */
	readonly print: string;
}

type FoundGit =
	| { readonly kind: "none"; readonly at: string }
	| { readonly kind: "tree"; readonly top: string }
	| { readonly kind: "repository"; readonly top: string; readonly git: string }
	| { readonly kind: "link"; readonly top: string };

/**
 * The first git above or at `folder`: a tree's `.git` file, a repository or a bare one.
 * A bare one is taken whatever its `HEAD` is, with `objects` a link
 * too, since git follows a link to either, or with a `commondir` in
 * place of `objects`, since git then reads those from the folder it
 * names: a folder shaped so that git would take it is never read as
 * holding none.
 */
function foundGit(folder: string): FoundGit {
	const start = real(resolve(folder));
	let at = start;
	for (;;) {
		const dotGit = join(at, ".git");
		const kind = kindOf(dotGit);
		if (kind === "link") return { kind: "link", top: at };
		if (kind === "file") return { kind: "tree", top: at };
		if (kind === "folder") return { kind: "repository", top: at, git: dotGit };
		const objects = kindOf(join(at, "objects"));
		if (
			kindOf(join(at, "HEAD")) !== undefined &&
			(objects === "folder" ||
				objects === "link" ||
				kindOf(join(at, "commondir")) !== undefined)
		) {
			return { kind: "repository", top: at, git: at };
		}
		const up = dirname(at);
		if (up === at) return { kind: "none", at: start };
		at = up;
	}
}

/** What is at `path`, not following a link. */
function kindOf(path: string): "file" | "folder" | "link" | undefined {
	try {
		const stat = lstatSync(path);
		if (stat.isSymbolicLink()) return "link";
		return stat.isDirectory() ? "folder" : "file";
	} catch {
		// Nothing there.
		return undefined;
	}
}

/**
 * What every git pi runs outside the fence is given first: no
 * filesystem monitor, the one setting that starts a program on every
 * status, whatever the repository's own settings say.
 */
const OUTSIDE_SETTINGS = ["-c", "core.fsmonitor=false"] as const;

/**
 * What every git held to the guard is given: no replaying of recorded
 * resolutions. Git keeps the paths it replays in `MERGE_RR`, in a
 * tree's own git folder, which a sandboxed command writes, and takes
 * them as written, so a commit copied a file outside the tree, named
 * by its whole path, into `rr-cache` for the command to read, and
 * rewrote one whose text the command knew (lab 27 on git 2.56.1;
 * council 000016 on #2688, F22). Told so on its command line, which
 * outranks the repository's own settings, git reads no `MERGE_RR` at
 * all. Given wherever the guard holds rather than only where it knows
 * the git folder written, so it rests on no reading of the fence.
 */
export const NOT_REPLAYED = ["-c", "rerere.enabled=false"] as const;

/**
 * What every git held to the guard is given beside it: no tidying of
 * the repository once it ends. A commit, a rebase or a fetch that
 * finds enough loose objects, which a sandboxed command can make,
 * starts `gc --auto` behind it, and that runs on after pi's git ends,
 * long after the guard's look: it rewrites each record under `logs`
 * and the files under `objects/info` through a lock that follows a
 * link made by then (council 000019 on #2693, F19, F26). Both are
 * given: git since 2.29 starts `maintenance run --auto`, which the
 * second stops, and an older one `gc --auto`, which reads only the
 * first. The person's own git tidies as before, and so does a
 * session's with no sandbox, but in a tree the work tool cut, which
 * any session's sandboxed commands write, so the guard holds there
 * for every session (council 000021 on #2695, F3, F17, F22).
 */
export const NOT_TIDIED = [
	"-c",
	"gc.auto=0",
	"-c",
	"maintenance.auto=false",
] as const;

/**
 * What a git is given besides, where its git folder is a sandboxed
 * command's to write: a rebase it starts moves no branch but the one
 * rebased, whatever the person's own settings say. Where
 * `rebase.updateRefs` is set, git keeps the other branches to move in
 * `rebase-merge/update-refs` and as steps of their own, and pi
 * carries no halted rebase on from either, since a command could
 * have written them (`halted-git.ts`): pi's own rebase of a stack
 * halted where nothing pi runs would resume it (council 000018 on
 * #2691, F4, F12, F17, F22). The work tool moves a stack's branches
 * itself, one rebase each.
 */
export const NOT_MOVED = ["-c", "rebase.updateRefs=false"] as const;

/**
 * Why git won't run in the working folder `top` beside what the look
 * found in its git folders (`planted-links.ts`), and what ends it: a
 * link or a pipe is removed, a folder that couldn't be looked through
 * is made one that can.
 */
function besidePlanted(
	top: string,
	planted: Planted,
	lent: readonly string[],
): GitRun {
	return {
		top,
		curable: true,
		refused: plantedSaid(top, planted, lent),
	};
}

/** The words of that refusal. `lent` is the folders that were looked through. */
function plantedSaid(
	top: string,
	planted: Planted,
	lent: readonly string[],
): string {
	// Its name is a sandboxed command's to choose, and a model reads the
	// refusal: one that isn't plain isn't said (F18). Only the part
	// below the folder looked through is the command's, and that
	// folder is said either way (round 000002 on #2701, F7).
	const at = (path: string) => {
		const under = lent.find(
			(one) => path === one || path.startsWith(`${one}/`),
		);
		const chosen = under === undefined ? path : path.slice(under.length + 1);
		if (chosen === "" || PLAIN.test(chosen)) return path;
		return under === undefined
			? "Something whose name isn't plain enough to say"
			: `Something in ${under} whose name isn't plain enough to say`;
	};
	const [what, cure] =
		"link" in planted
			? [`${at(planted.link)} is a link`, "Remove it"]
			: "pipe" in planted
				? [`${at(planted.pipe)} is a named pipe`, "Remove it"]
				: [
						`${at(planted.unread)} couldn't be looked through for a link`,
						"Let each folder there be listed, or keep fewer files in them,",
					];
	return `${what}, in a part of ${top}'s git folders that sandboxed commands write. Git follows a link there as it reads and writes, to a file outside the sandbox: a commit wrote its message over the file one led to. A pipe holds git at its read until a command lets it go, past this look. So git won't run there for pi outside the sandbox. ${cure} and ask again.`;
}

/**
 * The commands of git's that put names in the index from the working
 * folder. Git's other name for `add`, `stage`, is read as `add`
 * before any of this (`byOneName`).
 */
const STAGES = new Set(["add", "commit"]);

/**
 * What the look behind a git that stages in `outer` needs of it:
 * `named` is the gitlinks its index named at this look. The git that
 * takes one out again runs from its top with the git folder and the
 * working folder named, given what any git held there is, and told to
 * enter and open nothing.
 */
function stagingOf(
	outer: Outer,
	given: readonly string[],
	named: readonly string[],
): Staging {
	return {
		top: outer.top,
		gitDir: outer.gitDir,
		naming: outer.naming,
		takes: [
			...given,
			...NOT_REPLAYED,
			...NOT_TIDIED,
			...NOT_ENTERED,
			...KEPT_CLOSED,
			"-C",
			outer.top,
			...outer.naming,
			// A checkout the fence keeps is named by its git folder alone.
			...(outer.naming.some((word) => word.startsWith("--work-tree="))
				? []
				: [`--work-tree=${outer.top}`]),
		],
		named,
		lent: outer.lent ?? [],
	};
}

/** `args` as git runs them outside the fence. */
function outside(args: readonly string[]): GitRun {
	return { args: [...OUTSIDE_SETTINGS, ...args] };
}

/**
 * `args` as git runs them outside the fence in `outer`, a repository
 * sandboxed commands write in: only where git would start in no
 * repository inside it but a submodule the fence keeps
 * (`nested-gits.ts`), and told to enter none where it holds none or
 * one's folder stands empty. A command that enters every submodule
 * whatever it is told isn't run where a folder stands empty, which a
 * sandboxed command could fill before git starts. Where the index
 * keeps folders closed, git is told to open none. Where the git
 * folder is a sandboxed command's to write, a halted rebase is carried
 * on only from what git itself keeps for steps that run nothing
 * (`halted-git.ts`), and git replays no recorded resolution
 * (`NOT_REPLAYED`) and tidies nothing behind it (`NOT_TIDIED`), and
 * a rebase it starts moves no branch but the one rebased
 * (`NOT_MOVED`). Where a link or a named pipe stands in the parts of
 * the git folders sandboxed commands write, git doesn't run, since it
 * writes to wherever a link leads (`planted-links.ts`). They are
 * looked through once the index's gitlinks are read, as near git's
 * start as this comes. Where that reading has git list the index,
 * they are looked through before it too: the listing git reads the
 * tree's `HEAD`, and would wait at a pipe there on pi's one loop, to
 * be read as an index nobody could read (council 000021 on #2695,
 * F21, F24). A reading that failed all the same is looked behind
 * before it is said to be that (round 000001 on #2697, F1, F8, F15,
 * F21). So a kept listing costs one look, as it always did, and a
 * listing made costs two. `given` is what that git is given first.
 */
function alone(
	outer: Outer,
	args: readonly string[],
	list: Gitlinks | undefined,
	given: readonly string[] = OUTSIDE_SETTINGS,
): GitRun {
	const lent = outer.lent ?? [];
	let listings = 0;
	let planted: Planted | undefined;
	let named: readonly string[] = [];
	const nested = nestedGits(
		outer,
		(naming, gitDir) => {
			if (listings++ === 0) planted = plantedLink(lent);
			return planted === undefined
				? (list ?? listed)(naming, gitDir)
				: undefined;
		},
		undefined,
		(links) => {
			named = links;
		},
	);
	if (planted !== undefined) return besidePlanted(outer.top, planted, lent);
	if ("refused" in nested) {
		// An index that couldn't be read may be a link itself, and a
		// listing that failed may have met what was made since the look
		// before it: said as that, which the tree's session can end.
		const met = plantedLink(lent);
		if (met !== undefined) return besidePlanted(outer.top, met, lent);
		return {
			top: outer.top,
			refused: nested.refused,
			...(nested.curable ? { curable: true as const } : {}),
		};
	}
	const since = plantedLink(lent);
	if (since !== undefined) return besidePlanted(outer.top, since, lent);
	if (nested.unfilled && entersRegardless(args)) {
		return {
			top: outer.top,
			refused: `${outer.top} holds a submodule's folder that stands empty, which a sandboxed command could fill with a repository of its own before git starts, and this git enters every submodule whatever it is told, so pi won't run it there outside the sandbox. Run it as a command of your own, inside the sandbox.`,
		};
	}
	const finishes = outer.written
		? finishesWritten(outer.top, outer.gitDir, args)
		: {};
	if ("refused" in finishes) {
		return { top: outer.top, refused: finishes.refused, curable: true };
	}
	const halted = {
		...(finishes.held === undefined ? {} : { halted: finishes.held }),
		...(lent.length === 0 ? {} : { linkless: lent }),
		...(STAGES.has(commandOf(args) ?? "")
			? { staged: stagingOf(outer, given, named) }
			: {}),
	};
	const shut = nested.closed ? KEPT_CLOSED : [];
	const told = [
		...shut,
		...keptOut(args, nested.empty, nested.entered, nested.holding),
	];
	const opening = [
		...given,
		...NOT_REPLAYED,
		...NOT_TIDIED,
		...(outer.written ? NOT_MOVED : []),
	];
	if (nested.entered) return { args: [...opening, ...told], ...halted };
	const first = nested.unfilled
		? [...NOT_ENTERED, ...NOT_STASHED]
		: NOT_ENTERED;
	return { args: [...opening, ...first, ...told], ...halted };
}

/**
 * `args` as git runs them outside the fence in a repository only a
 * room accepts, whose own settings a sandboxed command can write: with
 * each program those could name put aside, or not at all where one
 * can't be (`own-settings.ts`). `git` is the git folder those settings
 * are read from, and `named` what names the repository to git. Where
 * it has a working folder, `outer`, git is held out of any repository
 * inside it too (`alone`).
 *
 * A refusal over the settings is one the tree's own session can end,
 * so it is said as curable: a sandboxed command that writes a setting
 * mustn't have reclaim read the tree as one nothing can read and move
 * it aside (council 000001, F2).
 *
 * A push isn't run at all. The repository's hooks are off here, since
 * a sandboxed command can write them, and its pre-push hook is what
 * checks a push: World's takes pushes one at a time and keeps large
 * files out. A push without it is worse than none, so it is refused,
 * and runs where the hook is under the sandbox with it (85PKB2 on
 * #2667).
 */
function unguarded(
	top: string,
	git: string,
	args: readonly string[],
	named: readonly string[],
	root: string,
	list: Gitlinks | undefined,
	outer?: Outer,
): GitRun {
	if (commandOf(args) === "push") {
		return {
			top,
			refused: `${top} is a repository whose hooks a sandboxed command on this cloud room can write, so pi's git runs there with them off, and a push would go without what its pre-push hook checks: pi won't push from there outside the sandbox. Run the push as a command of your own, where the hook runs under the sandbox.`,
		};
	}
	// Those settings are read with git, which waits at a pipe put at the
	// git folder's `HEAD` as the listing does, so the look comes before
	// it here too (round 000001 on #2697, F16, F22).
	const planted = plantedLink(outer?.lent ?? []);
	if (planted !== undefined) {
		return besidePlanted(top, planted, outer?.lent ?? []);
	}
	const aside = ownSettingsAside(top, [`--git-dir=${git}`], {
		written: (path) => roomWrites(path, root),
	});
	if ("refused" in aside) {
		return { top, refused: aside.refused, curable: true };
	}
	const all = [...named, ...args];
	const run =
		outer === undefined
			? { args: [...aside.args, ...all] }
			: alone(outer, all, list, aside.args);
	return "refused" in run
		? run
		: { ...run, settled: { git, print: aside.print } };
}

/**
 * Why git won't run with `git` as a repository's git folder, when it
 * holds a `commondir`: git would read the settings of the folder that
 * names, which needn't be one the fence guards. Only a worktree's own
 * git folder has one.
 */
function redirected(top: string, git: string): GitRun | undefined {
	return kindOf(join(git, "commondir")) === undefined
		? undefined
		: {
				top,
				refused: `${top}'s git folder ${git} holds a commondir, which would have git read the settings of another folder, so git won't run there.`,
			};
}

/** What a fenced session is told to do instead of naming an unguarded repository. */
const CUT_ELSEWHERE =
	"Cut the tree from a checkout under ~/src, or under a repository home the person's settings name in sections.fence.repositoryHomes, whose settings the fence keeps read-only (`work tree`).";

/**
 * Where a cloud room keeps World's shared objects (`world.git/objects`,
 * which marks a room), its checkouts (`src`), the trees its sessions
 * cut (`trees`), and World's own repository and trees in World's layout
 * (`home/world`: `git` and `trees`, where the room's base folder for
 * World's tools is `/world/home`).
 */
export const ROOM_ROOT = "/world";

/** The folders under a room's root whose repositories pi's git accepts. */
const ROOM_ACCEPTS = [
	["src"],
	["trees"],
	["home", "world", "git"],
	["home", "world", "trees"],
];

/**
 * Whether pi's git accepts a repository at `top` on a cloud room as it
 * accepts one under ~/src on the desktop: one under the room's checkouts
 * or trees. Joel's ruling of 2 December, 17:46: a room is held to the
 * desktop's own bar, no higher, so World's trees there are ones pi's git
 * accepts, in the room's trees and in World's own layout alike; review
 * rounds, the ready gate and the work tool's record and push need it.
 * Each folder from the room's root down to an accepted one must be a
 * folder, never a link: a sandboxed command that can write the room's
 * home could otherwise point one at any repository on the machine. A sandboxed command on the room can write such a tree's
 * `.git`, as one on the desktop can write a checkout's working files,
 * and the repository's settings and hooks besides, so git runs there
 * only as `unguarded` has it.
 */
function roomAccepts(top: string, root: string): boolean {
	if (kindOf(join(root, "world.git", "objects")) !== "folder") return false;
	return ROOM_ACCEPTS.some(
		(parts) =>
			parts.every(
				(_, at) => kindOf(join(root, ...parts.slice(0, at + 1))) === "folder",
			) && within(top, join(root, ...parts)),
	);
}

/**
 * Whether `path`, named whole, lies in a folder of the room at `root`
 * whose repositories pi's git accepts: one a sandboxed command there
 * writes, so a program a machine's setting names in it is such a
 * command's to write (council 000001, F6).
 */
export function roomWrites(path: string, root: string): boolean {
	return (
		isAbsolute(path) &&
		ROOM_ACCEPTS.some((parts) => within(path, join(root, ...parts)))
	);
}

/** A repository's folder name the door may name as it is. */
const PLAIN_NAME = /^[\w.-]+$/;

/**
 * The door a refusal opens with, when the repository refused at `top`
 * has a checkout of its own name under ~/src: on a cloud room a session
 * starts in /world/src/REPO, which the fence doesn't guard, while
 * ~/src/REPO is the same repository by a door it does, so a session
 * asking for a tree there is told where to cut it before why
 * (WCJQSG, 2 December). Nothing when no such checkout stands, or `top`
 * is that checkout. The door goes by folder name alone, so it says
 * it holds only if the two are the same repository, and names the
 * checkout by its whole path, since the work tool takes no `~`.
 */
function doorFor(top: string, home: string): string {
	const name = basename(top);
	if (!PLAIN_NAME.test(name)) return "";
	const checkout = join(home, "src", name);
	if (resolve(top) === checkout) return "";
	if (kindOf(join(checkout, ".git")) === undefined) return "";
	return `${DOOR_OPENS}${name}, if it's the same repository: \`work tree\` with checkout ${checkout}. `;
}

/** How {@link doorFor}'s door opens. */
const DOOR_OPENS = "Cut it from ~/src/";

/**
 * A refusal without the door it may open with, so what reads its kind
 * finds it starting with the folder refused, as every refusal does.
 */
export function withoutDoor(refused: string): string {
	if (!refused.startsWith(DOOR_OPENS)) return refused;
	const end = refused.indexOf(". ");
	return end < 0 ? refused : refused.slice(end + 2);
}

/** The repository a worktree's common git folder belongs to, as its top. */
const repositoryOf = (common: string) =>
	basename(common) === ".git" ? dirname(common) : common;

/**
 * What to do about the unguarded git folder `git`: where it lies in a
 * named home pi trusts no more, why and how it may be trusted again,
 * since cutting the tree there again would be refused the same way.
 */
function whatToDo(git: string, home: string): string {
	const top = namedRepositoryHomes(home).find((each) => lies(git, each));
	const doubt = top === undefined ? undefined : namedHomeDoubt(home, top);
	return doubt === undefined ? CUT_ELSEWHERE : `${doubt}.`;
}

/**
 * How git may run `args` in `folder` for pi, outside the fence: as
 * asked, with a tree's own git folder and working folder named
 * outright, or not at all, saying why. A caller that names the git
 * folder itself has chosen it, so its arguments go as they are. `list`
 * reads an index's gitlinks in git's place, for a reading ahead.
 */
export function gitRun(
	folder: string,
	asked: readonly string[],
	rules: GitRules,
	list?: Gitlinks,
): GitRun {
	const args = byOneName(asked);
	// Read among git's own options only: a path an add is given can be
	// spelled like one, and went unguarded (council 000015 on #2686, F18).
	if (
		optionsBefore(args).some(
			(arg) => arg === "--git-dir" || arg.startsWith("--git-dir="),
		)
	) {
		return outside(args);
	}
	const found = foundGit(folder);
	// Every folder where the work tool cuts trees is a worktree, so one
	// whose git is none, or a repository above the trees, had its own
	// taken away.
	const start = real(resolve(folder));
	const above = found.kind === "repository" && !within(found.top, rules.trees);
	if ((found.kind === "none" || above) && within(start, rules.trees)) {
		return {
			top: start,
			refused: `${start} lies where the work tool cuts trees but holds no .git, as when a command removed it, so git won't run there: a .git put back later could name a git folder of a command's own. Release the tree and cut it again.`,
		};
	}
	if (found.kind === "none") return { ...outside(args), unrooted: found.at };
	if (found.kind === "link") {
		return {
			top: found.top,
			refused: `${found.top}'s .git is a link, which pi won't follow outside the sandbox: git would run whatever settings it leads to.`,
		};
	}
	if (found.kind === "repository") {
		const elsewhere = redirected(found.top, found.git);
		if (elsewhere) return elsewhere;
		if (within(found.top, rules.trees)) {
			return {
				top: found.top,
				refused: `${found.top} lies where the work tool cuts trees but holds a repository of its own rather than a worktree, so git won't run there. Release it and cut it again.`,
			};
		}
		if (!rules.fenced) return outside(args);
		const guarded = guardsGitFolder(real(found.git), rules.home, rules.disk);
		if (!guarded && !roomAccepts(found.top, rules.room ?? ROOM_ROOT)) {
			return {
				top: found.top,
				refused: `${doorFor(found.top, rules.home)}${found.top} is a repository the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox. ${whatToDo(real(found.git), rules.home)}`,
			};
		}
		// A bare repository has no working folder to hold another.
		const bare = found.git === found.top;
		if (guarded) {
			if (bare) return outside(args);
			return alone(
				{
					top: found.top,
					gitDir: found.git,
					naming: [`--git-dir=${found.git}`],
					modules: join(real(found.git), "modules"),
					absorbs: true,
					lent: lentOf(found.git),
				},
				args,
				list,
			);
		}
		// Named outright, as a tree's is: left to find a repository for
		// itself, git passes over a `.git` folder it won't take and reads
		// the one above, whose settings nobody read (council 000001 on
		// #2667, F24). Named, it runs in the folder read or not at all.
		const named = bare
			? [`--git-dir=${found.git}`]
			: [`--git-dir=${found.git}`, `--work-tree=${found.top}`];
		return unguarded(
			found.top,
			found.git,
			args,
			named,
			rules.room ?? ROOM_ROOT,
			list,
			bare
				? undefined
				: {
						top: found.top,
						gitDir: found.git,
						naming: named,
						written: true,
						lent: lentOf(found.git),
					},
		);
	}
	const tree = treeGit(found.top, rules.home);
	if (!tree) {
		return {
			top: found.top,
			refused: `${found.top}'s .git file names no worktree whose repository names it back, so git won't run there: a command may have pointed it at a git folder of its own. Release the tree and cut it again.`,
		};
	}
	// A tree where the work tool cuts them is held to this in every
	// session: any session's sandboxed commands can write its `.git` file,
	// and a repository's `worktrees` folder outside the fence's guard can
	// be laid out to agree with it.
	const elsewhere = redirected(found.top, tree.common);
	if (elsewhere) return elsewhere;
	const cut = within(found.top, rules.trees);
	const named = [`--git-dir=${tree.gitDir}`, `--work-tree=${found.top}`];
	if (!(rules.fenced || cut)) return outside([...named, ...args]);
	const guarded = guardsGitFolder(real(tree.common), rules.home, rules.disk);
	if (
		!guarded &&
		!roomAccepts(repositoryOf(tree.common), rules.room ?? ROOM_ROOT)
	) {
		return {
			top: found.top,
			refused: `${doorFor(repositoryOf(tree.common), rules.home)}${found.top} is a worktree of ${tree.common}, which the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox. ${whatToDo(real(tree.common), rules.home)}`,
		};
	}
	// A tree's own submodules lie in its own git folder, which its
	// session writes, so only the repository's `modules` counts as kept.
	const outer = {
		top: found.top,
		gitDir: tree.gitDir,
		naming: named,
		modules: guarded ? join(real(tree.common), "modules") : undefined,
		written: true as const,
		// The tree's own last: it holds the names git writes, so it is
		// the last of them looked through before git starts (F21).
		lent: [...lentOf(tree.common), tree.gitDir],
	};
	// A session with no sandbox has no command its git must be kept from
	// here, so its tree is read and pushed from as before: today's room
	// lanes run none, and the work tool's push is theirs (council 000004,
	// F75).
	return guarded || !rules.fenced
		? alone(outer, [...named, ...args], list)
		: unguarded(
				found.top,
				tree.gitDir,
				args,
				named,
				rules.room ?? ROOM_ROOT,
				list,
				outer,
			);
}

/** How many indexes are read ahead for one git: the repository's and its submodules', one inside another. */
const READ_AHEAD = 8;

/**
 * Reads ahead, off pi's loop, each index `gitRun` would list for this
 * git, so its look that follows finds them kept: listing a large index
 * takes seconds, and that look is made on the one loop every session
 * of this process shares (council 000002 on #2670, F5, F26, F33). It
 * settles nothing: `gitRun` still looks and judges, and lists for
 * itself whatever this didn't keep.
 */
async function readAhead(
	folder: string,
	args: readonly string[],
	rules: GitRules,
): Promise<void> {
	try {
		for (let read = 0; read < READ_AHEAD; read++) {
			const next = wantedListing(folder, args, rules);
			if (next === undefined) return;
			if (!(await keptAhead(next.gitDir, next.naming))) return;
		}
	} catch {
		// The look that follows reads for itself.
	}
}

/** The first index `gitRun` would have git list, which ends its look there. */
class Wanted extends Error {
	readonly gitDir: string;
	readonly naming: readonly string[];
	constructor(gitDir: string, naming: readonly string[]) {
		super("an index to list");
		this.gitDir = gitDir;
		this.naming = naming;
	}
}

/**
 * The first index `gitRun` would have git list for this git, or
 * nothing where it lists none: one it keeps, or a git it refuses
 * first. The look ends where it asks, so nothing is looked through
 * behind a listing that never ran.
 */
function wantedListing(
	folder: string,
	args: readonly string[],
	rules: GitRules,
): Wanted | undefined {
	try {
		gitRun(folder, args, rules, (naming, gitDir) => {
			throw new Wanted(gitDir, naming);
		});
		return undefined;
	} catch (error) {
		if (error instanceof Wanted) return error;
		throw error;
	}
}

/**
 * What a git pi runs and waits for is given first: its indexes read
 * ahead ({@link readAhead}), from `cwd` or pi's own folder under the
 * rules `rules` gives at each call. Any other program waits for
 * nothing.
 */
export function aheadOfGit(
	rules: () => GitRules,
	cwd?: string,
): (command: string, args: readonly string[]) => Promise<void> {
	return async (command, args) => {
		if (command !== "git") return;
		await readAhead(standsIn(cwd, args), args, rules());
	};
}

/**
 * The top of the repository whose git `gitRun` won't run in `folder`,
 * or undefined where it may: where `folder`'s work lives, which a
 * refused git can't say for itself.
 */
export function refusedIn(folder: string, rules: GitRules): string | undefined {
	const run = gitRun(folder, [], rules);
	return "refused" in run ? run.top : undefined;
}

/** The exit code a refused git answers with, as a shell's for a command it won't run. */
export const GIT_REFUSED = 126;

/**
 * The folder a git pi runs stands in: the one `args` name from `cwd`,
 * or from pi's own folder where a call names none.
 */
function standsIn(cwd: string | undefined, args: readonly string[]): string {
	return gitFolder(cwd ?? process.cwd(), args);
}

/**
 * The folder git would run in for `args`, each leading `-C` taken in
 * turn from `cwd`, as git takes them.
 */
function gitFolder(cwd: string, args: readonly string[]): string {
	let folder = cwd;
	for (let at = 0; at < args.length && args[at]?.startsWith("-"); at++) {
		const arg = args[at] ?? "";
		if (arg === "-C") {
			folder = resolve(folder, args[at + 1] ?? "");
			at++;
		} else if (arg === "-c") {
			at++;
		}
	}
	return folder;
}

/**
 * `exec` with every git it runs held to `gitRun`'s answer, from `cwd`
 * or pi's own folder, under the rules `rules` gives at each call.
 * Any other program runs as it is.
 */
export function guardedExec(
	exec: Exec,
	rules: () => GitRules,
	cwd?: string,
): Exec {
	const held = heldGit(rules, cwd);
	const ahead = aheadOfGit(rules, cwd);
	return async (command, args) => {
		await ahead(command, args);
		const hold = held(command, args);
		if ("refused" in hold) return hold.refused;
		const ran = await exec(command, [...hold.args]);
		return command === "git" ? stagedBack(args, ran, hold.staged) : ran;
	};
}

/** A folder's name as a sentence may say it back: one a sandboxed command chose isn't said unless plain. */
const said = (names: readonly Name[]) =>
	names.every((name) => name !== undefined && PLAIN.test(name))
		? names.join(", ")
		: `${names.length === 1 ? "a folder" : `${names.length} folders`} whose name isn't plain enough to say here`;

/**
 * Why gitlinks named `names` weren't seen taken out, in words. Git's
 * own are said back only where each name is one pi says itself, since
 * git's can quote a name (round 000003 on #2703, F15, F23). A git pi
 * ended, or couldn't start, said nothing of its own and is said as
 * that (round 000004 on #2705, F6, F10, F25).
 */
const whySaid = (why: Why, names: readonly Name[]) => {
	if (why === "named") {
		return "git ended as though it had, and the index names each still";
	}
	if (why === "unlisted") {
		return "git ended as though it had, and the index couldn't be listed again to see";
	}
	if (why === "ended") return "its git ran too long, and pi ended it";
	if (why === "unstarted") return "no git could be started for it";
	const [first = ""] = why.git.split("\n");
	if (first === "") return "git said nothing of why";
	if (!names.every((name) => name !== undefined && PLAIN.test(name))) {
		return "git's own words on it aren't said here, since they may hold that name";
	}
	return /^[\x20-\x5f\x61-\x7e]{1,300}$/.test(first)
		? `git said: ${first}`
		: "git's own words on it aren't plain enough to say here";
};

/**
 * What a git of pi's that stages answers, once it ran as `args` asked
 * from `cwd` and ended as `ran`: that, or a refusal where it staged a
 * repository a sandboxed command made in the working folder.
 *
 * An add names such a repository in the index as a submodule, and so
 * does a commit that stages, and every git after it would start
 * there, with the settings and hooks of a command's own. A sandboxed
 * command can't stage one where the fence keeps the index from it, as
 * a strict session's does, so pi's own add did it for one: `work`
 * record staged a repository a strict session had put in its tree,
 * the commit was refused, and a `git status` typed there afterwards ran
 * the filter planted in it (ISXEG8's run on the desktop, 3 December).
 *
 * Nothing read before the add says what it will stage: a repository
 * put where the index names a file is listed by no reading of what
 * stands untracked, and `add -u` stages it all the same (lab 26 on
 * git 2.56.1; council 000015 on #2686, F23, F30). So the index is
 * listed once the git ends, and each gitlink it names that it didn't
 * name at the guard's look before the git is taken out of it again
 * (`staged-back.ts`), and the git answered as refused, naming them.
 * `staged` is what that look read: a git the guard refused, or let
 * run unlooked as one that names its own git folder is, has none and
 * is never looked behind (round 000002 on #2701, F3, F25).
 *
 * Where the git itself failed, its own code and words stand, pi's
 * after them (F24). Where it ended well its words are a warning of
 * the repository it added, naming it, and pi's stand alone: a name a
 * sandboxed command chose reaches a model through pi's refusal only
 * where it is plain (round 000003 on #2703, F5, F9). Where the look behind couldn't be finished, for a
 * link made in the git folder as the git ran, an index that can't be
 * listed or a taking out that failed, the git is answered as refused
 * too, and the next look behind in that repository is made against
 * what its index named before this git.
 *
 * pi can't tell a repository a command made from a submodule the
 * person set up and hasn't staged, so the words do, by what a session
 * knows: whether it made the repository itself. One it didn't make
 * is left as it is and told to the person, and the `.git` there
 * removed only where it did. A model that removed a submodule's
 * would have the next add stage its every file as the outer
 * repository's own (round 000004 on #2705, F1, F18, F29). And one
 * that had the person stage it would send every git of theirs, where
 * no guard stands, into a repository that may be a command's; where
 * the taking out failed, pi's next add would take their staging out
 * again besides (round 000005 on #2706, F2, F18, F22). Where it
 * failed the index names the repository still, and the guard's look
 * refuses pi's every git there while it does and the repository
 * stands, so no later add of pi's takes it out: the words say what
 * does (round 000006 on #2708, F1, F4, F10, F15). They hold where the
 * sandbox keeps the repository's git folder, where pi's git runs, and
 * where pi was loaded again and owes no look; and an add that takes
 * out what one before it staged says so, since the repository may be
 * gone by then (round 000007 on #2710, F2, F4, F9, F15, F17).
 *
 * Left open: the time between the add's end and the taking out, in
 * which the index names it; a look behind owed when pi ends; a git
 * that fills the index from a commit, as a checkout or a merge of
 * one a sandboxed command wrote does (F8, F19); and an add that
 * stages more repositories than a listing of 16 MiB names, which is
 * left unread, and pi's every later git there refused over an index
 * it can't list (round 000004 on #2705, F17).
 */
export async function stagedBack(
	args: readonly string[],
	ran: ExecResult,
	staged: Staging | undefined,
): Promise<ExecResult> {
	if (staged === undefined) return ran;
	const command = commandOf(byOneName(args)) ?? "";
	const behind = await lookedBehind(staged);
	if (behind.kind === "none") return ran;
	const refused = (words: string): ExecResult =>
		ran.code === 0
			? { code: GIT_REFUSED, stdout: ran.stdout, stderr: words }
			: {
					code: ran.code,
					stdout: ran.stdout,
					stderr: `${ran.stderr.trimEnd()}\n${words}`.trimStart(),
				};
	const owed = `pi looks behind its next ${command} there for what this one staged.`;
	if (behind.kind === "planted") {
		return refused(
			`This ${command} ran, but what it staged couldn't be looked at once it ended. ${plantedSaid(staged.top, behind.planted, staged.lent)} ${owed}`,
		);
	}
	if (behind.kind === "unread") {
		return refused(
			`This ${command} ran, but ${staged.top}'s index couldn't be listed once it ended, so what it staged went unread: a repository a sandboxed command made in the working folder may be named there as a submodule, and every git after it would start there too. See what it names (\`git ls-files --stage\`, a submodule's line starting 160000) before anything is committed. ${owed}`,
		);
	}
	const opening = behind.late
		? `${staged.top}'s index named a submodule at ${said(behind.names)} that this ${command}, or one of pi's before it that pi couldn't look behind to the end, staged there: where a repository of its own stands there, every git after it would start there too, with settings and hooks a sandboxed command can write, and pi runs git outside the sandbox.`
		: `${staged.top} holds a repository of its own at ${said(behind.names)}, which this ${command} staged as a submodule: every git after it would start there too, with settings and hooks a sandboxed command can write, and pi runs git outside the sandbox.`;
	const gone = behind.late
		? " Where no repository stands there any more, ask again to stage what the folder holds. Where one does:"
		: "";
	const made =
		command === "commit" && ran.code === 0
			? " The commit was made and names each"
			: undefined;
	const theirs =
		"If this session didn't make that repository, leave it as it is and tell the person pi found it there";
	const own = "If a command of this session's made it, remove the .git there";
	return refused(
		behind.kind === "taken"
			? `${opening} So pi took each out of the index again, and whatever else was staged stands.${made === undefined ? "" : `${made}: the next one drops it.`}${gone} ${theirs} and staged none of it: whether it is staged is theirs to decide. pi's git stages no submodule, and runs where one is staged only if the sandbox keeps that submodule's git folder. Meanwhile name what to add, without that folder. ${own}, or leave the folder out of what is staged, and ask again.`
			: `${opening} pi couldn't take each out of the index again (${whySaid(behind.why, behind.names)}).${made === undefined ? "" : `${made}.`} While the index names each and a repository stands there whose git folder the sandbox doesn't keep, pi's git is refused there. ${theirs} and what the index names: taking the folder out of the index (\`git rm --cached\`) leaves the folder itself as it is, and is this session's to do where its own git can write the index. ${own} and ask again: pi takes it out of the index behind its next ${command} there or, where pi has been loaded again since, at \`git rm --cached -f\` of it. ${owed}`,
	);
}

/** A command's arguments as they may run, or the answer it gets instead. */
export type Held =
	| {
			args: readonly string[];
			/**
			 * Where no git stood at or above when it was asked, as it really
			 * is, and git's arguments to run inside it: a queued git runs
			 * there rather than through the path it was given, whose links a
			 * command could repoint while it waits.
			 */
			unrooted?: { folder: string; args: readonly string[] };
			/**
			 * Where `args` answer a reading of settings a sandboxed command
			 * can write: a queued git reads them again as its turn comes.
			 */
			settled?: Settled;
			/**
			 * Where `args` carry on or end a rebase kept where a sandboxed
			 * command writes: a queued git reads what is kept again as its
			 * turn comes.
			 */
			halted?: Halted;
			/**
			 * The parts of the git folders a sandboxed command writes, where
			 * no link stood: a queued git looks through them again as its
			 * turn comes.
			 */
			linkless?: readonly string[];
			/** What the look read, for the look behind a git that stages. */
			staged?: Staging;
	  }
	| { refused: ExecResult };

/**
 * What `guardedExec` does to each command before it runs, apart from
 * running it: git's arguments as `gitRun` answers them, from `cwd` or
 * pi's own folder under the rules `rules` gives at each call, or its
 * refusal; any other program's as they are.
 */
export function heldGit(
	rules: () => GitRules,
	cwd?: string,
): (command: string, args: readonly string[]) => Held {
	return (command, args) => {
		if (command !== "git") return { args };
		const run = gitRun(standsIn(cwd, args), args, rules());
		if ("refused" in run) {
			return {
				refused: { code: GIT_REFUSED, stdout: "", stderr: run.refused },
			};
		}
		if (run.unrooted !== undefined) {
			return {
				args: run.args,
				unrooted: { folder: run.unrooted, args: withoutFolders(run.args) },
			};
		}
		return {
			args: run.args,
			...(run.settled === undefined ? {} : { settled: run.settled }),
			...(run.halted === undefined ? {} : { halted: run.halted }),
			...(run.linkless === undefined ? {} : { linkless: run.linkless }),
			...(run.staged === undefined ? {} : { staged: run.staged }),
		};
	};
}

/**
 * `args` with each folder `-C` names left out, read as `gitFolder`
 * reads them, for a git run in the folder they lead to.
 */
export function withoutFolders(args: readonly string[]): string[] {
	const kept: string[] = [];
	let at = 0;
	for (; at < args.length && args[at]?.startsWith("-"); at++) {
		const arg = args[at] ?? "";
		if (arg === "-C") {
			at++;
		} else if (arg === "-c") {
			kept.push(arg, args[at + 1] ?? "");
			at++;
		} else {
			kept.push(arg);
		}
	}
	return [...kept, ...args.slice(at)];
}
