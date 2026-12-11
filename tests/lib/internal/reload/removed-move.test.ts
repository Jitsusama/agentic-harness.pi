/**
 * The move of an install read from its link: one a lost watch missed,
 * and one off a version removed from under the session running it.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { unheardMove } from "../../../../lib/internal/reload/removed-move.ts";

const made: string[] = [];

afterEach(() => {
	for (const one of made.splice(0))
		rmSync(one, { recursive: true, force: true });
});

/** An install of versions `one` and `two`, its link on `two`. */
function installed(): {
	readonly install: string;
	readonly current: string;
	readonly versions: string;
} {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "removed-move-")));
	made.push(root);
	const install = join(root, "install");
	const versions = join(install, "versions");
	for (const name of ["one", "two"])
		mkdirSync(join(versions, name), { recursive: true });
	const current = join(install, "current");
	symlinkSync(join("versions", "two"), current);
	return { install, current, versions };
}

describe("unheardMove", () => {
	it("says the move a lost watch missed, off a version that stands", () => {
		const { current, versions } = installed();

		expect(unheardMove(join(versions, "one"), current)).toEqual({
			root: current,
			from: "one",
			to: "two",
		});
	});

	// An install keeps only the versions a live pi loaded, and a sweep
	// that misjudges one takes the folder a session still runs from.
	it("says the move off a version since removed from its install", () => {
		const { current, versions } = installed();
		const running = join(versions, "one");
		rmSync(running, { recursive: true });

		expect(unheardMove(running, current)).toEqual({
			root: current,
			from: "one",
			to: "two",
		});
	});

	it("says the move off a removed version reached through a linked folder", () => {
		const { install, current, versions } = installed();
		const linked = `${dirname(install)}-linked`;
		symlinkSync(dirname(install), linked);
		made.push(linked);
		rmSync(join(versions, "one"), { recursive: true });

		expect(
			unheardMove(join(linked, "install", "versions", "one"), current),
		).toEqual({ root: current, from: "one", to: "two" });
	});

	// Node names running code by its real path, while settings name the
	// link as written, through any linked folder above it.
	it("says the move off a removed version where the link is named through a linked folder", () => {
		const { install, versions } = installed();
		const linked = `${dirname(install)}-linked`;
		symlinkSync(dirname(install), linked);
		made.push(linked);
		rmSync(join(versions, "one"), { recursive: true });
		const link = join(linked, "install", "current");

		expect(unheardMove(join(versions, "one"), link)).toEqual({
			root: link,
			from: "one",
			to: "two",
		});
	});

	// An install kept its versions in `releases/` once (loaded.ts), and a
	// session started then runs from there until it reloads: the link
	// leads on while its whole folder of versions is gone.
	it("says the move off a removed version whose folder of versions went too", () => {
		const { install, current } = installed();
		const releases = join(install, "releases");
		mkdirSync(join(releases, "one"), { recursive: true });
		rmSync(releases, { recursive: true });

		expect(unheardMove(join(releases, "one"), current)).toEqual({
			root: current,
			from: "one",
			to: "two",
		});
	});

	it("says nothing of a removed version of another install", () => {
		const { current } = installed();
		const other = installed();
		const running = join(other.versions, "one");
		rmSync(running, { recursive: true });

		expect(unheardMove(running, current)).toBeUndefined();
	});

	it("says nothing of another install's version gone with its folder of versions", () => {
		const { current } = installed();
		const other = installed();
		rmSync(other.versions, { recursive: true });

		expect(unheardMove(join(other.versions, "one"), current)).toBeUndefined();
	});

	it("says nothing of a removed folder that was no version", () => {
		const { install, current } = installed();

		expect(unheardMove(join(install, "checkout"), current)).toBeUndefined();
	});

	it("says nothing of a removed version while the link leads onto nothing", () => {
		const { current, versions } = installed();
		rmSync(join(versions, "one"), { recursive: true });
		rmSync(join(versions, "two"), { recursive: true });

		expect(unheardMove(join(versions, "one"), current)).toBeUndefined();
	});

	// A checkout is a folder, and it moves by its commits, not by a link.
	it("says nothing of a removed version where the install is named by no link", () => {
		const { install, current, versions } = installed();
		rmSync(current);
		mkdirSync(current);
		rmSync(join(versions, "one"), { recursive: true });

		expect(unheardMove(join(versions, "one"), current)).toBeUndefined();
		expect(
			unheardMove(join(versions, "one"), join(install, "nothing")),
		).toBeUndefined();
	});

	it("says nothing of the version the link leads onto", () => {
		const { current, versions } = installed();

		expect(unheardMove(join(versions, "two"), current)).toBeUndefined();
	});
});
