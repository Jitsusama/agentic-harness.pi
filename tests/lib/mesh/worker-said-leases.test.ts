/**
 * What a worker session says to a node that keeps the lease folder:
 * its own leases and its hands', as far as the node's bounds reach.
 */

import { describe, expect, it } from "vitest";
import type { Holding, Lease } from "../../../lib/mesh/lease.ts";
import { saidWithHands } from "../../../lib/mesh/worker-held-leases.ts";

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

/** The bytes the mark of `HAND` adds to a lease as it is said. */
const MARK = Buffer.byteLength(`,"hand":"${HAND}"`);

/** A lease the node counts as `bytes` long, its line's end with it. */
function sized(
	subject: string,
	bytes: number,
	over: Partial<Lease> = {},
): Lease {
	const bare = Buffer.byteLength(
		JSON.stringify(lease(subject, { ...over, why: "" })),
	);
	return lease(subject, { ...over, why: "w".repeat(bytes - 1 - bare) });
}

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

	it("says no more than the node keeps of one connection: what outlives a run of its own before a hand's, whenever that ends", () => {
		const own = Array.from({ length: 250 }, (_, n) => lease(`own-${n}`));
		const many = Array.from({ length: 20 }, (_, n) =>
			lease(`hand-${n}`, { until: "2026-12-05T13:00:00.000Z" }),
		);

		const said = saidWithHands(own, [hand(HAND, ...many)], NOW) ?? [];

		expect(said).toHaveLength(256);
		expect(said.slice(0, 250)).toEqual(own);
		expect(said.at(-1)).toEqual({ ...many[5], hand: HAND });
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

	// Our own council: an end can read as a time and hold half a
	// character all the same, in a note between brackets.
	it("says no half of a character in an end that still reads as a time", () => {
		const half = lease("build", { until: "5 Dec 2026 12:30:00 GMT (\ud83d)" });

		expect(saidWithHands([half], [], NOW)).toEqual([
			{ ...half, until: "5 Dec 2026 12:30:00 GMT (\ufffd)" },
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
		const ten = Array.from({ length: 10 }, (_, n) => sized(`big-${n}`, 4096));
		const theirs = Array.from({ length: 10 }, (_, n) =>
			sized(`big-${n}`, 4096 - MARK),
		);

		expect(saidWithHands(ten, [hand(HAND, ...theirs)], NOW)).toEqual([
			...ten,
			...theirs.slice(0, 6).map((one) => ({ ...one, hand: HAND })),
		]);
	});

	// Our own council: a hand's leases are whatever its folder holds
	// under the session's name, and every lane of a room writes that
	// folder, so what is laid there takes a share of the list and no
	// more, and the session's own changes and answers keep the rest.
	it("keeps a hand's leases that outlive a run ahead of its own run's to a quarter of the bytes, and no further", () => {
		const theirs = Array.from({ length: 16 }, (_, n) =>
			sized(`theirs-${10 + n}`, 4096 - MARK),
		);
		const changes = Array.from({ length: 5 }, (_, n) =>
			lease(`file-${n}`, { kind: "change" }),
		);

		const said = saidWithHands(changes, [hand(HAND, ...theirs)], NOW) ?? [];

		expect(said.slice(0, 5)).toEqual(changes);
		expect(said.slice(5)).toEqual(
			theirs.slice(0, 15).map((one) => ({ ...one, hand: HAND })),
		);
	});

	it("keeps a hand's leases that outlive a run ahead of its own run's to a quarter of the count, and no further", () => {
		const theirs = Array.from({ length: 300 }, (_, n) => lease(`theirs-${n}`));
		const changes = Array.from({ length: 250 }, (_, n) =>
			lease(`file-${n}`, { kind: "change" }),
		);

		const said = saidWithHands(changes, [hand(HAND, ...theirs)], NOW) ?? [];

		expect(said.filter((one) => one.hand === undefined)).toEqual(
			changes.slice(0, 192),
		);
		expect(said.filter((one) => one.hand !== undefined)).toHaveLength(64);
	});

	it("counts a hand's share beside what outlives a run of the session's own, not within it", () => {
		const held = Array.from({ length: 100 }, (_, n) => lease(`held-${n}`));
		const theirs = Array.from({ length: 300 }, (_, n) => lease(`theirs-${n}`));
		const changes = Array.from({ length: 250 }, (_, n) =>
			lease(`file-${n}`, { kind: "change" }),
		);

		const said =
			saidWithHands([...held, ...changes], [hand(HAND, ...theirs)], NOW) ?? [];

		expect(said.slice(0, 192)).toEqual([...held, ...changes.slice(0, 92)]);
		expect(said.filter((one) => one.hand !== undefined)).toHaveLength(64);
	});

	it("counts the hand a lease is marked with against the length the node keeps", () => {
		const bare = sized("qemu", 4096);
		const marked = sized("qemu", 4096 - MARK);

		expect(saidWithHands([], [hand(HAND, bare, marked)], NOW)).toEqual([
			{ ...bare, why: `${"w".repeat(120)}...`, hand: HAND },
			{ ...marked, hand: HAND },
		]);
	});

	it("keeps its own run's leases before a hand's, whenever those end", () => {
		const changes = Array.from({ length: 256 }, (_, n) =>
			lease(`file-${n}`, { kind: "change" }),
		);
		const later = lease("theirs", {
			kind: "change",
			until: "2026-12-05T13:00:00.000Z",
		});

		expect(saidWithHands(changes, [hand(HAND, later)], NOW)).toEqual(changes);
	});

	it("counts no lapsed lease against what the node keeps, whatever its worth", () => {
		const old = Array.from({ length: 300 }, (_, n) => lapsed(`old-${n}`));
		const edit = lease("file", { kind: "change" });

		expect(saidWithHands([...old, edit], [hand(HAND, ...old)], NOW)).toEqual([
			edit,
		]);
	});

	it("keeps what outlives a run before a run's leases under the bound of bytes too", () => {
		// Each as long as the node keeps one, so none fits in what the
		// rest leave over: sixteen fill the list to the byte.
		const held = sized("held", 4096, { since: "2026-12-05T09:00:00.000Z" });
		const changes = Array.from({ length: 20 }, (_, n) =>
			sized(`big-${10 + n}`, 4096, { kind: "change" }),
		);
		const qemu = sized("qemu", 4096 - MARK);

		expect(saidWithHands([...changes, held], [hand(HAND, qemu)], NOW)).toEqual([
			...changes.slice(0, 14),
			held,
			{ ...qemu, hand: HAND },
		]);
	});
});
