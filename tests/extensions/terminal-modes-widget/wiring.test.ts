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
let resizedBefore: number;

beforeEach(() => {
	heardBefore = process.listenerCount("SIGTSTP");
	resizedBefore = process.stdout.listenerCount("resize");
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
	// The guard is its process's, so a test takes off what it put on.
	for (const heard of process.listeners("SIGTSTP").slice(heardBefore)) {
		process.off("SIGTSTP", heard);
	}
});

/** How many more hear the stop signal than before the test. */
const hearing = () => process.listenerCount("SIGTSTP") - heardBefore;

/** How many more hear the terminal change size than before the test. */
const resizing = () => process.stdout.listenerCount("resize") - resizedBefore;

async function started(options: { hasUI?: boolean; takesKeys?: boolean } = {}) {
	const pi = fakePi();
	terminalModesWidget(pi);
	const listeners: Listener[] = [];
	const said: string[] = [];
	const ctx = {
		hasUI: options.hasUI ?? true,
		sessionManager: { getSessionId: () => "0199aaaa-wired" },
		ui: {
			onTerminalInput: (listener: Listener) => {
				if (options.takesKeys === false) throw new Error("no input here");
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

	// The guard is the process's, not a session's: one that came off at
	// a session's end left a held pi stoppable while it reloaded.
	it("hears the stop signal, and still once its session ends", async () => {
		const { fire } = await started();
		expect(hearing()).toBe(1);

		await fire("session_shutdown", "reload");

		expect(hearing()).toBe(1);
	});

	it("hears once however many loads the process has had", async () => {
		const first = await started();
		await first.fire("session_shutdown", "reload");

		const second = await started();

		expect(hearing()).toBe(1);
		await second.fire("session_shutdown", "quit");
	});

	it("takes the suspend key and says why", async () => {
		const { press, said, fire } = await started();

		expect(press(SUSPEND)).toEqual([{ consume: true }]);
		expect(said).toEqual([SUSPEND_SAID]);
		await fire("session_shutdown", "quit");
	});

	it("says why once while the key repeats", async () => {
		const { press, said, fire } = await started();

		press(SUSPEND);
		press(SUSPEND);

		expect(press(SUSPEND)).toEqual([{ consume: true }]);
		expect(said).toEqual([SUSPEND_SAID]);
		await fire("session_shutdown", "quit");
	});

	it("says its modes at a resize, as a session no holder keeps does", async () => {
		const { fire } = await started();

		expect(resizing()).toBe(1);
		await fire("session_shutdown", "quit");
		expect(resizing()).toBe(0);
	});

	// The key is taken last and for what it is worth: the guard is what
	// keeps the session running, and the modes are what worked before.
	it("still hears the signal and says its modes where the key can't be taken", async () => {
		const { fire, listeners } = await started({ takesKeys: false });

		expect(hearing()).toBe(1);
		expect(resizing()).toBe(1);
		expect(listeners).toHaveLength(0);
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
		expect(resizing()).toBe(1);
		await fire("session_shutdown", "quit");
	});

	it("is not held by an empty name", async () => {
		vi.stubEnv("MYCELIUM_HELD", "");

		const { fire } = await started();

		expect(hearing()).toBe(0);
		await fire("session_shutdown", "quit");
	});
});
