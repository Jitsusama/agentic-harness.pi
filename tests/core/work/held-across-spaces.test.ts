/**
 * A tree held by a process in another pid namespace: a fence and a
 * cloud room's seat each count their own pids, so the pid its record
 * names is somebody else's in a reader's table, and a reader that took
 * the table's word would free a tree a live session works in.
 */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import { MACHINES_OWN } from "../../../lib/internal/process/pid-namespace.ts";
import type { TickFacts } from "../../../lib/internal/process-ticks.ts";

const SEAT_A = "pid:[4026533008]";
const SEAT_B = "pid:[4026533999]";
const B_STARTED = 1_760_000_000_000;
const A_STARTED = B_STARTED + 3_600_000;
const BOOT = B_STARTED - 86_400_000;

/** A seat's pi, which wears the same pid in every seat, started `at`. */
function seat(space: string, at: number): TickFacts {
	return {
		alive: () => true,
		startedAt: async () => at,
		pidSpace: () => space,
	};
}

/** What the machine's own namespace sees: that pid is a stranger's. */
function above(...below: { startedAt: number; pidSpace: string }[]): TickFacts {
	return {
		alive: () => true,
		startedAt: async () => BOOT,
		pidSpace: () => MACHINES_OWN,
		nested: async () => ({
			began: Date.now(),
			whole: true,
			processes: below.map((one) => ({
				pid: process.pid,
				startTicks: 1,
				...one,
			})),
		}),
	};
}

let root: string;
let path: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "held-across-"));
	path = join(root, "tree");
	mkdirSync(path);
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Seat B takes the tree up, and the memory every reader shares. */
async function heldBySeatB(): Promise<ReturnType<typeof createTreeMemory>> {
	const memory = createTreeMemory(join(root, "records"));
	const tree: HeldTree = {
		path,
		identity: { key: "shared", shareable: true },
		providerId: "git",
	};
	await memory.rememberHeldByUs(tree, seat(SEAT_B, B_STARTED));
	return memory;
}

const holder = { pid: process.pid, startedAt: B_STARTED, pidSpace: SEAT_B };

it("a seat beside the holder's still counts it as holding the tree", async () => {
	const memory = await heldBySeatB();

	expect(
		await memory.otherHolders(path, seat(SEAT_A, A_STARTED)),
		"seat A's own pi wears the holder's pid with another start, which says nothing of seat B's",
	).toEqual([holder]);
});

it("the machine's own namespace finds the holder among the processes below it", async () => {
	const memory = await heldBySeatB();

	expect(
		await memory.otherHolders(
			path,
			above({ startedAt: B_STARTED, pidSpace: SEAT_B }),
		),
	).toEqual([holder]);
});

it("the machine's own namespace says the holder ended once no process below is it", async () => {
	const memory = await heldBySeatB();

	expect(
		await memory.otherHolders(
			path,
			above({ startedAt: A_STARTED, pidSpace: SEAT_A }),
		),
	).toEqual([]);
});

it("the machine's own namespace says so though its own table wears that pid at that start", async () => {
	const memory = await heldBySeatB();
	const wearsIt: TickFacts = {
		...above({ startedAt: A_STARTED, pidSpace: SEAT_A }),
		startedAt: async () => B_STARTED,
	};

	expect(
		await memory.otherHolders(path, wearsIt),
		"a pid counted in seat B's namespace is not asked of the machine's own table",
	).toEqual([]);
});

it("the holder's record keeps its start in ticks and its boot", async () => {
	const memory = createTreeMemory(join(root, "records"));
	const ticked: TickFacts = {
		...seat(SEAT_B, B_STARTED),
		startTicks: async () => 4242,
		bootId: () => "boot-b",
	};
	await memory.rememberHeldByUs(
		{ path, identity: { key: "shared", shareable: true }, providerId: "git" },
		ticked,
	);

	expect(
		await memory.otherHolders(path, seat(SEAT_A, A_STARTED)),
		"a start in milliseconds moves with the boot clock, and ticks don't",
	).toEqual([{ ...holder, bootId: "boot-b", startTicks: 4242 }]);
});

it("two seats started in the same second are two holders", async () => {
	const memory = await heldBySeatB();

	expect(
		await memory.otherHolders(path, seat(SEAT_A, B_STARTED + 500)),
		"a room starts its seats together, each pid 2 at that second, and one is not the other",
	).toEqual([holder]);
});

/** A pi of a harness from before namespaces were kept, started `at`. */
function beforeSpaces(at: number): TickFacts {
	return { alive: () => true, startedAt: async () => at };
}

/** That pi takes the tree up, its record naming no namespace. */
async function heldBeforeSpaces(): Promise<
	ReturnType<typeof createTreeMemory>
> {
	const memory = createTreeMemory(join(root, "records"));
	await memory.rememberHeldByUs(
		{ path, identity: { key: "shared", shareable: true }, providerId: "git" },
		beforeSpaces(B_STARTED),
	);
	return memory;
}

/**
 * The trees `facts` reads as held, and those held with no holder seen
 * running: `untold` where that is only for a record that names no
 * namespace, `unseen` where it is for another reason.
 */
async function heldTo(
	memory: ReturnType<typeof createTreeMemory>,
	facts: TickFacts,
): Promise<{ held: string[]; untold: string[]; unseen: string[] }> {
	const untold: string[] = [];
	const unseen: string[] = [];
	const held = await memory.heldNow(facts, (tree, spaceless) =>
		(spaceless ? untold : unseen).push(tree.path),
	);
	return { held: held.map((tree) => tree.path), untold, unseen };
}

it("a seat can't end a holder whose record names no namespace, and says so", async () => {
	const memory = await heldBeforeSpaces();

	expect(
		await heldTo(memory, seat(SEAT_A, A_STARTED)),
		"the holder may be another seat's pi, which this seat's table and /proc never show",
	).toEqual({ held: [path], untold: [path], unseen: [] });
	// A session's own ask is not what frees a tree unasked: refused the
	// worktree of every holder an older harness filed, a seat could
	// take up none of them, so there such a holder reads as before.
	expect(
		await memory.otherHolders(path, seat(SEAT_A, A_STARTED)),
		"who a session asking for the tree is told works in it",
	).toEqual([]);
});

it("the machine's first namespace finds such a holder below it, on its word", async () => {
	const memory = await heldBeforeSpaces();

	expect(
		await heldTo(memory, above({ startedAt: B_STARTED, pidSpace: SEAT_B })),
	).toEqual({ held: [path], untold: [], unseen: [] });
});

it("the machine's first namespace ends such a holder once no process below is it", async () => {
	const memory = await heldBeforeSpaces();

	expect(
		await heldTo(memory, above({ startedAt: A_STARTED, pidSpace: SEAT_A })),
	).toEqual({ held: [], untold: [], unseen: [] });
});

it("a reader that reads no namespace ends such a holder as before", async () => {
	const memory = await heldBeforeSpaces();

	expect(await heldTo(memory, beforeSpaces(A_STARTED))).toEqual({
		held: [],
		untold: [],
		unseen: [],
	});
});

// A Linux machine that hides a process's own namespace lists the
// processes below it all the same, so its reader may be a seat beside
// the holder's: only a reader with none to list is sure it has none.
it("a reader that lists namespaces and can't read its own can't end such a holder", async () => {
	const memory = await heldBeforeSpaces();
	const unread: TickFacts = {
		...beforeSpaces(A_STARTED),
		nested: async () => ({ began: Date.now(), whole: true, processes: [] }),
	};

	expect(await heldTo(memory, unread)).toEqual({
		held: [path],
		untold: [path],
		unseen: [],
	});
});

/** A seat's pi that reads which boot it runs in. */
const booted: TickFacts = {
	...seat(SEAT_A, A_STARTED),
	bootId: () => "this-boot",
};
const NO_SPACE = { pid: process.pid, startedAt: B_STARTED };
const ENDED_LAST_BOOT = { pid: 77, startedAt: 1, bootId: "the-boot-before" };
const IN_SEAT_B = { pid: 78, startedAt: B_STARTED, pidSpace: SEAT_B };
const RUNS_HERE = {
	pid: process.pid,
	startedAt: A_STARTED,
	pidSpace: SEAT_A,
};

/** A shared snapshot's record naming `owners`, as each wrote itself. */
function sharedBy(
	...owners: { pid: number; startedAt: number }[]
): ReturnType<typeof createTreeMemory> {
	const memory = createTreeMemory(join(root, "records"));
	memory.remember({
		path,
		identity: { key: "shared", shareable: true },
		providerId: "git",
		owners,
	});
	return memory;
}

it("a tree is held on no word where its only other holders ended", async () => {
	expect(await heldTo(sharedBy(NO_SPACE, ENDED_LAST_BOOT), booted)).toEqual({
		held: [path],
		untold: [path],
		unseen: [],
	});
});

it("a tree another seat's record holds too is unseen, not held on no word", async () => {
	expect(await heldTo(sharedBy(NO_SPACE, IN_SEAT_B), booted)).toEqual({
		held: [path],
		untold: [],
		unseen: [path],
	});
});

it("a tree a session seen running holds too is neither", async () => {
	expect(await heldTo(sharedBy(NO_SPACE, RUNS_HERE), booted)).toEqual({
		held: [path],
		untold: [],
		unseen: [],
	});
});

// The judgement made under the record's lock just before a take, the
// only one a reclaim makes: it never lists the held first.
it("a seat takes no tree under its lock whose holder's record names no namespace", async () => {
	const memory = await heldBeforeSpaces();
	let asked = false;

	const taken = await memory.whileUnheld(
		path,
		async () => {
			asked = true;
			return true;
		},
		seat(SEAT_A, A_STARTED),
	);

	expect(asked, "the take never ran").toBe(false);
	expect(taken).toBe(undefined);
});

it("the machine's first namespace takes it under its lock once no process below is that holder", async () => {
	const memory = await heldBeforeSpaces();

	const taken = await memory.whileUnheld(
		path,
		async () => true,
		above({ startedAt: A_STARTED, pidSpace: SEAT_A }),
	);

	expect(taken?.path).toBe(path);
});
