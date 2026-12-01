/**
 * Where a language server runs: in a systemd user scope of its own, in
 * the slice of the pi that starts it, so it is served as that pi is.
 *
 * pi writes every child it spawns into the machine's cgroup for work
 * (`priority/place.ts`), and the sorter moves a busy process there too.
 * A language server answers the agent while it waits, so in that idle
 * cgroup it lost its memory first. On 1 December, tsc 7's server on one
 * file there took 6.4 s to its first diagnostics, with 619 MB swapped
 * against 410 MB resident and 104,765 major faults; in agents.slice,
 * 0.87 s, nothing swapped and 11 major faults. A scope of its own keeps
 * it beside its pi: the placement leaves a spawn made under `withPi`
 * where pi is, and `systemd-run --scope` moves it into the scope before
 * it runs, the same process with the same pipes and environment. The
 * sorter looks for busy work only in terminals' scopes and pi hosts'
 * units, and returns a scope with no limits to what started it only when
 * that sits in jobs, as a pi there would.
 *
 * systemd-run is found only in the system's profile (system-program.ts),
 * as the spawner's is. Off Linux, without systemd-run, a user manager to
 * reach or a slice above pi, the server starts directly, as it always
 * has. A scope that fails to start is remembered, and every server after
 * it in this process starts directly (`scopeFailed`).
 */

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { systemProgram } from "../../../internal/sandbox/system-program.ts";

/** What every language server's scope name starts with. */
const SCOPE_PREFIX = "pi-lsp-";

/** What deciding where a server runs reads, for tests to stand in for. */
export interface ScopeSetting {
	readonly platform: NodeJS.Platform;
	/** This process's /proc/self/cgroup text, or none where it can't be read. */
	readonly cgroup: string | undefined;
	readonly env: NodeJS.ProcessEnv;
	readonly exists: (path: string) => boolean;
	/** Where a program is in the system's profile, or nothing. */
	readonly find: (program: string) => string | undefined;
	/** Why a scope failed to start in this process, once one has. */
	readonly failed?: string;
	/** Names the scope apart from every other server's. */
	readonly name: string;
}

/** How to start a server: the program and its arguments. */
export interface ServerStart {
	readonly command: string;
	readonly args: readonly string[];
	/** The scope it runs in, when it has one of its own. */
	readonly scope?: string;
}

/** Why a scope failed to start in this process, once one has. */
let failedBecause: string | undefined;

/** This process's setting: its platform, cgroup, environment and files. */
export function scopeSettingHere(): ScopeSetting {
	let cgroup: string | undefined;
	try {
		cgroup = readFileSync("/proc/self/cgroup", "utf8");
	} catch {
		// No /proc, as off Linux, where there is no scope to make.
		cgroup = undefined;
	}
	return {
		platform: process.platform,
		cgroup,
		env: process.env,
		exists: existsSync,
		find: (program) => systemProgram(program),
		...(failedBecause !== undefined ? { failed: failedBecause } : {}),
		name: `${process.pid}-${randomUUID().slice(0, 8)}`,
	};
}

/**
 * The slice this process sits in, as systemd names it, from its cgroup
 * text: the nearest step above its own that is a slice. None when it
 * sits in no slice below a user manager.
 */
export function sliceOf(cgroup: string): string | undefined {
	const path = cgroup
		.split("\n")
		.find((line) => line.startsWith("0::"))
		?.slice(3);
	const steps = path?.split("/").filter(Boolean) ?? [];
	const manager = steps.findIndex(
		(step) => step.startsWith("user@") && step.endsWith(".service"),
	);
	if (manager < 0) return undefined;
	return steps
		.slice(manager + 1, -1)
		.reverse()
		.find((step) => step.endsWith(".slice"));
}

/**
 * How to start the server `words` name: in a scope of its own in pi's
 * slice when systemd can make one here, and otherwise directly.
 */
export function serverStart(
	words: readonly [string, ...string[]],
	setting: ScopeSetting,
): ServerStart {
	const [command, ...args] = words;
	const direct = { command, args };
	if (setting.platform !== "linux" || setting.failed !== undefined)
		return direct;
	const slice =
		setting.cgroup === undefined ? undefined : sliceOf(setting.cgroup);
	const run = setting.find("systemd-run");
	const runtime = setting.env.XDG_RUNTIME_DIR;
	if (slice === undefined || run === undefined || !runtime) return direct;
	const reachable =
		setting.exists(join(runtime, "systemd", "private")) ||
		setting.exists(join(runtime, "bus"));
	if (!reachable) return direct;
	const scope = `${SCOPE_PREFIX}${setting.name}.scope`;
	return {
		command: run,
		args: [
			"--user",
			"--scope",
			"--quiet",
			"--collect",
			`--unit=${scope}`,
			`--slice=${slice}`,
			"--",
			...words,
		],
		scope,
	};
}

/**
 * Remember that a scoped server failed to start, so every server after
 * it in this process starts directly. A server that failed of itself is
 * taken the same way, since nothing tells the two apart from here, and
 * it then starts directly, as it did before scopes.
 */
export function scopeFailed(why: string): void {
	failedBecause ??= why;
}
