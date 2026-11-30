/**
 * The nest's runner (fence-nest.ts): started inside the fence's
 * bubblewrap before Landlock, it runs the fence's own command as its
 * child and, while that runs, each program a command inside asks of it
 * through its socket, if it is one the nest runs.
 *
 * What passes on the socket is one JSON object a line. The asker sends
 * `{"t":"ask","argv":[...],"cwd":...,"env":{...}}` first, then
 * `{"t":"in","d":base64}` for its input, `{"t":"eof"}` at its end and
 * `{"t":"signal","name":...}` to pass a signal on. The runner answers
 * `{"t":"out"|"err","d":base64}` as the program speaks, then one
 * `{"t":"exit","code":n}` or `{"t":"exit","signal":name}`, or one
 * `{"t":"refused","why":...}` when it won't run it. A program's end, or
 * its asker's, stops all it started that still carries its run's mark;
 * what clears its environment as well as leaving the group lives on until
 * the fence's end stops all.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, rmSync, writeSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { constants } from "node:os";
import { dirname } from "node:path";
import { reap } from "../shell/reap.ts";
import { NIX_STORE, nestedProgram } from "./fence-nest.ts";
import { isSignal } from "./fence-nest-ask.ts";

/** How long a stopped program has to end before it is killed outright. */
const STOP_GRACE_MS = 2000;

/**
 * The variable each nested run's processes carry its mark in, so what
 * left the program's group is still found when the run ends (#2569's
 * light round, A).
 */
const RUN_VARIABLE = "PI_NEST_RUN";

/** What the runner was asked to serve, as pi-fence's words give it. */
export interface NestServe {
	readonly socket: string;
	/** The descriptor its journal is on, or none to journal nothing. */
	readonly journalFd?: number;
	/** The fence's own command: Landlock, then what the agent runs. */
	readonly words: readonly string[];
	/** Where programs must lie; the store, but in a test. */
	readonly store?: string;
}

/** A line the asker sends. */
type Asked =
	| {
			readonly t: "ask";
			readonly argv: readonly string[];
			readonly cwd: string;
			readonly env: Record<string, string>;
	  }
	| { readonly t: "in"; readonly d: string }
	| { readonly t: "eof" }
	| { readonly t: "signal"; readonly name: string };

/**
 * Runs `serve.words` as the runner's child, serving the nest while it
 * runs, and ends as it ends: with its status, or by its signal.
 */
export function serveNest(serve: NestServe): Promise<never> {
	const journal = journalOn(serve.journalFd);
	const running = new Set<ChildProcess>();
	const server = createServer((socket) =>
		answer(socket, serve.store ?? NIX_STORE, journal, running),
	);
	return new Promise(() => {
		let began = false;
		const begin = () => {
			if (began) return;
			began = true;
			const [program, ...args] = serve.words;
			const fenced = spawn(program ?? "false", args, { stdio: "inherit" });
			for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
				process.on(signal, () => fenced.kill(signal));
			}
			fenced.on("error", (error) => {
				process.stderr.write(
					`pi-fence: ${program} didn't start: ${error.message}\n`,
				);
				process.exit(1);
			});
			fenced.on("exit", (code, signal) => {
				server.close();
				for (const child of running) stopGroup(child, "SIGKILL");
				if (signal !== null) {
					process.removeAllListeners(signal);
					process.kill(process.pid, signal);
				}
				process.exit(code ?? 128 + (signal ? constants.signals[signal] : 0));
			});
		};
		// A nest that can't listen leaves the fence's command to run
		// without it, which only a nested run notices (#2569's round, H).
		server.on("error", (error) => {
			process.stderr.write(
				`pi-fence: the nest couldn't listen at ${serve.socket}, so nothing runs outside Landlock: ${error.message}\n`,
			);
			begin();
		});
		try {
			// A socket left by an earlier runner in this folder would refuse
			// the listen; nothing else writes here but the fence's commands.
			mkdirSync(dirname(serve.socket), { recursive: true, mode: 0o700 });
			rmSync(serve.socket, { force: true });
			server.listen(serve.socket, begin);
		} catch (error) {
			server.emit("error", error);
		}
	});
}

/**
 * Where each run is journalled: the descriptor reopened as one of the
 * runner's own, which nothing it starts inherits, and the one it was
 * handed on closed, so nothing it starts holds that either.
 */
function journalOn(fd: number | undefined): (line: object) => void {
	if (fd === undefined) return () => undefined;
	let own: number | undefined;
	try {
		own = openSync(`/proc/self/fd/${fd}`, "a");
	} catch {
		// No journal to reopen: runs go unjournalled, said once below.
		own = undefined;
	}
	try {
		closeSync(fd);
	} catch {
		// Already closed: nothing left to hand on.
	}
	if (own === undefined) {
		process.stderr.write(
			`pi-fence: the nest's journal on descriptor ${fd} couldn't be opened, so its runs aren't journalled\n`,
		);
		return () => undefined;
	}
	const kept = own;
	return (line) => {
		try {
			writeSync(kept, `${JSON.stringify(line)}\n`);
		} catch (error) {
			// A full disk ends no run; the runner says the line is lost.
			const why = error instanceof Error ? error.message : String(error);
			process.stderr.write(
				`pi-fence: a nested run went unjournalled: ${why}\n`,
			);
		}
	};
}

/** Serves one asker on `socket`: one program, start to end. */
function answer(
	socket: Socket,
	store: string,
	journal: (line: object) => void,
	running: Set<ChildProcess>,
): void {
	const say = (line: object) => {
		if (!socket.destroyed) socket.write(`${JSON.stringify(line)}\n`);
	};
	let child: ChildProcess | undefined;
	const mark = randomUUID();
	let held = "";
	socket.setEncoding("utf8");
	socket.on("data", (chunk: string) => {
		held += chunk;
		for (let end = held.indexOf("\n"); end !== -1; end = held.indexOf("\n")) {
			const line = held.slice(0, end);
			held = held.slice(end + 1);
			const asked = parsed(line);
			if (asked === undefined) {
				say({ t: "refused", why: "the nest couldn't read what was asked" });
				socket.end();
				return;
			}
			if (asked.t === "ask") {
				if (child !== undefined) continue;
				child = started(asked, mark, store, journal, say, () => socket.end());
				if (child) running.add(child);
				const ran = child;
				ran?.on("close", () => running.delete(ran));
			} else if (asked.t === "in")
				child?.stdin?.write(Buffer.from(asked.d, "base64"));
			else if (asked.t === "eof") child?.stdin?.end();
			else if (child && isSignal(asked.name)) stopGroup(child, asked.name);
		}
	});
	// An asker gone, or stopped, takes its program with it, and whatever
	// that left in its group though it ended (#2569's round, I).
	socket.on("close", () => {
		if (child === undefined) return;
		const late = child;
		stopGroup(late, "SIGTERM");
		setTimeout(() => {
			stopGroup(late, "SIGKILL");
			reapRun(mark);
		}, STOP_GRACE_MS).unref();
	});
	socket.on("error", () => undefined);
}

/**
 * The program `asked` names, started in a group of its own, or nothing
 * when the nest won't run it, having said why.
 */
function started(
	asked: Extract<Asked, { t: "ask" }>,
	mark: string,
	store: string,
	journal: (line: object) => void,
	say: (line: object) => void,
	done: () => void,
): ChildProcess | undefined {
	const [given, ...args] = asked.argv;
	const nested = nestedProgram(given ?? "", store);
	if ("refused" in nested) {
		say({ t: "refused", why: nested.refused });
		done();
		return undefined;
	}
	journal({
		at: new Date().toISOString(),
		program: nested.program,
		folder: asked.cwd,
		session: process.env.PI_SESSION_ID ?? null,
	});
	let child: ChildProcess;
	try {
		child = spawn(nested.program, args, {
			cwd: asked.cwd,
			env: { ...steeringLess(asked.env), [RUN_VARIABLE]: mark },
			stdio: ["pipe", "pipe", "pipe"],
			detached: true,
		});
	} catch (error) {
		// One too long a word throws here; it ends this run, never the
		// runner and the fence with it (#2569's round, H).
		const why = error instanceof Error ? error.message : String(error);
		say({ t: "refused", why: `${nested.program} didn't start: ${why}` });
		done();
		return undefined;
	}
	let ended = false;
	const end = (line: object) => {
		if (ended) return;
		ended = true;
		say(line);
		done();
	};
	child.stdout?.on("data", (data: Buffer) =>
		say({ t: "out", d: data.toString("base64") }),
	);
	child.stderr?.on("data", (data: Buffer) =>
		say({ t: "err", d: data.toString("base64") }),
	);
	child.stdin?.on("error", () => undefined);
	// A program that never started is said once, as refused, never as
	// an exit too (#2569's round, H).
	child.on("error", (error) =>
		end({
			t: "refused",
			why: `${nested.program} didn't start: ${error.message}`,
		}),
	);
	// Stopped as the program exits, not once its output closes, since
	// what it left in its group holding that output would keep the run
	// open, and itself running outside Landlock (#2569's light round, F).
	// What left the group, by setsid or setpgid, is found by its mark.
	// What cleared that too isn't, so the output is read only a little
	// longer, then let go, and the run ends as the program did (#2569's
	// light round, B).
	let drained: NodeJS.Timeout | undefined;
	child.on("exit", (code, signal) => {
		stopGroup(child, "SIGKILL");
		reapRun(mark);
		drained = setTimeout(() => {
			child.stdout?.destroy();
			child.stderr?.destroy();
			end(exitLine(code, signal));
		}, DRAIN_MS);
	});
	child.on("close", (code, signal) => {
		clearTimeout(drained);
		end(exitLine(code, signal));
	});
	return child;
}

/**
 * Variables that steer how a program loads or what a shell runs first,
 * which would run the asker's own code outside Landlock in a program the
 * nest trusts by where it lies, and make the journal's program line
 * untrue (ISXEG8 58174b1c; #2569's round, B).
 */
const STEERING =
	/^(LD_|BASH_FUNC_|PYTHON|PERL|GIT_CONFIG_)|^(BASH_ENV|ENV|NODE_OPTIONS|SHELLOPTS|BASHOPTS|PS4|RUBYOPT|RUBYLIB|GCONV_PATH|GIT_CONFIG)$/;

/** `env` without the variables that steer a program's loading. */
export function steeringLess(
	env: Readonly<Record<string, string>>,
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(env).filter(([name]) => !STEERING.test(name)),
	);
}

/**
 * How long a program's output is read after it exits, for what it
 * wrote last, before what still holds that output is let go.
 */
const DRAIN_MS = 2000;

/** What the runner says of a program that ended with `code` or `signal`. */
function exitLine(
	code: number | null,
	signal: NodeJS.Signals | null,
): { t: "exit"; code: number } | { t: "exit"; signal: NodeJS.Signals } {
	return signal === null
		? { t: "exit", code: code ?? 1 }
		: { t: "exit", signal };
}

/** Every process still carrying the run `mark`, killed. */
function reapRun(mark: string): void {
	reap(mark, { variable: RUN_VARIABLE });
}

/** `child`'s whole group sent `signal`, when it is still there. */
function stopGroup(child: ChildProcess, signal: NodeJS.Signals): void {
	if (child.pid === undefined) return;
	try {
		process.kill(-child.pid, signal);
	} catch {
		// The group is gone already: nothing left to stop.
	}
}

/** A line the asker sent, or nothing when it isn't one. */
function parsed(line: string): Asked | undefined {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		// Not JSON, so not a line the asker sends.
		return undefined;
	}
	if (typeof value !== "object" || value === null) return undefined;
	const t = Reflect.get(value, "t");
	if (t === "eof") return { t };
	if (t === "in" || t === "signal") {
		const field = t === "in" ? "d" : "name";
		const text = Reflect.get(value, field);
		if (typeof text !== "string") return undefined;
		return t === "in" ? { t, d: text } : { t, name: text };
	}
	if (t !== "ask") return undefined;
	const argv = Reflect.get(value, "argv");
	const cwd = Reflect.get(value, "cwd");
	const env = Reflect.get(value, "env");
	if (
		!Array.isArray(argv) ||
		!argv.every((word) => typeof word === "string") ||
		typeof cwd !== "string" ||
		typeof env !== "object" ||
		env === null ||
		!Object.values(env).every((each) => typeof each === "string")
	) {
		return undefined;
	}
	return { t, argv, cwd, env: { ...env } };
}
