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

/** A closer that counts the keys it is told of, and its showings. */
function counting(): {
	closer: PromptCloser;
	keys: () => number;
	shown: () => number;
} {
	let keys = 0;
	let shown = 0;
	return {
		closer: {
			signal: new AbortController().signal,
			verdict: "taken back",
			touched: () => {
				keys += 1;
			},
			shown: () => {
				shown += 1;
			},
		},
		keys: () => keys,
		shown: () => shown,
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
		expect(told.shown(), "told once it had the screen").toBe(1);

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
		expect(told.shown(), "told once it had the screen").toBe(1);

		s.terminal.press(DOWN);
		expect(told.keys()).toBe(1);

		s.terminal.press(ESCAPE);
		expect(await answer).toBeNull();
	});

	it("tells a prompt that waits behind another only once it has the screen", async () => {
		const first = promptSingle(s.ctx(), {
			title: "FIRST",
			content: () => ["FIRST body"],
			actions: [{ key: "r", label: "Reject" }],
		});
		const told = counting();
		const second = promptSingle(s.ctx(), {
			title: "SECOND",
			content: () => ["SECOND body"],
			actions: [{ key: "r", label: "Reject" }],
			closer: told.closer,
		});
		expect(await s.settled()).toContain("FIRST body");
		expect(told.shown(), "told while it waited its turn").toBe(0);

		s.terminal.press(ESCAPE);
		expect(await first).toBeNull();
		expect(await s.settled()).toContain("SECOND body");
		expect(told.shown()).toBe(1);

		s.terminal.press(ESCAPE);
		expect(await second).toBeNull();
	});

	it("never draws a prompt its closer takes back as it gets the screen", async () => {
		const first = promptSingle(s.ctx(), {
			title: "FIRST",
			content: () => ["FIRST body"],
			actions: [{ key: "r", label: "Reject" }],
		});
		// The mount tells the closer before it draws, and nothing is
		// left listening for a stop by then: only the mount's own look
		// at the signal keeps a panel for nobody off the screen.
		const closing = new AbortController();
		const second = promptSingle(s.ctx(), {
			title: "SECOND",
			content: () => ["SECOND body"],
			actions: [{ key: "r", label: "Reject" }],
			closer: {
				signal: closing.signal,
				verdict: "taken back",
				shown: () => closing.abort(),
			},
		});
		expect(await s.settled()).toContain("FIRST body");

		s.terminal.press(ESCAPE);
		expect(await first).toBeNull();
		expect(await second, "answered by a panel nobody was shown").toBeNull();
		expect(await s.settled()).not.toContain("SECOND body");
	});

	it("tells it of each key typed into a note, which is the person too", async () => {
		const told = counting();
		const answer = promptSingle(s.ctx(), {
			title: "GATE",
			content: () => ["GATE body"],
			actions: [{ key: "r", label: "Reject" }],
			closer: told.closer,
		});
		await s.settled();

		s.terminal.press("R");
		s.terminal.press("n");
		s.terminal.press("o");
		expect(told.keys()).toBe(3);

		s.terminal.press(ESCAPE);
		s.terminal.press(ESCAPE);
		expect(await answer).toBeNull();
	});
});
