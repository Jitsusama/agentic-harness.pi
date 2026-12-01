/**
 * The idle worktrees a sweep judged and kept, each with a stamp of what
 * its keeping rested on, so a later sweep passes over one whose stamp
 * still reads the same rather than judging it again.
 *
 * The sweep judges idle worktrees least recently used first, and those
 * it keeps, for a change, an untracked file or a head no remote holds,
 * stay oldest. On 1 December three hourly runs in a row took none of
 * 771 to 848 idle worktrees: each spent its half hour judging the same
 * oldest ones again, one of them for three and a half minutes, and
 * reached its end before any it could take. A tree is kept only for
 * what is in it or for what its remote lacks, so nothing can make it
 * takeable but its git or folder moving, its stash moving, its own
 * branch moving on origin, or origin's trunk coming to hold its head.
 * The stamp reads each of those, from files and three small git reads,
 * and none of the walks a judgement makes. A stamp read again only ever
 * passes a tree over, never lets one go: whatever it misses keeps a tree
 * longer, as a commit some other remote branch came to hold would.
 */

import {
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import type { Exec } from "../exec/index.ts";

/** The file beside the sweep's lock that keeps the verdicts. */
export const IDLE_KEPT = "idle-kept.json";

/** What a sweep remembers of the idle worktrees it judged and kept. */
export interface IdleVerdicts {
	/**
	 * What `path`'s keeping would rest on now, last used at `usedAt`, or
	 * nothing when git can't say, so the tree is judged as before.
	 */
	stamp(path: string, usedAt: number): Promise<string | undefined>;
	/** Whether `path` was kept at `stamp`, so nothing it rests on moved. */
	stands(path: string, stamp: string): boolean;
	/** Remember `path` kept at `stamp`, read before it was judged. */
	kept(path: string, stamp: string): void;
	/**
	 * Write what is remembered, dropping trees no longer on the disk; a
	 * write that fails costs only judging them again.
	 */
	save(): void;
}

/** Whether `value` is a map of paths to stamps. */
function isStamps(value: unknown): value is Record<string, string> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every((one) => typeof one === "string")
	);
}

/** The stamps kept in `file`, or none when it can't be read whole. */
function readStamps(file: string): Map<string, string> {
	try {
		const read: unknown = JSON.parse(readFileSync(file, "utf8"));
		return new Map(isStamps(read) ? Object.entries(read) : []);
	} catch {
		// None yet, or torn: every tree is judged again, as before this
		// memory, which costs time and never a tree.
		return new Map();
	}
}

/**
 * The verdicts kept in `file`, whose stamps `exec` reads through git in
 * each tree, without optional locks.
 */
export function idleVerdictsAt(file: string, exec: Exec): IdleVerdicts {
	const stamps = readStamps(file);
	return {
		async stamp(path, usedAt) {
			const git = (...args: string[]) =>
				exec("git", ["-C", path, "--no-optional-locks", ...args]);
			const head = await git("symbolic-ref", "--quiet", "HEAD");
			if (head.code !== 0) return undefined;
			const branch = head.stdout.trim();
			// Each by `rev-parse`, which reads the one ref named, where a
			// pattern given to `for-each-ref` lists every ref under it.
			const ref = async (name: string) => {
				const read = await git("rev-parse", "--quiet", "--verify", name);
				return read.code === 0 ? read.stdout.trim() : `exit ${read.code}`;
			};
			const pushed = await ref(
				`refs/remotes/origin/${branch.replace(/^refs\/heads\//, "")}`,
			);
			const stash = await ref("refs/stash");
			// Whether trunk holds the head, not where trunk stands, which
			// moves with every merge and would have every tree judged again.
			const merged = await git(
				"merge-base",
				"--is-ancestor",
				"HEAD",
				"refs/remotes/origin/HEAD",
			);
			return JSON.stringify([usedAt, branch, pushed, stash, merged.code]);
		},
		stands(path, stamp) {
			return stamps.get(path) === stamp;
		},
		kept(path, stamp) {
			stamps.set(path, stamp);
		},
		save() {
			const standing = Object.fromEntries(
				[...stamps].filter(([path]) => existsSync(path)),
			);
			const next = `${file}.${process.pid}`;
			try {
				writeFileSync(next, JSON.stringify(standing));
				renameSync(next, file);
			} catch {
				// A full disk or a folder gone: the next sweep judges these
				// again, as it did before this memory.
				rmSync(next, { force: true });
			}
		},
	};
}
