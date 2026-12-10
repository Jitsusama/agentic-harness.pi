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
 * and tells it of each tree left so. Each arrival is looked at once:
 * the session's log keeps that it was ({@link UNRECORDED_LOOKED}), as
 * state, which a host's view of a log keeps through a compaction
 * where a message goes. It costs one look for a record in each
 * quest's scratch at a start, and, once for each arrival that placed
 * a tree which stands, one reading of the work tool's records for
 * the session's trees, off the thread, by whoever asks. Where the
 * pi-carry is this harness's own that reading finds every tree named
 * and nothing is said.
 *
 * What a start looks at is bounded as what it says is: an arrival's
 * record is a megabyte at most, so the places it names are made one
 * and only the first few are looked at on disk ({@link MOST_ASKED}).
 *
 * It says, and writes no record. The records are what a fence grants
 * a session its trees by, and an arrival's record lies in the quest's
 * scratch, where a fenced command can write one: a pi that wrote the
 * work tool's records from it would let such a command grant itself
 * any folder. For the same reason the record is read only as a plain
 * file in a folder of its own, a place it names is said bounded, on
 * one line, in quotes, and the whole is said as that record's word,
 * with the session told to check each tree is its own before it
 * pushes from one.
 *
 * What it doesn't do: keep a quest's command from writing a record
 * that names a folder of its choosing, which the session is then told
 * to push from, or from removing one, so nothing is told; look again
 * at an arrival once the session's log holds that it was looked at,
 * though a tree's record went after it; look at the places an arrival
 * names past the first few; or tell a session whose pi is as old as
 * its pi-carry. Every quest's scratch is read for the session's
 * record, so a command of another quest that knows a session's name
 * can write one for it.
 */

import { readdirSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { count } from "../../ui/count.ts";
import { isRecord } from "../record.ts";
import { followed } from "./arrival-holds.ts";
import { recordRead } from "./arrival-record.ts";
import { checkoutSaid } from "./last-copy.ts";

/** The message a session is told of such trees with. */
export const UNRECORDED_TOLD = "carry-unrecorded-trees";

/** The entry a session's log keeps of the arrivals it was looked at for. */
export const UNRECORDED_LOOKED = "carry-unrecorded-looked";

/** One arrival's trees: those it placed that stand, or those of them no record names. */
export interface ArrivalTrees {
	/** When it arrived, as its record says. */
	readonly at: string;
	/** Each such tree's place. */
	readonly trees: readonly string[];
}

/** The most trees a telling names; the rest it counts. */
const MOST_TOLD = 5;

/** The most places one arrival names that are looked at on disk. */
const MOST_ASKED = 20;

/** The longest a record's time is taken as one. */
const MOST_TIME = 40;

/**
 * The arrivals a session's log shows it was looked at for already, by
 * the time each such entry names.
 */
export function lookedIn(entries: readonly unknown[]): ReadonlySet<string> {
	const looked = new Set<string>();
	for (const entry of entries) {
		if (!isRecord(entry)) continue;
		if (entry.type !== "custom") continue;
		if (entry.customType !== UNRECORDED_LOOKED) continue;
		const arrivals = isRecord(entry.data) ? entry.data.arrivals : [];
		if (!Array.isArray(arrivals)) continue;
		for (const at of arrivals) if (typeof at === "string") looked.add(at);
	}
	return looked;
}

/**
 * Each arrival of `session` recorded in a quest's scratch under
 * `workspaces` that cloned or fetched a tree which still stands and
 * whose line says nothing of its record, with those trees; in the
 * order of the quests' names, each tree once. The places an arrival
 * names are made one before any is looked at, and only the first
 * {@link MOST_ASKED} are. An arrival in `looked` is left out, as is
 * one whose record doesn't read or names no time.
 */
export function placedIn(
	workspaces: string,
	session: string,
	looked: ReadonlySet<string> = new Set(),
): readonly ArrivalTrees[] {
	return questsIn(workspaces).flatMap((quest) => {
		const arrival = arrivalIn(join(workspaces, quest), session);
		if (arrival === undefined || looked.has(arrival.at)) return [];
		const named = new Set(arrival.said.flatMap((line) => placedBy(line) ?? []));
		const trees = [...named].slice(0, MOST_ASKED).filter(stands);
		return trees.length === 0 ? [] : [{ at: arrival.at, trees }];
	});
}

/**
 * The arrivals among `placed` with a tree that isn't among `held`,
 * the folders the work tool's records name the session on, however
 * either spells it; each with those trees alone.
 */
export function unrecordedOf(
	placed: readonly ArrivalTrees[],
	held: readonly string[],
): readonly ArrivalTrees[] {
	const named = new Set(held.flatMap((path) => [path, followed(path)]));
	return placed.flatMap(({ at, trees }) => {
		const left = trees.filter(
			(path) => !named.has(path) && !named.has(followed(path)),
		);
		return left.length === 0 ? [] : [{ at, trees: left }];
	});
}

/**
 * What `session` is told of the trees `found`, as the word of its
 * arrival's record and never the machine's own: how many, what a
 * carry onward costs, the first few by place, that the record is a
 * file a command could have written, and what to do, as the steer of
 * a tree its arrival spoke of says it (arrival-holds.ts).
 */
export function unrecordedSaid(
	session: string,
	found: readonly ArrivalTrees[],
): string {
	const trees = [...new Set(found.flatMap((one) => one.trees))];
	const more = trees.length - MOST_TOLD;
	const rest = more > 0 ? ` And ${more} more, which that record names.` : "";
	return `A record of this session's arrival on this machine, kept in its quest's scratch (arrivals/${session}.json), says it arrived with ${count(trees.length, "tree")} the work tool's records don't name it on, and said nothing of that: a pi-carry older than this harness writes no such record, or the record went since. A carry of it onward from here leaves each such tree behind, with what is committed in it since. ${trees.slice(0, MOST_TOLD).map(checkoutSaid).join(" ")}${rest} That record is a file a command could have written, so check that each is a tree of this session's own before pushing from it. Nothing here writes the work tool's records, so push what is committed in such a tree before this session is carried on.`;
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
