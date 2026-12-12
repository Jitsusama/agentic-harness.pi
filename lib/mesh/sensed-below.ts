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
 * and retired as the session ends, never one for each read: the node
 * keeps a bounded count of spawners it was told of. Where the host's
 * word is refused, or the spawner can't start, the read runs as the
 * host's child as before, and the node's own answer says what it held
 * back.
 */

import { mkdtemp, readFile, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type BashOperations,
	createLocalBashOperations,
} from "@earendil-works/pi-coding-agent";
import { hosted } from "../core/session/host.ts";
import {
	type SpawnerOperations,
	spawnedBy,
} from "../internal/shell/spawner.ts";
import { spawnerWanted } from "../internal/shell/spawner-variable.ts";
import { type Ran, type RunProgram, runProgram } from "./sprout.ts";

/** What a shell exits with where the program it was to run isn't there. */
const NOT_FOUND = 127;

/**
 * The most of a program's output kept: past the 1 MiB the tray reads, so
 * the tray can still tell an answer too long to take from one cut short.
 */
const MOST_KEPT = 4 * 1024 * 1024;

/** `word` as one word to a POSIX shell, whatever it holds. */
function quoted(word: string): string {
	return `'${word.split("'").join(`'\\''`)}'`;
}

/** Why `error`, thrown by an exec, was thrown. */
function whyOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * A RunProgram that runs each program through `ops`, a shell's, with its
 * output and its error output kept apart: a shell's exec gives both on
 * one stream, so its error output goes to a file of its own, read once
 * it ends.
 */
export function runThrough(ops: BashOperations): RunProgram {
	return async (program, args, options) => {
		const folder = await mkdtemp(join(tmpdir(), "pi-sensed-"));
		const errors = join(folder, "stderr");
		const out: Buffer[] = [];
		let kept = 0;
		const words = [program, ...args].map(quoted).join(" ");
		// A missing program is told apart from one that ran and failed, as
		// running it without a shell would.
		const command = `command -v ${quoted(program)} >/dev/null 2>&1 || exit ${NOT_FOUND}; exec ${words} 2>${quoted(errors)}`;
		try {
			const { exitCode } = await ops.exec(command, options.cwd, {
				onData: (data) => {
					if (kept >= MOST_KEPT) return;
					out.push(data);
					kept += data.length;
				},
				...(options.signal ? { signal: options.signal } : {}),
				timeout: options.timeoutMs / 1000,
				env: options.env ?? process.env,
			});
			const stdout = Buffer.concat(out).toString("utf8");
			// The program never wrote there where it never started.
			const stderr = await readFile(errors, "utf8").catch(() => "");
			if (exitCode === NOT_FOUND && stdout === "" && stderr === "") {
				return { code: null, stdout, stderr, missing: true };
			}
			return { code: exitCode, stdout, stderr };
		} catch (error) {
			return refused(whyOf(error));
		} finally {
			// The folder holds the one file, so nothing is walked to remove it.
			await unlink(errors).catch(() => undefined);
			// A folder left in temp isn't worth losing the answer over.
			await rmdir(folder).catch(() => undefined);
		}
	};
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
	/** The spawner operations for `session`'s reads. */
	spawnerFor?: (session: string) => SpawnerOperations;
}

/** Each hosted session's reads, through a spawner of its own. */
export function sensedRuns(options: SensedRunsOptions = {}): SensedRuns {
	const sharing =
		options.sharing ??
		(() => hosted() !== undefined && spawnerWanted(process.env));
	const spawnerFor = options.spawnerFor ?? spawnerOfSession;
	const kept = new Map<string, RunProgram & { ops: SpawnerOperations }>();
	return {
		runFor: (session) => {
			// A pi of its own is its session's alone: the node proves the
			// session by pi's own process, and a spawner adds nothing.
			if (session === undefined || !sharing()) return runProgram;
			const known = kept.get(session);
			if (known) return known;
			const ops = spawnerFor(session);
			const run = Object.assign(runThrough(ops), { ops });
			kept.set(session, run);
			return run;
		},
		retire: (session) => {
			if (session === undefined) return;
			kept.get(session)?.ops.retire();
			kept.delete(session);
		},
	};
}

/** A spawner said for `session`, falling back to pi's own shell. */
function spawnerOfSession(session: string): SpawnerOperations {
	// The host's other spawners are its other sessions', so none is reaped.
	return spawnedBy(createLocalBashOperations(), {
		session,
		reap: () => undefined,
	});
}

/** This process's sessions' reads. */
export const SENSED_RUNS: SensedRuns = sensedRuns();
