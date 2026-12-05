/**
 * A room's session saying what it holds to its node through the
 * extension: at its start, and as a hold it sends becomes a lease.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	type Answer,
	agreed,
	dir,
	type Node,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { noNode, peer, send, startSession } from "./support/mesh.ts";

useStandInNode();

function isLeases(
	said: unknown,
): said is { Leases: { leases: { kind?: string }[] } } {
	return typeof said === "object" && said !== null && "Leases" in said;
}

/** Every list of leases the node was told, by the kind of each lease. */
const kinds = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said
			.filter(isLeases)
			.map((one) => one.Leases.leases.map((lease) => lease.kind)),
	);

const keeping: Answer = (asked, on) =>
	"Leases" in asked ? ['{"Ok":"Leased"}'] : agreed()(asked, on);

describe("a session on a room", () => {
	it("tells its node what it holds as it starts, and again as it takes a hold", async () => {
		const held = await node(keeping);
		peer("other-session", ["KP0L6A"], []);
		const { tools } = await startSession({
			...noNode(),
			MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
		});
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
});
