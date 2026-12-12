/**
 * Which of some folders anything on this machine still stands in: a
 * process running now, by the kernel's links, or a live session, by
 * the folder its record names, since a hosted conversation's folder
 * is no process's.
 *
 * The sweep asks it before it takes a tree a session still open holds,
 * and a quest before it tells a tree's provider that the tree's work
 * has ended. Where the machine can't say, as in a pid namespace of
 * its own or on a read that fails, it answers nothing rather than
 * nobody, so nothing is taken on a reading that may have missed what
 * holds it.
 */

import { readdir, readlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { everyRealmsDir } from "../../internal/paths.ts";
import { MACHINES_OWN } from "../../internal/process/pid-namespace.ts";
import { foldersOfSessionsNobodyClosed } from "../../internal/quest/sessions/loaded.ts";
import { rosterFolders } from "../../internal/session/host-holds.ts";
import { census } from "../../mesh/liveness.ts";
import { createPresences, type Presence } from "../../mesh/presence.ts";
import { resolvedPath } from "./in-use.ts";
import { listedOpenFiles } from "./open-files.ts";

/**
 * How long a session a crash or a signal took away keeps its trees:
 * a day, the time a restore after a reboot or a crash takes to be
 * noticed. A reopen after that finds its folder gone and starts in a
 * fallback one, and the sweep's log line names the branch to recut.
 * A session parked before a boot keeps its trees as long past the
 * boot, since the boot ended the marker the mesh knew it by. Every
 * later boot starts that day again for a park nobody has woken, so on
 * a machine booted each day such a session holds until its record is
 * pruned.
 */
export const LOST_HOLDS_FOR_MS = 24 * 60 * 60 * 1000;

/** The sessions on the mesh now, in every realm: trees are the machine's. */
export async function presentNow(): Promise<readonly Presence[]> {
	const everyone = everyRealmsDir("state", "mesh-workflow").flatMap((dir) =>
		createPresences(join(dir, "presence")).all(),
	);
	return (await census(everyone)).present;
}

/**
 * The folders live sessions work in, wherever they run: those on the
 * mesh now, those nobody closed or that are parked, and those a host
 * keeps for its resume, whose folder is no process's working folder.
 */
export async function sessionFolders(
	onTheMesh: () => Promise<readonly Presence[]>,
): Promise<string[]> {
	const [present, recorded] = await Promise.all([
		onTheMesh(),
		Promise.all(
			everyRealmsDir("state", "quest-workflow").map((dir) =>
				foldersOfSessionsNobodyClosed(
					join(dir, "sessions"),
					Date.now() - LOST_HOLDS_FOR_MS,
				),
			),
		),
	]);
	return [
		...present.flatMap((one) => (one.cwd === undefined ? [] : [one.cwd])),
		...recorded.flat(),
		...everyRealmsDir("state", "host-rosters").flatMap((dir) =>
			rosterFolders(dir),
		),
	];
}

/**
 * How many processes' links are read at once. Each read waits its turn
 * on libuv's few threads, which a shared host's other conversations need
 * too, and a machine's processes hold tens of thousands of descriptors.
 */
const PROCESSES_AT_ONCE = 64;

/**
 * Whether this process sees the machine's own processes, rather than a
 * namespace's share of them as in a container or the fence.
 */
export async function seesEveryProcess(
	link: (path: string) => Promise<string> = readlink,
): Promise<boolean> {
	try {
		return (await link("/proc/self/ns/pid")) === MACHINES_OWN;
	} catch {
		// No /proc, as on macOS.
		return false;
	}
}

/**
 * Whether `/proc` lists the machine's first process, as it does to a
 * reader who sees everyone's, and not where it is mounted to hide other
 * users' processes.
 */
export async function listsFirstProcess(
	list: (path: string) => Promise<string[]> = (path) => readdir(path),
): Promise<boolean> {
	try {
		return (await list("/proc")).includes("1");
	} catch {
		// No /proc, as on macOS.
		return false;
	}
}

/**
 * Errors that mean a process has nothing to read: it ended since the
 * listing, or it is another user's or keeps itself unreadable, as an
 * agent holding keys does. Any other, such as running out of files or
 * memory, means the reading can't be trusted.
 */
const NOTHING_TO_READ = new Set(["ENOENT", "ESRCH", "EACCES", "EPERM"]);

/** The error a read of a process's links can't trust, or nothing. */
function untrusted(error: unknown): unknown {
	const code =
		error instanceof Error && "code" in error ? error.code : undefined;
	return typeof code === "string" && NOTHING_TO_READ.has(code)
		? undefined
		: error;
}

/**
 * Which of `paths` a process running now works in or holds a file open
 * in, or a live session's folder lies in, read afresh from the kernel's
 * links (its folder, its program and its open files; not its mapped
 * files) and the sessions' records, or on macOS, which has no `/proc`,
 * from what lsof lists of this account's processes. Nothing when this
 * process sees only a namespace's share of `/proc`, as in a container,
 * when lsof fails, or when a read fails for any reason but its process
 * having nothing to read, so a tree a session still open holds is never
 * taken on a reading that may have missed what holds it.
 */
export function busyAmong(
	paths: readonly string[],
): Promise<ReadonlySet<string> | undefined> {
	return busyAmongBy(paths, {
		readdir: (path) => readdir(path),
		readlink,
		sessionFolders: () => sessionFolders(presentNow),
		...(process.platform === "darwin"
			? { openFiles: () => listedOpenFiles() }
			: {}),
	});
}

/** Where {@link busyAmongBy} reads the kernel's links and the sessions. */
export interface ProcessReads {
	readlink(path: string): Promise<string>;
	readdir(path: string): Promise<string[]>;
	sessionFolders(): Promise<readonly string[]>;
	/**
	 * On a machine with no `/proc`, what lsof lists of the processes'
	 * files, one field a line, whole, or nothing when it can't say it
	 * listed them all.
	 */
	openFiles?(): Promise<string | undefined>;
}

/**
 * {@link busyAmong}, reading through `reads`, so a test can hand it a
 * machine whose reads fail as a real one's can.
 */
export async function busyAmongBy(
	paths: readonly string[],
	reads: ProcessReads,
): Promise<ReadonlySet<string> | undefined> {
	const asked = new Set(paths);
	const busy = new Set<string>();
	// Up a link's folders rather than across every path, since a sweep
	// asks of hundreds of trees and a machine holds tens of thousands.
	const mark = (link: string) => {
		for (let at = link; at.startsWith("/"); at = dirname(at)) {
			if (asked.has(at)) busy.add(at);
			if (at === "/") break;
		}
	};
	const whole =
		reads.openFiles === undefined
			? await readProcesses(reads, mark, () => busy.size >= asked.size)
			: markListed(await reads.openFiles(), mark);
	if (!whole) return undefined;
	// A session's folder may name a link; the kernel's are real paths.
	for (const folder of await reads.sessionFolders()) {
		mark(resolvedPath(folder));
	}
	return busy;
}

/**
 * Marks each file lsof `listed` names, its name fields alone (`n` and a
 * path; a socket or pipe names none), and says whether there was a
 * listing at all.
 */
function markListed(
	listed: string | undefined,
	mark: (path: string) => void,
): boolean {
	if (listed === undefined) return false;
	for (const line of listed.split("\n")) {
		if (line.startsWith("n/")) mark(line.slice(1));
	}
	return true;
}

/**
 * Marks the folder, program and open files of each process `/proc` lists,
 * until `done` says every tree asked of is marked, and says whether the
 * reading was whole.
 */
async function readProcesses(
	reads: ProcessReads,
	mark: (link: string) => void,
	done: () => boolean,
): Promise<boolean> {
	const { readlink, readdir } = reads;
	let pids: string[];
	try {
		if (!(await seesEveryProcess(readlink))) return false;
		pids = (await readdir("/proc")).filter((name) => /^\d+$/.test(name));
	} catch {
		return false;
	}
	// A /proc mounted to hide other users' processes leaves them out of
	// the listing without an error, so the reading would count as whole
	// when it isn't. The machine's first process is listed to a reader
	// who sees everyone, and hidden from one who doesn't. This says only
	// that the listing is whole: another user's links still refuse to be
	// read on any /proc, and are passed over, as the sweep's notes say.
	if (!pids.includes("1")) return false;
	// A read failing for any other reason than the process having nothing
	// to read makes the whole reading unknown, so a tree is never taken
	// on a walk that missed what held it.
	let failed: unknown;
	const read = async <T>(what: Promise<T>, none: T): Promise<T> => {
		try {
			return await what;
		} catch (error) {
			failed ??= untrusted(error);
			return none;
		}
	};
	let next = 0;
	const reader = async () => {
		while (next < pids.length && !done() && failed === undefined) {
			const proc = join("/proc", pids[next++] ?? "");
			mark(await read(readlink(join(proc, "cwd")), ""));
			mark(await read(readlink(join(proc, "exe")), ""));
			const fds = join(proc, "fd");
			for (const fd of await read(readdir(fds), [] as string[])) {
				mark(await read(readlink(join(fds, fd)), ""));
			}
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(PROCESSES_AT_ONCE, pids.length) }, reader),
	);
	return failed === undefined;
}
