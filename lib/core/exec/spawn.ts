/**
 * Running a command with nobody at the keyboard.
 *
 * A host's own exec is built for a person watching: the child shares the
 * host's terminal, so when git wants a password or ssh a passphrase it
 * opens that terminal and waits. Inside pi the terminal belongs to pi's
 * interface, so the prompt is drawn over it, the keys never reach it, and
 * the tool that ran git waits forever with nothing the person can press.
 * Closing stdin does not help, since a prompt opens the terminal itself.
 *
 * So the child leads a session of its own, which leaves it no terminal to
 * open, reads end of input from stdin, is told by git's and gh's own
 * variables not to ask, and is stopped along with everything it started
 * when its signal fires or its clock runs out. Signing through an agent
 * or a helper still works, since neither needs a terminal: every commit
 * made through pi's own bash tool, which runs the same way, is signed.
 *
 * What a child says is held in memory, so each stream has a ceiling too.
 * A string can't grow past V8's limit, and the throw from a stream's
 * handler has no caller to reach: it ended whole pi sessions mid-call,
 * twice on 12 November, on a diff that kept streaming. Past the ceiling
 * the child is stopped and the call fails saying why, rather than
 * answering with part of its output as though it were all of it.
 */

import { spawn } from "node:child_process";
import { constants } from "node:os";
import { count } from "../../ui/count.ts";
import { callSignal } from "./call-signal.ts";
import { callTold, type Told } from "./call-told.ts";
import { startClock, type Turn } from "./clock.ts";
import type { Exec, ExecResult } from "./exec.ts";
import { groupIo } from "./group-io.ts";

/** The exit code of a command its clock stopped, as `timeout(1)` reports. */
export const EXIT_TIMED_OUT = 124;

/** The exit code of a command its signal stopped, as a shell reports SIGINT. */
export const EXIT_ABORTED = 130;

/**
 * The exit code of a command stopped for saying too much, as a shell
 * reports a writer whose reader stopped listening (SIGPIPE).
 */
export const EXIT_SAID_TOO_MUCH = 141;

/**
 * How much of each stream is held, in characters. A quarter of V8's
 * longest string, so a caller can still copy or join what it gets.
 */
const MAX_OUTPUT_CHARS = 128 * 1024 * 1024;

/** How long a stopped command has to exit before it is killed outright. */
export const KILL_GRACE_MS = 2000;

/**
 * What git and gh are told so they fail rather than ask. Each is the tool's
 * own documented switch; a caller that knows better passes its own `env`.
 */
export const NONINTERACTIVE_ENV: Readonly<Record<string, string>> = {
	GIT_TERMINAL_PROMPT: "0",
	GCM_INTERACTIVE: "never",
	GH_PROMPT_DISABLED: "1",
	GIT_EDITOR: "true",
};

/** How an unattended command is bounded and where it runs. */
export interface SpawnExecOptions {
	/** Stops the command, and everything it started, when it fires. */
	signal?: AbortSignal;
	/** Stops the command after this long. No clock when absent. */
	timeoutMs?: number;
	/**
	 * How the command says it waits its turn, a wait the clock doesn't
	 * count (`clock.ts`). Read only with `timeoutMs`.
	 */
	turn?: Turn;
	/**
	 * Who hears as a wait for its turn starts and ends. The call's own
	 * listener when absent (`call-told.ts`).
	 */
	told?: Told;
	/**
	 * End the command only once a whole `timeoutMs` passes in which its
	 * processes read and write nothing (`group-io.ts`), so the clock
	 * bounds a stall rather than the run. Where that can't be read, as
	 * off Linux, the clock ends it as it would without.
	 */
	whileWorking?: boolean;
	/** How long a stopped command may take to exit before it is killed. */
	killGraceMs?: number;
	/** How much of each stream may be held before the command is stopped. */
	maxOutputChars?: number;
	/** Laid over this process's environment and the non-interactive defaults. */
	env?: Readonly<Record<string, string>>;
	/** Where the command runs. This process's directory when absent. */
	cwd?: string;
}

/**
 * An `Exec` whose commands cannot prompt and cannot outlive their signal
 * or clock. Never throws: a command that could not start reports a failed
 * exit with the reason on stderr, and a stopped one reports
 * `EXIT_ABORTED`, `EXIT_TIMED_OUT` or `EXIT_SAID_TOO_MUCH` with what it
 * had said so far.
 */
export function spawnExec(options: SpawnExecOptions = {}): Exec {
	// The call is read when the command starts, not when the exec is
	// made: an exec is usually made once and used by every call after.
	return (command, args) =>
		runUnattended(command, args, {
			...options,
			...stoppedBy(options.signal, callSignal()),
			...toldBy(options.told ?? callTold()),
		});
}

/** Whichever of the command's own signal and its call's fires first. */
function stoppedBy(
	own: AbortSignal | undefined,
	call: AbortSignal | undefined,
): { signal?: AbortSignal } {
	if (own && call && own !== call)
		return { signal: AbortSignal.any([own, call]) };
	const either = own ?? call;
	return either ? { signal: either } : {};
}

/** Who hears a command's waits, as an option, when anyone does. */
function toldBy(told: Told | undefined): { told?: Told } {
	return told === undefined ? {} : { told };
}

function runUnattended(
	command: string,
	args: string[],
	options: SpawnExecOptions,
): Promise<ExecResult> {
	const { signal } = options;
	if (signal?.aborted) {
		return Promise.resolve({
			code: EXIT_ABORTED,
			stdout: "",
			stderr: abortedBeforeStart(command),
		});
	}
	return new Promise((resolve) => {
		const child = spawn(command, args, {
			cwd: options.cwd,
			env: { ...process.env, ...NONINTERACTIVE_ENV, ...options.env },
			stdio: ["ignore", "pipe", "pipe"],
			// A session of its own: no controlling terminal to prompt on,
			// and a process group to stop as one.
			detached: true,
		});
		let stdout = "";
		let stderr = "";
		let stopped: { code: number; why: string } | undefined;
		let killer: NodeJS.Timeout | undefined;
		const ceiling = options.maxOutputChars ?? MAX_OUTPUT_CHARS;
		// What fits under the ceiling is kept; the first chunk past it stops
		// the command, and anything after is let go.
		const held = (said: string, chunk: string, stream: string): string => {
			const room = ceiling - said.length;
			if (chunk.length <= room) return said + chunk;
			stop(
				EXIT_SAID_TOO_MUCH,
				`${command} was stopped: its ${stream} passed ${count(ceiling, "character")}`,
			);
			return room > 0 ? said + chunk.slice(0, room) : said;
		};
		child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
			stdout = held(stdout, chunk, "stdout");
		});
		child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			stderr = held(stderr, chunk, "stderr");
			clock?.heard(stderr);
		});

		const stop = (code: number, why: string): void => {
			if (stopped !== undefined) return;
			stopped = { code, why };
			signalGroup(child.pid, "SIGTERM");
			killer = setTimeout(
				() => signalGroup(child.pid, "SIGKILL"),
				options.killGraceMs ?? KILL_GRACE_MS,
			);
		};
		const onAbort = (): void =>
			stop(EXIT_ABORTED, abortedBy(command, signal?.reason));
		signal?.addEventListener("abort", onAbort, { once: true });
		const clock =
			options.timeoutMs === undefined
				? undefined
				: startClock(
						options.timeoutMs,
						options.turn,
						(why) => stop(EXIT_TIMED_OUT, why),
						command,
						options.told,
						options.whileWorking ? stillWorking(child.pid) : undefined,
					);

		let settled = false;
		const settle = (result: ExecResult): void => {
			if (settled) return;
			settled = true;
			clock?.stop();
			clearTimeout(killer);
			signal?.removeEventListener("abort", onAbort);
			// Whatever the command left running in its group goes with it.
			if (stopped !== undefined) signalGroup(child.pid, "SIGKILL");
			resolve(result);
		};

		child.on("error", (error) => {
			settle({ code: 1, stdout, stderr: `${stderr}${error.message}` });
		});
		// `close` rather than `exit`, so the output is all read; a stopped
		// group's pipes close once the group is gone.
		child.on("close", (code, killedBy) => {
			const said =
				stderr === "" || stderr.endsWith("\n") ? stderr : `${stderr}\n`;
			if (stopped !== undefined) {
				settle({ code: stopped.code, stdout, stderr: `${said}${stopped.why}` });
				return;
			}
			// Killed from outside, as by the kernel's OOM killer: a caller
			// reading exit 1 as an answer (git's "no") mustn't take it for one.
			if (code === null && killedBy !== null) {
				settle({
					code: exitOfSignal(killedBy),
					stdout,
					stderr: `${said}${command} was killed by ${killedBy}`,
				});
				return;
			}
			settle({ code: code ?? 1, stdout, stderr });
		});
	});
}

/**
 * Whether the group `pid` leads read or wrote anything since it was last
 * asked, or since it started. Undefined `pid`, a child that never
 * started, or a group that can't be read, reads as not working. Nothing
 * is read until first asked, since a scan of `/proc` at every start
 * would slow every call to learn what is near nothing. So the first ask
 * measures from nothing and, wherever the group can be read, reads as
 * working: a command stuck
 * from its start ends after two clocks, not one. A reading taken at the
 * start would not tell it apart either, since starting reads libraries.
 */
function stillWorking(pid: number | undefined): () => boolean {
	if (pid === undefined) return () => false;
	let last: number | undefined = 0;
	return () => {
		const now = groupIo(pid);
		const moved = now !== undefined && now !== last;
		last = now;
		return moved;
	};
}

/** A signal's exit code as a shell reports it: 128 and its number. */
function exitOfSignal(signal: NodeJS.Signals): number {
	return 128 + (constants.signals[signal] ?? 0);
}

/**
 * The note a run stopped before `command` started is given as its
 * stderr, so a caller that stopped it can know the words as written.
 */
export function abortedBeforeStart(command: string): string {
	return `${command} aborted before it started`;
}

/**
 * The note put last on the stderr of a run of `command` stopped by a
 * signal whose reason is `reason`, so a caller that stopped it can know
 * the words as written.
 */
export function abortedBy(command: string, reason: unknown): string {
	return `${command} aborted: ${reasonWords(reason)}`;
}

/**
 * Why a signal fired, in words: an error's message, a string as it is,
 * and anything else as JSON, so a stop that names its source (a job's
 * `{"jobStop":"person"}`) reads apart from a call ending, whose default
 * reason says only that it was aborted.
 */
export function reasonWords(reason: unknown): string {
	if (reason instanceof Error) return reason.message;
	if (typeof reason === "string") return reason;
	try {
		return JSON.stringify(reason) ?? "no reason given";
	} catch {
		// A reason that can't be written as JSON still stops the command.
		return "a reason that can't be written";
	}
}

/** Signals a whole process group, which may already have gone. */
function signalGroup(pid: number | undefined, how: NodeJS.Signals): void {
	if (pid === undefined) return;
	try {
		process.kill(-pid, how);
	} catch {
		// ESRCH: the group has already exited, which is what was wanted.
	}
}
