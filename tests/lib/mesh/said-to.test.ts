import { describe, expect, it } from "vitest";
import { SAID_COMMAND, saidFrom } from "../../../lib/mesh/said-to.ts";

const SINCE = Date.parse("2026-11-24T00:00:00Z");

/** One thing said, as `mycelium said` writes it. */
function line(said: Record<string, unknown>): string {
	return JSON.stringify({ kind: "said", machine: "optimus", ...said });
}

describe("what the person said to sessions", () => {
	it("asks the node the one way the surfaces table names", () => {
		expect(SAID_COMMAND).toEqual(["said"]);
	});

	/** Each address in `listing` with how its word stands, newest first. */
	const standings = (listing: readonly string[]) =>
		saidFrom(listing.join("\n"), SINCE, 20).map((one) => [
			one.address,
			one.standing,
		]);

	it("says how each stands: answered, being worked on, not taken up, or put in a prompt", () => {
		expect(
			standings([
				line({
					address: "A",
					at: "2026-11-24T10:00:00Z",
					text: "one",
					talk: "said-1",
					taken_up: "x",
					answered: "y",
				}),
				line({
					address: "B",
					at: "2026-11-24T11:00:00Z",
					text: "two",
					talk: "said-2",
					taken_up: "x",
				}),
				line({
					address: "C",
					at: "2026-11-24T12:00:00Z",
					text: "three",
					talk: "said-3",
				}),
				line({
					address: "D",
					at: "2026-11-24T13:00:00Z",
					text: "four",
					act: "fill",
				}),
			]),
		).toEqual([
			["D", "put in its prompt"],
			["C", "not taken up"],
			["B", "working"],
			["A", "answered"],
		]);
	});

	it("says a word whose talk didn't open here as sent, not as ignored", () => {
		expect(
			standings([
				line({ address: "A", at: "2026-11-24T10:00:00Z", text: "one" }),
				line({
					address: "B",
					at: "2026-11-24T11:00:00Z",
					text: "two",
					talk: "said-2",
					taken_up: "x",
				}),
			]),
		).toEqual([
			["B", "working"],
			["A", "sent, its answers not followed here"],
		]);
	});

	it("leaves an act as it was, with words or without, since it opens no talk", () => {
		expect(
			standings([
				line({ address: "A", at: "2026-11-24T10:00:00Z", act: "pause" }),
				line({
					address: "B",
					at: "2026-11-24T11:00:00Z",
					text: "",
					act: "pause",
				}),
				line({
					address: "C",
					at: "2026-11-24T12:00:00Z",
					text: "stop there",
					act: "stop",
				}),
				// A wake alone: no words, no act.
				line({ address: "D", at: "2026-11-24T13:00:00Z", text: "" }),
			]),
		).toEqual([
			["D", "not taken up"],
			["C", "not taken up"],
			["B", "not taken up"],
			["A", "not taken up"],
		]);
	});

	// A node that names talks marks only a word that names one, so a
	// marked word with no talk says its node names none.
	it.each([
		["taken up", { taken_up: "x" }, "working"],
		["answered", { answered: "y" }, "answered"],
		[
			"failed",
			{ failed: { at: "2026-11-24T10:05:00Z", why: "stopped" } },
			"nothing took it",
		],
	])(
		"reads a listing as it always did where a word %s names no talk",
		(_, marks, standing) => {
			expect(
				standings([
					line({
						address: "A",
						at: "2026-11-24T10:00:00Z",
						text: "one",
						...marks,
					}),
					line({ address: "B", at: "2026-11-24T11:00:00Z", text: "two" }),
				]),
			).toEqual([
				["B", "not taken up"],
				["A", standing],
			]);
		},
	);

	it("says a word its session ended its turn on as ended, and an answer nothing took as that", () => {
		const failed = {
			at: "2026-11-24T10:05:00Z",
			why: "the run wrote no reply",
		};
		expect(
			standings([
				line({
					address: "A",
					at: "2026-11-24T10:00:00Z",
					text: "one",
					talk: "said-1",
					taken_up: "x",
					failed,
				}),
				line({
					address: "B",
					at: "2026-11-24T11:00:00Z",
					text: "two",
					talk: "said-2",
					taken_up: "x",
					answered: "y",
					failed,
				}),
				line({
					address: "C",
					at: "2026-11-24T12:00:00Z",
					text: "three",
					talk: "said-3",
					failed,
				}),
				line({
					address: "D",
					at: "2026-11-24T13:00:00Z",
					text: "four",
					talk: "said-4",
					failed: "not as the node writes it",
				}),
			]),
		).toEqual([
			["D", "not taken up"],
			["C", "nothing took it"],
			["B", "answered"],
			["A", "ended with no answer"],
		]);
	});

	it("keeps only what was said since, the newest few", () => {
		const listing = [
			line({ address: "OLD", at: "2026-11-23T23:59:59Z", text: "old" }),
			line({ address: "A", at: "2026-11-24T01:00:00Z", text: "a" }),
			line({ address: "B", at: "2026-11-24T02:00:00Z", text: "b" }),
			line({ address: "C", at: "2026-11-24T03:00:00Z", text: "c" }),
		].join("\n");

		expect(saidFrom(listing, SINCE, 2).map((one) => one.address)).toEqual([
			"C",
			"B",
		]);
		expect(saidFrom(listing, SINCE, 10).map((one) => one.address)).toEqual([
			"C",
			"B",
			"A",
		]);
	});

	it("holds what he said to one line, and skips what is no such thing", () => {
		const listing = [
			line({
				address: "A",
				at: "2026-11-24T01:00:00Z",
				text: "first\n\nAttached:\n- window",
			}),
			"{torn",
			line({ at: "2026-11-24T01:00:00Z", text: "to nobody" }),
			line({ address: "B", at: "whenever", text: "no time" }),
		].join("\n");

		const said = saidFrom(listing, SINCE, 10);

		expect(said.map((one) => one.address)).toEqual(["A"]);
		expect(said[0]?.text).not.toContain("\n");
		expect(said[0]?.machine).toBe("optimus");
	});
});
