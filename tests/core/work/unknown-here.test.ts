/**
 * What this machine's own signs say of a claimed tree no node says
 * anything of, and what a run that went by them would do with it:
 * counted by reason, each reason read in its order.
 */

import { describe, expect, it } from "vitest";
import {
	asideWereItSpent,
	type CountAsk,
	countedHere,
	HERE_BUSY,
	HERE_CANT_SAY,
	HERE_CARRY_UNREAD,
	HERE_GUARDED,
	HERE_NEWEST,
	HERE_NO_SESSION,
	HERE_NONE_LET_GO,
	HERE_NOT_BY_CLAIM,
	HERE_TOO_SLOW,
	HERE_UNJUDGED,
	HERE_UNREAD,
	HERE_WENT,
	HERE_WOULD_ASIDE,
	type HereAsk,
	type HereKept,
	judgedHere,
	talliedHere,
} from "../../../lib/core/work/unknown-here.ts";

/** Why a session whose log is young isn't counted ended. */
const YOUNG = "a session of it wrote its log within seven days";

/** What a look says of a session whose quest never carried anything. */
const NEVER_CARRIED = "a quest that lists it holds no handover here that reads";

/** An ask of `trees`, each with one session named after it, all ended. */
function asking(
	trees: readonly string[],
	more: Partial<HereAsk> = {},
): HereAsk {
	return {
		trees,
		sessionsOf: (tree) => [`of-${tree}`],
		newest: () => false,
		notEnded: async () => new Map(),
		carried: () => undefined,
		busyAmong: async () => new Set(),
		...more,
	};
}

describe("how this machine's signs judge a tree no node says anything of", () => {
	it("counts one ended whose sessions ended and that nothing works in", async () => {
		const judged = await judgedHere(asking(["/t/one"]));

		expect([...judged.ended]).toEqual(["/t/one"]);
		expect([...judged.stays]).toEqual([]);
	});

	it("keeps a quest's newest tree of its repository, asking nothing of it", async () => {
		const asked: string[][] = [];

		const judged = await judgedHere(
			asking(["/t/newest", "/t/older"], {
				newest: (tree) => tree === "/t/newest",
				notEnded: async (sessions) => {
					asked.push([...sessions]);
					return new Map();
				},
			}),
		);

		expect([...judged.stays]).toEqual([["/t/newest", HERE_NEWEST]]);
		expect([...judged.ended]).toEqual(["/t/older"]);
		expect(asked, "only the older tree's session is asked of").toEqual([
			["of-/t/older"],
		]);
	});

	it("keeps one whose record names no session", async () => {
		const judged = await judgedHere(
			asking(["/t/one"], { sessionsOf: () => [] }),
		);

		expect([...judged.stays]).toEqual([["/t/one", HERE_NO_SESSION]]);
		expect(judged.ended.size).toBe(0);
	});

	it("keeps one for the reason a session of it isn't ended", async () => {
		const judged = await judgedHere(
			asking(["/t/young", "/t/old"], {
				notEnded: async () => new Map([["of-/t/young", YOUNG]]),
			}),
		);

		expect([...judged.stays]).toEqual([["/t/young", YOUNG]]);
		expect([...judged.ended]).toEqual(["/t/old"]);
	});

	it("keeps one where any of its sessions isn't ended, saying the first", async () => {
		const judged = await judgedHere(
			asking(["/t/one"], {
				sessionsOf: () => ["ended", "young", "parked"],
				notEnded: async () =>
					new Map([
						["parked", "a session of it is parked"],
						["young", YOUNG],
					]),
			}),
		);

		expect([...judged.stays]).toEqual([["/t/one", YOUNG]]);
	});

	it("asks of each session once, however many trees name it", async () => {
		const asked: string[][] = [];

		await judgedHere(
			asking(["/t/one", "/t/two"], {
				sessionsOf: () => ["shared"],
				notEnded: async (sessions) => {
					asked.push([...sessions]);
					return new Map();
				},
			}),
		);

		expect(asked).toEqual([["shared"]]);
	});

	it("keeps one a session of which may have left in a carry, for the look's own reason", async () => {
		const judged = await judgedHere(
			asking(["/t/carried", "/t/here"], {
				carried: (session, tree) =>
					session === "of-/t/carried" && tree === "/t/carried"
						? NEVER_CARRIED
						: undefined,
			}),
		);

		expect([...judged.stays]).toEqual([["/t/carried", NEVER_CARRIED]]);
		expect([...judged.ended]).toEqual(["/t/here"]);
	});

	it("keeps every one where nothing reads whether a session left in a carry", async () => {
		const { carried: _none, ...unweighed } = asking(["/t/one"]);

		const judged = await judgedHere(unweighed);

		expect([...judged.stays]).toEqual([["/t/one", HERE_CARRY_UNREAD]]);
		expect(judged.ended.size).toBe(0);
	});

	it("keeps one a process works in, asking only of trees whose sessions ended", async () => {
		const asked: string[][] = [];

		const judged = await judgedHere(
			asking(["/t/young", "/t/busy", "/t/still"], {
				notEnded: async () => new Map([["of-/t/young", YOUNG]]),
				busyAmong: async (trees) => {
					asked.push([...trees]);
					return new Set(["/t/busy"]);
				},
			}),
		);

		expect(judged.stays.get("/t/busy")).toBe(HERE_BUSY);
		expect([...judged.ended]).toEqual(["/t/still"]);
		expect(asked).toEqual([["/t/busy", "/t/still"]]);
	});

	it("keeps every one where the machine can't say which processes hold trees", async () => {
		const judged = await judgedHere(
			asking(["/t/one", "/t/two"], { busyAmong: async () => undefined }),
		);

		expect([...judged.stays]).toEqual([
			["/t/one", HERE_CANT_SAY],
			["/t/two", HERE_CANT_SAY],
		]);
		expect(judged.ended.size).toBe(0);
	});

	it("keeps every one where nothing reads the machine's processes", async () => {
		const { busyAmong: _unread, ...unread } = asking(["/t/one"]);

		const judged = await judgedHere(unread);

		expect([...judged.stays]).toEqual([["/t/one", HERE_CANT_SAY]]);
	});

	it("asks nothing where no tree is given", async () => {
		let asked = 0;

		const judged = await judgedHere(
			asking([], {
				notEnded: async () => {
					asked += 1;
					return new Map();
				},
				busyAmong: async () => {
					asked += 1;
					return new Set();
				},
			}),
		);

		expect(asked).toBe(0);
		expect(judged.ended.size + judged.stays.size).toBe(0);
	});
});

describe("what a sweep's count asks of this machine's signs", () => {
	/** A count of `trees`, each recorded with one session, all ended. */
	const counting = (
		trees: readonly string[],
		more: Partial<CountAsk> = {},
	): CountAsk => ({
		trees,
		records: trees.map((path) => ({ path, sessions: [`of-${path}`] })),
		real: (path) => path,
		letGo: trees,
		notEnded: async () => new Map(),
		carried: () => undefined,
		busyAmong: async () => new Set(),
		...more,
	});

	it("judges a tree its quest lets go whose session ended", async () => {
		const judged = await countedHere(counting(["/t/one"]));

		expect([...(judged?.ended ?? [])]).toEqual(["/t/one"]);
	});

	it("says nothing where no sign of this machine is read", async () => {
		const { notEnded: _none, ...unread } = counting(["/t/one"]);

		expect(await countedHere(unread)).toBeUndefined();
	});

	it("says nothing, and asks nothing, where no tree is asked of", async () => {
		let asked = 0;

		const judged = await countedHere(
			counting([], {
				notEnded: async () => {
					asked += 1;
					return new Map();
				},
			}),
		);

		expect(judged).toBeUndefined();
		expect(asked).toBe(0);
	});

	it("says the claims let none go where they name none, asking no sign", async () => {
		let asked = 0;
		const notEnded = async () => {
			asked += 1;
			return new Map<string, string>();
		};

		const unnamed = await countedHere(
			counting(["/t/one"], { letGo: undefined, notEnded }),
		);
		const none = await countedHere(
			counting(["/t/one"], { letGo: [], notEnded }),
		);

		expect([...(unnamed?.stays ?? [])]).toEqual([["/t/one", HERE_NONE_LET_GO]]);
		expect([...(none?.stays ?? [])]).toEqual([["/t/one", HERE_NONE_LET_GO]]);
		expect(
			asked,
			"no sign is read for a tree that stays whatever it says",
		).toBe(0);
	});

	it("takes for a newest a tree the claims keep while letting another go", async () => {
		const judged = await countedHere(
			counting(["/t/one", "/t/two"], { letGo: ["/t/two"] }),
		);

		expect([...(judged?.stays ?? [])]).toEqual([["/t/one", HERE_NEWEST]]);
		expect([...(judged?.ended ?? [])]).toEqual(["/t/two"]);
	});

	it("asks no sign of a tree the run took, and says it went", async () => {
		const asked: string[][] = [];

		const judged = await countedHere(
			counting(["/t/gone", "/t/here"], {
				went: new Set(["/t/gone"]),
				notEnded: async (sessions) => {
					asked.push([...sessions]);
					return new Map();
				},
			}),
		);

		expect([...(judged?.stays ?? [])]).toEqual([["/t/gone", HERE_WENT]]);
		expect([...(judged?.ended ?? [])]).toEqual(["/t/here"]);
		expect(asked).toEqual([["of-/t/here"]]);
	});

	it("asks of the sessions of a record around a tree and of one within it", async () => {
		const asked: string[][] = [];

		await countedHere(
			counting(["/t/one/src"], {
				letGo: ["/t/one/src"],
				records: [
					{ path: "/t/one/src", sessions: ["its-own"] },
					{ path: "/t/one", sessions: ["around"] },
					{ path: "/t/one/src/deep", sessions: ["within"] },
					{ path: "/t/one-more", sessions: ["beside"] },
				],
				notEnded: async (sessions) => {
					asked.push([...sessions]);
					return new Map();
				},
			}),
		);

		expect(asked).toEqual([["its-own", "around", "within"]]);
	});

	it("knows a tree let go by another spelling of its path", async () => {
		const judged = await countedHere(
			counting(["/real/one"], {
				letGo: ["/link/one"],
				records: [{ path: "/link/one", sessions: ["finished"] }],
				real: (path) => path.replace("/link/", "/real/"),
			}),
		);

		expect([...(judged?.ended ?? [])]).toEqual(["/real/one"]);
	});

	it("asks of the sessions of every record that reaches a tree", async () => {
		const asked: string[][] = [];

		await countedHere(
			counting(["/real/one"], {
				letGo: ["/real/one"],
				records: [
					{ path: "/real/one", sessions: ["first"] },
					{ path: "/link/one", sessions: ["second"] },
					{ path: "/real/other", sessions: ["another"] },
				],
				real: (path) => path.replace("/link/", "/real/"),
				notEnded: async (sessions) => {
					asked.push([...sessions]);
					return new Map();
				},
			}),
		);

		expect(asked).toEqual([["first", "second"]]);
	});

	it("keeps one whose record names no session at all", async () => {
		const judged = await countedHere(
			counting(["/t/one"], { records: [{ path: "/t/one" }] }),
		);

		expect([...(judged?.stays ?? [])]).toEqual([["/t/one", HERE_NO_SESSION]]);
	});

	it("counts every tree unread where a sign throws, and throws nothing", async () => {
		const judged = await countedHere(
			counting(["/t/one", "/t/two"], {
				notEnded: async () => {
					throw new Error("the logs' disk gave no answer");
				},
			}),
		);

		expect([...(judged?.stays ?? [])]).toEqual([
			["/t/one", HERE_UNREAD],
			["/t/two", HERE_UNREAD],
		]);
		expect(judged?.ended.size).toBe(0);
		expect(judged?.fault, "what it failed with is kept to be said").toBe(
			"the logs' disk gave no answer",
		);
	});

	it("counts every tree too slow where a sign gives no answer in the time given", async () => {
		const judged = await countedHere(
			counting(["/t/gone", "/t/one"], {
				went: new Set(["/t/gone"]),
				withinMs: 10,
				// Never answered: a disk that hangs on the logs' folder.
				notEnded: () => new Promise(() => {}),
			}),
		);

		expect([...(judged?.stays ?? [])]).toEqual([
			["/t/gone", HERE_WENT],
			["/t/one", HERE_TOO_SLOW],
		]);
		expect(judged?.ended.size).toBe(0);
		expect(judged?.fault, "nothing failed").toBeUndefined();
	});

	it("waits on a sign that answers within the time given", async () => {
		const judged = await countedHere(
			counting(["/t/one"], { withinMs: 60_000 }),
		);

		expect([...(judged?.ended ?? [])]).toEqual(["/t/one"]);
	});

	it("counts every tree unread where reading the processes throws", async () => {
		const judged = await countedHere(
			counting(["/t/one"], {
				busyAmong: async () => {
					throw new Error("no /proc");
				},
			}),
		);

		expect([...(judged?.stays ?? [])]).toEqual([["/t/one", HERE_UNREAD]]);
	});
});

/** What follows a keep's reason where its work wasn't put aside. */
const NOT_ASIDE = "; not put aside: ";

/** The reason there a standing claim gives. */
const CLAIMED = "a quest claimed it, so its work may be wanted still";

/** One tree as a run judged it, kept for `kept` by default guards. */
function judged(kept: string | undefined, more: Partial<HereKept> = {}) {
	return asideWereItSpent({
		...(kept === undefined ? {} : { kept }),
		left: false,
		byClaimAlone: false,
		notAside: NOT_ASIDE,
		claimed: CLAIMED,
		unguarded: true,
		...more,
	});
}

describe("what a run that counted such a claim spent would do with the tree", () => {
	it("would put aside one kept only for its claim", () => {
		expect(judged("only a claim keeps it", { byClaimAlone: true })).toBe(
			HERE_WOULD_ASIDE,
		);
	});

	it("would keep one a claim alone keeps that a put-aside's guard holds", () => {
		expect(
			judged("only a claim keeps it", {
				byClaimAlone: true,
				unguarded: false,
			}),
		).toBe(HERE_GUARDED);
	});

	it("would put aside one whose work stayed for the claim and nothing else", () => {
		expect(judged(`it has changes${NOT_ASIDE}${CLAIMED}`)).toBe(
			HERE_WOULD_ASIDE,
		);
	});

	it("would keep one whose words name the claim alone that a guard holds", () => {
		expect(
			judged(`it has changes${NOT_ASIDE}${CLAIMED}`, { unguarded: false }),
		).toBe(HERE_GUARDED);
	});

	it("would keep one whose work stayed for the claim and another guard", () => {
		expect(
			judged(`it has changes${NOT_ASIDE}${CLAIMED}; and its HEAD moved`),
		).toBe(HERE_GUARDED);
	});

	it("would keep one whose work stayed for a guard that isn't the claim", () => {
		expect(judged(`it has changes${NOT_ASIDE}its HEAD moved`)).toBe(
			HERE_GUARDED,
		);
	});

	it("says the claim decides nothing of one kept for no work of its own", () => {
		expect(judged("git didn't say in time")).toBe(HERE_NOT_BY_CLAIM);
	});

	it("says the claim decides nothing of one the run didn't keep", () => {
		expect(judged(undefined)).toBe(HERE_NOT_BY_CLAIM);
	});

	it("says a tree the run left was not judged, whatever else", () => {
		expect(judged(undefined, { left: true })).toBe(HERE_UNJUDGED);
		expect(
			judged("only a claim keeps it", { left: true, byClaimAlone: true }),
		).toBe(HERE_UNJUDGED);
	});
});

describe("the count of what this machine's signs say", () => {
	it("counts each reason a tree stays and each thing a run would do", () => {
		const tally = talliedHere(
			new Map([
				["/t/a", HERE_NEWEST],
				["/t/b", YOUNG],
				["/t/c", YOUNG],
			]),
			new Map([
				["/t/d", HERE_WOULD_ASIDE],
				["/t/e", HERE_WOULD_ASIDE],
				["/t/f", HERE_GUARDED],
			]),
		);

		expect(tally).toEqual({
			[HERE_NEWEST]: 1,
			[YOUNG]: 2,
			[HERE_WOULD_ASIDE]: 2,
			[HERE_GUARDED]: 1,
		});
	});

	it("says nothing where no tree was judged", () => {
		expect(talliedHere(new Map(), new Map())).toBeUndefined();
	});
});
