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
 * as the spawner's is, and told to expand nothing, since a fence's text
 * is bash's to read, nor to journal: the scope's description is fixed.
 * The first scope is tried with the environment the server will start
 * with, the fence's for a fenced one. Off Linux, without systemd-run, a user manager to
 * reach or a slice above pi, or where one scope tried first fails to
 * start, the server starts directly, as it always has. When the server
 * exits its scope is stopped, ending whatever it left running there.
 *
 * A pi on a cloud room is started by another account's user manager:
 * its cgroup sits under `user@1000.service` while it runs as the
 * worker. This account can't ask that manager for a scope, and its own
 * would make one in another tree, away from whatever holds and counts
 * the lane. So where the manager above pi isn't this account's, there
 * is no slice of pi's to start in, and the server starts directly and
 * stays in its lane's cgroup, with no scope tried: until 4 December one
 * was tried at each start there and refused ("Failed to connect to
 * user scope bus via local transport: No data available").
 */

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withPi } from "../../../internal/process/stays-with-pi.ts";
import { systemProgram } from "../../../internal/sandbox/system-program.ts";

/** What every language server's scope name starts with. */
const SCOPE_PREFIX = "pi-lsp-";

/**
 * How every language server's scope describes itself. Without one
 * systemd describes a scope by its command line, which for a fenced
 * server is the fence's whole text, written to the journal as it starts.
 */
export const SCOPE_DESCRIPTION = "A language server of pi's";

/** What deciding where a server runs reads, for tests to stand in for. */
export interface ScopeSetting {
	readonly platform: NodeJS.Platform;
	/** This process's /proc/self/cgroup text, or none where it can't be read. */
	readonly cgroup: string | undefined;
	/** The account this process runs as; any, where none says. */
	readonly uid?: number;
	readonly env: NodeJS.ProcessEnv;
	readonly exists: (path: string) => boolean;
	/** Where a program is in the system's profile, or nothing. */
	readonly find: (program: string) => string | undefined;
	/** Why the scope tried first here failed to start, when it did. */
	readonly unmade?: string;
	/** Names the scope apart from every other server's. */
	readonly name: string;
	/**
	 * Forget the first scope tried for this setting's way to the user
	 * manager, so the next start tries one again: said when a start in a
	 * scope failed, since systemd may refuse what it took a moment ago.
	 */
	readonly forget?: () => void;
}

/** How to start a server: the program and its arguments. */
export interface ServerStart {
	readonly command: string;
	readonly args: readonly string[];
	/** The scope it runs in, when it has one of its own. */
	readonly scope?: string;
}

/** How long the first scope tried may take to start and end. */
const TRIED_MS = 10_000;

/**
 * The first scope tried for each way of reaching a user manager, its
 * runtime folder and bus: why it failed, or nothing.
 */
const tried = new Map<string, Promise<string | undefined>>();

/**
 * This process's setting, with `env` as the environment systemd-run
 * will start with: its platform, cgroup and files, and, where a scope
 * could be made, whether the first one tried with that environment's
 * way to the user manager started. That is tried once a process, until
 * a start in a scope fails and forgets it. It runs the system's own
 * systemd-run, asking its version, never a program the environment's
 * PATH finds, since it runs outside any fence; and under
 * {@link withPi}, as the servers' starts are.
 */
export async function scopeSettingHere(
	env: NodeJS.ProcessEnv = process.env,
): Promise<ScopeSetting> {
	let cgroup: string | undefined;
	try {
		cgroup = readFileSync("/proc/self/cgroup", "utf8");
	} catch {
		// No /proc, as off Linux, where there is no scope to make.
		cgroup = undefined;
	}
	const setting: ScopeSetting = {
		platform: process.platform,
		cgroup,
		uid: process.getuid?.(),
		env,
		exists: existsSync,
		find: (program) => systemProgram(program),
		name: `${process.pid}-${randomUUID().slice(0, 8)}`,
	};
	// Where the system has no systemd-run, serverStart makes no scope.
	const run = setting.find("systemd-run");
	if (run === undefined) return setting;
	const trying = serverStart([run, "--version"], {
		...setting,
		name: `tried-${setting.name}`,
	});
	if (trying.scope === undefined) return setting;
	const way = `${env.XDG_RUNTIME_DIR}\0${env.DBUS_SESSION_BUS_ADDRESS ?? ""}`;
	let first = tried.get(way);
	if (!first) {
		first = startsIn(trying, env);
		tried.set(way, first);
	}
	const kept = first;
	const forget = () => {
		if (tried.get(way) === kept) tried.delete(way);
	};
	const unmade = await first;
	return unmade === undefined ? { ...setting, forget } : { ...setting, unmade };
}

/**
 * Why `start` failed to run in its scope, or nothing when it ran. A spawn
 * that throws as it starts, as one refused its environment does, is a
 * failure like any other, so the answer kept for its way never rejects.
 */
function startsIn(
	start: ServerStart,
	env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
	return new Promise((done) => {
		try {
			withPi(() =>
				execFile(
					start.command,
					[...start.args],
					{ env, timeout: TRIED_MS },
					(error, _stdout, stderr) =>
						done(error ? stderr.trim() || error.message : undefined),
				),
			);
		} catch (error) {
			done(error instanceof Error ? error.message : String(error));
		}
	});
}

/**
 * Stop the scope a server ran in, once it has exited, ending whatever it
 * left running there. One already gone is no matter.
 */
export function endScope(scope: string): void {
	const systemctl = systemProgram("systemctl");
	if (!systemctl) return;
	try {
		execFile(systemctl, ["--user", "stop", "--no-block", scope], () => {
			// A scope that ended with its last process is already gone.
		});
	} catch {
		// Run from a server's exit, where a throw would end pi; a scope
		// left running ends with its last process, as above.
	}
}

/** A user manager's step in a cgroup path, and the account it serves. */
const MANAGER = /^user@(\d+)\.service$/u;

/**
 * The slice this process sits in, as systemd names it, from its cgroup
 * text: the nearest step above its own that is a slice. None when it
 * sits in no slice below a user manager, or below the manager of
 * another account than `uid`, which this one can't ask for a scope.
 */
export function sliceOf(cgroup: string, uid?: number): string | undefined {
	const path = cgroup
		.split("\n")
		.find((line) => line.startsWith("0::"))
		?.slice(3);
	const steps = path?.split("/").filter(Boolean) ?? [];
	const manager = steps.findIndex((step) => MANAGER.test(step));
	const serves = MANAGER.exec(steps[manager] ?? "")?.[1];
	if (serves === undefined) return undefined;
	if (uid !== undefined && Number(serves) !== uid) return undefined;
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
	if (setting.platform !== "linux" || setting.unmade !== undefined)
		return direct;
	const slice =
		setting.cgroup === undefined
			? undefined
			: sliceOf(setting.cgroup, setting.uid);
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
			"--expand-environment=no",
			`--description=${SCOPE_DESCRIPTION}`,
			`--unit=${scope}`,
			`--slice=${slice}`,
			"--",
			...words,
		],
		scope,
	};
}
