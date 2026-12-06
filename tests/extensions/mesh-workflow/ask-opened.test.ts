/**
 * A question to the person opening an ask: the omni.ask/1 record it
 * carries on the message, at home as a file and on a room over the
 * worker socket, and what carries none.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AskRecord } from "../../../lib/mesh/ask.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	agreed,
	dir,
	type Node,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import {
	fixture,
	noNode,
	onQuest,
	peer,
	send,
	startSession,
} from "./support/mesh.ts";

useStandInNode();

const ASKING = "May Joel touch the key at 02:00? His acts: 1; the fewest: 1.";

/** The fixture's quest under a steward's, whose session is there. */
function stewarded() {
	onQuest();
	writeFileSync(
		join(fixture.paths.quests, "QEST-20261021-5GV2AH", "README.md"),
		"---\nid: QEST-20261021-5GV2AH\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\nsteward: true\n---\n# QEST-20261021-5GV2AH\n",
	);
	peer("session-s", ["5GV2AH"], []);
}

/** Every message kept in the fixture's folder, oldest first. */
function kept(): Message[] {
	const transport = folderTransport(join(fixture.paths.mesh, "messages"));
	return transport.ids().flatMap((id) => transport.read(id) ?? []);
}

/** The ask a message carries, if it carries one. */
const askOf = (message: Message | undefined) =>
	message?.omni?.ask as AskRecord | undefined;

function isSend(said: unknown): said is { Send: { message: Message } } {
	return typeof said === "object" && said !== null && "Send" in said;
}

/** Every message the node was asked to send, in order. */
const sends = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.filter(isSend).map((one) => one.Send.message),
	);

describe("a question to the person", () => {
	it("carries the ask's record in its omni, with the question's own words and no title", async () => {
		stewarded();
		const { tools } = await startSession(noNode());

		await send(tools, "person", "question", ASKING);

		const [message] = kept();
		expect(message?.text, "the text says it for an older reader").toBe(ASKING);
		expect(askOf(message)).toMatchObject({
			schema: "omni.ask/1",
			id: expect.stringMatching(/^ask-\d{8}T\d{4}-[0-9a-f]{4}$/),
			kind: "answer",
			from: {
				cell: "7M6JKG",
				// Its quest's heading, which in this fixture is its id.
				name: "QEST-20261021-7M6JKG",
				hypha: "QEST-20261021-7M6JKG",
				machine: expect.any(String),
			},
			words: ASKING,
			state: "open",
			at: { opened: expect.any(String) },
		});
		expect(askOf(message)).not.toHaveProperty("title");
		expect(askOf(message)).not.toHaveProperty("act");
		expect(Object.keys(message?.omni ?? {}), "nothing else rides").toEqual([
			"ask",
		]);
	});

	it("is read back with its record by whoever hears it", async () => {
		stewarded();
		const { tools } = await startSession(noNode());
		await send(tools, "person", "question", ASKING);

		const heard = JSON.parse(JSON.stringify(kept()[0])) as Message;

		expect(askOf(heard)?.words).toBe(ASKING);
	});

	it("says the record to a room's node on the send itself", async () => {
		stewarded();
		const held = await node(agreed());
		const { tools } = await startSession({
			...noNode(),
			MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
		});

		const answer = await send(tools, "person", "question", ASKING);

		await vi.waitFor(() => expect(sends(held), answer).toHaveLength(1));
		expect(askOf(sends(held)[0])).toMatchObject({
			kind: "answer",
			words: ASKING,
		});
	});
});

describe("what opens no ask", () => {
	it("is news to the person, a question to a peer, and a question that answers another", async () => {
		stewarded();
		peer("session-p", ["P9R1KI"], []);
		const { tools } = await startSession(noNode());

		await send(tools, "person", "fyi", "The key was touched at 02:00.");
		await send(tools, "p9r1ki", "question", "Did the key take?");
		const [news, toPeer] = kept();
		const answering = await tools.get("mesh_send")?.execute("call-1", {
			to: "person",
			intent: "question",
			text: ASKING,
			re: toPeer?.id,
		});
		const replacing = await tools.get("mesh_send")?.execute("call-2", {
			to: "person",
			intent: "question",
			text: ASKING,
			supersedes: news?.id,
		});

		expect(answering?.content[0]?.text).toContain("Sent as");
		expect(replacing?.content[0]?.text).toContain("Sent as");
		const all = kept();
		expect(all).toHaveLength(4);
		expect(all.map((one) => "omni" in one)).toEqual([
			false,
			false,
			false,
			false,
		]);
	});
});
