/**
 * Asking the machine about processes, for tests that need a real one.
 *
 * Here rather than in each file because there are now three answers to
 * the same question across two directories, and the question is one
 * where a wrong answer signals a process nobody meant to touch.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { until } from "./until.ts";

/** Where a machine shows each process's own files: Linux's /proc, which a Mac lacks, asking ps(1) instead. */
const PROC = "/proc";
/** ps's RSS column, in KB on Linux and a Mac alike. */
const KB_PER_MB = 1024;

/**
 * A pid nothing is wearing.
 *
 * Asked rather than assumed. A number picked out of the air is one the
 * machine may well have handed to something, and a lease naming a live
 * stranger is how a test comes to kill a process it knows nothing
 * about.
 */
export function noSuchProcess(): number {
	for (let pid = 60_000; pid < 70_000; pid++) {
		try {
			process.kill(pid, 0);
		} catch (error) {
			// ESRCH is nobody. EPERM is somebody we may not signal,
			// which is still somebody.
			if ((error as NodeJS.ErrnoException).code === "ESRCH") return pid;
		}
	}
	throw new Error("every pid probed was in use, which cannot be right");
}

/** Wait for a process to go, or give up saying it never did. */
export async function gone(pid: number, withinMs: number): Promise<void> {
	await until(`${pid} to stop running`, () => !answers(pid), withinMs);
}

/**
 * Wait until /proc shows `pid` running `program`, where there is a
 * /proc. A spawn returns once the child's exec has begun, but its
 * command line and environment read empty there until the exec has
 * laid them out, so a test that reads a fresh child's mark at once can
 * find none on a loaded machine.
 */
export async function execed(pid: number, program: string): Promise<void> {
	const cmdline = `/proc/${pid}/cmdline`;
	if (!existsSync("/proc/self")) return;
	await until(`${pid} to run ${program}`, () =>
		readFileSync(cmdline, "latin1").startsWith(`${program}\0`),
	);
}

/**
 * The first process `parent` started, once it has: from /proc where
 * there is one, else from pgrep(1), which a Mac has. No pid names no
 * parent, where a Mac's pgrep -P 0 would answer launchd.
 */
export function childOf(parent: number): number | undefined {
	if (parent <= 0) return undefined;
	if (!existsSync(`${PROC}/self`)) {
		const [first] = words(
			spawnSync("pgrep", ["-P", String(parent)], { encoding: "utf8" }).stdout ??
				"",
		);
		return first === undefined ? undefined : Number(first);
	}
	try {
		const [first] = words(
			readFileSync(`${PROC}/${parent}/task/${parent}/children`, "utf8"),
		);
		return first === undefined ? undefined : Number(first);
	} catch {
		// It hasn't forked yet, or has ended: whoever polls asks again.
		return undefined;
	}
}

/**
 * The program `pid` runs, by its file's name without its folder: /proc's
 * comm where there is one, else ps(1)'s, which a Mac gives as a path.
 * A pid nothing wears runs none.
 */
export function commandOf(pid: number): string | undefined {
	if (pid <= 0) return undefined;
	if (!existsSync(`${PROC}/self`)) {
		const command = spawnSync("ps", ["-o", "comm=", "-p", String(pid)], {
			encoding: "utf8",
		}).stdout?.trim();
		return command ? basename(command) : undefined;
	}
	try {
		return readFileSync(`${PROC}/${pid}/comm`, "utf8").trim();
	} catch {
		// Nothing wears it, or it has just ended: it runs nothing to name.
		return undefined;
	}
}

/**
 * How much memory `pid` holds now, in MB: /proc's VmRSS where there is
 * one, else ps(1)'s RSS, the same count. A process that never started
 * (no pid) holds none to read, which is refused.
 */
export function residentMb(pid: number | undefined): number {
	if (pid === undefined) throw new Error("no pid to read memory of");
	if (!existsSync(`${PROC}/self`)) {
		const kb = spawnSync("ps", ["-o", "rss=", "-p", String(pid)], {
			encoding: "utf8",
		}).stdout?.trim();
		if (!kb || !/^\d+$/.test(kb)) throw new Error(`ps gave no RSS for ${pid}`);
		return Number(kb) / KB_PER_MB;
	}
	const status = readFileSync(`${PROC}/${pid}/status`, "utf8");
	const kb = /^VmRSS:\s+(\d+) kB$/m.exec(status)?.[1];
	if (kb === undefined) throw new Error(`no VmRSS for ${pid}: ${status}`);
	return Number(kb) / KB_PER_MB;
}

/**
 * A process of this account's running `command` with `entry`
 * (NAME=value) in its environment: read from /proc where there is one,
 * whose command line must be `command` exactly, else from ps(1)'s
 * listing with environments, as a Mac gives it, as `runningIn` reads it.
 */
export function runningWith(
	command: readonly string[],
	entry: string,
): number | undefined {
	if (!existsSync(`${PROC}/self`)) {
		const listing = spawnSync("ps", ["-wwE", "-A", "-o", "pid=,command="], {
			encoding: "utf8",
			maxBuffer: 64 * KB_PER_MB * KB_PER_MB,
		}).stdout;
		return runningIn(listing ?? "", command, entry);
	}
	const line = `${command.join("\0")}\0`;
	for (const name of readdirSync(PROC)) {
		const pid = Number(name);
		if (!Number.isInteger(pid)) continue;
		try {
			if (readFileSync(`${PROC}/${pid}/cmdline`, "utf8") !== line) continue;
			const env = readFileSync(`${PROC}/${pid}/environ`, "utf8").split("\0");
			if (env.includes(entry)) return pid;
		} catch {
			// Gone, or another account's: not the process asked about.
		}
	}
	return undefined;
}

/**
 * The first pid in a ps(1) listing of `pid command` lines, environments
 * shown (BSD ps's -E puts them after the command's words), whose words
 * begin with `command`'s, with `entry` among the words after them. The
 * listing can't tell an argument from an environment entry, so a
 * command carrying more words matches too: `entry`, a case's own HOME,
 * is what picks the process. An argument holding a space reads there
 * as several words, so `command` is split into words the same way
 * before they're compared, and `entry` is matched only when it holds
 * none.
 */
export function runningIn(
	listing: string,
	command: readonly string[],
	entry: string,
): number | undefined {
	const wanted = command.flatMap(words);
	for (const line of listing.split("\n")) {
		const [pid, ...rest] = words(line);
		if (pid === undefined || !/^\d+$/.test(pid)) continue;
		if (wanted.some((word, at) => rest[at] !== word)) continue;
		if (rest.slice(wanted.length).includes(entry)) return Number(pid);
	}
	return undefined;
}

/**
 * What a Mac runs in timeout(1)'s place, having none: a perl that forks
 * the command, sends it SIGTERM once its seconds are up, and exits as
 * GNU timeout does, 124 after a timeout and the command's status
 * otherwise. Its script holds no double quote or backslash, so a
 * session file, which escapes those, holds the command as written.
 */
const MAC_TIMEOUT =
	"perl -e '$p=fork//die; if(!$p){exec @ARGV[1..$#ARGV]; exit 127} " +
	"$SIG{ALRM}=sub{$t=1; kill TERM=>$p}; alarm $ARGV[0]; waitpid $p,0; " +
	"waitpid $p,0 if $t; exit($t ? 124 : $?&127 ? 128+($?&127) : $?>>8)'";

/**
 * The words that run a command for at most `seconds`: timeout(1) on
 * Linux, as the cases were written for, and on a Mac, which has no
 * timeout, a perl that ends it the same way.
 */
export function atMost(
	seconds: number,
	platform: NodeJS.Platform = process.platform,
): string {
	return platform === "darwin"
		? `${MAC_TIMEOUT} ${seconds}`
		: `timeout ${seconds}`;
}

/** The words of `text`, split at whitespace, none empty. */
function words(text: string): string[] {
	return text
		.trim()
		.split(/\s+/)
		.filter((one) => one !== "");
}

/** Whether something still wears `pid`, as a signal of none tells. */
export function alive(pid: number): boolean {
	return answers(pid);
}

/** Whether something still wears `pid`. */
function answers(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		// Nobody is wearing it, which is the whole assertion.
		return false;
	}
}
