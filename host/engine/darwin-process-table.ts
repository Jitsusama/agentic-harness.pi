/**
 * The process table a Mac keeps, read through `ps`, since it has no
 * /proc (tool-children.ts reads Linux's). One look at the whole table
 * is two `ps` runs off the thread (lib/internal/shell/darwin-ps.ts):
 * each process's group, start and command, and each one's environment.
 *
 * A start is read from `lstart`, to the second, so an owner's mark is
 * its pid and that second: a pid taken again within the second it was
 * let go could pass for its owner, where Linux's ticks are finer.
 */

import {
	ENVIRONMENTS_ARGS,
	environOf,
	machinePs,
	type Ps,
	type PsRow,
	parsePsCommands,
	parsePsRows,
	ROWS_ARGS,
} from "../../lib/internal/shell/darwin-ps.ts";
import type { ProcessTable } from "./tool-children.ts";

/**
 * How long a look at the whole table answers for a process's group and
 * start, so a reap's look and its kills read one moment, not a stale one.
 */
const LOOK_LASTS_MS = 1000;

/**
 * What listing the table throws where `ps` failed for the moment, so a
 * reap reads it as unread, waiting and saying so, not as a table with
 * nothing in it, which would end a close's one reap clean.
 */
export class TableUnread extends Error {
	override readonly name = "TableUnread";
}

/** One look at the whole table: each process, and what `-E` printed for it. */
interface Look {
	readonly at: number;
	readonly rows: Map<number, PsRow>;
	readonly environments: Map<number, string>;
}

/**
 * The table a Mac keeps, read through `ps`: a look at the whole table
 * answers for a second, and a process asked of outside one is read
 * alone, at once.
 */
export function darwinProcessTable(
	ps: Ps = machinePs,
	now: () => number = Date.now,
): ProcessTable {
	let last: Look | undefined;
	let looking: Promise<Look | undefined> | undefined;
	const lookAgain = (): Promise<Look | undefined> => {
		looking ??= (async () => {
			const [rows, environments] = await Promise.all([
				ps.read(ROWS_ARGS),
				ps.read(ENVIRONMENTS_ARGS),
			]);
			if (rows === undefined || environments === undefined) return undefined;
			last = {
				at: now(),
				rows: parsePsRows(rows),
				environments: parsePsCommands(environments),
			};
			return last;
		})().finally(() => {
			looking = undefined;
		});
		return looking;
	};
	const fresh = (): Look | undefined =>
		last !== undefined && now() - last.at < LOOK_LASTS_MS ? last : undefined;
	const row = (pid: number): PsRow | undefined => {
		const looked = fresh();
		if (looked !== undefined) return looked.rows.get(pid);
		const text = ps.readNow([
			"-ww",
			"-o",
			"pid=,pgid=,lstart=,command=",
			"-p",
			`${pid}`,
		]);
		return text === undefined ? undefined : parsePsRows(text).get(pid);
	};
	return {
		self: process.pid,
		readsMayFail: true,
		marksHidden: true,
		absent: () => row(process.pid) === undefined,
		pids: async () => {
			const looked = await lookAgain();
			if (looked === undefined)
				throw new TableUnread("ps failed to list the processes for the moment");
			return [...looked.rows.keys()];
		},
		environ: async (pid, mentioning) => {
			// Unread is not gone: a reap given a start's pids asks no listing,
			// and reading each as gone would answer it clean.
			const looked = fresh() ?? (await lookAgain());
			if (looked === undefined)
				throw new TableUnread(
					"ps failed to read the environments for the moment",
				);
			const printed = looked.environments.get(pid);
			const command = looked.rows.get(pid)?.command;
			if (printed === undefined || command === undefined) return undefined;
			if (mentioning !== undefined && !printed.includes(mentioning))
				return undefined;
			return environOf(printed, command);
		},
		group: (pid) => row(pid)?.group,
		cgroup: () => undefined,
		// A lone ps -p answers nothing both for a process gone and for a ps
		// that failed, so one the last look held reads as it was then: an
		// owner judged alive is spared, where judged dead its tools die. One
		// the look didn't hold had ended before the processes it found.
		started: (pid) => {
			const read = row(pid);
			if (read !== undefined) return read.started;
			return fresh() === undefined ? last?.rows.get(pid)?.started : undefined;
		},
		command: (pid) => row(pid)?.command,
		kill: (target) => {
			try {
				process.kill("group" in target ? -target.group : target.pid, "SIGKILL");
			} catch {
				// It ended before the signal: what reaping wanted.
			}
		},
	};
}
