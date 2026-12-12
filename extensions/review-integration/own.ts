/**
 * Whether a repository is the person's own, where a change asks
 * nobody else's review.
 *
 * The rule that holds a change until a council of ours has read it
 * (reviewed-first.ts) is Joel's of 17 November: "we must run our own
 * reviews on everything before asking for reviews from others". In a
 * repository of his own nobody else is asked: on 6 December he ended
 * the rounds that stood before a merge there ("WHY ... DO WE HAVE
 * GATES AND TRAINS?! WE WERE SUPPOSED TO ABOLISH THOSE!"), so the
 * writer merges once its checks pass and a council reads the change
 * after, its findings the next change. Marking a change ready, or
 * proposing it for review, there waits for no round. Naming reviewers
 * asks other people wherever the change lives, and still waits.
 *
 * Which repositories are his own is told by program, never by a name
 * written here: one whose owner is the account signed in to its host,
 * as a person's own repository is; or one the person lists under
 * `review.own` in the package config, as `owner/name` or as the key a
 * provider gives it, for a repository an organisation holds for them.
 *
 * An entry may keep a repository to paths, for a corner of one that is
 * theirs while the rest is not: then only a change whose every touched
 * file lies under them is their own, a moved file by both its places.
 * That is read from the diff of a change already put up, so it lifts
 * the wait for marking one ready and not for proposing one, which
 * goes up as a draft; a change whose files can't all be read, or
 * that touches none, waits.
 *
 * A list that doesn't read lifts nothing, and a wait where it was
 * meant to would puzzle whoever wrote it, so the wait says so
 * ({@link withOwnListUnread}).
 */

import type { BoundTarget } from "../../lib/core/review/index.ts";
import { within } from "../../lib/core/review/posting/posting.ts";
import { loadReviewConfig } from "./config.ts";
import { signedInTo } from "./posting.ts";

/** A repository's name as its host has it: its key less the provider. */
function nameOf(key: string): string {
	return key.slice(key.indexOf(":") + 1);
}

/** Whether two names a host gave are one, as hosts read them in any case. */
function same(one: string, other: string): boolean {
	return one.toLowerCase() === other.toLowerCase();
}

/**
 * Whether what `bound` names is the signed-in person's own: its
 * repository, or, where the list keeps that to paths and `touched`
 * can say the files of the change, a change wholly under them.
 */
export async function isOwnRepository(
	bound: BoundTarget,
	touched?: () => Promise<string[] | undefined>,
): Promise<boolean> {
	const key = bound.repo.key;
	const name = nameOf(key);
	const { config } = await loadReviewConfig();
	const listed = (config.own ?? []).filter(
		(own) => same(own.repo, key) || same(own.repo, name),
	);
	if (listed.some((own) => own.paths === undefined)) return true;
	if (touched !== undefined && listed.length > 0) {
		// Nothing where one file's place can't be vouched for.
		const paths = (await touched()) ?? [];
		const under = (folders: string[]) =>
			paths.every((path) => folders.some((folder) => within(path, folder)));
		if (paths.length > 0 && listed.some((own) => under(own.paths ?? []))) {
			return true;
		}
	}
	const [owner, repo, ...more] = name.split("/");
	if (!owner || !repo || more.length > 0) return false;
	const who = await signedInTo(bound);
	return who.id !== undefined && same(who.id, owner);
}

/**
 * `waits`, a wait for a council, with why the person's list of their
 * own repositories lifted nothing where it didn't read: without it a
 * corner listed with a slip waits like any other and nothing says why.
 */
export async function withOwnListUnread(waits: string): Promise<string> {
	const { problems } = await loadReviewConfig();
	const unread = problems.find((problem) => problem.startsWith("review.own "));
	return unread === undefined
		? waits
		: `${waits} Note: ${unread} It was read as none, so nothing it lists is read as the person's own.`;
}
