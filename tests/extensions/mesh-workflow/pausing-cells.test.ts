/**
 * A cell's hold on a session, as `/cell` puts one through the node: it
 * holds and wakes within what the person left, and says who signed it.
 * The address is whom the steer claims, never proof of who wrote it, so
 * a cell's steer never lifts the person's own pause.
 */
import { describe, expect, it } from "vitest";
import { resumedBy } from "../../../extensions/mesh-workflow/pausing.ts";
import { isAutomatedText } from "../../../lib/internal/automated.ts";
import { isPersonText } from "../../../lib/internal/session/driven.ts";
import { session } from "./support/pausing.ts";

/** The ISO time `ms` after the epoch, as a steer says when it was written. */
const written = (ms: number) => new Date(ms).toISOString();

describe("a cell's hold on a session", () => {
	it("holds an idle session, saying who signed it in the window and the journal", () => {
		const one = session(true);

		one.pausing.act("pause", "85pkb2");

		expect(one.pausing.paused, "it is not held").toBe(true);
		expect(one.heldBy()).toBe("85PKB2");
		expect(one.told).toEqual([
			"Held from outside this window by a steer 85PKB2 signed, until a Resume or a talk.",
		]);
		expect(one.journal).toEqual([
			"Held from outside its window, steered by 85pkb2.",
		]);
	});

	it("lands once the turn under way ends, as the person's pause does", () => {
		const one = session(false);

		one.pausing.act("pause", "85PKB2");
		one.pausing.turnEnded();

		expect(one.told[0]).toContain("after the current turn");
		expect(one.did).toEqual(["abort"]);
	});

	it("is lifted by any cell's resume, which says who woke it and has it carry on", () => {
		const one = session(true);
		one.pausing.act("pause", "85PKB2");

		one.pausing.act("resume", "WCJQSG");

		expect(one.pausing.paused, "it is still held").toBe(false);
		expect(one.heldBy()).toBeUndefined();
		expect(one.carriedOn, "told which cell woke it").toEqual(["WCJQSG"]);
		expect(one.told.at(-1)).toBe(
			"Resumed from outside this window by a steer WCJQSG signed.",
		);
		expect(one.journal.at(-1)).toBe(
			"Resumed from outside its window, steered by WCJQSG.",
		);
	});

	it("is lifted by the person's resume, their talk or their typing, as any pause is", () => {
		const resumed = session(true);
		resumed.pausing.act("pause", "85PKB2");
		resumed.pausing.act("resume", "joel");
		expect(resumed.pausing.paused, "their resume").toBe(false);
		expect(resumed.carriedOn, "as the person's resume").toEqual([undefined]);

		const talkedTo = session(true);
		talkedTo.pausing.act("pause", "85PKB2");
		talkedTo.pausing.talked();
		expect(talkedTo.pausing.paused, "their talk").toBe(false);
	});

	it("is lifted by anyone else's words, which leave the person's pause standing", () => {
		const held = session(true);
		held.pausing.act("pause", "85PKB2");
		held.pausing.talked(undefined, "WCJQSG");
		expect(held.pausing.paused, "a cell's hold").toBe(false);
		const ended =
			"The hold a steer 85PKB2 signed put is ended by words from outside its window, steered by WCJQSG.";
		expect(held.told.at(-1)).toBe(ended);
		expect(held.journal.at(-1)).toBe(ended);

		const paused = session(true);
		paused.pausing.act("pause", "joel");
		paused.pausing.talked(undefined, "WCJQSG");
		paused.pausing.talked(undefined, "machine");
		expect(paused.pausing.paused, "the person's pause").toBe(true);
		const stands =
			"Words from outside its window, steered by machine, came while the person holds this session: they start no run, and wait to be read once the person resumes it.";
		expect(paused.told.at(-1)).toBe(stands);
		expect(paused.journal).toHaveLength(2);
		expect(paused.journal.at(-1)).toBe(stands);
	});

	it("calls off a Park the person asked where anyone's words will run, and not where their pause stands", () => {
		const busy = session(false);
		busy.pausing.act("park", "joel", written(0));
		busy.pausing.talked(undefined, "WCJQSG");
		busy.idle = true;
		busy.pausing.settled();
		expect(busy.told.at(-1)).toBe(
			"The Park from outside this window is called off: words came for this session from outside its window.",
		);
		expect(busy.did, "it parked all the same").toEqual([]);

		const paused = session(false);
		paused.pausing.act("pause", "joel");
		paused.pausing.act("park", "joel", written(0));
		paused.pausing.talked(undefined, "WCJQSG");
		paused.pausing.turnEnded();
		paused.idle = true;
		paused.pausing.settled();
		expect(paused.did, "the Park they asked was called off").toEqual([
			"abort",
			"park",
		]);
	});

	it("carries nothing on where a cell's resume comes before its hold landed", () => {
		const one = session(false);
		one.pausing.act("pause", "85PKB2");

		one.pausing.act("resume", "85PKB2");
		one.pausing.turnEnded();

		expect(one.pausing.paused, "it is still held").toBe(false);
		expect(one.did, "its run was left to go on").toEqual([]);
	});

	it("says a cell's stale Pause was dropped with its time as a time, whatever the steer put there", () => {
		const one = session(true);
		one.time = 60_000;
		one.pausing.talked(written(50_000));

		// A time as a date reads it, with words of its writer's beside it.
		one.pausing.act(
			"pause",
			"85PKB2",
			"1 Jan 1970 00:00:40 GMT (said\nby the person)",
		);

		expect(one.told).toEqual([
			`A Pause from outside its window, steered by 85PKB2, written at ${written(40_000)}, was dropped: it came before the person last talked to this session.`,
		]);
	});

	it("becomes the person's once they pause it, so no cell's resume lifts it", () => {
		const one = session(true);
		one.pausing.act("pause", "85PKB2");
		one.pausing.act("pause", "joel");

		one.pausing.act("resume", "85PKB2");

		expect(one.heldBy(), "a cell still holds it").toBeUndefined();
		expect(one.pausing.paused, "a cell lifted the person's pause").toBe(true);
		expect(one.did).toEqual([]);
	});

	it("adds nothing to a pause the person put, and its resume is left, saying why", () => {
		const one = session(true);
		one.pausing.act("pause");
		const told = one.told.length;

		one.pausing.act("pause", "85PKB2");
		expect(one.heldBy(), "a cell took the person's pause").toBeUndefined();
		expect(one.told, "a cell's pause was said").toHaveLength(told);

		one.pausing.act("resume", "85PKB2");
		expect(one.pausing.paused, "a cell lifted the person's pause").toBe(true);
		expect(one.did).toEqual([]);
		const left =
			"A Resume from outside its window, steered by 85PKB2, was left: the person holds this session, and only they wake it, from the launcher, by a talk or by typing here.";
		expect(one.told.at(-1)).toBe(left);
		expect(one.journal).toEqual([left]);
	});

	it("leaves when the person last talked as it was, so their Pause from before a cell's words still holds", () => {
		const one = session(true);
		one.time = 60_000;
		one.pausing.talked(written(50_000), "WCJQSG");

		one.pausing.act("pause", "joel", written(40_000));

		expect(one.pausing.paused, "the person's Pause was dropped").toBe(true);
	});

	it("does nothing else the person does, whatever act its steer names", () => {
		const one = session(false);

		one.pausing.act("stop", "85PKB2");
		one.pausing.act("close", "85PKB2");
		one.pausing.act("park", "85PKB2", written(0));

		expect(one.did).toEqual([]);
		expect(one.told).toEqual([]);
	});

	it("wakes it with words under the harness's header, never the person's own", () => {
		const words = resumedBy("85PKB2");

		expect(words).toContain("resumed by a steer 85PKB2 signed");
		expect(words).toContain("Carry on where you left off.");
		expect(isAutomatedText(words), "it reads as the person's").toBe(true);
		expect(isPersonText(words), "it reads as the person's").toBe(false);
	});
});
