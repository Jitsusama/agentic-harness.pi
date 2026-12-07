/**
 * A worker session's leases where a node may keep the lease folder: held
 * in memory there and never written, with its hands' leases kept beside
 * the folder and said inside the session's own list.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	carryLeases,
	createBoard,
	type Holding,
	type Lease,
} from "../../../lib/mesh/lease.ts";
import {
	HAND_LEASES,
	handBoard,
	handsApart,
	isHandFileOf,
	leasesLeftToNode,
	saidWithHands,
	watchHands,
} from "../../../lib/mesh/worker-held-leases.ts";

let root: string;
let folder: string;
let handsFolder: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "worker-held-leases-"));
	folder = join(root, "leases");
	handsFolder = join(root, HAND_LEASES);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const NOW = Date.parse("2026-12-05T12:00:00.000Z");

/** A lease that stands at `NOW`, an hour long. */
function lease(subject: string, over: Partial<Lease> = {}): Lease {
	return {
		kind: "heavy",
		subject,
		since: "2026-12-05T11:30:00.000Z",
		until: "2026-12-05T12:30:00.000Z",
		...over,
	};
}

/** A lease that lapsed before `NOW`. */
const lapsed = (subject: string): Lease =>
	lease(subject, { until: "2026-12-05T11:45:00.000Z" });

const HAND = "sess-1.hand.run-1.lens";

/** The hand's file, as a board names it. */
const HAND_FILE = "sess-1_hand_run-1_lens.json";

/** The session's board in a folder kept as `nodeKeeps` says, as `sess-1`. */
function kept(nodeKeeps: () => boolean) {
	const hands = createBoard(handsFolder);
	const board = leasesLeftToNode(createBoard(folder), {
		nodeKeeps,
		hands,
		own: () => "sess-1",
	});
	return { board, hands };
}

/** The file the node writes of a session's leases. */
function nodeWrites(holding: Holding): void {
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, `${holding.session}.json`),
		JSON.stringify(holding),
	);
}

/** What a folder holds, its staging folder among it; nothing where there is none. */
const inFolder = (dir: string): string[] =>
	existsSync(dir) ? readdirSync(dir).sort() : [];

describe("a worker's leases in a folder of its own", () => {
	it("writes each holding, and takes its file away when it holds nothing", () => {
		const { board } = kept(() => false);

		board.hold({ session: "sess-1", leases: [lease("build")] });
		board.settle();
		expect(inFolder(folder)).toContain("sess-1.json");
		expect(board.of("sess-1")?.leases).toEqual([lease("build")]);

		board.hold({ session: "sess-1", leases: [] });
		board.settle();
		expect(inFolder(folder)).not.toContain("sess-1.json");
	});

	it("lists a hand's holding once, from the folder it wrote it in", () => {
		const { board, hands } = kept(() => false);
		createBoard(folder).hold({
			session: HAND,
			handOf: "sess-1",
			leases: [lease("qemu")],
		});
		hands.hold({ session: "stray", handOf: "sess-1", leases: [lease("x")] });
		hands.settle();

		expect(board.all().map((one) => one.session)).toEqual([HAND]);
	});
});

describe("a worker's leases in a folder the node keeps", () => {
	it("holds what it takes and writes nothing in the folder", () => {
		const { board } = kept(() => true);

		board.hold({ session: "sess-1", leases: [lease("build")] });
		board.settle();

		expect(inFolder(folder), "neither a file nor a staging folder").toEqual([]);
		expect(board.of("sess-1")?.leases).toEqual([lease("build")]);
		expect(board.all()).toEqual([
			{ session: "sess-1", leases: [lease("build")] },
		]);
	});

	it("reads its own as it holds it, whatever the node's file says", () => {
		const { board } = kept(() => true);
		nodeWrites({ session: "sess-1", leases: [lease("old")] });

		board.hold({ session: "sess-1", leases: [lease("new")] });

		expect(board.of("sess-1")?.leases).toEqual([lease("new")]);
		expect(board.all()).toEqual([
			{ session: "sess-1", leases: [lease("new")] },
		]);
	});

	it("reads a holding it let go as none, though the node's file still stands", () => {
		const { board } = kept(() => true);
		nodeWrites({ session: "sess-1", leases: [lease("build")] });
		nodeWrites({ session: "sess-0", leases: [lease("qemu")] });

		board.hold({ session: "sess-1", leases: [] });
		board.hold({ session: "sess-0", leases: [] });

		expect(board.of("sess-1")).toBeUndefined();
		expect(board.of("sess-0")).toBeUndefined();
		expect(board.all()).toEqual([]);
		expect(inFolder(folder), "the node's to remove").toEqual([
			"sess-0.json",
			"sess-1.json",
		]);
	});

	it("reads another session again once the node removed and wrote its file", () => {
		const { board } = kept(() => true);
		nodeWrites({ session: "sess-0", leases: [lease("qemu")] });
		board.hold({ session: "sess-0", leases: [] });
		rmSync(join(folder, "sess-0.json"));
		expect(board.all()).toEqual([]);

		nodeWrites({ session: "sess-0", leases: [lease("qemu")] });

		expect(board.of("sess-0")?.leases).toEqual([lease("qemu")]);
	});

	// The round on #2885: two readers pair a hand's session with the
	// session it works for, which a hand's own file always gave.
	it("reads another session's file with its hands' leases apart, each the hand's own holding", () => {
		const { board } = kept(() => true);
		const theirs = [lease("build"), lease("qemu", { hand: "sess-2.hand.r.a" })];
		nodeWrites({ session: "sess-2", leases: theirs });

		expect(board.of("sess-2")?.leases).toEqual([lease("build")]);
		expect(board.all()).toEqual([
			{ session: "sess-2", leases: [lease("build")] },
			{ session: "sess-2.hand.r.a", handOf: "sess-2", leases: [lease("qemu")] },
		]);
	});

	// The round on #2885: a log rolled over carries its leases on, and
	// took up what the session before it had said for a hand.
	it("carries on none of the leases the session before it said for a hand", () => {
		const { board } = kept(() => true);
		nodeWrites({
			session: "sess-0",
			leases: [lease("build"), lease("qemu", { hand: "sess-0.hand.r.a" })],
		});

		carryLeases(board, "sess-0", "sess-1");

		expect(board.of("sess-1")?.leases).toEqual([lease("build")]);
	});

	it("reads no holding kept beside the folder for a session that is no hand of its own", () => {
		const { board, hands } = kept(() => true);
		hands.hold({ session: "sess-0", leases: [lease("forged")] });
		hands.hold({
			session: "sess-2.hand.r.a",
			handOf: "sess-2",
			leases: [lease("x")],
		});
		hands.settle();

		expect(board.of("sess-0")).toBeUndefined();
		expect(board.of("sess-2.hand.r.a")).toBeUndefined();
	});

	it("leaves what it said for a hand out of its own, read from the node's file", () => {
		const { board } = kept(() => true);
		nodeWrites({
			session: "sess-1",
			leases: [lease("build"), lease("qemu", { hand: HAND })],
		});

		expect(board.of("sess-1")?.leases).toEqual([lease("build")]);
		expect(board.all()).toEqual([
			{ session: "sess-1", leases: [lease("build")] },
		]);
	});

	it("reads its own as none where the node's file holds only its hands'", () => {
		const { board } = kept(() => true);
		nodeWrites({ session: "sess-1", leases: [lease("qemu", { hand: HAND })] });

		expect(board.of("sess-1")).toBeUndefined();
		expect(board.all()).toEqual([]);
	});

	it("lists its own hands' holdings from where they keep them, and no other session's", () => {
		const { board, hands } = kept(() => true);
		const own = { session: HAND, handOf: "sess-1", leases: [lease("qemu")] };
		hands.hold(own);
		hands.hold({
			session: "sess-2.hand.r.a",
			handOf: "sess-2",
			leases: [lease("x")],
		});
		hands.settle();

		expect(board.all()).toEqual([own]);
		expect(board.of(HAND)).toEqual(own);
	});

	it("expires its hands' lapsed files and leaves the node's folder alone", () => {
		const { board, hands } = kept(() => true);
		nodeWrites({ session: "sess-9", leases: [lapsed("old")] });
		hands.hold({ session: HAND, handOf: "sess-1", leases: [lapsed("old")] });
		hands.settle();
		const old = new Date(NOW - 3_600_000);
		utimesSync(join(folder, "sess-9.json"), old, old);

		expect(inFolder(handsFolder), "kept until it lapses").toContain(HAND_FILE);

		board.expire(NOW);

		expect(inFolder(folder)).toEqual(["sess-9.json"]);
		expect(inFolder(handsFolder)).not.toContain(HAND_FILE);
	});

	// The round on #2885: a node from before it took leases keeps no
	// list, and the session's leases were then written nowhere.
	it("writes what it only held once the node turns out to keep none", () => {
		let nodes = true;
		const { board } = kept(() => nodes);
		board.hold({ session: "sess-1", leases: [lease("held")] });
		board.hold({ session: "sess-0", leases: [] });
		board.writeHeld();
		board.settle();
		expect(inFolder(folder), "nothing while the node keeps it").toEqual([]);

		nodes = false;
		board.writeHeld();
		board.settle();

		expect(createBoard(folder).of("sess-1")?.leases).toEqual([lease("held")]);
	});

	it.each([
		["of", (board: ReturnType<typeof kept>["board"]) => board.of("sess-9")],
		["all", (board: ReturnType<typeof kept>["board"]) => board.all()],
		["expire", (board: ReturnType<typeof kept>["board"]) => board.expire(NOW)],
	])(
		"writes what it only held at the next %s once the folder is written",
		(_what, read) => {
			let nodes = true;
			const { board } = kept(() => nodes);
			board.hold({ session: "sess-1", leases: [lease("held")] });

			nodes = false;
			read(board);
			board.settle();

			expect(createBoard(folder).of("sess-1")?.leases).toEqual([lease("held")]);
		},
	);

	it("writes the folder again once it is the session's own", () => {
		let nodes = true;
		const { board } = kept(() => nodes);
		board.hold({ session: "sess-1", leases: [lease("held")] });

		nodes = false;
		board.hold({ session: "sess-1", leases: [lease("written")] });
		board.settle();

		expect(inFolder(folder)).toContain("sess-1.json");
		expect(board.of("sess-1")?.leases).toEqual([lease("written")]);

		nodes = true;
		expect(
			board.of("sess-1")?.leases,
			"what it held before is forgotten",
		).toEqual([lease("written")]);
	});
});

describe("a session's file, read apart", () => {
	it("is the holding itself where it said nothing for a hand", () => {
		const whole = { session: "sess-1", leases: [lease("build")] };

		expect(handsApart(whole)).toEqual([whole]);
	});

	it("is each hand's holding alone where the session holds nothing of its own", () => {
		const apart = handsApart({
			session: "sess-1",
			leases: [
				lease("a", { hand: "sess-1.hand.r.a" }),
				lease("b", { hand: "sess-1.hand.r.b" }),
				lease("c", { hand: "sess-1.hand.r.a" }),
			],
		});

		expect(apart).toEqual([
			{
				session: "sess-1.hand.r.a",
				handOf: "sess-1",
				leases: [lease("a"), lease("c")],
			},
			{ session: "sess-1.hand.r.b", handOf: "sess-1", leases: [lease("b")] },
		]);
	});
});

describe("what a session says where the node keeps the folder", () => {
	const hand = (session: string, ...leases: Lease[]): Holding => ({
		session,
		handOf: "sess-1",
		leases,
	});

	it("says nothing before its own leases are known", () => {
		expect(saidWithHands(undefined, [hand(HAND, lease("qemu"))], NOW)).toBe(
			undefined,
		);
	});

	it("says its own, then each hand's marked with the hand it is of, in the hands' order", () => {
		const said = saidWithHands(
			[lease("build")],
			[
				hand("sess-1.hand.r.b", lease("qemu")),
				hand("sess-1.hand.r.a", lease("vm")),
			],
			NOW,
		);

		expect(said).toEqual([
			lease("build"),
			lease("vm", { hand: "sess-1.hand.r.a" }),
			lease("qemu", { hand: "sess-1.hand.r.b" }),
		]);
	});

	it("leaves a hand's lapsed lease unsaid", () => {
		expect(
			saidWithHands([], [hand(HAND, lapsed("old"), lease("qemu"))], NOW),
		).toEqual([lease("qemu", { hand: HAND })]);
	});

	it("says no more than the node keeps of one connection, its own never cut", () => {
		const own = Array.from({ length: 250 }, (_, n) => lease(`own-${n}`));
		const many = Array.from({ length: 20 }, (_, n) => lease(`hand-${n}`));

		const said = saidWithHands(own, [hand(HAND, ...many)], NOW) ?? [];

		expect(said).toHaveLength(256);
		expect(said.slice(0, 250)).toEqual(own);
		expect(said.at(-1)).toEqual(lease("hand-5", { hand: HAND }));
	});

	// The node refuses a whole list for one lease in it that is too
	// long, so every lease of the session went unkept for one of them.
	it("says its own lease that is longer than the node keeps one with its reason cut", () => {
		const long = lease("background j7: ./say.sh", { why: "w".repeat(4300) });

		const said = saidWithHands([long, lease("build")], [], NOW) ?? [];

		expect(said).toEqual([
			{ ...long, why: `${"w".repeat(120)}...` },
			lease("build"),
		]);
	});

	it.each([
		{ reason: "its reason cut", over: { why: "a reason" } },
		{ reason: "no reason to cut", over: {} },
	])(
		"leaves its own lease out where it is too long with $reason, and says the rest",
		({ over }) => {
			const long = lease("s".repeat(4300), over);

			expect(saidWithHands([long, lease("build")], [], NOW)).toEqual([
				lease("build"),
			]);
		},
	);

	it("says its own lease of just the length the node keeps as it is", () => {
		const bare = Buffer.byteLength(JSON.stringify(lease("fits", { why: "" })));
		const fits = lease("fits", { why: "w".repeat(4096 - 1 - bare) });
		const over = lease("fits", { why: "w".repeat(4096 - bare) });

		expect(saidWithHands([fits], [], NOW)).toEqual([fits]);
		expect(saidWithHands([over], [], NOW)).toEqual([
			{ ...over, why: `${"w".repeat(120)}...` },
		]);
	});

	it("counts a lease by its bytes, not its characters", () => {
		const wide = lease("wide", { why: "é".repeat(2100) });

		expect(saidWithHands([wide], [], NOW)).toEqual([
			{ ...wide, why: `${"é".repeat(120)}...` },
		]);
	});

	it("holds the bound to the byte for a lease with its reason cut, too", () => {
		const why = "w".repeat(200);
		const cut = `${"w".repeat(120)}...`;
		const bare = Buffer.byteLength(JSON.stringify(lease("", { why: cut })));
		const fits = lease("s".repeat(4096 - 1 - bare), { why });
		const over = lease("s".repeat(4096 - bare), { why });

		expect(saidWithHands([fits, over], [], NOW)).toEqual([
			{ ...fits, why: cut },
		]);
	});

	// Our own council: the node can't read half a character, written
	// as an escape no Rust string holds, and then keeps nothing.
	it("says no half of a character, whatever wrote the lease", () => {
		const half = lease("cut here \ud83d", { why: "\ude00 and here" });

		expect(saidWithHands([half], [], NOW)).toEqual([
			{ ...half, subject: "cut here \ufffd", why: "\ufffd and here" },
		]);
	});

	it("says no half of a character in a hand's lease either", () => {
		const half = lease("cut here \ud83d");

		expect(saidWithHands([], [hand(HAND, half)], NOW)).toEqual([
			{ ...half, subject: "cut here \ufffd", hand: HAND },
		]);
	});

	it("leaves its own lapsed lease unsaid", () => {
		expect(saidWithHands([lapsed("old"), lease("build")], [], NOW)).toEqual([
			lease("build"),
		]);
	});

	// A run's changes go when the run ends, so one long run of edits
	// reached the list's bounds, and the node refuses a whole list.
	it("says no more of its own than the node keeps of one connection: what outlives a run first, then the newest", () => {
		const changes = Array.from({ length: 300 }, (_, n) =>
			lease(`file-${n}`, {
				kind: "change",
				since: new Date(NOW - (300 - n) * 1000).toISOString(),
			}),
		);
		const hold = lease("a hold", { kind: "hold" });

		const said = saidWithHands(
			[...changes, hold],
			[hand(HAND, lease("qemu"))],
			NOW,
		);

		// A hand's heavy work outlives the run too, and is kept before
		// the session's own changes.
		expect(said).toEqual([
			...changes.slice(46),
			hold,
			lease("qemu", { hand: HAND }),
		]);
	});

	it("says no more bytes of its own than the node keeps of one list", () => {
		const big = (n: number) =>
			lease(`big-${n}`, { kind: "change", why: "w".repeat(3900) });
		const own = [
			...Array.from({ length: 20 }, (_, n) => big(n)),
			lease("held"),
		];

		const said = saidWithHands(own, [], NOW) ?? [];

		expect(said.length, "some, not all").toBeGreaterThan(10);
		expect(said.length).toBeLessThan(21);
		expect(said.at(-1)).toEqual(lease("held"));
		expect(Buffer.byteLength(JSON.stringify(said))).toBeLessThanOrEqual(65_536);
	});

	it("says a hand's lease longer than the node keeps one with its reason cut, or leaves it out", () => {
		const long = lease("long", { why: "w".repeat(4096) });
		const longer = lease("s".repeat(4300), { why: "a reason" });

		expect(
			saidWithHands([], [hand(HAND, long, longer, lease("short"))], NOW),
		).toEqual([
			{ ...long, why: `${"w".repeat(120)}...`, hand: HAND },
			lease("short", { hand: HAND }),
		]);
	});

	it("stops adding a hand's leases where the whole list would pass the node's bound", () => {
		const big = (n: number) => lease(`big-${n}`, { why: "w".repeat(3900) });
		const many = Array.from({ length: 20 }, (_, n) => big(n));

		const said = saidWithHands([], [hand(HAND, ...many)], NOW) ?? [];

		expect(said.length, "some, not all").toBeGreaterThan(10);
		expect(said.length).toBeLessThan(20);
		expect(Buffer.byteLength(JSON.stringify(said))).toBeLessThanOrEqual(65_536);
	});

	// Our own council: a lease's start is said as it was written, and
	// one hand's file with half a character there cost the whole list.
	it("says no half of a character in a lease's start or in the hand it is of", () => {
		const half = lease("build", { since: "2026-12-05T11:30:00.000Z\ud83d" });
		const cut = { ...half, since: "2026-12-05T11:30:00.000Z\ufffd" };

		expect(
			saidWithHands(
				[half, lease("vm", { hand: "h\ud83d" })],
				[hand("sess-1.hand.\ud83d", half)],
				NOW,
			),
		).toEqual([
			cut,
			lease("vm", { hand: "h\ufffd" }),
			{ ...cut, hand: "sess-1.hand.\ufffd" },
		]);
	});

	it("leaves a lease unsaid whose end reads as no time", () => {
		expect(
			saidWithHands([lease("build", { until: "soon\ud83d" })], [], NOW),
		).toEqual([]);
	});

	it("says a whole character outside the first plane as it is", () => {
		const whole = lease("build \u{1f600}", { why: "\u{1f600}" });

		expect(saidWithHands([whole], [hand(HAND, whole)], NOW)).toEqual([
			whole,
			{ ...whole, hand: HAND },
		]);
	});

	// Our own council: renewing a lease moves its end and never its
	// start, so by its start the file a run edits longest went first.
	it("keeps of a run's leases those that end last, whenever they began", () => {
		const changes = Array.from({ length: 257 }, (_, n) =>
			lease(`file-${n}`, {
				kind: "change",
				since: new Date(NOW - (300 - n) * 1000).toISOString(),
				...(n === 0 ? { until: "2026-12-05T13:00:00.000Z" } : {}),
			}),
		);

		expect(saidWithHands(changes, [], NOW)).toEqual([
			changes[0],
			...changes.slice(2),
		]);
	});

	// The node counts each lease as it writes it, and no bracket or
	// comma between them.
	it("fills the list to the byte the node keeps of one", () => {
		const bare = Buffer.byteLength(
			JSON.stringify(lease("big-10", { kind: "change", why: "" })),
		);
		const big = (n: number) =>
			lease(`big-${10 + n}`, {
				kind: "change",
				why: "w".repeat(4096 - 1 - bare),
			});
		const sixteen = Array.from({ length: 16 }, (_, n) => big(n));

		expect(saidWithHands(sixteen, [], NOW)).toEqual(sixteen);
		expect(saidWithHands([...sixteen, big(16)], [], NOW)).toHaveLength(16);
	});

	it("holds its own and its hands' leases to one bound of bytes", () => {
		const big = (n: number) => lease(`big-${n}`, { why: "w".repeat(3900) });
		const ten = Array.from({ length: 10 }, (_, n) => big(n));

		const said = saidWithHands(ten, [hand(HAND, ...ten)], NOW) ?? [];

		expect(said.slice(0, 10)).toEqual(ten);
		expect(said.length, "some of the hand's, not all").toBeGreaterThan(12);
		expect(said.length).toBeLessThan(20);
	});

	it("counts no lapsed lease against what the node keeps", () => {
		const old = Array.from({ length: 300 }, (_, n) => lapsed(`old-${n}`));

		expect(
			saidWithHands([...old, lease("build")], [hand(HAND, ...old)], NOW),
		).toEqual([lease("build")]);
	});

	it("keeps what outlives a run before a run's leases under the bound of bytes too", () => {
		const big = (n: number) =>
			lease(`big-${n}`, { kind: "change", why: "w".repeat(3900) });
		const held = lease("held", { since: "2026-12-05T09:00:00.000Z" });
		const own = [held, ...Array.from({ length: 20 }, (_, n) => big(n))];

		const said = saidWithHands(own, [hand(HAND, lease("qemu"))], NOW) ?? [];

		expect(said[0]).toEqual(held);
		expect(said.at(-1)).toEqual(lease("qemu", { hand: HAND }));
		expect(said.length).toBeLessThan(22);
	});
});

describe("a hand's board", () => {
	const own = { session: HAND, handOf: "sess-1", leases: [lease("qemu")] };

	/** The hand's board in a folder kept as `nodeKeeps` says. */
	const hands = (nodeKeeps: () => boolean) =>
		handBoard(createBoard(folder), createBoard(handsFolder), HAND, nodeKeeps);

	it("keeps its own holding beside the node's folder, where its session reads it", () => {
		const board = hands(() => true);

		board.hold(own);
		board.settle();

		expect(inFolder(folder), "nothing in the node's folder").toEqual([]);
		expect(createBoard(handsFolder).of(HAND)).toEqual(own);
		expect(board.of(HAND)).toEqual(own);
		expect(board.all()).toEqual([own]);
	});

	it("reads everyone else's from the node's files", () => {
		const board = hands(() => true);
		nodeWrites({ session: "sess-2", leases: [lease("build")] });

		expect(board.of("sess-2")?.leases).toEqual([lease("build")]);
		expect(board.all().map((one) => one.session)).toEqual(["sess-2"]);
	});

	it("reads its session's file with the hands' leases apart, and its own once, as it keeps it", () => {
		const board = hands(() => true);
		board.hold(own);
		nodeWrites({
			session: "sess-1",
			leases: [
				lease("build"),
				lease("stale", { hand: HAND }),
				lease("x", { hand: "sess-1.hand.run-1.other" }),
			],
		});

		expect(board.all()).toEqual([
			{ session: "sess-1", leases: [lease("build")] },
			{
				session: "sess-1.hand.run-1.other",
				handOf: "sess-1",
				leases: [lease("x")],
			},
			own,
		]);
	});

	it("reads the folder's files as they are where it is its account's own", () => {
		const board = hands(() => false);
		const marked = {
			session: "sess-2",
			leases: [lease("x", { hand: "sess-2.hand.r.a" })],
		};
		nodeWrites(marked);

		expect(board.all()).toEqual([marked]);
	});

	it("reads nothing kept beside the folder where the leases folder is its account's own", () => {
		const board = hands(() => false);
		createBoard(handsFolder).hold({ ...own, leases: [lease("left")] });

		expect(board.of(HAND)).toBeUndefined();
		expect(board.all()).toEqual([]);
	});

	it("writes its holding in the leases folder where that is its account's own", () => {
		const board = hands(() => false);

		board.hold(own);
		board.settle();

		expect(inFolder(folder)).toContain(HAND_FILE);
		expect(inFolder(handsFolder)).toEqual([]);
		expect(board.all()).toEqual([own]);
	});
});

describe("watching the hands' folder", () => {
	it("tells of a hand's holding as it is written, and nothing once stopped", async () => {
		const changed = vi.fn();
		const stop = watchHands(handsFolder, changed);
		const hands = createBoard(handsFolder);

		hands.hold({ session: HAND, handOf: "sess-1", leases: [lease("qemu")] });
		hands.settle();
		await vi.waitFor(() => expect(changed).toHaveBeenCalled());

		stop();
		changed.mockClear();
		hands.hold({ session: HAND, handOf: "sess-1", leases: [] });
		hands.settle();
		// Nothing happens for a stopped watch to wait on: one still running
		// tells within this, as the first write above was told.
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(changed).not.toHaveBeenCalled();
	});

	// The round on #2885: the folder is the room's, and every session
	// read it whole at each change of anybody's hand.
	it("tells nothing of another session's hand, and of every file while its own session is unknown", async () => {
		const changed = vi.fn();
		const any = vi.fn();
		const stop = watchHands(handsFolder, changed, () => "sess-1");
		const stopAny = watchHands(handsFolder, any);
		const hands = createBoard(handsFolder);

		hands.hold({
			session: "sess-2.hand.r.a",
			handOf: "sess-2",
			leases: [lease("x")],
		});
		hands.settle();
		await vi.waitFor(() => expect(any).toHaveBeenCalled());
		expect(changed, "another session's to say").not.toHaveBeenCalled();

		hands.hold({ session: HAND, handOf: "sess-1", leases: [lease("qemu")] });
		hands.settle();
		await vi.waitFor(() => expect(changed).toHaveBeenCalled());
		stop();
		stopAny();
	});

	it("knows a hand's file by its session's name, as a board writes it", () => {
		expect(isHandFileOf(HAND_FILE, "sess-1"), "its hand's").toBe(true);
		expect(isHandFileOf("sess-1.json", "sess-1"), "its own").toBe(false);
		expect(isHandFileOf(HAND_FILE, "sess-10"), "another's").toBe(false);
		expect(
			isHandFileOf("sess-10_hand_run-1_lens.json", "sess-1"),
			"one whose name only starts as its own",
		).toBe(false);
	});

	it("makes the folder it watches", () => {
		watchHands(handsFolder, () => {})();

		expect(existsSync(handsFolder), "made").toBe(true);
	});
});
