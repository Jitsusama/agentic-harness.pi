/**
 * A round whose start fails before it opens stays in the start line,
 * marked failed with why, and the session it is owed to hears it once.
 *
 * On 27 November fourteen booked rounds never started, and nobody was
 * told: a round joined the line only once its snapshot and diff were
 * read, so one that threw reading them left nothing behind.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	AgentToolResult,
	EventBus,
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerAskTool } from "../../../../extensions/review-integration/tools/ask-tool.ts";
import { failedInLine } from "../../../../lib/core/review/ask/start-spacing.ts";
import {
	type LineNotice,
	onLineNotice,
} from "../../../../lib/internal/session/line-notice.ts";

/** Where the test's start line lives, and what its round does. */
const fixture = vi.hoisted(() => ({
	starts: "",
	unbound: false,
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

/** Ask for a background round, owed to CGFUHT's question. */
async function start(params: object = {}): Promise<string> {
	if (!tool) throw new Error("review_ask was not registered");
	const answer = (await tool.execute(
		"call-1",
		{
			action: "start",
			change: "Jitsusama/core.nix#9",
			owed: { asker: "CGFUHT", question: "cd3d8017" },
			...params,
		},
		undefined,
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
