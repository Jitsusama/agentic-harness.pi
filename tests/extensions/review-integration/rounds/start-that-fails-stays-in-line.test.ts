/**
 * A round whose start fails before it opens stays in the start line,
 * marked failed with why, and the session it is owed to hears it once.
 *
 * On 27 November fourteen booked rounds never started, and nobody was
 * told: a round joined the line only once its snapshot and diff were
 * read, so one that threw reading them left nothing behind.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
	AgentToolResult,
	EventBus,
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	markFailed,
	placeAgain,
	takeAskPlace,
} from "../../../../extensions/review-integration/tools/ask-place.ts";
import { registerAskTool } from "../../../../extensions/review-integration/tools/ask-tool.ts";
import {
	failedInLine,
	type failPlace,
} from "../../../../lib/core/review/ask/start-spacing.ts";
import {
	type LineNotice,
	onLineNotice,
} from "../../../../lib/internal/session/line-notice.ts";

/**
 * Where the test's start line lives, what its round does, and whether
 * the line is too busy to give an early place while it can still be
 * written.
 */
const fixture = vi.hoisted(() => ({
	starts: "",
	unbound: false,
	busy: false,
	round: (): Promise<unknown> => Promise.reject(new Error("unset")),
}));

vi.mock(
	"../../../../extensions/review-integration/engine.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/engine.ts")
		>()),
		councilStartsPath: () => fixture.starts,
	}),
);

// The round's board, swapped for none: nothing here is watched.
vi.mock(
	"../../../../extensions/review-integration/progress.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/progress.ts")
		>()),
		answerWatching: (
			_ctx: unknown,
			_signal: unknown,
			answer: (watch: unknown) => Promise<AgentToolResult<unknown>>,
		) => answer(() => undefined),
	}),
);

vi.mock(
	"../../../../extensions/review-integration/tools/shared.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/shared.ts")
		>()),
		boundFor: async () => {
			if (fixture.unbound) throw new Error("no change is attached");
			return {};
		},
		reviewedChange: () => ({
			label: "Jitsusama/core.nix#9",
			repo: { key: "github:Jitsusama/core.nix" },
		}),
	}),
);

vi.mock(
	"../../../../extensions/review-integration/tools/ask-council.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/ask-council.ts")
		>()),
		startRound: () => fixture.round(),
	}),
);

// A busy line refuses only the early place: failing a start still
// writes, so a round wrongly marked failed would show.
vi.mock(
	"../../../../lib/core/review/ask/start-spacing.ts",
	async (importOriginal) => {
		const real =
			await importOriginal<
				typeof import("../../../../lib/core/review/ask/start-spacing.ts")
			>();
		return {
			...real,
			takePlace: (...args: Parameters<typeof real.takePlace>) => {
				if (fixture.busy) throw new Error("the line's lock is held");
				return real.takePlace(...args);
			},
		};
	},
);

vi.mock("../../../../lib/internal/quest/sessions/loaded.ts", () => ({
	questLoadedIn: async () => undefined,
}));

let folder: string;
let bus: EventBus;
let tool: ToolDefinition | undefined;
let notices: LineNotice[];

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "start-that-fails-"));
	fixture.starts = join(folder, "council-starts", "last.json");
	fixture.unbound = false;
	fixture.busy = false;
	fixture.round = () => Promise.reject(new Error("unset"));
	bus = createEventBus();
	notices = [];
	onLineNotice(bus, (notice) => notices.push(notice));
	const pi = {
		events: bus,
		on: () => undefined,
		registerTool: (definition: ToolDefinition) => {
			tool = definition;
		},
	};
	registerAskTool(pi as unknown as ExtensionAPI);
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/**
 * Every ticket waiting in the line, building or not: those in its own
 * file, and the places still reading their change kept beside it.
 */
function waitingIn(): unknown[] {
	const read = JSON.parse(
		readFileSync(join(dirname(fixture.starts), "line.json"), "utf8"),
	) as { waiting?: unknown[] };
	const beside = join(dirname(fixture.starts), "line-kept.json");
	const kept = existsSync(beside)
		? (JSON.parse(readFileSync(beside, "utf8")) as { building?: unknown[] })
		: {};
	return [...(read.waiting ?? []), ...(kept.building ?? [])];
}

/** Ask for a background round, owed to CGFUHT's question. */
async function start(
	params: object = {},
	signal?: AbortSignal,
): Promise<string> {
	if (!tool) throw new Error("review_ask was not registered");
	const answer = (await tool.execute(
		"call-1",
		{
			action: "start",
			change: "Jitsusama/core.nix#9",
			owed: { asker: "CGFUHT", question: "cd3d8017" },
			...params,
		},
		signal,
		undefined,
		{ mode: "json", sessionManager: { getSessionId: () => "s1" } } as never,
	)) as AgentToolResult<unknown>;
	return answer.content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("");
}

describe("a round whose start fails before it opens", () => {
	it("stays in the line marked failed when reading its diff throws, and its asker hears once", async () => {
		fixture.round = () =>
			Promise.reject(new Error("git diff exited 128: bad object\n  at diffOf"));

		const said = await start();

		expect(said).toContain("git diff exited 128");
		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual([
			expect.objectContaining({
				said: "git diff exited 128: bad object",
				owed: { asker: "CGFUHT", question: "cd3d8017" },
			}),
		]);
		expect(notices).toEqual([
			expect.objectContaining({
				asker: "CGFUHT",
				question: "cd3d8017",
				text: expect.stringContaining("failed before it opened"),
			}),
		]);
	});

	it("stays in the line marked failed when the round refuses", async () => {
		fixture.round = async () => ({
			content: [{ type: "text", text: "refused" }],
			details: { error: "A council at this head has run already." },
		});

		await start();

		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual([
			expect.objectContaining({
				said: "A council at this head has run already.",
			}),
		]);
	});

	it("is kept even when its change can't be bound, under the change it named", async () => {
		fixture.unbound = true;

		await start();

		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual([
			expect.objectContaining({ said: "no change is attached" }),
		]);
		expect(notices).toHaveLength(1);
	});

	it("is no failed start when it was stopped on purpose, and leaves the line untold", async () => {
		const stop = new AbortController();
		fixture.round = () => {
			stop.abort();
			return Promise.reject(
				new Error("It was stopped before it took a start."),
			);
		};

		await start({}, stop.signal);

		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual(
			[],
		);
		// Read from the line itself: a place still reading its change is
		// building, which no listing of places in line shows.
		expect(waitingIn(), "its early place left with it").toEqual([]);
		expect(notices).toEqual([]);
	});

	it("is no failed start when the line was too busy for an early place, since its start can't be told from another's", async () => {
		fixture.busy = true;
		fixture.round = () => Promise.reject(new Error("it threw"));

		await start();

		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual(
			[],
		);
		expect(notices).toEqual([]);
	});

	it("leaves nothing failed when its round starts", async () => {
		fixture.round = async () => ({
			content: [{ type: "text", text: "Started" }],
			details: { ok: true },
		});

		await start();

		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual(
			[],
		);
		expect(notices).toEqual([]);
	});
});

describe("whom a round is owed to", () => {
	it("refuses an asker that is no mesh address, keeping nothing and telling nobody", async () => {
		fixture.round = () => Promise.reject(new Error("never reached"));

		const said = await start({
			owed: { asker: "the velocity cell", question: "cd3d8017" },
		});

		expect(said).toContain("mesh address");
		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual(
			[],
		);
		expect(notices).toEqual([]);
	});

	it("refuses a promised time that is no time", async () => {
		const said = await start({
			owed: { asker: "CGFUHT", promised: "about four" },
		});

		expect(said).toContain("owed.promised");
		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual(
			[],
		);
	});

	it("keeps its asker in capitals and its promise as an instant", async () => {
		fixture.round = () => Promise.reject(new Error("it threw"));

		await start({
			owed: { asker: "cgfuht", promised: "2026-11-29T15:00:00-05:00" },
		});

		expect(await failedInLine(fixture.starts, "Jitsusama/core.nix#9")).toEqual([
			expect.objectContaining({
				owed: { asker: "CGFUHT", promisedBy: "2026-11-29T20:00:00.000Z" },
			}),
		]);
	});
});

describe("a place taken at the ask", () => {
	const round = { by: "s1", change: "Jitsusama/core.nix#9", kind: "council" };

	it("costs a round only its early place when the line stays busy, never the round", async () => {
		const take = vi.fn(async () => {
			throw new Error("the line's lock is held");
		});

		const taken = await takeAskPlace(round, fixture.starts, take);

		expect(take).toHaveBeenCalledTimes(3);
		expect(taken).toEqual(round);
	});

	it("is taken when the line is free", async () => {
		const taken = await takeAskPlace(round, fixture.starts);

		expect(taken.held).toEqual(
			expect.objectContaining({ id: expect.any(String) }),
		);
	});

	it("moves to a fresh ticket for a wait after the first, keeping its ask's time and telling the round", () => {
		const onLate = async () => undefined;
		const moved = vi.fn();
		const held = { id: "t1", askedAt: "2026-11-29T19:00:00.000Z" };

		const again = placeAgain({ held, onLate, moved });

		expect(again.held).toEqual({
			id: expect.any(String),
			askedAt: held.askedAt,
		});
		expect(again.held?.id).not.toBe("t1");
		expect(again.onLate, "a late promise is told once").toBeUndefined();
		expect(moved).toHaveBeenCalledWith(again.held);
		expect(placeAgain(undefined)).toEqual({});
	});

	it("is marked failed on a later try when the line's lock is held at first", async () => {
		const fail = vi
			.fn<typeof failPlace>()
			.mockRejectedValueOnce(new Error("the line's lock is held"))
			.mockResolvedValueOnce({
				change: round.change,
				said: "it threw",
				owed: { asker: "CGFUHT" },
			} as Awaited<ReturnType<typeof failPlace>>);

		await markFailed(round, "it threw", bus, fixture.starts, fail);

		expect(fail).toHaveBeenCalledTimes(2);
		expect(notices).toEqual([
			expect.objectContaining({
				asker: "CGFUHT",
				text: expect.stringContaining("failed before it opened: it threw"),
			}),
		]);
	});
});
