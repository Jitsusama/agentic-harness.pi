/**
 * A send to an address no presence names looks again before it refuses,
 * on a machine whose node keeps the presence folder, and a refusal that
 * stands is the tool's error.
 *
 * On 7 December seats on a loaded room were refused sends to hubs that
 * were listed in the same minute: the room's node took a presence file
 * away and made it again, and the hub's own lines, which would have
 * shown it spoke lately, reached that room hours late. The refusal was
 * the tool's plain answer, so a seat that read past it lost the line.
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	agreed,
	dir,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { noNode, peer, startSession } from "./support/mesh.ts";

useStandInNode();

const room = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
});

type Tools = Awaited<ReturnType<typeof startSession>>["tools"];

/** A send's whole answer, its error mark with it. */
async function sent(tools: Tools, to: string) {
	const answer = await tools
		.get("mesh_send")
		?.execute("call-1", { to, intent: "fyi", text: "the line" });
	return {
		text: answer?.content[0]?.text ?? "",
		isError: answer === undefined ? undefined : Reflect.get(answer, "isError"),
	};
}

describe("a send to an address no presence names", () => {
	it("is written on a room where the presence shows again a moment on", async () => {
		await node(agreed());
		const { tools } = await startSession(room());
		// A fixed time: the presence must be missing as the send first
		// looks and there before it gives up, a second and more on.
		setTimeout(() => peer("other-session", ["XP2B6K"], []), 200);

		const answer = await sent(tools, "XP2B6K");

		expect(answer.text).not.toContain("Not sent");
		expect(answer.text).toContain("XP2B6K");
		expect(answer.isError).not.toEqual(true);
	});

	it("is refused as the tool's error on a room, once it has looked again", async () => {
		await node(agreed());
		const { tools } = await startSession(room());
		const began = Date.now();

		const answer = await sent(tools, "ZQ7K2M");

		expect(answer.text).toContain(
			"Not sent: no session in this realm goes by ZQ7K2M, there or ended.",
		);
		expect(answer.isError).toEqual(true);
		expect(Date.now() - began).toBeGreaterThanOrEqual(1000);
	});

	it("is refused at once, as the tool's error, where the folder is the sessions' own", async () => {
		const { tools } = await startSession(noNode());
		const began = Date.now();

		const answer = await sent(tools, "ZQ7K2M");

		expect(answer.text).toContain(
			"Not sent: no session in this realm goes by ZQ7K2M, there or ended.",
		);
		expect(answer.isError).toEqual(true);
		expect(Date.now() - began).toBeLessThan(1000);
	});
});
