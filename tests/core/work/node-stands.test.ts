// How the node's word of sessions is read, and which trees it keeps.
import { describe, expect, it } from "vitest";
import {
	blindSaid,
	nodeKeepOf,
	type Standing,
	standingsIn,
	standingsTogether,
} from "../../../lib/core/work/node-stands.ts";

/** A reader's answer of `lines`, then its count of them. */
function answer(lines: readonly object[], claims = lines.length): string {
	return `${[...lines, { claims, free: 0, lesser: 0, kept: claims }]
		.map((line) => JSON.stringify(line))
		.join("\n")}\n`;
}

/** A record's line naming how each of its sessions stands. */
function line(sessions: Record<string, unknown>): object {
	return {
		claim: "a-tree.json",
		tree: "/trees/a-tree",
		is: "kept",
		why: "runs",
		sessions,
	};
}

const stands = (given: Record<string, Standing>) =>
	new Map(Object.entries(given));

describe("the line a run says of nodes the system's own reader couldn't read", () => {
	const one = [{ realm: "work", why: "its reader failed" }];
	const three = [
		...one,
		{ realm: "play", why: "its reader ran long" },
		{ realm: "rest", why: "its reader answered nothing" },
	];
	const OPENS =
		"the system's own reader couldn't read the node of realm work, so the node's word freed no tree";

	it("counts the trees the nodes read say spent and those only that node could speak for", () => {
		const said = [
			{ spent: 1, alone: 0 },
			{ spent: 2, alone: 0 },
			{ spent: 0, alone: 1 },
			{ spent: 0, alone: 3 },
			{ spent: 1, alone: 1 },
		].map((kept) => blindSaid({ nodes: one, restSaid: [] }, kept));

		expect(said).toEqual([
			`${OPENS}: 1 tree the nodes read say spent was kept for it (its reader failed)`,
			`${OPENS}: 2 trees the nodes read say spent were kept for it (its reader failed)`,
			`${OPENS}: 1 tree only it could speak for was kept for it (its reader failed)`,
			`${OPENS}: 3 trees only it could speak for were kept for it (its reader failed)`,
			`${OPENS}: 1 tree the nodes read say spent and 1 tree only it could speak for were kept for it (its reader failed)`,
		]);
	});

	it("says no claimed tree waited where none did", () => {
		expect(
			blindSaid({ nodes: one, restSaid: [] }, { spent: 0, alone: 0 }),
		).toBe(`${OPENS}: no claimed tree waited on it (its reader failed)`);
	});

	it("says what else stood in the way in place of a count", () => {
		expect(
			blindSaid(
				{ nodes: one, besides: "the switch is off" },
				{ spent: 4, alone: 4 },
			),
		).toBe(
			`${OPENS}, and would have freed none had it read it: the switch is off (its reader failed)`,
		);
	});

	it("says no count where none was taken, as where no node was read", () => {
		expect(blindSaid({ nodes: one })).toBe(`${OPENS} (its reader failed)`);
	});

	it("names each of several nodes, and each one's why", () => {
		expect(
			blindSaid(
				{ nodes: three.slice(0, 2), restSaid: [] },
				{ spent: 1, alone: 2 },
			),
		).toBe(
			"the system's own reader couldn't read the nodes of realms work and play, so the node's word freed no tree: 1 tree the nodes read say spent and 2 trees only they could speak for were kept for them (its reader failed; its reader ran long)",
		);
		expect(blindSaid({ nodes: three, besides: "the switch is off" })).toBe(
			"the system's own reader couldn't read the nodes of realms work, play and rest, so the node's word freed no tree, and would have freed none had it read them: the switch is off (its reader failed; its reader ran long; its reader answered nothing)",
		);
	});
});

describe("the node's answer of how sessions stand", () => {
	it("reads each session's standing, said under `is` or as a word", () => {
		const read = standingsIn(
			answer([
				line({ away: { is: "carried", to: "a-room" }, asleep: "parked" }),
				line({ gone: { is: "ended", since: "2026-12-01T00:00:00Z" } }),
				line({ stranger: { is: "unknown" }, here: { is: "runs" } }),
			]),
		);

		expect(read).toEqual(
			stands({
				away: "carried",
				asleep: "parked",
				gone: "ended",
				stranger: "unknown",
				here: "runs",
			}),
		);
	});

	it("reads a record that names no session as saying nothing", () => {
		expect(standingsIn(answer([line({})]))).toEqual(new Map());
	});

	it("takes the most said of a session two records name", () => {
		const read = standingsIn(
			answer([line({ twice: "unknown" }), line({ twice: "carried" })]),
		);

		expect(read).toEqual(stands({ twice: "carried" }));
	});

	it("reads an answer as the node's reader writes one", () => {
		// Lines as `Judged` and `Counts` serialise in mycelium's
		// src/claims.rs: a tree it couldn't name is null, and every line
		// has its sessions, none where the record can't be read.
		const written = [
			'{"claim":"a.json","tree":"/trees/a","is":"kept","why":"carried","sessions":{"s-1":{"is":"carried","to":"a-room"}}}',
			'{"claim":"b.json","tree":"/trees/b","is":"free","why":"ended","sessions":{"s-2":{"is":"ended","since":"2026-12-01T00:00:00Z","by":["own","seen"]}}}',
			'{"claim":"c.json","tree":null,"is":"kept","why":"unread","sessions":{}}',
			'{"claims":3,"free":1,"lesser":0,"kept":2,"runs":0,"parked":0,"carried":1,"unknown":0,"grace":0,"unjudged":0,"seat":0,"rules":0,"shared":0,"unnamed":0,"unread":1}',
		].join("\n");

		expect(standingsIn(`${written}\n`)).toEqual(
			stands({ "s-1": "carried", "s-2": "ended" }),
		);
	});

	it("takes a keeping word over an end two records say of one session", () => {
		for (const keeps of ["runs", "parked", "carried"] as const) {
			expect(
				standingsIn(answer([line({ twice: "ended" }), line({ twice: keeps })])),
				`ended, then ${keeps}`,
			).toEqual(stands({ twice: keeps }));
			expect(
				standingsIn(answer([line({ twice: keeps }), line({ twice: "ended" })])),
				`${keeps}, then ended`,
			).toEqual(stands({ twice: keeps }));
		}
	});

	it("says why of an answer cut short of its count", () => {
		const whole = answer([line({ here: "runs" }), line({ gone: "ended" })]);
		const cut = whole.split("\n").slice(0, 1).join("\n");

		expect(standingsIn(cut)).toBe("it ends with no count of its records");
		expect(standingsIn(answer([line({ here: "runs" })], 2))).toBe(
			"its count is of 2 records and it holds 1",
		);
		expect(standingsIn("")).toBe("it ends with no count of its records");
	});

	it("says which line holds a word it doesn't know, and the word", () => {
		expect(
			standingsIn(
				answer([line({ fine: "runs" }), line({ odd: { is: "elsewhere" } })]),
			),
		).toBe(
			'its line 2 says a session stands by a word not known here: "elsewhere"',
		);
	});

	it("says which line is no record's line", () => {
		expect(standingsIn(`not json\n${JSON.stringify({ claims: 1 })}\n`)).toBe(
			"its line 1 is no record's line",
		);
		expect(
			standingsIn(
				answer([line({ fine: "runs" }), { claim: "b.json", tree: "/trees/b" }]),
			),
			"a line with no sessions, which the reader always writes",
		).toBe("its line 2 is no record's line");
	});

	it("joins two nodes' answers by a keeping word over an end", () => {
		const together = standingsTogether([
			stands({ mine: "ended", theirs: "carried" }),
			stands({ mine: "parked", theirs: "ended" }),
		]);

		expect(together).toEqual(stands({ mine: "parked", theirs: "carried" }));
	});

	it("joins two nodes' answers by the most said, an end over nothing", () => {
		const together = standingsTogether([
			stands({ mine: "unknown", theirs: "runs", both: "unknown" }),
			stands({ mine: "ended", theirs: "unknown", both: "unknown" }),
		]);

		expect(together).toEqual(
			stands({ mine: "ended", theirs: "runs", both: "unknown" }),
		);
	});
});

describe("what the node's word keeps a tree by", () => {
	const none = new Set<string>();

	it("keeps one whose session runs, is parked or was carried", () => {
		expect(nodeKeepOf(["a"], stands({ a: "runs" }), none)).toBe("runs");
		expect(nodeKeepOf(["a"], stands({ a: "parked" }), none)).toBe("parked");
		expect(nodeKeepOf(["a"], stands({ a: "carried" }), none)).toBe("carried");
	});

	it("keeps one by any of its sessions, though another ended", () => {
		expect(
			nodeKeepOf(
				["gone", "away"],
				stands({ gone: "ended", away: "carried" }),
				none,
			),
		).toBe("carried");
	});

	it("keeps one the node says nothing of only where a handover marks it", () => {
		const said = stands({ left: "unknown" });

		expect(nodeKeepOf(["left"], said, new Set(["left"]))).toBe("marked");
		expect(
			nodeKeepOf(["left"], said, new Set(["another"])),
			"nothing marks it, so it is judged as before",
		).toBeUndefined();
	});

	it("keeps none whose session ended, marked or not, nor one unasked", () => {
		expect(
			nodeKeepOf(["gone"], stands({ gone: "ended" }), new Set(["gone"])),
			"an end the node knows is no leaving alive",
		).toBeUndefined();
		expect(
			nodeKeepOf(["unasked"], new Map(), new Set(["unasked"])),
			"a session no reader answered for",
		).toBeUndefined();
	});
});
