/**
 * Whether a session may have left this machine alive with its node
 * never seeing it go, as the handovers this machine holds say.
 */

import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { handoverOf } from "../../../../lib/internal/carry/handover.ts";
import { leftUnseen } from "../../../../lib/internal/carry/left-unseen.ts";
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
	leftUnseen({ workspaces, here: HERE, session: SESSION, quests });

describe("a session whose end its node didn't watch", () => {
	it("shows no sign where each quest listing its tree holds a handover here that names others", () => {
		const workspaces = folder(made, "unseen");
		handover(workspaces, "QEST-ONE", ["another-session.done.json"]);
		handover(workspaces, "QEST-TWO");

		expect(said(workspaces, "QEST-ONE", "QEST-TWO")).toBeUndefined();
	});

	for (const name of [
		`${SESSION}.done.json`,
		`${SESSION}.started`,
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
		handover(workspaces, "QEST-ELSE", [`${SESSION}.done.json`]);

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
		handover(workspaces, "QEST-ONE", [`${SESSION}.done.json`], "a-room");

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

	it("may have left where a listing quest's handover here can't be listed", () => {
		const workspaces = folder(made, "unseen");
		const dir = handover(workspaces, "QEST-ONE");
		chmodSync(dir, 0o000);

		const sign = said(workspaces, "QEST-ONE");
		chmodSync(dir, 0o700);

		// Whoever may read every folder lists it all the same.
		if (process.getuid?.() === 0) return;
		expect(sign).toBe(
			"a quest that lists it holds no handover here that reads",
		);
	});

	it("may have left where the scratch folders can't be listed", () => {
		const workspaces = join(folder(made, "unseen"), "not-there");

		expect(said(workspaces, "QEST-ONE")).toBe(
			"a quest that lists it holds no handover here that reads",
		);
	});

	for (const [what, session, quest] of [
		["a session's id that is a path", "../01a19111", "QEST-ONE"],
		["a session's id that opens as a flag", "-rf", "QEST-ONE"],
		["a session's id with a dot", "01a.done", "QEST-ONE"],
	] as const) {
		it(`may have left for ${what}`, () => {
			const workspaces = folder(made, "unseen");
			handover(workspaces, quest);

			expect(
				leftUnseen({ workspaces, here: HERE, session, quests: [quest] }),
			).toBe("its session's id is no file's name");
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
