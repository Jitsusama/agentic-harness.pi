/**
 * The terminal modes widget's wiring: a session a holder keeps is never
 * left stopped, since no shell stands above it to wake it. It hears the
 * stop signal and takes the suspend key; a session no holder keeps, and
 * a conversation in a host, are left as pi has them.
 */

import {
	getKeybindings,
	KeybindingsManager,
	setKeybindings,
	TUI_KEYBINDINGS,
} from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import terminalModesWidget from "../../../extensions/terminal-modes-widget/index.ts";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { SUSPEND_SAID } from "../../../lib/internal/session/stays-running.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Listener = (data: string) => { consume?: boolean } | undefined;

const SUSPEND = "\x1a";
const KEYS_BEFORE = getKeybindings();
let heardBefore: number;

beforeEach(() => {
	heardBefore = process.listenerCount("SIGTSTP");
	// pi's keys as it sets them at its start: suspend on Ctrl+Z.
	setKeybindings(
		new KeybindingsManager({
			...TUI_KEYBINDINGS,
			"app.suspend": { defaultKeys: "ctrl+z", description: "Suspend" },
		}),
	);
	// Never pi-tui's log of the runner's own pi.
	vi.stubEnv("PI_TUI_DEBUG_REDRAW", "0");
	// The runner may itself be a held pi; each test says whether it is.
	vi.stubEnv("MYCELIUM_HELD", undefined);
});

afterEach(() => {
	setKeybindings(KEYS_BEFORE);
	vi.unstubAllEnvs();
});

/** How many more hear the stop signal than before the test. */
const hearing = () => process.listenerCount("SIGTSTP") - heardBefore;

async function started(options: { hasUI?: boolean } = {}) {
	const pi = fakePi();
	terminalModesWidget(pi);
	const listeners: Listener[] = [];
	const said: string[] = [];
	const ctx = {
		hasUI: options.hasUI ?? true,
		sessionManager: { getSessionId: () => "0199aaaa-wired" },
		ui: {
			onTerminalInput: (listener: Listener) => {
				listeners.push(listener);
				return () => {
					listeners.splice(listeners.indexOf(listener), 1);
				};
			},
			setWidget: () => {},
			notify: (message: string) => {
				said.push(message);
			},
		},
	};
	const fire = async (event: string, reason?: string) => {
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			await handler({ type: event, ...(reason ? { reason } : {}) }, ctx);
		}
	};
	await fire("session_start");
	const press = (data: string) => listeners.map((listener) => listener(data));
	return { fire, press, said, listeners };
}

describe("a session a holder keeps", () => {
	beforeEach(() => {
		vi.stubEnv("MYCELIUM_HELD", "held-1");
	});

	it("hears the stop signal, and no longer once it ends", async () => {
		const { fire } = await started();
		expect(hearing()).toBe(1);

		await fire("session_shutdown", "quit");

		expect(hearing()).toBe(0);
	});

	it("takes the suspend key and says why", async () => {
		const { press, said, fire } = await started();

		expect(press(SUSPEND)).toEqual([{ consume: true }]);
		expect(said).toEqual([SUSPEND_SAID]);
		await fire("session_shutdown", "quit");
	});

	it("gives the key back at its end", async () => {
		const { fire, listeners } = await started();

		await fire("session_shutdown", "quit");

		expect(listeners).toHaveLength(0);
	});

	it("hears once however often a session starts in the process", async () => {
		const { fire, listeners } = await started();

		await fire("session_start");
		await fire("session_start");

		expect(hearing()).toBe(1);
		expect(listeners).toHaveLength(1);
		await fire("session_shutdown", "quit");
	});

	it("hears the signal with no terminal, where no key can be taken", async () => {
		const { fire, listeners } = await started({ hasUI: false });

		expect(hearing()).toBe(1);
		expect(listeners).toHaveLength(0);
		await fire("session_shutdown", "quit");
	});

	it("is left alone in a host, which suspends only the viewer", async () => {
		const env = { get: (name: string) => process.env[name] };
		const uninstall = installHost({ env: () => env } as unknown as Host);
		try {
			const { press, fire } = await started();

			expect(hearing()).toBe(0);
			expect(press(SUSPEND)).toEqual([]);
			await fire("session_shutdown", "quit");
		} finally {
			uninstall();
		}
	});
});

describe("a session no holder keeps", () => {
	it("suspends as pi has it: a shell above it wakes it", async () => {
		const { press, fire } = await started();

		expect(hearing()).toBe(0);
		expect(press(SUSPEND)).toEqual([]);
		await fire("session_shutdown", "quit");
	});

	it("is not held by an empty name", async () => {
		vi.stubEnv("MYCELIUM_HELD", "");

		const { fire } = await started();

		expect(hearing()).toBe(0);
		await fire("session_shutdown", "quit");
	});
});
