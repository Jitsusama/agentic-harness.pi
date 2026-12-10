/**
 * Every git hook of a shell whose push of World waits its turn in the
 * machine's queue (pushes.ts), run as `core.hooksPath`.
 *
 * World's pre-push runs each hook in `pre-push.d`, and the first, its
 * LFS hook, asks `git lfs ls-files OLD NEW` whether the push holds an
 * LFS pointer. That walks every tree `OLD` reaches to leave them out, a
 * whole World tree, and under the machine's load it took over 90
 * minutes for a push of 4 commits touching 5 paths (5 November 2026,
 * 80ECO2), while `git log` over the same range took 1.6 s.
 *
 * So a push of one existing branch whose new commits add no LFS pointer,
 * touch no path LFS filters and change no `.gitattributes` runs every
 * pre-push hook but those that run `git lfs pre-push`, from where its
 * repository keeps them, as the repository's own pre-push would. Any
 * other push, and any doubt, runs the repository's own pre-push whole.
 * Every other hook name runs the repository's own hook of that name.
 *
 * A push that replaces a branch, its old tip no ancestor of its new, and
 * can't leave out the scan runs git-lfs's own pre-push in place of those
 * hooks. World's LFS hook would ask `git lfs ls-files OLD NEW`, whose
 * range is every commit of main the branch was rebased past: on 11
 * November one such push walked 11,760 commits for 4.5 minutes and held
 * 4.6 GB (2AF2DH), since World pushes to one remote and fetches main from
 * another. git-lfs's own pre-push leaves out what the remote has, took
 * 3.6 s over a range of 2,702, and is what World's hook hands every case
 * it isn't sure of.
 *
 * World's stale-cutoff hook measures a branch against main, so it
 * refuses a branch stacked on a parent feature branch, and says itself
 * to push past it with `--no-verify`, which skips the LFS and ancestry
 * hooks too. A push that sets {@link SKIP_STALE_VARIABLE} to 1 leaves out
 * that one hook instead, running every other as above (Joel, 8 November,
 * to 91DWO8). An old branch is rebased rather than pushed past it.
 *
 * Run as `node push-hooks.mjs <hook's name> <hook's args>` by the
 * wrappers pushes.ts places. Plain `.mjs` because node runs it directly,
 * from where consumers install this package, and won't strip types there.
 */

import { spawnSync } from "node:child_process";
import {
	accessSync,
	closeSync,
	constants,
	fstatSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	statSync,
} from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The variable holding how many `GIT_CONFIG_COUNT` settings there were
 * before pushes.ts added `core.hooksPath` as the last of them.
 */
export const PRIOR_VARIABLE = "PI_PUSH_HOOKS_PRIOR";

/**
 * The variable a push sets, as `PI_PUSH_SKIPS_STALE_CUTOFF=1 git push`,
 * to leave out World's stale-cutoff hook and no other.
 */
export const SKIP_STALE_VARIABLE = "PI_PUSH_SKIPS_STALE_CUTOFF";

/** The hook names git runs from a local repository's hooks folder. */
export const HOOK_NAMES = [
	"applypatch-msg",
	"pre-applypatch",
	"post-applypatch",
	"pre-commit",
	"pre-merge-commit",
	"prepare-commit-msg",
	"commit-msg",
	"post-commit",
	"pre-rebase",
	"post-checkout",
	"post-merge",
	"pre-push",
	"reference-transaction",
	"post-rewrite",
	"pre-auto-gc",
	"post-index-change",
	"sendemail-validate",
	"push-to-checkout",
];

/** How long one of the range's reads may take before it counts as doubt. */
const READ_MS = 120_000;

/** The first line of every LFS pointer file. */
const POINTER = "version https://git-lfs.github.com/spec/";

/** A pointer file is small; git-lfs reads no more than this of a blob. */
const POINTER_MAX_BYTES = 1024;

/** A full object name, SHA-1 or SHA-256. */
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/** An object name of zeros: a ref created or deleted. */
const NONE = /^0+$/;

/**
 * The environment without the `core.hooksPath` setting pushes.ts added,
 * so git finds the repository's own hooks and they run as they would
 * have.
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {NodeJS.ProcessEnv}
 */
export function withoutOurs(env) {
	const prior = Number.parseInt(env[PRIOR_VARIABLE] ?? "", 10);
	const kept = { ...env };
	delete kept[PRIOR_VARIABLE];
	if (!Number.isInteger(prior) || prior < 0) return kept;
	delete kept[`GIT_CONFIG_KEY_${prior}`];
	delete kept[`GIT_CONFIG_VALUE_${prior}`];
	if (prior === 0) delete kept.GIT_CONFIG_COUNT;
	else kept.GIT_CONFIG_COUNT = String(prior);
	return kept;
}

/**
 * A git command's output, or nothing when it failed or ran too long.
 *
 * @param {readonly string[]} args
 * @param {NodeJS.ProcessEnv} env
 * @param {string | Buffer} [input]
 * @returns {string | undefined}
 */
function git(args, env, input) {
	const run = spawnSync("git", args, {
		env,
		input,
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
		timeout: READ_MS,
		stdio: ["pipe", "pipe", "ignore"],
	});
	return run.status === 0 ? run.stdout : undefined;
}

/**
 * What the commits `now` holds that none of `known` do change: each path,
 * and each blob a path is left holding. A merge counts for what it holds
 * that none of its parents did, since the rest came from commits in the
 * range or already on the remote. Nothing when the range can't be read.
 *
 * @param {readonly string[]} known
 * @param {string} now
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ paths: string[], blobs: string[] } | undefined}
 */
export function changedIn(known, now, env) {
	const raw = git(
		[
			"log",
			"-z",
			"--format=",
			"--raw",
			"--no-abbrev",
			"--no-renames",
			"--diff-merges=c",
			now,
			"--not",
			...known,
		],
		env,
	);
	if (raw === undefined) return undefined;
	const paths = new Set();
	const blobs = new Set();
	const fields = raw.split("\0");
	for (let at = 0; at < fields.length; at += 1) {
		const header = (fields[at] ?? "").replace(/^\n+/, "");
		if (!header.startsWith(":")) continue;
		const path = fields[at + 1];
		if (path === undefined) return undefined;
		at += 1;
		paths.add(path);
		const words = header.replace(/^:+/, "").split(" ");
		const blob = words.at(-2);
		if (blob === undefined || !OID.test(blob)) return undefined;
		if (!NONE.test(blob)) blobs.add(blob);
	}
	return { paths: [...paths], blobs: [...blobs] };
}

/**
 * Whether any of `blobs` is an LFS pointer, read as git-lfs reads one:
 * a small blob that opens with the pointer's first line. Nothing when
 * they can't be read.
 *
 * @param {readonly string[]} blobs
 * @param {NodeJS.ProcessEnv} env
 * @returns {boolean | undefined}
 */
export function holdsPointer(blobs, env) {
	if (blobs.length === 0) return false;
	const sizes = git(
		["cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)"],
		env,
		`${blobs.join("\n")}\n`,
	);
	if (sizes === undefined) return undefined;
	const small = [];
	for (const line of sizes.split("\n")) {
		if (line === "") continue;
		const [name, type, size] = line.split(" ");
		if (name === undefined || type === undefined || size === undefined) {
			return undefined;
		}
		if (type === "blob" && Number(size) <= POINTER_MAX_BYTES) small.push(name);
	}
	for (const blob of small) {
		const text = git(["cat-file", "blob", blob], env);
		if (text === undefined) return undefined;
		if (text.startsWith(POINTER)) return true;
	}
	return false;
}

/**
 * Whether LFS filters any of `paths`, by the attributes at `commit` and
 * those the repository and the user keep. Nothing when that can't be
 * read.
 *
 * @param {readonly string[]} paths
 * @param {string} commit
 * @param {NodeJS.ProcessEnv} env
 * @returns {boolean | undefined}
 */
export function filtersAny(paths, commit, env) {
	if (paths.length === 0) return false;
	const said = git(
		["check-attr", "-z", "--stdin", `--source=${commit}`, "filter"],
		env,
		`${paths.join("\0")}\0`,
	);
	if (said === undefined) return undefined;
	const fields = said.split("\0");
	for (let at = 0; at + 2 < fields.length; at += 3) {
		if (fields[at + 2] === "lfs") return true;
	}
	return false;
}

/**
 * A remote's name that git reads as a name in `--remotes=`, rather than
 * a URL or a pattern of its own.
 */
const REMOTE_NAME = /^[A-Za-z0-9._-]+$/;

/**
 * Why a push, by the lines git gives pre-push on its stdin and the
 * remote it names, can leave out the LFS hook's scan, or nothing when it
 * can't. It can only when every branch it sends, new or updated, has new
 * commits that add no pointer, touch no path LFS filters before or after,
 * and change no `.gitattributes`. Its new commits are those neither the
 * branch's old tip nor anything of the remote's that this repository has
 * fetched holds, as git-lfs's own pre-push reckons them, so a branch
 * rebased onto a newer main counts only its own: on 6 November one
 * rebased past 6,869 commits of main counted them all.
 *
 * A branch is judged by where it goes and what it sends, never by the
 * local name it was pushed from, which git gives as `HEAD` for a push of
 * `HEAD:refs/heads/topic`. On 6 November one such push and one of two
 * branches at once scanned for 504 s and 184 s, and pushes from `HEAD`
 * took a median of 150 s, against 41 s for lone branches.
 *
 * @param {string} lines
 * @param {NodeJS.ProcessEnv} env
 * @param {string} [remote]
 * @returns {string | undefined}
 */
export function lfsScanSpared(lines, env, remote) {
	const updates = lines.split("\n").filter((line) => line !== "");
	if (updates.length === 0) return undefined;
	let paths = 0;
	for (const update of updates) {
		const counted = branchSpared(update, env, remote);
		if (counted === undefined) return undefined;
		paths += counted;
	}
	return `its ${paths} changed paths hold no LFS file`;
}

/**
 * How many paths one of a push's lines changes, when it sends a branch
 * whose new commits hold no LFS file, or nothing when it can't be told.
 *
 * @param {string} update
 * @param {NodeJS.ProcessEnv} env
 * @param {string} [remote]
 * @returns {number | undefined}
 */
function branchSpared(update, env, remote) {
	const words = update.split(" ");
	if (words.length !== 4) return undefined;
	const [, now, remoteRef, old] = words;
	if (now === undefined || remoteRef === undefined || old === undefined) {
		return undefined;
	}
	if (!remoteRef.startsWith("refs/heads/")) return undefined;
	if (!OID.test(now) || !OID.test(old) || NONE.test(now)) return undefined;
	if (now === old) return undefined;
	const created = NONE.test(old);
	if (
		!created &&
		git(["cat-file", "-e", `${old}^{commit}`], env) === undefined
	) {
		return undefined;
	}
	const known = [
		...(created ? [] : [old]),
		...(remote !== undefined && REMOTE_NAME.test(remote)
			? [`--remotes=${remote}`]
			: []),
	];
	if (known.length === 0) return undefined;
	const changed = changedIn(known, now, env);
	if (changed === undefined) return undefined;
	if (
		changed.paths.some(
			(path) => path === ".gitattributes" || path.endsWith("/.gitattributes"),
		)
	) {
		return undefined;
	}
	if (filtersAny(changed.paths, now, env) !== false) return undefined;
	if (!created && filtersAny(changed.paths, old, env) !== false)
		return undefined;
	if (holdsPointer(changed.blobs, env) !== false) return undefined;
	return changed.paths.length;
}

/**
 * Whether a push, by the lines git gives pre-push, replaces a branch: an
 * update whose old tip is no ancestor of its new, as a push after a
 * rebase is. A line that can't be judged, its old tip missing here, says
 * no, leaving the push to the hooks as they are.
 *
 * @param {string} lines
 * @param {NodeJS.ProcessEnv} env
 * @returns {boolean}
 */
function replacesBranch(lines, env) {
	return lines
		.split("\n")
		.filter((line) => line !== "")
		.some((update) => {
			const [, now, , old] = update.split(" ");
			if (now === undefined || old === undefined) return false;
			if (!OID.test(now) || !OID.test(old)) return false;
			if (NONE.test(now) || NONE.test(old)) return false;
			const asked = spawnSync(
				"git",
				["merge-base", "--is-ancestor", old, now],
				{
					env,
					timeout: READ_MS,
					stdio: "ignore",
				},
			);
			// 1 is git's no; anything else, a missing commit among them, can't say.
			return asked.status === 1;
		});
}

/**
 * Whether `file` is a file this user may run, following a link as
 * World's pre-push does.
 *
 * @param {string} file
 */
function runnable(file) {
	try {
		if (!statSync(file).isFile()) return false;
		accessSync(file, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

/**
 * The hooks a folder of them runs, in the order World's pre-push runs
 * them: every runnable file in it, sorted by name.
 *
 * @param {string} folder
 * @returns {string[]}
 */
export function hooksIn(folder) {
	return readdirSync(folder)
		.sort()
		.map((name) => join(folder, name))
		.filter(runnable);
}

/** The most of a hook that is read for whether it hands the push to git-lfs. */
const HOOK_READ_BYTES = 64 * 1024;

/** What a script opens with. */
const SCRIPT_OPENING = Buffer.from("#!");

/**
 * A line of a script that runs git-lfs's pre-push: the words open it,
 * after its indent and an `exec` or `command`, and end at a space or
 * the line's end. The hook git-lfs installs has such a line, and so
 * has World's, in the function its undecided pushes go to.
 */
const RUNS_LFS = /^[ \t]*(?:(?:exec|command)[ \t]+)?git lfs pre-push(?![^ \t])/;

/**
 * Whether a hook hands the push to git-lfs, as World's LFS hook and the
 * one git-lfs installs do: a script with a line that runs `git lfs
 * pre-push`. Only such a script counts: a plain file after its links,
 * opening with `#!`, no NUL in what is read of it, read to a bound. A
 * push gate built as a program held those words in an error message,
 * and was left out of nearly every push that spared the scan as if it
 * were the scan (10 December 2026); a gate written as a script that
 * names them in a comment or a message went the same way. A program, a
 * script that runs the words another way or past the bound, and
 * anything that can't be read are run as any other hook is, which
 * costs a scan where one was an LFS hook after all and never leaves a
 * check out. Opened without waiting and judged by what was opened, so
 * a pipe put where a hook stood holds no push.
 *
 * @param {string} hook
 */
export function runsLfs(hook) {
	let file;
	try {
		file = openSync(hook, constants.O_RDONLY | constants.O_NONBLOCK);
		if (!fstatSync(file).isFile()) return false;
		const held = Buffer.alloc(HOOK_READ_BYTES);
		const opening = held.subarray(0, readSync(file, held, 0, held.length, 0));
		if (
			!opening.subarray(0, SCRIPT_OPENING.length).equals(SCRIPT_OPENING) ||
			opening.includes(0)
		) {
			return false;
		}
		return opening
			.toString("utf8")
			.split("\n")
			.some((line) => RUNS_LFS.test(line));
	} catch {
		return false;
	} finally {
		if (file !== undefined) {
			try {
				closeSync(file);
			} catch {
				// Read already, and nothing here is written: what it said stands.
			}
		}
	}
}

/**
 * Whether a hook is World's stale-cutoff check, by its name, as
 * `012-dev-world-hook-stale-cutoff` is.
 *
 * @param {string} hook
 */
function checksStaleCutoff(hook) {
	return /(?:^|-)stale-cutoff$/.test(basename(hook));
}

/**
 * Runs `hook` as git would have, with `input` on its stdin when given,
 * and gives its exit.
 *
 * @param {string} hook
 * @param {readonly string[]} args
 * @param {NodeJS.ProcessEnv} env
 * @param {Buffer} [input]
 * @returns {number}
 */
function run(hook, args, env, input) {
	const ran = spawnSync(hook, args, {
		env,
		...(input === undefined
			? { stdio: "inherit" }
			: { input, stdio: ["pipe", "inherit", "inherit"] }),
	});
	return ran.status ?? 1;
}

/**
 * The repository's own pre-push, run hook by hook from its `pre-push.d`
 * leaving out those that run git-lfs when the push spares their scan,
 * and the stale-cutoff check when the push asks, if the repository's
 * pre-push is the kind that runs that folder. Otherwise the
 * repository's own pre-push, whole.
 *
 * Here a push the queue booked light, as one that leaves out its scan
 * (turn.ts's `lightPush`), may turn out heavy: each `whole()` below runs
 * World's LFS scan over the whole tree. It runs uncounted as a walk, as
 * job.ts's `isQuick` says, since the queue can't know it before it
 * runs, and this hook can't tell it once it does. Not before: which
 * refs and range a push sends exist only once git hands them to this
 * hook, and earlier steps of the same command, as `git commit && git
 * push`, may make the commits it sends. Not once it runs: this hook
 * runs inside the command's wrap, where the queue's folder is out of
 * reach: a strict command writes only to its work (sandbox.ts), and a
 * fenced one's runtime folder is a tmpfs of the fence's that lets
 * through none of the queue's (fence.ts, fence-let-through.ts). And
 * even unwrapped it is told no job to mark, since the lines that wait
 * for its turn leave no variable behind (turn.ts's `waitsForTurn`).
 *
 * @param {string} hooks
 * @param {readonly string[]} args
 * @param {NodeJS.ProcessEnv} env
 * @param {Buffer} input
 * @returns {number}
 */
export function prePush(hooks, args, env, input) {
	const own = join(hooks, "pre-push");
	const folder = join(hooks, "pre-push.d");
	const whole = () => (runnable(own) ? run(own, args, env, input) : 0);
	let dispatches = false;
	try {
		dispatches =
			readFileSync(own, "utf8").includes("pre-push.d") &&
			statSync(folder).isDirectory();
	} catch {
		return whole();
	}
	if (!dispatches) return whole();
	const skipsStale = env[SKIP_STALE_VARIABLE] === "1";
	const lines = input.toString("utf8");
	const spared = lfsScanSpared(lines, env, args[0]);
	const stock =
		spared === undefined &&
		replacesBranch(lines, env) &&
		git(["lfs", "version"], env) !== undefined;
	if (spared === undefined && !stock && !skipsStale) return whole();
	const common = git(
		["rev-parse", "--path-format=absolute", "--git-common-dir"],
		env,
	)?.trim();
	if (!common) return whole();
	const each = { ...env, GIT_COMMON_DIR: env.GIT_COMMON_DIR ?? common };
	const left =
		spared === undefined && !stock ? [] : hooksIn(folder).filter(runsLfs);
	const stale = skipsStale ? hooksIn(folder).filter(checksStaleCutoff) : [];
	let stocked = false;
	for (const hook of hooksIn(folder)) {
		if (stock && left.includes(hook) && !stocked) {
			stocked = true;
			const status = run("git", ["lfs", "pre-push", ...args], each, input);
			if (status !== 0) return status;
			continue;
		}
		if (left.includes(hook) || stale.includes(hook)) continue;
		const status = run(hook, args, each, input);
		if (status !== 0) return status;
	}
	if (stocked) {
		process.stderr.write(
			"pre-push: ran git-lfs's own pre-push in place of the LFS hook, since the push replaces a branch.\n",
		);
	} else if (left.length > 0) {
		process.stderr.write(`pre-push: left out the LFS scan, since ${spared}.\n`);
	}
	if (stale.length > 0) {
		process.stderr.write(
			`pre-push: left out the stale-cutoff check, as ${SKIP_STALE_VARIABLE} asked; the hooks that ran passed.\n`,
		);
	}
	return 0;
}

/**
 * Runs the hook named `name` as the repository would have.
 *
 * @param {string} name
 * @param {readonly string[]} args
 * @param {NodeJS.ProcessEnv} given
 * @returns {number}
 */
export function hook(name, args, given) {
	const env = withoutOurs(given);
	const hooks = git(
		["rev-parse", "--path-format=absolute", "--git-path", "hooks"],
		env,
	)?.trim();
	// Refused rather than run without the repository's hooks, which would
	// skip them all.
	if (!hooks) return 1;
	if (name === "pre-push") {
		let input;
		try {
			input = readFileSync(0);
		} catch {
			input = Buffer.alloc(0);
		}
		return prePush(hooks, args, env, input);
	}
	const own = join(hooks, name);
	return runnable(own) ? run(own, args, env) : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const [name, ...args] = process.argv.slice(2);
	process.exitCode = name ? hook(name, args, process.env) : 0;
}
