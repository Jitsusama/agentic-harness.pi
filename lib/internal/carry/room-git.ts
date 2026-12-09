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
 * The settings are read as each git is asked for, so one written
 * since the last is seen; one written between that reading and the
 * git it is for is not, for a setting that goes by a name the tree
 * chooses. A git that names no tree with `-C` first runs as asked: a
 * carry away runs none. So do the looks before a carry, at which
 * branch a tree is on and whether a rebase is halted in it
 * (stays-here.ts, the work tool's rebase): they ask git only where a
 * tree's head stands, which reads none of its files and starts no
 * program its settings name, and a tree refused there for a filter
 * would read as one whose head can't be told.
 */

import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import type { Exec, ExecResult } from "../../core/exec/index.ts";
import { ownSettingsAside } from "../sandbox/own-settings.ts";
import { GIT_REFUSED, roomWrites } from "../sandbox/tree-git.ts";
import { GIT_GAVE_UP } from "./last-copy.ts";

/** A room, as far as a carry's git is held on it: the trees its sessions share. */
export interface RoomTrees {
	readonly trees: string;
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
 * `exec` for a carry away on `room`: each git that names a tree with
 * `-C` first runs with that tree's own settings put aside, or isn't
 * run and answers {@link GIT_REFUSED} with why, where they name a
 * program that can't be. Where git itself gives up reading them, as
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
		if ("refused" in aside) {
			return gaveUp === undefined
				? notRun(GIT_REFUSED, aside.refused)
				: notRun(GIT_GAVE_UP, gaveUp);
		}
		return exec(command, [
			...args.slice(0, at),
			...aside.args,
			...args.slice(at),
		]);
	};
}
