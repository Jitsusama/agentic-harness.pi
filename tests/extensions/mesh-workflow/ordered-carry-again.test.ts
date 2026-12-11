/**
 * An ordered carry of a seat that could start again first: where its
 * node laid another harness than it runs, it is asked to start again
 * on that one before it carries, so that it leaves by the laid one's
 * leaving side; where it stays, the carry goes as it would have.
 */

import { describe, expect, it } from "vitest";
import {
	createOrderedCarrying,
	type OrderedCarry,
} from "../../../extensions/mesh-workflow/ordered-carry.ts";
import type { StartAgainAnswer } from "../../../lib/internal/reload/start-again.ts";

const ORDER: OrderedCarry = {
	to: "penelope",
	why: "its camera work needs the Mac",
	by: "WCJQSG",
};

const LEAVING: StartAgainAnswer = { leaving: true };

const BEHIND = "it runs harness aaaa, which its install left 60 minutes ago";

const UNREAD =
	"its install keeps no record of when it left harness aaaa for bbbb";

/** A seat as an ordered carry sees it, with what it asked and did. */
function seat(
	over: {
		/** How the seat answers each ask to start again; none where it has no way to ask. */
		again?: (nth: number) => StartAgainAnswer | undefined;
		/** What holds it at each look, counted from one. */
		holding?: (look: number) => string | undefined;
		/** Whether anything follows its node's harness; unsaid where left out. */
		followed?: () => boolean;
		/** Why it is too far behind its install to go, as read when asked. */
		behind?: () => string | undefined;
		/** Why how far behind its install it is can't be read, as read when asked. */
		unread?: () => string | undefined;
		/** Whether no run is under way; none ever is where left out. */
		idle?: () => boolean;
		/** What ending its run does. */
		aborted?: () => void;
		/** What happens while it waits for a run to end. */
		asleep?: () => void;
		/** Its clock; one that stands still where left out. */
		now?: () => number;
	} = {},
) {
	const did: string[] = [];
	const told: string[] = [];
	const kept: string[] = [];
	const refused: string[] = [];
	/** What each ask was told of how far behind the seat is. */
	const asked: (string | undefined)[] = [];
	let holds = 0;
	let looks = 0;
	let asks = 0;
	const ordering = createOrderedCarrying({
		session: () => "s-ordered",
		idle: () => over.idle?.() ?? true,
		abort: () => {
			did.push("abort");
			over.aborted?.();
		},
		holds: async () => {
			looks += 1;
			return over.holding?.(looks);
		},
		hold: () => {
			holds += 1;
			let held = true;
			return {
				release: () => {
					if (held) holds -= 1;
					held = false;
				},
				carried: () => undefined,
			};
		},
		carry: async ({ to }) => {
			did.push(`carry to ${to}, holding ${holds}`);
		},
		refuse: async (why) => {
			refused.push(why);
		},
		tell: (text) => told.push(text),
		journal: (text) => kept.push(text),
		close: (by) => did.push(`close: ${by}`),
		carryOn: (text) => did.push(`carry on: ${text}`),
		...(over.again === undefined
			? {}
			: {
					again: async (back: () => void, behind?: string) => {
						asks += 1;
						asked.push(behind);
						did.push(`again, holding ${holds}`);
						const answer = over.again?.(asks);
						if (answer?.leaving === true) back();
						return answer;
					},
				}),
		...(over.followed === undefined ? {} : { followed: over.followed }),
		...(over.behind === undefined ? {} : { behind: over.behind }),
		...(over.unread === undefined ? {} : { unread: over.unread }),
		waitMs: 10_000,
		lookMs: 1_000,
		now: () => over.now?.() ?? 0,
		sleep: async () => over.asleep?.(),
	});
	return {
		ordering,
		asked,
		did,
		told,
		kept,
		refused,
		holds: () => holds,
		looks: () => looks,
	};
}

describe("an ordered carry of a seat that can start again first", () => {
	it("asks it to once nothing holds it, its doors let go while it is asked", async () => {
		const one = seat({ again: () => LEAVING });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did, "a start again waits on a carry's hold").toEqual([
			"again, holding 0",
		]);
	});

	it("carries nothing and refuses nothing where the seat is leaving", async () => {
		const one = seat({ again: () => LEAVING });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "its node goes on waiting for the start").toEqual([]);
		expect(one.holds(), "and it holds no door as it goes").toBe(0);
		expect(one.told).toEqual([
			"An ordered carry to penelope by WCJQSG found this seat on another harness than its node laid: it starts again on that one first, and carries from there.",
		]);
		expect(one.kept, "kept for a conversation nobody watches").toEqual(
			one.told,
		);
	});

	it("gives the seat what puts its order back, to run as it quits", async () => {
		const one = seat({ again: () => LEAVING });
		let put = 0;

		await one.ordering.order(ORDER, () => {
			put += 1;
		});

		expect(put, "the start that follows takes the order up").toBe(1);
	});

	it("carries as it would where the seat stays, its doors held again", async () => {
		const one = seat({
			again: () => ({ leaving: false, why: "text is typed and unsent" }),
		});
		let put = 0;

		await one.ordering.order(ORDER, () => {
			put += 1;
		});

		expect(one.did).toEqual([
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(put, "its order is put nowhere").toBe(0);
		expect(one.kept[0], "why it didn't start again is kept").toBe(
			"It couldn't start again first on the harness its node laid (text is typed and unsent), so it carries on the one it runs.",
		);
	});

	it("says nothing of a seat that runs the harness laid", async () => {
		const one = seat({ again: () => ({ leaving: false }) });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did).toHaveLength(3);
		expect(one.told.join("\n")).not.toContain("start again");
	});

	it("carries as it would where nothing follows its node's harness", async () => {
		const one = seat({ again: () => undefined });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did.slice(1)).toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.told.join("\n")).not.toContain("start again");
	});

	it("refuses where something came to hold it while it was asked", async () => {
		const one = seat({
			again: () => ({ leaving: false }),
			holding: (look) => (look === 3 ? "it holds a lease" : undefined),
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual(["it holds a lease"]);
		expect(one.did).toEqual(["again, holding 0"]);
	});

	it("isn't asked where its order came with no way back", async () => {
		const one = seat({ again: () => LEAVING });

		await one.ordering.order(ORDER);

		expect(one.did, "a start would find no order to take up").toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});

	it("isn't asked where something holds it from the carry", async () => {
		const one = seat({
			again: () => LEAVING,
			holding: () => "it holds a lease",
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did).toEqual([]);
		expect(one.refused).toEqual(["it holds a lease"]);
	});

	it("takes the order again where the seat stayed after all", async () => {
		const one = seat({
			again: (nth) => (nth === 1 ? LEAVING : { leaving: false }),
		});
		await one.ordering.order(ORDER, () => undefined);

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did).toEqual([
			"again, holding 0",
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});

	it("isn't asked where nothing follows its node's harness, its doors held throughout", async () => {
		const one = seat({ again: () => LEAVING, followed: () => false });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did, "as a seat with nothing to ask goes").toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.looks(), "looked at twice, never a third time").toBe(2);
	});

	it("says, as it puts its order back, that it ended a run to go", async () => {
		let running = true;
		const one = seat({
			again: () => LEAVING,
			idle: () => !running,
			aborted: () => {
				running = false;
			},
			// The turn under way ends while the order waits on it.
			asleep: () => one.ordering.turnEnded(),
		});
		const said: unknown[] = [];

		await one.ordering.order(ORDER, (...with_: unknown[]) => {
			said.push(with_[0]);
		});

		expect(one.did, "the run is ended, then the seat asked").toEqual([
			"abort",
			"again, holding 0",
		]);
		expect(said, "so the start that takes it up knows of the run").toEqual([
			true,
		]);
	});

	it("says, as it puts its order back, that it ended no run where it ended none", async () => {
		const one = seat({ again: () => LEAVING });
		const said: unknown[] = [];

		await one.ordering.order(ORDER, (...with_: unknown[]) => {
			said.push(with_[0]);
		});

		expect(said).toEqual([false]);
	});

	it("takes up the run it ended to go, where its order taken again is refused", async () => {
		const one = seat({ holding: () => "it holds a lease" });
		// As it reads back from the inbox a seat that ended a run put it in.
		const again = { ...ORDER, endedRun: true as const };

		await one.ordering.order(again, () => undefined);

		expect(one.refused).toEqual(["it holds a lease"]);
		expect(
			one.did.filter((act) => act.startsWith("carry on: ")),
			"told once to carry on where it left off",
		).toHaveLength(1);
		expect(one.did.join("\n")).toContain(
			"ended this run to go, then couldn't: it holds a lease. Nothing was carried; carry on where you left off.",
		);
	});

	it("takes up no run where its order taken again ended none", async () => {
		const one = seat({ holding: () => "it holds a lease" });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual(["it holds a lease"]);
		expect(one.did.join("\n")).not.toContain("carry on");
	});

	it("carries nothing and refuses nothing where the session reloads first", async () => {
		const reloads = { leaving: true, by: "reload" } as const;
		const one = seat({ again: () => reloads });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "its node waits on for the reload").toEqual([]);
		expect(one.did).toEqual(["again, holding 0"]);
		expect(one.told).toEqual([
			"An ordered carry to penelope by WCJQSG found this session on a harness its install has left: it reloads onto the one its install has now first, and carries from there.",
		]);
	});

	it("refuses with what its first look left to its follower to say, where nothing follows any more by the ask", async () => {
		let follows = true;
		const one = seat({
			again: () => LEAVING,
			followed: () => follows,
			behind: () =>
				"it runs harness aaaa, which its install left 60 minutes ago",
			// Its follower stops while the carry looks a second time.
			holding: (look) => {
				if (look === 2) follows = false;
				return undefined;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(
			one.refused,
			"as it was refused before any follower was asked",
		).toEqual([
			"it runs harness aaaa, which its install left 60 minutes ago; nothing follows its install any more to reload it first",
		]);
		expect(one.did, "nothing is asked or carried").toEqual([]);
		expect(one.holds(), "and it holds no door").toBe(0);
	});

	it("carries where its first look found it not behind, though nothing follows any more by the ask", async () => {
		let follows = true;
		const one = seat({
			again: () => LEAVING,
			followed: () => follows,
			behind: () => undefined,
			holding: (look) => {
				if (look === 2) follows = false;
				return undefined;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual([]);
		expect(one.did).toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});

	it("reads how far behind it is once, at its first look, so a bar passed since refuses nothing", async () => {
		let follows = true;
		let reads = 0;
		const one = seat({
			again: () => LEAVING,
			followed: () => follows,
			behind: () => {
				reads += 1;
				return reads === 1
					? undefined
					: "it runs harness aaaa, which its install left 16 minutes ago";
			},
			holding: (look) => {
				if (look === 2) follows = false;
				return undefined;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(reads, "read before the run is waited on, as it was").toBe(1);
		expect(one.refused).toEqual([]);
	});

	it("reads how far behind it is once, whatever follows it, and whether anything does once before its run is waited on", async () => {
		let reads = 0;
		let asks = 0;
		const one = seat({
			again: () => ({ leaving: false }),
			followed: () => {
				asks += 1;
				return true;
			},
			behind: () => {
				reads += 1;
				return undefined;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(reads, "the bar is judged at its first look alone").toBe(1);
		expect(asks, "at its first look, and as it comes to ask").toBe(2);
		expect(one.refused).toEqual([]);
	});

	it("refuses at its first look, its run untouched, where it is too far behind and nothing follows its install", async () => {
		const one = seat({
			again: () => LEAVING,
			followed: () => false,
			behind: () => BEHIND,
			holding: () => "it holds a lease",
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "with whatever else holds it, as ever").toEqual([
			`it holds a lease; ${BEHIND}`,
		]);
		expect(one.did, "nothing is asked, ended or carried").toEqual([]);
	});

	it("refuses at its first look though a follower offers to reload it only while that look is made", async () => {
		let follows = false;
		const one = seat({
			again: () => ({ leaving: false, by: "reload", why: "a move waits" }),
			followed: () => follows,
			behind: () => BEHIND,
			// Its follower starts while the carry reads what holds it.
			holding: () => {
				follows = true;
				return undefined;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "judged once, by what followed as it began").toEqual([
			BEHIND,
		]);
		expect(one.did, "nothing is asked or carried").toEqual([]);
	});

	it("tells its follower how far behind its first look found it", async () => {
		const one = seat({
			again: () => LEAVING,
			followed: () => true,
			behind: () => BEHIND,
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.asked).toEqual([BEHIND]);
	});

	it("tells its follower nothing of it where its first look found it inside the bar", async () => {
		const one = seat({
			again: () => ({ leaving: false }),
			followed: () => true,
			behind: () => undefined,
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.asked, "so a follower that reloads has nothing to do").toEqual([
			undefined,
		]);
		expect(one.refused).toEqual([]);
	});

	it("asks its follower to reload it where how far behind it is couldn't be read", async () => {
		const one = seat({
			again: () => LEAVING,
			followed: () => true,
			behind: () => undefined,
			unread: () => UNREAD,
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.asked, "told why, so its follower reloads it").toEqual([UNREAD]);
		expect(one.refused).toEqual([]);
		expect(one.did, "it leaves by the reload, nothing carried").toEqual([
			"again, holding 0",
		]);
	});

	it("carries on the code it runs where that couldn't be read and its follower couldn't reload it", async () => {
		const one = seat({
			again: () => ({ leaving: false, by: "reload", why: "a move waits" }),
			followed: () => true,
			behind: () => undefined,
			unread: () => UNREAD,
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.asked).toEqual([UNREAD]);
		expect(one.refused, "a doubt refuses nothing").toEqual([]);
		expect(one.did).toEqual([
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.kept[0], "why it didn't reload is kept").toBe(
			`It couldn't reload first onto the harness its install has now (a move waits), so it carries on the one it runs, though ${UNREAD}.`,
		);
	});

	it("says that it carries on unreloaded where that couldn't be read and its follower found nothing to reload it for", async () => {
		const one = seat({
			again: () => ({ leaving: false, by: "reload" }),
			followed: () => true,
			behind: () => undefined,
			unread: () => UNREAD,
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "a doubt refuses nothing").toEqual([]);
		expect(one.did).toEqual([
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.kept[0], "so its journal holds what it went on").toBe(
			`It carries on the harness it runs with nothing reloading it first, though ${UNREAD}.`,
		);
	});

	it("carries, refusing nothing, where that couldn't be read and nothing follows its install", async () => {
		const one = seat({
			again: () => LEAVING,
			followed: () => false,
			behind: () => undefined,
			unread: () => UNREAD,
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "a doubt refuses nothing").toEqual([]);
		expect(one.asked, "nothing is there to ask").toEqual([]);
		expect(one.did).toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.kept[0], "so its journal holds what it went on").toBe(
			`It carries on the harness it runs with nothing reloading it first, though ${UNREAD}.`,
		);
	});

	it("is refused for its run alone where that couldn't be read and its run doesn't end", async () => {
		let clock = 0;
		const one = seat({
			again: () => LEAVING,
			followed: () => true,
			behind: () => undefined,
			unread: () => UNREAD,
			idle: () => false,
			now: () => clock,
			asleep: () => {
				clock += 1_000;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "with no word of the doubt").toEqual([
			"its run didn't end within 10 s",
		]);
		expect(one.asked, "its follower was never asked").toEqual([]);
	});

	it("reads whether that could be read once, before its run is waited on, and not at all where it was", async () => {
		let reads = 0;
		let sleeps = 0;
		// What a read made once the run was waited on would find: by then
		// the bar may have passed, and the same install reads as behind.
		const unread = () => {
			reads += 1;
			return sleeps === 0 ? UNREAD : undefined;
		};
		const doubted = seat({
			again: () => LEAVING,
			followed: () => true,
			behind: () => undefined,
			unread,
			idle: () => sleeps >= 2,
			asleep: () => {
				sleeps += 1;
			},
		});
		await doubted.ordering.order(ORDER, () => undefined);
		const once = reads;
		const lagging = seat({
			again: () => LEAVING,
			followed: () => true,
			behind: () => BEHIND,
			unread,
		});

		await lagging.ordering.order(ORDER, () => undefined);

		expect(once, "once for the order that couldn't read it").toBe(1);
		expect(doubted.asked, "told what its first look read").toEqual([UNREAD]);
		expect(reads, "and never for the one that did").toBe(1);
		expect(lagging.asked, "which is told what was read").toEqual([BEHIND]);
	});

	it("says how far behind it is where its run doesn't end for it to reload first", async () => {
		let clock = 0;
		const one = seat({
			again: () => LEAVING,
			followed: () => true,
			behind: () => BEHIND,
			idle: () => false,
			now: () => clock,
			asleep: () => {
				clock += 1_000;
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual([
			`${BEHIND}; its run didn't end within 10 s for it to reload first`,
		]);
		expect(one.asked, "its follower was never asked").toEqual([]);
	});

	it("carries where its first look found it not too far behind, though it is so by the time its follower is asked", async () => {
		let reads = 0;
		const one = seat({
			followed: () => true,
			behind: () => {
				reads += 1;
				return reads === 1
					? undefined
					: "it runs harness aaaa, which its install left 16 minutes ago";
			},
			again: () => ({ leaving: false, by: "reload", why: "a move waits" }),
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(reads, "read before the run is waited on, as it was").toBe(1);
		expect(one.refused, "a bar passed since refuses nothing").toEqual([]);
		expect(one.did).toEqual([
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.kept[0], "why it didn't reload is kept").toBe(
			"It couldn't reload first onto the harness its install has now (a move waits), so it carries on the one it runs.",
		);
	});

	it("refuses with what its first look read where its follower stays and says why", async () => {
		const one = seat({
			followed: () => true,
			behind: () =>
				"it runs harness aaaa, which its install left 60 minutes ago",
			again: () => ({ leaving: false, by: "reload", why: "a move waits" }),
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual([
			"it runs harness aaaa, which its install left 60 minutes ago; asked to reload first, it couldn't: a move waits",
		]);
		expect(one.did, "nothing is carried").toEqual(["again, holding 0"]);
		expect(one.told.join("\n"), "nor said to carry on it").not.toContain(
			"so it carries on the one it runs",
		);
	});

	it("refuses with what its first look read where the ask itself throws", async () => {
		const one = seat({
			followed: () => true,
			behind: () =>
				"it runs harness aaaa, which its install left 60 minutes ago",
			again: () => {
				throw new Error("This extension ctx is stale.");
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual([
			"it runs harness aaaa, which its install left 60 minutes ago; asked to reload first, it couldn't: This extension ctx is stale.",
		]);
		expect(one.holds(), "and it holds no door").toBe(0);
	});

	it("refuses with what its first look read where its follower finds nothing to reload for", async () => {
		const one = seat({
			followed: () => true,
			behind: () =>
				"it runs harness aaaa, which its install left 60 minutes ago",
			again: () => ({ leaving: false }),
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "as it was refused before any was asked").toEqual([
			"it runs harness aaaa, which its install left 60 minutes ago",
		]);
		expect(one.did, "nothing is carried").toEqual(["again, holding 0"]);
	});

	it("carries as it would where the ask itself throws", async () => {
		const one = seat({
			again: () => {
				throw new Error("This extension ctx is stale.");
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual([]);
		expect(one.did.slice(1)).toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});
});
