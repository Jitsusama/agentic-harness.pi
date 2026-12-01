/**
 * Where a local range's base is read: from where its head leaves a fresh
 * trunk, at its upstream's tip, or as named.
 *
 * A round asked about `main..topic` read the checkout's own `main`, and
 * a checkout nobody pulls keeps a `main` that is days old. On 18 Nov
 * core.nix's was 10,659 commits behind origin's, so every council on a
 * branch one commit past origin sent each reviewer every commit message
 * and the whole diff since then: prompts of 17 to 42 million characters.
 * The model request timed out with no answer, for all four reviewers
 * at once, round after round. Reading a branch behind its upstream at
 * the upstream's tip fixed that case and no other: a base sha named
 * before a rebase, or an `origin/main` last fetched hours ago, was still
 * read as given, and a sixth council round on one change read from a
 * base that wasn't on main, so the merge gate refused it and the change
 * took another round over the same code.
 *
 * So a base that names the trunk, by its branch name, as `origin/<trunk>`
 * or as a commit the trunk holds, is read from the merge base of the
 * trunk and the head, with the trunk as fresh as it can be made. A
 * repository with a prefetch ref for the trunk is read at that ref and
 * never fetched here, since a large repository's prefetch is the only
 * thing allowed to fetch it; any other fetches the trunk alone, bounded,
 * and a fetch that fails leaves the tracking ref read as it is, which
 * the round is told. A head the trunk already holds has landed, and is
 * read from the base as named, since the merge base would leave nothing
 * to review. A base off the trunk that the head holds, such as a stack's
 * parent, is read as named, or at its upstream's tip when the local
 * branch has only fallen behind it. A base that neither holds would
 * review commits that aren't the change's, so it is refused.
 */

import { EXIT_TIMED_OUT, type Exec } from "../exec/index.ts";

/** How long the trunk's fetch may take before it is read as it stands. */
export const TRUNK_FETCH_MS = 60_000;

/** The remote whose trunk a base is read against. */
const REMOTE = "origin";

/** How much of a commit id a person reads. */
const SHORT_SHA = 12;

/** Seconds in a millisecond count, for saying how long a fetch ran. */
const MS_PER_SECOND = 1000;

/** A base read at its upstream's tip rather than as the local branch. */
export interface BehindUpstream {
	reason: "behind";
	/** The upstream, as git names it, such as origin/main. */
	ref: string;
	/** Its tip, which is what the range is read from. */
	commit: string;
	/** How many commits the local branch is behind it. */
	behind: number;
}

/** A base on the trunk, read from where the head leaves it. */
export interface TrunkBase {
	reason: "trunk";
	/** The trunk's ref that was read, such as origin/main. */
	ref: string;
	/** The merge base of that ref and the head, which the range is read from. */
	commit: string;
	/** The commit the base named, so the record shows both. */
	named: string;
	/** Why the trunk could not be fetched, when it could not. */
	stale?: string;
}

/** Where a range's base is read, when that is not as named. */
export type UpstreamBase = BehindUpstream | TrunkBase;

/**
 * Where to read `base` for a range ending at `head`, or nothing when it
 * is read as named. Throws, naming the merge base to ask with, when the
 * base is on neither the head nor the trunk. `fetch` runs the trunk's
 * fetch, and should stop it after {@link TRUNK_FETCH_MS}.
 */
export async function upstreamBase(
	exec: Exec,
	fetch: Exec,
	root: string,
	base: string,
	head: string,
): Promise<UpstreamBase | undefined> {
	const git = gitIn(exec, root);
	const named = await commitOf(git, base);
	const tip = await commitOf(git, head);
	if (named === undefined || tip === undefined) return undefined;
	const trunk = await freshTrunk(git, fetch, root);
	if (trunk === undefined) return behindUpstream(git, base, tip);
	if (await namesTrunk(git, base, named, trunk))
		return fromTrunk(git, trunk, named, tip);
	if (await holds(git, tip, named)) return behindUpstream(git, base, tip);
	return refuse(git, trunk, base, named, head, tip);
}

/** A git that answers a no, which git says by its exit code, as nothing. */
type Git = (...args: string[]) => Promise<string | undefined>;

function gitIn(exec: Exec, root: string): Git {
	return async (...args) => {
		const result = await exec("git", ["-C", root, ...args]);
		return result.code === 0 ? result.stdout.trim() : undefined;
	};
}

/**
 * The commit `ref` names, or nothing when it names none. An answer with
 * no commit in it, as from a runner that says yes to everything, names
 * none, rather than a blank commit every other holds.
 */
async function commitOf(git: Git, ref: string): Promise<string | undefined> {
	const commit = await git(
		"rev-parse",
		"--verify",
		"--quiet",
		"--end-of-options",
		`${ref}^{commit}`,
	);
	return commit ? commit : undefined;
}

/** Whether `descendant` holds `commit`. */
async function holds(
	git: Git,
	descendant: string,
	commit: string,
): Promise<boolean> {
	return (
		(await git("merge-base", "--is-ancestor", commit, descendant)) !== undefined
	);
}

/** The trunk as read: its branch, the ref read and that ref's tip. */
interface Trunk {
	branch: string;
	ref: string;
	commit: string;
	stale?: string;
}

/**
 * The remote's trunk, fetched first unless a prefetch keeps it, or
 * nothing when the repository has no such remote or no ref for it.
 */
async function freshTrunk(
	git: Git,
	fetch: Exec,
	root: string,
): Promise<Trunk | undefined> {
	if ((await git("config", "--get", `remote.${REMOTE}.url`)) === undefined)
		return undefined;
	const branch = await trunkBranch(git);
	const ref = `${REMOTE}/${branch}`;
	const prefetch = `refs/prefetch/remotes/${ref}`;
	const prefetched = await commitOf(git, prefetch);
	if (prefetched !== undefined) {
		// The prefetch is read unless the tracking ref is newer, as after a
		// fetch of the person's own since the last prefetch.
		const tracked = await commitOf(git, `refs/remotes/${ref}`);
		const newer =
			tracked !== undefined &&
			tracked !== prefetched &&
			(await holds(git, tracked, prefetched));
		return newer && tracked
			? { branch, ref, commit: tracked }
			: { branch, ref: prefetch, commit: prefetched };
	}
	const stale = await fetchTrunk(fetch, root, branch);
	const commit = await commitOf(git, `refs/remotes/${ref}`);
	if (commit === undefined) return undefined;
	return { branch, ref, commit, ...(stale ? { stale } : {}) };
}

/**
 * What the remote's HEAD names, else main, else master. The remote's HEAD
 * is a file any command that writes the repository may set, and its name
 * reaches an unfenced fetch, so a name that isn't a plain branch's (one
 * opening with a dash would be read as an option) is passed over.
 */
async function trunkBranch(git: Git): Promise<string> {
	const prefix = `refs/remotes/${REMOTE}/`;
	const head = await git("symbolic-ref", "--quiet", `${prefix}HEAD`);
	const named = head?.startsWith(prefix) ? head.slice(prefix.length) : "";
	if (await isBranchName(git, named)) return named;
	for (const branch of ["main", "master"]) {
		for (const ref of [`${prefix}${branch}`, `refs/heads/${branch}`])
			if ((await commitOf(git, ref)) !== undefined) return branch;
	}
	return "main";
}

/** Whether `name` is a branch's name git takes, and opens with no dash. */
async function isBranchName(git: Git, name: string): Promise<boolean> {
	if (name === "" || name.startsWith("-")) return false;
	return (await git("check-ref-format", `refs/heads/${name}`)) !== undefined;
}

/**
 * Fetch the trunk alone, saying why when that failed. No tags, no
 * maintenance and nothing written to config, since a repack started
 * here could walk a large repository's whole history.
 */
async function fetchTrunk(
	fetch: Exec,
	root: string,
	branch: string,
): Promise<string | undefined> {
	const result = await fetch("git", [
		"-C",
		root,
		"-c",
		"gc.auto=0",
		"-c",
		"maintenance.auto=false",
		"fetch",
		"--no-tags",
		"--no-auto-maintenance",
		"--end-of-options",
		REMOTE,
		`+refs/heads/${branch}:refs/remotes/${REMOTE}/${branch}`,
	]);
	if (result.code === 0) return undefined;
	if (result.code === EXIT_TIMED_OUT)
		return `git fetch ran past ${TRUNK_FETCH_MS / MS_PER_SECOND} s`;
	// Its first line names the cause; the rest is advice for a person.
	const said = result.stderr.trim().split("\n")[0]?.trim();
	return said || `git fetch exited ${result.code}`;
}

/**
 * Whether `base` is the remote's trunk by name, or a commit the trunk
 * holds. A local branch of the trunk's name counts as the trunk only
 * while it tracks the remote's, since one tracking something else names
 * another line of work.
 */
async function namesTrunk(
	git: Git,
	base: string,
	named: string,
	trunk: Trunk,
): Promise<boolean> {
	const remote = `refs/remotes/${REMOTE}/${trunk.branch}`;
	if ([`${REMOTE}/${trunk.branch}`, remote].includes(base)) return true;
	const local = [trunk.branch, `refs/heads/${trunk.branch}`].includes(base);
	if (
		local &&
		(await git("rev-parse", "--symbolic-full-name", `${base}@{upstream}`)) ===
			remote
	)
		return true;
	return holds(git, trunk.commit, named);
}

/**
 * Where the range reads from: of the trunk's merge base with the head
 * and the named base's, the one that holds the other, so neither the
 * trunk's commits nor the base's own (a local main's unpushed work) are
 * read as the change's; or nothing when that is the commit named and
 * the trunk was fetched, since the note would say nothing. Two that
 * have parted are refused, since no one base leaves both out. A head
 * the trunk holds has landed, and reads from the base as named; one the
 * base already holds has nothing to review, which is refused.
 */
async function fromTrunk(
	git: Git,
	trunk: Trunk,
	named: string,
	tip: string,
): Promise<TrunkBase | undefined> {
	const landed = await holds(git, trunk.commit, tip);
	if (landed && (await holds(git, named, tip))) {
		throw new Error(
			`${tip.slice(0, SHORT_SHA)} has landed on ${trunk.ref}, and ${named.slice(0, SHORT_SHA)} already holds it, so the range is empty. Ask with the commit the change was cut from as the base.`,
		);
	}
	const merged = landed ? named : await laterBase(git, trunk, named, tip);
	if (merged === named && trunk.stale === undefined) return undefined;
	return {
		reason: "trunk",
		ref: trunk.ref,
		commit: merged,
		named,
		...(trunk.stale ? { stale: trunk.stale } : {}),
	};
}

/**
 * The later of the head's merge bases with the trunk and with the named
 * base, refused when neither holds the other.
 */
async function laterBase(
	git: Git,
	trunk: Trunk,
	named: string,
	tip: string,
): Promise<string> {
	const byTrunk = await git("merge-base", trunk.commit, tip);
	const byNamed = await git("merge-base", named, tip);
	if (byTrunk === undefined) return byNamed ?? named;
	if (byNamed === undefined || (await holds(git, byTrunk, byNamed)))
		return byTrunk;
	if (await holds(git, byNamed, byTrunk)) return byNamed;
	throw new Error(
		`${tip.slice(0, SHORT_SHA)} parted from ${trunk.ref} at ${byTrunk.slice(0, SHORT_SHA)} and from ${named.slice(0, SHORT_SHA)} at ${byNamed.slice(0, SHORT_SHA)}, and neither holds the other, so no one base leaves out both lines' own commits. Ask with the commit the change was cut from as the base.`,
	);
}

/** A base the head doesn't hold and the trunk doesn't hold, refused. */
async function refuse(
	git: Git,
	trunk: Trunk,
	base: string,
	named: string,
	head: string,
	tip: string,
): Promise<never> {
	const merged = await git("merge-base", trunk.commit, tip);
	const instead = merged
		? `Ask with ${merged} as the base, the merge base of ${trunk.ref} and ${head}.`
		: `${head} shares no history with ${trunk.ref}, so there is no merge base to ask with.`;
	throw new Error(
		`${base} (${named.slice(0, SHORT_SHA)}) is on neither ${head} nor ${trunk.ref}, so ${base}..${head} would review commits that aren't the change's. ${instead}`,
	);
}

/**
 * A local branch strictly behind its upstream, read at the upstream's
 * tip, or nothing when it is read as named: not a local branch, tracking
 * nothing, level with its upstream, holding commits its upstream lacks,
 * or with the head already upstream. Read there, a landed head's range
 * would be empty, and a round asked about a branch that has landed means
 * the commits since the base the person named.
 */
async function behindUpstream(
	git: Git,
	base: string,
	tip: string,
): Promise<BehindUpstream | undefined> {
	const local = await commitOf(git, `refs/heads/${base}`);
	if (local === undefined) return undefined;
	const ref = await git("rev-parse", "--abbrev-ref", `${base}@{upstream}`);
	if (!ref) return undefined;
	// Read from the tracking ref itself rather than the name said for it,
	// which git lengthens (remotes/origin/main) only while a tag or branch
	// shares the short one.
	const commit = await commitOf(git, `${base}@{upstream}`);
	if (commit === undefined || commit === local) return undefined;
	if (!(await holds(git, commit, local))) return undefined;
	if (await holds(git, commit, tip)) return undefined;
	const count = Number(await git("rev-list", "--count", `${local}..${commit}`));
	return {
		reason: "behind",
		ref,
		commit,
		behind: Number.isFinite(count) ? count : 0,
	};
}
