/**
 * The host's section of the package's config file: the quiet collection
 * on unless it says false, the variables a launcher's provider reads
 * named only there, and a section that can't be read said in the journal
 * with the defaults kept.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hostSettings, variablesSaid } from "../../../host/service/settings.ts";

/** What a host is left with when nothing says otherwise. */
const DEFAULTS = { collectWhenQuiet: true, keyVariables: [] };

describe("the host's settings", () => {
	let dir: string;
	let path: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "host-settings-"));
		path = join(dir, "config.json");
	});
	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	function written(sections: unknown): string {
		writeFileSync(path, JSON.stringify({ version: 1, sections }));
		return path;
	}

	it("collects when quiet with no config file", async () => {
		const said: string[] = [];
		expect(await hostSettings((one) => said.push(one), path)).toEqual(DEFAULTS);
		expect(said).toEqual([]);
	});

	it("collects when quiet with a host section that doesn't say", async () => {
		expect(await hostSettings(() => {}, written({ host: {} }))).toEqual(
			DEFAULTS,
		);
	});

	it("turns the quiet collection off when the section says false", async () => {
		const settings = await hostSettings(
			() => {},
			written({ host: { collectWhenQuiet: false } }),
		);
		expect(settings).toEqual({ ...DEFAULTS, collectWhenQuiet: false });
	});

	it("keeps the default and says why when the value isn't true or false", async () => {
		const said: string[] = [];
		const settings = await hostSettings(
			(one) => said.push(one),
			written({ host: { collectWhenQuiet: "off" } }),
		);
		expect(settings).toEqual(DEFAULTS);
		expect(said).toEqual([
			expect.stringContaining("collectWhenQuiet that isn't true or false"),
		]);
	});

	it("names the variables a launcher's provider reads only where the section does", async () => {
		const settings = await hostSettings(
			() => {},
			written({
				host: {
					keyVariables: ["LAUNCHER_KEY", "OTHER_KEY"],
					launchSettingsVariable: "LAUNCHER_SETTINGS",
				},
			}),
		);
		expect(settings).toEqual({
			collectWhenQuiet: true,
			keyVariables: ["LAUNCHER_KEY", "OTHER_KEY"],
			launchSettingsVariable: "LAUNCHER_SETTINGS",
		});
	});

	it.each([
		["a keyVariables that isn't a list", { keyVariables: "LAUNCHER_KEY" }],
		["a keyVariables that isn't a list", { keyVariables: ["LAUNCHER_KEY", 3] }],
		["a keyVariables that isn't a list", { keyVariables: ["not a name"] }],
		["a launchSettingsVariable that isn't", { launchSettingsVariable: "" }],
		["a launchSettingsVariable that isn't", { launchSettingsVariable: ["A"] }],
	])(
		"keeps the defaults and says why over %s of variable names: %j",
		async (why, host) => {
			const said: string[] = [];
			const settings = await hostSettings(
				(one) => said.push(one),
				written({ host }),
			);
			expect(settings).toEqual(DEFAULTS);
			expect(said).toEqual([expect.stringContaining(why)]);
		},
	);

	it("says the names it goes by as it starts, and no value", () => {
		expect(
			variablesSaid(
				{
					collectWhenQuiet: true,
					keyVariables: ["LAUNCHER_KEY"],
					launchSettingsVariable: "LAUNCHER_SETTINGS",
				},
				["LAUNCHER_KEY", "PI_PROXY_API_KEY"],
				"/home/someone/config.json",
			),
		).toBe(
			"Each conversation's gateway key goes under LAUNCHER_KEY, PI_PROXY_API_KEY, as the host section of /home/someone/config.json names them. Its launch settings go under LAUNCHER_SETTINGS.",
		);
	});

	it("says what a host told no variable goes without, and the setting that cures it", () => {
		expect(
			variablesSaid(
				DEFAULTS,
				["PI_PROXY_API_KEY"],
				"/home/someone/config.json",
			),
		).toBe(
			"Each conversation's gateway key goes under PI_PROXY_API_KEY alone, since the host section of /home/someone/config.json names no keyVariables: a provider that reads its key from another variable reaches nothing until keyVariables names it. No conversation starts with launch settings, since no launchSettingsVariable is named there.",
		);
	});

	it("keeps the defaults and says why when the file isn't JSON", async () => {
		writeFileSync(path, "{");
		const said: string[] = [];
		expect(await hostSettings((one) => said.push(one), path)).toEqual(DEFAULTS);
		expect(said).toEqual([expect.stringContaining("Could not parse")]);
	});
});
