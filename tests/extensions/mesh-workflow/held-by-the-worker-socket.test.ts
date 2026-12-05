/**
 * A lane on a worker whose presence the node's worker socket refuses,
 * since a session it holds answers to the lane's quest's address, signs
 * as itself, so the node takes its presence and it reads no mail as that
 * address, offering it again later in case the address was its own all
 * along; a refusal for anything else moves nothing.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	HELD_ELSEWHERE,
	WORKER_REFUSED,
} from "../../../extensions/mesh-workflow/delivery.ts";
import {
	heldAwayIn,
	offeringAgain,
	REFUSED_WITHIN_MS,
} from "../../../lib/mesh/worker-given-up.ts";
import {
	type Answer,
	type Connection,
	dir,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { noNode, ownPresence, startSession } from "./support/mesh.ts";

useStandInNode();

const TAKEN =
	"7M6JKG is a session living or parked here or elsewhere, so a worker can't be it";

/** The addresses each presence said to the node named, in turn. */
function presented(on: readonly Connection[]): string[][] {
	return on.flatMap((one) =>
		one.said.flatMap((asked) => {
			const said = (
				asked as { Presence?: { presence?: { addresses?: string[] } } }
			).Presence?.presence?.addresses;
			return said ? [said] : [];
		}),
	);
}

/** A node refusing, as `why` says, a presence answering to `name`. */
function refusing(name: string, why: string): Answer {
	return (asked) => {
		if ("Presence" in asked) {
			const said = presented([{ said: [asked] } as unknown as Connection])[0];
			return said?.includes(name)
				? [JSON.stringify({ Err: why })]
				: ['{"Ok":"Present"}'];
		}
		if ("Watch" in asked) {
			return ['{"Ok":"Watching"}', '{"MessagesChanged":{"messages":[]}}'];
		}
		// Kept beside the presence it took, so the one refusal a case
		// counts is the presence's.
		if ("Leases" in asked) return ['{"Ok":"Leased"}'];
		return ['{"Err":"not asked of a worker"}'];
	};
}

/** A session on a worker whose node's socket stands in this test's folder. */
function onAWorker(): NodeJS.ProcessEnv {
	return { ...noNode(), MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock") };
}

describe("a worker's presence refused for an address another session holds", () => {
	it("signs as its session, and the node takes its presence", async () => {
		const held = await node(refusing("7M6JKG", TAKEN));
		const { entries } = await startSession(onAWorker(), { isIdle: () => true });

		await vi.waitFor(() =>
			expect(ownPresence()?.addresses, "signing as its session").toEqual([
				"24B025FE",
			]),
		);
		await vi.waitFor(() =>
			expect(
				presented(held.connections).at(-1),
				"the node given the session's own address",
			).toEqual(["24B025FE"]),
		);
		expect(
			entries.filter((one) => one.type === HELD_ELSEWHERE),
			"the yield went unsaid, or was said twice",
		).toEqual([
			{
				type: HELD_ELSEWHERE,
				data: expect.objectContaining({
					address: "7M6JKG",
					why: expect.stringContaining(
						"a session it holds answers to 7M6JKG, so this session no longer answers to it and signs as 24B025FE, offering it again",
					),
				}),
			},
		]);
	});

	it("offers the address again a minute on, and gives it up again when refused", async () => {
		// Real time runs on, so the sockets work; the minute is jumped.
		vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout"] });
		try {
			const held = await node(refusing("7M6JKG", TAKEN));
			const { entries, sent } = await startSession(onAWorker(), {
				isIdle: () => true,
			});
			await vi.waitFor(() =>
				expect(presented(held.connections).at(-1), "yielded").toEqual([
					"24B025FE",
				]),
			);
			const before = presented(held.connections).length;

			vi.advanceTimersByTime(60 * 1000);

			await vi.waitFor(() =>
				expect(
					presented(held.connections).slice(before),
					"offered again, then given up again",
				).toEqual([["7M6JKG", "24B025FE"], ["24B025FE"]]),
			);
			expect(
				entries.filter((one) => one.type === HELD_ELSEWHERE),
				"the yield said once",
			).toHaveLength(1);
			expect(
				sent.filter((one) => one.message.customType === WORKER_REFUSED),
				"the refusal shown once, not at each offer",
			).toHaveLength(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it("keeps its quest's address when the node refuses for another reason", async () => {
		await node(refusing("7M6JKG", "a presence names its session"));
		const { entries, sent } = await startSession(onAWorker(), {
			isIdle: () => true,
		});

		await vi.waitFor(() =>
			expect(
				sent.map((one) => one.message.customType),
				"the refusal shown",
			).toContain(WORKER_REFUSED),
		);
		expect(ownPresence()?.addresses?.[0], "still the quest's").toBe("7M6JKG");
		expect(
			entries.filter((one) => one.type === HELD_ELSEWHERE),
			"a yield was said that never happened",
		).toEqual([]);
	});
});

describe("offering an address given up again", () => {
	it("offers it after the first wait, then on a doubling one up to the most", () => {
		vi.useFakeTimers();
		try {
			const offered: string[] = [];
			const offering = offeringAgain(
				(address) => offered.push(address),
				1000,
				3000,
			);

			expect(offering.givenUp("7M6JKG"), "the first time").toBe(true);
			vi.advanceTimersByTime(999);
			expect(offered, "not before the wait").toEqual([]);
			vi.advanceTimersByTime(1);
			expect(offered, "after it").toEqual(["7M6JKG"]);

			expect(offering.givenUp("7M6JKG"), "again").toBe(false);
			vi.advanceTimersByTime(1999);
			expect(offered, "the wait doubled").toHaveLength(1);
			vi.advanceTimersByTime(1);
			expect(offered, "after the doubled wait").toHaveLength(2);

			offering.givenUp("7M6JKG");
			vi.advanceTimersByTime(3000);
			expect(offered, "no longer than the most").toHaveLength(3);

			expect(offering.givenUp("5UTLKM"), "another's first time").toBe(true);
			vi.advanceTimersByTime(1000);
			expect(offered.at(-1), "on its own first wait").toBe("5UTLKM");
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("an address the node took and later refused", () => {
	it("is news again, offered after the first wait", () => {
		vi.useFakeTimers();
		try {
			const offered: string[] = [];
			const offering = offeringAgain(
				(address) => offered.push(address),
				1000,
				8000,
			);
			offering.givenUp("7M6JKG");
			vi.advanceTimersByTime(1000);
			expect(offering.givenUp("7M6JKG"), "the offer refused").toBe(false);
			vi.advanceTimersByTime(2000);
			expect(offered, "offered twice").toHaveLength(2);

			vi.advanceTimersByTime(REFUSED_WITHIN_MS + 1);

			expect(offering.givenUp("7M6JKG"), "refused long after").toBe(true);
			vi.advanceTimersByTime(1000);
			expect(offered, "after the first wait again").toHaveLength(3);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("which refusals name an address held elsewhere", () => {
	it.each([
		["a presence for a taken address", "presence", TAKEN, "7M6JKG"],
		[
			"an address in small letters, in capitals",
			"presence",
			TAKEN.replace("7M6JKG", "7m6jkg"),
			"7M6JKG",
		],
		["a send refused so", "send", TAKEN, undefined],
		[
			"a session id taken",
			"presence",
			"sess-1 is a session living or parked here or elsewhere, so a worker can't be it",
			undefined,
		],
		[
			"the person's name",
			"presence",
			TAKEN.replace("7M6JKG", "person"),
			undefined,
		],
	] as const)("%s", (_, what, why, address) => {
		expect(heldAwayIn({ what, why }), why).toBe(address);
	});
});
