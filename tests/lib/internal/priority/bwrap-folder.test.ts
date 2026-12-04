/**
 * Where bwrap runs its program, outside, from its mounts and where it
 * was started: through the last mount holding the folder, past every
 * spelling the shell reads, and in doubt where it can't be read.
 */

import { describe, expect, it } from "vitest";
import {
	bwrapFolder,
	type Standing,
} from "../../../../lib/internal/priority/bwrap-folder.ts";

const HOME = "/home/j";
const HERE: Standing = { folder: "/home/j/src/x" };

/** Where `words`, past bwrap's name, run from {@link HERE}. */
function runsAt(words: string, standing: Standing = HERE): readonly string[] {
	return bwrapFolder(words.split(" "), standing, HOME);
}

describe("where a bwrap with no --chdir runs", () => {
	it.each([
		["--bind /w /home/j/src/x", ["/w"]],
		["--bind /w /home/j/src", ["/w/x"]],
		["--bind /w ~/src/x", ["/w"]],
		["--bind /w $HOME/src/x", ["/w"]],
		["--bind /w /home/j/src/x/", ["/w"]],
		["--bind /w /", ["/w/home/j/src/x"]],
		['--bind /w "$PWD"', ["/w"]],
		['--bind /w "$PWD"/', ["/w"]],
		["--bind /w ~+", ["/w"]],
		['--bind /w "$(pwd -P)"', ["/w"]],
		["--bind /w ~/$T", ["/w"]],
		['--bind /w "/home/j/src"/x', ["/w"]],
		["--bind w/y /home/j/src/x", ["/home/j/src/x/w/y"]],
	])("%s runs in %j", (words, folders) => {
		expect(runsAt(words), words).toEqual(folders);
	});

	it("reads the last mount holding it", () => {
		expect(
			runsAt("--bind /a /home/j --bind /b /home/j/src/x"),
			"a deeper mount after",
		).toEqual(["/b"]);
		expect(
			runsAt("--bind /b /home/j/src/x --bind /a /home/j"),
			"a wider mount after hides the deeper",
		).toEqual(["/a/src/x"]);
	});

	it("reads an overlay's sources at its folder", () => {
		expect(
			runsAt('--overlay-src /w --overlay-src /v --tmp-overlay "$PWD"'),
			"a tmp overlay",
		).toEqual(["/w", "/v"]);
		expect(
			runsAt("--overlay-src /w --ro-overlay /home/j/src/x"),
			"a read-only overlay",
		).toEqual(["/w"]);
		expect(
			runsAt("--overlay-src /w --overlay /up /work /home/j/src/x"),
			"a writable overlay",
		).toEqual(["/w", "/up"]);
	});

	it("reads every mount as holding it where it stands in doubt", () => {
		expect(
			runsAt("--bind /w /a --ro-bind /usr /usr", { doubt: true }),
			"both mounts",
		).toEqual(["/usr", "/w"]);
	});

	it("reads past a mount it can't read to the one that holds it", () => {
		expect(
			runsAt('--bind /w /home/j/src/x --bind /t "$TMPDIR"'),
			"a doubtful mount after a sure one",
		).toEqual(["/t", "/w"]);
		expect(
			runsAt('--bind /a /home/j --bind /w /home/j/src/x --bind /t "$T"'),
			"no further than the sure one",
		).toEqual(["/t", "/w"]);
		expect(
			runsAt('--bind /t "$T" --bind /w /home/j/src/x'),
			"a sure mount after a doubtful one hides it",
		).toEqual(["/w"]);
	});

	it("moves nothing where no mount holds it", () => {
		expect(runsAt("--bind /w /elsewhere")).toEqual([]);
		expect(runsAt("--ro-bind /w /home/j/src/xy")).toEqual([]);
		expect(runsAt("--setenv W /w")).toEqual([]);
	});
});

describe("where a bwrap with --chdir runs", () => {
	it("reads its folder through the last mount holding it", () => {
		expect(runsAt("--bind /w/x /src --chdir /src/a")).toEqual(["/w/x/a"]);
		expect(runsAt("--bind /w/x /src/ --chdir /src/a")).toEqual(["/w/x/a"]);
		expect(runsAt('--bind /w "$PWD" --chdir "$PWD"')).toEqual(["/w"]);
	});

	it("leaves a folder no mount holds to the option itself", () => {
		expect(runsAt("--ro-bind /w /w --chdir /tmp")).toEqual([]);
	});
});
