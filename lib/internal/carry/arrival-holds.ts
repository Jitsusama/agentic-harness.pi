/**
 * The work broker's record of each tree an arrival put in place, naming
 * the session that came with it.
 *
 * A carry takes the trees the broker's records name for its session
 * (work-records.ts). An arrival wrote none, so a session that arrived
 * with a tree and was carried on named no tree in its done file, and
 * the commits it made stayed on the machine it left, a room among
 * them. So each tree an arrival made is written down as the
 * work tool writes one a session takes up, by the broker's own memory
 * (lib/core/work/memory.ts): under the record's lock, added to whoever
 * else holds the tree, and never while a sweep removes it.
 *
 * It names the session and no process. The process arriving ends
 * before the session's pi starts, and a record all of whose processes
 * have ended reads as spent, which a sweep may take. One naming no
 * process reads as held, and nothing has the session's pi name itself
 * on it later.
 *
 * Only a tree this arrival made is written down. The records are what
 * a fence grants a session its trees by, and a done file lies where a
 * fenced command can write one, so a tree that stood here before the
 * arrival, which a done file can name whoever's it is, gains no
 * session by it: its line says so ({@link STOOD_ALREADY}), unless the
 * records name the session on it already, as they do where it arrives
 * again. Nor is a record of another tree written over, where one is
 * filed under the name this tree would take. A tree left unwritten is
 * left behind by a carry onward, with what is committed in it since,
 * and an arrival's lines go to streams that end with its hold: so the
 * session that arrived is told of each ({@link tellUnheld}), by a
 * steer of its own from the machine's pi-carry, once for each
 * arrival that leaves one so. No later arrival writes the record: it
 * finds the tree standing, not made. That holds for an arrival that
 * ended, or whose write failed, between a tree landing at its place
 * and its record: the next finds the tree standing and writes none,
 * and says so. One that finds the tree another arrival of its carry
 * just made asks the records again as it tells, since that arrival
 * writes the record a moment later.
 *
 * A tree the arrival made that has a record here, as one whose folder
 * went and came back, keeps it, with its key and who cut it, and
 * gains the session; every record of the folder is read, so a session
 * a second one names is not written on the first. Such a record may
 * name processes that have ended, which a sweep reads as spent: the
 * sweep's own rules for a tree with work in it then decide, as for
 * any tree whose holders ended. One with none is filed under a name
 * made of its place, among the broker's trees as anywhere else, and
 * never under the name the broker would file that folder by: a
 * folder's name is a done file's word, and the broker hands whatever
 * a record of that name points at to the next session that asks for
 * the repository and branch the name stands for, unchecked. So the
 * work tool finds no record of its own there: asked for that branch,
 * it reads the folder as any left among its trees with no record,
 * handing a git tree on that branch over as already cut and filing
 * it under its own name beside this one, and refusing anything else.
 * The record is the carry's (`CARRIED`, work-records.ts),
 * which no broker loads, so no sweep and no release takes it: a
 * clone's or a room tree's branches lie nowhere else, and a tree
 * outside the broker's trees may be the person's own, so such a
 * record never says an agent cut the folder, and pi's trust in it is
 * answered as before the record. A worktree the arrival cut from a
 * checkout here is the carry's too, whose branch stays in that
 * checkout: filed as git's own, it would read as an agent's cut for
 * trust, and as one nobody is known to hold for a sweep, since its
 * record names no process. Nothing lets such a tree go yet: `pi-carry
 * settle` leaves a repository of its own where it stands, so a
 * session that returns to a room with work since finds the tree it
 * left there, and a worktree goes by `git worktree remove` in its
 * checkout. That record, naming a carry and the session alone, is
 * what lets its arrival put the tree aside for the carried one
 * ([`earlier-tree.ts`](earlier-tree.ts)).
 *
 * A record names a path, and a path outlives what stood at it. So the
 * carry's record also says which folder the arrival made
 * ([`stands-as.ts`](stands-as.ts)) and which carries arrived in it, by
 * their done files' own times ({@link Arrived}): a tree put at the
 * place since isn't taken for the session's, and a carry that arrived
 * there before, started again, isn't taken for a return with work
 * since. An arrival that finds its tree standing as carried adds its
 * carry to a record that names its session, and writes nothing else.
 * Both are changed under the record's lock, from what the record says
 * then (the broker's `arrived`, lib/core/work/broker.ts), so two
 * arrivals at once each keep the other's carry, and a pi that takes
 * the record up from a copy it read before never writes an older
 * word back. Which folder was made is said by whoever made it, looked
 * at where it was made, before any fenced command could reach it.
 *
 * What that leaves: a write that fails where the records name the
 * session already is passed over unsaid, since the tree is held all
 * the same. A record that then lacks this carry lets it, started
 * again, put the tree aside, kept whole; one that names a folder
 * since put aside, as where an arrival was killed between putting its
 * tree in place and this record, refuses the session's next return
 * until a person moves the tree out where it is a carry's own, and
 * has that return judged by git again where it is the work tool's
 * own, of a tree it cut (earlier-tree.ts).
 *
 * What it doesn't do: take a session off a record once it is carried
 * on. The record is what a return finds its tree by, so it stays; and
 * a session that comes back without that tree still holds it by the
 * record, so its next carry from here takes the tree along as it was
 * left.
 */

import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { type ProcessFacts, systemFacts } from "../../core/process/index.ts";
import type { HeldTree } from "../../core/work/broker.ts";
import { createTreeMemory } from "../../core/work/memory.ts";
import { FROM_MACHINE, sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { count } from "../../ui/count.ts";
import { CARRIED } from "../work-records.ts";
import { withinHome } from "./handover.ts";
import { checkoutSaid } from "./last-copy.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";
import { standsAs } from "./stands-as.ts";

/** What a carry's record says beyond what the broker writes. */
export interface Arrived {
	/** The folder its arrival made, as {@link standsAs} knows one. */
	readonly stood?: string;
	/** The carries that arrived in it, by their done files' times, newest last. */
	readonly carries: readonly string[];
}

/** The most carries a record keeps; older ones are let go. */
const MOST_CARRIES = 20;

/** The most of a done file's time that is kept as its carry's name. */
const MOST_OF_A_TIME = 64;

/**
 * The name a carry is kept under: its done file's time `at`, where it
 * says one of a length a time has. A done file is a fenced command's
 * to write, so anything else names no carry.
 */
export function carryOf(at: unknown): string | undefined {
	return typeof at === "string" && at !== "" && at.length <= MOST_OF_A_TIME
		? at
		: undefined;
}

/**
 * What `tree`'s record says of the folder an arrival made and the
 * carries that arrived in it; nothing of either where it says
 * neither, or says them as something else.
 */
export function arrivedOf(tree: Pick<HeldTree, "arrived">): Arrived {
	const said = tree.arrived;
	if (typeof said !== "object" || said === null) return { carries: [] };
	const { stood, carries } = said as Record<string, unknown>;
	return {
		...(typeof stood === "string" ? { stood } : {}),
		carries: Array.isArray(carries)
			? carries.filter((one) => typeof one === "string")
			: [],
	};
}

/**
 * Whether `tree`'s record says an arrival made the folder it names:
 * a carry's own record, or the work tool's of a tree it cut that an
 * arrival has made anew since ({@link holdArrived}).
 */
export function madeByArrival(
	tree: Pick<HeldTree, "providerId" | "arrived">,
): boolean {
	return tree.providerId === CARRIED || tree.arrived !== undefined;
}

/** What a tree's line says where it stood here before its arrival. */
const STOOD_ALREADY =
	"It stood here before this arrival and the work tool's records don't name this session on it, so a carry onward from here leaves it behind.";

/** Where an arrival's trees are written down, and for whom. */
export interface Holding {
	/** The folder of the work broker's records. */
	readonly records: string;
	readonly home: string;
	readonly session: string;
	/** The carry arriving ({@link carryOf}); nothing where its done file names none. */
	readonly carry?: string;
	/**
	 * The one memory this arrival reads and writes the records through
	 * ({@link arrivalMemory}); each asking makes its own without one.
	 */
	readonly memory?: ArrivalMemory;
}

/**
 * This machine's processes, but for when this one started, which goes
 * unsaid: the broker's memory then writes a tree down for the session
 * alone, naming no process.
 */
const NO_PROCESS: ProcessFacts = {
	...systemFacts,
	startedAt: async () => undefined,
};

/** Characters a record's file name doesn't take, as the broker's keys leave out. */
const UNSAFE_IN_KEY = /[^a-zA-Z0-9._-]+/g;

/**
 * The most of a tree's place a record's key spells out, from its end:
 * a record's file, its lock and the file it is staged in are each
 * named by the key, and a name on disk holds 255 bytes.
 */
const MOST_NAMED = 96;

/** How much of a path's print a key carries: none a done file could choose a twin of. */
const PRINT_LENGTH = 32;

/**
 * The key a tree at `path` with no record is filed under: the end of
 * its place under `home`, to be read by, with a print of the whole
 * path, which is what tells two places apart. So two places that
 * read alike once slashes go are still two records, a place however
 * long is filed under a name the disk takes, and none is a key the
 * broker makes for a tree of its own. A done file names the place,
 * and a fenced command can write one: the print is long enough that
 * none can be found whose key is another tree's, which would keep
 * that tree from ever being written down.
 */
function keyOf(path: string, home: string): string {
	const named = withinHome(path, home)
		.replace(/^~\//, "")
		.replace(UNSAFE_IN_KEY, "-")
		.slice(-MOST_NAMED);
	const print = createHash("sha256")
		.update(path)
		.digest("hex")
		.slice(0, PRINT_LENGTH);
	return `carried-${named}-${print}`;
}

/** A memory of the work tool's records, as an arrival reads and writes them. */
export type ArrivalMemory = ReturnType<typeof createTreeMemory>;

/**
 * A memory of the work tool's `records` for an arrival of `session`,
 * made once and handed to each asking of that arrival. A memory keeps
 * what each record's file held and opens only those that changed
 * since, so an arrival that made a fresh one for each tree, three
 * times over, opened every record on the machine each time: seconds
 * apiece where a desk holds thousands, in a hold its mover waits on.
 */
export function arrivalMemory(records: string, session: string): ArrivalMemory {
	return createTreeMemory(records, { sessions: () => [session] });
}

/** The memory `asking` was handed, or one of its own where it was handed none. */
export function memoryOf(asking: {
	readonly records: string;
	readonly session: string;
	readonly memory?: ArrivalMemory;
}): ArrivalMemory {
	return asking.memory ?? arrivalMemory(asking.records, asking.session);
}

/** The folder `path` leads to, or `path` where it can't be followed. */
export function followed(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// It is compared as written.
		return path;
	}
}

/**
 * Writes the tree at `path` down as held by the arriving session,
 * where the arrival `made` it. Answers nothing once it is written, or
 * where the records name the session on it already, however they
 * spell its folder; and otherwise why it wasn't written, never
 * throwing: a tree that arrived stays arrived, and its line says what
 * the missing record costs. A carry's record that names the session
 * is told of this arrival: the folder it made, and its carry. That
 * folder is `stood` where whoever made it says which it is, and what
 * stands at `path` by now where it doesn't. So is the work tool's own
 * record of a tree it cut, once an arrival has made the folder that
 * stands there: its session came back to the room that cut it, the
 * tree it left was put aside, and what stands there is an arrival's,
 * which a later return must be able to tell from the one it left.
 */
export async function holdArrived(
	holding: Holding,
	path: string,
	made: boolean,
	stood?: string,
): Promise<string | undefined> {
	const { home, session, carry } = holding;
	const standing = made ? (stood ?? standsAs(path)) : undefined;
	const arrived = (was: Arrived): Arrived => ({
		...(made
			? { stood: standing }
			: was.stood === undefined
				? {}
				: { stood: was.stood }),
		carries:
			carry === undefined || was.carries.includes(carry)
				? was.carries
				: [...was.carries, carry].slice(-MOST_CARRIES),
	});
	// What the record says as it is written, read under its lock.
	const how = {
		arrived: (was: unknown): Arrived => arrived(arrivedOf({ arrived: was })),
	};
	try {
		const memory = memoryOf(holding);
		const all = memory.recall();
		const real = followed(path);
		const named = all.filter(
			(tree) => tree.path === path || followed(tree.path) === real,
		);
		const own = named.filter((tree) => tree.sessions?.includes(session));
		if (own.length > 0) {
			const carried = own.find(madeByArrival) ?? (made ? own[0] : undefined);
			if (carried === undefined) return undefined;
			const was = arrivedOf(carried);
			const now = arrived(was);
			if (now.stood === was.stood && now.carries === was.carries) {
				return undefined;
			}
			try {
				await memory.rememberHeldByUs(carried, NO_PROCESS, how);
			} catch {
				// The record names the session all the same, so the tree is
				// held. A carry's own that doesn't say which folder stands
				// there keeps a later return from putting it aside; the work
				// tool's own, of a tree it cut, has that return judged by git
				// again. One that lacks this carry lets it, started again,
				// put the tree aside, kept whole.
			}
			return undefined;
		}
		if (!made) return STOOD_ALREADY;
		const [found] = named;
		const key = keyOf(path, home);
		const other =
			found === undefined
				? all.find((tree) => tree.identity.key === key)
				: undefined;
		if (other !== undefined) {
			return `The work tool's records hold another tree, ${checkoutSaid(other.path)}, under the name this one is filed under, ${checkoutSaid(key)}, so it wasn't written over and a carry onward from here leaves this tree behind.`;
		}
		const held: HeldTree = found ?? {
			identity: { key, shareable: false },
			path,
			providerId: CARRIED,
		};
		await memory.rememberHeldByUs(held, NO_PROCESS, how);
		return undefined;
	} catch (error) {
		return `The work tool's records couldn't be written to say this session holds it, so a carry onward from here leaves it behind: ${checkoutSaid(messageOf(error))}`;
	}
}

/**
 * Whether the records name `session` on the tree at a path by now,
 * however they spell its folder; never where they can't be read.
 */
export function namedOn(
	records: string,
	session: string,
): (path: string) => boolean {
	// One for every path asked of, so the records are opened once.
	const memory = arrivalMemory(records, session);
	return (path) => {
		try {
			const real = followed(path);
			return memory
				.recall()
				.some(
					(tree) =>
						(tree.path === path || followed(tree.path) === real) &&
						tree.sessions?.includes(session) === true,
				);
		} catch {
			// Records that can't be read name nobody, so the tree is told of.
			return false;
		}
	};
}

/** A line an arrival said, as far as it says a tree was left unwritten. */
interface Said {
	readonly kind: string;
	/** A tree's place. */
	readonly path?: string;
	/** Why the records weren't written to name the session on it. */
	readonly unheld?: string;
}

/** The most trees a steer names; the rest it counts. */
const MOST_TOLD = 5;

/** The most said of why one tree was left unwritten. */
const MOST_WHY_SAID = 600;

/**
 * Tells the arriving session, through its own steer inbox under `root`,
 * of each tree its arrival `said` the work tool's records don't name it
 * on, and why, as the machine's pi-carry rather than the person: a
 * carry onward leaves such a tree behind, and the lines that said so
 * went to streams that end with the arrival's hold. A place
 * and a why hold what a done file and the records wrote, so each is
 * held to one line and a bound, and the place is in quotes, as is
 * each name or error a why holds, by whoever wrote the why. A tree
 * `heldNow` says the records name the session on by now is left
 * out, as one another arrival of the same carry made and wrote down
 * since. What it says is so as it is said, and stops being so once
 * the work tool is asked to cut or take up such a tree in the
 * session's name, which files the record: so it ends on the call
 * that shows a tree the session holds by now. A carry skips a tree on
 * no branch whoever holds it, so the steer says a branch is needed
 * and that a push first loses nothing. Answers the steer's file name,
 * or nothing where every tree was written.
 */
export function tellUnheld(
	root: string,
	session: string,
	said: readonly Said[],
	heldNow: (path: string) => boolean = () => false,
): string | undefined {
	const left = said.flatMap(({ kind, path, unheld }) =>
		kind === "tree" &&
		path !== undefined &&
		unheld !== undefined &&
		!heldNow(path)
			? [`${checkoutSaid(path)}: ${cutMiddle(oneLine(unheld), MOST_WHY_SAID)}`]
			: [],
	);
	if (left.length === 0) return undefined;
	const more = left.length - MOST_TOLD;
	const rest =
		more > 0
			? ` And ${more} more, which its arrival's record in its quest's scratch names (arrivals/${session}.json).`
			: "";
	return giveSteer(root, sessionAddress(session), {
		text: `This session arrived on this machine with ${count(left.length, "tree")} the work tool's records don't name it on. A carry of it onward from here leaves each such tree behind, with what is committed in it since. ${left.slice(0, MOST_TOLD).join(" ")}${rest} No later arrival writes those records, so push what is committed in such a tree before this session is carried on. Whatever names this session on one since changes that: the \`work\` tool's \`trees\` action lists a tree this session holds with no «from an earlier session», and a carry onward takes such a tree that is on a branch. Pushing first loses nothing either way.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}
