/**
 * A Mac's `ps` stood in for on any machine, since Linux's takes no `-E`:
 * it prints what a Mac's prints of the processes it is given, for the
 * arguments lib/internal/shell/darwin-ps.ts runs it with. As a Mac's
 * does, it shows `-E` no environment for Apple's own programs, under
 * /bin and /usr/bin; prints `lstart` in the zone its `TZ` names, UTC0;
 * and fails, printing nothing, for a `-p` pid it doesn't have.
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

/**
 * `lstart` as a Mac prints it in the C locale and UTC:
 * `Sun Nov  2 06:55:00 2026`.
 */
function lstart(seconds: number): string {
	const at = new Date(seconds * MS_PER_SECOND);
	const utc = { timeZone: "UTC" } as const;
	const day = at.toLocaleString("en-US", { ...utc, weekday: "short" });
	const month = at.toLocaleString("en-US", { ...utc, month: "short" });
	const two = (value: number) => `${value}`.padStart(2, "0");
	const time = `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:${two(at.getUTCSeconds())}`;
	return `${day} ${month} ${`${at.getUTCDate()}`.padStart(2, " ")} ${time} ${at.getUTCFullYear()}`;
}

/** Whether `command` runs one of Apple's own programs, whose environment `-E` never shows. */
function applesOwn(command: string): boolean {
	return command.startsWith("/bin/") || command.startsWith("/usr/bin/");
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
			const shownEnvironment = applesOwn(each.command)
				? {}
				: (each.environment ?? {});
			const environment = Object.entries(shownEnvironment)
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
		const printed = printPs(processes(), args);
		// A Mac's ps exits 1 for a -p pid it has none of, which reads as failing.
		return printed === "" && args.includes("-p") ? undefined : printed;
	};
	return {
		read: async (args) => answer(args),
		readNow: answer,
		runs: () => runs,
	};
}
