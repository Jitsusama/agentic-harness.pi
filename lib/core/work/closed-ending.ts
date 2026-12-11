/**
 * Ending the branch of a change closed unmerged, in the close's own
 * act, and putting it back as the change is opened again.
 *
 * A merged change's branch goes with its merge (merged-ending.ts): a
 * closed one's stood on its remote for good, since no sweep reads a
 * remote. Its commits are on no trunk, so the branch is all that
 * holds them unless the change's host keeps them itself. It goes only
 * where the host does, under a ref of the change's own that origin
 * shows at the very head that closed, read in this act; a host opens
 * no change whose branch is gone, so the reopen puts the branch back
 * from that ref first. The checkout's own branch is never taken:
 * nothing merged it, and taking it would be by force.
 */

import type { Exec } from "../exec/index.ts";
import {
	BRANCH_END_MS,
	type BranchEnding,
	deletable,
	endOnRemote,
	leftAlone,
	type MergedChange,
	messageOf,
	namesRepo,
	type Remote,
	SAID_OF_A_COMMIT,
	wordsOf,
} from "./merged-ending.ts";

/** A change that was just closed unmerged, as the act that closed it knows it. */
export interface ClosedChange extends MergedChange {
	/**
	 * The ref on origin its host keeps the change's head under whatever
	 * becomes of its branch, or nothing where its host keeps none.
	 */
	readonly keptUnder: string | undefined;
}

/** A ref a host may name as the one it keeps: whole, plain, and no branch. */
const KEPT_REF = /^refs\/(?!heads\/)[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)+$/;

/** The ref `change`'s host keeps its head under, where it names one git takes. */
function keptRef(change: Pick<ClosedChange, "keptUnder">): string | undefined {
	const named = change.keptUnder;
	return named !== undefined && KEPT_REF.test(named) && !named.includes("..")
		? named
		: undefined;
}

/** Where `ref` stands on origin: at a commit, absent, or unread. */
type Stood =
	| { readonly kind: "at"; readonly commit: string }
	| { readonly kind: "absent" }
	| { readonly kind: "unread"; readonly why: string };

/** Ask origin where `ref` stands. */
async function stoodOnOrigin(
	git: (...args: string[]) => ReturnType<Exec>,
	ref: string,
): Promise<Stood> {
	const listed = await git("ls-remote", "origin", ref);
	if (listed.code !== 0) return { kind: "unread", why: wordsOf(listed) };
	const line = listed.stdout
		.split("\n")
		.map((entry) => entry.trim().split(/\s+/))
		.find((entry) => entry[1] === ref);
	const commit = line?.[0];
	return commit ? { kind: "at", commit } : { kind: "absent" };
}

const short = (commit: string): string => commit.slice(0, SAID_OF_A_COMMIT);

/** The one line said of a closed change's branch that was looked at on origin. */
function saidOf(
	branch: string,
	kept: string,
	remote: Remote,
	local: boolean,
): string {
	switch (remote.kind) {
		case "went":
			return `Its branch ${branch} (${short(remote.at)}) went from origin, which keeps its commits under ${kept}; a reopen through this tool puts it back.${local ? " This checkout's own stays, since nothing merged it." : ""}`;
		case "gone":
			return `Its branch ${branch} is not on origin.`;
		case "moved":
			return `Its branch ${branch} stays on origin, which has it at ${short(remote.to)} now and not the head that closed.`;
		case "unread":
			return `Its branch ${branch} stays on origin, which couldn't be read (${remote.why}).`;
		default:
			return `Its branch ${branch} may still be on origin, where the delete didn't go through (${remote.why}).`;
	}
}

/**
 * End the branch `change` proposed on origin, saying in one line what
 * became of it. It is held to all a merged change's branch is
 * (`leftAlone`), and besides goes only where origin shows the ref its
 * host keeps at the head that closed, so nothing is lost with it.
 *
 * Nothing here throws and nothing fails the close that called it: a
 * branch that can't be ended stays, and the line says why.
 */
export async function endClosedBranch(
	exec: Exec,
	checkout: string | undefined,
	change: ClosedChange,
	patience: number = BRANCH_END_MS,
): Promise<BranchEnding> {
	const stays = (why: string): BranchEnding => ({
		remote: false,
		local: false,
		said: `Its branch ${change.branch} stays, since ${why}.`,
	});
	try {
		const found = await leftAlone(exec, checkout, change, patience, "closed");
		if ("why" in found) return stays(found.why);
		const git = (...args: string[]) =>
			exec("git", ["-C", found.checkout, ...args]);
		const kept = keptRef(change);
		if (kept === undefined) {
			return stays(
				"its host keeps a closed change's commits under no ref of its own, and nothing merged them",
			);
		}
		const stood = await stoodOnOrigin(git, kept);
		if (stood.kind === "unread") {
			return stays(`${kept} couldn't be read on origin (${stood.why})`);
		}
		if (stood.kind === "absent") {
			return stays(
				`origin has no ${kept} keeping its commits, and nothing merged them`,
			);
		}
		if (stood.commit !== found.head) {
			return stays(
				`origin has ${kept} at ${short(stood.commit)} and not the head that closed`,
			);
		}
		const remote = await endOnRemote(git, change.branch, found.head);
		return {
			remote: remote.kind === "went",
			local: false,
			said: saidOf(
				change.branch,
				kept,
				remote,
				await ownStands(git, change.branch, remote),
			),
		};
	} catch (error) {
		return stays(`ending it failed (${messageOf(error)})`);
	}
}

/**
 * Drop the checkout's view of a branch that left origin, and answer
 * whether the checkout has a branch of that name of its own. A step
 * here that can't be run answers that it has none and fails nothing:
 * what origin took is still said as taken, with the commit it stood
 * at, since a closed change's commits are on no trunk.
 */
async function ownStands(
	git: (...args: string[]) => ReturnType<Exec>,
	branch: string,
	remote: Remote,
): Promise<boolean> {
	try {
		if (remote.kind === "went" || remote.kind === "gone") {
			// A push that deletes takes this with it; a branch the remote
			// took itself leaves it behind, naming nothing.
			await git("branch", "-q", "-d", "-r", `origin/${branch}`);
		}
		const own = await git(
			"rev-parse",
			"--verify",
			"--quiet",
			`refs/heads/${branch}`,
		);
		return own.code === 0;
	} catch {
		// Unknown, so nothing is said of it.
		return false;
	}
}

/**
 * Put the branch `change` proposed back on origin, from the ref its
 * host kept, where origin no longer has it: a host opens no change
 * whose branch is gone. The one line said of it, or nothing where the
 * branch is there, or is not this tool's to look for: only a change
 * this machine's record says a tool here proposed has its branch
 * looked for, since another's may be a branch of a fork that origin
 * never held. It is held to what the delete was: origin is the
 * change's repository where the checkout fetches and where it pushes,
 * and the kept ref stands at the change's own head. The push makes
 * the branch only where origin still has none, by a lease on its
 * absence, so a branch somebody put there meanwhile is left as they
 * put it, wherever they put it.
 */
export async function restoreClosedBranch(
	exec: Exec,
	checkout: string | undefined,
	change: ClosedChange,
): Promise<string | undefined> {
	const { branch } = change;
	if (!change.proposedHere || checkout === undefined) return undefined;
	if (!deletable(branch, change.base)) return undefined;
	const unlooked = (why: string) =>
		`Its branch ${branch} was not looked for, since ${why}.`;
	try {
		const git = (...args: string[]) => exec("git", ["-C", checkout, ...args]);
		// Read where it fetches and pushed where it pushes: both are held.
		const origin = await git("remote", "get-url", "origin");
		if (origin.code !== 0) {
			return unlooked(
				`the checkout's origin couldn't be read (${wordsOf(origin)})`,
			);
		}
		if (!namesRepo(origin.stdout, change.repo)) {
			return unlooked(`the checkout's origin is not ${change.repo}`);
		}
		const pushes = await git("remote", "get-url", "--push", "origin");
		if (pushes.code !== 0 || !namesRepo(pushes.stdout, change.repo)) {
			return unlooked(
				`the checkout pushes origin somewhere other than ${change.repo}`,
			);
		}
		const ref = `refs/heads/${branch}`;
		const there = await stoodOnOrigin(git, ref);
		if (there.kind === "at") return undefined;
		if (there.kind === "unread") {
			return `Its branch ${branch} couldn't be read on origin (${there.why}).`;
		}
		const kept = keptRef(change);
		if (kept === undefined) {
			return `Its branch ${branch} is not on origin, and its host keeps no ref to put it back from.`;
		}
		const stood = await stoodOnOrigin(git, kept);
		if (stood.kind !== "at") {
			return stood.kind === "absent"
				? `Its branch ${branch} is not on origin, and origin has no ${kept} to put it back from.`
				: `Its branch ${branch} is not on origin, and ${kept} couldn't be read there (${stood.why}).`;
		}
		if (stood.commit !== change.head) {
			return change.head === undefined
				? `Its branch ${branch} is not on origin, and the change's head wasn't read to put it back at.`
				: `Its branch ${branch} is not on origin, which has ${kept} at ${short(stood.commit)} and not the change's head.`;
		}
		const fetched = await git("fetch", "-q", "--no-tags", "origin", kept);
		if (fetched.code !== 0) {
			return `Its branch ${branch} is not on origin, and ${kept} couldn't be fetched to put it back (${wordsOf(fetched)}).`;
		}
		// A lease on nothing: taken only while origin has no such branch.
		const pushed = await git(
			"push",
			"-q",
			`--force-with-lease=${ref}:`,
			"origin",
			`${stood.commit}:${ref}`,
		);
		return pushed.code === 0
			? `Its branch ${branch} was put back on origin at ${short(stood.commit)}, from ${kept}.`
			: `Its branch ${branch} couldn't be put back on origin (${wordsOf(pushed)}).`;
	} catch (error) {
		return `Its branch ${branch} couldn't be put back on origin (${messageOf(error)}).`;
	}
}
