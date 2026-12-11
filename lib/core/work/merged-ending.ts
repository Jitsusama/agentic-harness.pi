/**
 * Ending the branch a merge just landed, in the merge's own act.
 *
 * A merged change's branch stood on its remote and in the checkout
 * until a sweep came for it, and no sweep reads a remote: on 11
 * December one repository held 218 branches there, 198 of them cut by
 * agents, nearly all merged long before. The tool that ends a branch's
 * work takes the branch away as it does; a sweep is the backstop.
 */

import { count } from "../../ui/count.ts";
import type { Exec } from "../exec/index.ts";
import { fullRefRefusal, safeBranchName } from "./author.ts";
import { dropMergedBranch } from "./merged-branch.ts";

/** A change that has just merged, as the act that merged it knows it. */
export interface MergedChange {
	/** The branch the change proposed, as its host names it. */
	readonly branch: string;
	/** The commit its head was at as it merged, whole, where that was read. */
	readonly head: string | undefined;
	/** The branch it merged into. */
	readonly base: string;
	/** Its repository as its host names it: an owner, a slash, a name. */
	readonly repo: string;
	/** Whether this machine's record says a tool here put the change up. */
	readonly proposedHere: boolean;
	/**
	 * How many open changes are based on the branch or propose it too,
	 * or nothing where that couldn't be read.
	 */
	readonly holding: () => Promise<number | undefined>;
	/**
	 * Whether its host shows the branch kept beyond this change: another
	 * merged change was based on it or proposed it. Nothing where that
	 * couldn't be read.
	 */
	readonly kept: () => Promise<boolean | undefined>;
}

/** What became of a merged change's branch, with the one line said of it. */
export interface BranchEnding {
	/** Whether it went from the remote in this act. */
	readonly remote: boolean;
	/** Whether the checkout's own went in this act. */
	readonly local: boolean;
	/** The one line said of it. */
	readonly said: string;
}

/**
 * How long one command of an ending may run, and how long its host is
 * waited on for each of the two things asked of it. An ending asks its
 * remote three times at most and its host twice, and neither may hold
 * the merge's answer for long where it hangs: the branch stays, and a
 * sweep comes for it.
 */
export const BRANCH_END_MS = 20_000;

/** How much of a commit is said, as people read one. */
export const SAID_OF_A_COMMIT = 12;

/** The most of git's own words one line carries. */
const MOST_OF_GITS_WORDS = 160;

/** Where the branch stood on its remote as this act came to it. */
export type Remote =
	| { readonly kind: "went"; readonly at: string }
	| { readonly kind: "gone" }
	| { readonly kind: "moved"; readonly to: string }
	| { readonly kind: "unread" | "failed"; readonly why: string };

/**
 * What became of the checkout's own branch: `unjudged` where trunk
 * couldn't be fetched, so nothing says whether trunk holds it.
 */
type Local = "went" | "kept" | "absent" | "unjudged";

export const messageOf = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** Git's words on one line, cut where they run long. */
export function wordsOf(out: { stdout: string; stderr: string }): string {
	const words = `${out.stderr} ${out.stdout}`.replace(/\s+/g, " ").trim();
	return words.length > MOST_OF_GITS_WORDS
		? `${words.slice(0, MOST_OF_GITS_WORDS)}...`
		: words || "git said nothing";
}

/**
 * What `asked` comes to, or nothing once `ms` have passed: what a host
 * is asked runs on its own long clock, which a merge's answer must not
 * wait out.
 */
async function within<T>(
	ms: number,
	asked: Promise<T>,
): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), ms);
	});
	try {
		return await Promise.race([asked, late]);
	} finally {
		clearTimeout(timer);
	}
}

/** Whether git would take `name` as a branch this code may delete. */
export function deletable(name: string, base: string): boolean {
	return (
		safeBranchName(name) === name &&
		fullRefRefusal(name) === undefined &&
		name !== base.trim()
	);
}

/**
 * Whether `url`, a remote's, is the repository a host names `repo`: its
 * last two parts, whatever case, with or without `.git`. A checkout
 * named for the merge may be a fork's or another repository's, and a
 * branch of the same name there is somebody else's.
 */
export function namesRepo(url: string, repo: string): boolean {
	const at = url
		.trim()
		.toLowerCase()
		.replace(/\/+$/, "")
		.replace(/\.git$/, "");
	const wanted = repo.trim().toLowerCase();
	if (wanted === "" || !wanted.includes("/")) return false;
	return at.endsWith(`/${wanted}`) || at.endsWith(`:${wanted}`);
}

/**
 * Take the branch from origin where origin still has it at `head`.
 *
 * The delete is pushed under a lease naming that commit. A lease forces
 * nothing: a bare delete takes whatever the remote holds, and the lease
 * narrows it to the one commit that merged, so a push that landed after
 * the merge is refused by the remote rather than lost.
 */
export async function endOnRemote(
	git: (...args: string[]) => ReturnType<Exec>,
	branch: string,
	head: string,
): Promise<Remote> {
	const ref = `refs/heads/${branch}`;
	const listed = await git("ls-remote", "origin", ref);
	if (listed.code !== 0) return { kind: "unread", why: wordsOf(listed) };
	const line = listed.stdout
		.split("\n")
		.map((entry) => entry.trim().split(/\s+/))
		.find((entry) => entry[1] === ref);
	if (line === undefined) return { kind: "gone" };
	const at = line[0] ?? "";
	if (at !== head) return { kind: "moved", to: at };
	const pushed = await git(
		"push",
		`--force-with-lease=${ref}:${head}`,
		"origin",
		`:${ref}`,
	);
	// A delete that ended badly is not always the remote's refusal: a
	// guard on this side or the clock ends one the same way, and the
	// clock's leaves it unknown whether the branch went.
	return pushed.code === 0
		? { kind: "went", at: head }
		: { kind: "failed", why: wordsOf(pushed) };
}

/**
 * Take the checkout's own branch where trunk, fetched now, has all of
 * it ({@link dropMergedBranch}), and its view of a remote branch that
 * is no longer there.
 */
async function endInCheckout(
	exec: Exec,
	checkout: string,
	change: MergedChange,
	offRemote: boolean,
): Promise<Local> {
	const git = (...args: string[]) => exec("git", ["-C", checkout, ...args]);
	if (offRemote) {
		// A push that deletes takes this with it; a branch the remote
		// took itself leaves it behind, naming nothing.
		await git("branch", "-q", "-d", "-r", `origin/${change.branch}`);
	}
	const own = await git(
		"rev-parse",
		"--verify",
		"--quiet",
		`refs/heads/${change.branch}`,
	);
	if (own.code !== 0) return "absent";
	// Trunk is judged as fetched, and the merge is seconds old: a trunk
	// that can't be fetched now says nothing of the branch either way.
	if (safeBranchName(change.base) !== change.base) return "unjudged";
	const fetched = await git("fetch", "-q", "--no-tags", "origin", change.base);
	if (fetched.code !== 0) return "unjudged";
	return (await dropMergedBranch(exec, checkout, change.branch))
		? "went"
		: "kept";
}

/**
 * The one line said of a branch that was looked at on its remote. One
 * that went is named with the commit it stood at, so a wrong one can
 * be put back by it: after a squash that commit is on no branch.
 */
function saidOf(branch: string, remote: Remote, local: Local): string {
	const there =
		remote.kind === "went"
			? "went from origin"
			: remote.kind === "gone"
				? "is not on origin"
				: remote.kind === "moved"
					? `stays on origin, which has it at ${remote.to.slice(0, SAID_OF_A_COMMIT)} now and not the head that merged`
					: remote.kind === "unread"
						? `stays on origin, which couldn't be read (${remote.why})`
						: `may still be on origin, where the delete didn't go through (${remote.why})`;
	const named =
		remote.kind === "went"
			? `Its branch ${branch} (${remote.at.slice(0, SAID_OF_A_COMMIT)})`
			: `Its branch ${branch}`;
	if (local === "absent") return `${named} ${there}.`;
	if (local === "went") {
		return remote.kind === "went"
			? `${named} went from origin and from this checkout.`
			: `${named} ${there}, and went from this checkout.`;
	}
	if (local === "unjudged") {
		return `${named} ${there}, and stays in this checkout, since trunk couldn't be fetched to judge it by.`;
	}
	return `${named} ${there}, and stays in this checkout, where a tree has it out, a branch is stacked on it or trunk as fetched lacks it.`;
}

/**
 * Why the branch `change` proposed is left alone, or the checkout to
 * end it in. It goes only where this machine's record says a tool here
 * made the change, where the commit it merged at is known, where the
 * checkout's origin is the change's own repository to fetch from and
 * to push to, where no open change stands on it, and where no other
 * merged change was based on it or proposed it. A host closes for good
 * a change whose base is deleted, and one proposing the same branch is
 * still in play; a branch other changes merged into, or one merged
 * from before, is kept beyond this change (a staging or a release
 * line), and a first change from such a branch is not told from a
 * topic's. Each thing asked of the host is waited on for `patience`
 * milliseconds, and counts as unread past that. `ended` is how the
 * change ended, for the one line that names it: a change closed
 * unmerged is held to all of this too (closed-ending.ts).
 */
export async function leftAlone(
	exec: Exec,
	checkout: string | undefined,
	change: MergedChange,
	patience: number,
	ended: "merged" | "closed" = "merged",
): Promise<{ why: string } | { checkout: string; head: string }> {
	if (!deletable(change.branch, change.base)) {
		return { why: "its name is not one this tool deletes" };
	}
	if (!change.proposedHere) {
		return {
			why: "no record on this machine says a tool here put the change up",
		};
	}
	if (checkout === undefined) {
		return { why: "no checkout of its repository was named" };
	}
	if (change.head === undefined) {
		return { why: `the head it ${ended} at wasn't read` };
	}
	const url = (...how: string[]) =>
		exec("git", ["-C", checkout, "remote", "get-url", ...how, "origin"]);
	const origin = await url();
	if (origin.code !== 0) {
		return {
			why: `the checkout's origin couldn't be read (${wordsOf(origin)})`,
		};
	}
	if (!namesRepo(origin.stdout, change.repo)) {
		return { why: `the checkout's origin is not ${change.repo}` };
	}
	// Where a checkout pushes is its own setting, and the delete is a push.
	const pushes = await url("--push");
	if (pushes.code !== 0 || !namesRepo(pushes.stdout, change.repo)) {
		return {
			why: `the checkout pushes origin somewhere other than ${change.repo}`,
		};
	}
	const holding = await within(patience, change.holding());
	if (holding === undefined) {
		return {
			why: "whether an open change is based on it couldn't be read",
		};
	}
	if (holding > 0) {
		return {
			why: `${count(holding, "open change")} ${holding === 1 ? "is" : "are"} based on it or ${holding === 1 ? "proposes" : "propose"} it too`,
		};
	}
	const kept = await within(patience, change.kept());
	if (kept === undefined) {
		return { why: "whether it is kept beyond this change couldn't be read" };
	}
	if (kept) {
		return {
			why: "another merged change was based on it or proposed it, so it is taken for one kept beyond this change",
		};
	}
	return { checkout, head: change.head };
}

/**
 * End the branch `change` proposed, on origin and in `checkout`, saying
 * in one line what became of it.
 *
 * Nothing here throws and nothing fails the merge that called it: a
 * branch that can't be ended stays, and the line says why. `exec`
 * should stop a command that runs long, since a remote that hangs would
 * otherwise hold the merge's answer; what the change's host is asked
 * is waited on for `patience` milliseconds each.
 */
export async function endMergedBranch(
	exec: Exec,
	checkout: string | undefined,
	change: MergedChange,
	patience: number = BRANCH_END_MS,
): Promise<BranchEnding> {
	const stays = (why: string): BranchEnding => ({
		remote: false,
		local: false,
		said: `Its branch ${change.branch} stays, since ${why}.`,
	});
	let at: { checkout: string; head: string };
	let remote: Remote;
	try {
		const found = await leftAlone(exec, checkout, change, patience);
		if ("why" in found) return stays(found.why);
		at = found;
		const git = (...args: string[]) =>
			exec("git", ["-C", at.checkout, ...args]);
		remote = await endOnRemote(git, change.branch, at.head);
	} catch (error) {
		return stays(`ending it failed (${messageOf(error)})`);
	}
	const offRemote = remote.kind === "went" || remote.kind === "gone";
	let local: Local;
	try {
		local = await endInCheckout(exec, at.checkout, change, offRemote);
	} catch {
		// Said as kept: what the remote took is still said as taken.
		local = "kept";
	}
	return {
		remote: remote.kind === "went",
		local: local === "went",
		said: saidOf(change.branch, remote, local),
	};
}
