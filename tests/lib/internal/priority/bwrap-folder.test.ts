/**
 * Where bwrap runs its program, outside, from its mounts and where it
 * was started: through the last mount holding the folder, past every
 * spelling the shell reads, and in doubt where it can't be read.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	ANY_BELOW,
	bwrapFolder,
	bwrapInnerFolder,
	bwrapWords,
	MOST_READINGS,
	type Standing,
	UNKNOWN_FOLDER,
	valuesOf,
} from "../../../../lib/internal/priority/bwrap-folder.ts";

const HOME = "/home/j";
const HERE: Standing = { folder: "/home/j/src/x" };

/** Anywhere below `folder`, as a mount in doubt may run it. */
const below = (folder: string): string => `${folder}/${ANY_BELOW}`;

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
		["--bind /w /", ["/w/home/j/src/x", "/w/home/j", "/w"]],
		['--bind /w "$PWD"', ["/w"]],
		['--bind /w "$PWD"/', [below("/w")]],
		["--bind /w ~+", [below("/w")]],
		['--bind /w "$(pwd -P)"', [below("/w")]],
		["--bind /w ~/$T", [below("/w")]],
		['--bind /w "/home/j/src"/x', [below("/w")]],
		["--bind / /a/$T", [below("")]],
		["--bind w/y /home/j/src/x", ["/home/j/src/x/w/y"]],
	])("%s runs in %j", (words, folders) => {
		expect(runsAt(words), words).toEqual(folders);
	});

	it("reads the last mount holding it", () => {
		expect(
			runsAt("--bind /a /home/j/src --bind /b /home/j/src/x"),
			"a deeper mount after",
		).toEqual(["/b"]);
		expect(
			runsAt("--bind /b /home/j/src/x --bind /a /home/j/src"),
			"a wider mount after hides the deeper",
		).toEqual(["/a/x"]);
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
		).toEqual([below("/usr"), below("/w")]);
	});

	it("reads past a mount it can't read to the one that holds it", () => {
		expect(
			runsAt('--bind /w /home/j/src/x --bind /t "$TMPDIR"'),
			"a doubtful mount after a sure one",
		).toEqual([below("/t"), "/w"]);
		expect(
			runsAt('--bind /a /home/j/src --bind /w /home/j/src/x --bind /t "$T"'),
			"no further than the sure one",
		).toEqual([below("/t"), "/w"]);
		expect(
			bwrapFolder(
				["--bind", "/t", '"$T"', "--bind", "/w", "/home/j/src/x"],
				HERE,
				HOME,
				"/home/j/src/x",
			),
			"a sure mount after a doubtful one hides it",
		).toEqual(["/w"]);
	});

	it("reads an inside left empty by its quotes as in doubt", () => {
		expect(
			runsAt("--bind /a /home/j/src/x --bind /w ''"),
			"a quoted word with a space",
		).toEqual([below("/w"), "/a"]);
	});

	it("reads a relative inside from bwrap's root", () => {
		expect(runsAt("--bind /w home/j/src/x")).toEqual(["/w"]);
	});

	it("runs in its HOME where no mount holds where it stands", () => {
		const TMP: Standing = { folder: "/tmp/z" };
		expect(runsAt("--bind /w /home/j", TMP), "the caller's HOME").toEqual([
			"/w",
		]);
		expect(
			runsAt("--setenv HOME /h --bind /w /h", TMP),
			"a HOME bwrap sets",
		).toEqual(["/w"]);
		expect(
			runsAt("--setenv HOME /h --bind /w /home/j", TMP),
			"the caller's HOME once bwrap sets another",
		).toEqual([]);
	});

	it("runs at its root where neither where it stands nor HOME is there inside", () => {
		expect(runsAt("--bind /w / --bind /e /home")).toContain("/w");
	});

	it("can't say where a relative folder outside is from a folder in doubt", () => {
		expect(runsAt("--bind w /a", { doubt: true })).toEqual([UNKNOWN_FOLDER]);
		expect(
			runsAt("--bind w /src --chdir /src/a", { doubt: true }),
			"nor below it",
		).toEqual([UNKNOWN_FOLDER]);
	});

	it("reads its HOME too where it may not go to where it stands", () => {
		expect(
			runsAt("--bind /w /home/j --tmpfs /home/j/src --bind /v /home/j/src/x"),
			"a folder held, and the HOME it falls back on",
		).toEqual(["/v", "/w"]);
		expect(
			bwrapFolder(["--bind", "/w", "/h"], HERE, HOME, "/h"),
			"a HOME the shell gives bwrap",
		).toEqual(["/w"]);
	});

	it("reads only its own options, not its program's", () => {
		expect(
			runsAt("--bind /w /src env --chdir /src nix"),
			"an inner --chdir",
		).toEqual([]);
		expect(
			runsAt("--setenv Y --chdir --bind /w /home/j/src/x"),
			"an option's name among another's values",
		).toEqual(["/w"]);
	});

	it("reads its last --chdir and its last HOME", () => {
		expect(
			runsAt("--bind /w /src --chdir /tmp --chdir /src"),
			"--chdir",
		).toEqual(["/w"]);
		expect(
			runsAt("--bind /w /h --setenv HOME /tmp --setenv HOME /h"),
			"HOME",
		).toEqual(["/w"]);
	});

	it("can't name a folder the shell opened on a descriptor", () => {
		expect(runsAt("--bind-fd 3 /src --chdir /src/a")).toEqual([UNKNOWN_FOLDER]);
		expect(runsAt("--ro-bind-fd 3 /home/j/src"), "read-only").toEqual([
			UNKNOWN_FOLDER,
		]);
	});

	it("follows a link it makes to where it leads", () => {
		expect(
			runsAt("--bind /w /src --symlink /src /l --chdir /l"),
			"a --chdir into it",
		).toEqual(["/w"]);
		expect(
			runsAt("--bind /w /src --symlink src /l --chdir /l/a"),
			"a relative one, from its own folder",
		).toEqual(["/w/a"]);
		expect(
			runsAt("--symlink /src /l --bind /w /src --chdir /l"),
			"to a mount made after it",
		).toEqual(["/w"]);
		expect(
			runsAt("--symlink usr/lib /lib --bind /w /home/j/src/x"),
			"one elsewhere",
		).toEqual(["/w"]);
		expect(
			runsAt("--symlink usr/lib /lib --bind /w /a --chdir /a/$T"),
			"one elsewhere, from a place in doubt",
		).toEqual([below("/w")]);
	});

	it("mounts onto where a link it made leads", () => {
		expect(
			runsAt("--dir /src --symlink src /x --bind /w /x/a --chdir /src/a"),
		).toEqual(["/w"]);
	});

	it("can't name a folder past a link whose target the shell names, or that climbs past one", () => {
		expect(
			runsAt("--symlink $T /l --bind /w /home/j/src/x --chdir /l"),
			"a target in doubt",
		).toEqual([UNKNOWN_FOLDER]);
		expect(
			runsAt("--bind /w /src --symlink /src/sub /l --chdir /l/.."),
			"a climb the kernel takes after the link",
		).toEqual([below("/w")]);
		expect(
			runsAt("--symlink /tmp/s /a/../b --bind /w /home/j/src/x"),
			"a mount past a link only the shell can place",
		).toContain(below("/w"));
		expect(runsAt("--symlink /l /l --chdir /l"), "a link onto itself").toEqual([
			UNKNOWN_FOLDER,
		]);
	});

	it("walks only so many places past an option it doesn't know", () => {
		const past = (binds: number, end = "env"): string =>
			`--newer ${"--ro-bind /e /e ".repeat(binds)}${end}`;
		expect(runsAt(past(MOST_READINGS)), "as many as it walks").not.toContain(
			UNKNOWN_FOLDER,
		);
		expect(runsAt(past(MOST_READINGS + 1)), "one more").toContain(
			UNKNOWN_FOLDER,
		);
		const started = performance.now();
		expect(runsAt(past(400)), "four hundred").toContain(UNKNOWN_FOLDER);
		expect(
			performance.now() - started,
			"milliseconds to read four hundred, walking every place in the cube of them",
		).toBeLessThan(2000);
	});

	it("can't name where options it reads from a descriptor move it", () => {
		expect(runsAt("--args 3")).toEqual([UNKNOWN_FOLDER]);
		expect(
			bwrapInnerFolder(["--args", "3"], "/a", HERE, HOME),
			"nor an inner wrapper's folder",
		).toEqual([UNKNOWN_FOLDER]);
	});

	it("past an option it doesn't know, reads a --chdir as its own and as its program's", () => {
		expect(
			runsAt("--newer --bind /w /home/j/src/x env --chdir /tmp"),
			"the caller's folder, held, beside the --chdir",
		).toEqual(["/w"]);
		expect(
			runsAt("--newer --bind /w /src env --chdir /src"),
			"the --chdir, held, beside the caller's folder",
		).toEqual(["/w"]);
		expect(
			runsAt("--newer --bind /w /src --chdir /src bwrap --bind /t /src"),
			"a program starting mid-way, whose mount hides bwrap's",
		).toContain("/w");
	});
});

describe("bwrap's own words", () => {
	it("take the values bwrap 0.13.1's --help gives each option", () => {
		const help = readFileSync(
			join(import.meta.dirname, "bwrap-0.13.1-help.txt"),
			"utf8",
		);
		const said = [
			...help.matchAll(/^ {4}(--[a-z0-9-]+)((?: [A-Z0-9]+(?= |$))*)/gm),
		];
		expect(said.length, "options in the help").toBe(68);
		for (const [, name = "", values = ""] of said)
			expect(valuesOf(name), name).toBe(values.split(" ").length - 1);
	});

	it.each([
		["--unshare-all --bind /a /b --die-with-parent env -C /x", 5],
		["--chmod 0755 /tmp --bind-fd 3 /a --ro-bind-fd 4 /b env", 9],
		["--overlay /u /w /d --tmpfs /t --setenv A B env", 9],
		["--proc /proc -- --env", 3],
	])("in %s end before word %i", (words, programAt) => {
		expect(bwrapWords(words.split(" ")).programAt, words).toBe(programAt);
	});

	it("reads every option past one it doesn't know as its own", () => {
		const { options, programAt } = bwrapWords(
			"--newer x --bind /w /src env --chdir /src".split(" "),
		);
		expect(programAt, "a program may start just after it").toBe(1);
		expect(
			options.map(({ name }) => name),
			"its options",
		).toEqual(["--bind", "--chdir"]);
	});
});

describe("where a wrapper inside bwrap moves its program", () => {
	it("reads a folder through bwrap's mounts, a relative one from where bwrap runs", () => {
		expect(
			bwrapInnerFolder(["--bind", "/w", "/src"], "/src/a", HERE, HOME),
			"absolute",
		).toEqual(["/w/a"]);
		expect(
			bwrapInnerFolder(["--bind", "/w", "/home/j/src/x"], "a", HERE, HOME),
			"relative, from the caller's folder",
		).toEqual(["/w/a"]);
		expect(
			bwrapInnerFolder(
				["--bind", "/w", "/src", "--chdir", "/src"],
				"a",
				HERE,
				HOME,
			),
			"relative, from bwrap's --chdir",
		).toEqual(["/w/a"]);
		expect(
			bwrapInnerFolder(
				["--bind", "/w", "/home/j"],
				"a",
				{ folder: "/tmp/z" },
				HOME,
			),
			"relative, from bwrap's HOME",
		).toEqual(["/w/a"]);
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

	it("reads a relative --chdir from bwrap's root", () => {
		expect(runsAt("--bind /w /home/j/src --chdir home/j/src/a")).toEqual([
			"/w/a",
		]);
	});

	it("leaves a folder no mount holds to the option itself", () => {
		expect(runsAt("--ro-bind /w /w --chdir /tmp")).toEqual([]);
	});
});
