/**
 * A room's session leaving its node's tidy to the node, through the
 * extension: what its link was told reaches its sweep, and only for a
 * folder another account keeps, as the node's store is on a room.
 */

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALL } from "../../../lib/mesh/group.ts";
import { KEEP_MS } from "../../../lib/mesh/retention.ts";
import {
	type Answer,
	agreed,
	dir,
	type Node,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { fixture, noNode, startSession } from "./support/mesh.ts";

useStandInNode();

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const HOUR = 60 * 60 * 1000;

const tidying: Answer = (asked, on) =>
	"Tidies" in asked
		? ['{"Ok":{"Tidies":{"kinds":["messages","markers","staged"]}}}']
		: agreed()(asked, on);

const room = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
});

const answered = (held: Node) =>
	held.connections.some((on) =>
		on.said.some(
			(said) => typeof said === "object" && said !== null && "Tidies" in said,
		),
	);

/** A message file at the top of the folder, sent a week and more before `now`. */
function old(now: number): string {
	const id = `${now - KEEP_MS - 1000}-LUQ49E-1-aaaa`;
	const path = join(fixture.paths.mesh, "messages", `${id}.json`);
	writeFileSync(
		path,
		JSON.stringify({
			v: 1,
			id,
			at: new Date(now - KEEP_MS - 1000).toISOString(),
			from: "LUQ49E",
			to: [ALL],
			intent: "fyi",
			text: "hi",
			pid: 1,
		}),
	);
	return path;
}

/**
 * A session on a room whose node says it tidies, an hour and more after
 * its start's own sweep, as its next run ends; answers the old message
 * the sweep then met.
 */
async function sweptAfterTheAnswer(): Promise<string> {
	const held = await node(tidying);
	// The session's sweeper keeps the clock it is made with, so the clock
	// is the test's from before its start, moving on as the real one does.
	vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
	const { fire } = await startSession(room());
	await vi.waitFor(() =>
		expect(answered(held), "the node is asked").toBe(true),
	);
	// any time: long enough for the answer to reach the session.
	await new Promise((resolve) => setTimeout(resolve, 50));
	const later = Date.now() + HOUR + 60_000;
	vi.setSystemTime(later);
	const message = old(later);

	await fire("agent_end");
	// any time: the sweep runs off the turn, a moment after the run ends.
	await new Promise((resolve) => setTimeout(resolve, 100));
	return message;
}

describe("a session on a room whose node says it tidies", () => {
	it("leaves a week-old message to its node where another account keeps the folder", async () => {
		vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);

		const message = await sweptAfterTheAnswer();

		expect(existsSync(message), "the node's to let go of").toBe(true);
	});

	it("lets go of it itself where the folder is its own account's", async () => {
		const message = await sweptAfterTheAnswer();

		expect(existsSync(message), "its own to sweep").toBe(false);
	});
});
