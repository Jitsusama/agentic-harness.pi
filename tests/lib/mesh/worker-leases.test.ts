/**
 * A session's leases said to its node over the worker link: after each
 * presence that opens a connection and as they change, one ask at a
 * time, spaced, and what each of the node's answers comes to.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBoard, type Lease } from "../../../lib/mesh/lease.ts";
import {
	createLeaseSayer,
	heldAgain,
	keptIn,
	LEASES_KEPT,
	SAID_AGAIN_FIRST_MS,
	SAID_AGAIN_MOST,
	saidAsHeld,
} from "../../../lib/mesh/worker-leases.ts";
import { refusalText } from "../../../lib/mesh/worker-link.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	type Answer,
	agreed,
	dir,
	LEASES_AGAIN_MS,
	LEASES_SPACED_MS,
	link,
	linked,
	type Node,
	node,
	presence,
	useStandInNode,
} from "../../support/worker-node.ts";

useStandInNode();

const LEASED = '{"Ok":"Leased"}';
const PACED =
	'{"Err":"a connection\'s leases are kept at most 60 times a minute, so say them again in 1 s"}';
const FROM_BEFORE = '{"Err":"not an ask of the worker socket: Leases"}';
const NOT_KEPT =
	'{"Err":"the leases of sess-1 aren\'t kept: no space left on device"}';

/** A refusal that names no wait and is no older node's, in words of its own. */
const notKept = (why: string) =>
	`{"Err":"the leases of sess-1 aren't kept: ${why}"}`;

const lease = (subject: string): Lease => ({
	kind: "change",
	subject,
	since: "2026-12-05T10:00:00.000Z",
	until: "2026-12-05T11:00:00.000Z",
});

/** The node as agreed, answering each Leases ask in turn as `answers` say. */
const answering =
	(...answers: string[][]): Answer =>
	(asked, on) => {
		if (!("Leases" in asked)) return agreed()(asked, on);
		const nth = on.said.filter((one) => isLeases(one)).length - 1;
		return answers[Math.min(nth, answers.length - 1)] ?? [LEASED];
	};

function isLeases(said: unknown): said is { Leases: { leases: unknown[] } } {
	return typeof said === "object" && said !== null && "Leases" in said;
}

/** How many times the link said a presence to the node, on any connection. */
const presences = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.filter(
			(one) => typeof one === "object" && one !== null && "Presence" in one,
		),
	).length;

/** Every list of leases the link said to the node, on any connection. */
const lists = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.filter(isLeases).map((one) => one.Leases.leases),
	);

describe("a session's leases, said to its node", () => {
	it("are said once its presence is taken, an empty list too", async () => {
		const held = await node(answering());
		const session = linked(
			undefined,
			undefined,
			undefined,
			undefined,
			() => [],
		);

		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		expect(
			held.connections[0]?.said.map(isLeases),
			"on the presence's connection, after the presence",
		).toEqual([false, true]);
		expect(lists(held)).toEqual([[]]);
		expect(session.refused).toEqual([]);
	});

	it("are said again as they change, and not while the node has them", async () => {
		const held = await node(answering());
		let holds = [lease("a.ts")];
		linked(undefined, undefined, undefined, undefined, () => holds);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		link?.leasesChanged();
		link?.present({ ...presence(), busy: true });
		await quietFor(LEASES_SPACED_MS, 2);
		expect(lists(held), "the same list, and a later presence").toHaveLength(1);

		holds = [lease("a.ts"), lease("b.ts")];
		link?.leasesChanged();
		await until("the new list is said", () => lists(held).length === 2);

		expect(lists(held)).toEqual([[lease("a.ts")], holds]);
	});

	it("wait for the answer in flight, then are said as they then stand", async () => {
		const held = await node(answering([], [LEASED]));
		let holds = [lease("a.ts")];
		linked(undefined, undefined, undefined, undefined, () => holds);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		holds = [lease("b.ts")];
		link?.leasesChanged();
		holds = [lease("c.ts")];
		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);
		expect(lists(held), "one ask at a time").toHaveLength(1);

		held.connections[0]?.socket.write(`${LEASED}\n`);
		await until("the latest is said", () => lists(held).length === 2);
		await quietFor(LEASES_SPACED_MS, 2);

		expect(lists(held)).toEqual([[lease("a.ts")], [lease("c.ts")]]);
	});

	it("are said no closer together than the node's pace allows", async () => {
		const at: number[] = [];
		const held = await node((asked, on) => {
			if ("Leases" in asked) at.push(Date.now());
			return answering()(asked, on);
		});
		let holds = [lease("a.ts")];
		linked(undefined, undefined, undefined, undefined, () => holds);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		holds = [];
		link?.leasesChanged();
		await until("the change is said", () => lists(held).length === 2);

		// A timer may fire a millisecond early.
		expect((at[1] ?? 0) - (at[0] ?? 0)).toBeGreaterThanOrEqual(
			LEASES_SPACED_MS - 2,
		);
	});

	it("are said again after the wait a refusal names, and nothing is told", async () => {
		const held = await node(answering([PACED], [LEASED]));
		let holds = [lease("a.ts")];
		const session = linked(
			undefined,
			undefined,
			undefined,
			undefined,
			() => holds,
		);
		const from = Date.now();

		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);
		await quietFor(LEASES_SPACED_MS, 2);
		holds = [lease("b.ts")];
		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);
		expect(lists(held), "a change waits the wait out too").toHaveLength(1);

		await until("they are said again", () => lists(held).length === 2);

		expect(Date.now() - from, "after the second it named").toBeGreaterThan(900);
		expect(lists(held)).toEqual([[lease("a.ts")], [lease("b.ts")]]);
		expect(session.refused).toEqual([]);
	});

	it("are said no more to a node from before the ask, until the next connection", async () => {
		const held = await node(answering([FROM_BEFORE]));
		let holds = [lease("a.ts")];
		const session = linked(
			undefined,
			undefined,
			undefined,
			undefined,
			() => holds,
		);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		holds = [lease("b.ts")];
		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);
		expect(lists(held), "asked once on this connection").toHaveLength(1);
		expect(session.refused, "an older node is no fault to tell").toEqual([]);

		// The node may be a newer one by the time the link returns.
		held.connections[0]?.socket.destroy();
		await until("they are said on the next", () => lists(held).length === 2);
		expect(lists(held)[1]).toEqual([lease("b.ts")]);
	});

	// A seat started again and then idle was refused once (KP0L6A).
	it("are said again by themselves where the node refused them, after the presence", async () => {
		const held = await node(answering([NOT_KEPT], [LEASED]));
		const session = linked(undefined, undefined, undefined, undefined, () => [
			lease("a.ts"),
		]);

		link?.present(presence());
		await until("they are said again", () => lists(held).length === 2);
		await quietFor(LEASES_AGAIN_MS, 8);

		expect(lists(held), "a list the node keeps is said no more").toEqual([
			[lease("a.ts")],
			[lease("a.ts")],
		]);
		expect(presences(held), "the presence went again before the list").toBe(2);
		expect(session.refused, "what a later try mended is never told").toEqual(
			[],
		);
	});

	it("tell a refusal once every try is spent, in the node's last words, and say that list no more", async () => {
		const held = await node(
			answering(
				[notKept("one")],
				[notKept("two")],
				[notKept("three")],
				[notKept("four")],
				[LEASED],
				[notKept("five")],
			),
		);
		let holds = [lease("a.ts")];
		const session = linked(
			undefined,
			undefined,
			undefined,
			undefined,
			() => holds,
		);
		link?.present(presence());
		await until("the refusal is told", () => session.refused.length === 1);
		await quietFor(LEASES_AGAIN_MS, 16);
		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);

		expect(lists(held), "said once, and three times again").toHaveLength(
			SAID_AGAIN_MOST + 1,
		);
		expect(session.refused).toEqual([
			{ what: "leases", why: "the leases of sess-1 aren't kept: four" },
		]);
		expect(refusalText({ what: "leases", why: "no space" })).toBe(
			"The node refused to keep this session's leases, so only this session's own file says what it holds: no space",
		);

		holds = [];
		link?.leasesChanged();
		await until(
			"another list is said",
			() => lists(held).length === SAID_AGAIN_MOST + 2,
		);

		holds = [lease("b.ts")];
		link?.leasesChanged();
		await until(
			"a refusal after the node kept one is told anew",
			() => session.refused.length === 2,
		);
	});

	it("are tried afresh on the next connection, whose node may be another", async () => {
		const held = await node(answering([NOT_KEPT]));
		const session = linked(undefined, undefined, undefined, undefined, () => [
			lease("a.ts"),
		]);
		link?.present(presence());
		await until("the refusal is told", () => session.refused.length === 1);

		held.connections[0]?.socket.destroy();
		await until(
			"every try is spent on the next too",
			() => lists(held).length === 2 * (SAID_AGAIN_MOST + 1),
		);

		// The node's other connections, the watch's among them, hear none.
		const saidOnEach = held.connections
			.map((on) => on.said.filter(isLeases).length)
			.filter((said) => said > 0);
		expect(saidOnEach).toEqual([SAID_AGAIN_MOST + 1, SAID_AGAIN_MOST + 1]);
	});

	it("are not said before the session knows what it holds", async () => {
		const held = await node(answering());
		let holds: Lease[] | undefined;
		linked(undefined, undefined, undefined, undefined, () => holds);
		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);
		await quietFor(LEASES_SPACED_MS, 2);
		expect(lists(held)).toEqual([]);

		holds = [lease("a.ts")];
		link?.leasesChanged();
		await until("the leases are said", () => lists(held).length === 1);
	});

	it("are said again on each connection, since the node lets them go with the presence", async () => {
		const held = await node(answering());
		linked(undefined, undefined, undefined, undefined, () => [lease("a.ts")]);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		held.connections[0]?.socket.destroy();
		await until("they are said again", () => lists(held).length === 2);

		expect(lists(held)).toEqual([[lease("a.ts")], [lease("a.ts")]]);
	});

	it("are said again when the connection drops with the ask unanswered", async () => {
		const held = await node(answering([], [LEASED]));
		linked(undefined, undefined, undefined, undefined, () => [lease("a.ts")]);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		held.connections[0]?.socket.destroy();
		await until("they are said again", () => lists(held).length === 2);
	});

	it("are not said while the node refuses the presence", async () => {
		const held = await node((asked, on) =>
			"Presence" in asked ? ['{"Err":"no"}'] : answering()(asked, on),
		);
		const session = linked(undefined, undefined, undefined, undefined, () => [
			lease("a.ts"),
		]);
		link?.present(presence());
		await until("the refusal is told", () => session.refused.length === 1);

		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);

		expect(lists(held), "it holds no presence to keep them by").toEqual([]);
	});

	it("are not said on a link that has closed", async () => {
		const held = await node(answering());
		let holds = [lease("a.ts")];
		linked(undefined, undefined, undefined, undefined, () => holds);
		link?.present(presence());
		await until("the leases are said", () => lists(held).length === 1);

		holds = [];
		link?.close();
		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);

		expect(lists(held)).toHaveLength(1);
	});
});

describe("the board of a session whose node keeps its leases", () => {
	it("tells of each hold of the session's own, and of no other's", () => {
		const told: string[] = [];
		const board = saidAsHeld(
			createBoard(join(dir, "leases")),
			() => "sess-1",
			() => told.push("changed"),
		);

		board.hold({ session: "sess-2", leases: [lease("a.ts")] });
		expect(told, "another session's, as a carry writes").toEqual([]);
		board.hold({ session: "sess-1", leases: [lease("b.ts")] });
		board.hold({ session: "sess-1", leases: [] });

		expect(told).toEqual(["changed", "changed"]);
		expect(board.of("sess-2")?.leases, "and holds as the board does").toEqual([
			lease("a.ts"),
		]);
	});
});

describe("the sayer of a session's leases", () => {
	afterEach(() => vi.useRealTimers());

	/** A sayer whose asks are kept, holding what `holds` says. */
	function saying(holds: () => readonly unknown[]) {
		const asked: (readonly unknown[])[] = [];
		const refused: string[] = [];
		let presents = 0;
		const sayer = createLeaseSayer({
			leases: holds,
			ask: (leases) => {
				asked.push(leases);
				return true;
			},
			present: () => {
				presents += 1;
			},
			refused: (why) => refused.push(why),
			spacedMs: 0,
		});
		return { sayer, asked, refused, presents: () => presents };
	}

	/** The node refusing the list in flight, in words of its own. */
	const no = (why: string) => ({ ok: false as const, why: `not kept: ${why}` });

	/** The wait before the try after a list's `nth` refusal. */
	const waitAfter = (nth: number) => SAID_AGAIN_FIRST_MS * 2 ** (nth - 1);

	// The round on #2885: where the node keeps the folder the session
	// writes no file, so one from before the ask kept its leases nowhere.
	it("says its node takes no leases once it answers as one from before the ask, until the connection is gone", () => {
		const untaken = vi.fn();
		const sayer = createLeaseSayer({
			leases: () => [lease("a.ts")],
			ask: () => true,
			present: () => {},
			refused: () => {},
			untaken,
			spacedMs: 0,
		});
		sayer.opened();
		expect(sayer.takes(), "until it says otherwise").toBe(true);

		sayer.answered({
			ok: false,
			why: "not an ask of the worker socket: Leases",
		});

		expect(sayer.takes(), "one from before the ask").toBe(false);
		expect(untaken).toHaveBeenCalledTimes(1);
		sayer.dropped();
		expect(sayer.takes(), "the next may be another").toBe(true);
	});

	it("has the presence said again two seconds after a refusal, and the list follows it", () => {
		vi.useFakeTimers();
		const { sayer, asked, refused, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();

		sayer.answered(no("one"));
		vi.advanceTimersByTime(1999);
		const before = presents();
		vi.advanceTimersByTime(1);
		sayer.present();

		expect(before, "not before its wait").toBe(0);
		expect(presents()).toBe(1);
		expect(asked).toEqual([[lease("a.ts")], [lease("a.ts")]]);
		expect(refused, "nothing is told while a try is left").toEqual([]);
	});

	// A wide run on a loaded room, 5 December: a case of this suite sat
	// at its limit once, where it takes half a second. A timer set late
	// in a busy turn of the loop fires a millisecond before the clock
	// reaches what it was set for, and the list's turn was judged by the
	// clock, which is the one way found for that case to wait for good.
	it("says the list once its wait's timer fires, though the clock has not caught up with it", () => {
		// The timers alone are stood in for, so the clock stays where it was
		// when the wait began: the timer fires with its time not yet come.
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const { sayer, asked, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));

		vi.advanceTimersByTime(waitAfter(1));
		sayer.present();
		// One wait is one try: a presence taken again adds none, nor does
		// one taken once that try is refused, before its own wait ends.
		sayer.present();
		sayer.answered(no("two"));
		sayer.present();

		expect(presents()).toBe(1);
		expect(asked).toEqual([[lease("a.ts")], [lease("a.ts")]]);
	});

	it("passes over a presence the node takes sooner, so a busy session keeps its tries", () => {
		vi.useFakeTimers();
		const { sayer, asked } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));

		vi.advanceTimersByTime(waitAfter(1) - 1);
		sayer.present();
		sayer.present();
		const sooner = asked.length;
		vi.advanceTimersByTime(1);
		sayer.present();

		expect(sooner).toBe(1);
		expect(asked).toHaveLength(2);
	});

	it("waits twice as long after each refusal, and tells the last once the third try is refused", () => {
		vi.useFakeTimers();
		const { sayer, asked, refused, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();

		const early: number[] = [];
		for (let nth = 1; nth <= SAID_AGAIN_MOST; nth++) {
			sayer.answered(no(`try ${nth}`));
			vi.advanceTimersByTime(waitAfter(nth) - 1);
			early.push(presents());
			vi.advanceTimersByTime(1);
			sayer.present();
		}
		sayer.answered(no("the last"));
		vi.advanceTimersByTime(60_000);
		sayer.present();

		expect(early, "each wait is twice the one before").toEqual([0, 1, 2]);
		expect(presents()).toBe(SAID_AGAIN_MOST);
		expect(asked).toHaveLength(SAID_AGAIN_MOST + 1);
		expect(refused).toEqual(["not kept: the last"]);
	});

	it("tells nothing of a list the node keeps on a later try, and tries no more", () => {
		vi.useFakeTimers();
		const { sayer, asked, refused, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));
		vi.advanceTimersByTime(waitAfter(1));
		sayer.present();

		sayer.answered({ ok: true });
		vi.advanceTimersByTime(60_000);
		sayer.present();

		expect(refused).toEqual([]);
		expect(presents()).toBe(1);
		expect(asked).toHaveLength(2);
	});

	it("spends one try on presences the node takes before it answers the list said again", () => {
		vi.useFakeTimers();
		const { sayer, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));
		vi.advanceTimersByTime(waitAfter(1));

		sayer.present();
		sayer.present();
		sayer.answered(no("two"));
		vi.advanceTimersByTime(waitAfter(2) - 1);
		const before = presents();
		vi.advanceTimersByTime(1);

		expect(before).toBe(1);
		expect(presents(), "its second wait, not its third").toBe(2);
	});

	it("counts afresh for a list that changed since the node refused one", () => {
		vi.useFakeTimers();
		let holds = [lease("a.ts")];
		const { sayer, asked, presents } = saying(() => holds);
		sayer.opened();
		sayer.answered(no("one"));
		vi.advanceTimersByTime(waitAfter(1));
		sayer.present();
		sayer.answered(no("two"));

		holds = [lease("b.ts")];
		sayer.changed();
		sayer.answered(no("three"));
		vi.advanceTimersByTime(waitAfter(1) - 1);
		const before = presents();
		vi.advanceTimersByTime(1);
		const first = presents();
		vi.advanceTimersByTime(waitAfter(2));

		expect(asked.at(-1)).toEqual([lease("b.ts")]);
		expect(before).toBe(1);
		expect(first, "the new list's first wait").toBe(2);
		expect(presents(), "the old list's wait is dropped").toBe(2);
	});

	it("counts afresh on the next connection, and asks for no presence on a dropped one", () => {
		vi.useFakeTimers();
		const { sayer, asked, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));
		vi.advanceTimersByTime(waitAfter(1));
		sayer.present();
		sayer.answered(no("two"));

		sayer.dropped();
		vi.advanceTimersByTime(60_000);
		const dropped = presents();
		sayer.opened();
		sayer.answered(no("three"));
		vi.advanceTimersByTime(waitAfter(1));

		expect(dropped).toBe(1);
		expect(asked).toHaveLength(3);
		expect(presents(), "its first wait again").toBe(2);
	});

	it("asks for no presence once it is closed", () => {
		vi.useFakeTimers();
		const { sayer, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));

		sayer.close();
		vi.advanceTimersByTime(60_000);

		expect(presents()).toBe(0);
	});

	it("waits out a pace the node names for a list said again, within the one try", () => {
		vi.useFakeTimers();
		const { sayer, asked, refused, presents } = saying(() => [lease("a.ts")]);
		sayer.opened();
		sayer.answered(no("one"));
		vi.advanceTimersByTime(waitAfter(1));
		sayer.present();

		sayer.answered({
			ok: false,
			why: "a connection's leases are kept at most 60 times a minute, so say them again in 1 s",
		});
		vi.advanceTimersByTime(999);
		const paced = asked.length;
		vi.advanceTimersByTime(1);
		sayer.answered(no("two"));
		vi.advanceTimersByTime(waitAfter(2));

		expect(paced).toBe(2);
		expect(asked).toHaveLength(3);
		expect(presents(), "its second wait followed").toBe(2);
		expect(refused).toEqual([]);
	});

	it("says nothing more once it is closed, though its connection stands", () => {
		let holds = [lease("a.ts")];
		const { sayer, asked } = saying(() => holds);
		sayer.opened();
		sayer.answered({ ok: true });

		sayer.close();
		holds = [];
		sayer.changed();

		expect(asked).toEqual([[lease("a.ts")]]);
	});

	it("takes no wait from a refusal that only quotes the node's words of one", () => {
		vi.useFakeTimers();
		const { sayer, asked, presents } = saying(() => [lease("a.ts")]);
		const why =
			"the leases of sess-1 aren't kept: one says: say them again in 5 s";
		sayer.opened();

		sayer.answered({ ok: false, why });
		vi.advanceTimersByTime(5000);

		expect(asked, "not said again by the clock it quotes").toHaveLength(1);
		expect(presents(), "tried again as the refusal it is").toBe(1);
	});

	it("waits a minute at most, whatever wait a refusal names", () => {
		vi.useFakeTimers();
		const { sayer, asked } = saying(() => [lease("a.ts")]);
		sayer.opened();

		sayer.answered({
			ok: false,
			why: "a connection's leases are kept at most 60 times a minute, so say them again in 86400 s",
		});
		vi.advanceTimersByTime(59_999);
		const before = asked.length;
		vi.advanceTimersByTime(1);

		expect(before, "not before the minute").toBe(1);
		expect(asked, "said again once it is up").toHaveLength(2);
	});
});

describe("what a session's log says it held as its runtime ended", () => {
	const kept = (leases: unknown) => ({
		type: "custom",
		customType: LEASES_KEPT,
		data: { leases },
	});

	it("is its newest entry's leases, those that read", () => {
		const entries = [
			kept([lease("old.ts")]),
			{ type: "custom", customType: "mesh-quiet", data: { on: true } },
			kept([lease("a.ts"), { kind: "wait" }, "nonsense"]),
			{ type: "message" },
		];

		const held = keptIn(entries, "sess-1");

		expect(held).toEqual([lease("a.ts")]);
	});

	it("is nothing where no entry says, or its newest doesn't read", () => {
		expect(keptIn([{ type: "message" }], "sess-1")).toBeUndefined();
		expect(
			keptIn([kept([lease("a.ts")]), kept("nonsense")], "sess-1"),
			"an older entry is not what it last held",
		).toBeUndefined();
	});

	/** A wait, which a start keeps where a run's change is let go. */
	const wait = (subject: string): Lease => ({
		kind: "wait",
		subject,
		since: new Date(Date.now() - 1_000).toISOString(),
		until: new Date(Date.now() + 600_000).toISOString(),
	});

	it("is held again by a session whose file the node took away, and written again", () => {
		const board = createBoard(join(dir, "leases"));

		const own = heldAgain(board, "sess-1", [wait("the person")]);

		expect(own.leases.map((one) => one.subject)).toEqual(["the person"]);
		expect(
			board.of("sess-1")?.leases.map((one) => one.subject),
			"the file the node took away",
		).toEqual(["the person"]);
	});

	it("gives way to the file where it still stands", () => {
		const board = createBoard(join(dir, "leases"));
		board.hold({ session: "sess-1", leases: [wait("a build")] });

		const own = heldAgain(board, "sess-1", [wait("the person")]);

		expect(own.leases.map((one) => one.subject)).toEqual(["a build"]);
	});

	it("is nothing where its log says nothing, and no file is written", () => {
		const board = createBoard(join(dir, "leases"));
		board.hold({ session: "sess-2", leases: [wait("a build")] });

		const own = heldAgain(board, "sess-1", undefined);

		expect(own.leases).toEqual([]);
		expect(board.of("sess-1"), "no file for nothing").toBeUndefined();
		expect(board.of("sess-2")?.leases, "another's stands").toHaveLength(1);
	});
});
