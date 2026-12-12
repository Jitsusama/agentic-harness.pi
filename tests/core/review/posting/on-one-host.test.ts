/**
 * Two pages on one host: what is kept for a change by its key, which
 * holds no host, and lets a post go is held to the host as well, so
 * a word for one host's change reaches no other host's of its name.
 */

import { describe, expect, it } from "vitest";
import { onOneHost } from "../../../../lib/core/review/posting/posting.ts";

describe("two pages on one host", () => {
	const here = "https://github.com/Harbour/world/pull/12";

	it("are a change's page and the same host's page of it", () => {
		expect(onOneHost(here, `${here}/files`), "one host").toBe(true);
	});

	it("are not a page and another host's page of the same name", () => {
		expect(
			onOneHost(here, "https://git.example.com/Harbour/world/pull/12"),
			"two hosts",
		).toBe(false);
	});

	it("are taken as one where either says no host", () => {
		expect(onOneHost(here, undefined), "no second page").toBe(true);
		expect(onOneHost(undefined, here), "no first page").toBe(true);
		expect(onOneHost("not a link", here), "no host in it").toBe(true);
	});
});
