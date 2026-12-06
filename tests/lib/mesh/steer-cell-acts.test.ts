/**
 * What a steer a cell signs may do: hold a session or wake it, as `/cell`
 * asks through the node, and nothing else of what the person does. The node passes a steer that names a cell as it was said,
 * so the address is whom the steer claims, never proof of who wrote it.
 */
import { describe, expect, it } from "vitest";
import { steerFrom } from "../../../lib/mesh/steer.ts";

const AT = "2026-12-06T07:00:00.000Z";

/** A steer as `said`, read as the inbox reads a file. */
const read = (said: Record<string, unknown>) =>
	steerFrom(JSON.stringify({ at: AT, ...said }), "f");

describe("a steer a cell signs", () => {
	it("holds or wakes a session, keeping who signed it", () => {
		expect(read({ act: "pause", from: "85PKB2" })).toEqual({
			text: "",
			act: "pause",
			at: AT,
			from: "85PKB2",
			file: "f",
		});
		expect(read({ act: "resume", from: "85pkb2" })?.act).toBe("resume");
	});

	it("wakes with none of its words, which only the person's resume carries", () => {
		expect(
			read({ act: "resume", text: "and drop the tests", from: "85PKB2" }),
		).toEqual({ text: "", act: "resume", at: AT, from: "85PKB2", file: "f" });
		expect(
			read({ act: "resume", text: "carry on", from: "joel" })?.text,
			"the person's",
		).toBe("carry on");
	});

	it("does nothing else the person does, and is read for its words alone", () => {
		for (const act of ["stop", "park", "close", "fill"]) {
			expect(read({ act, from: "85PKB2" }), `a bare ${act}`).toBeUndefined();
			expect(read({ act, text: "look", from: "85PKB2" }), act).toEqual({
				text: "look",
				at: AT,
				from: "85PKB2",
				file: "f",
			});
		}
		expect(
			read({ act: "carry", to: "penelope", from: "85PKB2" }),
			"a carry",
		).toBeUndefined();
		expect(
			read({ act: "move", to: "background", from: "85PKB2" }),
			"a move",
		).toBeUndefined();
	});

	it("holds nothing where what signed it is no cell's address", () => {
		for (const from of ["machine", "node@optimus", "a cell", "X".repeat(9)]) {
			expect(read({ act: "pause", from }), from).toBeUndefined();
		}
	});
});
