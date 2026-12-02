/**
 * The strip driven through pi's events and the tool's calls: set by a
 * call, kept as an entry, shown again when the session starts again,
 * and taken down once it says nothing.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import standingWidget from "../../../extensions/standing-widget/index.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface Rendered {
	render(width: number): string[];
}

/** Enough of pi's TUI for a docked widget to be mounted and drawn. */
const tui = {
	children: [],
	terminal: { rows: 40, columns: 100 },
	requestRender() {},
	setFocus() {},
} as unknown as TUI;

/** A session with the extension loaded, on `branch`'s entries. */
function loaded(branch: unknown[] = []) {
	const handlers = new Map<string, Handler>();
	const entries: { customType: string; data: unknown }[] = [];
	let tool:
		| {
				execute: (...args: unknown[]) => Promise<{
					content: { text: string }[];
				}>;
		  }
		| undefined;
	const widgets = new Map<string, Rendered>();
	const pi = {
		on: (event: string, handler: Handler) => handlers.set(event, handler),
		registerTool: (registered: typeof tool) => {
			tool = registered;
		},
		appendEntry: (customType: string, data: unknown) =>
			entries.push({ customType, data }),
	};
	standingWidget(pi as unknown as ExtensionAPI);
	const ctx = {
		hasUI: true,
		mode: "tui",
		sessionManager: { getBranch: () => branch },
		ui: {
			theme: plainTheme(),
			setWidget: (key: string, factory: unknown) => {
				if (typeof factory !== "function") {
					widgets.delete(key);
					return;
				}
				widgets.set(key, factory(tui, plainTheme()));
			},
			onTerminalInput: () => () => {},
		},
	};
	return {
		entries,
		start: () => handlers.get("session_start")?.({ reason: "startup" }, ctx),
		call: async (params: object) =>
			(await tool?.execute("call-1", params, undefined, undefined, ctx))
				?.content[0]?.text,
		strip: () => widgets.get("standing")?.render(100),
	};
}

describe("the standing strip", () => {
	it("shows nothing in a session that never set it", async () => {
		const session = loaded();

		await session.start();

		expect(session.strip()).toBeUndefined();
	});

	it("shows what a call says above the input, and keeps it as an entry", async () => {
		const session = loaded();
		await session.start();

		const said = await session.call({
			landed: "the fence fix",
			now: "the strip",
		});

		const rows = session.strip() ?? [];
		expect(rows).toHaveLength(2);
		expect(rows[0]).toMatch(/^✓ Landed {6}\d\d:\d\d {2}the fence fix$/);
		expect(rows[1]).toMatch(/^▸ Now {9}\d\d:\d\d {2}the strip$/);
		expect(said).toContain("Now: the strip");
		expect(session.entries.at(-1)?.customType).toBe("standing");
	});

	it("changes only the lines a later call says", async () => {
		const session = loaded();
		await session.start();

		await session.call({ landed: "the fence fix", now: "the strip" });
		await session.call({ waitingOn: "a review" });

		expect(
			(session.strip() ?? []).map((row) => row.split("  ").at(-1)),
		).toEqual(["the fence fix", "the strip", "a review"]);
	});

	it("shows the kept standing again when the session starts again, as after a park", async () => {
		const first = loaded();
		await first.start();
		await first.call({ now: "the strip" });

		const again = loaded(
			first.entries.map((entry) => ({ type: "custom", ...entry })),
		);
		await again.start();

		expect(again.strip()?.[0]).toMatch(/the strip$/);
	});

	it("takes the strip down once every line is cleared", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the strip" });

		const said = await session.call({ now: "" });

		expect(session.strip()).toBeUndefined();
		expect(said).toContain("no strip shows");
	});
});
