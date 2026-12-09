/**
 * The interceptor's one setting, as the package's config holds it.
 */
import { describe, expect, it } from "vitest";
import { parseSlackReadSettings } from "../../../extensions/slack-read-interceptor/settings.ts";

describe("the Slack read interceptor's section", () => {
	it("names no workspace where it is absent or empty", () => {
		expect(parseSlackReadSettings(undefined)).toEqual({ ok: true, value: {} });
		expect(parseSlackReadSettings({})).toEqual({ ok: true, value: {} });
	});

	it("names the workspace it holds", () => {
		expect(parseSlackReadSettings({ workspace: "acme" })).toEqual({
			ok: true,
			value: { workspace: "acme" },
		});
	});

	it.each([
		["no object", "acme"],
		["a workspace that is no string", { workspace: 3 }],
		// A unit's part: no slash, and no dash to open it.
		["a workspace that is no one part", { workspace: "a/b" }],
		["a workspace that opens with a dash", { workspace: "-acme" }],
	])("is refused where it is %s", (_what, value) => {
		expect(parseSlackReadSettings(value)).toEqual({
			ok: false,
			error: expect.stringContaining("slack-read-interceptor"),
		});
	});
});
