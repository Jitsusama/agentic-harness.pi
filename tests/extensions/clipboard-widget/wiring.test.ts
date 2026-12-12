/**
 * The clipboard widget's wiring: Ctrl+V in pi's editor under Wayland
 * pastes through its shell, never forking the session itself, and the
 * key is left to pi wherever the editor doesn't hold it. And, on every
 * platform, the folder that pictures pasted from another machine lie
 * in lives as long as its session.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import clipboardWidget from "../../../extensions/clipboard-widget/index.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { until } from "../../support/until.ts";

type Listener = (data: string) => { consume?: boolean } | undefined;
type Factory = (tui: unknown) => { render: (width: number) => string[] };

const RUNNER_PLATFORM = process.platform;
const SESSION = "0199aaaa-wired";
let scratch: string;
let parents: string;
let pasted: string;

beforeEach(() => {
	scratch = mkdtempSync(join(tmpdir(), "clipboard-widget-"));
	parents = join(scratch, "parents");
	pasted = join(scratch, "pi-pasted");
	// Never the folder a developer's own sessions hold.
	vi.stubEnv("PI_PASTED_DIR", pasted);
	const wlPaste = join(scratch, "wl-paste");
	writeFileSync(
		wlPaste,
		[
			"#!/bin/sh",
			`echo "$PPID" >> '${parents}'`,
			'case "$1" in',
			"  --list-types) printf 'text/plain\\nUTF8_STRING\\n' ;;",
			"  --no-newline) printf 'pasted words' ;;",
			"esac",
			"",
		].join("\n"),
	);
	chmodSync(wlPaste, 0o755);
	vi.stubEnv("PATH", `${scratch}${delimiter}${process.env.PATH ?? ""}`);
	vi.stubEnv("WAYLAND_DISPLAY", "wayland-test");
	vi.stubEnv("TERMUX_VERSION", undefined);
	// The runner may itself be a held pi; each test here says whether it is.
	vi.stubEnv("MYCELIUM_HELD", undefined);
	vi.stubEnv("PI_CLIPBOARD_OSC52", undefined);
	// Wayland is Linux's alone, and the widget listens only there, so a
	// Mac runner stands in for Linux as it does for the display.
	Object.defineProperty(process, "platform", { value: "linux" });
});

afterEach(() => {
	Object.defineProperty(process, "platform", { value: RUNNER_PLATFORM });
	vi.unstubAllEnvs();
	rmSync(scratch, { recursive: true, force: true });
});

/** pi's editor as the widget meets it: text, a cursor, and an insert. */
function editor() {
	const inserted: string[] = [];
	return {
		inserted,
		render: () => [],
		invalidate: () => {},
		handleInput: () => {},
		getText: () => "",
		setText: () => {},
		getCursor: () => ({ line: 0, col: 0 }),
		insertTextAtCursor: (text: string) => inserted.push(text),
	};
}

async function started(focused: unknown) {
	const pi = fakePi();
	clipboardWidget(pi);
	const listeners: Listener[] = [];
	const widgets: { placement?: string; drawn: string[] }[] = [];
	let renders = 0;
	const tui = {
		getFocusedComponent: () => focused,
		requestRender: () => {
			renders += 1;
		},
	};
	const ctx = {
		hasUI: true,
		sessionManager: { getSessionId: () => SESSION },
		ui: {
			onTerminalInput: (listener: Listener) => {
				listeners.push(listener);
				return () => listeners.splice(listeners.indexOf(listener), 1);
			},
			setWidget: (
				_key: string,
				factory: Factory,
				options?: { placement?: string },
			) =>
				widgets.push({
					placement: options?.placement,
					drawn: factory(tui).render(80),
				}),
			notify: () => {},
		},
	};
	const fire = async (event: string, reason?: string) => {
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			await handler({ type: event, ...(reason ? { reason } : {}) }, ctx);
		}
	};
	await fire("session_start");
	const press = (data: string) => listeners.map((listener) => listener(data));
	return { press, widgets, fire, listeners, renders: () => renders };
}

/** How many handlers the widget laid on each of pi's events. */
function handlersOf(pi: ReturnType<typeof fakePi>): Record<string, number> {
	return Object.fromEntries(
		[...pi.recorded.handlers].map(([event, laid]) => [event, laid.length]),
	);
}

describe("the folder of pictures pasted from another machine", () => {
	it("is made and held at a session's start, and gone at its end", async () => {
		const { fire } = await started(editor());
		const folder = join(pasted, SESSION);
		expect(readFileSync(join(folder, ".held"), "utf8")).toBe(
			`${process.pid}\n`,
		);
		writeFileSync(join(folder, "pi-clipboard-1.png"), "png");

		await fire("session_shutdown", "quit");

		expect(existsSync(folder), "nothing pasted outlives it").toBe(false);
	});

	it("stays through a reload, which keeps the conversation", async () => {
		const { fire } = await started(editor());
		const picture = join(pasted, SESSION, "pi-clipboard-1.png");
		writeFileSync(picture, "png");

		await fire("session_shutdown", "reload");

		expect(existsSync(picture), "what was pasted is still there").toBe(true);
	});

	it("is kept without a Wayland display, where a room's sessions run", async () => {
		vi.stubEnv("WAYLAND_DISPLAY", undefined);
		const { fire } = await started(editor());
		const folder = join(pasted, SESSION);
		expect(existsSync(folder), "held with no display").toBe(true);

		await fire("session_shutdown", "quit");

		expect(existsSync(folder), "and gone at its end").toBe(false);
	});

	it("removes at a start the old folder of a session nobody holds", async () => {
		const left = join(pasted, "0199bbbb-left");
		mkdirSync(left, { recursive: true });
		writeFileSync(join(left, "pi-clipboard-1.png"), "png");
		const long = Date.now() / 1000 - 2 * 60 * 60;
		utimesSync(join(left, "pi-clipboard-1.png"), long, long);
		utimesSync(left, long, long);

		await started(editor());

		expect(existsSync(left), "a left folder goes").toBe(false);
	});
});

describe("the clipboard widget", () => {
	// Its shell reads through GNU's timeout and base64 -w0, which a stock
	// macOS lacks, and the widget runs it only on Linux.
	it.skipIf(RUNNER_PLATFORM !== "linux")(
		"pastes in the editor through its shell, never forking the session",
		async () => {
			const target = editor();
			const { press, widgets, fire, renders } = await started(target);
			const answers = press("\u0016");
			await until("the paste lands", () => target.inserted.length > 0);
			await fire("session_shutdown");
			const forkedBy = readFileSync(parents, "utf8").trim().split("\n");
			expect({
				answers,
				inserted: target.inserted,
				widgets,
				rendered: renders() > 0,
				bySession: forkedBy.filter((pid) => pid === String(process.pid)),
				reads: forkedBy.length,
			}).toEqual({
				answers: [{ consume: true }],
				inserted: ["pasted words"],
				widgets: [{ placement: "belowEditor", drawn: [] }],
				rendered: true,
				bySession: [],
				reads: 2,
			});
		},
	);

	it("leaves Ctrl+V to pi when something other than the editor holds the keys", async () => {
		const { press } = await started({ render: () => [], invalidate: () => {} });
		expect(press("\u0016")).toEqual([undefined]);
	});

	it("leaves every other key alone", async () => {
		const { press } = await started(editor());
		expect(press("v")).toEqual([undefined]);
	});

	it("stops listening when the session ends", async () => {
		const { fire, listeners } = await started(editor());
		await fire("session_shutdown");
		expect(listeners).toEqual([]);
	});

	it("takes no key without a Wayland display", async () => {
		vi.stubEnv("WAYLAND_DISPLAY", undefined);
		const pi = fakePi();
		clipboardWidget(pi);
		expect(handlersOf(pi)).toEqual({ session_start: 1, session_shutdown: 1 });
	});

	it("takes no key on a Mac, whatever display it names", async () => {
		Object.defineProperty(process, "platform", { value: "darwin" });
		const pi = fakePi();
		clipboardWidget(pi);
		expect(handlersOf(pi)).toEqual({ session_start: 1, session_shutdown: 1 });
	});

	it("sends a held pi's copies to its terminal under Wayland", () => {
		vi.stubEnv("MYCELIUM_HELD", "hold-1");
		clipboardWidget(fakePi());
		expect(process.env.PI_CLIPBOARD_OSC52).toBe("1");
	});

	it("sends a held pi's copies to its terminal without a display", () => {
		vi.stubEnv("WAYLAND_DISPLAY", undefined);
		vi.stubEnv("MYCELIUM_HELD", "hold-1");
		clipboardWidget(fakePi());
		expect(process.env.PI_CLIPBOARD_OSC52).toBe("1");
	});

	it("leaves an unheld pi's copies as pi makes them", () => {
		clipboardWidget(fakePi());
		expect(process.env.PI_CLIPBOARD_OSC52).toBeUndefined();
	});
});
