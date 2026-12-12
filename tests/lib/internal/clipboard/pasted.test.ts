/**
 * The life of the folder pictures pasted from another machine lie in:
 * held while its session runs, gone at its end, and removed at a later
 * session's start where nobody holds it any more.
 */

import {
	chmodSync,
	existsSync,
	lutimesSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	dropPasted,
	dropUnheld,
	holdPasted,
	pastedFolder,
	pastedRoot,
	UNHELD_MS,
} from "../../../../lib/internal/clipboard/pasted.ts";

const OWN = "0199aaaa-own";
const OTHER = "0199bbbb-other";
const NOW = Date.UTC(2026, 11, 12, 4, 0, 0);

let scratch: string;
let root: string;

beforeEach(() => {
	scratch = mkdtempSync(join(tmpdir(), "pasted-"));
	root = join(scratch, "pi-pasted");
});

afterEach(() => {
	rmSync(scratch, { recursive: true, force: true });
});

/** A session's folder holding one pasted picture, last written at `at`. */
function pasted(session: string, at: number, holder?: number): string {
	const folder = join(root, session);
	mkdirSync(folder, { recursive: true });
	const picture = join(folder, "pi-clipboard-1.png");
	writeFileSync(picture, "png");
	if (holder !== undefined) writeFileSync(join(folder, ".held"), `${holder}\n`);
	for (const name of readdirSync(folder)) {
		utimesSync(join(folder, name), at / 1000, at / 1000);
	}
	utimesSync(folder, at / 1000, at / 1000);
	return picture;
}

describe("where pasted pictures lie", () => {
	it("is one folder on every machine, unless the environment names another", () => {
		expect(pastedRoot({})).toBe("/tmp/pi-pasted");
		expect(pastedRoot({ PI_PASTED_DIR: "/elsewhere" })).toBe("/elsewhere");
		expect(pastedRoot({ PI_PASTED_DIR: "" })).toBe("/tmp/pi-pasted");
	});

	it("is a folder of the session's id beneath it", () => {
		expect(pastedFolder("/tmp/pi-pasted", OWN)).toBe(`/tmp/pi-pasted/${OWN}`);
	});

	it.each(["", "..", ".hidden", "a/b", "../up", "a b", `a${"b".repeat(128)}`])(
		"names no folder for the id %j, which is no plain name",
		(id) => {
			expect(pastedFolder("/tmp/pi-pasted", id)).toBeUndefined();
		},
	);
});

describe("a session holding its folder", () => {
	it("makes the folder for its user alone and says which process holds it", () => {
		holdPasted(root, OWN, 4242);

		const folder = join(root, OWN);
		expect(statSync(root).mode & 0o777).toBe(0o700);
		expect(statSync(folder).mode & 0o777).toBe(0o700);
		expect(readFileSync(join(folder, ".held"), "utf8")).toBe("4242\n");
		expect(statSync(join(folder, ".held")).mode & 0o777).toBe(0o600);
	});

	it("holds one that was made before it, keeping what lies there", () => {
		const picture = pasted(OWN, NOW);

		holdPasted(root, OWN, 4242);

		expect(readFileSync(picture, "utf8")).toBe("png");
		expect(readFileSync(join(root, OWN, ".held"), "utf8")).toBe("4242\n");
	});

	it("closes to others a folder that was made before it and stood open", () => {
		pasted(OWN, NOW);
		chmodSync(join(root, OWN), 0o755);

		holdPasted(root, OWN, 4242);

		expect(statSync(join(root, OWN)).mode & 0o777).toBe(0o700);
	});

	it("makes nothing for an id that is no plain name", () => {
		holdPasted(root, "../out", 4242);

		expect(existsSync(join(scratch, "out")), "nothing beside the root").toBe(
			false,
		);
		expect(existsSync(root), "no root made for nothing").toBe(false);
	});

	it("writes nothing through a link standing where its folder goes", () => {
		const elsewhere = join(scratch, "elsewhere");
		mkdirSync(elsewhere);
		mkdirSync(root);
		symlinkSync(elsewhere, join(root, OWN));

		holdPasted(root, OWN, 4242);

		expect(readdirSync(elsewhere)).toEqual([]);
	});

	it("says nothing where the root can't be made", () => {
		writeFileSync(root, "a file where the folder goes");

		expect(() => holdPasted(root, OWN, 4242)).not.toThrow();
	});
});

describe("a session's end", () => {
	it("removes its folder and counts the pictures that went, not its mark", () => {
		holdPasted(root, OWN, 4242);
		writeFileSync(join(root, OWN, "pi-clipboard-1.png"), "png");
		writeFileSync(join(root, OWN, "pi-clipboard-2.jpg"), "jpg");

		expect(dropPasted(root, OWN)).toBe(2);
		expect(existsSync(join(root, OWN)), "the folder is gone").toBe(false);
	});

	it("leaves every other session's folder", () => {
		const theirs = pasted(OTHER, NOW);
		holdPasted(root, OWN, 4242);

		dropPasted(root, OWN);

		expect(existsSync(theirs), "another session's picture stays").toBe(true);
	});

	it("removes a link as itself and leaves what it leads to", () => {
		const kept = join(scratch, "kept.txt");
		writeFileSync(kept, "kept");
		holdPasted(root, OWN, 4242);
		symlinkSync(kept, join(root, OWN, "pi-clipboard-link.png"));

		expect(dropPasted(root, OWN)).toBe(1);
		expect(readFileSync(kept, "utf8")).toBe("kept");
		expect(existsSync(join(root, OWN)), "the folder is gone").toBe(false);
	});

	it("removes nothing through a link standing where the folder was", () => {
		const elsewhere = join(scratch, "elsewhere");
		mkdirSync(elsewhere);
		writeFileSync(join(elsewhere, "theirs.png"), "png");
		mkdirSync(root);
		symlinkSync(elsewhere, join(root, OWN));

		expect(dropPasted(root, OWN)).toBe(0);
		expect(readdirSync(elsewhere)).toEqual(["theirs.png"]);
	});

	it("leaves a folder within, and the folder holding it, taking the files", () => {
		holdPasted(root, OWN, 4242);
		// Named to be met before the picture and after the mark.
		mkdirSync(join(root, OWN, "a-folder-within"));
		writeFileSync(join(root, OWN, "pi-clipboard-1.png"), "png");

		expect(dropPasted(root, OWN)).toBe(1);
		expect(readdirSync(join(root, OWN))).toEqual(["a-folder-within"]);
	});

	it("takes only what a paste made, leaving a file of any other name", () => {
		holdPasted(root, OWN, 4242);
		writeFileSync(join(root, OWN, "pi-clipboard-1.png"), "png");
		writeFileSync(join(root, OWN, "notes.txt"), "somebody's own");

		expect(dropPasted(root, OWN)).toBe(1);
		expect(readdirSync(join(root, OWN))).toEqual(["notes.txt"]);
	});

	it("empties no folder of a root named by mistake", () => {
		const theirs = join(root, "projects");
		mkdirSync(theirs, { recursive: true });
		writeFileSync(join(theirs, "work.txt"), "work");
		const long = (NOW - 2 * UNHELD_MS) / 1000;
		utimesSync(join(theirs, "work.txt"), long, long);
		utimesSync(theirs, long, long);

		expect(dropUnheld(root, OWN, NOW, () => false)).toBe(0);
		expect(readFileSync(join(theirs, "work.txt"), "utf8")).toBe("work");
	});

	it("answers none for a folder that was never made, or an id that names none", () => {
		expect(dropPasted(root, OWN)).toBe(0);
		expect(dropPasted(root, "../out")).toBe(0);
	});
});

describe("a session's start", () => {
	const old = NOW - UNHELD_MS;

	it("leaves an unheld folder an hour from its last write", () => {
		expect(UNHELD_MS).toBe(60 * 60 * 1000);
	});

	const dead = () => false;
	const alive = () => true;

	it("removes a folder whose holder no longer runs, an hour after its last write", () => {
		const picture = pasted(OTHER, old, 4242);

		expect(dropUnheld(root, OWN, NOW, dead)).toBe(1);
		expect(existsSync(picture), "the picture went").toBe(false);
		expect(existsSync(join(root, OTHER)), "its folder went").toBe(false);
	});

	it("asks of the process the folder names", () => {
		pasted(OTHER, old, 4242);
		const asked: number[] = [];

		dropUnheld(root, OWN, NOW, (pid) => {
			asked.push(pid);
			return true;
		});

		expect(asked).toEqual([4242]);
	});

	it("leaves a folder whose holder runs, however old", () => {
		const picture = pasted(OTHER, NOW - 30 * UNHELD_MS, 4242);

		expect(dropUnheld(root, OWN, NOW, alive)).toBe(0);
		expect(existsSync(picture), "a held picture stays").toBe(true);
	});

	it("leaves an unheld folder written within the hour", () => {
		const picture = pasted(OTHER, old + 1, 4242);

		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
		expect(existsSync(picture), "a fresh picture stays").toBe(true);
	});

	it("reads the newest write of anything in the folder, not the folder's own", () => {
		const picture = pasted(OTHER, old, 4242);
		utimesSync(picture, (old + 1) / 1000, (old + 1) / 1000);

		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
		expect(existsSync(picture), "a picture written since stays").toBe(true);
	});

	it("removes an old folder that names no holder, asking of no process", () => {
		pasted(OTHER, old);
		const asked: number[] = [];

		const gone = dropUnheld(root, OWN, NOW, (pid) => {
			asked.push(pid);
			return true;
		});

		expect(gone).toBe(1);
		expect(asked).toEqual([]);
	});

	it.each(["", "0", "-5", "words", "12.5"])(
		"takes a mark reading %j as naming no holder",
		(mark) => {
			pasted(OTHER, old);
			writeFileSync(join(root, OTHER, ".held"), mark);
			utimesSync(join(root, OTHER, ".held"), old / 1000, old / 1000);
			utimesSync(join(root, OTHER), old / 1000, old / 1000);

			expect(dropUnheld(root, OWN, NOW, alive)).toBe(1);
		},
	);

	it("never removes the starting session's own folder", () => {
		const picture = pasted(OWN, old);

		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
		expect(existsSync(picture), "its own picture stays").toBe(true);
	});

	it("leaves what is no session's folder: a file, a link, a hidden name", () => {
		const elsewhere = join(scratch, "elsewhere");
		mkdirSync(elsewhere);
		writeFileSync(join(elsewhere, "theirs.png"), "png");
		mkdirSync(root);
		writeFileSync(join(root, "a-file"), "words");
		symlinkSync(elsewhere, join(root, "a-link"));
		mkdirSync(join(root, ".hidden"));
		for (const name of ["a-file", "a-link", ".hidden"]) {
			lutimesSync(join(root, name), old / 1000, old / 1000);
		}
		// Old too, so only its being a link keeps what it leads to.
		utimesSync(join(elsewhere, "theirs.png"), old / 1000, old / 1000);

		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
		expect(readdirSync(root).sort()).toEqual([".hidden", "a-file", "a-link"]);
		expect(readdirSync(elsewhere)).toEqual(["theirs.png"]);
	});

	it("does not count a folder it could not empty", () => {
		pasted(OTHER, old, 4242);
		mkdirSync(join(root, OTHER, "within"));
		utimesSync(join(root, OTHER, "within"), old / 1000, old / 1000);
		utimesSync(join(root, OTHER), old / 1000, old / 1000);

		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
		expect(readdirSync(join(root, OTHER))).toEqual(["within"]);
	});

	it("answers none where no root stands, or a file stands in its place", () => {
		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
		writeFileSync(root, "a file");
		expect(dropUnheld(root, OWN, NOW, dead)).toBe(0);
	});

	it("asks the machine itself whether a holder runs, by default", () => {
		pasted(OTHER, old, process.pid);
		pasted("0199cccc-gone", old, 2 ** 31 - 2);

		expect(dropUnheld(root, OWN, NOW)).toBe(1);
		expect(existsSync(join(root, OTHER)), "this process holds one").toBe(true);
	});
});
