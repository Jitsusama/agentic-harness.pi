/**
 * A session learns from its node, and from nothing else, that its
 * start has no person.
 */

import { beforeEach, describe, expect, it } from "vitest";
import {
	forgetNoPerson,
	learnNoPerson,
	NO_PERSON,
	noPersonGate,
	noPersonHere,
	noPersonSaid,
} from "../../../../lib/internal/session/no-person.ts";
import { installTestHost } from "../../../support/session-host.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" };

beforeEach(() => {
	forgetNoPerson();
});

describe("a session started with no person", () => {
	it("has a person until its node says otherwise", () => {
		expect(noPersonHere(), "nothing learnt").toBe(false);
	});

	it("has none once its node says so, asked at the socket its machine names", async () => {
		const asked: string[] = [];

		const none = await learnNoPerson(ROOM, async (socket) => {
			asked.push(socket);
			return true;
		});

		expect(none, "what the asking answers").toBe(true);
		expect(noPersonHere(), "what a door reads").toBe(true);
		expect(asked).toEqual(["/run/mycelium/worker.sock"]);
	});

	it("asks its node once, however many ask after", async () => {
		let asks = 0;
		const ask = async () => {
			asks += 1;
			return true;
		};

		await Promise.all([learnNoPerson(ROOM, ask), learnNoPerson(ROOM, ask)]);
		await learnNoPerson(ROOM, ask);

		expect(asks).toBe(1);
	});

	it("has a person where its node says nothing of it", async () => {
		await learnNoPerson(ROOM, async () => false);

		expect(noPersonHere(), "a start like any other").toBe(false);
	});

	it("has a person where the asking fails", async () => {
		const none = await learnNoPerson(ROOM, async () => {
			throw new Error("the socket closed");
		});

		expect(none, "what the asking answers").toBe(false);
		expect(noPersonHere(), "a start like any other").toBe(false);
	});

	it("asks again where its node gave no answer, and reads the word then", async () => {
		await learnNoPerson(ROOM, async () => undefined);
		await learnNoPerson(ROOM, async () => {
			throw new Error("the socket closed");
		});
		const none = await learnNoPerson(ROOM, async () => true);

		expect(none, "the node's word, once it came").toBe(true);
		expect(noPersonHere(), "what a door reads").toBe(true);
	});

	it("asks a node that never answers three times and no more", async () => {
		let asks = 0;
		const silent = async () => {
			asks += 1;
			return undefined;
		};

		await learnNoPerson(ROOM, silent);
		await learnNoPerson(ROOM, silent);
		await learnNoPerson(ROOM, silent);
		await learnNoPerson(ROOM, silent);

		expect(asks, "a session's runs don't each wait on a dead node").toBe(3);
		expect(noPersonHere(), "a start like any other").toBe(false);
	});

	it("has a person where its machine names no node to ask", async () => {
		let asks = 0;

		await learnNoPerson({}, async () => {
			asks += 1;
			return true;
		});

		expect(asks, "nobody to ask").toBe(0);
		expect(noPersonHere(), "a start like any other").toBe(false);
	});

	it.each([
		["PI_UNATTENDED", "1"],
		["PI_NO_PERSON", "true"],
		["MYCELIUM_UNATTENDED", "true"],
		["unattended", "true"],
	])(
		"believes no claim of its own, as %s in what it was started with",
		async (name, value) => {
			await learnNoPerson({ ...ROOM, [name]: value }, async () => false);

			expect(noPersonHere(), "the node's word alone").toBe(false);
		},
	);

	// The hold a host's process runs in is the host's, so its node's
	// answer would be of every conversation there at once.
	it("asks nothing under a host, and reads a person there with no conversation around", async () => {
		const host = installTestHost();
		try {
			let asks = 0;

			const none = await learnNoPerson(ROOM, async () => {
				asks += 1;
				return true;
			});

			expect(none, "what the asking answers").toBe(false);
			expect(asks, "the host's hold is not the session's").toBe(0);
			expect(noPersonHere(), "read without throwing").toBe(false);
		} finally {
			host.dispose();
		}
	});

	it("says what a road to the person answers there, and what to do", () => {
		expect(NO_PERSON).toBe("no person here: decide from what you have or end");
		// Who to tell is never nobody: a lane that can't decide has a road.
		expect(noPersonSaid("asked")).toContain(
			"tell your orchestrator, as a finding",
		);
		expect(noPersonGate("Send")).toBe(
			"Not done: Send waits on a person's yes, and there is no person here: this session's node says it was started with no person. It is refused and kept for no return, and no other way of doing it is this session's to take. Tell your orchestrator, as a finding, what was left undone, then carry on with what needs no yes, or end.",
		);
	});
});
