/**
 * A room's session leaving its presence file to its node, through the
 * extension: each presence is said on the worker socket, and nothing is
 * written in the presence folder where another account keeps it, as the
 * node keeps its store on a room.
 */

import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEARD_CARRIED } from "../../../extensions/mesh-workflow/peer/start-presence.ts";
import { HEARD_KEPT } from "../../../lib/mesh/heard-kept.ts";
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

/** Join `#skynet`, once the node has been said so. */
async function joined(
	held: Node,
	tools: Awaited<ReturnType<typeof startSession>>["tools"],
) {
	await tools.get("mesh_join")?.execute("call-1", { group: "#skynet" });
	await vi.waitFor(() =>
		expect(
			presences(held).at(-1)?.groups,
			"the node is said the group",
		).toContain("#skynet"),
	);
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
		await joined(held, tools);
		await fire("session_shutdown", { reason: "reload" });
		branch.push(...keptOf(entries));
		expect(
			keptOf(entries).map(
				(one) => (one.data as { presence?: object }).presence,
			),
			"kept as said, with no end",
		).toEqual([expect.not.objectContaining({ ended: expect.anything() })]);
		const before = presences(held).length;

		// The runtime a reload loads, the folder holding no file of it.
		const again = await startSession(room(), {}, branch);

		await vi.waitFor(() =>
			expect(
				presences(held).slice(before).at(-1)?.groups,
				"said again with the group",
			).toContain("#skynet"),
		);
		expect(
			keptOf(again.entries).map((one) => Object.keys(one.data as object)),
			"what it took is marked taken",
		).toEqual([["taken"]]);
	});

	// Its file went with its connection, so only what its log kept of
	// its presence says it stood here: read from the folder alone, the
	// groups its log kept would be taken up as a gone presence's, and
	// the session told its presence was gone at every reload.
	it("is told nothing of the groups its log kept, back from a reload", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
		const branch: unknown[] = [];
		const { held, fire, tools, entries } = await startedOnARoom(branch);
		await joined(held, tools);
		await fire("session_shutdown", { reason: "reload" });
		branch.push(
			...entries.map(({ type, data }) => ({
				type: "custom",
				customType: type,
				data,
			})),
		);
		expect(
			entries.filter((one) => one.type === HEARD_KEPT).at(-1)?.data,
			"its log kept the group, for the reload to read",
		).toMatchObject({ joined: ["#skynet"], session });
		const before = presences(held).length;

		const again = await startSession(room(), {}, branch);

		await vi.waitFor(() =>
			expect(
				presences(held).slice(before).at(-1)?.groups,
				"said again with the group",
			).toContain("#skynet"),
		);
		expect(
			again.sent.filter((one) => one.message.customType === HEARD_CARRIED),
		).toEqual([]);
	});

	// The round on #2886: a runtime that died keeping nothing came back
	// in the groups the shutdown before it had kept.
	it("comes back in no group from a runtime that died, whatever a shutdown before it kept", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
		const branch: unknown[] = [];
		const { held, fire, tools, entries } = await startedOnARoom(branch);
		await joined(held, tools);
		await fire("session_shutdown", { reason: "reload" });
		branch.push(...keptOf(entries));
		const again = await startSession(room(), {}, branch);
		await vi.waitFor(() =>
			expect(presences(held).at(-1)?.groups).toContain("#skynet"),
		);
		await again.tools
			.get("mesh_leave")
			?.execute("call-2", { group: "#skynet" });
		await vi.waitFor(() =>
			expect(presences(held).at(-1)?.groups).not.toContain("#skynet"),
		);
		// It dies here: no shutdown runs, and its log holds what it marked.
		branch.push(...keptOf(again.entries));
		const before = presences(held).length;

		await startSession(room(), {}, branch);

		await vi.waitFor(() =>
			expect(presences(held).length, "said to the node again").toBeGreaterThan(
				before,
			),
		);
		expect(presences(held).at(-1)?.groups).not.toContain("#skynet");
	});

	// The round on #2886: one kept with no end read as never having stopped.
	it("keeps a presence that says it ended where the session ended", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
		const { fire, entries } = await startedOnARoom();

		await fire("session_shutdown");

		const kept = keptOf(entries).map(
			(one) => (one.data as { presence?: { ended?: string } }).presence?.ended,
		);
		expect(kept).toEqual([expect.any(String)]);
	});

	// The round on #2886, F9: a log that left its room must seed no start
	// where the folder is the session's own.
	it("takes nothing from its log where the folder is its own account's", async () => {
		const mocked = vi
			.spyOn(process, "getuid")
			.mockReturnValue((process.getuid?.() ?? 0) + 1);
		const branch: unknown[] = [];
		const { held, fire, tools, entries } = await startedOnARoom(branch);
		await joined(held, tools);
		await fire("session_shutdown", { reason: "reload" });
		branch.push(...keptOf(entries));
		mocked.mockRestore();
		const before = presences(held).length;

		const again = await startSession(room(), {}, branch);

		await vi.waitFor(() =>
			expect(presences(held).length, "said to the node again").toBeGreaterThan(
				before,
			),
		);
		expect(presences(held).at(-1)?.groups).not.toContain("#skynet");
		expect(keptOf(again.entries), "and marks nothing").toEqual([]);
	});

	it("writes its presence file where the folder is its own account's, and keeps none in its log", async () => {
		const { folder, fire, entries } = await startedOnARoom();

		expect(readdirSync(folder)).toContain(presenceFileName(session));
		await fire("session_shutdown", { reason: "reload" });
		expect(keptOf(entries), "its file says it").toEqual([]);
	});
});
