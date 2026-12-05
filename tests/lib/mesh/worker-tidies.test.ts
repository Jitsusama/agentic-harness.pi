/**
 * What a node says it tidies of the mesh's folder: how its answer
 * reads, and when a worker's link asks it and tells the session.
 */

import { describe, expect, it } from "vitest";
import { tidiesIn } from "../../../lib/mesh/worker-tidies.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	type Answer,
	agreed,
	link,
	linked,
	message,
	type Node,
	node,
	presence,
	stamped,
	useStandInNode,
} from "../../support/worker-node.ts";

useStandInNode();

const ALL_THREE = '{"Ok":{"Tidies":{"kinds":["messages","markers","staged"]}}}';
const FROM_BEFORE = '{"Err":"not an ask of the worker socket: Tidies"}';

/** The node as agreed, answering each Tidies ask it hears in turn as `answers` say. */
const tidying = (...answers: string[]): Answer => {
	let nth = 0;
	return (asked, on) => {
		if (!("Tidies" in asked)) return agreed()(asked, on);
		nth += 1;
		return [answers[Math.min(nth, answers.length) - 1] ?? ALL_THREE];
	};
};

const isTidies = (said: unknown) =>
	typeof said === "object" && said !== null && "Tidies" in said;

const asks = (said: readonly unknown[]) => said.filter(isTidies).length;

/** A link that asks, its session and its node. */
async function asking(answer: Answer): Promise<{
	held: Node;
	session: ReturnType<typeof linked>;
}> {
	const held = await node(answer);
	const session = linked(
		undefined,
		undefined,
		undefined,
		undefined,
		undefined,
		true,
	);
	return { held, session };
}

describe("a node's answer to what it tidies", () => {
	it("names each kind it tidies, in the harness's own order", () => {
		expect(tidiesIn(ALL_THREE)).toEqual(["messages", "markers", "staged"]);
		expect(
			tidiesIn('{"Ok":{"Tidies":{"kinds":["staged","messages","staged"]}}}'),
		).toEqual(["messages", "staged"]);
	});

	it("passes over a kind this harness doesn't know", () => {
		expect(
			tidiesIn('{"Ok":{"Tidies":{"kinds":["markers","presences",7]}}}'),
		).toEqual(["markers"]);
	});

	it.each([
		["a node from before the ask", FROM_BEFORE],
		["another ask's Ok", '{"Ok":"Leased"}'],
		["an Ok that names no kinds", '{"Ok":{"Tidies":{}}}'],
		["kinds that are no list", '{"Ok":{"Tidies":{"kinds":"messages"}}}'],
		["a kind named outside the Ok", '{"Tidies":{"kinds":["messages"]}}'],
		["a refusal that names kinds", '{"Err":{"Tidies":{"kinds":["messages"]}}}'],
		["a line that doesn't read", '{"Ok":{"Tidies"'],
		["no record at all", '"messages"'],
	])("names none for %s", (_, line) => {
		expect(tidiesIn(line)).toEqual([]);
	});
});

describe("a worker's link asking what its node tidies", () => {
	it("asks once its presence is taken, never as a connection's first ask", async () => {
		const { held, session } = await asking(tidying());

		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);

		expect(session.tidies).toEqual([["messages", "markers", "staged"]]);
		const said = held.connections[0]?.said ?? [];
		expect(said.findIndex(isTidies), "after the presence").toBeGreaterThan(
			said.findIndex(
				(one) => typeof one === "object" && one !== null && "Presence" in one,
			),
		);
		expect(said.findIndex(isTidies), "not first").toBeGreaterThan(0);
	});

	it("asks once a connection, however often its presence is said", async () => {
		const { held, session } = await asking(tidying());
		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);

		link?.present({ ...presence(), groups: ["#harness"] });
		await until(
			"the second presence is said",
			() =>
				(held.connections[0]?.said ?? []).filter(
					(one) => typeof one === "object" && one !== null && "Presence" in one,
				).length === 2,
		);
		await quietFor(10);

		expect(asks(held.connections[0]?.said ?? [])).toBe(1);
	});

	it("tells of no kind for a node from before the ask", async () => {
		const { session } = await asking(tidying(FROM_BEFORE));

		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);

		expect(session.tidies).toEqual([[]]);
		expect(session.refused, "nothing to tell the session").toEqual([]);
	});

	it("doesn't ask where nothing wants to know", async () => {
		const held = await node(tidying());
		linked();

		link?.present(presence());
		await until("the watch opens", () => held.connections.length === 2);
		await quietFor(10);

		expect(held.connections.map((on) => asks(on.said))).toEqual([0, 0]);
	});

	it("tells of no kind once the connection drops, and asks the next one", async () => {
		const { held, session } = await asking(
			tidying(ALL_THREE, '{"Ok":{"Tidies":{"kinds":["messages"]}}}'),
		);
		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);

		held.connections[0]?.socket.destroy();
		await until("it is told again", () => session.tidies.length === 3);

		expect(session.tidies).toEqual([
			["messages", "markers", "staged"],
			[],
			["messages"],
		]);
	});

	it("tells of no kind once for a drop, though the next connection drops unanswered", async () => {
		// The second connection's ask is never answered.
		let nth = 0;
		const { held, session } = await asking((asked, on) => {
			if (!("Tidies" in asked)) return agreed()(asked, on);
			nth += 1;
			return nth === 2 ? [] : [ALL_THREE];
		});
		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);
		held.connections[0]?.socket.destroy();
		await until("the next is asked", () => nth === 2);

		const second = held.connections.find(
			(on) => asks(on.said) === 1 && on !== held.connections[0],
		);
		second?.socket.destroy();
		await until(
			"the third answers",
			() => nth === 3 && session.tidies.length >= 3,
		);

		expect(session.tidies).toEqual([
			["messages", "markers", "staged"],
			[],
			["messages", "markers", "staged"],
		]);
	});

	it("tells nothing at a drop when the node tidied nothing", async () => {
		const { held, session } = await asking(tidying(FROM_BEFORE, ALL_THREE));
		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);

		held.connections[0]?.socket.destroy();
		await until("it is told again", () => session.tidies.length === 2);

		expect(session.tidies).toEqual([[], ["messages", "markers", "staged"]]);
	});

	it("keeps its other answers in step with what it asked", async () => {
		const { session } = await asking(tidying());

		link?.present(presence());
		await until("it is told", () => session.tidies.length === 1);
		link?.relay(message(stamped(0, "W0RK3R"), "after the ask"));
		await until("the send is answered", () => session.went.length === 1);

		expect(session.went[0]?.[1], "taken, not read as the ask's answer").toBe(
			true,
		);
		expect(session.refused).toEqual([]);
	});
});
