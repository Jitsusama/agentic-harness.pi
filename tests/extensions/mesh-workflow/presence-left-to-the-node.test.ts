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

/** Whether the node was said a presence of this session. */
const presented = (held: Node) =>
	held.connections.some((on) =>
		on.said.some(
			(said) =>
				(said as { Presence?: { presence?: { session?: string } } }).Presence
					?.presence?.session === session,
		),
	);

/** A session started on a room, once its node has been said its presence. */
async function startedOnARoom(): Promise<string> {
	const folder = join(fixture.paths.mesh, "presence");
	// The node's store stands before any session starts on a room.
	mkdirSync(folder, { recursive: true });
	const held = await node(agreed());
	await startSession(room());
	await vi.waitFor(() =>
		expect(presented(held), "the node is said its presence").toBe(true),
	);
	return folder;
}

describe("a session on a room, saying its presence to the node", () => {
	it("writes nothing in the presence folder another account keeps", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);

		const folder = await startedOnARoom();

		expect(readdirSync(folder), "the node's write is the only one").toEqual([]);
	});

	it("writes its presence file where the folder is its own account's", async () => {
		const folder = await startedOnARoom();

		expect(readdirSync(folder)).toContain(presenceFileName(session));
	});
});
