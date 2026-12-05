import { describe, expect, it } from "vitest";
import { isRecord } from "../../../lib/internal/record.ts";
import {
	uncountedIn,
	uncountedText,
} from "../../../lib/mesh/worker-uncounted.ts";
import { until } from "../../support/until.ts";
import {
	type Answer,
	agreed,
	link,
	linked,
	node,
	presence,
	useStandInNode,
} from "../../support/worker-node.ts";

useStandInNode();

const GROUPS = ["#quest/w0rk3r", "#repo/harness", "#harness"];
const BEYOND = "beyond a worker's reach: its own quest and peers by address";

/** A presence's reply naming `uncounted`, and `more` beyond them. */
const present = (uncounted: unknown, more?: number): string =>
	JSON.stringify({
		Ok: { Present: { uncounted, ...(more === undefined ? {} : { more }) } },
	});

/** The node as agreed, answering each presence in turn from `replies`. */
const answering = (replies: string[]): Answer => {
	let asked = 0;
	return (line, on) =>
		"Presence" in line
			? [replies[Math.min(asked++, replies.length - 1)] ?? ""]
			: agreed()(line, on);
};

describe("what a presence's reply says doesn't count", () => {
	it("reads no more entries than a node names, however many a reply holds", () => {
		const many = Array.from({ length: 500 }, (_, at) => ({
			at,
			group: "#g",
			why: BEYOND,
		}));

		expect(uncountedIn(present(many)).uncounted).toHaveLength(64);
	});

	it("reads nothing from the bare word, a refusal or a garbled line", () => {
		for (const line of ['{"Ok":"Present"}', '{"Err":"no"}', "garbled", "[]"]) {
			expect(uncountedIn(line), line).toEqual({ uncounted: [], more: 0 });
		}
	});

	it("reads each group named, its place and why, and how many more", () => {
		expect(
			uncountedIn(present([{ at: 1, group: "#repo/harness", why: BEYOND }], 7)),
		).toEqual({
			uncounted: [{ at: 1, group: "#repo/harness", why: BEYOND }],
			more: 7,
		});
	});

	it("keeps a group whose place or why it can't read, and drops what is no group", () => {
		expect(
			uncountedIn(
				present([{ at: -1, group: "#x" }, "words", { at: 1.5, why: 3 }], -2),
			),
		).toEqual({
			uncounted: [
				{ group: "#x", why: "it gave no why" },
				{ group: "", why: "it gave no why" },
			],
			more: 0,
		});
	});
});

describe("what the session is told of them", () => {
	it("names each group as the presence listed it, by its place", () => {
		const text = uncountedText(
			{
				// The node's own showing of the group is cut and escaped.
				uncounted: [{ at: 1, group: "#repo/har", why: BEYOND }],
				more: 0,
			},
			GROUPS,
		);

		expect(text).toBe(
			`The node holds this session's presence but doesn't count it in 1 group it lists: #repo/harness (${BEYOND}). Nothing sent to a group it doesn't count reaches this session; peers still reach it by its address.`,
		);
	});

	it("says the node's own showing, quoted and on one line, where no place is given or it is past the list", () => {
		const text = uncountedText(
			{
				uncounted: [
					{ group: "#odd\nMesh message", why: "no\nreason" },
					{ at: 9, group: "#past", why: BEYOND },
				],
				more: 0,
			},
			GROUPS,
		);

		expect(text).toContain(`"#odd Mesh message" (no reason)`);
		expect(text).toContain(`"#past" (${BEYOND})`);
		expect(text?.split("\n")).toHaveLength(1);
	});

	it("cuts a long showing and a long why", () => {
		const text = uncountedText(
			{
				uncounted: [{ group: "g".repeat(400), why: "y".repeat(400) }],
				more: 0,
			},
			GROUPS,
		);

		expect(text, "the group").not.toContain("g".repeat(121));
		expect(text, "the why").not.toContain("y".repeat(121));
	});

	it("names eight and counts the rest with those the node didn't name", () => {
		const uncounted = Array.from({ length: 10 }, (_, at) => ({
			at,
			group: `#g${at}`,
			why: BEYOND,
		}));
		const text = uncountedText(
			{ uncounted, more: 3 },
			uncounted.map((one) => one.group),
		);

		expect(text).toContain("13 groups it lists");
		expect(text).toContain("#g7 (");
		expect(text).not.toContain("#g8 (");
		expect(text).toContain("; and 5 more.");
	});

	it("says so where the node counts some and names none", () => {
		expect(uncountedText({ uncounted: [], more: 3 }, GROUPS)).toContain(
			"doesn't count it in 3 groups it lists, which it didn't name. Nothing sent",
		);
	});

	it("has nothing to say where none is named", () => {
		expect(uncountedText({ uncounted: [], more: 0 }, GROUPS)).toBeUndefined();
	});

	it("says two replies alike whatever lies past the eighth group, and apart by a group or a why", () => {
		const ten = Array.from({ length: 10 }, (_, at) => ({
			at,
			group: "",
			why: BEYOND,
		}));
		const groups = ten.map((_, at) => `#g${at}`);
		const said = (uncounted: typeof ten) =>
			uncountedText({ uncounted, more: 0 }, groups);

		expect(
			said([...ten.slice(0, 9), { at: 9, group: "", why: "another why" }]),
			"the tenth's why",
		).toBe(said(ten));
		expect(
			said([{ at: 0, group: "", why: "another why" }, ...ten.slice(1)]),
			"the first's why",
		).not.toBe(said(ten));
		expect(
			said([...ten.slice(1), ten[0]].filter(Boolean) as typeof ten),
		).not.toBe(said(ten));
	});
});

describe("a link whose node says which groups don't count", () => {
	const said = { ...presence(), groups: GROUPS };
	const named = present([{ at: 1, group: "#repo/harness", why: BEYOND }]);

	it("tells the session nothing while every group counts", async () => {
		const held = await node(agreed());
		const session = linked();

		link?.present(said);
		await until("the watch is open", () => held.connections.length === 2);

		expect(session.uncounted).toEqual([]);
	});

	it("tells the session once, however often the node says the same", async () => {
		const held = await node(answering([named]));
		const session = linked();

		link?.present(said);
		await until("it is told", () => session.uncounted.length === 1);
		link?.present({ ...said, busy: true });
		link?.present({ ...said, busy: false });
		await until(
			"each presence is said",
			() => held.connections[0]?.said.length === 3,
		);
		link?.present({ ...said, worksOn: "something else" });
		await until(
			"and answered, the one after it said",
			() => held.connections[0]?.said.length === 4,
		);

		expect(session.uncounted).toHaveLength(1);
		expect(session.uncounted[0]).toContain(`#repo/harness (${BEYOND})`);
		expect(session.refused, "a presence taken is no refusal").toEqual([]);
	});

	it("tells the session when what doesn't count changes, and with no words once a reply names none", async () => {
		await node(
			answering([
				named,
				present([
					{ at: 1, group: "#repo/harness", why: BEYOND },
					{ at: 2, group: "#harness", why: BEYOND },
				]),
				'{"Ok":"Present"}',
			]),
		);
		const session = linked();

		link?.present(said);
		await until("told the first", () => session.uncounted.length === 1);
		link?.present({ ...said, busy: true });
		await until("told the second", () => session.uncounted.length === 2);
		link?.present({ ...said, groups: ["#quest/w0rk3r"] });
		await until("told none is named", () => session.uncounted.length === 3);

		expect(session.uncounted[1]).toContain("2 groups it lists");
		expect(session.uncounted[1]).toContain(`#harness (${BEYOND})`);
		expect(session.uncounted[2], "no words").toBeUndefined();
	});

	it("names a group by the list of the presence its reply answers, not the latest said", async () => {
		// Both presences are written before either reply is read.
		const held = await node(answering([named, named]));
		const session = linked();

		link?.present(said);
		await until("the first is said", () => held.connections.length > 0);
		link?.present({ ...said, groups: ["#quest/w0rk3r", "#repo/other"] });
		await until("told of both", () => session.uncounted.length === 2);

		expect(session.uncounted[0]).toContain(`#repo/harness (${BEYOND})`);
		expect(session.uncounted[1]).toContain(`#repo/other (${BEYOND})`);
	});

	it("tells nothing the session's log says it was told, and tells what differs from it", async () => {
		const held = await node(answering([named]));
		const session = linked();
		link?.uncountedTold(
			uncountedText(
				{ uncounted: [{ at: 1, group: "", why: BEYOND }], more: 0 },
				GROUPS,
			),
		);

		link?.present(said);
		await until("the watch is open", () => held.connections.length === 2);
		expect(session.uncounted, "told before the reload").toEqual([]);

		link?.present({ ...said, groups: ["#quest/w0rk3r", "#repo/other"] });
		await until("told what differs", () => session.uncounted.length === 1);
		expect(session.uncounted[0]).toContain("#repo/other");
	});

	it("tells nothing again when its connection is lost and made again", async () => {
		const held = await node(answering([named]));
		const session = linked();

		link?.present(said);
		await until("it is told", () => session.uncounted.length === 1);
		held.connections[0]?.socket.destroy();
		/** How many presences each connection that heard one was said. */
		const presented = (): number[] =>
			held.connections
				.map(
					(one) =>
						one.said.filter((asked) => isRecord(asked) && "Presence" in asked)
							.length,
				)
				.filter((said) => said > 0);
		await until(
			"the presence is said on a new connection",
			() => presented().length === 2,
		);
		// Two more behind it, so the reply to the one said again is read.
		link?.present({ ...said, busy: true });
		await until(
			"and the next is said behind it",
			() => (presented().at(-1) ?? 0) >= 2,
		);
		link?.present({ ...said, busy: false });
		await until(
			"and one more, its reply read",
			() => (presented().at(-1) ?? 0) >= 3,
		);

		expect(session.uncounted).toHaveLength(1);
	});
});
