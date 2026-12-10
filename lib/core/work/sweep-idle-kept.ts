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
 * takeable but its git or folder moving, its lock or its stash moving,
 * its own branch moving on origin, or origin's trunk coming to hold its
 * head. The stamp reads each of those, from files and a few small git
 * reads, and none of the walks a judgement makes. A stamp read again
 * only ever passes a tree over, never lets one go: whatever it misses
 * keeps a tree longer, as a file removed deep inside one would, so a
 * verdict lapses after {@link VERDICT_LASTS_MS} and the tree is judged
 * again. A judgement git didn't answer, cut off by its clock or never
 * started, is no verdict, and isn't remembered.
 */

import {
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
	EXIT_ABORTED,
	EXIT_SAID_TOO_MUCH,
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
} from "../exec/index.ts";

/** The file beside the sweep's lock that keeps the verdicts. */
export const IDLE_KEPT = "idle-kept.json";

/**
 * The file beside it that keeps the ended worktrees kept for holding
 * more than their branch, or for sitting at a commit only they hold
 * (`tidy.ts`), each at the same stamp and saying which. Apart from the
 * idle verdicts, which other rules made: a tree kept while its session
 * lived, for a claim, says nothing of what it holds once that session
 * ends.
 */
export const ENDED_KEPT = "ended-kept.json";

/**
 * How long a remembered verdict stands, whatever its stamp reads: a
 * week, for what the stamp can't see, as a file removed below a tree's
 * top folder. A week of an idle tree kept costs its disk for a week; a
 * stamp read wrong forever would cost it for good.
 */
export const VERDICT_LASTS_MS = 7 * 24 * 60 * 60 * 1000;

/** What a stamp says in a branch's place of a tree on none. */
const DETACHED = "no branch";

/** What a sweep remembers of the idle worktrees it judged and kept. */
export interface IdleVerdicts {
	/**
	 * What `path`'s keeping would rest on now, last used at `usedAt`, or
	 * nothing when git can't say or its record can't say when it was
	 * used, so the tree is judged as before.
	 */
	stamp(path: string, usedAt: number): Promise<string | undefined>;
	/**
	 * Whether `path` was kept at `stamp` within the last
	 * {@link VERDICT_LASTS_MS}, so nothing it rests on moved. A verdict
	 * dated ahead of the clock stands for nothing: it would never lapse.
	 */
	stands(path: string, stamp: string): boolean;
	/**
	 * Remember `path` kept at `stamp`, read before it was judged, and
	 * `why` where the memory holds keeps of more than one kind.
	 */
	kept(path: string, stamp: string, why?: string): void;
	/** Why `path` was kept, where its verdict says. */
	whyKept(path: string): string | undefined;
	/**
	 * Write what is remembered, dropping trees no longer on the disk; a
	 * write that fails costs only judging them again.
	 */
	save(): void;
}

/** A verdict: the stamp a tree was kept at, when, and why where said. */
interface Verdict {
	stamp: string;
	at: number;
	why?: string;
}

/**
 * Whether `result` is no answer from git: cut off by its clock, a stop
 * or its output's bound, killed by a signal, or never started, as a
 * spawn refused for want of a process or a file (`spawn git EAGAIN`).
 */
export function unanswered(result: ExecResult): boolean {
	return (
		result.code === EXIT_TIMED_OUT ||
		result.code === EXIT_ABORTED ||
		result.code === EXIT_SAID_TOO_MUCH ||
		result.code > 128 ||
		(result.code === 1 && /^spawn \S+ E[A-Z]+$/m.test(result.stderr))
	);
}

/** Whether `value` is a map of paths to verdicts. */
function isVerdicts(value: unknown): value is Record<string, Verdict> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every(
			(one: unknown) =>
				typeof one === "object" &&
				one !== null &&
				typeof (one as Verdict).stamp === "string" &&
				typeof (one as Verdict).at === "number" &&
				["string", "undefined"].includes(typeof (one as Verdict).why),
		)
	);
}

/** The verdicts kept in `file`, or none when it can't be read whole. */
function readVerdicts(file: string): Map<string, Verdict> {
	try {
		const read: unknown = JSON.parse(readFileSync(file, "utf8"));
		return new Map(isVerdicts(read) ? Object.entries(read) : []);
	} catch {
		// None yet, or torn: every tree is judged again, as before this
		// memory, which costs time and never a tree.
		return new Map();
	}
}

/** When `file` last changed and how long it is, or that it isn't there. */
function changed(file: string): string {
	try {
		const { mtimeMs, size } = statSync(file);
		return `${mtimeMs}:${size}`;
	} catch {
		return "none";
	}
}

/**
 * The verdicts kept in `file`, whose stamps `exec` reads through git in
 * each tree, without optional locks, at the time `now` says. A tree on
 * no branch has no stamp unless `detachedToo`: the idle rules judge
 * only trees on one, and an ended tree may sit at a commit alone. A
 * verdict stands for `lastsMs`, {@link VERDICT_LASTS_MS} unless given.
 */
export function idleVerdictsAt(
	file: string,
	exec: Exec,
	now: () => number = Date.now,
	{
		detachedToo = false,
		lastsMs = VERDICT_LASTS_MS,
	}: { detachedToo?: boolean; lastsMs?: number } = {},
): IdleVerdicts {
	const verdicts = readVerdicts(file);
	return {
		async stamp(path, usedAt) {
			// A record that can't be dated reads as used at no time a stamp
			// can write, and the tree's own git or folder moving would show
			// nowhere in it.
			if (!Number.isFinite(usedAt)) return undefined;
			let silent = false;
			const git = async (...args: string[]) => {
				const read = await exec("git", [
					"-C",
					path,
					"--no-optional-locks",
					...args,
				]);
				if (unanswered(read)) silent = true;
				return read;
			};
			const head = await git("symbolic-ref", "--quiet", "HEAD");
			// Quietly 1 where HEAD names no branch. Which commit it sits at
			// is left out: its HEAD moving shows in `usedAt`.
			const detached = detachedToo && head.code === 1;
			if (head.code !== 0 && !detached) return undefined;
			const branch = detached ? DETACHED : head.stdout.trim();
			// Not `--git-dir`, which the fence's git guard reads as the
			// caller naming its own git folder and lets by unchecked.
			const dirs = await git(
				"rev-parse",
				"--path-format=absolute",
				"--absolute-git-dir",
				"--git-common-dir",
			);
			const [own, common] = dirs.stdout.trim().split("\n");
			if (dirs.code !== 0 || own === undefined || common === undefined) {
				return undefined;
			}
			// Each by `rev-parse`, which reads the one ref named, where a
			// pattern given to `for-each-ref` lists every ref under it.
			const ref = async (name: string) => {
				const read = await git("rev-parse", "--quiet", "--verify", name);
				return read.code === 0 ? read.stdout.trim() : `exit ${read.code}`;
			};
			const pushed = detached
				? "none"
				: await ref(
						`refs/remotes/origin/${branch.replace(/^refs\/heads\//, "")}`,
					);
			// The stash's log, not its top: dropping an entry below the top
			// leaves the ref where it was.
			const stash = changed(join(common, "logs", "refs", "stash"));
			const locked = existsSync(join(own, "locked"));
			// Whether trunk holds the head, not where trunk stands, which
			// moves with every merge and would have every tree judged again.
			// Origin's HEAD when it names one, else its main, as a remote
			// added and fetched has none.
			const trunk = (await ref("refs/remotes/origin/HEAD")).startsWith("exit ")
				? "refs/remotes/origin/main"
				: "refs/remotes/origin/HEAD";
			const merged = await git("merge-base", "--is-ancestor", "HEAD", trunk);
			if (silent) return undefined;
			return JSON.stringify([
				usedAt,
				branch,
				pushed,
				stash,
				locked,
				merged.code,
			]);
		},
		stands(path, stamp) {
			const verdict = verdicts.get(path);
			if (verdict?.stamp !== stamp) return false;
			const age = now() - verdict.at;
			return age >= 0 && age < lastsMs;
		},
		kept(path, stamp, why) {
			verdicts.set(path, {
				stamp,
				at: now(),
				...(why === undefined ? {} : { why }),
			});
		},
		whyKept: (path) => verdicts.get(path)?.why,
		save() {
			const next = `${file}.${process.pid}`;
			try {
				const standing = Object.fromEntries(
					[...verdicts].filter(([path]) => existsSync(path)),
				);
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
