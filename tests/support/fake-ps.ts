/**
 * A Mac's `ps` stood in for on any machine, since Linux's takes no `-E`:
 * it prints what a Mac's prints of the processes it is given, for the
 * arguments lib/internal/shell/darwin-ps.ts runs it with.
 */

import type { Ps } from "../../lib/internal/shell/darwin-ps.ts";

/** One process a fake `ps` shows. */
export interface FakeProcess {
	readonly pid: number;
	readonly group: number;
	/** When it started, in seconds since the epoch. */
	readonly started: number;
	readonly command: string;
	/** Its environment, which `-E` prints after the command; none for another account's. */
	readonly environment?: Readonly<Record<string, string>>;
}

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/** `lstart` as a Mac prints it in the C locale: `Sun Nov  2 06:55:00 2026`. */
function lstart(seconds: number): string {
	const at = new Date(seconds * MS_PER_SECOND);
	const day = at.toLocaleString("en-US", { weekday: "short" });
	const month = at.toLocaleString("en-US", { month: "short" });
	const two = (value: number) => `${value}`.padStart(2, "0");
	const time = `${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
	return `${day} ${month} ${`${at.getDate()}`.padStart(2, " ")} ${time} ${at.getFullYear()}`;
}

/** What a Mac's `ps` prints of `processes` for `args`. */
export function printPs(
	processes: readonly FakeProcess[],
	args: readonly string[],
): string {
	const only = args.indexOf("-p");
	const pid = only >= 0 ? Number(args[only + 1]) : undefined;
	const shown = processes.filter(
		(each) => pid === undefined || each.pid === pid,
	);
	const withEnvironment = args.some(
		(arg) => arg.startsWith("-") && arg.includes("E"),
	);
	return shown
		.map((each) => {
			if (!withEnvironment)
				return `${`${each.pid}`.padStart(5)} ${`${each.group}`.padStart(5)} ${lstart(each.started)} ${each.command}`;
			const environment = Object.entries(each.environment ?? {})
				.map(([name, value]) => ` ${name}=${value}`)
				.join("");
			return `${`${each.pid}`.padStart(5)} ${each.command}${environment}`;
		})
		.map((line) => `${line}\n`)
		.join("");
}

/**
 * A fake `ps` over `processes`, read again at each run, which fails, as
 * a missing `ps` does, while `fails` says so, and counts its runs.
 */
export function fakePs(
	processes: () => readonly FakeProcess[],
	fails: () => boolean = () => false,
): Ps & { readonly runs: () => number } {
	let runs = 0;
	const answer = (args: readonly string[]): string | undefined => {
		runs++;
		if (fails()) return undefined;
		return printPs(processes(), args);
	};
	return {
		read: async (args) => answer(args),
		readNow: answer,
		runs: () => runs,
	};
}
