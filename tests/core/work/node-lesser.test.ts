// Which claimed trees a node says lesser count as spent, once each
// session they rest on is weighed here.
import { describe, expect, it } from "vitest";
import {
	type ClaimSaid,
	claimsIn,
	judgedByNode,
	type SessionSaid,
} from "../../../lib/core/work/node-frees.ts";

/** An end the node watched leave. */
const watched: SessionSaid = { is: "ended", by: ["own", "seen", "leaving"] };
/** An end noted before the node said it watched leavings. */
const seen: SessionSaid = { is: "ended", by: ["own", "seen"] };
/** An end noted before the node said it saw sessions. */
const own: SessionSaid = { is: "ended", by: ["own"] };

/** A record said `is`, of `tree`, its sessions standing as given. */
function said(
	tree: string,
	sessions: Record<string, SessionSaid>,
	is: string,
	over: Partial<ClaimSaid> = {},
): ClaimSaid {
	return {
		claim: `${tree}.json`,
		tree,
		is,
		sessions: new Map(Object.entries(sessions)),
		...over,
	};
}

/** A record said lesser by the records `from` names: itself unless said, none for null. */
const lesser = (
	tree: string,
	sessions: Record<string, SessionSaid>,
	from: readonly string[] | null = [`${tree}.json`],
	over: Partial<ClaimSaid> = {},
) =>
	said(tree, sessions, "lesser", {
		...(from === null ? {} : { from }),
		...over,
	});

/** This machine's record of a tree cut for `sessions`. */
const record = (path: string, ...sessions: string[]) => ({ path, sessions });

/** Every path as it is written: nothing here is a link. */
const written = (path: string) => path;

/** No sign here of any session having left alive. */
const noSign = () => undefined;

/** Why the word doesn't count `/trees/a` spent, or nothing where it does. */
function why(
	answers: readonly (readonly ClaimSaid[])[],
	records: readonly { path: string; sessions: readonly string[] }[],
	leftUnseen: ((session: string, tree: string) => string | undefined) | null,
): string | undefined {
	const [judged] = judgedByNode({
		answers,
		records,
		trees: ["/trees/a"],
		real: written,
		...(leftUnseen === null ? {} : { leftUnseen }),
	});
	return judged?.why;
}

/** A reader's answer of `lines`, then its count of them. */
function answer(lines: readonly object[]): string {
	return `${[...lines, { claims: lines.length }]
		.map((line) => JSON.stringify(line))
		.join("\n")}\n`;
}

describe("a reader's lesser line", () => {
	const line = (over: object) => ({
		claim: "a.json",
		tree: "/trees/a",
		is: "lesser",
		why: "lesser",
		sessions: { s: { is: "ended", by: ["own"] } },
		...over,
	});

	it("is read with the records it names and its word of more", () => {
		const read = claimsIn(answer([line({ from: ["a.json"], more: true })]));

		expect(read?.[0]).toMatchObject({ from: ["a.json"], more: true });
	});

	it("is read with neither where it says neither", () => {
		const [read] = claimsIn(answer([line({})])) ?? [];

		expect(read?.from).toBeUndefined();
		expect(read?.more).toBeUndefined();
	});

	for (const [what, over] of [
		["names that are no text", { from: ["a.json", 7] }],
		["names that are no list", { from: "a.json" }],
		[
			"more names than a reader lists",
			{ from: Array.from({ length: 17 }, () => "a.json") },
		],
		["a word of more other than true", { from: ["a.json"], more: "yes" }],
	] as const) {
		// What isn't read of one line keeps that line's tree and no other.
		it(`reads the answer and takes ${what} as naming more than is read`, () => {
			const free = {
				claim: "b.json",
				tree: "/trees/b",
				is: "free",
				why: "ended",
				sessions: { t: { is: "ended", by: ["own", "seen", "leaving"] } },
			};

			const read = claimsIn(answer([line(over), free]));

			expect(read?.map((one) => [one.claim, one.more])).toEqual([
				["a.json", true],
				["b.json", undefined],
			]);
		});
	}

	it("reads a word of more that says false as none", () => {
		const [read] =
			claimsIn(answer([line({ from: ["a.json"], more: false })])) ?? [];

		expect(read).toMatchObject({ from: ["a.json"] });
		expect(read?.more).toBeUndefined();
	});

	it("is read with why the reader says it is so", () => {
		expect(claimsIn(answer([line({})]))?.[0]?.why).toBe("lesser");
	});

	it("is read with sixteen names", () => {
		const names = Array.from({ length: 16 }, () => "a.json");

		expect(claimsIn(answer([line({ from: names })]))?.[0]?.from).toEqual(names);
	});
});

describe("a tree said lesser, weighed here", () => {
	it("counts as spent where no session it rests on shows a sign of leaving", () => {
		const asked: string[] = [];

		const kept = why(
			[[lesser("/trees/a", { s: own, t: watched })]],
			[record("/trees/a", "s", "t")],
			(session, tree) => {
				asked.push(`${session} of ${tree}`);
				return undefined;
			},
		);

		expect(kept).toBeUndefined();
		expect(asked.sort()).toEqual(["s of /trees/a", "t of /trees/a"]);
	});

	it("is kept where nobody weighs, as before", () => {
		const kept = why(
			[[lesser("/trees/a", { s: own })]],
			[record("/trees/a", "s")],
			null,
		);

		expect(kept).toBe("the node says lesser of a record of it");
	});

	it("is kept by what the weighing says of a session", () => {
		const kept = why(
			[[lesser("/trees/a", { s: seen })]],
			[record("/trees/a", "s")],
			(session) => `a handover here names ${session}`,
		);

		expect(kept).toBe("a handover here names s");
	});

	it("is kept where its line names no record, as an older reader's does", () => {
		for (const from of [null, []]) {
			const kept = why(
				[[lesser("/trees/a", { s: own }, from)]],
				[record("/trees/a", "s")],
				noSign,
			);

			expect(kept).toBe(
				"an older node says lesser of it and names no record it is so by",
			);
		}
	});

	it("is kept where the node names more records than it lists", () => {
		const kept = why(
			[[lesser("/trees/a", { s: own }, ["/trees/a.json"], { more: true })]],
			[record("/trees/a", "s")],
			noSign,
		);

		expect(kept).toBe(
			"the node names more records it is lesser by than are read here",
		);
	});

	it("is kept where a name is no line of the answer", () => {
		const kept = why(
			[[lesser("/trees/a", { s: own }, ["gone.json"])]],
			[record("/trees/a", "s")],
			noSign,
		);

		expect(kept).toBe(
			"a record it is lesser by isn't one line of the node's answer",
		);
	});

	it("is kept where a name is two lines of the answer", () => {
		const twice = lesser("/trees/a", { s: own });

		expect(why([[twice, twice]], [record("/trees/a", "s")], noSign)).toBe(
			"a record it is lesser by isn't one line of the node's answer",
		);
	});

	// A name is looked up in the answer its line came in: another
	// node's line of that name says nothing of this one's.
	it("is kept where only another node's answer holds the name", () => {
		const kept = why(
			[
				[lesser("/trees/a", { s: own }, ["/trees/b.json"])],
				[
					said("/trees/a", { s: { is: "unknown" } }, "kept"),
					said("/trees/b", { u: own }, "lesser"),
				],
			],
			[record("/trees/a", "s")],
			noSign,
		);

		expect(kept).toBe(
			"a record it is lesser by isn't one line of the node's answer",
		);
	});

	it("is kept where a session of it ended by other than the node's rules", () => {
		for (const by of [["seen"], ["own", "leaving"], ["seat"], []]) {
			const kept = why(
				[[lesser("/trees/a", { s: { is: "ended", by } })]],
				[record("/trees/a", "s")],
				noSign,
			);

			expect(kept, by.join(",")).toBe(
				"a session of a record it is lesser by didn't end by the node's rules",
			);
		}
	});

	it("is kept where a session of it didn't end", () => {
		const kept = why(
			[[lesser("/trees/a", { s: own, t: { is: "runs" } })]],
			[record("/trees/a", "s", "t")],
			noSign,
		);

		expect(kept).toBe(
			"a session of a record it is lesser by didn't end by the node's rules",
		);
	});

	it("is kept where its record here names a session the answer doesn't", () => {
		const kept = why(
			[[lesser("/trees/a", { s: own })]],
			[record("/trees/a", "s", "later")],
			noSign,
		);

		expect(kept).toBe(
			"its records here name other sessions than the node was asked of",
		);
	});
});

describe("a tree lesser by a neighbour's record", () => {
	/** `/trees/a`, its own end watched, lesser by the tree within it. */
	const answers = (within: ClaimSaid) => [
		[lesser("/trees/a", { s: watched }, ["/trees/a/in.json"]), within],
	];
	const records = [record("/trees/a", "s"), record("/trees/a/in", "u")];

	it("weighs the neighbour's sessions with its own", () => {
		const asked: string[] = [];

		const kept = why(
			answers(lesser("/trees/a/in", { u: own })),
			records,
			(session) => {
				asked.push(session);
				return undefined;
			},
		);

		expect(kept).toBeUndefined();
		expect(asked).toContain("u");
		expect(asked).toContain("s");
	});

	it("is kept by a sign of the neighbour's session leaving", () => {
		const kept = why(
			answers(lesser("/trees/a/in", { u: own })),
			records,
			(session) => (session === "u" ? "a handover here names u" : undefined),
		);

		expect(kept).toBe("a handover here names u");
	});

	it("is kept where the named record names no session", () => {
		const kept = why(
			[
				[
					lesser("/trees/a", { s: watched }, ["far.json"]),
					lesser("/far", {}, null, { claim: "far.json" }),
				],
			],
			[record("/trees/a", "s")],
			noSign,
		);

		expect(kept).toBe("a record it is lesser by names no session");
	});

	/** `/trees/a`, its own end watched, lesser by a record far from it. */
	const byFar = (far: ClaimSaid) => [
		[lesser("/trees/a", { s: watched }, ["/far.json"]), far],
	];

	// A record far from the tree is reached by its name alone.
	it("weighs a named record that reaches no tree of its own", () => {
		const kept = why(
			byFar(lesser("/far", { v: own })),
			[record("/trees/a", "s")],
			(session) => (session === "v" ? "a handover here names v" : undefined),
		);

		expect(kept).toBe("a handover here names v");
	});

	for (const [what, stands] of [
		["still runs", { is: "runs" }],
		["stands unknown", { is: "unknown" }],
		["ended by a rule not known here", { is: "ended", by: ["own", "later"] }],
	] as const) {
		it(`is kept where a session of a named record far from it ${what}`, () => {
			const kept = why(
				byFar(lesser("/far", { v: stands })),
				[record("/trees/a", "s")],
				noSign,
			);

			expect(kept).toBe(
				"a session of a record it is lesser by didn't end by the node's rules",
			);
		});
	}

	// The node's own word to keep a record is held to, whatever its ends.
	for (const [what, over] of [
		["kept in its grace", { why: "grace" }],
		["kept and not why", {}],
	] as const) {
		it(`is kept where the node says a named record ${what}`, () => {
			const kept = why(
				byFar(said("/far", { v: own }, "kept", over)),
				[record("/trees/a", "s")],
				noSign,
			);

			expect(kept).toBe(
				"the node doesn't say lesser of a record it is lesser by",
			);
		});
	}

	it("is kept where the node says a named record free", () => {
		const kept = why(
			byFar(said("/far", { v: watched }, "free", { why: "ended" })),
			[record("/trees/a", "s")],
			noSign,
		);

		expect(kept).toBe(
			"the node doesn't say lesser of a record it is lesser by",
		);
	});

	// One a record beside it keeps is lesser in its own right still.
	it("weighs a named record kept only by another beside it", () => {
		const asked: string[] = [];

		const kept = why(
			byFar(said("/far", { v: own }, "kept", { why: "shared" })),
			[record("/trees/a", "s")],
			(session) => {
				asked.push(session);
				return undefined;
			},
		);

		expect(kept).toBeUndefined();
		expect(asked.sort()).toEqual(["s", "v"]);
	});

	// Lesser doesn't chain: the names a named record carries are its
	// own tree's business.
	it("never follows the names a named record carries", () => {
		const asked: string[] = [];

		const kept = why(
			[
				[
					lesser("/trees/a", { s: watched }, ["/near.json"]),
					lesser("/near", { u: own }, ["/far.json"]),
					lesser("/far", { v: own }),
				],
			],
			[record("/trees/a", "s")],
			(session) => {
				asked.push(session);
				return undefined;
			},
		);

		expect(kept).toBeUndefined();
		expect(asked.sort()).toEqual(["s", "u"]);
	});

	it("is kept where a record reaching it says more than lesser", () => {
		const kept = why(
			[
				[
					lesser("/trees/a", { s: own }),
					said("/trees/a/in", { u: { is: "runs" } }, "kept"),
				],
			],
			records,
			noSign,
		);

		expect(kept).toBe("the node says kept of a record of it");
	});

	// Each lesser record reaching it is weighed by its own names.
	it("weighs a lesser record within it by that record's own names", () => {
		const kept = why(
			[
				[
					lesser("/trees/a", { s: own }),
					lesser("/trees/a/in", { u: own }, ["/far.json"]),
					lesser("/far", { v: own }),
				],
			],
			records,
			(session) => (session === "v" ? "a handover here names v" : undefined),
		);

		expect(kept).toBe("a handover here names v");
	});
});

describe("a tree one node says lesser and another says nothing of", () => {
	it("counts as spent, weighed", () => {
		const kept = why(
			[
				[lesser("/trees/a", { s: own })],
				[said("/trees/a", { s: { is: "unknown" } }, "kept")],
			],
			[record("/trees/a", "s")],
			noSign,
		);

		expect(kept).toBeUndefined();
	});

	it("is still spent by the word alone where a node says free", () => {
		const kept = why(
			[[said("/trees/a", { s: watched }, "free")]],
			[record("/trees/a", "s")],
			null,
		);

		expect(kept).toBeUndefined();
	});
});
