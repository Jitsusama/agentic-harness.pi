/**
 * The library's exec seam, with heavy work put through the machine's queue.
 *
 * The bash tool's commands wait their turn in the queue (turn.ts), but a
 * tool that runs git itself, as the work tool's push and fetch do, went
 * straight to it. A push of World then held no walk's slot, ran outside
 * the shared slice and kept its LFS scan: of the 16 pushes of World the
 * work tool made from 5 November to the morning of the 6th, 9 were
 * stopped by its ten-minute clock, while the queue's pushes that
 * morning took a median of 29 s.
 *
 * So each command is read as the bash tool's would be. One the queue
 * takes runs as the queued shell it answers, with a clock of its own;
 * any other runs as it was.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, sep } from "node:path";
import type { Exec, Turn } from "../../core/exec/index.ts";
import { behindThrough } from "../../core/work/fetch-rules.ts";
import type { Held } from "../sandbox/tree-git.ts";
import { queuedJobOf } from "./clock.ts";
import { queuedCommand } from "./turn.ts";
import { WORLD_FOLDER } from "./world-git-walks.ts";

/**
 * How long a command the queue took may run, its wait included.
 *
 * Five hours: from the afternoon of 5 November on, the longest wait for a walk's turn was
 * 149 minutes and the longest push 97, so a clock of ten minutes stopped
 * honest work, and one that counts the wait must outlast both.
 */
export const QUEUED_LIMIT_MS = 5 * 60 * 60 * 1000;

/**
 * How World's push gate, a pre-push hook taking pushes of World one at a
 * time, says a push waits for another and that its turn came or it goes
 * on without one, as its git passes on. The gate gives up waiting after
 * 30 minutes; the longest the waits hold the clock leaves it 5 more.
 *
 * The work tool's push runs on a clock of ten minutes, the queue's on
 * five hours, and on 20 November five pushes waited at the gate behind
 * one that hung for 25, so they timed out before their turn came
 * (IKQ63G [d73f883a]). Here rather than beside the work tool, because
 * this module already says how long a push of World may take.
 *
 * The words are the gate's own, read from its program (its `main.rs`
 * in the home zone's `world-push-gate` module): each line it says starts
 * with its name, so the wait is heard from a line starting with that
 * name, and since a wait is heard only at a line's start, a remote's
 * `remote: ` line stops no clock. Of the rest of that line only its
 * close is heard, so a gate that rewords how it names the push it
 * waits behind still holds the clock; one that drops `this one waits
 * its turn` stops holding it, and its pushes end at ten minutes again,
 * saying so with no word of a wait. The tests pin these words, not the
 * gate's, so a gate release that changes them needs these read again.
 * The marks that start the clock again may be looser, since hearing one
 * early only counts more of the wait.
 *
 * Only a git run in a World tree is given the turn (`inWorldTree`): an
 * ssh server's banner reaches git's stderr with no `remote: ` before
 * it, so any remote could otherwise stretch a hung push's clock.
 */
export const WORLD_PUSH_TURN: Turn = {
	waits: "world-push-gate: ",
	saying: "this one waits its turn",
	goes: ["its turn came after", "this one goes on", "this push goes on"],
	longestMs: 35 * 60 * 1000,
	keeper: "World's push gate",
};

/**
 * Whether a git's arguments run it in a World tree: a `-C` folder at or
 * under World's folder in `home`, where World's push gate is the only hook that says
 * its wait. A git with no `-C` runs where this process does, which the
 * tree provider never leaves it to.
 */
export function inWorldTree(
	args: readonly string[],
	home: string = homedir(),
): boolean {
	const world = resolve(home, WORLD_FOLDER);
	return args.some(
		(arg, at) =>
			at > 0 &&
			args[at - 1] === "-C" &&
			(resolve(arg) === world || resolve(arg).startsWith(`${world}${sep}`)),
	);
}

/**
 * What a git held in a folder with no git at or above it runs behind
 * once the queue takes it: a look at that folder again as its turn
 * comes, and git kept from finding a repository above it, since a
 * command can put a `.git` there while it waits (`unrooted-git.sh`).
 */
const UNROOTED_GIT = readFileSync(
	new URL("./unrooted-git.sh", import.meta.url),
	"utf8",
);

/** The name the unrooted guard's shell runs as, which its refusals don't say. */
const UNROOTED_NAME = "pi-unrooted-git";

/**
 * What a git held to a reading of its repository's own settings runs
 * behind once the queue takes it: that reading made again as its turn
 * comes, since on a cloud room a sandboxed command can write them
 * while it waits (`settled-git.sh`).
 */
const SETTLED_GIT = readFileSync(
	new URL("./settled-git.sh", import.meta.url),
	"utf8",
);

/** The name the settled guard's shell runs as, which its refusals don't say. */
const SETTLED_NAME = "pi-settled-git";

/**
 * What a git held to what a halted rebase kept runs behind once the
 * queue takes it: that read again as its turn comes, since a
 * sandboxed command can write a step or a strategy there while it
 * waits (`halted-git.sh`).
 */
const HALTED_GIT = readFileSync(
	new URL("./halted-git.sh", import.meta.url),
	"utf8",
);

/** The name the halted guard's shell runs as, which its refusals don't say. */
const HALTED_NAME = "pi-halted-git";

/**
 * What a git held to git folders with no link in the parts sandboxed
 * commands write runs behind once the queue takes it: those looked
 * through again as its turn comes, since a command can make one while
 * it waits (`linkless-git.sh`).
 */
const LINKLESS_GIT = readFileSync(
	new URL("./linkless-git.sh", import.meta.url),
	"utf8",
);

/** The name the linkless guard's shell runs as, which its refusals don't say. */
const LINKLESS_NAME = "pi-linkless-git";

/** A word the shell reads as it stands. */
const PLAIN = /^[\w@%+=:,./-]+$/;

/** `word` as one shell word, quoted only when it has to be. */
function shellWord(word: string): string {
	return PLAIN.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

/**
 * An exec that runs heavy work through the machine's queue: a command
 * the queue takes runs as `bash -c` of its queued shell through
 * `queued`, and every other through `direct`, as it was.
 *
 * `held` says how each command may run, or answers it instead, before
 * either: the queue's shell runs it as held, since an exec behind the
 * queue sees only `bash`, while the queue reads it as it was given, so
 * a job is named and weighed by what was asked rather than by the
 * longer line a guard makes of it.
 *
 * `through` is shell text each command runs behind, given the command
 * and its words as `"$@"`, as a fetch of World runs behind its turn
 * (`fetch-rules.ts`): after the guard, so the guard reads git and not
 * the shell, and inside the queue's shell, so the queue weighs what
 * was asked.
 *
 * A git `held` found no git for runs, once the queue takes it, in the
 * folder the guard read, behind a look at it again as its turn comes
 * (`UNROOTED_GIT`), and one held to a reading of its repository's
 * settings behind that reading made again (`SETTLED_GIT`), and one
 * held to what a halted rebase kept behind a reading of that
 * (`HALTED_GIT`), and one held to git folders with no link behind a
 * look through them (`LINKLESS_GIT`); one that runs at once runs as
 * it was, since it starts as it was read.
 */
export function queuedExec(
	direct: Exec,
	queued: Exec = direct,
	held: (command: string, args: readonly string[]) => Held = (_, args) => ({
		args,
	}),
	through?: string,
): Exec {
	return (command, args) => {
		const hold = held(command, args);
		if ("refused" in hold) return Promise.resolve(hold.refused);
		const line = shellLine(command, args);
		const [program, words] = behind(through, command, hold.args);
		const looking = lookingAgain(command, hold);
		const run =
			looking === undefined
				? shellLine(program, words)
				: shellLine(...behind(through, "bash", looking));
		// What the queue puts before the command inside its wrap, as it
		// does a room's push hooks, goes before what runs in its place.
		const shell = queuedCommand(line, undefined, (inner) =>
			inner.endsWith(line)
				? `${inner.slice(0, inner.length - line.length)}${run}`
				: run,
		);
		if (shell === run) return direct(program, words);
		// A shell that waits for no turn, as a room's push behind its hooks
		// is, keeps the clock of a run that waits for none: the queue's
		// long clock is long for the wait.
		return queuedJobOf(shell) === undefined
			? direct("bash", ["-c", shell])
			: queued("bash", ["-c", shell]);
	};
}

/**
 * The shell's words for `command` behind the look its hold asks for
 * again as its turn comes, or nothing where it asks for none.
 */
function lookingAgain(
	command: string,
	hold: Exclude<Held, { refused: unknown }>,
): string[] | undefined {
	if (hold.unrooted !== undefined) {
		return [
			"-c",
			UNROOTED_GIT,
			UNROOTED_NAME,
			hold.unrooted.folder,
			command,
			...hold.unrooted.args,
		];
	}
	// Each look runs the next, and the last runs git: the settings
	// first, then the links, then a halted rebase, nearest git's own.
	const looks: string[][] = [];
	if (hold.settled !== undefined) {
		looks.push([
			SETTLED_GIT,
			SETTLED_NAME,
			hold.settled.git,
			hold.settled.print,
		]);
	}
	if (hold.linkless !== undefined) {
		const folders = hold.linkless;
		looks.push([LINKLESS_GIT, LINKLESS_NAME, `${folders.length}`, ...folders]);
	}
	if (hold.halted !== undefined) {
		looks.push([HALTED_GIT, HALTED_NAME, hold.halted.git, hold.halted.print]);
	}
	const last = looks.pop();
	if (last === undefined) return undefined;
	let runs = ["-c", ...last, command, ...hold.args];
	for (const look of looks.reverse()) runs = ["-c", ...look, "bash", ...runs];
	return runs;
}

/** `command` and `args` as they run behind `through`, when there is one. */
function behind(
	through: string | undefined,
	command: string,
	args: readonly string[],
): [string, string[]] {
	return through === undefined
		? [command, [...args]]
		: ["bash", behindThrough(through, command, args)];
}

/** `command` and `args` as one shell line. */
function shellLine(command: string, args: readonly string[]): string {
	return [command, ...args].map(shellWord).join(" ");
}
