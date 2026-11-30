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
 * systemd rather than left running. It is bound to the conversation's
 * service too, so a conversation stopped or killed ends its sum at once
 * rather than at that limit (F18 on #2523). Its MemorySwapMax is 0, so a
 * sum that outgrows its MemoryMax is ended rather than swapped (F24).
 *
 * `systemd-run --scope` makes the scope, then runs the sum in its own
 * process, so its pid, pipes and kill are the same as a direct start's.
 * It reaches the user manager through XDG_RUNTIME_DIR alone, the one
 * variable the sum is given; nothing secret is in a scope's record. It
 * expands no `$` in the sum's command, which it would do to a path that
 * held one (F21). When systemd-run can't make the scope, as when the
 * manager refuses it, it says so before the sum runs, and the sum is
 * started directly instead (F1, F9, F27), as a spawner is.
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
	/** How to start it directly, when it has a scope systemd-run may not make. */
	readonly direct?: SumStart;
}

/**
 * How systemd-run says it couldn't make a scope, before running anything:
 * the manager's refusal, no bus to reach it by, or, from a systemd older
 * than 254, an option it doesn't know, such as --expand-environment,
 * named by its path or its name alone, as getopt names argv[0].
 */
const SCOPE_REFUSAL =
	/^(?:Failed to (?:start transient scope unit|connect to |create bus connection)|(?:\S*\/)?systemd-run: (?:unrecognized|invalid) option)/u;

/**
 * systemd-run's own refusal to make its scope in `said`, how a scoped
 * sum's stderr opened, so the sum never ran; nothing when it ran. Only its
 * first line is read: systemd-run says it before the sum starts, so a
 * line like it later is the sum's own (F9 on #2527).
 */
export function scopeRefusal(said: string): string | undefined {
	const first = said.trimStart().split("\n", 1)[0] ?? "";
	return SCOPE_REFUSAL.test(first) ? first : undefined;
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

/** A service, and the slice it sits in. */
export interface ServicePlace {
	readonly slice: string;
	readonly service: string;
}

/**
 * The service this process runs in and the slice it sits in, from its
 * cgroup text, or none when it runs in no service under a slice.
 */
export function serviceOf(cgroup: string): ServicePlace | undefined {
	const path = cgroup
		.split("\n")
		.find((line) => line.startsWith("0::"))
		?.slice(3);
	const steps = path?.split("/").filter(Boolean) ?? [];
	const [slice, service] = steps.slice(-2);
	return service?.endsWith(".service") && slice?.endsWith(".slice")
		? { slice, service }
		: undefined;
}

/**
 * How to run `node` with `args` as a sum bounded by `bounds`: in a scope
 * of its own in the slice of the service this process runs in, when
 * there is one and systemd can make it, bound to that service, and
 * otherwise directly, with no environment. A scoped start carries the
 * direct one, for when systemd-run can't make the scope after all.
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
	const place = serviceOf(setting.cgroup);
	const run = setting.find("systemd-run");
	const runtime = setting.env.XDG_RUNTIME_DIR;
	if (place === undefined || run === undefined || !runtime) return direct;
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
			"--expand-environment=no",
			`--unit=${scope}`,
			`--slice=${place.slice}`,
			`--property=BindsTo=${place.service}`,
			`--property=MemoryMax=${bounds.heapMib + SCOPE_MEMORY_SPARE_MIB}M`,
			"--property=MemorySwapMax=0",
			`--property=RuntimeMaxSec=${seconds}`,
			"--",
			node,
			...args,
		],
		env: { XDG_RUNTIME_DIR: runtime },
		scope,
		direct,
	};
}
