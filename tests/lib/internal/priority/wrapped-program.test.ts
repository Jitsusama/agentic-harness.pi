/**
 * Reading past the programs that run a later word: which builders a
 * wrapped step may run, where a sender ends the reading, and which of a
 * wrapper's words move its program to another folder.
 */

import { describe, expect, it } from "vitest";
import {
	movedFolders,
	wrappedPrograms,
} from "../../../../lib/internal/priority/wrapped-program.ts";

const BUILDERS = new Set(["nix", "tec"]);

/** The first word of each program a step may run. */
function runs(step: string): readonly (string | undefined)[] {
	return wrappedPrograms(step, BUILDERS).map((words) => words[0]);
}

describe("the programs a wrapped step may run", () => {
	it("reads each builder past a wrapper", () => {
		expect(runs("nice -n 19 tec build //a:b"), "past an option").toEqual([
			"tec",
		]);
		expect(runs("/usr/bin/nice ~/.bin/tec build"), "by a bin folder").toEqual([
			"~/.bin/tec",
		]);
		expect(runs("env -C /tmp/nix tec build"), "an option's folder").toEqual([
			"tec",
		]);
	});

	it("stops at a sender, unless it may be an option's value", () => {
		expect(runs("nice ssh room tec build"), "a sender").toEqual([]);
		expect(runs("env -C ssh tec build"), "a folder named ssh").toEqual(["tec"]);
		expect(runs("sudo -u mosh nix build .#x"), "a user named mosh").toEqual([
			"nix",
		]);
	});

	it("knows the options that take no value", () => {
		expect(runs("env -i ssh room tec build"), "env -i").toEqual([]);
		expect(runs("timeout --foreground ssh room tec build")).toEqual([]);
		expect(runs("systemd-run --user --scope ssh room tec build")).toEqual([]);
		expect(
			runs("sudo -E nice -n 5 ssh room tec build"),
			"the nearest wrapper's options",
		).toEqual([]);
		expect(
			runs("nice -i ssh room tec build"),
			"another wrapper's no-value option may take one here",
		).toEqual(["tec"]);
	});
});

describe("the folders a wrapper moves its program to", () => {
	it.each([
		["env -C /x nix build", ["/x"]],
		["env -C/x nix build", ["/x"]],
		["env --chdir=/x nix build", ["/x"]],
		["sudo -D /x nix build", ["/x"]],
		["systemd-run --user --working-directory=../x nix build", ["../x"]],
		["unshare --wd /x nix build", ["/x"]],
		["direnv exec ~/x nix build", ["~/x"]],
	])("%s moves to %j", (step, folders) => {
		expect(movedFolders(step.split(" ")), step).toEqual(folders);
	});

	it.each([
		"WORLD=~/world/x nix build",
		"env WORLD=~/world/x nix build",
		"flock ~/world/.lock nix build",
		"nice -n 19 nix build",
		"systemd-run --user --unit=x nix build",
	])("%s moves nowhere", (step) => {
		expect(movedFolders(step.split(" ")), step).toEqual([]);
	});
});
