/**
 * A session's leases said to its node over the worker link: after each
 * presence that opens a connection and as they change, one ask at a
 * time, spaced, and what each of the node's answers comes to.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createBoard, type Lease } from "../../../lib/mesh/lease.ts";
import { leasesToSay, saidAsHeld } from "../../../lib/mesh/worker-leases.ts";
import { refusalText } from "../../../lib/mesh/worker-link.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	type Answer,
	agreed,
	dir,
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

	it("tell a refusal once, and say that list no more", async () => {
		const held = await node(answering([NOT_KEPT], [LEASED], [NOT_KEPT]));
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

		link?.leasesChanged();
		await quietFor(LEASES_SPACED_MS, 2);
		expect(lists(held), "the list it refused").toHaveLength(1);
		expect(session.refused).toEqual([
			{
				what: "leases",
				why: "the leases of sess-1 aren't kept: no space left on device",
			},
		]);
		expect(refusalText({ what: "leases", why: "no space" })).toBe(
			"The node refused to keep this session's leases, so only this session's own file says what it holds: no space",
		);

		holds = [];
		link?.leasesChanged();
		await until("another list is said", () => lists(held).length === 2);

		holds = [lease("b.ts")];
		link?.leasesChanged();
		await until(
			"a refusal after the node kept one is told anew",
			() => session.refused.length === 2,
		);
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

	it("says what the session holds, and nothing for a hand or an unknown session", () => {
		const board = createBoard(join(dir, "leases"));
		board.hold({ session: "sess-1", leases: [lease("a.ts")] });
		board.hold({
			session: "hand-1",
			leases: [lease("b.ts")],
			handOf: "W0RK3R",
		});

		expect(leasesToSay(board, "sess-1")).toEqual([lease("a.ts")]);
		expect(leasesToSay(board, "sess-3"), "one that holds nothing").toEqual([]);
		expect(leasesToSay(board, "hand-1")).toBeUndefined();
		expect(leasesToSay(board, undefined)).toBeUndefined();
	});
});
