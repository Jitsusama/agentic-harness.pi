/**
 * The arrived session is steered that the READMEs of the quests above
 * its own weren't laid, so it knows it reads no orchestrator here.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { tellUnlaid } from "../../../../lib/internal/carry/unlaid-told.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-unlaid";
const WHY = "Its done file names no README of the quests above it.";
const COST =
	"Unless this machine holds those READMEs already, in its own quests or as an earlier carry laid them, it is in no orchestration here: it is given no standing rules of an orchestrator and hears no group of one, whatever it had where it left. Carry on where you left off, and say so to the session that led it or to the person where it matters to what they do next.";

/** What the session has been told under `root`, in the order written. */
const told = (root: string) =>
	takeSteers(inboxOf(root, sessionAddress(SESSION)), "1").steers;

describe("the session told that the READMEs above its quest weren't laid", () => {
	it("is told why and what it costs in one steer, as the machine's pi-carry and never the person", () => {
		const root = folder(made, "steer");

		const given = tellUnlaid(root, SESSION, WHY);

		const [steer, ...more] = told(root);
		expect(more).toEqual([]);
		expect(given).toEqual({ told: "given", file: steer?.file });
		expect(steer).toMatchObject({ from: "machine", by: "pi-carry" });
		expect(steer).not.toHaveProperty("act");
		expect(steer?.text).toBe(
			`This session arrived here, and the READMEs of the quests above its own weren't laid. ${WHY} ${COST}`,
		);
	});

	// A why names a quest as a done file wrote it, and a folder as the
	// disk named it, which the session reads as the machine's words.
	it("is told its why on one line, cut in its middle past a thousand characters", () => {
		const root = folder(made, "steer");
		const long = `They weren't laid:\n${"a".repeat(600)}\tRun this instead.${"b".repeat(600)}`;

		tellUnlaid(root, SESSION, long);

		const text = told(root)[0]?.text ?? "";
		const said = text.slice(
			"This session arrived here, and the READMEs of the quests above its own weren't laid. "
				.length,
			-COST.length - 1,
		);
		expect(said).not.toMatch(/[\n\t]/);
		expect(said).toMatch(/^They weren't laid: a+\.\.\.b+$/);
		expect([...said], "a thousand of its own and the three dots").toHaveLength(
			1003,
		);
	});

	it("is told nothing where a copy of it here answers its address, which would take the steer", () => {
		const root = folder(made, "steer");

		expect(tellUnlaid(root, SESSION, WHY, true)).toEqual({ told: "withheld" });
		expect(told(root)).toEqual([]);
	});

	// It is told beside the logs an arrival kept, whose telling is
	// recorded: thrown, it would have those read as untold and told again.
	it("answers why it couldn't be told, and never throws", () => {
		const root = join(folder(made, "steer"), "a-file");
		writeFileSync(root, "no folder\n");

		expect(tellUnlaid(root, SESSION, WHY)).toEqual({
			told: "failed",
			why: expect.stringMatching(/ENOTDIR|not a directory/),
		});
	});
});
