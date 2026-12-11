/**
 * The peer that ordered a session's carry hears, from the mesh itself,
 * what the carry says before it goes: the lines the session was told,
 * whole. A carry no peer ordered tells nobody.
 */

import { describe, expect, it } from "vitest";
import { tellOrderer } from "../../../extensions/mesh-workflow/tells.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import type { Transport } from "../../../lib/mesh/transport.ts";

/** A session whose own address, its id's last eight, is 0A1B2C3D. */
const peer = {
	signature: "WORK01",
	session: "019b0000-1111-7222-8333-44440a1b2c3d",
	addresses: ["WORK01"],
} as unknown as Peer;

const SAID = [
	"[Automated message, no human input: a carry names none of these.] A carry to penelope takes the trees a record names.",
	"- /work/side: on work, 2 commits no remote holds, 1 file changed",
	"Push what no remote holds while this machine stands.",
].join("\n");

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

describe("telling whoever ordered a carry", () => {
	it("sends one fyi to their home in the session's name, the lines whole", () => {
		const { transport, sent } = sending();

		const told = tellOrderer(
			peer,
			transport,
			{ by: "ORCH01", to: "penelope" },
			SAID,
			[],
		);

		expect(told?.id).toBe("m1");
		expect(sent).toEqual([
			expect.objectContaining({
				from: "WORK01",
				to: ["@ORCH01"],
				intent: "fyi",
				text: `WORK01, said by the mesh: 0A1B2C3D, whose carry to penelope you ordered, is told this as its carry begins:\n${SAID}`,
			}),
		]);
	});

	it("sends to the address in capitals where the order wrote it small", () => {
		const { transport, sent } = sending();

		tellOrderer(peer, transport, { by: "orch01", to: "penelope" }, SAID, []);

		expect(sent).toEqual([expect.objectContaining({ to: ["@ORCH01"] })]);
	});

	it("tells another session of its own quest, which goes by the same name", () => {
		const { transport, sent } = sending();

		tellOrderer(peer, transport, { by: "WORK01", to: "penelope" }, SAID, []);

		expect(sent).toEqual([expect.objectContaining({ to: ["@WORK01"] })]);
	});

	it("tells nobody of a carry the session asked of itself", () => {
		const { transport, sent } = sending();
		const asked = { by: "WORK01", to: "penelope", itself: true } as const;

		expect(tellOrderer(peer, transport, asked, SAID, [])).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it("tells nobody where the one named is the session's own address", () => {
		const { transport, sent } = sending();
		const own = { by: "0a1b2c3d", to: "penelope" };

		expect(tellOrderer(peer, transport, own, SAID, [])).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it("tells nobody of a carry a machine's node chose", () => {
		const { transport, sent } = sending();
		const chosen = { by: "node@optimus", to: "penelope" };

		expect(tellOrderer(peer, transport, chosen, SAID, [])).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it.each(["person", "machine", "not an address", ""])(
		"tells nobody where %j is named, which is no peer's address",
		(by) => {
			const { transport, sent } = sending();

			expect(
				tellOrderer(peer, transport, { by, to: "penelope" }, SAID, []),
			).toBeUndefined();
			expect(sent).toEqual([]);
		},
	);

	it("sends nothing to an orderer that has stopped this peer", () => {
		const { transport, sent } = sending();
		const stopper = {
			session: "s2",
			addresses: ["ORCH01"],
			stops: [{ session: peer.session, address: "WORK01" }],
		} as unknown as Presence;

		expect(
			tellOrderer(peer, transport, { by: "ORCH01", to: "penelope" }, SAID, [
				stopper,
			]),
		).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it("sends nothing before this peer is made", () => {
		const { transport, sent } = sending();

		expect(
			tellOrderer(
				undefined,
				transport,
				{ by: "ORCH01", to: "penelope" },
				SAID,
				[],
			),
		).toBeUndefined();
		expect(sent).toEqual([]);
	});
});
