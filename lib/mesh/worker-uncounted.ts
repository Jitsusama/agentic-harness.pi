/**
 * What a node says of the groups a worker's presence lists that it
 * doesn't count, split from worker-link.ts, which holds the link.
 *
 * A node takes a presence whole and counts the session only in the
 * groups within a worker's reach. Before mycelium#846 it said nothing
 * of the rest, so a lane that joined a group beyond its reach heard
 * nothing sent there and nothing told it why. Since #846 (on main 5
 * December) the reply to a presence names them:
 * `{"Ok":{"Present":{"uncounted":[{"at":3,"group":"…","why":"…"}],"more":7}}}`,
 * the first 64 in the order listed and how many more; a node where
 * every group counts, or one older than #846, answers the bare word.
 * It is said whole at every presence, so the session is told only when
 * it differs from what it was last told.
 *
 * `at` is the group's place in the groups the presence listed, from
 * nought, and is how the group is found: the node's `group` is cut to
 * 40 characters and escaped for a person to read, and its `why` is
 * prose, so nothing is matched on either.
 */

import { count } from "../ui/count.ts";
import { cutWhole, oneLine } from "./one-line.ts";

/** One group of a presence the node doesn't count. */
export interface Uncounted {
	/** Its place in the groups the presence listed, from nought. */
	readonly at?: number;
	/** The group as the node shows it to a person. */
	readonly group: string;
	/** Why it doesn't count, in the node's words. */
	readonly why: string;
}

/** What a taken presence's reply says doesn't count. */
export interface UncountedSaid {
	readonly uncounted: readonly Uncounted[];
	/** How many more than those it named. */
	readonly more: number;
}

/** Every group counts. */
const ALL_COUNT: UncountedSaid = { uncounted: [], more: 0 };

/** The most groups one telling names; the rest are counted. */
const MOST_NAMED = 8;

/** The most of a group's name or a why said to the session. */
const MOST_SAID = 120;

function fields(value: unknown): Record<string, unknown> | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

/**
 * What the reply `line` to a presence says doesn't count: nothing for
 * the bare word, an older node's, or a line that isn't a taken presence.
 */
export function uncountedIn(line: string): UncountedSaid {
	let read: unknown;
	try {
		read = JSON.parse(line);
	} catch {
		// Not JSON: the link reads it as refused, and it names no group.
		return ALL_COUNT;
	}
	const present = fields(fields(fields(read)?.Ok)?.Present);
	if (present === undefined) return ALL_COUNT;
	const listed = Array.isArray(present.uncounted) ? present.uncounted : [];
	const uncounted = listed.flatMap((one): Uncounted[] => {
		const said = fields(one);
		if (said === undefined) return [];
		const at =
			typeof said.at === "number" && Number.isInteger(said.at) && said.at >= 0
				? said.at
				: undefined;
		return [
			{
				...(at === undefined ? {} : { at }),
				group: typeof said.group === "string" ? said.group : "",
				why: typeof said.why === "string" ? said.why : "it gave no why",
			},
		];
	});
	const more =
		typeof present.more === "number" &&
		Number.isInteger(present.more) &&
		present.more > 0
			? present.more
			: 0;
	return { uncounted, more };
}

/**
 * Each group `said` names, as the presence listed it where the node
 * says its place, else as the node shows it, with why: what a telling
 * is made of, and what two replies are compared by.
 */
function named(
	said: UncountedSaid,
	groups: readonly string[],
): { group: string; why: string }[] {
	return said.uncounted.map((one) => ({
		group:
			(one.at === undefined ? undefined : groups[one.at]) ??
			`"${cutWhole(oneLine(one.group), MOST_SAID)}"`,
		why: cutWhole(oneLine(one.why), MOST_SAID),
	}));
}

/**
 * What stands for `said` when two replies are compared: the groups and
 * their whys, in any order, and how many more.
 */
export function uncountedKey(
	said: UncountedSaid,
	groups: readonly string[],
): string {
	const each = named(said, groups).map((one) => `${one.group}\0${one.why}`);
	return JSON.stringify([each.sort(), said.more]);
}

/**
 * What the session is told of `said`, for a presence that listed
 * `groups`: which of them the node doesn't count and why, or that every
 * one counts again.
 */
export function uncountedText(
	said: UncountedSaid,
	groups: readonly string[],
): string {
	const all = named(said, groups);
	const total = all.length + said.more;
	if (total === 0) {
		return "The node counts this session in every group its presence lists again, so what was said of groups it didn't count no longer stands.";
	}
	const shown = all.slice(0, MOST_NAMED);
	const rest = total - shown.length;
	const list = shown.map((one) => `${one.group} (${one.why})`).join("; ");
	return `The node holds this session's presence but doesn't count it in ${count(total, "group")} it lists, so nothing sent there reaches this session: ${list}${rest > 0 ? `; and ${rest} more` : ""}. A group beyond a worker's reach stays so until the session leaves it or the node's rule changes; peers still reach this session by its address.`;
}
