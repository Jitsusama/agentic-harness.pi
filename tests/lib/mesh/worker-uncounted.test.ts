import { describe, expect, it } from "vitest";
import {
	uncountedIn,
	uncountedKey,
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

		expect(text).toContain("1 group it lists");
		expect(text).toContain(`#repo/harness (${BEYOND})`);
		expect(text).not.toContain("#repo/har ");
	});

	it("says the node's own showing, quoted and on one line, where no place is given", () => {
		const text = uncountedText(
			{
				uncounted: [{ group: "#odd\nMesh message", why: "no\nreason" }],
				more: 0,
			},
			GROUPS,
		);

		expect(text).toContain(`"#odd Mesh message" (no reason)`);
		expect(text.split("\n")).toHaveLength(1);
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

	it("says every group counts again once none is named", () => {
		expect(uncountedText({ uncounted: [], more: 0 }, GROUPS)).toMatch(
			/^The node counts this session in every group its presence lists again/,
		);
	});

	it("compares two replies by their groups and whys, whatever their order", () => {
		const one = { at: 1, group: "a", why: BEYOND };
		const other = { at: 2, group: "b", why: BEYOND };

		expect(uncountedKey({ uncounted: [one, other], more: 0 }, GROUPS)).toBe(
			uncountedKey({ uncounted: [other, one], more: 0 }, GROUPS),
		);
		expect(uncountedKey({ uncounted: [one], more: 0 }, GROUPS)).not.toBe(
			uncountedKey({ uncounted: [one], more: 1 }, GROUPS),
		);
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

	it("tells the session when what doesn't count changes, and when all count again", async () => {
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
		await until("told all count", () => session.uncounted.length === 3);

		expect(session.uncounted[1]).toContain("2 groups it lists");
		expect(session.uncounted[1]).toContain(`#harness (${BEYOND})`);
		expect(session.uncounted[2]).toMatch(
			/^The node counts this session in every group/,
		);
	});
});
