/**
 * The person's ask a session was started with: taken as theirs only
 * on its node's word for this very seed, and by one session, once.
 */

import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepStartedAsk,
	noteStartUnasked,
	type StartedAsk,
	startAskedByPerson,
	startWasUnasked,
	takeStartedAsk,
} from "../../../../lib/internal/session/started-ask.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../../lib/mesh/worker-socket.ts";

const NOW = 1_796_770_000_000;
const HOUR = 60 * 60 * 1000;
const RAW = JSON.stringify({
	v: 1,
	words: "heavily review",
	link: "https://chat.example/p1",
});
const HASH = createHash("sha256")
	.update("heavily review\nhttps://chat.example/p1", "utf8")
	.digest("hex");
const ROOM = { [WORKER_SOCKET_VARIABLE]: "/run/node/worker.sock" };

/** A node that says the person asked, `ago` before now, with `words`. */
const says =
	(ago = HOUR, words = HASH) =>
	async () => ({ at: NOW - ago, words, from: "home" });

describe("whose ask a start was, held to its seed", () => {
	it("is the person's where the node says so of this very seed", async () => {
		expect(await startAskedByPerson(RAW, ROOM, NOW, says())).toEqual({
			at: NOW - HOUR,
			words: HASH,
			from: "home",
		});
	});

	it("asks the worker socket the machine names", async () => {
		const asked: string[] = [];

		await startAskedByPerson(RAW, ROOM, NOW, async (socket) => {
			asked.push(socket);
			return undefined;
		});

		expect(asked).toEqual(["/run/node/worker.sock"]);
	});

	it("is nobody's on a machine with no worker socket, which is asked nothing", async () => {
		let asked = 0;

		const answer = await startAskedByPerson(RAW, {}, NOW, async () => {
			asked += 1;
			return { at: NOW, words: HASH, from: "home" };
		});

		expect(answer).toBeUndefined();
		expect(asked).toBe(0);
	});

	it("is nobody's where the node hashed other words", async () => {
		const other = JSON.stringify({ v: 1, words: "review everything" });

		expect(await startAskedByPerson(other, ROOM, NOW, says())).toBeUndefined();
	});

	it("is nobody's where the seed is none a node would hash", async () => {
		expect(
			await startAskedByPerson("review it", ROOM, NOW, says()),
		).toBeUndefined();
		expect(
			await startAskedByPerson(undefined, ROOM, NOW, says()),
		).toBeUndefined();
	});

	it("is nobody's where the node says none", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, async () => undefined),
		).toBeUndefined();
	});

	it("lapses a day after it was asked", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, says(23 * HOUR)),
			"within the day",
		).toBeDefined();
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, says(25 * HOUR)),
		).toBeUndefined();
	});

	it("takes a clock a few minutes ahead, and none further", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, says(-2 * 60 * 1000)),
			"two minutes ahead",
		).toBeDefined();
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, says(-HOUR)),
		).toBeUndefined();
	});

	it("is nobody's where the node can't be asked", async () => {
		expect(
			await startAskedByPerson(RAW, ROOM, NOW, async () => {
				throw new Error("no socket");
			}),
		).toBeUndefined();
	});
});

describe("an ask kept from a start until its first words arrive", () => {
	const SLOT = Symbol.for("pi:review-started-ask");
	const session = { sessionManager: { getSessionId: () => "sess-1" } };
	const ask: StartedAsk = {
		text: "heavily review https://chat.example/p1",
		at: NOW,
		from: "home",
		words: HASH,
		firstWords: "This session was sprouted, and quest Q is made.",
	};
	let dir: string;

	beforeEach(() => {
		delete (globalThis as Record<symbol, unknown>)[SLOT];
		dir = mkdtempSync(join(tmpdir(), "started-asks-"));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	it("is taken when exactly its first words arrive", () => {
		keepStartedAsk(session, ask);

		expect(takeStartedAsk(session, ask.firstWords, dir)).toEqual(ask);
	});

	it("is not taken by other words, and stays for its own", () => {
		keepStartedAsk(session, ask);

		expect(takeStartedAsk(session, "a peer's message", dir)).toBeUndefined();
		expect(takeStartedAsk(session, ask.firstWords, dir)).toEqual(ask);
	});

	it("is taken once", () => {
		keepStartedAsk(session, ask);
		takeStartedAsk(session, ask.firstWords, dir);

		expect(takeStartedAsk(session, ask.firstWords, dir)).toBeUndefined();
	});

	it("is taken by nobody once another process took the same ask", () => {
		keepStartedAsk(session, ask);
		takeStartedAsk(session, ask.firstWords, dir);
		// A second pi in the same hold, started with the same seed, is
		// answered the same by its node.
		delete (globalThis as Record<symbol, unknown>)[SLOT];
		keepStartedAsk(session, ask);

		expect(takeStartedAsk(session, ask.firstWords, dir)).toBeUndefined();
	});

	it("is taken by nobody where its use can't be written down", () => {
		keepStartedAsk(session, ask);

		expect(
			takeStartedAsk(session, ask.firstWords, join(dir, "none\0such")),
		).toBeUndefined();
	});

	it("is nothing where none was kept", () => {
		expect(takeStartedAsk(session, ask.firstWords, dir)).toBeUndefined();
	});

	it("says a start was nobody's ask only once that is noted", () => {
		expect(startWasUnasked(session), "before").toBe(false);

		noteStartUnasked(session);

		expect(startWasUnasked(session), "after").toBe(true);
	});
});
