/**
 * What answers an ask to start a seat again now, as its follower
 * leaves it for another extension to find.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	offerStartAgain,
	type StartAgain,
	startAgainFirst,
	startAgainOf,
	withdrawStartAgain,
} from "../../../../lib/internal/reload/start-again.ts";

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

	it("has the carry refused where the session stays too far behind its install to go", async () => {
		const stays = {
			leaving: false,
			by: "reload",
			why: "a move waits",
			behind: "it runs harness aaaa, which its install left 60 minutes ago",
		} as const;

		const first = await startAgainFirst(
			async () => stays,
			() => undefined,
			CARRY,
		);

		expect(first).toEqual({
			leaving: false,
			refuse:
				"it runs harness aaaa, which its install left 60 minutes ago; asked to reload first, it couldn't: a move waits",
		});
	});

	it("has it refused for that alone where its follower found nothing to reload for", async () => {
		const stays = {
			leaving: false,
			behind: "it runs harness aaaa, which its install left 60 minutes ago",
		} as const;

		const first = await startAgainFirst(
			async () => stays,
			() => undefined,
			CARRY,
		);

		expect(first).toEqual({
			leaving: false,
			refuse: "it runs harness aaaa, which its install left 60 minutes ago",
		});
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
