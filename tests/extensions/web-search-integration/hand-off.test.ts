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

const reads = vi.hoisted(() => ({
	readPage: vi.fn(),
	cleanupSessionBundles: vi.fn(),
}));

vi.mock("../../../lib/core/web/reader.ts", () => ({
	AuthSetupNeeded: class AuthSetupNeeded extends Error {},
	cleanupSessionBundles: reads.cleanupSessionBundles,
	readPage: reads.readPage,
	reapAbandonedBundles: vi.fn(),
}));
vi.mock("../../../lib/core/web/search.ts", () => ({ webSearch: vi.fn() }));
const browser = vi.hoisted(() => ({ closeBrowser: vi.fn(async () => {}) }));

vi.mock("../../../lib/core/web/browser.ts", () => ({
	closeBrowser: browser.closeBrowser,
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
	renderResult(
		result: { content: { type: string; text: string }[]; details?: unknown },
		options: { expanded: boolean },
		theme: { fg(colour: string, text: string): string },
		context: undefined,
	): unknown;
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
function readingWithHost(integration = webSearchIntegration) {
	const bus = createEventBus();
	const specs: JobSpec[] = [];
	const outcomes: JobOutcome[] = [];
	const stops: AbortController[] = [];
	const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
	disposers.push(
		announceJobHost(bus, {
			start(spec) {
				specs.push(spec);
				const stop = new AbortController();
				stops.push(stop);
				return {
					id: `j${specs.length}`,
					signal: stop.signal,
					finish: (outcome) => outcomes.push(outcome),
					onDelivered: () => {},
					withdraw: () => false,
				};
			},
		}),
	);
	let tool: ReadTool | undefined;
	integration({
		events: bus,
		registerTool(definition: ReadTool & { name: string }) {
			if (definition.name === "web_read") tool = definition;
		},
		registerCommand() {},
		on(name: string, handler: (event: unknown, ctx: unknown) => unknown) {
			handlers.set(name, handler);
		},
	} as never);
	if (!tool) throw new Error("web_read was not registered");
	return { tool, specs, outcomes, stops, handlers };
}

/**
 * A read that lasts until it is told to end or is stopped, so none is
 * left under way for the next case to count.
 */
function slowRead() {
	let end: (bundle: typeof BUNDLE) => void = () => {};
	reads.readPage.mockImplementation(
		(_url: string, signal?: AbortSignal) =>
			new Promise((resolve, reject) => {
				end = resolve;
				signal?.addEventListener("abort", () => reject(signal.reason), {
					once: true,
				});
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
	reads.cleanupSessionBundles.mockClear();
	// A case that failed mid-read leaves its read counted for the
	// process, which the quit cases after it would read (council
	// 000029, C).
	const underWay = (globalThis as Record<symbol, { running: number }>)[
		Symbol.for("pi:web-reads-under-way")
	];
	if (underWay) underWay.running = 0;
	browser.closeBrowser.mockClear();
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

	// Council 000029, E: a job's label is one bounded line.
	it("names a background read of a long address in one short line", async () => {
		const { tool, specs } = readingWithHost();
		const page = slowRead();
		const url = `https://example.com/${"a".repeat(4000)}`;
		const running = tool.execute("call", { url }, undefined, undefined, CTX);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		await running;
		page.end();

		const label = specs[0]?.label ?? "";
		expect(label.length).toBeLessThanOrEqual(60);
		expect(label).toMatch(/^read https:\/\/example\.com\/a+\.\.\.$/);
	});

	// Council 000020, B: a moved read's notice carries no page, and read
	// as a failure for it.
	it("draws a moved read's notice as no failure", () => {
		const { tool } = readingWithHost();
		const colours: string[] = [];
		const theme = {
			fg(colour: string, text: string) {
				colours.push(colour);
				return text;
			},
		};

		tool.renderResult(
			{
				content: [{ type: "text", text: "Still running after 1 minute" }],
				details: undefined,
			},
			{ expanded: false },
			theme,
			undefined,
		);
		tool.renderResult(
			{
				content: [{ type: "text", text: "Failed to read page: gone" }],
				details: { error: true },
			},
			{ expanded: false },
			theme,
			undefined,
		);

		expect(colours).toEqual(["muted", "error"]);
	});

	// Council 000020, C and 000017, A and B: a reload carries the
	// conversation on, and the browser is the process's, so neither its
	// bundles nor the browser go, during a read or after it.
	it("leaves the bundles and the browser to the conversation a reload carries on", async () => {
		const { tool, handlers } = readingWithHost();
		const page = slowRead();
		const running = tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		await running;

		await handlers.get("session_shutdown")?.({ reason: "reload" }, CTX);
		page.end();
		await vi.advanceTimersByTimeAsync(0);
		await handlers.get("session_shutdown")?.({ reason: "reload" }, CTX);

		expect(browser.closeBrowser, "the shared browser").not.toHaveBeenCalled();
		expect(
			reads.cleanupSessionBundles,
			"the bundles its manifests name",
		).not.toHaveBeenCalled();
	});

	// Council 000017, C and 000019, A and B: the job host hands a read on
	// through a reload into the next load, and to a resumed session's
	// successor, and a rollover carries the conversation on, so only a
	// quit with no read under way, in whichever load, takes anything.
	it("takes the bundles and the browser only at a quit no load's read is under", async () => {
		const first = readingWithHost();
		const page = slowRead();
		const running = first.tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		await running;
		await first.handlers.get("session_shutdown")?.({ reason: "reload" }, CTX);
		vi.resetModules();
		const { default: reloaded } = await import(
			"../../../extensions/web-search-integration/index.ts"
		);
		const { handlers } = readingWithHost(reloaded);

		for (const reason of ["new", "resume", "fork", "quit"]) {
			await handlers.get("session_shutdown")?.({ reason }, CTX);
		}
		expect(browser.closeBrowser, "under the read").not.toHaveBeenCalled();
		expect(reads.cleanupSessionBundles).not.toHaveBeenCalled();

		page.end();
		await vi.advanceTimersByTimeAsync(0);
		await handlers.get("session_shutdown")?.({ reason: "new" }, CTX);
		expect(
			reads.cleanupSessionBundles,
			"the bundles a rollover's manifests name",
		).not.toHaveBeenCalled();
		await handlers.get("session_shutdown")?.({ reason: "quit" }, CTX);
		expect(browser.closeBrowser).toHaveBeenCalledOnce();
		expect(reads.cleanupSessionBundles).toHaveBeenCalledWith(
			CTX.sessionManager.getSessionId(),
		);
	});

	// Council 000017, C: the job host hands a read on to a resumed
	// session's successor too, so a session moving on under a read leaves
	// it its browser and its bundle.
	it("leaves a read under way its browser and bundle when the session moves on", async () => {
		const { tool, handlers } = readingWithHost();
		const page = slowRead();
		const running = tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		await running;

		await handlers.get("session_shutdown")?.({ reason: "resume" }, CTX);
		expect(browser.closeBrowser).not.toHaveBeenCalled();
		expect(reads.cleanupSessionBundles).not.toHaveBeenCalled();

		page.end();
		await vi.advanceTimersByTimeAsync(0);
		await handlers.get("session_shutdown")?.({ reason: "quit" }, CTX);
		expect(
			browser.closeBrowser,
			"once no read is under way",
		).toHaveBeenCalledOnce();
		expect(reads.cleanupSessionBundles).toHaveBeenCalledWith(
			CTX.sessionManager.getSessionId(),
		);
	});

	// Council 000196, B: a failed read was said as a finished job.
	it("says a background read that failed as failed", async () => {
		const { tool, outcomes } = readingWithHost();
		let fail: (error: Error) => void = () => {};
		reads.readPage.mockImplementation(
			() =>
				new Promise((_resolve, reject) => {
					fail = reject;
				}),
		);

		const running = tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		await running;
		fail(new Error("the page never answered"));

		await vi.waitFor(() => expect(outcomes).toHaveLength(1));
		expect(outcomes[0]?.failed, "the job ended as failed").toBe(true);
		expect(outcomes[0]?.summary).toContain("the page never answered");
	});

	// Council 000196, E: stopping the job stops the read itself.
	it("stops the read a stopped background read was doing", async () => {
		const { tool, stops } = readingWithHost();
		slowRead();

		const running = tool.execute(
			"call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS);
		await running;
		const [, reading] = reads.readPage.mock.calls[0] ?? [];
		expect(reading, "the read was given a signal").toBeInstanceOf(AbortSignal);
		expect((reading as AbortSignal).aborted, "the read not yet stopped").toBe(
			false,
		);

		stops[0]?.abort();

		expect((reading as AbortSignal).aborted, "the read was stopped").toBe(true);
	});

	// Council 000196, C: a script's call waits for its manifest, as a
	// script's bash does.
	it("keeps a codemode script's read in the call however long it takes", async () => {
		const { tool, specs } = readingWithHost();
		const page = slowRead();

		const running = tool.execute(
			"script-1/call",
			{ url: BUNDLE.url },
			undefined,
			undefined,
			CTX,
		);
		await vi.advanceTimersByTimeAsync(HAND_OFF_MS * 2);
		page.end();
		const answer = await running;

		expect(specs, "no job started").toEqual([]);
		expect(answer.content[0]?.text).toContain("A Slow Page");
	});

	// Council 000196, D: the read names its conversation by key, not by
	// a context a reload may make stale.
	it("names the conversation to the reader by its key", async () => {
		const { tool } = readingWithHost();
		reads.readPage.mockResolvedValue(BUNDLE);

		await tool.execute("call", { url: BUNDLE.url }, undefined, undefined, CTX);

		expect(reads.readPage.mock.calls[0]?.[2]).toBe(`test-${process.pid}`);
	});
});
