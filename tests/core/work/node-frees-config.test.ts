/** The package config's switch for the node's word freeing a tree. */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	nodeWordFreesOn,
	SWITCHED_OFF,
} from "../../../lib/core/work/node-frees-config.ts";

let place: string;
let config: string;

beforeEach(() => {
	place = realpathSync(mkdtempSync(join(tmpdir(), "node-frees-config-")));
	config = join(place, "config.json");
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(place, { recursive: true, force: true });
});

/** A package config under `root`, as a config home, that switches it on. */
function switchedOnUnder(root: string): void {
	const folder = join(root, "pi", "agentic-harness.pi");
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, "config.json"),
		JSON.stringify({ version: 1, sections: { work: { nodeWordFrees: true } } }),
	);
}

/** A package config whose `work` section is `work`. */
function configWith(work: unknown): void {
	writeFileSync(config, JSON.stringify({ version: 1, sections: { work } }));
}

describe("whether the node's word may free a tree on this machine", () => {
	it("is on only where the work section says exactly true", async () => {
		configWith({ nodeWordFrees: true });

		expect(await nodeWordFreesOn(config), "true switches it on").toBe(true);
	});

	it("is off where the section says anything else", async () => {
		const off: boolean[] = [];
		for (const work of [
			{ nodeWordFrees: false },
			{ nodeWordFrees: "true" },
			{ nodeWordFrees: 1 },
			{ fetches: {} },
			"nodeWordFrees",
			undefined,
		]) {
			configWith(work);
			off.push(await nodeWordFreesOn(config));
		}

		expect(off).toEqual([false, false, false, false, false, false]);
	});

	it("is off where no config stands or it can't be read", async () => {
		expect(await nodeWordFreesOn(config), "no config leaves it off").toBe(
			false,
		);

		writeFileSync(config, "{ not json");

		expect(await nodeWordFreesOn(config), "a torn one leaves it off").toBe(
			false,
		);
	});

	it("is read from the home folder's config, whatever the config home says", async () => {
		const home = join(place, "home");
		vi.stubEnv("HOME", home);
		vi.stubEnv("XDG_CONFIG_HOME", join(place, "elsewhere"));
		switchedOnUnder(join(home, ".config"));

		expect(await nodeWordFreesOn(), "the home folder's switches it on").toBe(
			true,
		);
	});

	it("is off where only a config home elsewhere says true", async () => {
		const home = join(place, "home");
		vi.stubEnv("HOME", home);
		vi.stubEnv("XDG_CONFIG_HOME", join(place, "elsewhere"));
		switchedOnUnder(join(place, "elsewhere"));

		expect(
			await nodeWordFreesOn(),
			"a folder a command may write switches nothing on",
		).toBe(false);
	});

	it("names the key to turn on in what the sweep's line says", () => {
		expect(SWITCHED_OFF).toBe(
			"the package config's work.nodeWordFrees isn't true on this machine",
		);
	});
});
