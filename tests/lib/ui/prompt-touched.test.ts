/**
 * A prompt tells its closer of each key pressed in it.
 *
 * What takes back a panel nobody answers (lib/guardian/unanswered.ts)
 * must tell one left alone from one being read, and only the prompt
 * sees the keys. These run on a real TUI, as gate-close.test.ts does.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promptSingle, promptTabbed } from "../../../lib/ui/panel.ts";
import type { PromptCloser } from "../../../lib/ui/types.ts";
import { type PiScreen, pinStdout, piScreen } from "./pi-screen.ts";

const COLUMNS = 120;
const ROWS = 30;
const DOWN = "\x1b[B";
/** The down arrow let go, as Kitty's protocol reports it. */
const DOWN_RELEASED = "\x1b[1;1:3B";
const ESCAPE = "\x1b";

let s: PiScreen;
let unpin: () => void;

beforeEach(() => {
	unpin = pinStdout(COLUMNS, ROWS);
	s = piScreen(COLUMNS, ROWS);
});

afterEach(() => {
	s.stop();
	unpin();
});

/** A closer that counts the keys it is told of. */
function counting(): { closer: PromptCloser; keys: () => number } {
	let keys = 0;
	return {
		closer: {
			signal: new AbortController().signal,
			verdict: "taken back",
			touched: () => {
				keys += 1;
			},
		},
		keys: () => keys,
	};
}

describe("a prompt with a closer that asks to be told of keys", () => {
	it("tells it of each key pressed in a single prompt", async () => {
		const told = counting();
		const answer = promptSingle(s.ctx(), {
			title: "GATE",
			content: () => ["GATE body"],
			actions: [{ key: "r", label: "Reject" }],
			closer: told.closer,
		});
		expect(await s.settled()).toContain("GATE body");
		expect(told.keys(), "told before any key").toBe(0);

		s.terminal.press(DOWN);
		s.terminal.press(DOWN);
		expect(told.keys()).toBe(2);

		s.terminal.press(ESCAPE);
		expect(await answer).toBeNull();
	});

	it("tells it of each key pressed in a tabbed prompt", async () => {
		const told = counting();
		const answer = promptTabbed(s.ctx(), {
			items: ["one", "two"].map((n) => ({
				label: n,
				views: [{ key: "c", label: "Body", content: () => [`tab ${n} body`] }],
			})),
			actions: [{ key: "r", label: "Reject" }],
			closer: told.closer,
		});
		expect(await s.settled()).toContain("tab one body");

		s.terminal.press(DOWN);
		expect(told.keys()).toBe(1);

		s.terminal.press(ESCAPE);
		expect(await answer).toBeNull();
	});

	it("counts a key let go as no key", async () => {
		const told = counting();
		const answer = promptSingle(s.ctx(), {
			title: "GATE",
			content: () => ["GATE body"],
			actions: [{ key: "r", label: "Reject" }],
			closer: told.closer,
		});
		await s.settled();

		s.terminal.press(DOWN_RELEASED);
		expect(told.keys()).toBe(0);

		s.terminal.press(ESCAPE);
		expect(await answer).toBeNull();
	});
});
