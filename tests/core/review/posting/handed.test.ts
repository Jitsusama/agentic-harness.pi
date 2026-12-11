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
		expect(handedIn(named.flatMap((one) => handedOn(one) ?? []))).toEqual(
			named,
		);
	});

	// What a line can name is wider than what a seat reads back, and a
	// seat reads back none of a list that holds one thing out of shape:
	// so the writer hands on only what the reader takes.
	it.each([
		[
			"a host with a port",
			{ host: "git.example.com:8443", repo: "acme/world" },
		],
		[
			"a repository with a tilde",
			{ host: "git.example.com", repo: "~acme/world" },
		],
		["a repository with a percent", { repo: "acme/wor%20ld" }],
	])("says nothing of %s, which no seat would read back", (_what, change) => {
		expect(handedOn({ ...change, number: "3" })).toBeUndefined();
	});

	it("hands on the changes a seat reads back, beside one it would not", () => {
		const named = reviewsAskedFor(
			"review https://git.example.com:8443/acme/world/pull/3 and acme/tools#12",
		);

		expect(named).toHaveLength(2);
		expect(handedIn(named.flatMap((one) => handedOn(one) ?? []))).toEqual([
			{ repo: "acme/tools", number: "12" },
		]);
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
