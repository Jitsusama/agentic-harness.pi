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

/** A transport that keeps what it is asked to send. */
function sending(): { transport: Transport; sent: object[] } {
	const sent: object[] = [];
	const transport = {
		send: (draft: object) => {
			sent.push(draft);
			return { id: `m${sent.length}`, ...draft } as unknown as Message;
		},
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
				re: "cd3d8017",
				text: expect.stringContaining("failed before it opened: it threw"),
			}),
		]);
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
