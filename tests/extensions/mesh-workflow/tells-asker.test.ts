/**
 * The session a review round is owed to hears, from the mesh itself,
 * that its round's start failed or went past its promised time, as an
 * answer to the question that asked for it.
 */

import { describe, expect, it } from "vitest";
import { tellAsker } from "../../../extensions/mesh-workflow/tells.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import type { Transport } from "../../../lib/mesh/transport.ts";

const peer = {
	signature: "1OGSE7",
	session: "s1",
	addresses: ["1OGSE7"],
} as unknown as Peer;

/** The question that asked for the round, as the mesh holds it. */
const ASKED = "2026-12-01T01-58-02-111Z-cd3d8017";

/**
 * A transport that keeps what it is asked to send, holding the messages
 * named in `recent` from the last hours and `older` from the week.
 */
function sending(
	recent: readonly string[] = [ASKED],
	older: readonly string[] = [],
): { transport: Transport; sent: object[] } {
	const sent: object[] = [];
	const transport = {
		send: (draft: object) => {
			sent.push(draft);
			return { id: `m${sent.length}`, ...draft } as unknown as Message;
		},
		recentIds: () => [...recent],
		ids: () => [...older, ...recent],
	} as unknown as Transport;
	return { transport, sent };
}

const notice = {
	asker: "CGFUHT",
	question: "cd3d8017",
	text: "the review round you asked for on o/r#7 failed before it opened: it threw",
};

describe("telling the asker of a round", () => {
	it("sends an fyi to its home, answering the question that asked", () => {
		const { transport, sent } = sending();

		const told = tellAsker(peer, transport, notice, []);

		expect(told).toBeDefined();
		expect(sent).toEqual([
			expect.objectContaining({
				from: "1OGSE7",
				to: ["@CGFUHT"],
				intent: "fyi",
				re: ASKED,
				text: expect.stringContaining("failed before it opened: it threw"),
			}),
		]);
	});

	it("answers a question named whole as it is", () => {
		const { transport, sent } = sending();

		tellAsker(peer, transport, { ...notice, question: ASKED }, []);

		expect(sent).toEqual([expect.objectContaining({ re: ASKED })]);
	});

	it("finds a question asked earlier in the week", () => {
		const { transport, sent } = sending([], [ASKED]);

		tellAsker(peer, transport, notice, []);

		expect(sent).toEqual([expect.objectContaining({ re: ASKED })]);
	});

	it("still tells, answering nothing, when the question names no message", () => {
		const { transport, sent } = sending([]);

		expect(tellAsker(peer, transport, notice, [])).toBeDefined();
		expect(sent).toEqual([
			expect.objectContaining({ to: ["@CGFUHT"], intent: "fyi" }),
		]);
		expect(sent[0]).not.toHaveProperty("re");
	});

	it("answers nothing when the question could name either of two", () => {
		const { transport, sent } = sending([
			ASKED,
			"2026-12-01T01-59-40-002Z-cd3d8017",
		]);

		tellAsker(peer, transport, notice, []);

		expect(sent[0]).not.toHaveProperty("re");
	});

	it("sends nothing to an asker that has stopped this peer", () => {
		const { transport, sent } = sending();
		const stopper = {
			session: "s2",
			addresses: ["CGFUHT"],
			stops: [{ session: "s1", address: "1OGSE7" }],
		} as unknown as Presence;

		expect(tellAsker(peer, transport, notice, [stopper])).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it("sends nothing before this peer is made", () => {
		const { transport, sent } = sending();

		expect(tellAsker(undefined, transport, notice, [])).toBeUndefined();
		expect(sent).toEqual([]);
	});
});
