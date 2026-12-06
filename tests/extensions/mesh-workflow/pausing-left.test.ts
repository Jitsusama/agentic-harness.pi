/**
 * Whether what waits in a session's steer inbox leaves it paused once
 * taken (leavesPaused), which a start reads before its first look: the
 * person's pause stands until their own resume, stop or talk, and a
 * cell's hold until a resume or anyone's words.
 */
import { describe, expect, it } from "vitest";
import { leavesPaused } from "../../../extensions/mesh-workflow/pausing.ts";

const pause = (from: string) => ({ text: "", act: "pause" as const, from });
const resume = (from: string) => ({ text: "", act: "resume" as const, from });
const stop = (from: string) => ({ text: "", act: "stop" as const, from });
const talk = (from: string) => ({ text: "carry on", from });

describe("what waits in an inbox", () => {
	it.each([
		["nothing", []],
		["the person's resume alone", [resume("joel")]],
		["their resume after their pause", [pause("joel"), resume("joel")]],
		[
			"their resume, as the node writes it, after a pause as they sign it",
			[pause("Joel"), resume("person")],
		],
		[
			"a resume nobody signed after their pause",
			[pause("joel"), { text: "", act: "resume" as const }],
		],
		["their stop after their pause", [pause("joel"), stop("joel")]],
		["their talk after their pause", [pause("joel"), talk("joel")]],
		[
			"a cell's resume after a cell's hold",
			[pause("WCJQSG"), resume("85PKB2")],
		],
		["a cell's words after a cell's hold", [pause("WCJQSG"), talk("85PKB2")]],
		["their talk after a cell's hold", [pause("WCJQSG"), talk("joel")]],
	])("leaves it running: %s", (_what, waiting) => {
		expect(leavesPaused(waiting), "it counted as paused").toBe(false);
	});

	it.each([
		["the person's pause", [pause("joel")]],
		["a pause nobody signed", [{ text: "", act: "pause" as const }]],
		["a cell's hold", [pause("WCJQSG")]],
		["a cell's resume after their pause", [pause("joel"), resume("WCJQSG")]],
		["a cell's words after their pause", [pause("joel"), talk("WCJQSG")]],
		["a cell's stop after a cell's hold", [pause("WCJQSG"), stop("85PKB2")]],
		[
			"a cell's resume after their pause took a hold over",
			[pause("WCJQSG"), pause("joel"), resume("WCJQSG")],
		],
		[
			"a cell's resume after a hold put on their pause",
			[pause("joel"), pause("WCJQSG"), resume("WCJQSG")],
		],
		["their pause after their talk", [talk("joel"), pause("joel")]],
		[
			"a park, a fill and a move after their pause",
			[
				pause("joel"),
				{ text: "", act: "park" as const, from: "joel" },
				{ text: "ready", act: "fill" as const, from: "joel" },
				{ text: "", act: "move" as const, from: "joel", to: "tab" },
			],
		],
		[
			"a carry a node ordered after their pause",
			[
				pause("joel"),
				{ text: "", ordered: { to: "there", why: "load", by: "node@here" } },
			],
		],
	])("leaves it paused: %s", (_what, waiting) => {
		expect(leavesPaused(waiting), "it counted as running").toBe(true);
	});
});
