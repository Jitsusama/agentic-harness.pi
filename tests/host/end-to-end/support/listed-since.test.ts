/**
 * `listedSince`: the conversation a host lists now and didn't before,
 * whatever it listed first.
 */

import { describe, expect, it } from "vitest";
import { listedSince } from "./listed-since.ts";

describe("listedSince", () => {
	it("names the conversation a host that held none now lists", () => {
		expect(listedSince([], [{ sessionId: "new" }])).toBe("new");
	});

	// A second asking of a case finds its first asking's conversation
	// still listed, and first.
	it("passes over each the host listed before, though they come first", () => {
		expect(
			listedSince(
				["left", "older"],
				[{ sessionId: "older" }, { sessionId: "left" }, { sessionId: "new" }],
			),
		).toBe("new");
	});

	it("names none while the host lists only what it listed before", () => {
		expect(listedSince(["left"], [{ sessionId: "left" }])).toBeUndefined();
		expect(listedSince(["left"], [])).toBeUndefined();
	});
});
