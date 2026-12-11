/**
 * The changes a typed line asks a review of cross with a start as
 * plain text, and a seat reads back only what a harness wrote.
 */

import { describe, expect, it } from "vitest";
import {
	handedIn,
	handedOn,
} from "../../../../lib/core/review/posting/handed.ts";
import { reviewsAskedFor } from "../../../../lib/core/review/posting/posting.ts";

describe("a change handed on with a start", () => {
	it("says its host, repository and number where a link named it", () => {
		expect(
			handedOn({ host: "github.com", repo: "acme/world", number: "281" }),
		).toBe("github.com acme/world#281");
	});

	it("says its repository and number alone where a label named it", () => {
		expect(handedOn({ repo: "acme/world", number: "7" })).toBe("acme/world#7");
	});

	it("reads back as the change the line named", () => {
		const named = reviewsAskedFor(
			"review https://github.com/acme/world/pull/281 and acme/tools#12",
		);

		expect(named).toHaveLength(2);
		expect(handedIn(named.map(handedOn))).toEqual(named);
	});

	it.each([
		["words", "review the launcher"],
		["a link", "https://github.com/acme/world/pull/281"],
		["a number alone", "#281"],
		["a second line", "acme/world#281\nacme/tools#12"],
		["capitals", "Acme/World#281"],
		["nothing", ""],
	])("reads back nothing of a list that holds %s", (_what, text) => {
		expect(handedIn(["acme/world#7", text])).toEqual([]);
	});
});
