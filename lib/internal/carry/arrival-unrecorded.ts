/**
 * The trees a session's arrival put in place that the work tool's
 * records don't name it on, with no word of that in what it said.
 *
 * A carry takes the trees the records name its session on, and an
 * arrival writes that record for each tree it makes, or says on the
 * tree's line why it didn't and steers the session of it
 * ([`arrival-holds.ts`](arrival-holds.ts)). That holds only for the
 * pi-carry that arrives. On 9 December a room arrived a session with
 * the pi-carry its image was built with while its pi ran the newer
 * harness its node had taken: that pi-carry wrote no record and knew
 * of none to speak of, so the tree it cloned stood unrecorded, nothing
 * said so, and a carry onward would have left it behind with every
 * commit made in it since.
 *
 * So the pi that starts the session reads what its arrival recorded
 * and tells it of each tree left so, once for each arrival. It costs
 * one look for a record in each quest's scratch at a start, and where
 * the pi-carry is this harness's own it finds nothing to say: every
 * tree is then named in the records or its line says why not.
 *
 * It says, and writes no record. The records are what a fence grants
 * a session its trees by, and an arrival's record lies in the quest's
 * scratch, where a fenced command can write one: a pi that wrote the
 * work tool's records from it would let such a command grant itself
 * any folder. For the same reason the record is read only as a plain
 * file in a folder of its own, and a place it names is said bounded,
 * on one line, in quotes.
 *
 * What it doesn't do: keep a quest's command from writing a record
 * that names a folder of its choosing, which the session is then told
 * to push from, or from removing one, so nothing is told; tell again
 * of an arrival once the session's log holds the telling, though a
 * tree's record went after it; or tell a session whose pi is as old
 * as its pi-carry.
 */

import { readdirSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { count } from "../../ui/count.ts";
import { isRecord } from "../record.ts";
import { recordRead } from "./arrival-record.ts";
import { checkoutSaid } from "./last-copy.ts";

/** The message a session is told of such trees with, as its log keeps it. */
export const UNRECORDED_TOLD = "carry-unrecorded-trees";

/** One arrival's trees that no record names its session on. */
export interface Unrecorded {
	/** When it arrived, as its record says. */
	readonly at: string;
	/** Each such tree's place. */
	readonly trees: readonly string[];
}

/** The most trees a telling names; the rest it counts. */
const MOST_TOLD = 5;

/** The longest a record's time is taken as one. */
const MOST_TIME = 40;

/**
 * The arrivals a session's log shows it was told of already, by the
 * time each telling's details name.
 */
export function toldIn(entries: readonly unknown[]): ReadonlySet<string> {
	const told = new Set<string>();
	for (const entry of entries) {
		if (!isRecord(entry)) continue;
		if (entry.type !== "custom_message") continue;
		if (entry.customType !== UNRECORDED_TOLD) continue;
		const arrivals = isRecord(entry.details) ? entry.details.arrivals : [];
		if (!Array.isArray(arrivals)) continue;
		for (const at of arrivals) if (typeof at === "string") told.add(at);
	}
	return told;
}

/**
 * Each arrival of `session` recorded in a quest's scratch under
 * `workspaces` that cloned or fetched a tree which still stands, whose
 * line says nothing of its record, and which `heldNow` says the
 * records don't name the session on; in the order of the quests'
 * names, each tree once. An arrival in `told` is left out, as is one
 * whose record doesn't read or names no time.
 */
export function unrecordedOf(
	workspaces: string,
	session: string,
	heldNow: (path: string) => boolean,
	told: ReadonlySet<string> = new Set(),
): readonly Unrecorded[] {
	return questsIn(workspaces).flatMap((quest) => {
		const arrival = arrivalIn(join(workspaces, quest), session);
		if (arrival === undefined || told.has(arrival.at)) return [];
		const trees = [
			...new Set(
				arrival.said.flatMap((line) => {
					const path = placedBy(line);
					return path !== undefined && stands(path) && !heldNow(path)
						? [path]
						: [];
				}),
			),
		];
		return trees.length === 0 ? [] : [{ at: arrival.at, trees }];
	});
}

/**
 * What `session` is told of the trees `found`: how many, what a carry
 * onward costs, the first few by place, and what to do, as the steer
 * of a tree its arrival spoke of says it (arrival-holds.ts).
 */
export function unrecordedSaid(
	session: string,
	found: readonly Unrecorded[],
): string {
	const trees = [...new Set(found.flatMap((one) => one.trees))];
	const more = trees.length - MOST_TOLD;
	const rest =
		more > 0
			? ` And ${more} more, which its arrival's record in its quest's scratch names (arrivals/${session}.json).`
			: "";
	return `This session arrived on this machine with ${count(trees.length, "tree")} the work tool's records don't name it on, and its arrival said nothing of that: a pi-carry older than this harness writes no such record, or the record went since. A carry of it onward from here leaves each such tree behind, with what is committed in it since. ${trees.slice(0, MOST_TOLD).map(checkoutSaid).join(" ")}${rest} Nothing here writes those records, so push what is committed in such a tree before this session is carried on.`;
}

/** The names under `workspaces`, in order, or none where it can't be listed. */
function questsIn(workspaces: string): readonly string[] {
	try {
		return readdirSync(workspaces).sort();
	} catch {
		// No scratch here yet, or none that lists: no arrival is recorded.
		return [];
	}
}

/** `session`'s arrival as `scratch` records it, where that names a time and its lines. */
function arrivalIn(
	scratch: string,
	session: string,
): { at: string; said: readonly unknown[] } | undefined {
	let record: unknown;
	try {
		record = recordRead(scratch, session);
	} catch {
		// No record, or none that reads, or a folder for them that is a link.
		return undefined;
	}
	if (!isRecord(record) || !Array.isArray(record.said)) return undefined;
	const { at } = record;
	return typeof at === "string" &&
		at.length <= MOST_TIME &&
		Number.isFinite(Date.parse(at))
		? { at, said: record.said }
		: undefined;
}

/**
 * Where `line` says its arrival put a tree, written whole, with no
 * word of its record; nothing for any other line.
 */
function placedBy(line: unknown): string | undefined {
	if (!isRecord(line) || line.kind !== "tree") return undefined;
	if (line.did !== "cloned" && line.did !== "fetched") return undefined;
	if (line.unheld !== undefined) return undefined;
	return typeof line.path === "string" && isAbsolute(line.path)
		? line.path
		: undefined;
}

/** Whether a folder stands at `path`, however it is reached. */
function stands(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		// Gone since, or it can't be looked at: nothing to leave behind is known.
		return false;
	}
}
