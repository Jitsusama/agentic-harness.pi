/**
 * Where a worker's session has the node's watch take up: from the last
 * message the session itself read, which outlives a reload and a
 * successor's start, and from the node's latest where it has read none.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FIRST_RECENT } from "../../../lib/mesh/worker-link.ts";
import {
	type Answer,
	type Connection,
	dir,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import {
	fixture,
	fromElsewhere,
	noNode,
	startSession,
} from "./support/mesh.ts";

useStandInNode();

/** A node that takes every presence and watches, with nothing to say. */
const agreeing: Answer = (asked) => {
	if ("Presence" in asked) return ['{"Ok":"Present"}'];
	if ("Watch" in asked) {
		return ['{"Ok":"Watching"}', '{"MessagesChanged":{"messages":[]}}'];
	}
	return ['{"Err":"not asked of a worker"}'];
};

/** Each watch the node was asked for, in turn. */
function watches(on: readonly Connection[]): unknown[] {
	return on.flatMap((one) =>
		one.said.flatMap((asked) => {
			const watch = (asked as { Watch?: unknown }).Watch;
			return watch === undefined ? [] : [watch];
		}),
	);
}

/** A session on a worker whose node's socket stands in this test's folder. */
function onAWorker(): NodeJS.ProcessEnv {
	return { ...noNode(), MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock") };
}

describe("a worker's watch", () => {
	// KP0L6A, 5 December: the folder's newest line is another peer's,
	// newer than anything this session read, and the watch took up there.
	it("takes up from the last message its session read, not a newer line in its folder", async () => {
		const held = await node(agreeing);
		const messages = join(fixture.paths.mesh, "messages");
		const read = `${Date.now() - 60_000}-WCJQSG-7-aaaaaaaa`;
		mkdirSync(messages, { recursive: true });
		writeFileSync(join(messages, ".read-7M6JKG"), read);
		fromElsewhere({ to: ["@OVAE1I"], text: "another peer's line" });

		await startSession(onAWorker(), { isIdle: () => true });

		await vi.waitFor(() => expect(watches(held.connections)).toHaveLength(1));
		expect(watches(held.connections)[0]).toMatchObject({ since: read });
	});

	it("asks for the node's latest where its session has read nothing", async () => {
		const held = await node(agreeing);

		await startSession(onAWorker(), { isIdle: () => true });

		await vi.waitFor(() => expect(watches(held.connections)).toHaveLength(1));
		expect(watches(held.connections)[0]).toMatchObject({
			recent: FIRST_RECENT,
		});
	});
});
