/**
 * Reading past the programs that run a later word: which builders a
 * wrapped step may run, where a sender ends the reading, and which of a
 * wrapper's words move its program to another folder.
 */

import { describe, expect, it } from "vitest";
import { ANY_BELOW } from "../../../../lib/internal/priority/bwrap-folder.ts";
import {
	movedFolders,
	wrappedPrograms,
} from "../../../../lib/internal/priority/wrapped-program.ts";

const BUILDERS = new Set(["nix", "tec"]);

/**
 * A step's words before its builder, as the World-build refusal gives
 * them to {@link movedFolders}, so a builder's own option never reads as
 * a move (round 000015 on #2768, F6).
 */
function beforeBuilder(step: string): readonly string[] {
	const words = step.split(" ");
	const builder = words.findIndex((word) => BUILDERS.has(word));
	return builder < 0 ? words : words.slice(0, builder);
}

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
		expect(runs("timeout --foreground 60 ssh room tec build")).toEqual([]);
		expect(runs("systemd-run --user --scope ssh room tec build")).toEqual([]);
		expect(
			runs("env -u X timeout --foreground 60 ssh room tec build"),
			"the nearest wrapper's options",
		).toEqual([]);
		expect(
			runs("nice -i ssh room tec build"),
			"another wrapper's no-value option may take one here",
		).toEqual(["tec"]);
	});

	it("reads flock's first word as its lock file", () => {
		expect(runs("flock -n ssh nix build .#x"), "a lock named ssh").toEqual([
			"nix",
		]);
		expect(runs("flock -w 5 ssh nix build .#x"), "past a value").toEqual([
			"nix",
		]);
		expect(
			runs("flock /tmp/l ssh room nix build .#x"),
			"then a sender",
		).toEqual([]);
		expect(
			runs("flock -xn ssh room nix build .#x"),
			"a group of options taking none",
		).toEqual(["nix"]);
	});

	it("reads timeout's first word as its duration", () => {
		expect(
			runs("timeout --foreground ssh room tec build"),
			"a duration named ssh",
		).toEqual(["tec"]);
		expect(
			runs("timeout -s KILL 60 ssh room tec build"),
			"past a value, then a sender",
		).toEqual([]);
	});

	it("keeps a doubted lock file the safe way", () => {
		for (const step of [
			"/usr/bin/flock -xn /tmp/l nix build .#x",
			"flock -w5 /tmp/l nix build .#x",
			"flock -E1 /tmp/l nix build .#x",
			"flock -F /tmp/l nix build .#x",
			"flock --no-fork /tmp/l nix build .#x",
		]) {
			expect(runs(step), step).toEqual(["nix"]);
		}
	});

	it("reads a bwrap bind's two words as its own", () => {
		expect(
			runs("bwrap --ro-bind /usr/bin/ssh /usr/bin/ssh nix build .#x"),
			"a bound sender sends nothing",
		).toEqual(["nix"]);
		expect(
			runs("bwrap --ro-bind /usr/bin/env /usr/bin/env ssh room nix build"),
			"the program past the bind runs",
		).toEqual([]);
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
		["systemd-run --user -p WorkingDirectory=/x nix build", ["/x"]],
		["systemd-run --user -pWorkingDirectory=/x nix build", ["/x"]],
		["systemd-run --property=WorkingDirectory=/x nix build", ["/x"]],
		["systemd-run --property WorkingDirectory=/x nix build", ["/x"]],
		["env -iC /x nix build", ["/x"]],
		["sudo -bD /x nix build", ["/x"]],
		["unshare -rw /x nix build", ["/x"]],
		["env --chd /x nix build", ["/x"]],
		["systemd-run --working-dir=/x nix build", ["/x"]],
		["chroot --userspec=a:b /x", ["/x"]],
		["env -vC/x nix build", ["/x"]],
		["sudo -bD/x nix build", ["/x"]],
		['systemd-run -p "WorkingDirectory=$HOME/x" nix build', ["$HOME/x"]],
		["systemd-run --property='WorkingDirectory=/x' nix build", ["/x"]],
		["systemd-run --prop=WorkingDirectory=/x nix build", ["/x"]],
		["bwrap --bind /w/x /src --chdir /src/a nix build", ["/w/x/a", "/src/a"]],
		// Where it stands is in doubt without a folder to read it from.
		['bwrap --bind /w/x "$PWD" nix build', ["/w/x", `/w/x/${ANY_BELOW}`]],
		["bwrap --bind /w/x $(pwd) nix build", ["/w/x", `/w/x/${ANY_BELOW}`]],
	])("%s moves to %j", (step, folders) => {
		expect(movedFolders(beforeBuilder(step)), step).toEqual(folders);
	});

	it("reads a bwrap with no --chdir at the caller's own path", () => {
		expect(
			movedFolders(
				beforeBuilder("bwrap --bind /w/x /home/j/src nix build"),
				"/home/j/src/a",
			),
			"a bind holding where it stands",
		).toEqual(["/w/x/a"]);
		expect(
			movedFolders(
				beforeBuilder("bwrap --bind /w/x /elsewhere nix build"),
				"/home/j/src",
			),
			"a bind elsewhere",
		).toEqual([]);
	});

	it("reads the HOME a bwrap had beside one a HOME= word may give it", () => {
		expect(
			movedFolders(
				beforeBuilder("flock HOME=/tmp bwrap --bind /w /home/j nix build"),
				"/elsewhere",
				"/home/j",
			),
			"flock's lock file",
		).toEqual(["/w"]);
		expect(
			movedFolders(
				beforeBuilder("env HOME=/h bwrap --bind /w /h nix build"),
				"/elsewhere",
				"/home/j",
			),
			"the HOME env gives it",
		).toEqual(["/w"]);
	});

	it.each([
		"WORLD=~/world/x nix build",
		"env WORLD=~/world/x nix build",
		"flock ~/world/.lock nix build",
		"nice -n 19 nix build",
		"systemd-run --user --unit=x nix build",
		"bwrap --ro-bind /w /w nix build",
		"env nix build -C /x",
	])("%s moves nowhere", (step) => {
		expect(movedFolders(beforeBuilder(step)), step).toEqual([]);
	});
});
