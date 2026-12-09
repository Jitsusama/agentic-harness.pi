/**
 * Whether a session may have left this machine alive with its node
 * never seeing it go, as the carries this machine holds say.
 */

import {
	chmodSync,
	mkdirSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	doneFileOf,
	handoverOf,
} from "../../../../lib/internal/carry/handover.ts";
import { unseenLook } from "../../../../lib/internal/carry/left-unseen.ts";
import { staged, stagingOf } from "../../../../lib/internal/carry/stage.ts";
import { DROPPED, OPENED } from "../../../../lib/internal/carry/went.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-unseen";
const HERE = "desk";

/** A handover folder of `quest` from `machine`, holding `names`. */
function handover(
	workspaces: string,
	quest: string,
	names: readonly string[] = [],
	machine = HERE,
): string {
	const dir = handoverOf(workspaces, quest, machine);
	mkdirSync(dir, { recursive: true });
	for (const name of names) writeFileSync(join(dir, name), "{}");
	return dir;
}

/** What is said of `SESSION`, its tree listed by `quests`. */
const said = (workspaces: string, ...quests: string[]) =>
	unseenLook(workspaces, HERE)(SESSION, quests);

/** The name a carry gives `SESSION`'s done file. */
const DONE = basename(doneFileOf("/", SESSION));

describe("a session whose end its node didn't watch", () => {
	it("shows no sign where each quest listing its tree holds a handover here that names others", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE", ["another-session.done.json"]);
		handover(workspaces, "QEST-TWO");

		expect(said(workspaces, "QEST-ONE", "QEST-TWO")).toBeUndefined();
	});

	// The names a carry and what sets one aside leave, and any other
	// that opens with the id and a dot.
	for (const name of [
		DONE,
		`${SESSION}${DROPPED}`,
		`${SESSION}${OPENED}`,
		`${SESSION}.bundle`,
		SESSION,
	]) {
		it(`may have left where a handover here holds ${name.replace(SESSION, "its id")}`, () => {
			const workspaces = folder(made, "unseen");
			handover(workspaces, "QEST-ONE", [name]);

			expect(said(workspaces, "QEST-ONE")).toBe(
				"a handover here names the session",
			);
		});
	}

	// A carry files under the quest the session held as it left, which
	// need not be one that lists the tree.
	it("may have left where the handover of a quest that doesn't list its tree names it", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");
		handover(workspaces, "QEST-ELSE", [DONE]);

		expect(said(workspaces, "QEST-ONE")).toBe(
			"a handover here names the session",
		);
	});

	it("is unmoved by a session whose id only opens with its own", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE", [`${SESSION}-b.done.json`]);

		expect(said(workspaces, "QEST-ONE")).toBeUndefined();
	});

	it("is unmoved by what another machine's handover names", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");
		handover(workspaces, "QEST-ONE", [DONE], "a-room");

		expect(said(workspaces, "QEST-ONE")).toBeUndefined();
	});

	// A quest that never carried can't be told from one whose handover
	// was cleared away, so it keeps.
	it("may have left where a quest that lists its tree holds no handover here", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");
		mkdirSync(join(workspaces, "QEST-TWO"));

		expect(said(workspaces, "QEST-ONE", "QEST-TWO")).toBe(
			"a quest that lists it holds no handover here that reads",
		);
	});

	// Most quests never carried: one that lists nothing of the tree and
	// holds no handover, and a file beside the scratch folders, say
	// nothing either way.
	it("shows no sign beside quests that never carried and a stray file", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");
		mkdirSync(join(workspaces, "QEST-NEVER"));
		mkdirSync(join(workspaces, "QEST-HALF", "handover"), { recursive: true });
		writeFileSync(join(workspaces, "notes.txt"), "");

		expect(said(workspaces, "QEST-ONE")).toBeUndefined();
	});

	it("may have left where no quest is known to list its tree", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");

		expect(said(workspaces)).toBe("no quest is known to list it");
	});

	it("may have left where a listing quest's handover here is a link", () => {
		const workspaces = folder(made, "unseen");
		const real = handover(workspaces, "QEST-REAL");
		mkdirSync(join(workspaces, "QEST-ONE", "handover"), { recursive: true });
		symlinkSync(real, handoverOf(workspaces, "QEST-ONE", HERE));

		expect(said(workspaces, "QEST-ONE")).toBe(
			"a quest that lists it holds no handover here that reads",
		);
	});

	// A command of the quest may swap any folder on the way for a link.
	for (const [what, at] of [
		["the folder holding its handovers", (dir: string) => dirname(dir)],
		["its scratch folder", (dir: string) => dirname(dirname(dir))],
	] as const) {
		it(`may have left where ${what} is a link, for a listing quest`, () => {
			const workspaces = folder(made, "unseen");
			const real = at(handover(workspaces, "QEST-REAL"));
			const linked = at(handoverOf(workspaces, "QEST-ONE", HERE));
			mkdirSync(dirname(linked), { recursive: true });
			symlinkSync(real, linked);

			expect(said(workspaces, "QEST-ONE")).toBe(
				"a quest that lists it holds no handover here that reads",
			);
		});

		it(`may have left where ${what} is a link, for another quest`, () => {
			const workspaces = folder(made, "unseen");
			handover(workspaces, "QEST-ONE");
			const real = at(handover(workspaces, "QEST-REAL"));
			const linked = at(handoverOf(workspaces, "QEST-ELSE", HERE));
			mkdirSync(dirname(linked), { recursive: true });
			symlinkSync(real, linked);

			expect(said(workspaces, "QEST-ONE")).toBe(
				"a quest's handover here can't be read",
			);
		});
	}

	it("may have left where another quest's handover here can't be read", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");
		mkdirSync(join(workspaces, "QEST-ELSE", "handover"), { recursive: true });
		symlinkSync(
			handover(workspaces, "QEST-REAL"),
			handoverOf(workspaces, "QEST-ELSE", HERE),
		);

		expect(said(workspaces, "QEST-ONE")).toBe(
			"a quest's handover here can't be read",
		);
	});

	// Whoever may read every folder lists these all the same, so the
	// cases are skipped for them rather than passed unasked.
	const readsAll = process.getuid?.() === 0;

	it.skipIf(readsAll)(
		"may have left where a listing quest's handover here can't be listed",
		() => {
			const workspaces = folder(made, "unseen");
			const dir = handover(workspaces, "QEST-ONE");
			chmodSync(dir, 0o000);

			const sign = said(workspaces, "QEST-ONE");
			chmodSync(dir, 0o700);

			expect(sign).toBe(
				"a quest that lists it holds no handover here that reads",
			);
		},
	);

	it.skipIf(readsAll)(
		"may have left where another quest's handover here can't be listed",
		() => {
			const workspaces = folder(made, "unseen");
			handover(workspaces, "QEST-ONE");
			const dir = handover(workspaces, "QEST-ELSE", [DONE]);
			chmodSync(dir, 0o000);

			const sign = said(workspaces, "QEST-ONE");
			chmodSync(dir, 0o700);

			expect(sign).toBe("a quest's handover here can't be read");
		},
	);

	for (const [what, workspaces] of [
		["aren't there", () => join(folder(made, "unseen"), "not-there")],
		[
			"are a file",
			() => {
				const file = join(folder(made, "unseen"), "a-file");
				writeFileSync(file, "");
				return file;
			},
		],
	] as const) {
		it(`may have left where the scratch folders ${what}`, () => {
			expect(said(workspaces(), "QEST-ONE")).toBe(
				"the quests' scratch folders can't be listed",
			);
		});
	}

	// A carry stages beside the scratch folders and names its session in
	// the handover only at its end.
	it("may have left while a carry from this machine is staged", async () => {
		const workspaces = folder(made, "unseen");
		const into = handover(workspaces, "QEST-ONE");
		handover(workspaces, "QEST-ELSE");
		let during: string | undefined;
		let other: string | undefined;

		await staged(into, SESSION, async () => {
			during = said(workspaces, "QEST-ONE");
			other = unseenLook(workspaces, HERE)("another-session", ["QEST-ELSE"]);
		});

		expect([during, other]).toEqual([
			"a carry from this machine is under way or left unfinished",
			"a carry from this machine is under way or left unfinished",
		]);
		expect(said(workspaces, "QEST-ONE"), "once it is over").toBeUndefined();
	});

	it("may have left where the carries' staging is no folder of its own", () => {
		const workspaces = folder(made, "unseen");
		const into = handover(workspaces, "QEST-ONE");
		const staging = dirname(stagingOf(into));
		mkdirSync(join(workspaces, "elsewhere"));
		symlinkSync(join(workspaces, "elsewhere"), staging);

		expect(said(workspaces, "QEST-ONE")).toBe(
			"a carry from this machine is under way or left unfinished",
		);
	});

	it("answers many sessions from the one look, reading nothing again", () => {
		const workspaces = folder(made, "unseen");
		const dir = handover(workspaces, "QEST-ONE");
		const look = unseenLook(workspaces, HERE);
		writeFileSync(join(dir, DONE), "{}");
		renameSync(dir, `${dir}-moved`);

		expect([
			look(SESSION, ["QEST-ONE"]),
			look("another-session", ["QEST-ONE"]),
			said(workspaces, "QEST-ONE"),
		]).toEqual([
			undefined,
			undefined,
			"a quest that lists it holds no handover here that reads",
		]);
	});

	for (const [what, session, quest] of [
		["a session's id that is a path", "../01a19111", "QEST-ONE"],
		["a session's id that opens as a flag", "-rf", "QEST-ONE"],
		["a session's id with a dot", "01a.done", "QEST-ONE"],
	] as const) {
		it(`may have left for ${what}`, () => {
			const workspaces = folder(made, "unseen");
			handover(workspaces, quest);

			expect(unseenLook(workspaces, HERE)(session, [quest])).toBe(
				"its session's id is no file's name",
			);
		});
	}

	it("may have left for a quest's id that is a path", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE");

		expect(said(workspaces, "../QEST-ONE")).toBe(
			"a quest that lists it holds no handover here that reads",
		);
	});
});
