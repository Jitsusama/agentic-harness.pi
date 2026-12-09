/**
 * What a person is asked to do by hand about a carry's done file that
 * couldn't be set aside (lib/internal/carry/set-aside.ts): to rename
 * it only where the disk wouldn't name it a second time and it still
 * reads as that carry's, and to look, no more, anywhere else. The
 * setting aside itself is held in went-failed.test.ts and
 * went-word-moved.test.ts.
 */

import {
	chmodSync,
	existsSync,
	linkSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	byHand,
	dropFailedCarries,
	dropWrongCarries,
	letInHere,
} from "../../../../lib/internal/carry/set-aside.ts";
import {
	asideIn,
	asked,
	done,
	failed,
	LEFT,
	openedIn,
	SESSION,
	saidHome,
} from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** What a naming that the disk refuses throws. */
const refused = () =>
	Object.assign(new Error("EPERM: operation not permitted, link"), {
		code: "EPERM",
	});

describe("what a person is asked to do about a done file left standing", () => {
	// Removed, or moved out of its handover, it is no longer what a
	// later word of that carry is weighed against.
	it("is to rename it to the name it was meant for and never remove it, where a later word is weighed against it there", () => {
		expect(
			byHand({
				file: "/h/s.done.json",
				why: "EPERM",
				to: "/h/s.carry-dropped.json",
				weighed: true,
			}),
		).toBe(
			"rename it by hand to /h/s.carry-dropped.json, and don't remove it, since a later word of that carry is weighed against it there",
		);
	});

	// Nothing reads the name a carry whose word was wrong is given, so
	// no word is weighed against it there, and it is not said to be.
	it("is to rename it to the name it was meant for, saying nothing reads that, where nothing does", () => {
		expect(
			byHand({
				file: "/h/s.done.json",
				why: "EPERM",
				to: "/h/s.carry-opened.json",
			}),
		).toBe("rename it by hand to /h/s.carry-opened.json, a name nothing reads");
	});

	// It may be another carry's, or lie beyond a link.
	it("is only to look at it, where no name is given to move it to", () => {
		expect(byHand({ file: "/h/s.done.json", why: "EPERM" })).toBe(
			"look at what stands there by hand",
		);
	});
});

describe("a done file the disk wouldn't name a second time", () => {
	it("is left standing with the name to rename it to, as one a later word is weighed against", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), () => {
			throw refused();
		});

		expect(stood).toEqual([
			{
				file,
				why: "EPERM: operation not permitted, link",
				to: asideIn(workspaces),
				weighed: true,
			},
		]);
		expect(readdirSync(dirname(file)), "nothing was named").toEqual([
			`${SESSION}.carry-failed.json`,
			`${SESSION}.done.json`,
		]);
	});

	// A handover the start can't write names no file twice. Root writes
	// any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"is left standing with the name nothing reads, where its word was wrong",
		() => {
			const workspaces = folder(made, "workspaces");
			const file = done(workspaces, LEFT);
			failed(workspaces, LEFT);
			saidHome(workspaces, LEFT + 90_000, { arriving: true });
			chmodSync(dirname(file), 0o500);

			try {
				expect(dropWrongCarries(asked(workspaces))).toEqual([
					{
						file,
						why: expect.stringContaining("EACCES"),
						to: openedIn(workspaces),
					},
				]);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(dirname(file), 0o700);
			}
		},
	);

	// What stands there by then isn't known to be the carry's: a rename
	// by hand would set aside whatever took its name.
	it("is left with no name to rename it to, where another file has its name by the time the naming failed", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), () => {
			done(workspaces, LEFT + 60_000);
			throw refused();
		});

		expect(stood).toEqual([
			{ file, why: "EPERM: operation not permitted, link" },
		]);
	});
});

// The start made a name of its own for the file, in a folder a fenced
// command writes. Once the done file's own name is taken away, a link
// put over that name ends the move with the file under its second
// name alone: it stood nowhere it was looked for, and nothing was said.
describe("a done file whose own name went before its move ended", () => {
	/** Puts a link over the name a start gave the done file `file`. */
	function swapped(file: string): void {
		const handover = dirname(file);
		const own = readdirSync(handover).find((name) =>
			/\.carry-dropped\.json\.[0-9a-f-]{36}$/u.test(name),
		);
		if (own === undefined) throw new Error("the start has no name of its own");
		rmSync(join(handover, own));
		symlinkSync(file, join(handover, own));
	}

	it("is said to lie under its second name alone, to be looked at, where its word went as its own name did", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), linkSync, (taken) => {
			// The moment its own name goes: its node takes the word back,
			// and a link is put over the start's name for the file.
			rmSync(taken);
			rmSync(word);
			swapped(file);
		});

		const stood = "stood" in settled ? settled.stood : undefined;
		expect(stood).toEqual([
			{
				file: asideIn(workspaces),
				why: "the name this call gave the file to move it by no longer names it, so nothing more was named from it; its own name was taken away by then and couldn't be given back, so what is left of it is under this name alone, where a start reads it as set aside",
			},
		]);
		expect(byHand(stood?.[0] ?? { file, why: "" })).toBe(
			"look at what stands there by hand",
		);
		expect(existsSync(file), "under its own name").toBe(false);
		expect(
			JSON.parse(readFileSync(asideIn(workspaces), "utf8")).session,
			"under its second name",
		).toBe(SESSION);
		expect(
			readdirSync(dirname(file)),
			"no name of the start's own is left",
		).toEqual([`${SESSION}.carry-dropped.json`]);
	});

	// Gone under every name, as where another start set it aside and a
	// third removed it, it stands nowhere to say.
	it("is none left standing where it is gone, whatever the move said", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), () => {
			rmSync(file);
			throw refused();
		});

		expect(stood).toEqual([]);
	});
});
