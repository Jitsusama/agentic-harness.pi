/**
 * A held session's suspend key is taken from pi, which would stop
 * itself for a shell that isn't there, and says why it did nothing.
 */

import {
	getKeybindings,
	KeybindingsManager,
	setKeybindings,
	TUI_KEYBINDINGS,
} from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it } from "vitest";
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
const CTRL_Y = "\x19";
const isSuspend = (data: string) => data === SUSPEND;

const KEYS_BEFORE = getKeybindings();

/** pi's keys as it sets them at its start, with what the person bound. */
function piKeys(bound: { "app.suspend"?: "ctrl+y" } = {}) {
	setKeybindings(
		new KeybindingsManager(
			{
				...TUI_KEYBINDINGS,
				"app.suspend": { defaultKeys: "ctrl+z", description: "Suspend" },
			},
			bound,
		),
	);
}

afterEach(() => {
	setKeybindings(KEYS_BEFORE);
});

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
		expect(given.listeners[0]?.(CTRL_Y)).toBeUndefined();
		expect(given.said).toEqual([]);
	});

	it("gives the key back when ended", () => {
		const given = ui();
		const end = takeSuspend(given, isSuspend);

		end();

		expect(given.listeners).toHaveLength(0);
	});

	it("is Ctrl+Z as pi ships", () => {
		piKeys();
		const given = ui();
		takeSuspend(given);

		expect(given.listeners[0]?.(SUSPEND)).toEqual({ consume: true });
		expect(given.listeners[0]?.(CTRL_Y)).toBeUndefined();
	});

	it("is whatever key the person bound to suspend, and no longer Ctrl+Z", () => {
		piKeys({ "app.suspend": "ctrl+y" });
		const given = ui();
		takeSuspend(given);

		expect(given.listeners[0]?.(CTRL_Y)).toEqual({ consume: true });
		expect(given.listeners[0]?.(SUSPEND)).toBeUndefined();
	});

	it("takes the key's press as kitty's keyboard protocol reports it", () => {
		piKeys();
		const given = ui();
		takeSuspend(given);

		expect(given.listeners[0]?.("\x1b[122;5u")).toEqual({ consume: true });
		expect(given.listeners[0]?.("\x1b[122;5:1u")).toEqual({ consume: true });
	});

	// A key held down repeats many times a second.
	it("says why once while the key repeats, and takes each repeat", () => {
		const given = ui();
		let at = 10_000;
		takeSuspend(given, isSuspend, () => at);

		const taken = [0, 40, 1_999].map((later) => {
			at = 10_000 + later;
			return given.listeners[0]?.(SUSPEND);
		});

		expect(taken).toEqual([
			{ consume: true },
			{ consume: true },
			{ consume: true },
		]);
		expect(given.said).toHaveLength(1);
	});

	it("says why again at a press a couple of seconds on", () => {
		const given = ui();
		let at = 10_000;
		takeSuspend(given, isSuspend, () => at);
		given.listeners[0]?.(SUSPEND);

		at = 12_000;
		given.listeners[0]?.(SUSPEND);

		expect(given.said).toHaveLength(2);
	});

	it("says why at the first press, whatever the clock reads", () => {
		const given = ui();
		takeSuspend(given, isSuspend, () => 0);

		given.listeners[0]?.(SUSPEND);

		expect(given.said).toHaveLength(1);
	});

	it("leaves the key's release to pi", () => {
		piKeys();
		const given = ui();
		takeSuspend(given);

		// Ctrl+Z let go, as kitty's keyboard protocol reports it.
		expect(given.listeners[0]?.("\x1b[122;5:3u")).toBeUndefined();
		expect(given.said).toEqual([]);
	});
});
