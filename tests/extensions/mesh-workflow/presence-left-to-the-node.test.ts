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
import { PRESENCE_KEPT } from "../../../lib/mesh/worker-presences.ts";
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
type Said = {
	Presence?: {
		presence?: { session?: string; ended?: string; groups?: string[] };
	};
};

/** Each presence of this session the node was said, in order. */
const presences = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.flatMap((said) => {
			const presence = (said as Said).Presence?.presence;
			return presence?.session === session ? [presence] : [];
		}),
	);

/** A session started on a room, once its node has been said its presence. */
async function startedOnARoom(branch: unknown[] = []) {
	const folder = join(fixture.paths.mesh, "presence");
	// The node's store stands before any session starts on a room.
	mkdirSync(folder, { recursive: true });
	const held = await node(agreed());
	const started = await startSession(room(), {}, branch);
	await vi.waitFor(() =>
		expect(presences(held), "the node is said its presence").not.toEqual([]),
	);
	return { folder, held, ...started };
}

/** What the session left in its log of its presence, as pi keeps it. */
const keptOf = (entries: readonly { type: string; data: unknown }[]) =>
	entries
		.filter((one) => one.type === PRESENCE_KEPT)
		.map(({ type, data }) => ({ type: "custom", customType: type, data }));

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

	// The round on #2883, F4: the node removes a session's file as its
	// connection closes, so a reload on a room came back in no group.
	it("comes back from a reload in the groups it had joined", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
		const branch: unknown[] = [];
		const { held, fire, tools, entries } = await startedOnARoom(branch);
		await tools.get("mesh_join")?.execute("call-1", { group: "#skynet" });
		await fire("session_shutdown", { reason: "reload" });
		branch.push(...keptOf(entries));
		const before = presences(held).length;

		// The runtime a reload loads, the folder holding no file of it.
		await startSession(room(), {}, branch);

		await vi.waitFor(() =>
			expect(
				presences(held).slice(before).at(-1)?.groups,
				"said again with the group",
			).toContain("#skynet"),
		);
	});

	it("writes its presence file where the folder is its own account's, and keeps none in its log", async () => {
		const { folder, fire, entries } = await startedOnARoom();

		expect(readdirSync(folder)).toContain(presenceFileName(session));
		await fire("session_shutdown", { reason: "reload" });
		expect(keptOf(entries), "its file says it").toEqual([]);
	});
});
