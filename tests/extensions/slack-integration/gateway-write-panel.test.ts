/**
 * The panel a gateway Slack write is asked about on shows every field
 * whole: the fourth round on #2757 found the cases read what a mock
 * of it was handed, while the panel itself drew each field on one
 * line that was cut at its edge.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
	confirmGatewayWrite,
	fieldLines,
	writeLines,
} from "../../../extensions/slack-integration/confirmation.ts";
import { resetUnanswered } from "../../../lib/guardian/unanswered.ts";
import { resetAway } from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { promptSingle } from "../../../lib/ui/panel.ts";

vi.mock("../../../lib/ui/panel.ts", () => ({
	promptSingle: vi.fn(() => new Promise(() => {})),
	promptTabbed: vi.fn(),
}));

const SCREEN = {
	hasUI: true,
	ui: { setStatus: () => {} },
} as unknown as ExtensionContext;

/** A theme that draws text as it is. */
const PLAIN = new Proxy(
	{},
	{
		get:
			() =>
			(...given: string[]) =>
				given.at(-1) ?? "",
	},
) as never;

beforeAll(() => declareGuards(GUARDS.slack));
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	resetUnanswered();
	resetAway();
	vi.useRealTimers();
	vi.mocked(promptSingle).mockClear();
});

it("draws every field of a gateway write whole at the panel's width", async () => {
	const text = Array.from({ length: 80 }, (_, at) => `word${at}`).join(" ");
	void confirmGatewayWrite(SCREEN, "slack_post_message", {
		channel: "C-all",
		text,
		blocks: [{ type: "section", text: "y".repeat(120) }],
	});
	await vi.advanceTimersByTimeAsync(0);
	const panel = vi.mocked(promptSingle).mock.calls[0]?.[1];
	if (typeof panel?.content !== "function") throw new Error("no panel opened");
	const lines = panel.content(PLAIN, 50);
	const drawn = lines.map((line) => line.trim()).join(" ");

	expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(50);
	expect(drawn).toContain("Run slack_post_message");
	expect(drawn).toContain("channel: C-all");
	expect(drawn).toContain(`text: ${text}`);
	expect(drawn.replaceAll(" ", "")).toContain("y".repeat(120));
});

it("says every field's name first, and draws the shortest field first", async () => {
	const text = Array.from({ length: 80 }, (_, at) => `word${at}`).join(" ");
	void confirmGatewayWrite(SCREEN, "slack_post_message", {
		text,
		thread_ts: "1.1",
		channel: "C-all",
	});
	await vi.advanceTimersByTimeAsync(0);
	const panel = vi.mocked(promptSingle).mock.calls[0]?.[1];
	if (typeof panel?.content !== "function") throw new Error("no panel opened");

	expect(panel.content(PLAIN, 50).slice(3, 7)).toEqual([
		" Fields: text, thread_ts, channel",
		" thread_ts: 1.1",
		" channel: C-all",
		" text: word0 word1 word2 word3 word4 word5",
	]);
});

it("draws a field's name that holds more than a name quoted, on one line", () => {
	expect(fieldLines("thread_ts: 1.1\nx", "", 80)).toEqual([
		' "thread_ts: 1.1\\nx": ',
	]);
	expect(fieldLines("c\u202ed", "x", 80)).toEqual([` "c\\u202ed": x`]);
	expect(writeLines({ "a b": 1, "c\u202ed": 2 }, 80)[0]).toBe(
		' Fields: "a b", "c\\u202ed"',
	);
});

it("draws a run of blank lines as one line that says how many", () => {
	const text = `ok${"\n".repeat(60)}the rest\n\n \nlast\n\n`;

	expect(fieldLines("text", text, 80)).toEqual([
		" text: ok",
		"   (59 blank lines)",
		"   the rest",
		"   (2 blank lines)",
		"   last",
		"   (2 blank lines)",
	]);
	expect(fieldLines("text", "one\n\ntwo", 80)).toEqual([
		" text: one",
		"   ",
		"   two",
	]);
});

it.each([
	["a zero-width space", "\u200b"],
	["a word joiner", "\u2060"],
	["a soft hyphen", "\u00ad"],
	["a blank of braille", "\u2800"],
	["a filler", "\u3164"],
	["a filler of another script", "\u115f"],
	["a joiner", "\u200d"],
])("draws a run of lines holding only %s as one line too", (_what, mark) => {
	const text = `ok${`\n${mark}`.repeat(60)}\nthe rest`;

	expect(fieldLines("text", text, 80)).toEqual([
		" text: ok",
		"   (60 blank lines)",
		"   the rest",
	]);
});

it("marks the line that counts blank ones as the panel's own, not the text's", () => {
	const label = (text: string) => `<${text}>`;
	const counted = fieldLines("text", `ok${"\n".repeat(60)}end`, 80, label);
	const written = fieldLines("text", "ok\n(59 blank lines)\nend", 80, label);

	expect(counted).toEqual([" <text:> ok", "   <(59 blank lines)>", "   end"]);
	expect(written).toEqual([" <text:> ok", "   (59 blank lines)", "   end"]);
});
