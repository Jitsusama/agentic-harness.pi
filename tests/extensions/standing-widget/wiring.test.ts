/**
 * The strip driven through pi's events and the tool's calls: set by a
 * call, kept as an entry, shown again when the session starts again,
 * and taken down once it says nothing.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it, vi } from "vitest";
import standingWidget from "../../../extensions/standing-widget/index.ts";
import { SESSION_STRIP } from "../../../lib/internal/session/strip.ts";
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

/** The entries a session kept, as its branch reads them back. */
function asBranch(entries: readonly object[]): unknown[] {
	return entries.map((entry) => ({ type: "custom", ...entry }));
}

/**
 * A session with the extension loaded, on `branch`'s entries, in `mode`,
 * started with `env`.
 */
function loaded(
	start: unknown[] = [],
	mode = "tui",
	env: NodeJS.ProcessEnv = {},
) {
	let branch = start;
	const handlers = new Map<string, Handler>();
	const entries: { customType: string; data: unknown }[] = [];
	let tool:
		| {
				execute: (...args: unknown[]) => Promise<{
					content: { text: string }[];
				}>;
				renderCall: (...args: unknown[]) => Rendered;
		  }
		| undefined;
	const widgets = new Map<string, Rendered>();
	const said: unknown[] = [];
	const pi = {
		// pi's bus, keeping each strip said on it.
		events: {
			emit: (channel: string, data: unknown) => {
				if (channel === SESSION_STRIP) said.push(data);
			},
			on: () => () => {},
		},
		on: (event: string, handler: Handler) => handlers.set(event, handler),
		// The strip's own tool: the extension gives a second, asked for by name.
		registerTool: (registered: typeof tool & { name?: string }) => {
			if (registered.name === "standing") tool = registered;
		},
		appendEntry: (customType: string, data: unknown) =>
			entries.push({ customType, data }),
	};
	standingWidget(pi as unknown as ExtensionAPI, env);
	const ctx = {
		hasUI: true,
		mode,
		sessionManager: {
			getBranch: () => branch,
			getSessionId: () => "the-session",
		},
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
		/** Each strip said over the bus, oldest first, with whose it is. */
		said,
		/** The lines of each strip said over the bus, oldest first. */
		lines: () =>
			said.map((one) => (one as { strip?: unknown } | undefined)?.strip),
		start: () => handlers.get("session_start")?.({ reason: "startup" }, ctx),
		/** Moves the session to `to` in its tree, as /tree does. */
		move: (to: unknown[]) => {
			branch = to;
			return handlers.get("session_tree")?.({}, ctx);
		},
		call: async (params: object) =>
			(await tool?.execute("call-1", params, undefined, undefined, ctx))
				?.content[0]?.text,
		strip: () => widgets.get("standing")?.render(100),
		/** The call's row in the transcript, as drawn. */
		row: (params: object) =>
			tool?.renderCall(params, plainTheme(), undefined).render(100).join("\n"),
	};
}

afterEach(() => {
	vi.useRealTimers();
});

describe("the standing strip", () => {
	// Council 000072, D.
	it("gives a fleet's subagent no tool and listens for nothing", () => {
		const registered: unknown[] = [];
		const pi = {
			on: (event: string) => registered.push(event),
			registerTool: (tool: unknown) => registered.push(tool),
			appendEntry: () => undefined,
		};

		standingWidget(pi as unknown as ExtensionAPI, { SUBAGENT_RUN_ID: "r1" });

		expect(registered, "a subagent was given the strip").toEqual([]);
	});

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
		expect(said).toContain("The strip above the input now reads");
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

	// Council 000072, B: two calls, so an entry holding only what the last
	// call said, or a left-out line's time lost, is caught.
	// Council 000059, B: the calls are minutes apart, so a restamp shows.
	it("shows the kept standing again when the session starts again, as after a park", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 2, 1, 0));
		const first = loaded();
		await first.start();
		await first.call({ landed: "the fence fix" });
		const before = first.strip()?.[0];
		vi.setSystemTime(new Date(2026, 11, 2, 1, 7));
		await first.call({ now: "the strip" });

		const again = loaded(asBranch(first.entries));
		await again.start();

		const rows = again.strip() ?? [];
		expect(rows).toHaveLength(2);
		expect(rows[0], "the left-out line, time and all").toBe(before);
		expect(rows[0]).toContain("01:00");
		expect(rows[1]).toMatch(/01:07 {2}the strip$/);
	});

	// 6 December: a room's strip read five hours out to him, its clock
	// being UTC. The zone is one no machine of ours keeps.
	it("shows its times as the person's clock reads them where the start names their zone", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-06T13:16:00Z"));
		const session = loaded([], "tui", { PI_PERSON_ZONE: "Asia/Tokyo" });
		await session.start();

		await session.call({ landed: "the fence fix" });

		expect(session.strip()?.[0]).toMatch(/22:16 {2}the fence fix$/);
	});

	// Council 000059, A: the call's own row is drawn to the same terminal.
	it("draws a call's row with its escapes, bells and bidi marks read as spaces", () => {
		const session = loaded();

		const row = session.row({ now: "one\u001b[2Jtwo\u0007\u202ethree" }) ?? "";

		expect(row).toContain("one [2Jtwo three");
		for (const mark of ["\u001b", "\u0007", "\u202e"]) {
			expect(row, JSON.stringify(mark)).not.toContain(mark);
		}
	});

	// Council 000072, A.
	it("shows the branch's own standing after a move in the session's tree", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the first branch's work" });
		const first = asBranch(session.entries);

		await session.move([]);
		expect(session.strip(), "a branch that never set it").toBeUndefined();

		await session.move(first);
		expect(session.strip()?.[0]).toMatch(/the first branch's work$/);
	});

	// Council 000072, C.
	it("says the standing is kept but shown nowhere in a session with no terminal", async () => {
		const session = loaded([], "rpc");
		await session.start();

		const said = await session.call({ now: "the strip" });

		expect(session.strip()).toBeUndefined();
		expect(said).toContain("no terminal to show a strip on");
		expect(said).not.toContain("above the input now reads");
		expect(session.entries).toHaveLength(1);
	});

	it("takes the strip down once every line is cleared", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the strip" });

		const said = await session.call({ now: "" });

		expect(session.strip()).toBeUndefined();
		expect(said).toContain("no strip shows");
	});

	it("says the strip whole over the bus at each call, for the session's presence to hold", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const first = Date.UTC(2026, 11, 5, 17, 0);
		vi.setSystemTime(first);
		const session = loaded();
		await session.start();
		await session.call({ landed: "the fence fix", now: "the strip" });
		vi.setSystemTime(first + 420_000);
		await session.call({ now: "its tests" });
		await session.call({ landed: "", now: "" });

		expect(session.said[1], "said as its own session's").toEqual({
			session: "the-session",
			strip: {
				landed: { text: "the fence fix", at: first },
				now: { text: "the strip", at: first },
			},
		});
		expect(session.lines()).toEqual([
			// As it started, having said nothing yet.
			{},
			{
				landed: { text: "the fence fix", at: first },
				now: { text: "the strip", at: first },
			},
			{
				landed: { text: "the fence fix", at: first },
				now: { text: "its tests", at: first + 420_000 },
			},
			{},
		]);
	});

	it("says the kept strip again as the session starts, and the branch's own after a move in its tree", async () => {
		const before = loaded();
		await before.start();
		await before.call({ waitingOn: "a check run" });
		const kept = asBranch(before.entries);

		const again = loaded(kept);
		await again.start();
		await again.move([]);

		expect(again.lines()).toEqual([
			{ waitingOn: { text: "a check run", at: expect.any(Number) } },
			{},
		]);
	});
});
