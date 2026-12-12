/** The package config's switch for the node's word freeing a tree. */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	nodeWordFreesFile,
	nodeWordFreesOn,
	SWITCHED_OFF,
} from "../../../lib/core/work/node-frees-config.ts";
import { READ_ONLY } from "../../../lib/internal/fence/fence-home.ts";

let place: string;
let home: string;

beforeEach(() => {
	place = realpathSync(mkdtempSync(join(tmpdir(), "node-frees-config-")));
	home = join(place, "home");
	mkdirSync(home);
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(place, { recursive: true, force: true });
});

/** A package config at `file` whose `work` section is `work`. */
function configAt(file: string, work: unknown): void {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify({ version: 1, sections: { work } }));
}

/** A package config under `root`, as a config home, that switches it on. */
function switchedOnUnder(root: string): void {
	configAt(join(root, "pi", "agentic-harness.pi", "config.json"), {
		nodeWordFrees: true,
	});
}

describe("whether the node's word may free a tree on this machine", () => {
	it("is on only where the work section says exactly true", async () => {
		configAt(nodeWordFreesFile(home), { nodeWordFrees: true });

		expect(await nodeWordFreesOn(home), "true switches it on").toBe(true);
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
			configAt(nodeWordFreesFile(home), work);
			off.push(await nodeWordFreesOn(home));
		}

		expect(off).toEqual([false, false, false, false, false, false]);
	});

	it("is off where no config stands or it can't be read", async () => {
		expect(await nodeWordFreesOn(home), "no config leaves it off").toBe(false);

		mkdirSync(dirname(nodeWordFreesFile(home)), { recursive: true });
		writeFileSync(nodeWordFreesFile(home), "{ not json");

		expect(await nodeWordFreesOn(home), "a torn one leaves it off").toBe(false);
	});

	it("is read from the home folder's config, whatever the config home says", async () => {
		vi.stubEnv("HOME", home);
		vi.stubEnv("XDG_CONFIG_HOME", join(place, "elsewhere"));
		switchedOnUnder(join(home, ".config"));

		expect(await nodeWordFreesOn(), "the home folder's switches it on").toBe(
			true,
		);
	});

	it("is off where only a config home elsewhere says true", async () => {
		vi.stubEnv("HOME", home);
		vi.stubEnv("XDG_CONFIG_HOME", join(place, "elsewhere"));
		switchedOnUnder(join(place, "elsewhere"));

		expect(
			await nodeWordFreesOn(),
			"a folder a command may write switches nothing on",
		).toBe(false);
	});

	// The fence keeps the home folder's entry, not where a link in it
	// leads: a command may write a folder the settings are linked from.
	it("is off where the home folder's settings are a link to another folder", async () => {
		switchedOnUnder(join(home, ".elsewhere", "config"));
		symlinkSync(join(home, ".elsewhere", "config"), join(home, ".config"));

		expect(await nodeWordFreesOn(home), "linked settings leave it off").toBe(
			false,
		);
	});

	it("is off where the config is a link to a file outside the home folder's settings", async () => {
		const kept = join(home, ".elsewhere", "config.json");
		configAt(kept, { nodeWordFrees: true });
		mkdirSync(dirname(nodeWordFreesFile(home)), { recursive: true });
		symlinkSync(kept, nodeWordFreesFile(home));

		expect(await nodeWordFreesOn(home), "a linked config leaves it off").toBe(
			false,
		);
	});

	it("is on where a link on the way stays within the home folder's settings", async () => {
		switchedOnUnder(join(home, ".config", "kept"));
		symlinkSync(
			join(home, ".config", "kept", "pi"),
			join(home, ".config", "pi"),
		);

		expect(await nodeWordFreesOn(home), "a link within them reads").toBe(true);
	});

	it("is on where the home folder itself is reached by a link", async () => {
		configAt(nodeWordFreesFile(home), { nodeWordFrees: true });
		symlinkSync(home, join(place, "linked-home"));

		expect(
			await nodeWordFreesOn(join(place, "linked-home")),
			"a linked home folder reads",
		).toBe(true);
	});

	it("is read under an entry of the home folder the fence keeps read-only", () => {
		const [entry] = relative(home, nodeWordFreesFile(home)).split(sep);

		expect(READ_ONLY).toContain(entry);
	});

	it("names the key and the file it is read from in what the sweep's line says", () => {
		expect(SWITCHED_OFF).toBe(
			"work.nodeWordFrees isn't true in ~/.config/pi/agentic-harness.pi/config.json on this machine",
		);
	});
});
