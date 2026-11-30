/**
 * `pi-fence nest -- PROGRAM [ARGUMENT...]`, run inside the fence: asks
 * the nest's runner (fence-nest-serve.ts) to run the program outside
 * Landlock, passing it this command's input, folder and environment, and
 * passing back what it says and how it ended. Where the fence lays no
 * nest, or won't run the program, it says why and exits 126, as pi-fence
 * does for any run it refuses.
 */

import { accessSync, constants as fsConstants } from "node:fs";
import { connect } from "node:net";
import { constants } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { NEST_SOCKET_VARIABLE } from "./fence-nest.ts";

/** How a refused nested run exits, as a shell's for a command it can't run. */
const REFUSED = 126;

/** How a run ended: a status, or the signal that ended it. */
type NestEnd = { readonly code: number } | { readonly signal: NodeJS.Signals };

/**
 * Asks the nest to run `argv` from `cwd` with `env`, writing what it says
 * to this process's output, and answers how it ended.
 */
export function askNest(
	argv: readonly string[],
	cwd: string,
	env: NodeJS.ProcessEnv,
): Promise<NestEnd> {
	const socketPath = env[NEST_SOCKET_VARIABLE];
	const refused = (why: string): Promise<NestEnd> => {
		process.stderr.write(`pi-fence: ${why}\n`);
		return Promise.resolve({ code: REFUSED });
	};
	if (!socketPath) {
		return refused(
			"this fence lays no nest, so nothing runs outside its Landlock here",
		);
	}
	const [given, ...args] = argv;
	const program = onPath(given ?? "", cwd, env.PATH ?? "");
	if (program === undefined) return refused(`${given} isn't on PATH`);
	const handed: Record<string, string> = {};
	for (const [name, value] of Object.entries(env)) {
		if (value !== undefined && name !== NEST_SOCKET_VARIABLE)
			handed[name] = value;
	}
	return new Promise((done) => {
		const socket = connect(socketPath);
		const send = (line: object) => {
			if (!socket.destroyed) socket.write(`${JSON.stringify(line)}\n`);
		};
		let end: NestEnd | undefined;
		socket.on("connect", () => {
			send({ t: "ask", argv: [program, ...args], cwd, env: handed });
			process.stdin.on("data", (data: Buffer) =>
				send({ t: "in", d: data.toString("base64") }),
			);
			process.stdin.on("end", () => send({ t: "eof" }));
		});
		// Taken off once the run ends, so ending as its signal did ends
		// this process rather than being passed on (#2569's round, J).
		const passing = (["SIGTERM", "SIGINT", "SIGHUP"] as const).map((signal) => {
			const pass = () => send({ t: "signal", name: signal });
			process.on(signal, pass);
			return () => process.off(signal, pass);
		});
		let held = "";
		socket.setEncoding("utf8");
		socket.on("data", (chunk: string) => {
			held += chunk;
			for (let at = held.indexOf("\n"); at !== -1; at = held.indexOf("\n")) {
				const said = heard(held.slice(0, at));
				held = held.slice(at + 1);
				if (said.t === "exit") end = said.end;
				else if (said.t === "refused") {
					process.stderr.write(`pi-fence: ${said.why}\n`);
					end = { code: REFUSED };
				} else
					(said.t === "out" ? process.stdout : process.stderr).write(said.data);
			}
		});
		socket.on("error", (error) => {
			process.stderr.write(
				`pi-fence: the nest at ${socketPath} couldn't be reached: ${error.message}\n`,
			);
			end ??= { code: REFUSED };
		});
		socket.on("close", () => {
			for (const stop of passing) stop();
			process.stdin.destroy();
			if (end === undefined) {
				process.stderr.write("pi-fence: the nest ended before its run did\n");
			}
			done(end ?? { code: REFUSED });
		});
	});
}

/** A line the runner said, read; one it couldn't have said reads as a refusal. */
function heard(
	line: string,
):
	| { readonly t: "out" | "err"; readonly data: Buffer }
	| { readonly t: "refused"; readonly why: string }
	| { readonly t: "exit"; readonly end: NestEnd } {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		// Said below, as a line the runner can't have said.
		value = undefined;
	}
	const field = (name: string): unknown =>
		typeof value === "object" && value !== null
			? Reflect.get(value, name)
			: undefined;
	const t = field("t");
	const d = field("d");
	if ((t === "out" || t === "err") && typeof d === "string") {
		return { t, data: Buffer.from(d, "base64") };
	}
	if (t === "exit") {
		const code = field("code");
		const signal = field("signal");
		if (typeof code === "number") return { t, end: { code } };
		if (isSignal(signal)) return { t, end: { signal } };
	}
	const why = field("why");
	return {
		t: "refused",
		why:
			t === "refused" && typeof why === "string"
				? why
				: "the nest said something it can't have",
	};
}

/** Whether `name` is a signal this system knows. */
export function isSignal(name: unknown): name is NodeJS.Signals {
	return typeof name === "string" && name in constants.signals;
}

/**
 * Where `name` runs from: itself, from `cwd`, when it holds a slash, and
 * otherwise the first of `path`'s folders holding it runnable.
 */
function onPath(name: string, cwd: string, path: string): string | undefined {
	if (name === "") return undefined;
	if (name.includes("/")) return isAbsolute(name) ? name : resolve(cwd, name);
	for (const folder of path.split(delimiter)) {
		if (folder === "") continue;
		const candidate = join(folder, name);
		try {
			accessSync(candidate, fsConstants.X_OK);
			return candidate;
		} catch {
			// Not here: the next folder on the path.
		}
	}
	return undefined;
}
