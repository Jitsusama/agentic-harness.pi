/**
 * The groups a session joined and the peers it stopped, as its log
 * keeps them, so a carry to another machine takes them with it, and
 * what a start there may take up of them.
 */
import { describe, expect, it } from "vitest";
import {
	type CarriedHeard,
	HEARD_KEPT,
	heardCarriedIn,
	heardKeeper,
	heardSaid,
	heardToKeep,
	type KeptHeard,
	MOST_STOPS_KEPT,
	type TakenUp,
} from "../../../lib/mesh/heard-kept.ts";
import { MOST_GROUPS } from "../../../lib/mesh/presence.ts";
import type { Stop } from "../../../lib/mesh/stop.ts";

const NOW = Date.parse("2026-12-10T12:00:00.000Z");

/** A stop set on 10 December on the peer at `address`. */
const stopOn = (address: string, more: Partial<Stop> = {}): Stop => ({
	address,
	at: "2026-12-10T09:00:00.000Z",
	...more,
});

/** The session that starts, and that kept an entry unless it says otherwise. */
const OWN = "01a1-own";

/** Another session, as the one a log was forked from. */
const ANOTHER = "01a1-another";

/** In place of a session: the entry names none. */
const UNNAMED = Symbol("names no session");

/**
 * The log entry keeping `joined` and `stops` as said on `machine`
 * by the session `by`, or naming none where that is {@link UNNAMED}.
 */
function kept(
	joined: unknown,
	stops: unknown,
	machine: unknown = "home",
	by: unknown = OWN,
) {
	return {
		type: "custom",
		customType: HEARD_KEPT,
		data: {
			joined,
			stops,
			at: new Date(NOW).toISOString(),
			machine,
			...(by === UNNAMED ? {} : { session: by }),
		},
	};
}

/** A start on a machine the session arrived at from home, with no presence of it there. */
const FROM_HOME = { session: OWN, stood: false, arrivedFrom: () => "home" };

/** A start on home, where the session has no presence left. */
const GONE_AT_HOME = {
	session: OWN,
	stood: false,
	arrivedFrom: () => undefined,
};

/** What a start on `room`, arrived from home, reads of `entries`. */
const carriedTo = (entries: readonly unknown[]) =>
	heardCarriedIn(entries, "room", FROM_HOME);

describe("what a log keeps of the groups joined and the stops set", () => {
	it("is both as they stand, with when, where and by which session", () => {
		expect(
			heardToKeep(["#harness"], [stopOn("P9R1KI")], "home", "s-own", NOW),
		).toEqual({
			joined: ["#harness"],
			stops: [stopOn("P9R1KI")],
			at: "2026-12-10T12:00:00.000Z",
			machine: "home",
			session: "s-own",
		});
	});

	it("is read as carried on the machine it arrived at from the one that kept it, the newest entry's alone", () => {
		const entries = [
			kept(["#older"], []),
			{ type: "message" },
			kept(["#quest/abc123", "#harness"], [stopOn("P9R1KI")]),
			{ type: "custom", customType: "mesh-senses-kept", data: {} },
		];

		expect(carriedTo(entries)).toEqual({
			joined: ["#harness", "#quest/abc123"],
			stops: [stopOn("P9R1KI")],
			machine: "home",
			dropped: 0,
			from: "carried",
			known: false,
		});
	});

	// A pi that keeps none may have run it on a machine between, so the
	// newest entry need not be what it left the last one with.
	it.each([
		["records no arrival of it", undefined],
		["records its arrival from another", "a-third"],
	])("is read as untold where this machine %s", (_what, from) => {
		const read = heardCarriedIn([kept(["#harness"], [])], "room", {
			session: OWN,
			stood: false,
			arrivedFrom: () => from,
		});

		expect(read).toMatchObject({ joined: ["#harness"], from: "untold" });
	});

	it("is nothing on the machine that kept it, where its presence stands", () => {
		const read = heardCarriedIn([kept(["#harness"], [])], "home", {
			session: OWN,
			stood: true,
			arrivedFrom: () => {
				throw new Error("no arrival is read for the machine that kept it");
			},
		});

		expect(read).toBeUndefined();
	});

	it("is read as gone on the machine that kept it, where no presence of it is left", () => {
		const read = heardCarriedIn([kept(["#harness"], [])], "home", {
			session: OWN,
			stood: false,
			arrivedFrom: () => {
				throw new Error("no arrival is read for the machine that kept it");
			},
		});

		expect(read).toMatchObject({
			joined: ["#harness"],
			from: "gone",
			known: true,
		});
	});

	// pi forks a session by copying its log under a new id, so a fork's
	// log holds every entry of the one it forked from.
	it("is nothing where the newest entry names another session, on the machine that kept it or any other", () => {
		const entries = [
			kept(["#older"], []),
			kept(["#harness"], [stopOn("P9R1KI")], "home", ANOTHER),
		];

		expect(heardCarriedIn(entries, "home", GONE_AT_HOME)).toBeUndefined();
		expect(carriedTo(entries)).toBeUndefined();
		expect(
			heardCarriedIn(entries, "room", { ...FROM_HOME, arrivedFrom: () => "x" }),
		).toBeUndefined();
	});

	it("is read where the newest entry names the session its log rolled over from", () => {
		const entries = [kept(["#harness"], [], "home", ANOTHER)];

		expect(
			heardCarriedIn(entries, "home", { ...GONE_AT_HOME, previous: ANOTHER }),
		).toMatchObject({ joined: ["#harness"], from: "gone" });
		expect(
			heardCarriedIn(entries, "room", { ...FROM_HOME, previous: ANOTHER }),
		).toMatchObject({ joined: ["#harness"], from: "carried" });
	});

	// The machine that kept it can't tell a fork's log from its own
	// session's by an entry that names none, so it is no ground for
	// joining; unread, a session would lose its groups and nobody know.
	it("is read as unnamed on the machine that kept it where the entry names no session, a presence standing or not, and on another as before", () => {
		const entries = [kept(["#harness"], [], "home", UNNAMED)];

		expect(heardCarriedIn(entries, "home", GONE_AT_HOME)).toMatchObject({
			joined: ["#harness"],
			from: "unnamed",
		});
		expect(
			heardCarriedIn(entries, "home", { ...GONE_AT_HOME, stood: true }),
			"a presence may stand that an untold start left",
		).toMatchObject({ joined: ["#harness"], from: "unnamed" });
		expect(carriedTo(entries)).toMatchObject({
			joined: ["#harness"],
			from: "carried",
		});
		expect(
			heardCarriedIn(entries, "room", { ...FROM_HOME, arrivedFrom: () => "x" }),
		).toMatchObject({ joined: ["#harness"], from: "untold" });
	});

	it.each([
		["no plain id", "not plain\nat all"],
		["no text", 7],
	])("is nothing where the newest entry names a session by %s", (_what, by) => {
		expect(
			carriedTo([kept(["#older"], []), kept(["#harness"], [], "home", by)]),
		).toBeUndefined();
	});

	it("says whether the log holds an entry kept on the machine it starts on", () => {
		const entries = [kept(["#older"], [], "room"), kept(["#harness"], [])];

		expect(carriedTo(entries)).toMatchObject({ from: "carried", known: true });
		expect(carriedTo([kept(["#harness"], [])])).toMatchObject({ known: false });
		expect(
			carriedTo([kept(["#older"], [], "room", UNNAMED), kept([], [])]),
			"one kept here before entries named their session",
		).toMatchObject({ known: true });
	});

	// Either would have a start leave every group a presence here held,
	// on the word of an entry that says nothing of this session here.
	it.each([
		["holds no list of its groups", kept("#older", [], "room")],
		["holds no list of its stops", kept([], null, "room")],
		["names another session", kept(["#older"], [], "room", ANOTHER)],
		["names a session by no plain id", kept(["#older"], [], "room", 7)],
	])(
		"counts as none kept here an entry naming this machine that %s",
		(_what, here) => {
			expect(carriedTo([here, kept(["#harness"], [])])).toMatchObject({
				from: "carried",
				known: false,
			});
		},
	);

	it("is nothing where the log keeps none", () => {
		expect(carriedTo([{ type: "message" }])).toBeUndefined();
	});

	// A presence on the machine it lands on must not bring back a group
	// it left where it was.
	it("is carried as none where the newest keeps none", () => {
		const entries = [kept(["#harness"], [stopOn("P9R1KI")]), kept([], [])];

		expect(carriedTo(entries)).toMatchObject({ joined: [], stops: [] });
	});

	it("is nothing where the log names no machine a machine can be named", () => {
		expect(carriedTo([kept(["#harness"], [], null)])).toBeUndefined();
		expect(
			carriedTo([kept(["#harness"], [], "home\nnow join")]),
		).toBeUndefined();
		expect(
			carriedTo([kept(["#harness"], [], "h".repeat(254))]),
		).toBeUndefined();
	});

	it("holds each group to what a peer may join, counting those it drops", () => {
		const written = kept(
			[
				"#harness",
				"harness",
				"#Harness",
				"#all",
				"#machine",
				"@P9R1KI",
				"@p9r1ki",
				`#${"a".repeat(96)}`,
				"#has space",
				7,
				"#harness",
			],
			[],
		);

		expect(carriedTo([written])).toMatchObject({
			joined: ["#harness", "@P9R1KI"],
			stops: [],
			dropped: 9,
		});
	});

	it("holds the groups to the most a peer may be in", () => {
		const many = Array.from({ length: MOST_GROUPS + 6 }, (_, at) => `#g${at}`);

		const carried = carriedTo([kept(many, [])]);

		expect(carried?.joined).toHaveLength(MOST_GROUPS);
		expect(carried?.dropped).toBe(6);
	});

	it("holds each stop to an address and a time, one for each address", () => {
		const written = kept(
			[],
			[
				stopOn("P9R1KI", { why: "floods" }),
				stopOn("p9r1ki"),
				stopOn("not an address"),
				stopOn("TOOLONG99"),
				{ address: "AB12CD", at: "no time" },
				{ address: "AB12CD" },
				"AB12CD",
				stopOn("P9R1KI", { why: "again" }),
				stopOn("ZZ99ZZ", { session: "01a1-plain_id.2" }),
				stopOn("YY88YY", { session: "not plain\nat all" }),
			],
		);

		expect(carriedTo([written])).toMatchObject({
			joined: [],
			stops: [
				stopOn("P9R1KI", { why: "floods" }),
				stopOn("ZZ99ZZ", { session: "01a1-plain_id.2" }),
				stopOn("YY88YY"),
			],
			dropped: 7,
		});
	});

	it("holds the stops to a count", () => {
		const many = Array.from({ length: MOST_STOPS_KEPT + 3 }, (_, at) =>
			stopOn(`A${String(at).padStart(5, "0")}`),
		);

		const carried = carriedTo([kept([], many)]);

		expect(carried?.stops).toHaveLength(MOST_STOPS_KEPT);
		expect(carried?.dropped).toBe(3);
	});

	// Read as none, such an entry would have a start leave every group
	// a presence held, on the word of an entry that says nothing.
	it.each([
		["its groups", kept("#harness", [])],
		["its stops", kept([], { address: "P9R1KI" })],
		["either", kept(undefined, undefined)],
	])(
		"is nothing where the newest entry holds no list of %s",
		(_what, written) => {
			expect(carriedTo([kept(["#older"], []), written])).toBeUndefined();
		},
	);
});

describe("what a session is told of what its log kept", () => {
	const carried: CarriedHeard = {
		joined: ["#harness", "#quest/abc123"],
		stops: [stopOn("P9R1KI")],
		machine: "home",
		dropped: 0,
		from: "carried",
		known: true,
	};
	const taken: TakenUp = {
		refused: [],
		left: [],
		stayed: [],
		unset: ["P9R1KI"],
		standing: [],
	};

	it("names where it came from, the groups it is in again and the stops that aren't set", () => {
		expect(heardSaid(carried, taken)).toBe(
			"This session was carried here from home. It is again in 2 groups it joined there, and hears what is sent to each: #harness, #quest/abc123. 1 stop it set there is not set here, on P9R1KI: mesh_stop sets one again, and tells that peer. What was sent to those groups while it was carried didn't reach it; mesh_read shows what did. mesh_groups says what it is in.",
		);
	});

	it("says which it couldn't join here, apart from those it is in", () => {
		const said = heardSaid(carried, { ...taken, refused: ["#quest/abc123"] });

		expect(said).toContain(
			"It is again in 1 group it joined there, and hears what is sent to it: #harness.",
		);
		expect(said).toContain(
			"It couldn't join #quest/abc123 here, which it had joined there: mesh_join says why for each.",
		);
		expect(said).toContain("What was sent to that group while it was carried");
	});

	it("says which groups it left here, which stayed, and which stops still stand here", () => {
		const said = heardSaid(
			{ ...carried, joined: [], stops: [] },
			{
				refused: [],
				left: ["#a", "#b"],
				stayed: ["#c"],
				unset: [],
				standing: ["ZZ99ZZ", "YY88YY"],
			},
		);

		expect(said).toBe(
			"This session was carried here from home. It left 2 groups it was in here before, which its log from there doesn't hold: #a, #b. It is still in 1 group it joined here before, which its log never kept: #c; mesh_leave leaves one. 2 stops its presence here set before still stand, on ZZ99ZZ, YY88YY, which its log from there doesn't hold: mesh_stop lifts one. mesh_groups says what it is in.",
		);
	});

	it("says how many names were left out", () => {
		expect(heardSaid({ ...carried, dropped: 1 }, taken)).toContain(
			"1 name its log kept was left out, as no group or stop goes by it,",
		);
		expect(heardSaid({ ...carried, dropped: 3 }, taken)).toContain(
			"3 names its log kept were left out, as no group or stop goes by them,",
		);
	});

	it("says nothing where there is nothing to tell of", () => {
		const none = { ...carried, joined: [], stops: [] };
		const nothing = { ...taken, unset: [] };

		expect(heardSaid(none, nothing)).toBeUndefined();
		expect(heardSaid({ ...none, from: "gone" }, nothing)).toBeUndefined();
		expect(heardSaid({ ...none, from: "untold" }, nothing)).toBeUndefined();
		expect(heardSaid({ ...none, from: "unnamed" }, nothing)).toBeUndefined();
	});

	it("says of a presence that was gone what it took up from its log and which stops aren't set", () => {
		expect(
			heardSaid(
				{ ...carried, from: "gone" },
				{ ...taken, refused: ["#quest/abc123"] },
			),
		).toBe(
			"This session's presence on this machine was gone when it started, so what its log last kept here was read. It is again in 1 group it had joined, and hears what is sent to it: #harness. It couldn't join #quest/abc123, which it had joined: mesh_join says why for each. 1 stop it had set is not set now, on P9R1KI: mesh_stop sets one again, and tells that peer. What was sent to that group while it had no presence didn't reach it; mesh_read shows what did. mesh_groups says what it is in.",
		);
	});

	it("names the groups and stops it took none of, where nothing says it was carried from where they were kept", () => {
		expect(
			heardSaid(
				{ ...carried, from: "untold", dropped: 2 },
				{ ...taken, refused: ["#harness", "#quest/abc123"] },
			),
		).toBe(
			"This session's log last kept its groups and stops on home, and nothing on this machine says it was carried here from there, so none was taken up. It had joined #harness, #quest/abc123 there: mesh_join joins one. It had stopped P9R1KI there: mesh_stop sets one again, and tells that peer. 2 names its log kept were left out, as no group or stop goes by them, or more were kept than a peer may hold. mesh_groups says what it is in.",
		);
	});

	it("names of those only the groups it isn't in and the stops that don't stand here, and says nothing where all do", () => {
		const untold: CarriedHeard = { ...carried, from: "untold" };

		expect(
			heardSaid(untold, { ...taken, refused: ["#quest/abc123"], unset: [] }),
		).toBe(
			"This session's log last kept its groups and stops on home, and nothing on this machine says it was carried here from there, so none was taken up. It had joined #quest/abc123 there: mesh_join joins one. mesh_groups says what it is in.",
		);
		expect(heardSaid(untold, { ...taken, unset: [] })).toBeUndefined();
	});

	it("names the groups and stops an entry naming no session holds, as taken up by none, and says nothing where all stand", () => {
		const unnamed: CarriedHeard = { ...carried, from: "unnamed", dropped: 1 };

		expect(
			heardSaid(unnamed, {
				...taken,
				refused: ["#harness", "#quest/abc123"],
			}),
		).toBe(
			"This session's log last kept its groups and stops on this machine without naming the session that kept them, so none was taken up: a session forked from another starts with that one's log, and they may be that one's. Its log holds as joined #harness, #quest/abc123, which it is not in: mesh_join joins one. Its log holds as stopped P9R1KI, which no stop stands on: mesh_stop sets one again, and tells that peer. 1 name its log kept was left out, as no group or stop goes by it, or more were kept than a peer may hold. mesh_groups says what it is in.",
		);
		expect(
			heardSaid({ ...unnamed, dropped: 0 }, { ...taken, unset: [] }),
		).toBeUndefined();
	});
});

describe("keeping what a session joined and stopped", () => {
	const keeper = (entries: readonly unknown[] = [], machine = "home") => {
		const written: KeptHeard[] = [];
		const keep = heardKeeper(entries, machine, OWN, (one) => written.push(one));
		return {
			keep,
			said: () => written.map((one) => [one.joined, one.stops, one.machine]),
			by: () => written.map((one) => one.session),
		};
	};

	it("writes each change of either", () => {
		const { keep, said } = keeper();

		keep(["#harness"], []);
		keep(["#harness"], [stopOn("P9R1KI")]);
		keep([], [stopOn("P9R1KI")]);

		expect(said()).toEqual([
			[["#harness"], [], "home"],
			[["#harness"], [stopOn("P9R1KI")], "home"],
			[[], [stopOn("P9R1KI")], "home"],
		]);
	});

	it("writes nothing for the same again, in whatever order the groups come", () => {
		const { keep, said } = keeper();

		keep(["#a", "#b"], []);
		keep(["#b", "#a"], []);

		expect(said()).toHaveLength(1);
	});

	it("writes nothing for a session that holds none and never kept any", () => {
		const { keep, said } = keeper();

		keep([], []);

		expect(said()).toEqual([]);
	});

	it("writes nothing where the log's newest already keeps the same here", () => {
		const { keep, said } = keeper([kept(["#harness"], [stopOn("P9R1KI")])]);

		keep(["#harness"], [stopOn("P9R1KI")]);

		expect(said()).toEqual([]);
	});

	it("keeps again as said here what another machine kept", () => {
		const { keep, said } = keeper([kept(["#harness"], [], "room")]);

		keep(["#harness"], []);

		expect(said()).toEqual([[["#harness"], [], "home"]]);
	});

	it("writes that it holds none now where the log kept some here", () => {
		const { keep, said } = keeper([kept(["#harness"], [])]);

		keep([], []);

		expect(said()).toEqual([[[], [], "home"]]);
	});

	it("names the session that keeps it in each entry", () => {
		const { keep, by } = keeper();

		keep(["#harness"], []);

		expect(by()).toEqual([OWN]);
	});

	// A fork's log holds the entries of the one it forked from, which
	// say nothing of the fork: so it keeps its own, and holds none
	// until it joins one.
	it.each([
		["another session", ANOTHER],
		["no session", UNNAMED],
	])(
		"keeps as its own what the newest entry keeps naming %s, also where it holds none",
		(_what, other) => {
			const same = keeper([kept(["#harness"], [], "home", other)]);
			const none = keeper([kept([], [], "home", other)]);

			same.keep(["#harness"], []);
			none.keep([], []);

			expect(same.said()).toEqual([[["#harness"], [], "home"]]);
			expect(same.by()).toEqual([OWN]);
			expect(none.said()).toEqual([[[], [], "home"]]);
			expect(none.by()).toEqual([OWN]);
		},
	);
});
