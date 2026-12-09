/**
 * A recall is read within what one ask may hold, and one past it is
 * refused whole in words that name nothing it asked for.
 */

import { describe, expect, it } from "vitest";
import { recallAsk } from "../../../../lib/internal/logs/recall-ask.ts";

/** An ask in shape, with `over` laid on it. */
function ask(over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		ask: "recall",
		sessions: [{ id: "s1", all: ["gate"], any: [] }],
		most: 20,
		within: 10_000,
		...over,
	};
}

/** Why `said` is refused, or that it was not. */
function refusal(said: unknown): string {
	const read = recallAsk(said);
	return "refused" in read ? read.refused : "taken";
}

describe("a recall as it is read", () => {
	it("takes an ask in shape, its words in lower case", () => {
		const read = recallAsk(
			ask({
				sessions: [{ id: "s_1-A", all: ["Gate"], any: ["RED", "green"] }],
			}),
		);
		expect(read).toEqual({
			sessions: [{ id: "s_1-A", all: ["gate"], any: ["red", "green"] }],
			most: 20,
			within: 10_000,
		});
	});

	it("asks twenty lines and waits ten seconds where it says neither", () => {
		const read = recallAsk({
			ask: "recall",
			sessions: [{ id: "s1", any: ["x"] }],
		});
		expect(read).toEqual({
			sessions: [{ id: "s1", all: [], any: ["x"] }],
			most: 20,
			within: 10_000,
		});
	});

	it.each([
		["what is no object", "recall"],
		["another ask", ask({ ask: "carry" })],
		["no session", ask({ sessions: [] })],
		["sessions that are no list", ask({ sessions: "s1" })],
		[
			"more than 64 sessions",
			ask({
				sessions: Array.from({ length: 65 }, (_, nth) => ({
					id: `s${nth}`,
					all: ["x"],
				})),
			}),
		],
		[
			"a session twice",
			ask({
				sessions: [
					{ id: "s1", all: ["x"] },
					{ id: "s1", all: ["y"] },
				],
			}),
		],
		["an id that is a path", ask({ sessions: [{ id: "../s1", all: ["x"] }] })],
		[
			"an id past 96 letters",
			ask({ sessions: [{ id: "s".repeat(97), all: ["x"] }] }),
		],
		[
			"a session with no word",
			ask({ sessions: [{ id: "s1", all: [], any: [] }] }),
		],
		[
			"nine words",
			ask({
				sessions: [
					{
						id: "s1",
						all: ["a", "b", "c", "d", "e"],
						any: ["f", "g", "h", "i"],
					},
				],
			}),
		],
		["a word that is no text", ask({ sessions: [{ id: "s1", all: [7] }] })],
		["an empty word", ask({ sessions: [{ id: "s1", all: [""] }] })],
		["a word of two lines", ask({ sessions: [{ id: "s1", all: ["a\nb"] }] })],
		[
			"a word past 64 letters",
			ask({ sessions: [{ id: "s1", all: ["w".repeat(65)] }] }),
		],
		["words that are no list", ask({ sessions: [{ id: "s1", all: "gate" }] })],
		["a word of spaces", ask({ sessions: [{ id: "s1", all: ["  "] }] })],
		["words said as nothing", ask({ sessions: [{ id: "s1", all: null }] })],
		["lines said as nothing", ask({ most: null })],
		["a wait said as nothing", ask({ within: null })],
		["no line asked", ask({ most: 0 })],
		["21 lines", ask({ most: 21 })],
		["half a line", ask({ most: 1.5 })],
		["no time", ask({ within: 0 })],
		["past thirty seconds", ask({ within: 30_001 })],
	])("refuses %s", (_what, said) => {
		expect(refusal(said)).not.toBe("taken");
	});

	it.each([
		[
			"64 sessions",
			ask({
				sessions: Array.from({ length: 64 }, (_, nth) => ({
					id: `s${nth}`,
					all: ["x"],
				})),
			}),
		],
		[
			"an id of 96 letters",
			ask({ sessions: [{ id: "s".repeat(96), all: ["x"] }] }),
		],
		[
			"eight words",
			ask({
				sessions: [
					{ id: "s1", all: ["a", "b", "c", "d"], any: ["e", "f", "g", "h"] },
				],
			}),
		],
		[
			"a word of 64 letters",
			ask({ sessions: [{ id: "s1", all: ["w".repeat(64)] }] }),
		],
		[
			"a word of 64 characters that are each two units",
			ask({ sessions: [{ id: "s1", all: ["\u{1F600}".repeat(64)] }] }),
		],
		["a word of one letter", ask({ sessions: [{ id: "s1", all: ["x"] }] })],
		["one line", ask({ most: 1 })],
		["20 lines", ask({ most: 20 })],
		["one millisecond", ask({ within: 1 })],
		["thirty seconds", ask({ within: 30_000 })],
	])("takes %s, the most or the least one may hold", (_what, said) => {
		expect(refusal(said)).toBe("taken");
	});

	it("names in a refusal no word and no session it was asked", () => {
		const why = refusal(
			ask({
				sessions: [
					{ id: "secret-session", all: ["hunter2"] },
					{ id: "secret-session", all: ["hunter2"] },
				],
			}),
		);
		expect(why).not.toBe("taken");
		expect(why).not.toContain("secret-session");
		expect(why).not.toContain("hunter2");
	});
});
