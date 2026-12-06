/**
 * A room's session leaving its lease file to its node, through the
 * extension: what it holds is said on the worker socket and nothing is
 * written in the leases folder where another account keeps it, and a
 * hand's lease, kept beside that folder, is said inside the session's
 * own list.
 */

import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HAND_LINES, layLine } from "../../../lib/mesh/hand-lines.ts";
import { createBoard, type Lease } from "../../../lib/mesh/lease.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import { HAND_LEASES } from "../../../lib/mesh/worker-held-leases.ts";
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
	peer,
	send,
	session,
	startSession,
} from "./support/mesh.ts";

useStandInNode();

afterEach(() => {
	vi.restoreAllMocks();
});

function isSend(said: unknown): said is { Send: { message: Message } } {
	return typeof said === "object" && said !== null && "Send" in said;
}

/** Every message the node was asked to send, in order. */
const sends = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.filter(isSend).map((one) => one.Send.message),
	);

function isLeases(said: unknown): said is { Leases: { leases: Lease[] } } {
	return typeof said === "object" && said !== null && "Leases" in said;
}

/** Every list of leases the node was told, in order. */
const lists = (held: Node) =>
	held.connections.flatMap((on) =>
		on.said.filter(isLeases).map((one) => one.Leases.leases),
	);

const keeping: Answer = (asked, on) =>
	"Leases" in asked ? ['{"Ok":"Leased"}'] : agreed()(asked, on);

const room = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
});

/** A node from before it took leases. */
const fromBefore: Answer = (asked, on) =>
	"Leases" in asked
		? ['{"Err":"not an ask of the worker socket: Leases"}']
		: agreed()(asked, on);

/** A session started on a room whose leases folder another account keeps. */
async function startedOnARoom(answer: Answer = keeping) {
	vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
	const folder = join(fixture.paths.mesh, "leases");
	// The node's store stands before any session starts on a room.
	mkdirSync(folder, { recursive: true });
	const held = await node(answer);
	peer("other-session", ["KP0L6A"], []);
	const started = await startSession(room());
	await vi.waitFor(() =>
		expect(lists(held), "nothing held at its start").toEqual([[]]),
	);
	return { folder, held, ...started };
}

describe("a session on a room whose node keeps the leases folder", () => {
	it("says a hold it takes to the node and writes nothing in the folder", async () => {
		const { folder, held, tools } = await startedOnARoom();

		await send(tools, "KP0L6A", "hold", "Hold your pushes while I reboot.");

		await vi.waitFor(
			() =>
				expect(
					lists(held)
						.at(-1)
						?.map((lease) => lease.kind),
					"the hold it sent",
				).toEqual(["hold"]),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
		expect(readdirSync(folder), "the node's write is the only one").toEqual([]);
	});

	// EBA482F1, b990b903: what a hand would say is the session's to say
	// on its own connection, so the node takes no file of another account.
	it("says what its hand laid for another peer, in its own name, once", async () => {
		const { held } = await startedOnARoom();
		const lines = join(fixture.paths.mesh, HAND_LINES);
		const text = "7M6JKG runs a build too: say which goes first.";

		layLine(lines, `${session}.hand.run-1.lens`, { to: ["@KP0L6A"], text });
		// Another session's hand, which is that session's to say.
		layLine(lines, "other-session.hand.run-1.lens", {
			to: ["@KP0L6A"],
			text: "Not this session's.",
		});

		await vi.waitFor(() => expect(sends(held)).toHaveLength(1));
		expect(sends(held)[0]).toMatchObject({
			from: "7M6JKG",
			to: ["@KP0L6A"],
			intent: "fyi",
			text,
		});
		expect(
			readdirSync(lines).filter((name) => name.endsWith(".json")),
			"only the other session's is left",
		).toHaveLength(1);

		// A second take says the first no more.
		layLine(lines, `${session}.hand.run-1.lens`, {
			to: ["@KP0L6A"],
			text: "And its tests.",
		});
		await vi.waitFor(() => expect(sends(held)).toHaveLength(2));
		expect(sends(held).map((one) => one.text)).toEqual([
			text,
			"And its tests.",
		]);
	});

	// Nothing watched the folder then: said once as the session starts.
	it("says a line its hand laid before it started", async () => {
		const text = "7M6JKG runs a build too: say which goes first.";
		layLine(
			join(fixture.paths.mesh, HAND_LINES),
			`${session}.hand.run-1.lens`,
			{
				to: ["@KP0L6A"],
				text,
			},
		);

		const { held } = await startedOnARoom();

		await vi.waitFor(() =>
			expect(sends(held).map((one) => one.text)).toEqual([text]),
		);
	});

	it("says a hand's lease inside its own list as the hand takes it", async () => {
		const { folder, held } = await startedOnARoom();
		const hand = `${session}.hand.run-1.lens`;
		const hands = createBoard(join(fixture.paths.mesh, HAND_LEASES));

		hands.hold({
			session: hand,
			handOf: session,
			leases: [
				{
					kind: "heavy",
					subject: "qemu",
					since: new Date().toISOString(),
					until: new Date(Date.now() + 600_000).toISOString(),
				},
			],
		});
		// Another session's hand, which is that session's to say.
		hands.hold({
			session: "other-session.hand.run-1.lens",
			handOf: "other-session",
			leases: [
				{
					kind: "heavy",
					subject: "build",
					since: new Date().toISOString(),
					until: new Date(Date.now() + 600_000).toISOString(),
				},
			],
		});
		hands.settle();

		await vi.waitFor(
			() =>
				expect(lists(held).at(-1), "said with the hand it is of").toMatchObject(
					[{ kind: "heavy", subject: "qemu", hand }],
				),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
		expect(readdirSync(folder), "nothing of the hand's there").toEqual([]);

		hands.hold({ session: hand, handOf: session, leases: [] });
		hands.settle();

		await vi.waitFor(
			() => expect(lists(held).at(-1), "given up, and said so").toEqual([]),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
	});

	// The round on #2885: the fixture ends the session after this file
	// has put the account back, so its end ran in a folder of its own.
	it("ends with nothing written in the folder", async () => {
		const { folder, tools, fire } = await startedOnARoom();
		await send(tools, "KP0L6A", "hold", "Hold your pushes while I reboot.");

		await fire("session_shutdown");

		expect(readdirSync(folder), "the node's write is the only one").toEqual([]);
	});

	// The round on #2885: a node from before it took leases keeps no
	// list, and the session's leases were then written nowhere.
	it("writes what it only held once its node answers that it takes no leases", async () => {
		let asks = 0;
		const once: Answer = (asked, on) => {
			if (!("Leases" in asked)) return agreed()(asked, on);
			asks += 1;
			return [
				asks === 1
					? '{"Ok":"Leased"}'
					: '{"Err":"not an ask of the worker socket: Leases"}',
			];
		};
		const { folder, tools } = await startedOnARoom(once);

		await send(tools, "KP0L6A", "hold", "Hold your pushes while I reboot.");

		await vi.waitFor(
			() =>
				expect(
					readdirSync(folder).filter((name) => name.endsWith(".json")),
					"written as the node's answer comes",
				).toHaveLength(1),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
	});

	it("writes its own file where its node turns out to take no leases", async () => {
		const { folder, tools } = await startedOnARoom(fromBefore);

		await send(tools, "KP0L6A", "hold", "Hold your pushes while I reboot.");

		await vi.waitFor(
			() =>
				expect(
					createBoard(folder)
						.of(session)
						?.leases.map((lease) => lease.kind),
					"as any pi writes it",
				).toEqual(["hold"]),
			// any time: the link says its leases a little over a second apart.
			{ timeout: 5_000 },
		);
	});
});
