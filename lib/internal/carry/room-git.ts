/**
 * The git a carry away runs in a tree on a cloud room.
 *
 * A carry away reads each tree its session holds with git: what it is
 * on, what it holds, its changes staged on an index of their own, a
 * bundle of its commits. That git runs outside every fence, as the
 * room's worker, and on a room a fenced command writes a tree's own
 * settings: a filesystem monitor there is a program git starts as it
 * reads the tree, and a clean filter or a textconv driver one it
 * starts as the changes are taken. So a fenced command chose a program
 * the next carry of that tree ran unfenced.
 *
 * On a room, then, each git a carry names a tree to is given that
 * tree's own settings put aside first, as pi's other git there is
 * (`own-settings.ts`): every program is the machine's or one git
 * ships, and a tree whose settings name one that can't be put aside,
 * as a filter is, has no git run in it at all. The carry says that
 * tree refused, with which setting to unset, and it stays where it
 * is: dropping a filter silently would carry other changes than the
 * tree holds. Off a room nothing changes, since the fence there keeps
 * a repository's settings read-only.
 *
 * A fenced command there can make a repository inside the tree too,
 * with settings of its own, and name its folder in the tree's index as
 * a submodule (a gitlink): a `status` and an `add` each start a git in
 * that folder, which reads those settings and starts the filter they
 * name (run on git 2.56.1, 9 December). So each git is also told to
 * enter no repository inside its tree, as pi's other git is where one
 * could have been put (`nested-gits.ts`): a `status` and a `diff`
 * pass by what such a folder holds, and an `add` leaves each folder
 * the index names so out, since it enters one whatever its settings
 * say. Nothing is refused for a repository inside, so a submodule's
 * commit moved and never committed stays behind with what the folder
 * holds, which no carry takes. The tree is refused, and no git run in
 * it, only where its index can't be listed for those folders, where a
 * folder its sparse index keeps closed stands in it, as pi's other
 * git refuses both, or where the folder named holds no `.git` of its
 * own as git writes one and the git asks more than where its tree's
 * top lies. The index listed is the one that git reads: the tree's
 * own, in the folder its `.git` leads git to, or the copy a git is
 * given to write a tree's changes on ({@link indexGiven}). One the
 * listing's git couldn't read whole, fetching nothing, is one that
 * can't be listed: the git run next would fetch what it lacked and
 * enter a repository the listing left out.
 *
 * The settings are read as each git is asked for, last of all, so one
 * written since the git before is seen; one written between that
 * reading and the git it is for, a spawn apart, is not, for a setting
 * that goes by a name the tree chooses, and nor is a folder named in
 * the tree's own index between its listing and a git that reads that
 * index. A command that keeps writing either can win that turn, a
 * held carry being tried again, and one that watches the tree's git
 * folder, or lays a named pipe where git reads its head, can choose
 * it: so this stops a setting laid and left, and doesn't end what a
 * fenced command chooses. Such a pipe also holds each reading here,
 * on the caller's thread, until its time runs out; pi's other git looks for
 * one first (`planted-links.ts`) and this one doesn't yet. Where a
 * tree keeps a split index, a copy a git is given holds only what
 * changed since, and git reads the rest from the shared index in the
 * tree's own git folder. And only programs are put aside: a tree's
 * `core.worktree` still names the folder an `add` reads. A
 * git that names no tree with `-C` first runs as
 * asked: a carry away runs only those that ask the room's store
 * which commits it holds, which branch it is on, where its branches
 * stand and which remotes its own settings file names
 * (lib/core/work/carry.ts), which read no tree and none of a tree's
 * settings. So do the looks before a carry, at
 * which branch a tree is on and whether a rebase is halted in it
 * (stays-here.ts, the work tool's rebase), and the look at whether
 * git reads a tree in a snapshot a carry doesn't take (last-copy.ts):
 * they ask git only where a tree's head or top stands, which reads
 * none of its files and starts no program its settings name, and a
 * tree refused there for a filter would read as one whose head can't
 * be told. For the same reason a git the carry does give the tree's
 * settings aside runs where they can't be, when it asks only that
 * ({@link asksWhereItStands}).
 */

import { spawnSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { Exec, ExecResult } from "../../core/exec/index.ts";
import { isRoom } from "../away/room.ts";
import {
	gitlinksOf,
	KEPT_CLOSED,
	keptAhead,
	listed,
	listedThere,
} from "../sandbox/index-gitlinks.ts";
import {
	commandOf,
	entersRegardless,
	keptOut,
	ledTo,
	NOT_ENTERED,
	PLAIN,
} from "../sandbox/nested-gits.ts";
import { ownSettingsAside } from "../sandbox/own-settings.ts";
import { GIT_REFUSED, roomWrites } from "../sandbox/tree-git.ts";
import { GIT_GAVE_UP } from "./last-copy.ts";

/**
 * A room, as far as a carry's git is held on it: the trees its sessions
 * share, and the store those trees are made from, where a carry away
 * is to bring what it lacks (lib/core/work/carry.ts).
 */
export interface RoomTrees {
	readonly trees: string;
	readonly store?: string;
}

/**
 * The room a carry to the machine `to` leaves, as its git is held:
 * `room`, with its store only where `to` is a room too. Only a room
 * makes an arriving tree from its store alone; any other machine
 * fetches what a bundle left out, so the pushed commits would be sent
 * it for nothing, and a tree cut past the store's trunk could be
 * refused for a bundle that machine never needed.
 */
export function roomLeftFor(
	to: string,
	room: RoomTrees | undefined,
): RoomTrees | undefined {
	return room === undefined || isRoom(to) ? room : { trees: room.trees };
}

/** How long a reading of a tree's settings may take. */
const READ_MS = 10_000;

/** Whether `command` names git, by its name or its path. */
const isGit = (command: string): boolean =>
	command === "git" || command.endsWith("/git");

/**
 * Where git's own words begin in `args`, for git run as `command` or
 * through an `env` given only settings; nothing for another program,
 * and `"unknown"` for an env given options, whose words may be its
 * own or git's.
 */
function gitWordsAt(
	command: string,
	args: readonly string[],
): number | "unknown" | undefined {
	if (isGit(command)) return 0;
	if (command !== "env" && !command.endsWith("/env")) return undefined;
	const at = args.findIndex((arg) => arg.startsWith("-") || !arg.includes("="));
	const program = args[at];
	if (program === undefined) return undefined;
	if (program.startsWith("-")) return "unknown";
	return isGit(program) ? at + 1 : undefined;
}

/** What a git that isn't run answers, as one that failed saying `why`. */
const notRun = (code: number, why: string): ExecResult => ({
	code,
	stdout: "",
	stderr: why,
});

/**
 * Why the git that answered `said` wasn't run for its tree's
 * settings, in the words it was refused with; nothing for a git that
 * ran, however it ended.
 */
export function whyNotRun(said: ExecResult): string | undefined {
	return said.code === GIT_REFUSED && said.stdout === ""
		? said.stderr
		: undefined;
}

/**
 * What `read` answers of a tree, given the `exec` to read it with; or
 * `notWhole`, told why, where any git it asked for wasn't run.
 *
 * On a cloud room any git of a tree's may be one that isn't run, for a
 * setting written since the git before it, and each reader takes a
 * git that failed for git's own no: a commit count that wasn't run
 * read as no commits to bundle, and the tree went as carried with its
 * head on no remote. So a tree any of whose gits wasn't run is said
 * in the words of the first, whatever was read of it besides.
 */
export async function wholeOrNotRun<Read>(
	exec: Exec,
	read: (heard: Exec) => Promise<Read>,
	notWhole: (why: string) => Read,
): Promise<Read> {
	let refused: string | undefined;
	const answered = await read(async (command, args) => {
		const said = await exec(command, args);
		refused ??= whyNotRun(said);
		return said;
	});
	return refused === undefined
		? answered
		: notWhole(
				`${refused} So it wasn't read whole, nothing of it is carried, and it stays here.`,
			);
}

/**
 * The folder holding the index of the tree at `tree`: its `.git`
 * folder, or the one its `.git` file leads git to, read as git reads
 * it ({@link ledTo}); nothing where `tree` holds neither, as a folder
 * inside a tree does, or a `.git` file in another shape than git
 * writes. A looser reading names another folder than git takes: a
 * fenced command writes that file, and a path spelled with a space
 * before it led git to the tree's index and the look to an absent
 * one, which names no repository (run on git 2.56.1, 9 December).
 */
function gitFolderOf(tree: string): string | undefined {
	try {
		const dotGit = join(tree, ".git");
		return lstatSync(dotGit).isDirectory() ? dotGit : ledTo(tree);
	} catch {
		// Nothing stands there to name one.
		return undefined;
	}
}

/** The setting an `env` is given that names the index its git reads and writes. */
const INDEX_GIVEN = "GIT_INDEX_FILE=";

/**
 * The index file the words `before` git's own give it in place of its
 * tree's, or nothing where they name none. A tree's changes are taken
 * on a copy of its index (`changes.ts`), and the tree's own may name
 * other folders by the time that git reads the copy.
 */
const indexGiven = (before: readonly string[]): string | undefined =>
	before
		.filter((word) => word.startsWith(INDEX_GIVEN))
		.at(-1)
		?.slice(INDEX_GIVEN.length);

/**
 * What each git of a carry is told so it starts in no repository
 * inside its tree: what pi's other git is told, and to say a
 * submodule that changed in one line. A tree's own
 * `diff.submodule=diff` has a `diff` start a git in each folder its
 * index names as a repository, to print what changed there, and that
 * git runs the diff program the folder's own settings name. An `add`
 * names a repository never added before in the index it writes,
 * starting nothing, and the `diff` that takes the changes reads that
 * index (run on git 2.56.1, 9 December).
 */
const KEPT_OUT = [...NOT_ENTERED, "-c", "diff.submodule=short"] as const;

/**
 * The words a carry gives the two gits that ask only where a tree's
 * head or top stands, by command: what follows the command is held to
 * these, since the command's name alone would let by a `rev-parse`
 * that peels an object or names a path in the index, or a
 * `symbolic-ref` that writes a name, each of which can start a
 * program the tree's settings name.
 */
const STANDS: Readonly<Record<string, ReadonlySet<string>>> = {
	"rev-parse": new Set([
		"--show-toplevel",
		"--path-format=absolute",
		"--git-dir",
		"--git-common-dir",
		"--is-shallow-repository",
		"--verify",
		"-q",
		"HEAD",
	]),
	"symbolic-ref": new Set(["--short", "-q", "HEAD"]),
};

/**
 * Whether the git asked for in `words`, a tree named with `-C` first,
 * asks only where that tree's head or top stands, in the words a
 * carry asks it ({@link STANDS}): it reads none of the tree's files
 * and starts no program its settings name, so it runs where they name
 * one that can't be put aside. A tree on no branch is then passed by
 * as on any machine, where refusing it held its session's whole
 * carry, and a tree being let go reaches the git that takes its
 * changes, whose refusal names the setting. What it gives, for any
 * other words: no program those settings name is started.
 */
function asksWhereItStands(words: readonly string[]): boolean {
	const [command = "", ...asked] = words.slice(2);
	const known = Object.hasOwn(STANDS, command) ? STANDS[command] : undefined;
	return known !== undefined && asked.every((word) => known.has(word));
}

/** Why no git of a carry runs in a tree, after what is wrong with it. */
const NOT_ENTERED_WHY =
	"On a cloud room a sandboxed command can make a repository inside a tree, with settings of its own, and git would start there too, outside every fence. So no git of a carry was run in it.";

/**
 * What the git asked for in `words`, which name `tree` with `-C`
 * first, is given so it starts in no repository inside that tree,
 * with its words so told; or why it isn't run. The index is listed
 * off the caller's thread where it is large, and the listing kept
 * while the index stands unchanged (`index-gitlinks.ts`): the tree's
 * own, or the file at `index` where that git is given one.
 */
async function keptOutOfInner(
	tree: string,
	words: readonly string[],
	index: string | undefined,
): Promise<
	| { readonly given: readonly string[]; readonly words: readonly string[] }
	| { readonly refused: string }
> {
	const gitDir = gitFolderOf(tree);
	if (gitDir === undefined) {
		// Git reads the tree above from such a folder, and a carry asks
		// only that of one: where its top lies, which starts nothing.
		return commandOf(words) === "rev-parse"
			? { given: KEPT_OUT, words }
			: {
					refused: `${tree} holds no .git of its own as git writes one, so the tree git would read from it, and the repositories inside that tree, aren't known. ${NOT_ENTERED_WHY}`,
				};
	}
	if (
		index !== undefined &&
		!(resolve(index) === index && basename(index) === "index")
	) {
		// What it gives: a listing of another file than that git reads
		// would leave out a repository the git then enters. A path with
		// a step up in it is one such: git takes the step after any link
		// before it, and the folder's name here is cut from the words.
		return {
			refused: `The git asked for in ${tree} is given an index of its own that can't be listed as that git reads it: only a whole path to a file named index is. ${NOT_ENTERED_WHY}`,
		};
	}
	const naming = ["-C", tree];
	const holder = index === undefined ? gitDir : dirname(index);
	await keptAhead(holder, naming, index !== undefined);
	const links = gitlinksOf(
		tree,
		holder,
		naming,
		index === undefined ? listed : listedThere,
		Date.now(),
	);
	if (links === undefined) {
		return {
			refused: `${tree}'s index couldn't be read for the repositories inside it: it isn't one plain file, git failed to list it, or it names a path that isn't text, leads out of the tree or into a git folder. ${NOT_ENTERED_WHY}`,
		};
	}
	if ("shut" in links) {
		const where = PLAIN.test(links.shut) ? ` at ${links.shut}` : "";
		return {
			refused: `${tree} holds a folder its sparse index keeps closed${where}. Git left to open it enters any repository one names inside, and git told to leave it closed passes over what changed there. ${NOT_ENTERED_WHY} Remove that folder, or open it (\`git sparse-checkout add\`).`,
		};
	}
	if (links.links.length > 0 && entersRegardless(words)) {
		return {
			refused: `${tree}'s index names a repository inside it, and the git asked for enters each whatever it is told. ${NOT_ENTERED_WHY}`,
		};
	}
	return {
		given: [...(links.closed ? KEPT_CLOSED : []), ...KEPT_OUT],
		words: keptOut(words, links.links, false),
	};
}

/**
 * `exec` for a carry away on `room`: each git that names a tree with
 * `-C` first runs with that tree's own settings put aside and told to
 * enter no repository inside it ({@link keptOutOfInner}), or isn't
 * run and answers {@link GIT_REFUSED} with why, where they name a
 * program that can't be and the git asks more than where its tree
 * stands ({@link asksWhereItStands}). Where git itself gives up
 * reading them, as
 * in a snapshot whose checkout is gone, it answers as that git did,
 * {@link GIT_GAVE_UP} with its words, since a carry tells such a tree
 * by it. Off a room, with no `room`, it is `exec` itself.
 */
export function ownSettingsAsideOnRoom(
	exec: Exec,
	room: RoomTrees | undefined,
): Exec {
	if (room === undefined) return exec;
	const root = dirname(room.trees);
	return async (command, args) => {
		const at = gitWordsAt(command, args);
		if (at === undefined) return exec(command, args);
		if (at === "unknown") {
			return notRun(
				GIT_REFUSED,
				"On a cloud room a carry's git runs with the tree's own settings put aside, and where they go isn't known for an env given options, so it wasn't run.",
			);
		}
		const tree = args[at] === "-C" ? args[at + 1] : undefined;
		if (tree === undefined) return exec(command, args);
		const words = args.slice(at);
		const inner = await keptOutOfInner(
			tree,
			words,
			indexGiven(args.slice(0, at)),
		);
		// The settings are read last, so that only the git's own start
		// lies between their reading and the git: a listing takes as long
		// as the index a fenced command wrote is large.
		let gaveUp: string | undefined;
		const aside = ownSettingsAside(tree, ["-C", tree], {
			read: (asked) => {
				const ran = spawnSync("git", [...asked], {
					timeout: READ_MS,
					stdio: ["ignore", "pipe", "pipe"],
				});
				if (ran.status === GIT_GAVE_UP) gaveUp = String(ran.stderr);
				if (ran.status !== 0) return undefined;
				try {
					return new TextDecoder("utf-8", {
						fatal: true,
						ignoreBOM: true,
					}).decode(ran.stdout);
				} catch {
					// Not text: two settings git tells apart could read as one.
					return undefined;
				}
			},
			written: (named) => roomWrites(named, root),
		});
		if (gaveUp !== undefined) return notRun(GIT_GAVE_UP, gaveUp);
		const unset = "refused" in aside;
		if (unset && !asksWhereItStands(words)) {
			return notRun(GIT_REFUSED, aside.refused);
		}
		if ("refused" in inner) return notRun(GIT_REFUSED, inner.refused);
		return exec(command, [
			...args.slice(0, at),
			...(unset ? [] : aside.args),
			...inner.given,
			...inner.words,
		]);
	};
}
