/**
 * A room's session leaving its presence file to its node, through the
 * extension: each presence is said on the worker socket, and nothing is
 * written in the presence folder where another account keeps it, as the
 * node keeps its store on a room.
 */

import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { presenceFileName } from "../../../lib/mesh/presence.ts";
import {
	agreed,
	dir,
	type Node,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { fixture, noNode, session, startSession } from "./support/mesh.ts";

useStandInNode();

afterEach(() => {
	vi.restoreAllMocks();
});

const room = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
});

/** A presence as the node is said one. */
type Said = { Presence?: { presence?: { session?: string; ended?: string } } };

/** Each presence of this session the node was said, in order. */
const presences = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.flatMap((said) => {
			const presence = (said as Said).Presence?.presence;
			return presence?.session === session ? [presence] : [];
		}),
	);

/** A session started on a room, once its node has been said its presence. */
async function startedOnARoom() {
	const folder = join(fixture.paths.mesh, "presence");
	// The node's store stands before any session starts on a room.
	mkdirSync(folder, { recursive: true });
	const held = await node(agreed());
	const { fire } = await startSession(room());
	await vi.waitFor(() =>
		expect(presences(held), "the node is said its presence").not.toEqual([]),
	);
	return { folder, held, fire };
}

describe("a session on a room, saying its presence to the node", () => {
	it("writes nothing in the presence folder another account keeps", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);

		const { folder } = await startedOnARoom();

		expect(readdirSync(folder), "the node's write is the only one").toEqual([]);
	});

	// The round on #2883: the fixture ends the session after this file
	// has put the account back, so its end ran in a folder of its own.
	it("says its end to the node and still writes nothing there", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
		const { folder, held, fire } = await startedOnARoom();

		await fire("session_shutdown");

		await vi.waitFor(() =>
			expect(
				presences(held).at(-1)?.ended,
				"the last presence said is its end",
			).toBeTypeOf("string"),
		);
		expect(readdirSync(folder), "nothing written or removed").toEqual([]);
	});

	it("writes its presence file where the folder is its own account's", async () => {
		const { folder } = await startedOnARoom();

		expect(readdirSync(folder)).toContain(presenceFileName(session));
	});
});
