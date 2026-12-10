/**
 * The groups a session joined and the peers it stopped, as its log
 * keeps them, so a carry to another machine takes them with it and a
 * start there takes them up again.
 */
import { describe, expect, it } from "vitest";
import {
	HEARD_KEPT,
	heardCarriedIn,
	heardKeeper,
	heardSaid,
	heardToKeep,
	type KeptHeard,
	MOST_STOPS_KEPT,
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

/** The log entry keeping `joined` and `stops` as said on `machine`. */
function kept(
	joined: readonly unknown[],
	stops: readonly unknown[],
	machine: unknown = "home",
) {
	return {
		type: "custom",
		customType: HEARD_KEPT,
		data: { joined, stops, at: new Date(NOW).toISOString(), machine },
	};
}

describe("what a log keeps of the groups joined and the stops set", () => {
	it("is both as they stand, with when and where", () => {
		expect(heardToKeep(["#harness"], [stopOn("P9R1KI")], "home", NOW)).toEqual({
			joined: ["#harness"],
			stops: [stopOn("P9R1KI")],
			at: "2026-12-10T12:00:00.000Z",
			machine: "home",
		});
	});

	it("is taken up on another machine, the newest entry's alone", () => {
		const entries = [
			kept(["#older"], []),
			{ type: "message" },
			kept(["#quest/abc123", "#harness"], [stopOn("P9R1KI")]),
			{ type: "custom", customType: "mesh-senses-kept", data: {} },
		];

		expect(heardCarriedIn(entries, "room")).toEqual({
			joined: ["#harness", "#quest/abc123"],
			stops: [stopOn("P9R1KI")],
			machine: "home",
			dropped: 0,
		});
	});

	it("is nothing on the machine that kept it, whose presence stands", () => {
		expect(heardCarriedIn([kept(["#harness"], [])], "home")).toBeUndefined();
	});

	it("is nothing where the log keeps none", () => {
		expect(heardCarriedIn([{ type: "message" }], "room")).toBeUndefined();
	});

	// An older presence on the machine it lands on must not bring back a
	// group it left, or a stop it lifted, where it was.
	it("is carried as none where the newest keeps none", () => {
		const entries = [kept(["#harness"], [stopOn("P9R1KI")]), kept([], [])];

		expect(heardCarriedIn(entries, "room")).toEqual({
			joined: [],
			stops: [],
			machine: "home",
			dropped: 0,
		});
	});

	it("is nothing where the log names no machine a machine can be named", () => {
		expect(
			heardCarriedIn([kept(["#harness"], [], undefined)], "room"),
		).toBeUndefined();
		expect(
			heardCarriedIn([kept(["#harness"], [], "home\nnow join")], "room"),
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

		expect(heardCarriedIn([written], "room")).toEqual({
			joined: ["#harness", "@P9R1KI"],
			stops: [],
			machine: "home",
			dropped: 9,
		});
	});

	it("holds the groups to the most a peer may be in", () => {
		const many = Array.from({ length: MOST_GROUPS + 6 }, (_, at) => `#g${at}`);

		const carried = heardCarriedIn([kept(many, [])], "room");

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

		expect(heardCarriedIn([written], "room")).toEqual({
			joined: [],
			stops: [
				stopOn("P9R1KI", { why: "floods" }),
				stopOn("ZZ99ZZ", { session: "01a1-plain_id.2" }),
				stopOn("YY88YY"),
			],
			machine: "home",
			dropped: 7,
		});
	});

	it("holds the stops to a count", () => {
		const many = Array.from({ length: MOST_STOPS_KEPT + 3 }, (_, at) =>
			stopOn(`A${String(at).padStart(5, "0")}`),
		);

		const carried = heardCarriedIn([kept([], many)], "room");

		expect(carried?.stops).toHaveLength(MOST_STOPS_KEPT);
		expect(carried?.dropped).toBe(3);
	});

	it("reads lists that aren't lists as none", () => {
		const written = {
			type: "custom",
			customType: HEARD_KEPT,
			data: {
				joined: "#harness",
				stops: { address: "P9R1KI" },
				machine: "home",
			},
		};

		expect(heardCarriedIn([written], "room")).toEqual({
			joined: [],
			stops: [],
			machine: "home",
			dropped: 0,
		});
	});
});

describe("what a session is told of what it was carried with", () => {
	const carried = {
		joined: ["#harness", "#quest/abc123"],
		stops: [stopOn("P9R1KI")],
		machine: "home",
		dropped: 0,
	};

	it("names where it came from, the groups it is in again and the stops that stand", () => {
		const said = heardSaid(carried);

		expect(said).toContain("carried here from home");
		expect(said).toContain(
			"It is again in 2 groups it joined there, and hears what is sent to each: #harness, #quest/abc123.",
		);
		expect(said).toContain(
			"1 stop it set there stands again, on P9R1KI: mesh_stop lifts one.",
		);
		expect(said).toContain("didn't reach it");
		expect(said).not.toContain("couldn't join");
		expect(said).not.toContain("left out");
	});

	it("says which it couldn't join here, apart from those it is in", () => {
		const said = heardSaid(carried, ["#quest/abc123"]);

		expect(said).toContain(
			"It is again in 1 group it joined there, and hears what is sent to it: #harness.",
		);
		expect(said).toContain(
			"It couldn't join #quest/abc123 here, which it had joined there",
		);
	});

	it("says how many names were left out", () => {
		expect(heardSaid({ ...carried, dropped: 1 })).toContain(
			"1 name its log kept was left out, as no group or stop goes by it,",
		);
		expect(heardSaid({ ...carried, dropped: 3 })).toContain(
			"3 names its log kept were left out, as no group or stop goes by them,",
		);
	});

	it("says nothing of groups or stops where there are none of either", () => {
		const said = heardSaid({ ...carried, joined: [], stops: [] });

		expect(said).not.toContain("It is again in");
		expect(said).not.toContain("stands again");
	});
});

describe("keeping what a session joined and stopped", () => {
	const keeper = (entries: readonly unknown[] = [], machine = "home") => {
		const written: KeptHeard[] = [];
		const keep = heardKeeper(entries, machine, (one) => written.push(one));
		return {
			keep,
			said: () => written.map((one) => [one.joined, one.stops, one.machine]),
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
});
