/**
 * Following the install: a session that runs a package's install
 * reloads itself when that install moves, at a moment that loses
 * nothing.
 *
 * Sessions used to be told to reload by mail, and mostly did not: the
 * mail told every session that did not own the harness to let it go,
 * and an idle one never got a turn to read it at all. Whether code
 * on disk is newer than the code running is not a judgement for a
 * model to make, though. The harness can see its own install move, so
 * it reloads itself, and the model is told afterwards what came in.
 *
 * The moment matters more than the move. A reload pulls the tools from
 * under a run that is streaming, so it waits for the run to end, and
 * for the install that follows the move to finish, since `git merge`
 * lands before `pnpm install` does, and pnpm takes the packages away
 * while it reinstalls them, lockfile changed or not.
 * It does not wait for background jobs: a reload hands them, still
 * running, to the runtime it starts (extensions/job-workflow/carry.ts). A session that
 * runs a tree rather than the install is being tested on purpose and
 * is never moved.
 *
 * It does not wait for the cache. A reload that changes tools or
 * prompt sections keeps it: pi sends tool changes inline and section
 * changes after the conversation. Measured with `pi -p` on 22
 * October, a tool removed between turns left the next request
 * reading 76,431 cached tokens and writing 127. Those changes rewrote
 * the whole cache only while a prompt hook forced the system prompt,
 * which agentic-harness.pi#641 ended.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	type FSWatcher,
	lstatSync,
	readFileSync,
	realpathSync,
	statSync,
	watch,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { isRecord } from "../record.ts";
import { COMMIT, headFromFiles, repositoryOf } from "./head.ts";
import { commitNamed, installOfVersion, mirrorOf } from "./loaded.ts";

/** How long a checkout must be still before its HEAD is read. */
export const QUIET_MS = 3_000;

/** How many changes are named when a reload says what came in. */
const MOST_NAMED = 8;

/** The environment variable that turns following off. */
export const FOLLOW_ENV = "PI_FOLLOW_INSTALL";

/** When a waiting reload should happen, given where the session stands. */
export type Moment = "now" | "after-run" | "wait" | "never";

/** Where a session stands when its install has moved. */
export interface Standing {
	/** It runs a tree in place of the install, on purpose. */
	readonly swapped: boolean;
	/** No run is under way. */
	readonly idle: boolean;
	/** Every moved install has the dependencies its lockfile names. */
	readonly ready: boolean;
	/**
	 * A carry of its work is under way (lib/internal/carry/under-way.ts),
	 * which reads the session's context and closes it once carried: a
	 * reload replacing that context part-way would lose the carry.
	 */
	readonly carrying?: boolean;
	/**
	 * A move of the session waits (lib/internal/session/move-waiting.ts),
	 * which a reload going first would stop unwritten, and which restarts
	 * the session on current code anyway.
	 */
	readonly moving?: boolean;
}

/** When to reload a session standing like this. */
export function whenToReload(at: Standing): Moment {
	if (at.swapped) return "never";
	if (at.carrying === true || at.moving === true || !at.ready) return "wait";
	return at.idle ? "now" : "after-run";
}

/**
 * How long the reloads of idle sessions are spread over after their
 * install moves. Every session hears a move within seconds, and on
 * 6 November at 05:30 the 77 sessions that did reloaded within about
 * 2 minutes, idle ones too: load average hit 127 and CPU pressure 43%
 * over a minute, against 3% before. A session reloading after its run
 * isn't held, since runs end at their own times.
 */
export const SPREAD_MS = 10 * 60_000;

/**
 * How long after hearing its install move an idle session waits before
 * it reloads: a share of `spreadMs` fixed by its id, so a machine's
 * sessions reload one after another across it rather than all at once,
 * and one session keeps its place however often it is asked.
 */
export function spreadOf(sessionId: string, spreadMs = SPREAD_MS): number {
	const share =
		createHash("sha256").update(sessionId).digest().readUInt32BE(0) / 2 ** 32;
	return Math.floor(share * spreadMs);
}

/**
 * How long after a move the install is taken as done when nothing has
 * installed since, so a checkout moved by hand without an install still
 * reloads. pi's own update installs within seconds of moving it.
 */
export const INSTALL_GRACE_MS = 5 * 60_000;

/**
 * Whether a checkout's dependencies are installed for where it now
 * stands. pnpm writes `node_modules/.modules.yaml` last, so an install
 * has finished once that is newer than the lockfile and, when the move
 * is known (`movedAt`), than the move. pi installs after every update,
 * even one that leaves the lockfile as it was, and pnpm takes the
 * packages away and back while it does: on 26 October, sessions that
 * reloaded the moment the lockfile looked current found 15 of them
 * missing. With no `.modules.yaml` an install is under way, or never
 * finished. A checkout with no lockfile has nothing to wait for.
 *
 * A root that is a link moves onto another folder rather than in place:
 * pi-packages builds, installs and checks each version in a folder of
 * its own before it moves the `current` link onto it, so that install
 * always predates the move, and waiting for one after it held every
 * session the whole grace on 29 October. Its own install record newer
 * than its own lockfile is enough.
 */
export function dependenciesReady(
	root: string,
	movedAt?: number,
	now = Date.now(),
): boolean {
	let lock: number;
	try {
		lock = statSync(join(root, "pnpm-lock.yaml")).mtimeMs;
	} catch {
		// No lockfile: nothing is installed for it, so nothing to wait for.
		return true;
	}
	let installed: number;
	try {
		installed = statSync(join(root, "node_modules", ".modules.yaml")).mtimeMs;
	} catch {
		// No record of a finished install: one is under way or failed.
		return false;
	}
	if (installed < lock) return false;
	if (movedAt === undefined || installed >= movedAt || isLink(root)) {
		return true;
	}
	return now - movedAt >= INSTALL_GRACE_MS;
}

function git(root: string, args: readonly string[]): Promise<string> {
	return gitAt(["-C", root], args);
}

/** What git says, asked where `at` names, or nothing where it fails. */
function gitAt(
	at: readonly string[],
	args: readonly string[],
): Promise<string> {
	return new Promise((resolve) => {
		execFile("git", [...at, ...args], { timeout: 10_000 }, (error, stdout) =>
			resolve(error ? "" : stdout),
		);
	});
}

/**
 * A checkout's HEAD now, or nothing when git cannot say: read from its
 * files, and asked of git only where they can't answer. Every
 * conversation's start watches its installs from here, and asking git
 * forked a child off the host's one loop for each, 51 ms of a parked
 * wake on 14 November.
 */
export async function headOf(root: string): Promise<string | undefined> {
	const read = headFromFiles(root);
	if (read !== undefined) return read;
	return (await git(root, ["rev-parse", "HEAD"])).trim() || undefined;
}

/**
 * What came in between two commits, by the names people know them by:
 * a GitHub merge commit says the pull request's number and title, and
 * anything else its subject.
 *
 * Each end is a commit, or the name of a version's folder, which is
 * its commit and, for a rebuild, a `+` and more. A checkout is asked
 * itself; where the package is one folder of it, only what moved that
 * folder is named. A version that holds no repository is asked of its
 * install's mirror, and there too only what moved the package's folder
 * is named, found in the mirror by the package's own name. Where
 * neither can be asked, or the package is not found, nothing is named.
 */
export async function cameIn(
	root: string,
	from: string,
	to: string,
): Promise<string[]> {
	const range = { from: commitOf(from), to: commitOf(to) };
	const asked = await historyOf(root, range.to);
	if (asked === undefined) return [];
	const log = await gitAt(asked.at, [
		"log",
		"--first-parent",
		`-n${MOST_NAMED}`,
		"--format=%s%x00%b%x1e",
		// An end may be a folder's name, and a folder may be named as
		// an option is: past here git reads none.
		"--end-of-options",
		`${range.from}..${range.to}`,
		...asked.only,
	]);
	return log
		.split("\x1e")
		.map((record) => record.trim())
		.filter(Boolean)
		.map((record) => {
			const [subject = "", body = ""] = record.split("\0");
			const merged = subject.match(/^Merge pull request (#\d+)/);
			const title = body.trim().split("\n")[0]?.trim();
			return merged && title ? `${merged[1]} ${title}` : subject;
		});
}

/** A package's name as a package.json may give one: no blank, quote or line end. */
const PACKAGE_NAME = /^[@A-Za-z0-9._/-]+$/;

/** A commit as a move names it: itself, or a version folder's name cut to it. */
function commitOf(named: string): string {
	return commitNamed(named) ?? named;
}

/** Where git is asked of a package's history, and of which paths only. */
interface History {
	readonly at: readonly string[];
	readonly only: readonly string[];
}

/**
 * Where the history of the package at `root` is asked: its checkout,
 * or its install's mirror at the commit `to`; nothing where there is
 * neither, or the mirror holds no such package there.
 */
async function historyOf(
	root: string,
	to: string,
): Promise<History | undefined> {
	const kept = repositoryOf(root);
	if (kept !== undefined) {
		return { at: ["-C", root], only: kept.within === "" ? [] : ["--", "."] };
	}
	let version: string;
	try {
		version = realpathSync(root);
	} catch {
		// A link onto nothing names no version to ask a mirror of.
		return undefined;
	}
	const mirror = mirrorOf(version);
	// A mirror's own HEAD and branches say nothing of this version, so
	// it is asked of a commit's whole name alone.
	if (mirror === undefined || !COMMIT.test(to)) return undefined;
	const folder = await folderIn(mirror, to, nameOf(version));
	if (folder === undefined) return undefined;
	return {
		at: ["--git-dir", mirror],
		only: folder === "" ? [] : ["--", `:(literal)${folder}`],
	};
}

/** The name a package's own `package.json` gives it, or nothing. */
function nameOf(root: string): string | undefined {
	try {
		const read: unknown = JSON.parse(
			readFileSync(join(root, "package.json"), "utf8"),
		);
		return isRecord(read) && typeof read.name === "string"
			? read.name
			: undefined;
	} catch {
		// No package.json that reads: no name to find it by.
		return undefined;
	}
}

/**
 * The folder of `mirror`'s tree at `commit` that holds the package
 * called `name`: empty where it is the tree's top, a folder's name
 * where it lies one down, and nothing where neither holds it.
 */
async function folderIn(
	mirror: string,
	commit: string,
	name: string | undefined,
): Promise<string | undefined> {
	if (name === undefined || !PACKAGE_NAME.test(name)) return undefined;
	const named = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const found = await gitAt(
		["--git-dir", mirror],
		[
			"grep",
			"-l",
			// Each name whole and unquoted, whatever this account's git
			// is set to print.
			"-z",
			"--no-color",
			"-E",
			"-e",
			`"name"[[:space:]]*:[[:space:]]*"${named}"`,
			commit,
			"--",
			":(glob)package.json",
			":(glob)*/package.json",
		],
	);
	const files = found
		.split("\0")
		.map((line) => line.slice(line.indexOf(":") + 1))
		.filter(Boolean);
	if (files.includes("package.json")) return "";
	const one = files[0];
	return one === undefined ? undefined : dirname(one);
}

/** A checkout that moved, and from where to where. */
export interface Moved {
	readonly root: string;
	readonly from: string;
	readonly to: string;
	/**
	 * When it moved, as epoch milliseconds: the moment the checkout went
	 * still before its HEAD was read. Unknown for a move made before this
	 * runtime started.
	 */
	readonly at?: number;
}

/** Stops watching. */
export type Unwatch = () => void;

/**
 * The move of an install named by a link onto another version than the
 * one `running` is, read from the link itself rather than heard, or
 * nothing. A watch can be lost without a word: from 14:06 to 19:00 on
 * 29 October nine sessions ran one version while the link moved on five
 * times, and one of them no longer watched the link's folder at all.
 * A version is named by its commit, so the folders' names say the move.
 */
export function missedMove(running: string, link: string): Moved | undefined {
	if (!isLink(link)) return undefined;
	let now: string;
	let was: string;
	let install: string;
	try {
		now = realpathSync(link);
		was = realpathSync(running);
		install = realpathSync(dirname(link));
	} catch {
		// A link onto nothing, or a version gone: nothing to come up to.
		return undefined;
	}
	// Both by their real paths: node names the running code so, while the
	// settings name the link as written, through any linked folder above it.
	if (installOfVersion(was) !== install) return undefined;
	if (now === was) return undefined;
	return { root: link, from: basename(running), to: basename(now) };
}

/** Whether a package root is a link, as an install of whole versions is. */
function isLink(root: string): boolean {
	try {
		return lstatSync(root).isSymbolicLink();
	} catch {
		// A root that cannot be read is no link to follow.
		return false;
	}
}

// The HEAD each checkout was at when this code was loaded from it. Kept at
// module level, which is exactly as long-lived as the code: pi reuses its
// cached extension modules when a rollover or a resume replaces the
// session, and loads them afresh only on a reload. So a runtime that
// starts after a replacement can still tell that the install moved past
// the code it runs, though git's HEAD already reads as the new commit.
const loadedAt = new Map<string, string>();

/**
 * Where the install at `root` stands: its checkout's HEAD, or, for a
 * version that holds no repository, most often reached through its
 * install's link, its folder's name where that is a commit's; nothing
 * for anything else.
 * Read anew each time, since a link may move from one shape of
 * version onto the other.
 */
async function standsAt(root: string): Promise<string | undefined> {
	const top = repositoryOf(root)?.top ?? root;
	if (existsSync(join(top, ".git", "HEAD"))) return headOf(root);
	try {
		const version = basename(realpathSync(root));
		return commitNamed(version) === undefined ? undefined : version;
	} catch {
		// A link onto nothing stands nowhere.
		return undefined;
	}
}

/**
 * Watch each checkout's git directory and say when its HEAD moves.
 * A merge or a pull writes several files in a burst, so HEAD is read
 * once the checkout has been still for `quietMs`, and only a change
 * from the last HEAD seen is said. Nothing is polled.
 */
export async function watchHeads(
	roots: readonly string[],
	onMoved: (moved: Moved) => void,
	quietMs = QUIET_MS,
): Promise<Unwatch> {
	const watchers: FSWatcher[] = [];
	const timers = new Set<NodeJS.Timeout>();
	const already: Moved[] = [];
	let stopped = false;
	for (const root of roots) {
		// The package's own checkout, or the one it is a folder of.
		const dir = join(repositoryOf(root)?.top ?? root, ".git");
		// A worktree's .git is a file, and a copy without git has none:
		// neither is an install that moves by merging. A link onto a
		// version that holds no repository is one, followed by name.
		let seen = await standsAt(root);
		if (seen === undefined) continue;
		const loaded = loadedAt.get(root);
		if (loaded === undefined) loadedAt.set(root, seen);
		else if (loaded !== seen) already.push({ root, from: loaded, to: seen });
		let timer: NodeJS.Timeout | undefined;
		const settle = () => {
			if (timer) {
				clearTimeout(timer);
				timers.delete(timer);
			}
			timer = setTimeout(async () => {
				if (timer) timers.delete(timer);
				const now = await standsAt(root);
				if (stopped || now === undefined || now === seen) return;
				const from = seen;
				seen = now;
				const at = Date.now() - quietMs;
				if (from !== undefined) onMoved({ root, from, to: now, at });
			}, quietMs);
			timer.unref?.();
			timers.add(timer);
		};
		// Only the git directory, not refs/heads: moving the checked-out
		// branch takes HEAD.lock there however it is moved (commit, merge,
		// pull, even `git update-ref`), so a second watch adds nothing.
		// An install named by a link moves by the link being renamed onto
		// another version, in the folder that holds it, and the git
		// directory watched through it is the old version's, which never
		// moves again; so that folder is watched, for the link alone.
		const link = isLink(root);
		try {
			const watcher = link
				? watch(dirname(root), { persistent: false }, (_kind, name) => {
						if (name === null || String(name) === basename(root)) settle();
					})
				: watch(dir, { persistent: false }, settle);
			watcher.on("error", () => watcher.close());
			watchers.push(watcher);
		} catch {
			// A directory that cannot be watched is followed no further.
		}
	}
	// Moves made before this runtime started, under code that is still
	// loaded: said once the watch is in place, as a move seen now would be.
	for (const moved of already) onMoved(moved);
	return () => {
		stopped = true;
		for (const watcher of watchers) watcher.close();
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
	};
}
