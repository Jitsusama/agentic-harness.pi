// How the node's word of sessions is read, and which trees it keeps.
import { describe, expect, it } from "vitest";
import {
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

	it("reads nothing of an answer cut short of its count", () => {
		const whole = answer([line({ here: "runs" }), line({ gone: "ended" })]);
		const cut = whole.split("\n").slice(0, 1).join("\n");

		expect(standingsIn(cut), "no count at its end").toBeUndefined();
		expect(
			standingsIn(answer([line({ here: "runs" })], 2)),
			"a count of more records than it holds",
		).toBeUndefined();
	});

	it("reads nothing of an answer holding a word it doesn't know", () => {
		expect(
			standingsIn(answer([line({ odd: { is: "elsewhere" } })])),
			"a standing by a later node's word",
		).toBeUndefined();
		expect(
			standingsIn(`not json\n${JSON.stringify({ claims: 1 })}\n`),
			"a line that is no JSON",
		).toBeUndefined();
		expect(standingsIn(""), "no answer at all").toBeUndefined();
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
