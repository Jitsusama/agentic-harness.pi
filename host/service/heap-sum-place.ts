/**
 * Where a heap snapshot's sum runs: in a transient systemd scope of its
 * own, beside the conversation's unit in that unit's slice, rather than
 * in the unit itself.
 *
 * A sum may take a heap of 2 GiB. In the conversation's unit that
 * memory counted as the conversation's: against its MemoryHigh, which
 * throttled the conversation with it, and to systemd-oomd, which ends a
 * whole cgroup, so its kill for the sum's memory ended the conversation
 * too (F14, F18 on #2504). Its own scope has a MemoryMax of its own, so
 * a sum that grows is ended alone, and oomd's pick of it is the scope.
 * It stays in the unit's slice, where host work runs, never jobs, whose
 * idle CPU weight and oomd would starve or end it first. Its scope also
 * has a RuntimeMaxSec past the sum's own limit, so a sum whose
 * conversation was SIGKILLed, which nothing here hears, is ended by
 * systemd rather than left running.
 *
 * `systemd-run --scope` makes the scope, then runs the sum in its own
 * process, so its pid, pipes and kill are the same as a direct start's.
 * It reaches the user manager through XDG_RUNTIME_DIR alone, the one
 * variable the sum is given; nothing secret is in a scope's record.
 * systemd-run is found only in the system's profile, as the spawner's
 * is (spawner-scope.ts). Outside a service, without systemd-run or a
 * user manager, as on a Mac or in a test's shell, the sum starts
 * directly, as it always has.
 */

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { systemProgram } from "../../lib/internal/sandbox/system-program.ts";

/** What every sum's scope's name starts with. */
const SUM_SCOPE_PREFIX = "pi-heap-sum-";
/** How long past its own limit a sum's scope may run before systemd ends it. */
const SCOPE_GRACE_SECONDS = 60;
/** What a sum may take past its heap, for its code, stacks and buffers. */
const SCOPE_MEMORY_SPARE_MIB = 1024;

/** What deciding where a sum runs reads, for tests to stand in for. */
export interface SumSetting {
	readonly platform: NodeJS.Platform;
	/** This process's /proc/self/cgroup text, or none off Linux. */
	readonly cgroup: string | undefined;
	readonly env: NodeJS.ProcessEnv;
	readonly exists: (path: string) => boolean;
	/** Where a program is in the system's profile, or nothing. */
	readonly find: (program: string) => string | undefined;
	/** Names the scope apart from every other sum's. */
	readonly name: string;
}

/** How a sum is limited: its heap, and how long it may run. */
export interface SumBounds {
	readonly heapMib: number;
	readonly limitMs: number;
}

/** How to start a sum: the program, its arguments and its environment. */
export interface SumStart {
	readonly command: string;
	readonly args: readonly string[];
	readonly env: NodeJS.ProcessEnv;
	/** The scope it runs in, when it has one of its own. */
	readonly scope?: string;
}

/** This process's setting: its platform, cgroup, environment and files. */
export function sumSettingHere(): SumSetting {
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
		name: `${process.pid}-${randomUUID().slice(0, 8)}`,
	};
}

/**
 * The slice the service this process runs in sits in, from its cgroup
 * text, or none when it runs in no service under a slice.
 */
export function sliceOfService(cgroup: string): string | undefined {
	const path = cgroup
		.split("\n")
		.find((line) => line.startsWith("0::"))
		?.slice(3);
	const steps = path?.split("/").filter(Boolean) ?? [];
	const [slice, service] = steps.slice(-2);
	return service?.endsWith(".service") && slice?.endsWith(".slice")
		? slice
		: undefined;
}

/**
 * How to run `node` with `args` as a sum bounded by `bounds`: in a scope
 * of its own in the slice of the service this process runs in, when
 * there is one and systemd can make it, and otherwise directly, with no
 * environment.
 */
export function sumStart(
	node: string,
	args: readonly string[],
	bounds: SumBounds,
	setting: SumSetting,
): SumStart {
	const direct = { command: node, args, env: {} };
	if (setting.platform !== "linux" || setting.cgroup === undefined)
		return direct;
	const slice = sliceOfService(setting.cgroup);
	const run = setting.find("systemd-run");
	const runtime = setting.env.XDG_RUNTIME_DIR;
	if (slice === undefined || run === undefined || !runtime) return direct;
	const reachable =
		setting.exists(join(runtime, "systemd", "private")) ||
		setting.exists(join(runtime, "bus"));
	if (!reachable) return direct;
	const scope = `${SUM_SCOPE_PREFIX}${setting.name}.scope`;
	const seconds = Math.ceil(bounds.limitMs / 1000) + SCOPE_GRACE_SECONDS;
	return {
		command: run,
		args: [
			"--user",
			"--scope",
			"--quiet",
			"--collect",
			`--unit=${scope}`,
			`--slice=${slice}`,
			`--property=MemoryMax=${bounds.heapMib + SCOPE_MEMORY_SPARE_MIB}M`,
			`--property=RuntimeMaxSec=${seconds}`,
			"--",
			node,
			...args,
		],
		env: { XDG_RUNTIME_DIR: runtime },
		scope,
	};
}
