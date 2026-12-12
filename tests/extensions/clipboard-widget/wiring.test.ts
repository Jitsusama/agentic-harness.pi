/**
 * The clipboard widget's wiring: Ctrl+V in pi's editor under Wayland
 * pastes through its shell, never forking the session itself, and the
 * key is left to pi wherever the editor doesn't hold it.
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
import { KEPT_MS } from "../../../lib/internal/clipboard/pasted.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { until } from "../../support/until.ts";

type Listener = (data: string) => { consume?: boolean } | undefined;
type Factory = (tui: unknown) => { render: (width: number) => string[] };

const RUNNER_PLATFORM = process.platform;
let scratch: string;
let parents: string;

beforeEach(() => {
	scratch = mkdtempSync(join(tmpdir(), "clipboard-widget-"));
	parents = join(scratch, "parents");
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
	// Every start takes old pasted pictures away: never the machine's own.
	vi.stubEnv("PI_PASTED_DIR", join(scratch, "pi-pasted"));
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
	const fire = async (event: string) => {
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			await handler({ type: event }, ctx);
		}
	};
	await fire("session_start");
	const press = (data: string) => listeners.map((listener) => listener(data));
	return { press, widgets, fire, listeners, renders: () => renders };
}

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
		const { listeners, widgets } = await started(editor());
		expect({ listeners: listeners.length, widgets: widgets.length }).toEqual({
			listeners: 0,
			widgets: 0,
		});
	});

	it("takes no key on a Mac, whatever display it names", async () => {
		Object.defineProperty(process, "platform", { value: "darwin" });
		const { listeners, widgets } = await started(editor());
		expect({ listeners: listeners.length, widgets: widgets.length }).toEqual({
			listeners: 0,
			widgets: 0,
		});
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

describe("pictures pasted from another machine", () => {
	/** A picture in a session's folder under `root`, written `ago` back. */
	function pasted(root: string, name: string, ago: number): string {
		mkdirSync(join(root, "s1"), { recursive: true });
		const path = join(root, "s1", name);
		writeFileSync(path, "x");
		const at = (Date.now() - ago) / 1000;
		utimesSync(path, at, at);
		return path;
	}

	// A session on a machine with no display is the one a window
	// elsewhere pastes into, so the day is kept there above all.
	it.each([
		["under Wayland", "wayland-test"],
		["with no display at all", undefined],
	])(
		"leave at a session's start once a day old, %s",
		async (_where, display) => {
			vi.stubEnv("WAYLAND_DISPLAY", display);
			const root = join(scratch, "pi-pasted");
			const old = pasted(root, "pi-clipboard-aaaa.png", KEPT_MS + 60_000);
			const young = pasted(root, "pi-clipboard-bbbb.png", KEPT_MS - 60_000);
			vi.stubEnv("PI_PASTED_DIR", root);

			const { fire } = await started(editor());

			expect(existsSync(old), "the picture a day old").toBe(false);
			expect(existsSync(young), "the younger one").toBe(true);
			await fire("session_shutdown");
		},
	);

	it("stop no session's start where the folder is not this account's to read", async () => {
		const root = join(scratch, "pi-pasted");
		pasted(root, "pi-clipboard-aaaa.png", KEPT_MS + 60_000);
		chmodSync(root, 0o000);
		vi.stubEnv("PI_PASTED_DIR", root);
		try {
			const { widgets } = await started(editor());
			expect(widgets.length, "the start went on").toBe(1);
		} finally {
			chmodSync(root, 0o700);
		}
	});
});
