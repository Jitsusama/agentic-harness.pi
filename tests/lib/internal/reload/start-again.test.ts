/**
 * What answers an ask to start a seat again now, as its follower
 * leaves it for another extension to find.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	offerStartAgain,
	type StartAgain,
	startAgainFirst,
	startAgainFor,
	startAgainOf,
	withdrawStartAgain,
} from "../../../../lib/internal/reload/start-again.ts";

const BEHIND = "it runs harness aaaa, which its install left 60 minutes ago";

const STAYS: StartAgain = {
	now: async () => ({ leaving: false, why: "a prompt is open" }),
};

afterEach(() => withdrawStartAgain());

describe("what answers an ask to start again", () => {
	it("is nothing where no follower left one", () => {
		expect(startAgainOf()).toBeUndefined();
	});

	it("is what its follower left", async () => {
		offerStartAgain(STAYS);

		expect(await startAgainOf()?.now()).toEqual({
			leaving: false,
			why: "a prompt is open",
		});
	});

	it("is the newest left, as a reload's follower replaces the last", () => {
		const newer: StartAgain = { now: async () => ({ leaving: true }) };
		offerStartAgain(STAYS);

		offerStartAgain(newer);

		expect(startAgainOf()).toBe(newer);
	});

	it("is nothing again once its follower withdrew it", () => {
		offerStartAgain(STAYS);

		withdrawStartAgain();

		expect(startAgainOf()).toBeUndefined();
	});
});

describe("a carry's asks of whatever follows its session", () => {
	it("hand on what it gives to run and how far behind it found the session", async () => {
		const given: unknown[][] = [];
		offerStartAgain({
			now: async (...all) => {
				given.push(all);
				return { leaving: true, by: "reload" };
			},
		});
		const back = () => undefined;

		const answer = await startAgainFor(() => undefined).again(back, BEHIND);

		expect(answer).toEqual({ leaving: true, by: "reload" });
		expect(given).toEqual([[back, BEHIND]]);
	});

	it("answer nothing, and say nothing follows, where no follower left an answer", () => {
		const asked = startAgainFor(() => undefined);

		expect(asked.again(() => undefined, BEHIND)).toBeUndefined();
		expect(asked.followed(), "nothing follows").toBe(false);
	});

	it("read which session is asked at each ask, not as they are made", async () => {
		let reads = 0;
		const asked = startAgainFor(() => {
			reads += 1;
			return undefined;
		});
		offerStartAgain(STAYS);

		expect(reads, "none as they are made").toBe(0);
		expect(asked.followed(), "one follows it").toBe(true);
		expect(reads, "one as it is asked whether anything follows").toBe(1);
		await asked.again(() => undefined);

		expect(reads, "one more as it is asked to start again").toBe(2);
	});
});

describe("a carry asking its seat to start again first", () => {
	const CARRY = "An ordered carry to penelope by WCJQSG";

	it("says the seat starts again first where it is leaving, having handed it the way back", async () => {
		const back = () => undefined;
		const handed: unknown[] = [];

		const first = await startAgainFirst(
			async (given) => {
				handed.push(given);
				return { leaving: true };
			},
			back,
			CARRY,
		);

		expect(first).toEqual({
			leaving: true,
			say: "An ordered carry to penelope by WCJQSG found this seat on another harness than its node laid: it starts again on that one first, and carries from there.",
		});
		expect(handed).toEqual([back]);
	});

	it("says why where the seat stays for a reason", async () => {
		const first = await startAgainFirst(STAYS.now, () => undefined, CARRY);

		expect(first).toEqual({
			leaving: false,
			say: "It couldn't start again first on the harness its node laid (a prompt is open), so it carries on the one it runs.",
		});
	});

	it.each([
		["runs the harness laid", async () => ({ leaving: false as const })],
		["has nothing following its node's harness", async () => undefined],
		["has nothing to ask", () => undefined],
	])("says nothing of a seat that %s", async (_what, again) => {
		expect(await startAgainFirst(again, () => undefined, CARRY)).toEqual({
			leaving: false,
		});
	});

	it("says a session reloads first where its follower reloads it", async () => {
		const reloads = { leaving: true, by: "reload" } as const;

		const first = await startAgainFirst(
			async () => reloads,
			() => undefined,
			CARRY,
		);

		expect(first).toEqual({
			leaving: true,
			say: "An ordered carry to penelope by WCJQSG found this session on a harness its install has left: it reloads onto the one its install has now first, and carries from there.",
		});
	});

	it("says why a session couldn't reload first, where it may still go on the harness it runs", async () => {
		const stays = {
			leaving: false,
			by: "reload",
			why: "a move waits",
		} as const;

		const first = await startAgainFirst(
			async () => stays,
			() => undefined,
			CARRY,
		);

		expect(first).toEqual({
			leaving: false,
			say: "It couldn't reload first onto the harness its install has now (a move waits), so it carries on the one it runs.",
		});
	});

	it("has the carry refused where a session it found too far behind its install stays", async () => {
		const stays = {
			leaving: false,
			by: "reload",
			why: "a move waits",
		} as const;

		const first = await startAgainFirst(
			async () => stays,
			() => undefined,
			CARRY,
			BEHIND,
		);

		expect(first).toEqual({
			leaving: false,
			refuse:
				"it runs harness aaaa, which its install left 60 minutes ago; asked to reload first, it couldn't: a move waits",
		});
	});

	it("has it refused for that alone where its follower found nothing to reload for", async () => {
		const first = await startAgainFirst(
			async () => ({ leaving: false }),
			() => undefined,
			CARRY,
			BEHIND,
		);

		expect(first).toEqual({ leaving: false, refuse: BEHIND });
	});

	it("has it refused for that alone where nothing answered the ask", async () => {
		const first = await startAgainFirst(
			() => undefined,
			() => undefined,
			CARRY,
			BEHIND,
		);

		expect(first).toEqual({ leaving: false, refuse: BEHIND });
	});

	it("has it refused, with what the ask threw, where the ask throws", async () => {
		const first = await startAgainFirst(
			() => {
				throw new Error("This extension ctx is stale.");
			},
			() => undefined,
			CARRY,
			BEHIND,
		);

		expect(first).toEqual({
			leaving: false,
			refuse: `${BEHIND}; asked to reload first, it couldn't: This extension ctx is stale.`,
		});
	});

	it("refuses nothing where a session it found too far behind leaves", async () => {
		const first = await startAgainFirst(
			async () => ({ leaving: true, by: "reload" }),
			() => undefined,
			CARRY,
			BEHIND,
		);

		expect(first.leaving, "it reloads first").toBe(true);
		expect(first.refuse).toBeUndefined();
	});

	it("tells the ask how far behind the carry found the session", async () => {
		const told: unknown[] = [];

		await startAgainFirst(
			async (...given: readonly unknown[]) => {
				told.push(given[1]);
				return { leaving: true, by: "reload" };
			},
			() => undefined,
			CARRY,
			BEHIND,
		);

		expect(told, "so its follower knows a reload is asked for").toEqual([
			BEHIND,
		]);
	});

	it("tells the ask nothing of it where the carry found the session inside the bar", async () => {
		const told: unknown[] = [];

		await startAgainFirst(
			async (...given: readonly unknown[]) => {
				told.push(given[1]);
				return { leaving: false };
			},
			() => undefined,
			CARRY,
		);

		expect(told).toEqual([undefined]);
	});

	it("tells the ask why how far behind couldn't be read, and refuses nothing where the session stays", async () => {
		const told: unknown[] = [];

		const first = await startAgainFirst(
			async (...given: readonly unknown[]) => {
				told.push(given[1]);
				return { leaving: false, by: "reload", why: "a move waits" };
			},
			() => undefined,
			CARRY,
			undefined,
			"its install keeps no record of when it left it",
		);

		expect(told, "so its follower reloads it all the same").toEqual([
			"its install keeps no record of when it left it",
		]);
		expect(first, "a doubt refuses nothing").toEqual({
			leaving: false,
			say: "It couldn't reload first onto the harness its install has now (a move waits), so it carries on the one it runs, though its install keeps no record of when it left it.",
		});
	});

	it("says the session carries on unreloaded where how far behind couldn't be read and it stays for nothing said", async () => {
		const first = await startAgainFirst(
			async () => ({ leaving: false, by: "reload" }),
			() => undefined,
			CARRY,
			undefined,
			"its install keeps no record of when it left it",
		);

		expect(first, "said, so its journal holds why").toEqual({
			leaving: false,
			say: "It carries on the harness it runs with nothing reloading it first, though its install keeps no record of when it left it.",
		});
	});

	it("says the same, refusing nothing, where nothing answered the ask", async () => {
		const first = await startAgainFirst(
			() => undefined,
			() => undefined,
			CARRY,
			undefined,
			"its install keeps no record of when it left it",
		);

		expect(first, "a doubt refuses nothing").toEqual({
			leaving: false,
			say: "It carries on the harness it runs with nothing reloading it first, though its install keeps no record of when it left it.",
		});
	});

	it("says why how far behind couldn't be read beside what an ask threw, refusing nothing", async () => {
		const first = await startAgainFirst(
			() => {
				throw new Error("This extension ctx is stale.");
			},
			() => undefined,
			CARRY,
			undefined,
			"its install keeps no record of when it left it",
		);

		expect(first).toEqual({
			leaving: false,
			say: "It couldn't start again first on the harness its node laid (This extension ctx is stale.), so it carries on the one it runs, though its install keeps no record of when it left it.",
		});
	});

	it("tells the ask how far behind it is, not that it couldn't be read, where both are given", async () => {
		const told: unknown[] = [];

		await startAgainFirst(
			async (...given: readonly unknown[]) => {
				told.push(given[1]);
				return { leaving: true, by: "reload" };
			},
			() => undefined,
			CARRY,
			BEHIND,
			"its install keeps no record of when it left it",
		);

		expect(told).toEqual([BEHIND]);
	});

	it("takes an ask that throws for a seat that stays, saying what it threw", async () => {
		const first = await startAgainFirst(
			() => {
				throw new Error("This extension ctx is stale.");
			},
			() => undefined,
			CARRY,
		);

		expect(first).toEqual({
			leaving: false,
			say: "It couldn't start again first on the harness its node laid (This extension ctx is stale.), so it carries on the one it runs.",
		});
	});
});
