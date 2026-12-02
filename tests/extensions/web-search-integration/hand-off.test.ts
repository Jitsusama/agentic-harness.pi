/**
 * A page read still going after a minute moves to a job, as a long
 * command does, so the turn hears the person and the mesh again; one
 * that ends in time answers itself.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HAND_OFF_MS } from "../../../lib/jobs/hand-off.ts";
import {
	announceJobHost,
	type JobOutcome,
	type JobSpec,
} from "../../../lib/jobs/index.ts";

const reads = vi.hoisted(() => ({ readPage: vi.fn() }));

vi.mock("../../../lib/core/web/reader.ts", () => ({
	AuthSetupNeeded: class AuthSetupNeeded extends Error {},
	cleanupSessionBundles: vi.fn(),
	readPage: reads.readPage,
	reapAbandonedBundles: vi.fn(),
}));
vi.mock("../../../lib/core/web/search.ts", () => ({ webSearch: vi.fn() }));
vi.mock("../../../lib/core/web/browser.ts", () => ({
	closeBrowser: vi.fn(),
	killBrowserSync: vi.fn(),
}));
vi.mock("../../../lib/core/web/cookies/index.ts", () => ({
	hasCachedKey: () => false,
	KeyringSetupNeeded: class KeyringSetupNeeded extends Error {},
	StaleKeyError: class StaleKeyError extends Error {},
	setupChromeKey: vi.fn(),
}));

const { default: webSearchIntegration } = await import(
	"../../../extensions/web-search-integration/index.ts"
);

interface ReadTool {
	execute(
		id: string,
		params: { url: string },
		signal: AbortSignal | undefined,
		onUpdate: undefined,
		ctx: typeof CTX,
	): Promise<{ content: { type: string; text: string }[] }>;
}

/** The calling conversation, as much of it as the tool reads. */
const CTX = {
	sessionManager: { getSessionId: () => `test-${process.pid}` },
	mode: "interactive",
};

/** A bundle as the reader gives one back. */
const BUNDLE = {
	title: "A Slow Page",
	url: "https://example.com/slow",
	excerpt: "slow",
	dir: "/bundles/slow",
	domPath: "/bundles/slow/dom.html",
	screenshotPaths: [],
	truncated: false,
};

const disposers: (() => void)[] = [];

/** web_read on a bus whose job host records what it was asked to hold. */
function readingWithHost() {
	const bus = createEventBus();
	const specs: JobSpec[] = [];
	const outcomes: JobOutcome[] = [];
	disposers.push(
		announceJobHost(bus, {
			start(spec) {
				specs.push(spec);
				return {
					id: `j${specs.length}`,
					signal: new AbortController().signal,
					finish: (outcome) => outcomes.push(outcome),
					onDelivered: () => {},
					withdraw: () => false,
				};
			},
		}),
	);
	let tool: ReadTool | undefined;
	webSearchIntegration({
		events: bus,
		registerTool(definition: ReadTool & { name: string }) {
			if (definition.name === "web_read") tool = definition;
		},
		registerCommand() {},
		on() {},
	} as never);
	if (!tool) throw new Error("web_read was not registered");
	return { tool, specs, outcomes };
}

/** A read that lasts until it is told to end. */
function slowRead() {
	let end: (bundle: typeof BUNDLE) => void = () => {};
	reads.readPage.mockImplementation(
		() =>
			new Promise((resolve) => {
				end = resolve;
			}),
	);
	return { end: () => end(BUNDLE) };
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
	for (const dispose of disposers.splice(0)) dispose();
	vi.useRealTimers();
	reads.readPage.mockReset();
});

describe("web_read", () => {
	it("answers a read that ends in time itself, starting no job", async () => {
		const { tool, specs } = readingWithHost();
		reads.readPage.mockResolvedValue(BUNDLE);

		const answer = await tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);

		expect(answer.content[0]?.text).toContain("A Slow Page");
		expect(specs).toEqual([]);
	});

	it("moves a read still going after a minute to a background read, and says its page once it ends", async () => {
		const { tool, specs, outcomes } = readingWithHost();
		const page = slowRead();

		const running = tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		const answer = await running;

		expect(specs).toEqual([
			expect.objectContaining({ kind: "web", label: `read ${BUNDLE.url}` }),
		]);
		expect(answer.content[0]?.text).toContain("background read j1");
		expect(answer.content[0]?.text).toContain("jobs tool's stop with j1");
		expect(outcomes, "nothing said before the page is read").toEqual([]);

		page.end();
		await vi.waitFor(() => expect(outcomes).toHaveLength(1));
		expect(outcomes[0]?.summary).toContain("A Slow Page");
		expect(outcomes[0]?.failed).toBeUndefined();
	});
});
