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
 * `{"t":"refused","why":...}` when it won't run it. An asker gone stops
 * its program, and everything it started, as the fence's end stops all.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, rmSync, writeSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { constants } from "node:os";
import { dirname } from "node:path";
import { NIX_STORE, nestedProgram } from "./fence-nest.ts";
import { isSignal } from "./fence-nest-ask.ts";

/** How long a stopped program has to end before it is killed outright. */
const STOP_GRACE_MS = 2000;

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
	// A socket left by an earlier runner in this folder would refuse the
	// listen; nothing else writes here but the fence's own commands.
	mkdirSync(dirname(serve.socket), { recursive: true, mode: 0o700 });
	rmSync(serve.socket, { force: true });
	return new Promise(() => {
		server.listen(serve.socket, () => {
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
		});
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
		writeSync(kept, `${JSON.stringify(line)}\n`);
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
				child = started(asked, store, journal, say, () => socket.end());
				if (child) running.add(child);
				const ran = child;
				ran?.on("close", () => running.delete(ran));
			} else if (asked.t === "in")
				child?.stdin?.write(Buffer.from(asked.d, "base64"));
			else if (asked.t === "eof") child?.stdin?.end();
			else if (child && isSignal(asked.name)) stopGroup(child, asked.name);
		}
	});
	// An asker gone, or stopped, takes its program with it.
	socket.on("close", () => {
		if (child && child.exitCode === null && child.signalCode === null) {
			stopGroup(child, "SIGTERM");
			const late = child;
			setTimeout(() => stopGroup(late, "SIGKILL"), STOP_GRACE_MS).unref();
		}
	});
	socket.on("error", () => undefined);
}

/**
 * The program `asked` names, started in a group of its own, or nothing
 * when the nest won't run it, having said why.
 */
function started(
	asked: Extract<Asked, { t: "ask" }>,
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
	const child = spawn(nested.program, args, {
		cwd: asked.cwd,
		env: asked.env,
		stdio: ["pipe", "pipe", "pipe"],
		detached: true,
	});
	child.stdout?.on("data", (data: Buffer) =>
		say({ t: "out", d: data.toString("base64") }),
	);
	child.stderr?.on("data", (data: Buffer) =>
		say({ t: "err", d: data.toString("base64") }),
	);
	child.stdin?.on("error", () => undefined);
	child.on("error", (error) => {
		say({
			t: "refused",
			why: `${nested.program} didn't start: ${error.message}`,
		});
		done();
	});
	child.on("close", (code, signal) => {
		say(
			signal === null ? { t: "exit", code: code ?? 1 } : { t: "exit", signal },
		);
		done();
	});
	return child;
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
