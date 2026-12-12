/**
 * A held session's suspend key is taken from pi, which would stop
 * itself for a shell that isn't there, and says why it did nothing.
 */

import { describe, expect, it } from "vitest";
import { takeSuspend } from "../../../extensions/terminal-modes-widget/suspend.ts";
import { SUSPEND_SAID } from "../../../lib/internal/session/stays-running.ts";

type Listener = (data: string) => { consume?: boolean } | undefined;

/** pi's UI as the taking meets it: its input listeners and its notices. */
function ui() {
	const listeners: Listener[] = [];
	const said: [string, string | undefined][] = [];
	return {
		listeners,
		said,
		onTerminalInput: (listener: Listener) => {
			listeners.push(listener);
			return () => {
				listeners.splice(listeners.indexOf(listener), 1);
			};
		},
		notify: (message: string, kind?: string) => {
			said.push([message, kind]);
		},
	};
}

const SUSPEND = "\x1a";
const isSuspend = (data: string) => data === SUSPEND;

describe("a held session's suspend key", () => {
	it("never reaches pi", () => {
		const given = ui();
		takeSuspend(given, isSuspend);

		expect(given.listeners[0]?.(SUSPEND)).toEqual({ consume: true });
	});

	it("says why nothing happened, as plain news", () => {
		const given = ui();
		takeSuspend(given, isSuspend);

		given.listeners[0]?.(SUSPEND);

		expect(given.said).toEqual([[SUSPEND_SAID, "info"]]);
	});

	it("leaves every other key to pi, and says nothing of it", () => {
		const given = ui();
		takeSuspend(given, isSuspend);

		expect(given.listeners[0]?.("z")).toBeUndefined();
		expect(given.listeners[0]?.("\x19")).toBeUndefined();
		expect(given.said).toEqual([]);
	});

	it("gives the key back when ended", () => {
		const given = ui();
		const end = takeSuspend(given, isSuspend);

		end();

		expect(given.listeners).toHaveLength(0);
	});

	it("reads the key as the person bound it: Ctrl+Z as pi ships", () => {
		const given = ui();
		takeSuspend(given);

		expect(given.listeners[0]?.(SUSPEND)).toEqual({ consume: true });
		expect(given.listeners[0]?.("\x03")).toBeUndefined();
	});
});
