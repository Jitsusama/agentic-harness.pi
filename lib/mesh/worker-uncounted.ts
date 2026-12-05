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
 * the words it would be told differ from the last it was told, which
 * its log keeps through a reload. A reply that names none after one
 * that named some is told as what was read, that the reply names none
 * any more: an older node says the same bare word, so it is no proof
 * that every group now counts.
 *
 * `at` is the group's place in the groups the presence listed, from
 * nought, and is how the group is found: the node's `group` is cut to
 * 40 characters and escaped for a person to read, and its `why` is
 * prose, so nothing is matched on either.
 */

import { isRecord } from "../internal/record.ts";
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

/** The most entries read of one reply: as many as a node names. */
const MOST_READ = 64;

/**
 * What the session is told once a reply names no group after one that
 * named some: what was read, not that every group counts.
 */
export const UNCOUNTED_NO_MORE =
	"The node's reply to this session's presence names no group it leaves the session out of any more, so what was said of such groups no longer stands.";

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
	const taken =
		isRecord(read) && isRecord(read.Ok) ? read.Ok.Present : undefined;
	if (!isRecord(taken)) return ALL_COUNT;
	const listed = Array.isArray(taken.uncounted)
		? taken.uncounted.slice(0, MOST_READ)
		: [];
	const uncounted = listed.flatMap((said): Uncounted[] => {
		if (!isRecord(said)) return [];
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
		typeof taken.more === "number" &&
		Number.isInteger(taken.more) &&
		taken.more > 0
			? taken.more
			: 0;
	return { uncounted, more };
}

/**
 * What the session is told of `said`, for a presence that listed
 * `groups`: which of them the node doesn't count and why, each named
 * as the presence listed it where the node says its place, else as the
 * node shows it; nothing where it names none. The first eight are
 * named and the rest counted, so two replies that differ only past the
 * eighth are told alike.
 */
export function uncountedText(
	said: UncountedSaid,
	groups: readonly string[],
): string | undefined {
	const total = said.uncounted.length + said.more;
	if (total === 0) return undefined;
	const shown = said.uncounted.slice(0, MOST_NAMED).map((one) => {
		const group =
			(one.at === undefined ? undefined : groups[one.at]) ??
			`"${cutWhole(oneLine(one.group), MOST_SAID)}"`;
		return `${group} (${cutWhole(oneLine(one.why), MOST_SAID)})`;
	});
	const rest = total - shown.length;
	const list =
		shown.length === 0
			? ", which it didn't name"
			: `: ${shown.join("; ")}${rest > 0 ? `; and ${rest} more` : ""}`;
	return `The node holds this session's presence but doesn't count it in ${count(total, "group")} it lists${list}. Nothing sent to a group it doesn't count reaches this session; peers still reach it by its address.`;
}
