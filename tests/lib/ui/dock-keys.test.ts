/**
 * What the dock counts as typing. A gate waits for the person to stop
 * typing before it takes focus, so a focus or mouse report counted as a
 * key holds it back while they are elsewhere.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	keysWatched,
	lastKeyAt,
	lastSeenAt,
	watchKeys,
} from "../../../lib/ui/dock.ts";
import { FOCUS_IN, FOCUS_OUT } from "../../../lib/ui/terminal-reports.ts";

/** A terminal context whose input reaches the returned `send`. */
function watched() {
	let listener: ((data: string) => unknown) | undefined;
	const ctx = {
		hasUI: true,
		mode: "tui",
		ui: {
			onTerminalInput: (handler: (data: string) => unknown) => {
				listener = handler;
				return () => {
					listener = undefined;
				};
			},
		},
	} as unknown as ExtensionContext;
	const stop = watchKeys(ctx);
	return { send: (data: string) => listener?.(data), stop };
}

afterEach(() => {
	vi.useRealTimers();
});

describe("the window's watch", () => {
	it("stands until the last of its watchers stops, however often one does", () => {
		const first = watched();
		const second = watched();

		first.stop();
		first.stop();
		expect(keysWatched(), "with one still watching").toBe(true);

		second.stop();
		expect(keysWatched(), "with none").toBe(false);
	});
});

describe("the dock's typing", () => {
	it("counts a key, not focus moving or the mouse", () => {
		vi.useFakeTimers();
		const { send, stop } = watched();
		vi.setSystemTime(1_000_000);
		send("a");
		vi.setSystemTime(2_000_000);
		send(FOCUS_OUT);
		send(FOCUS_IN);
		send("\x1b[<35;10;5M");
		send("\x1b[<0;10;5M");
		expect(lastKeyAt()).toEqual(1_000_000);
		send("b");
		expect(lastKeyAt()).toEqual(2_000_000);
		stop();
	});

	it("sees the person in a key, a click, a scroll and focus arriving, and in nothing else", () => {
		vi.useFakeTimers();
		const { send, stop } = watched();
		const seenAfter = (data: string, at: number) => {
			vi.setSystemTime(at);
			send(data);
			return lastSeenAt();
		};

		expect({
			key: seenAfter("a", 1_000_000),
			focusLeaving: seenAfter(FOCUS_OUT, 2_000_000),
			pointerPassing: seenAfter("\x1b[<35;10;5M", 3_000_000),
			terminalAnswering: seenAfter("\x1b[6;20;10t", 4_000_000),
			focusArriving: seenAfter(FOCUS_IN, 5_000_000),
			click: seenAfter("\x1b[<0;10;5M", 6_000_000),
			scroll: seenAfter("\x1b[<65;10;5M", 7_000_000),
		}).toEqual({
			key: 1_000_000,
			focusLeaving: 1_000_000,
			pointerPassing: 1_000_000,
			terminalAnswering: 1_000_000,
			focusArriving: 5_000_000,
			click: 6_000_000,
			scroll: 7_000_000,
		});
		stop();
	});
});
