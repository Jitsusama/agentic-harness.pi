/**
 * The interceptor's one setting, as the package's config holds it.
 */
import { describe, expect, it } from "vitest";
import {
	parseSlackReadSettings,
	settledWorkspace,
} from "../../../extensions/slack-read-interceptor/settings.ts";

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

describe("the workspace a machine's config settles", () => {
	const path = "/etc/made-up/config.json";
	/** A config that loads, holding `sections`. */
	const holding =
		(sections: Record<string, unknown>, strays?: string[]) => () =>
			Promise.resolve({
				ok: true as const,
				path,
				config: { version: 1, sections },
				...(strays === undefined ? {} : { strays }),
			});

	it("is the one its section names, with nothing to say", async () => {
		const settled = await settledWorkspace(
			holding({ "slack-read-interceptor": { workspace: "acme" } }),
		);

		expect(settled).toEqual({ workspace: "acme" });
	});

	it("is none, with nothing to say, where no section is written", async () => {
		expect(await settledWorkspace(holding({}))).toEqual({});
	});

	// A machine believed set that is not looks the same as one never
	// set, unless it is said.
	it("is none, and says why, where the section is refused", async () => {
		const settled = await settledWorkspace(
			holding({ "slack-read-interceptor": { workspace: "Acme Inc" } }),
		);

		expect(settled.workspace).toBeUndefined();
		expect(settled.warning).toMatch(
			/^Slack read interceptor: the slack-read-interceptor section of \/etc\/made-up\/config\.json .*workspace must be one part of a unit.*no Slack thread is watched/,
		);
	});

	it("is none, and says why, where the config can't be read", async () => {
		const settled = await settledWorkspace(() =>
			Promise.resolve({ ok: false, path, error: `Could not parse ${path}` }),
		);

		expect(settled).toEqual({
			warning: `Slack read interceptor: Could not parse ${path}; no Slack thread is watched.`,
		});
	});

	it("says where the section is written beside the sections, not in them", async () => {
		const settled = await settledWorkspace(
			holding({}, ["slack-read-interceptor"]),
		);

		expect(settled.workspace).toBeUndefined();
		expect(settled.warning).toMatch(
			/slack-read-interceptor is written beside "sections" in \/etc\/made-up\/config\.json, not in it/,
		);
	});
});
