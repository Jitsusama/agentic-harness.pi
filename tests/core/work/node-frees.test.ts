// Which claimed trees the node's word counts as spent, and which it never does.
import { describe, expect, it } from "vitest";
import {
	type ClaimSaid,
	claimsIn,
	judgedByNode,
	type SessionSaid,
	spentByNode,
	unsaidByNodes,
} from "../../../lib/core/work/node-frees.ts";

/** A reader's answer of `lines`, then its count of them. */
function answer(lines: readonly object[], claims = lines.length): string {
	return `${[...lines, { claims, free: claims, lesser: 0, kept: 0 }]
		.map((line) => JSON.stringify(line))
		.join("\n")}\n`;
}

/** An end the node watched leave. */
const watched: SessionSaid = {
	is: "ended",
	by: ["own", "seen", "leaving"],
};

/** A record said `is`, of `tree`, its sessions standing as given. */
function said(
	tree: string | undefined,
	sessions: Record<string, SessionSaid>,
	is = "free",
	claim = `${tree}.json`,
): ClaimSaid {
	return {
		claim,
		...(tree === undefined ? {} : { tree }),
		is,
		sessions: new Map(Object.entries(sessions)),
	};
}

/** This machine's record of a tree cut for `sessions`. */
const record = (path: string, ...sessions: string[]) => ({ path, sessions });

/** Every path as it is written: nothing here is a link. */
const written = (path: string) => path;

describe("a reader's answer of the tree records", () => {
	it("reads each record's tree, its word and how its sessions ended", () => {
		const read = claimsIn(
			answer([
				{
					claim: "a.json",
					tree: "/trees/a",
					is: "free",
					why: "ended",
					sessions: {
						gone: { is: "ended", since: "2026-12-01T00:00:00Z", by: ["own"] },
					},
				},
				{
					claim: "b.json",
					tree: null,
					is: "kept",
					why: "unread",
					sessions: {},
				},
			]),
		);

		expect(read).toEqual([
			{
				...said(
					"/trees/a",
					{ gone: { is: "ended", by: ["own"] } },
					"free",
					"a.json",
				),
				why: "ended",
			},
			{ ...said(undefined, {}, "kept", "b.json"), why: "unread" },
		]);
	});

	it("reads a session said as a bare word as standing by it", () => {
		const read = claimsIn(
			answer([
				{
					claim: "a.json",
					tree: "/trees/a",
					is: "kept",
					sessions: { s: "runs" },
				},
			]),
		);

		expect(read).toEqual([
			said("/trees/a", { s: { is: "runs" } }, "kept", "a.json"),
		]);
	});

	it("reads nothing of an answer whose count is of other than its lines", () => {
		const cut = answer(
			[{ claim: "a.json", tree: "/trees/a", is: "free", sessions: {} }],
			2,
		);

		expect(claimsIn(cut)).toBeUndefined();
	});

	it("reads nothing of an answer with no count at its end", () => {
		const line = {
			claim: "a.json",
			tree: "/trees/a",
			is: "free",
			sessions: {},
		};

		expect(claimsIn(`${JSON.stringify(line)}\n`)).toBeUndefined();
	});

	it("reads nothing of an answer holding a line that is no JSON", () => {
		expect(
			claimsIn(`not json\n${JSON.stringify({ claims: 1 })}\n`),
		).toBeUndefined();
	});

	it("reads nothing of an answer whose record names no sessions at all", () => {
		expect(
			claimsIn(answer([{ claim: "a.json", tree: "/trees/a", is: "free" }])),
		).toBeUndefined();
	});

	it("reads nothing of an answer whose record says no word or no name", () => {
		expect(
			claimsIn(answer([{ tree: "/trees/a", is: "free", sessions: {} }])),
		).toBeUndefined();
		expect(
			claimsIn(answer([{ claim: "a.json", tree: "/trees/a", sessions: {} }])),
		).toBeUndefined();
	});

	it("reads nothing of an empty answer", () => {
		expect(claimsIn("")).toBeUndefined();
	});
});

describe("the trees the node's word counts as spent", () => {
	it("counts one said free whose every session the node watched leave", () => {
		const spent = spentByNode({
			answers: [[said("/trees/a", { one: watched, two: watched })]],
			records: [record("/trees/a", "one", "two")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual(["/trees/a"]);
	});

	it("counts only the trees asked about that pass", () => {
		const spent = spentByNode({
			answers: [
				[
					said("/trees/a", { one: watched }),
					said("/trees/b", { two: { is: "runs" } }, "kept"),
					said("/trees/c", { three: watched }),
				],
			],
			records: [
				record("/trees/a", "one"),
				record("/trees/b", "two"),
				record("/trees/c", "three"),
			],
			trees: ["/trees/a", "/trees/b"],
			real: written,
		});

		expect(spent).toEqual(["/trees/a"]);
	});

	it.each(["lesser", "kept", "Free", ""])(
		"never counts one said %j, however its sessions read",
		(is) => {
			const spent = spentByNode({
				answers: [[said("/trees/a", { one: watched }, is)]],
				records: [record("/trees/a", "one")],
				trees: ["/trees/a"],
				real: written,
			});

			expect(spent).toEqual([]);
		},
	);

	it.each<[string, SessionSaid]>([
		[
			"by the two words an older node says",
			{ is: "ended", by: ["own", "seen"] },
		],
		["by one word", { is: "ended", by: ["own"] }],
		[
			"by the three in another order",
			{ is: "ended", by: ["seen", "own", "leaving"] },
		],
		[
			"by a fourth word too",
			{ is: "ended", by: ["own", "seen", "leaving", "more"] },
		],
		["by a room's words", { is: "ended", by: ["seat", "spoke"] }],
		["by no word", { is: "ended" }],
		["that is not an end", { is: "unknown", by: ["own", "seen", "leaving"] }],
	])("never counts one said free with a session %s", (_how, stands) => {
		const spent = spentByNode({
			answers: [[said("/trees/a", { one: watched, two: stands })]],
			records: [record("/trees/a", "one", "two")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one said free that names no session", () => {
		const spent = spentByNode({
			answers: [[said("/trees/a", {})]],
			records: [record("/trees/a")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one the answer says nothing of", () => {
		const spent = spentByNode({
			answers: [[said("/trees/b", { two: watched })]],
			records: [record("/trees/a", "one"), record("/trees/b", "two")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("counts none where no reader answered", () => {
		const spent = spentByNode({
			answers: [],
			records: [record("/trees/a", "one")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one whose record here names a session the answer doesn't", () => {
		const spent = spentByNode({
			answers: [[said("/trees/a", { one: watched })]],
			records: [record("/trees/a", "one", "since")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one whose answer names a session no record here does", () => {
		const spent = spentByNode({
			answers: [[said("/trees/a", { one: watched, stray: watched })]],
			records: [record("/trees/a", "one")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one no record here names", () => {
		const spent = spentByNode({
			answers: [[said("/trees/a", { one: watched })]],
			records: [],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one another record reaches by a link and doesn't free", () => {
		const spent = spentByNode({
			answers: [
				[
					said("/trees/a", { one: watched }),
					said("/links/to-a", { two: { is: "runs" } }, "kept"),
				],
			],
			records: [record("/trees/a", "one"), record("/links/to-a", "two")],
			trees: ["/trees/a"],
			real: (path) => (path === "/links/to-a" ? "/trees/a" : path),
		});

		expect(spent).toEqual([]);
	});

	it("counts one two records reach, each freeing it", () => {
		const spent = spentByNode({
			answers: [
				[
					said("/trees/a", { one: watched }),
					said("/links/to-a", { two: watched }),
				],
			],
			records: [record("/trees/a", "one"), record("/links/to-a", "two")],
			trees: ["/trees/a"],
			real: (path) => (path === "/links/to-a" ? "/trees/a" : path),
		});

		expect(spent).toEqual(["/trees/a"]);
	});

	it.each([
		["within it", "/trees/a/inner"],
		["around it", "/trees"],
		["at the root", "/"],
	])(
		"never counts one where a record of a tree %s isn't freed",
		(_where, other) => {
			const spent = spentByNode({
				answers: [
					[
						said("/trees/a", { one: watched }),
						said(other, { two: { is: "parked" } }, "kept"),
					],
				],
				records: [record("/trees/a", "one"), record(other, "two")],
				trees: ["/trees/a"],
				real: written,
			});

			expect(spent).toEqual([]);
		},
	);

	it("counts one beside a kept tree whose name only begins as its own", () => {
		const spent = spentByNode({
			answers: [
				[
					said("/trees/a", { one: watched }),
					said("/trees/a-longer", { two: { is: "runs" } }, "kept"),
				],
			],
			records: [record("/trees/a", "one"), record("/trees/a-longer", "two")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual(["/trees/a"]);
	});

	it("counts none while a record of the answer names no tree", () => {
		const spent = spentByNode({
			answers: [
				[
					said("/trees/a", { one: watched }),
					said(undefined, {}, "kept", "odd.json"),
				],
			],
			records: [record("/trees/a", "one")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("counts one a second node says nothing of", () => {
		const spent = spentByNode({
			answers: [
				[said("/trees/a", { one: watched })],
				[said("/trees/a", { one: { is: "unknown" } }, "kept")],
			],
			records: [record("/trees/a", "one")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual(["/trees/a"]);
	});

	it.each<[string, SessionSaid, string]>([
		["runs", { is: "runs" }, "kept"],
		["was carried", { is: "carried" }, "kept"],
		["ended by fewer words", { is: "ended", by: ["own"] }, "lesser"],
		["ended too lately", watched, "kept"],
	])(
		"never counts one whose session a second node says %s",
		(_how, stands, is) => {
			const spent = spentByNode({
				answers: [
					[said("/trees/a", { one: watched })],
					[said("/trees/a", { one: stands }, is)],
				],
				records: [record("/trees/a", "one")],
				trees: ["/trees/a"],
				real: written,
			});

			expect(spent).toEqual([]);
		},
	);

	it("never counts one every node says nothing of", () => {
		const spent = spentByNode({
			answers: [
				[said("/trees/a", { one: { is: "unknown" } }, "kept")],
				[said("/trees/a", { one: { is: "unknown" } }, "kept")],
			],
			records: [record("/trees/a", "one")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});
});

describe("each guard on the node's word, alone", () => {
	it("never counts a tree no record is of, though one within it is freed", () => {
		const spent = spentByNode({
			answers: [[said("/trees/a/inner", { two: watched })]],
			records: [record("/trees/a/inner", "two")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});

	it("never counts one a second record reaches, said free of no session", () => {
		const spent = spentByNode({
			answers: [
				[
					said("/trees/a", { one: watched }),
					said("/links/to-a", {}, "free", "the-link.json"),
				],
			],
			records: [record("/trees/a", "one"), record("/links/to-a")],
			trees: ["/trees/a"],
			real: (path) => (path === "/links/to-a" ? "/trees/a" : path),
		});

		expect(spent).toEqual([]);
	});

	it("never counts one a second node says kept of, naming no session", () => {
		const spent = spentByNode({
			answers: [
				[said("/trees/a", { one: watched })],
				[said("/trees/a", {}, "kept")],
			],
			records: [record("/trees/a", "one")],
			trees: ["/trees/a"],
			real: written,
		});

		expect(spent).toEqual([]);
	});
});

describe("why the node's word counts a tree unspent", () => {
	/** Why the one tree asked of isn't spent. */
	function why(
		answers: readonly (readonly ClaimSaid[])[],
		sessions: readonly string[] = ["one"],
	): string | undefined {
		const [judged] = judgedByNode({
			answers,
			records: [{ path: "/trees/a", sessions }],
			trees: ["/trees/a"],
			real: written,
		});
		return judged?.why;
	}

	it("says nothing of a tree it counts spent", () => {
		expect(why([[said("/trees/a", { one: watched })]])).toBeUndefined();
	});

	it("names the record that names no tree, which may be of any", () => {
		expect(
			why([
				[
					said("/trees/a", { one: watched }),
					said(undefined, {}, "kept", "torn.json"),
				],
			]),
		).toBe("the record torn.json names no tree, so it may be of any");
	});

	it("says the node says nothing of a record of it", () => {
		expect(why([[said("/trees/b", { two: watched })]])).toBe(
			"the node says nothing of a record of it",
		);
	});

	it("says the word the node says of it where that isn't free", () => {
		expect(why([[said("/trees/a", { one: watched }, "lesser")]])).toBe(
			"the node says lesser of a record of it",
		);
		expect(why([[said("/trees/a", { one: { is: "runs" } }, "kept")]])).toBe(
			"the node says kept of a record of it",
		);
	});

	it("says the node didn't watch a session leave", () => {
		expect(
			why([[said("/trees/a", { one: { is: "ended", by: ["own", "seen"] } })]]),
		).toBe("the node didn't watch a session of it leave");
	});

	it("says no node says it free where every node says nothing", () => {
		expect(why([[said("/trees/a", { one: { is: "unknown" } }, "kept")]])).toBe(
			"no node says a record of it free",
		);
	});

	it("says its records here name other sessions", () => {
		expect(why([[said("/trees/a", { one: watched })]], ["one", "two"])).toBe(
			"its records here name other sessions than the node was asked of",
		);
	});
});

describe("the trees every node says nothing of", () => {
	/** A record's line of `tree` whose one session the node knows nothing of. */
	const nothing = (tree: string, claim: string, session = "old") =>
		said(tree, { [session]: { is: "unknown" } }, "kept", claim);
	/** A record's line of `tree` whose one session the node says runs. */
	const running = (tree: string, claim: string) =>
		said(tree, { live: { is: "runs" } }, "kept", claim);
	const asked = (lines: readonly ClaimSaid[], trees = ["/trees/a"]) =>
		unsaidByNodes({ answers: [lines], trees, real: written });

	it("names a tree whose every record's line says nothing of its sessions", () => {
		expect(
			asked([
				nothing("/trees/a", "one.json"),
				nothing("/trees/a", "two.json", "older"),
			]),
		).toEqual(["/trees/a"]);
	});

	it("names none a second record's line says a session of runs", () => {
		const lines = [
			nothing("/trees/a", "one.json"),
			running("/trees/a", "two.json"),
		];

		expect(asked(lines), "the silent record read first").toEqual([]);
		expect(asked([...lines].reverse()), "and read last").toEqual([]);
		expect(
			judgedByNode({
				answers: [lines],
				records: [record("/trees/a", "old", "live")],
				trees: ["/trees/a"],
				real: written,
			}),
			"where the word's own reason stops at the silent record",
		).toEqual([{ tree: "/trees/a", why: "no node says a record of it free" }]);
	});

	it("names none another node says more of than nothing", () => {
		expect(
			unsaidByNodes({
				answers: [
					[nothing("/trees/a", "one.json")],
					[running("/trees/a", "one.json")],
				],
				trees: ["/trees/a"],
				real: written,
			}),
		).toEqual([]);
	});

	it("names none a record around it or within it is said more of", () => {
		expect(
			asked(
				[
					nothing("/trees/a", "one.json"),
					running("/trees/a/src", "within.json"),
					nothing("/trees/b/src", "inner.json"),
					running("/trees/b", "around.json"),
				],
				["/trees/a", "/trees/b/src"],
			),
		).toEqual([]);
	});

	it("names none a node frees a record of", () => {
		expect(
			asked([
				nothing("/trees/a", "one.json"),
				said("/trees/a", { gone: watched }, "free", "two.json"),
			]),
		).toEqual([]);
	});

	it("names none no line is of itself", () => {
		expect(asked([nothing("/trees/a/src", "within.json")])).toEqual([]);
		expect(asked([])).toEqual([]);
	});

	it("names none a record of which names no session", () => {
		expect(
			asked([
				nothing("/trees/a", "one.json"),
				said("/trees/a", {}, "kept", "two.json"),
			]),
		).toEqual([]);
	});

	it("names none while a record names no tree, as it may be of any", () => {
		expect(
			asked([
				nothing("/trees/a", "one.json"),
				said(undefined, { old: { is: "unknown" } }, "kept", "nowhere.json"),
			]),
		).toEqual([]);
	});

	it("knows a tree by another spelling of its path", () => {
		expect(
			unsaidByNodes({
				answers: [[nothing("/link/a", "one.json")]],
				trees: ["/trees/a"],
				real: (path) => path.replace("/link/", "/trees/"),
			}),
		).toEqual(["/trees/a"]);
	});
});
