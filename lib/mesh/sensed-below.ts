/**
 * `mycelium sensed` run below a pi-spawner the host said serves the
 * session, where a host runs several sessions in one process.
 *
 * The node shows a reader the records of a unit that is open only to
 * some cells (Slack, a forge a cell's fence may keep it from) only once
 * it proves which session asks. Run as the host's own child, the read
 * is proven only by the session id its environment names, which any
 * child of the host could name, so the node held all such records back
 * and the cell was told none of what it asked for (8VBQXO, 12 December).
 * Below a spawner the host started and said for the session, the node
 * proves the session by the host's word, and the session's own fence
 * judges what it is shown, as it does for the session's bash.
 *
 * Each session keeps one spawner for its reads, started at the first
 * and retired as the session ends or once no read has run through it
 * for a while, never one for each read: the node keeps a bounded count
 * of spawners it was told of. Where the host's word is refused, or the
 * spawner can't start or is lost, the read runs as the host's child as
 * before, the host's log says so once for the session, and the node's
 * own answer says what it held back.
 */

import { constants } from "node:fs";
import { mkdtemp, open, rmdir, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	type BashOperations,
	createLocalBashOperations,
} from "@earendil-works/pi-coding-agent";
import { hosted } from "../core/session/host.ts";
import {
	isOwnFolder,
	isPrivateFolder,
	makeFolder,
} from "../internal/fence/fence-folders.ts";
import { shellPathHere } from "../internal/shell/shell-here.ts";
import {
	type SpawnerOperations,
	spawnedBy,
} from "../internal/shell/spawner.ts";
import { spawnerWanted } from "../internal/shell/spawner-variable.ts";
import { type Ran, type RunProgram, runProgram } from "./sprout.ts";

/** What a shell exits with where the program it was to run isn't there. */
const NOT_FOUND = 127;

/** Past this, a shell's exit code is 128 and the signal that killed it. */
const KILLED_ABOVE = 128;

/**
 * The most of a program's output kept: past the 1 MiB the tray reads, so
 * the tray can still tell an answer too long to take from one cut short.
 */
const MOST_KEPT = 4 * 1024 * 1024;

/** The most of a program's error output read: more than a refusal says. */
const MOST_SAID = 8 * 1024;

/**
 * How long a session's spawner is kept with no read running through it.
 * A sense watch waits on the tray without a break, so a session that
 * senses keeps its spawner; one that read once gives it back, and the
 * node isn't told of a second spawner for every session that ever read.
 */
export const IDLE_MS = 10 * 60_000;

/** The variable a spawner files its commands' quest under. */
const QUEST_VARIABLE = "PI_QUEST";

/**
 * Where a read's error output is kept until it is read: pi's folder in
 * the runtime folder, which the agent fence empties for its commands
 * (fence-copy.ts), never the temporary folder a fenced command may
 * write, where a link it planted could have the unfenced program empty
 * a file the fence keeps from it, or have the host read one back to it
 * (HBZALA and XL4N3E, 12 December). Nothing where there is no runtime
 * folder of this account's alone: the reads then run as before, by pi's
 * own process.
 */
export function errorsFolder(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const runtime = env.XDG_RUNTIME_DIR;
	if (!runtime || !isPrivateFolder(runtime)) return undefined;
	return join(runtime, "pi-fence", "sensed");
}

/**
 * Makes `folder` and its parent, pi's, where they aren't, and refuses one
 * that isn't this account's own folder, as a link left in its place.
 */
function madeOwn(folder: string): string {
	// Only pi's folders are made, never the runtime folder (fence-copy.ts
	// says why node's recursive mkdir is not used).
	for (const made of [dirname(folder), folder]) {
		makeFolder(made);
		if (!isOwnFolder(made)) {
			throw new Error(`${made} isn't a folder of this account's own`);
		}
	}
	return folder;
}

/** `word` as one word to a POSIX shell, whatever it holds. */
function quoted(word: string): string {
	return `'${word.split("'").join(`'\\''`)}'`;
}

/** Why `error`, thrown by an exec, was thrown. */
function whyOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Up to `most` bytes of the file at `path`, or nothing where it's not there. */
async function headOf(path: string, most: number): Promise<string> {
	// A link put in the file's place is never followed to what it names.
	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW,
	).catch(() => undefined);
	if (file === undefined) return "";
	try {
		const buffer = Buffer.alloc(most);
		const { bytesRead } = await file.read(buffer, 0, most, 0);
		return buffer.subarray(0, bytesRead).toString("utf8");
	} finally {
		await file.close();
	}
}

/**
 * A RunProgram that runs each program through `ops`, a shell's, with its
 * output and its error output kept apart: a shell's exec gives both on
 * one stream, so its error output goes to a file of its own, read once
 * it ends.
 */
export function runThrough(
	ops: BashOperations,
	under: () => string | undefined = errorsFolder,
): RunProgram {
	return async (program, args, options) => {
		let folder: string | undefined;
		try {
			const base = under();
			if (base === undefined)
				throw new Error("no runtime folder of this account's alone");
			folder = await mkdtemp(join(madeOwn(base), "read-"));
			return await runIn(ops, folder, program, args, options);
		} catch (error) {
			return refused(whyOf(error));
		} finally {
			if (folder !== undefined) {
				// The folder holds the one file, so nothing is walked to
				// remove it, and one left in memory isn't worth the answer.
				await unlink(join(folder, "stderr")).catch(() => undefined);
				await rmdir(folder).catch(() => undefined);
			}
		}
	};
}

/** One run of `program` through `ops`, its error output kept in `folder`. */
async function runIn(
	ops: BashOperations,
	folder: string,
	program: string,
	args: readonly string[],
	options: Parameters<RunProgram>[2],
): Promise<Ran> {
	const errors = join(folder, "stderr");
	const out: Buffer[] = [];
	let kept = 0;
	const words = [program, ...args].map(quoted).join(" ");
	// A missing program is told apart from one that ran and failed, as
	// running it without a shell would. The error output's file is only
	// ever made new (`set -C`), so a link found in its place is refused
	// rather than followed, wherever the folder lies.
	const command = `set -C; command -v ${quoted(program)} >/dev/null 2>&1 || exit ${NOT_FOUND}; exec ${words} 2>${quoted(errors)}`;
	// Filed under no quest, so a read inside a quest's call and one outside
	// any run through the same spawner rather than retiring it for another.
	const { [QUEST_VARIABLE]: _quest, ...env } = options.env ?? process.env;
	const { exitCode } = await ops.exec(command, options.cwd, {
		onData: (data) => {
			if (kept >= MOST_KEPT) return;
			out.push(data);
			kept += data.length;
		},
		...(options.signal ? { signal: options.signal } : {}),
		timeout: options.timeoutMs / 1000,
		env,
	});
	const stdout = Buffer.concat(out).toString("utf8");
	// The program never wrote there where it never started.
	const stderr = await headOf(errors, MOST_SAID);
	if (exitCode === NOT_FOUND && stdout === "" && stderr === "") {
		return { code: null, stdout, stderr, missing: true };
	}
	// Killed by a signal, it has no exit code of its own, as without a shell.
	const code = exitCode !== null && exitCode > KILLED_ABOVE ? null : exitCode;
	return { code, stdout, stderr };
}

/** What a shell's exec that threw `why` came to. */
function refused(why: string): Ran {
	const none = { code: null, stdout: "", stderr: "" };
	if (why === "aborted") return { ...none, stopped: true };
	if (why.startsWith("timeout:")) return { ...none, timedOut: true };
	if (why.startsWith("Working directory does not exist")) {
		return { ...none, noFolder: true };
	}
	return { ...none, neverRan: why };
}

/** The spawners sessions read their trays through, one per session. */
export interface SensedRuns {
	/** How `session` runs `mycelium sensed`. */
	runFor(session: string | undefined): RunProgram;
	/** `session` has ended: its spawner closes once its reads end. */
	retire(session: string | undefined): void;
}

/** What a test stands in for; each defaults to the real thing. */
export interface SensedRunsOptions {
	/** Whether this process hosts sessions that share it, each spawned for. */
	sharing?: () => boolean;
	/**
	 * The spawner operations for `session`'s reads, falling back to
	 * `fallback` where a command can't go through a spawner.
	 */
	spawnerFor?: (session: string, fallback: BashOperations) => SpawnerOperations;
	/** How long a spawner is kept with no read running (IDLE_MS). */
	idle?: number;
	/** Write a line to the host's log; by default to standard error. */
	say?: (line: string) => void;
	/** Where reads keep their error output (errorsFolder). */
	under?: () => string | undefined;
}

/** One session's spawner, and the reads running through it. */
interface Kept {
	run: RunProgram;
	ops: SpawnerOperations;
	running: number;
	timer?: ReturnType<typeof setTimeout>;
}

/** Each hosted session's reads, through a spawner of its own. */
export function sensedRuns(options: SensedRunsOptions = {}): SensedRuns {
	const sharing =
		options.sharing ??
		(() => hosted() !== undefined && spawnerWanted(process.env));
	const spawnerFor = options.spawnerFor ?? spawnerOfSession;
	const idle = options.idle ?? IDLE_MS;
	const say = options.say ?? ((line: string) => process.stderr.write(line));
	const under = options.under ?? (() => errorsFolder());
	const kept = new Map<string, Kept>();
	// Each session's fall to pi's own shell is said once.
	const fellSaid = new Set<string>();
	const retire = (session: string): void => {
		const one = kept.get(session);
		if (one === undefined) return;
		clearTimeout(one.timer);
		one.ops.retire();
		kept.delete(session);
	};
	const make = (session: string): Kept => {
		const shell = createLocalBashOperations(shellOptions());
		const fallback: BashOperations = {
			exec: (command, cwd, settings) => {
				if (!fellSaid.has(session)) {
					fellSaid.add(session);
					say(
						`${session}: the tray's reads run as the host's own child, with no spawner said for the session, so the node shows them only units open to every cell\n`,
					);
				}
				return shell.exec(command, cwd, settings);
			},
		};
		const ops = spawnerFor(session, fallback);
		const through = runThrough(ops, under);
		const one: Kept = {
			ops,
			running: 0,
			run: async (program, args, runOptions) => {
				clearTimeout(one.timer);
				one.running += 1;
				try {
					return await through(program, args, runOptions);
				} finally {
					one.running -= 1;
					// Given back once idle, only if it's still the session's.
					if (one.running === 0 && kept.get(session) === one) {
						one.timer = setTimeout(() => retire(session), idle);
						one.timer.unref?.();
					}
				}
			},
		};
		return one;
	};
	return {
		runFor: (session) => {
			// A pi of its own is its session's alone: the node proves the
			// session by pi's own process, and a spawner adds nothing.
			if (session === undefined || !sharing()) return runProgram;
			// With nowhere the fence keeps its commands out of to hold the
			// error output, the reads run by pi's own process, as before.
			if (under() === undefined) {
				if (!fellSaid.has(session)) {
					fellSaid.add(session);
					say(
						`${session}: the tray's reads run as the host's own child, with no runtime folder of this account's alone to keep their errors in, so the node shows them only units open to every cell\n`,
					);
				}
				return runProgram;
			}
			let one = kept.get(session);
			if (one === undefined) {
				one = make(session);
				kept.set(session, one);
			}
			return one.run;
		},
		retire: (session) => {
			if (session !== undefined) retire(session);
		},
	};
}

/** pi's own shell, named so pi asks no child where it is. */
function shellOptions(): { shellPath: string } | undefined {
	const named = shellPathHere(undefined);
	return named ? { shellPath: named } : undefined;
}

/** A spawner said for `session`, falling back to `fallback`. */
export function spawnerOfSession(
	session: string,
	fallback: BashOperations,
	spawned: typeof spawnedBy = spawnedBy,
): SpawnerOperations {
	// The host's other spawners are its other sessions', so none is reaped.
	return spawned(fallback, { session, reap: () => undefined });
}

/** This process's sessions' reads. */
export const SENSED_RUNS: SensedRuns = sensedRuns();
