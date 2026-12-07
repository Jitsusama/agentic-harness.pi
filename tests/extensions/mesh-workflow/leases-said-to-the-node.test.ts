/**
 * A room's session saying what it holds to its node through the
 * extension: at its start, and as a hold it sends becomes a lease. The
 * node takes the session's lease file away as its connection closes, as
 * mycelium's does wherever the file holds the list it last kept, so
 * what is said and what a start holds again never come from that file.
 */

import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LEASE_EVENT } from "../../../lib/mesh/lease.ts";
import { LEASES_KEPT } from "../../../lib/mesh/worker-leases.ts";
import {
	type Answer,
	agreed,
	dir,
	type Node,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import {
	fixture,
	noNode,
	ownBoard,
	peer,
	send,
	session,
	startSession,
} from "./support/mesh.ts";

useStandInNode();

function isLeases(
	said: unknown,
): said is { Leases: { leases: { kind?: string }[] } } {
	return typeof said === "object" && said !== null && "Leases" in said;
}

/**
 * Every list of leases the node was told, by the kind of each lease, on
 * its connections from `nth` on.
 */
const kinds = (held: Node, nth = 0) =>
	held.connections
		.slice(nth)
		.flatMap((on) =>
			on.said
				.filter(isLeases)
				.map((one) => one.Leases.leases.map((lease) => lease.kind)),
		);

const keeping: Answer = (asked, on) =>
	"Leases" in asked ? ['{"Ok":"Leased"}'] : agreed()(asked, on);

/** The session's own lease file, which its node writes and takes away too. */
const ownFile = () => join(fixture.paths.mesh, "leases", `${session}.json`);

/**
 * Close the node's side of every connection, taking the lease file with
 * them; answers how many there were, so what is said after can be told.
 */
function letGo(held: Node): number {
	const before = held.connections.length;
	for (const on of held.connections) on.socket.destroy();
	rmSync(ownFile(), { force: true });
	return before;
}

const room = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
});

/** A session on a room that holds one hold, once its node was told so. */
async function holding(branch: unknown[] = []) {
	const held = await node(keeping);
	peer("other-session", ["KP0L6A"], []);
	const started = await startSession(room(), {}, branch);
	await send(
		started.tools,
		"KP0L6A",
		"hold",
		"Hold your pushes while I reboot.",
	);
	await vi.waitFor(
		() => expect(kinds(held).at(-1), "the hold it sent").toEqual(["hold"]),
		// any time: the link says its leases a little over a second apart.
		{ timeout: 5_000 },
	);
	return { held, ...started };
}

describe("a session on a room", () => {
	it("tells its node what it holds as it starts, and again as it takes a hold", async () => {
		const held = await node(keeping);
		peer("other-session", ["KP0L6A"], []);
		const { tools } = await startSession(room());
		await vi.waitFor(() =>
			expect(kinds(held), "nothing held at its start").toEqual([[]]),
		);

		await send(tools, "KP0L6A", "hold", "Hold your pushes while I reboot.");

		await vi.waitFor(
			() => expect(kinds(held), "the hold it sent").toEqual([[], ["hold"]]),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
	});

	// Our own council: where the folder is the session's own account's,
	// as here, the list went to the node as held, a lease longer than
	// the node keeps one with it, and the node refuses such a list.
	it("says a lease longer than its node keeps one with its reason cut", async () => {
		const held = await node(keeping);
		const { emit } = await startSession(room());
		await vi.waitFor(() =>
			expect(kinds(held), "nothing held at its start").toEqual([[]]),
		);

		emit(LEASE_EVENT, {
			take: { subject: "a long build", why: "w".repeat(4300) },
		});

		await vi.waitFor(
			() =>
				expect(
					held.connections
						.flatMap((on) => on.said.filter(isLeases))
						.at(-1)
						?.Leases.leases.map((lease) => Reflect.get(lease, "why")),
				).toEqual([`${"w".repeat(120)}...`]),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
	});

	it("says what it holds again after a dropped connection took its file", async () => {
		const { held } = await holding();

		const before = letGo(held);

		await vi.waitFor(
			() =>
				expect(kinds(held, before), "the hold, not the file's nothing").toEqual(
					[["hold"]],
				),
			// any time: the link dials again a second after a drop.
			{ timeout: 5_000 },
		);
	}, 15_000);

	it("holds again at its next start what its node took away as it ended", async () => {
		const branch: unknown[] = [];
		const { held, fire, entries } = await holding(branch);
		await fire("session_shutdown", { reason: "reload" });
		// As pi keeps what an extension appends.
		for (const { type, data } of entries) {
			if (type === LEASES_KEPT) {
				branch.push({ type: "custom", customType: type, data });
			}
		}
		const before = letGo(held);

		// The runtime a reload loads, with a link of its own.
		await startSession(room(), {}, branch);

		expect(
			ownBoard().map((lease) => lease.kind),
			"written again, as it holds it",
		).toEqual(["hold"]);
		await vi.waitFor(
			() =>
				expect(kinds(held, before), "and said to its node").toEqual([["hold"]]),
			// any time: the link says its leases once its presence is taken.
			{ timeout: 5_000 },
		);
	}, 15_000);

	it("holds nothing again that it let go before it ended", async () => {
		await node(keeping);
		const branch: unknown[] = [
			{ type: "custom", customType: LEASES_KEPT, data: { leases: [] } },
		];

		await startSession(room(), {}, branch);

		expect(ownBoard()).toEqual([]);
		expect(existsSync(ownFile()), "no file is written for nothing").toBe(false);
	});
});

describe("a session with no node", () => {
	it("leaves nothing in its log of what it holds, and takes nothing from it", async () => {
		const branch: unknown[] = [
			{
				type: "custom",
				customType: LEASES_KEPT,
				data: {
					leases: [
						{
							kind: "hold",
							subject: "pushes",
							since: new Date(Date.now() - 1_000).toISOString(),
							until: new Date(Date.now() + 600_000).toISOString(),
						},
					],
				},
			},
		];
		peer("other-session", ["KP0L6A"], []);
		const { tools, fire, entries } = await startSession(noNode(), {}, branch);

		await send(tools, "KP0L6A", "hold", "Hold your pushes while I reboot.");
		const held = ownBoard().map((lease) => lease.subject);
		await fire("session_shutdown", {});

		expect(held, "the hold it sent, and none its log names").toHaveLength(1);
		expect(held).not.toContain("pushes");
		expect(entries.filter((one) => one.type === LEASES_KEPT)).toEqual([]);
	});
});
