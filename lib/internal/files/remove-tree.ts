/**
 * Removing a folder and everything in it without being led out of it.
 *
 * Node 22's `rmSync`, and every Node's `fs.promises.rm`, walk a tree by
 * path: each entry is checked to be no link, then opened or unlinked by
 * its whole path from the top. A process that can still write inside the
 * tree swaps a subfolder for a link between the check and the unlink, and
 * the walk carries on in whatever the link names, deleting with pi's own
 * rights. A fenced command still running in a tree pi releases, or
 * anything it left there, can so delete what the fence kept from it.
 * A race of 2,000 files lost 99 of the linked folder's to Node 22 in its
 * first round; Node 24's `rmSync` lost none in 60 (R-rm-follows-links,
 * 25 November).
 *
 * The system's own `rm` walks by descriptor: it opens each folder with
 * no-follow and unlinks names inside the folder it holds open, so a swap
 * mid-walk removes the link, never what it names. GNU coreutils' and the
 * Mac's BSD `rm` both do, and they are the ones a machine pi runs on
 * keeps where root alone puts programs; busybox's walks by path, so a
 * system whose own `rm` is busybox's gets no more than Node gives. It is
 * taken only from folders nobody but root can change (system-program.ts),
 * never from `PATH`, which holds folders the fence leaves writable. Where
 * none is there, nothing is removed and the call throws, since the only
 * other walk is the one that follows links.
 *
 * The promise is for the tree, not the way to it: `rm` looks up the
 * folders above the one it removes by path, as every call does. A caller
 * whose path runs through a folder a fenced command can write holds that
 * folder itself, or removes only what lies directly in one pi made.
 *
 * A tree with read-only folders, as Go's module cache makes, refuses
 * `rm`, and what won't go stays and is said, as it did for Node's walk:
 * a sweep keeps such a tree aside and reports it. A caller that wants
 * one gone all the same, as a quest's workspace does, asks `evenReadOnly`;
 * the system's `chmod` then makes its folders writable by their owner,
 * walking by descriptor and passing links by as `rm` does, and `rm` goes
 * again. That holds where `chmod` takes `-P`, as BSD's and GNU's from
 * coreutils 9.5 do; an older GNU one refuses it, and the tree is left,
 * its error saying so (`writableArgs`).
 *
 * What needs no walk needs no `rm`: a file, a link or an empty folder is
 * removed straight away, by a call that never follows its last name, so
 * a lock or a claim costs no process.
 */

import { spawn, spawnSync } from "node:child_process";
import { lstatSync, rmdirSync, unlinkSync } from "node:fs";
import { lstat, rmdir, unlink } from "node:fs/promises";
import { posix } from "node:path";
import {
	type NoOwner,
	noOwner,
	noOwnerFix,
	noOwnerSaid,
	systemFolders,
	systemProgram,
} from "../sandbox/system-program.ts";

/**
 * Where root alone puts an `rm`: the system's own profile on NixOS and
 * nix-darwin, then the base system's, where a Mac keeps BSD's and another
 * Linux keeps coreutils'. The person's profile comes last, only where
 * none of those holds one: a busybox or uutils `rm` the person installs
 * there walks by path, so it never stands in for the system's.
 */
export function removerFolders(): string[] {
	const [personal, system] = systemFolders();
	return [
		...(system === undefined ? [] : [system]),
		"/bin",
		"/usr/bin",
		...(personal === undefined ? [] : [personal]),
	];
}

/**
 * The system's `rm` as a shell runs it: by the name it has in the first
 * of `folders` that holds one root alone keeps, links unfollowed, so a
 * program for all of coreutils still runs as `rm`; nothing where none
 * is kept so.
 */
export function systemRmCommand(
	folders: readonly string[] = removerFolders(),
): string | undefined {
	const kept = folders.find((folder) => systemProgram("rm", [folder]));
	return kept === undefined ? undefined : posix.join(kept, "rm");
}

/** The longest an `rm` may take, so a stalled disk can't hold a caller. */
const RM_TIMEOUT_MS = 10 * 60_000;

/**
 * The environment `rm` and `chmod` run in: pi's own, in the C locale, so
 * what they say of a tree they left reads the same on every machine.
 */
const SAID_PLAINLY: NodeJS.ProcessEnv = { ...process.env, LC_ALL: "C" };

/** How many of `rm`'s lines an error keeps; the rest are counted. */
const LINES_KEPT = 3;

/** How a removal treats what it can't remove at first. */
export interface RemovalWay {
	/** Make read-only folders writable and try again, rather than fail. */
	readonly evenReadOnly?: boolean;
}

/** One program a removal runs: its path and the name it runs under. */
interface Program {
	readonly path: string;
	readonly name: string;
}

/**
 * The system's `name`, or a thrown error saying none could be trusted.
 * The system's is often a link into one program for all of coreutils,
 * which picks what to be by the name it is run as, and the found path is
 * that program's own, links followed. `spawn` keeps the name as
 * `argv0`; `execFile` drops it, so neither call here goes through that.
 */
function systemTool(name: string, folders: readonly string[]): Program {
	const path = systemProgram(name, folders);
	if (path !== undefined) return { path, name };
	throw new Error(noneFound(name, folders, noOwner()));
}

/**
 * What a removal says when no `name` could be trusted: that no owner here
 * can be, where `why` says so, and what helps, rather than blaming the
 * folders, which may well hold root's.
 */
export function noneFound(
	name: string,
	folders: readonly string[],
	why: NoOwner | undefined,
): string {
	const where = why
		? noOwnerSaid(why)
		: `none is kept where only root can put one (${folders.join(", ")})`;
	const left = `no ${name} found: ${where}, so the tree is left in place rather than walked by path`;
	return why ? `${left}. ${noOwnerFix(why)}` : left;
}

/** The arguments that remove `path` and all under it, never following it. */
function rmArgs(path: string): string[] {
	return ["-rf", "--", path];
}

/**
 * The arguments that make every folder in `path` writable by its owner,
 * following no link, under it or as `path` itself: `-P` says so to GNU's
 * chmod and BSD's alike. `-h` isn't used: BSD's refuses it beside `-R`,
 * and GNU's, given it, follows a link named as `path`. Options end
 * before the mode, as BSD's reads anything after it as a file.
 *
 * GNU's chmod before coreutils 9.5 (Debian 12, Ubuntu 24.04 and older)
 * refuses `-P`, and isn't asked again without it: its plain `-R` follows
 * a link swapped in for a folder mid-walk, the race 9.5 fixed, so a
 * fenced command could have it make a folder outside the tree writable.
 * There the read-only tree is left, and the error says chmod's refusal.
 */
export function writableArgs(path: string): string[] {
	return ["-R", "-P", "--", "u+w", path];
}

/**
 * Why a run of `rm` or `chmod` failed: the tool's own words, which name
 * what is in the tree, or pi's, which name only the run.
 */
interface Said {
	readonly text: string;
	readonly byTool: boolean;
}

/** A removal that failed, keeping apart what pi said of it. */
interface RefusedRemoval extends Error {
	/** What pi said of why, leaving out the tools' words; nothing when theirs were all. */
	readonly piSaid: string | undefined;
}

/** Why `rm` left `at`, with why `chmod` couldn't help it where it failed too. */
function leftBecause(
	at: string,
	said: Said,
	chmodSaid: Said | undefined,
): RefusedRemoval {
	const first =
		chmodSaid === undefined ? "" : ` (chmod first: ${chmodSaid.text})`;
	const piSaid = [said, chmodSaid]
		.filter((one): one is Said => one !== undefined && !one.byTool)
		.map((one) => one.text)
		.join("; ");
	return Object.assign(
		new Error(`rm couldn't remove ${at}: ${said.text}${first}`),
		{ piSaid: piSaid === "" ? undefined : piSaid },
	);
}

/**
 * What pi itself says of why a removal threw, leaving out what `rm` and
 * `chmod` said, which names what is in the tree, an earlier writer's
 * choice of words; nothing when the tools' words were all there was. A
 * removal that never ran them, for want of a trusted `rm`, says it all.
 */
export function removalReason(error: unknown): string | undefined {
	if (isRefusedRemoval(error)) return error.piSaid;
	return error instanceof Error ? error.message : String(error);
}

/** Whether `error` is a removal the tools refused, with what pi said kept apart. */
function isRefusedRemoval(error: unknown): error is RefusedRemoval {
	return error instanceof Error && "piSaid" in error;
}

/** An error's code, when it has one. */
function code(error: unknown): string | undefined {
	return (error as NodeJS.ErrnoException | undefined)?.code;
}

/**
 * `path` with no separator at its end, save the root's own: a trailing
 * one makes every call follow a link it ends at, `rm` included.
 */
function untrailed(path: string): string {
	const trimmed = path.replace(/\/+$/, "");
	return trimmed === "" ? path : trimmed;
}

/**
 * What `rm` said, its first lines kept and the rest counted: a tree of
 * read-only folders has it name every file it couldn't take.
 */
export function firstLines(said: string): string {
	const lines = said.trim().split("\n").filter(Boolean);
	const kept = lines.slice(0, LINES_KEPT).join("; ");
	const more = lines.length - LINES_KEPT;
	return more > 0 ? `${kept}; and ${more} more` : kept;
}

/** Why a run that ended with `status` or `signal` removed nothing more. */
function failure(
	stderr: string,
	status: number | null,
	signal: string | null,
): Said {
	if (signal === "SIGTERM") return piSays(TIMED_OUT);
	const told = firstLines(stderr);
	return told === ""
		? piSays(`exit ${status ?? signal}`)
		: { text: told, byTool: true };
}

/** What a run timed out says. */
const TIMED_OUT = "timed out after 10 min, part removed";

/** Words of pi's own, naming nothing in the tree. */
function piSays(text: string): Said {
	return { text, byTool: false };
}

/**
 * One synchronous run of `program`, started in `within` where that is
 * given: undefined when it did all, else why.
 */
function runSync(
	program: Program,
	args: string[],
	within?: string,
): Said | undefined {
	const run = spawnSync(program.path, args, {
		argv0: program.name,
		...(within === undefined ? {} : { cwd: within }),
		env: SAID_PLAINLY,
		encoding: "utf8",
		maxBuffer: Number.POSITIVE_INFINITY,
		stdio: ["ignore", "ignore", "pipe"],
		timeout: RM_TIMEOUT_MS,
	});
	if (run.error) {
		if (code(run.error) === "ETIMEDOUT") return piSays(TIMED_OUT);
		return piSays(run.error.message);
	}
	if (run.status === 0) return undefined;
	return failure(run.stderr, run.status, run.signal);
}

/** `runSync`, off the thread. */
function runOff(program: Program, args: string[]): Promise<Said | undefined> {
	return new Promise((resolve) => {
		const child = spawn(program.path, args, {
			argv0: program.name,
			env: SAID_PLAINLY,
			stdio: ["ignore", "ignore", "pipe"],
			timeout: RM_TIMEOUT_MS,
		});
		// Only the first lines are told, so only they are kept.
		let stderr = "";
		child.stderr?.setEncoding("utf8");
		child.stderr?.on("data", (chunk: string) => {
			if (stderr.length < 4096) stderr += chunk;
		});
		child.once("error", (error) => resolve(piSays(error.message)));
		child.once("close", (status, signal) => {
			resolve(status === 0 ? undefined : failure(stderr, status, signal));
		});
	});
}

/**
 * Removes `path` and everything under it, as `rmSync` with `recursive`
 * and `force` would, but by descriptor. Nothing there is no error. The
 * folders are looked up only once a walk is needed, since that asks for
 * the account's name, which a uid with none can't give, and a lock or a
 * claim needs no walk.
 */
export function removeTree(
	path: string,
	folders?: readonly string[],
	way: RemovalWay = {},
): void {
	const at = untrailed(path);
	if (removedWithoutWalk(at)) return;
	const kept = folders ?? removerFolders();
	const rm = systemTool("rm", kept);
	let said = runSync(rm, rmArgs(at));
	let chmodSaid: Said | undefined;
	if (said !== undefined && way.evenReadOnly === true) {
		const chmod = systemTool("chmod", kept);
		chmodSaid = runSync(chmod, writableArgs(at));
		said = runSync(rm, rmArgs(at));
	}
	if (said !== undefined) throw leftBecause(at, said, chmodSaid);
}

/**
 * Removes what the one name `name` holds in `folder`, and everything
 * under it: `rm` is started in that folder and told the name alone, so
 * it walks from the folder its process stands in and by no path that
 * a link put on the way to the folder could turn. `folder` may be an
 * open folder's own path, as `/proc/self/fd/N` is, which leads to that
 * folder wherever its name has gone since. Nothing under the name is
 * no error; a name that is more than one, or none, is refused, since
 * `rm` would walk out of the folder by it.
 */
export function removeNamedIn(
	folder: string,
	name: string,
	folders?: readonly string[],
): void {
	if (name === "" || name === "." || name === ".." || name.includes("/")) {
		throw new Error(`${JSON.stringify(name)} is no one name in a folder`);
	}
	const rm = systemTool("rm", folders ?? removerFolders());
	const said = runSync(rm, rmArgs(`./${name}`), folder);
	if (said !== undefined) throw leftBecause(name, said, undefined);
}

/**
 * `removeTree` for a tidy after the work: a `finally`, a child's handler,
 * a `catch` that throws its own error. Where the work's answer is already
 * reached, a folder left in temp isn't worth losing it, so this never
 * throws; it says why the tree was left, or nothing once it's gone.
 * Unlike `rmSync` with `force`, `removeTree` can fail for want of a
 * process (EAGAIN, ENOMEM) or a trusted `rm`, which is why it exists.
 */
export function tidyTree(
	path: string,
	folders?: readonly string[],
): string | undefined {
	try {
		removeTree(path, folders);
		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

/** `removeTree`, off the thread, for a caller that shares it. */
export async function removeTreeOff(
	path: string,
	folders?: readonly string[],
	way: RemovalWay = {},
): Promise<void> {
	const at = untrailed(path);
	if (await removedWithoutWalkOff(at)) return;
	const kept = folders ?? removerFolders();
	const rm = systemTool("rm", kept);
	let said = await runOff(rm, rmArgs(at));
	let chmodSaid: Said | undefined;
	if (said !== undefined && way.evenReadOnly === true) {
		const chmod = systemTool("chmod", kept);
		chmodSaid = await runOff(chmod, writableArgs(at));
		said = await runOff(rm, rmArgs(at));
	}
	if (said !== undefined) throw leftBecause(at, said, chmodSaid);
}

/**
 * Whether `path` is gone with no walk: it wasn't there, or it was a file,
 * a link or an empty folder and is removed. Neither call follows the last
 * name, so a link is removed, never what it names. Anything else, a full
 * folder above all, is left for `rm`.
 */
function removedWithoutWalk(path: string): boolean {
	try {
		if (!lstatSync(path).isDirectory()) unlinkSync(path);
		else rmdirSync(path);
		return true;
	} catch (error) {
		// Gone already is done; anything else, rm decides.
		return code(error) === "ENOENT";
	}
}

/** `removedWithoutWalk`, off the thread. */
async function removedWithoutWalkOff(path: string): Promise<boolean> {
	try {
		if (!(await lstat(path)).isDirectory()) await unlink(path);
		else await rmdir(path);
		return true;
	} catch (error) {
		// Gone already is done; anything else, rm decides.
		return code(error) === "ENOENT";
	}
}
