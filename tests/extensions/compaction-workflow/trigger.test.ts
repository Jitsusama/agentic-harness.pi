/**
 * The trigger, wired up: it compacts once the rent the droppable
 * context has paid reaches what compacting costs, writes the summary
 * in the background so the session never waits for it, and compacts an
 * idle session just before its cache expires when that pays.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ceilingSwitch } from "../../../extensions/compaction-workflow/context-ceiling.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import { takeStoppedFromOutside } from "../../../lib/internal/away/state.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import { contextUsageOf } from "../../../lib/internal/session/context-usage.ts";
import { endTurn } from "../../support/turn-end.ts";

const completeSimple = vi.fn();
vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

const { default: compactionWorkflow } = await import(
	"../../../extensions/compaction-workflow/index.ts"
);
const { AHEAD_UNUSED_ENTRY } = await import(
	"../../../extensions/compaction-workflow/host.ts"
);

type Handler = (event: unknown, ctx: unknown) => unknown;
type CompactOptions = { onComplete?: () => void; onError?: (e: Error) => void };

function activate() {
	const handlers = new Map<string, Handler[]>();
	const listeners = new Map<string, Array<(data: unknown) => void>>();
	const resumed: unknown[] = [];
	const entries: Array<{ type: string; data: unknown }> = [];
	const pi = {
		events: {
			on: (channel: string, h: (data: unknown) => void) =>
				listeners.set(channel, [...(listeners.get(channel) ?? []), h]),
			emit: (channel: string, data: unknown) => {
				for (const h of listeners.get(channel) ?? []) h(data);
			},
		},
		on: (name: string, handler: Handler) =>
			handlers.set(name, [...(handlers.get(name) ?? []), handler]),
		appendEntry: (type: string, data: unknown) => entries.push({ type, data }),
		registerCommand: () => {},
		sendMessage: () => {},
		sendUserMessage: (text: unknown) => resumed.push(text),
	};
	compactionWorkflow(pi as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown, ctx: unknown) => {
		let result: unknown;
		for (const h of handlers.get(name) ?? []) result = await h(event, ctx);
		return result;
	};
	return { fire, resumed, handlers, entries };
}

const userEntry = {
	type: "message",
	id: "u1",
	message: {
		role: "user",
		content: [{ type: "text", text: "go" }],
		timestamp: 1,
	},
};
const replyEntry = {
	type: "message",
	id: "a1",
	message: {
		role: "assistant",
		content: [{ type: "text", text: "done" }],
		api: "anthropic-messages",
		provider: "anthropic",
		model: "claude-opus-5-5",
		usage: {},
		stopReason: "stop",
		timestamp: 2,
	},
};

/**
 * A session whose size, idleness and branch the test moves. A context
 * that changes size has had an entry appended, so setting `tokens` moves
 * the leaf onto a fresh copy of the branch's last entry, as pi's append
 * would.
 */
function session() {
	let tokens = 60_000;
	let appended = 0;
	const state = {
		get tokens() {
			return tokens;
		},
		set tokens(size: number) {
			tokens = size;
			const last = state.branch.at(-1);
			if (state.leaf === null || !isEntry(last)) return;
			appended += 1;
			const id = `${last.id}.${appended}`;
			state.branch = [...state.branch.slice(0, -1), { ...last, id }];
			state.leaf = id;
		},
		asks: 0,
		idle: false,
		branch: [userEntry] as unknown[],
		leaf: "u1" as string | null,
		compactions: [] as CompactOptions[],
	};
	const ctx = {
		mode: "rpc",
		hasUI: false,
		model: {
			id: "claude-opus-5-5",
			api: "anthropic-messages",
			provider: "anthropic",
			maxTokens: 128_000,
			cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
		},
		getContextUsage: () => {
			state.asks += 1;
			return {
				tokens: state.tokens,
				contextWindow: WINDOW,
				percent: (100 * state.tokens) / WINDOW,
			};
		},
		isIdle: () => state.idle,
		hasPendingMessages: () => false,
		compact: (options: CompactOptions) => state.compactions.push(options),
		modelRegistry: {
			getApiKeyAndHeaders: async () => ({ ok: true, apiKey: "k", headers: {} }),
		},
		sessionManager: {
			getBranch: () => state.branch,
			getLeafId: () => state.leaf,
			getSessionId: () => "s1",
		},
	};
	return { state, ctx };
}

/** The context window the stand-in session's usage is a share of. */
const WINDOW = 1_000_000;

function isEntry(
	value: unknown,
): value is Record<string, unknown> & { id: string } {
	return isRecord(value) && typeof value.id === "string";
}

const payload = {
	model: "claude-opus-5-5",
	messages: [{ role: "user", content: [{ type: "text", text: "go" }] }],
};

const ranTools = { message: {}, toolResults: [{}] };

/**
 * A session at 300k after a 60k first turn, short retention: each turn
 * pays (300k - 90k kept) x $0.20/M = $0.042 in rent, against a cost of
 * $0.312 summary + $0.432 rewrite + $0.189 re-fetching = $0.933, so the
 * twenty-third turn at 300k is the first the rent covers it.
 *
 * With nothing sent, the conversation provider declines and pi's
 * summariser would write it, reading the context uncached: the summary
 * is $1.20 + $0.252 and the whole $2.073, so it is the fiftieth.
 */
async function toTheEdge(withSentRequest: boolean) {
	const { fire, resumed, entries } = activate();
	const { state, ctx } = session();
	await fire("session_start", { reason: "startup" }, ctx);
	if (withSentRequest) await fire("before_provider_request", { payload }, ctx);
	state.branch = [userEntry, replyEntry];
	state.leaf = "a1";
	await endTurn(fire, ranTools, ctx);
	state.tokens = 300_000;
	const short = withSentRequest ? 22 : 49;
	for (let turn = 0; turn < short; turn++) await endTurn(fire, ranTools, ctx);
	return { fire, resumed, entries, state, ctx };
}

type AtTheEdge = Awaited<ReturnType<typeof toTheEdge>>;

/**
 * A move in the tree to a later entry, whose branch still holds the
 * point the session was at. pi says nothing of a move to where the
 * session already is, and has moved the leaf by the time it says so.
 */
async function movesOnPast({ fire, state, ctx }: AtTheEdge) {
	const oldLeafId = state.leaf;
	const later = { ...replyEntry, id: "a9" };
	state.branch = [...state.branch, later];
	state.leaf = later.id;
	await fire("session_tree", { newLeafId: later.id, oldLeafId }, ctx);
}

/** A move in the tree back to the first message, off every later point. */
async function movesBackOff({ fire, state, ctx }: AtTheEdge) {
	const oldLeafId = state.leaf;
	state.branch = [userEntry];
	state.leaf = "u1";
	await fire("session_tree", { newLeafId: "u1", oldLeafId }, ctx);
}

beforeEach(() => {
	completeSimple.mockReset();
	vi.stubEnv("PI_CACHE_RETENTION", "short");
	vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", undefined);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

describe("the compaction trigger", () => {
	it("answers a compaction from one handler, whichever provider writes it", () => {
		const { handlers } = activate();
		expect(handlers.get("session_before_compact")).toHaveLength(1);
	});

	it("reads a turn's context size from the reading other extensions took at that leaf", async () => {
		const { fire } = activate();
		const { state, ctx } = session();
		await fire("session_start", { reason: "startup" }, ctx);
		state.branch = [userEntry, replyEntry];
		state.leaf = "a1";
		state.tokens = 120_000;
		contextUsageOf(ctx);
		state.asks = 0;

		await endTurn(fire, ranTools, ctx);

		expect(state.asks, "pi rebuilt the context's usage again").toBe(0);
	});

	it("holds off until the rent paid reaches what compacting costs, then writes the summary in the background", async () => {
		completeSimple.mockResolvedValue({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});
		const { fire, state, ctx } = await toTheEdge(true);
		await new Promise((r) => setTimeout(r, 0));
		expect(completeSimple).not.toHaveBeenCalled();

		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
		// Work carries on while it is written: nothing has compacted yet.
		expect(state.compactions).toHaveLength(0);
	});

	it("writes the summary at the first turn past the ceiling, before the rent has paid", async () => {
		completeSimple.mockResolvedValue({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});
		vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", "200000");
		const { fire } = activate();
		const { state, ctx } = session();
		await fire("session_start", { reason: "startup" }, ctx);
		await fire("before_provider_request", { payload }, ctx);
		state.branch = [userEntry, replyEntry];
		state.leaf = "a1";
		await endTurn(fire, ranTools, ctx);
		state.tokens = 199_000;
		await endTurn(fire, ranTools, ctx);
		// One tick, for a summary the turn would have started to be asked for.
		await new Promise((r) => setTimeout(r, 0));
		expect(completeSimple).not.toHaveBeenCalled();

		state.tokens = 250_000;
		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
	});

	it("takes the ceiling from its switch file at each turn, with no restart", async () => {
		completeSimple.mockResolvedValue({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});
		const { fire } = activate();
		const { state, ctx } = session();
		await fire("session_start", { reason: "startup" }, ctx);
		await fire("before_provider_request", { payload }, ctx);
		state.branch = [userEntry, replyEntry];
		state.leaf = "a1";
		await endTurn(fire, ranTools, ctx);
		state.tokens = 250_000;
		await endTurn(fire, ranTools, ctx);
		// One tick, for a summary the turn would have started to be asked for.
		await new Promise((r) => setTimeout(r, 0));
		expect(completeSimple, "no switch, no ceiling").not.toHaveBeenCalled();

		mkdirSync(dirname(ceilingSwitch()), { recursive: true });
		writeFileSync(ceilingSwitch(), "120000\n");
		try {
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
		} finally {
			rmSync(ceilingSwitch(), { force: true });
		}
	});

	it("has no ceiling unless one is set", async () => {
		const { fire } = activate();
		const { state, ctx } = session();
		await fire("session_start", { reason: "startup" }, ctx);
		await fire("before_provider_request", { payload }, ctx);
		state.branch = [userEntry, replyEntry];
		state.leaf = "a1";
		await endTurn(fire, ranTools, ctx);
		state.tokens = 250_000;
		await endTurn(fire, ranTools, ctx);
		// One tick, for a summary the turn would have started to be asked for.
		await new Promise((r) => setTimeout(r, 0));
		expect(completeSimple).not.toHaveBeenCalled();
	});

	it("applies the summary at the next turn's end and resumes the run it interrupted", async () => {
		completeSimple.mockResolvedValue({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});
		const { fire, resumed, state, ctx } = await toTheEdge(true);
		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalled());
		await new Promise((r) => setTimeout(r, 0));

		await endTurn(fire, ranTools, ctx);
		expect(state.compactions).toHaveLength(1);
		state.compactions[0]?.onComplete?.();
		expect(resumed).toHaveLength(1);
	});

	it("says a compaction's stop of the run under way is not the person's, so away mode stays on", async () => {
		const { fire, state, ctx } = await toTheEdge(false);
		withSession("s1", takeStoppedFromOutside);
		await endTurn(fire, ranTools, ctx);
		expect(state.compactions).toHaveLength(1);
		expect(
			withSession("s1", takeStoppedFromOutside),
			"pi's compact stops the run, which away mode would take for Escape",
		).toBe(true);
	});

	it("compacts on the spot when the summary cannot be written in the background", async () => {
		const { fire, state, ctx } = await toTheEdge(false);
		expect(state.compactions).toHaveLength(0);
		await endTurn(fire, ranTools, ctx);
		expect(state.compactions).toHaveLength(1);
		expect(completeSimple).not.toHaveBeenCalled();
	});

	// On 22 November four summaries written ahead failed, and each next
	// turn compacted on the spot, holding the session 7 to 16 minutes.
	describe("after a summary written ahead failed", () => {
		const written = {
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		};
		const capped = {
			stopReason: "length",
			content: [{ type: "text", text: "## Goal\nand on and" }],
			usage: {},
		};
		// Failed in a way no second call mends, so nothing is retried within
		// the write.
		const refused = {
			stopReason: "toolUse",
			content: [{ type: "toolCall", name: "read" }],
			usage: {},
		};
		const closingOf = (call: number) =>
			JSON.stringify(
				(
					completeSimple.mock.calls[call]?.[1] as
						| { messages: unknown[] }
						| undefined
				)?.messages.at(-1),
			);

		/** The session at the edge, its first summary ahead failed. */
		async function failedOnce(first: unknown) {
			completedSimply(first);
			const at = await toTheEdge(true);
			await endTurn(at.fire, ranTools, at.ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));
			return at;
		}
		/** pi asking for the summary of the compaction it has begun. */
		const compactEvent = () => ({
			preparation: {
				firstKeptEntryId: "a1",
				tokensBefore: 300_000,
				previousSummary: undefined,
				fileOps: { read: new Set(), edited: new Set(), written: new Set() },
				settings: { reserveTokens: 64_000 },
			},
			customInstructions: undefined,
			signal: new AbortController().signal,
		});
		const completedSimply = (first: unknown) => {
			completeSimple.mockResolvedValueOnce(first);
			completeSimple.mockResolvedValue(written);
		};

		it("writes it ahead again rather than compacting on the spot", async () => {
			const { fire, state, ctx } = await failedOnce(refused);

			await endTurn(fire, ranTools, ctx);
			expect(state.compactions, "compacted on the spot").toHaveLength(0);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));
			await new Promise((r) => setTimeout(r, 0));

			// The second is applied as any written ahead is.
			await endTurn(fire, ranTools, ctx);
			expect(state.compactions).toHaveLength(1);
			// A failure that didn't stop at the cap asks the same size again.
			expect(closingOf(1)).toContain("Make it about");
		});

		it("asks less on the spot after a write ahead the compaction waited on stopped at its cap", async () => {
			let finish: (value: unknown) => void = () => {};
			completeSimple.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			);
			completeSimple.mockResolvedValue(written);
			const { fire, entries, ctx } = await toTheEdge(true);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));

			// pi compacts at its own threshold while the summary is written.
			const compacting = fire("session_before_compact", compactEvent(), ctx);
			finish(capped);
			await compacting;

			expect(completeSimple).toHaveBeenCalledTimes(2);
			expect(closingOf(1)).toContain("Keep it to at most");
			// Recorded once, saying which try it was and whether it was halved.
			expect(
				entries.filter((entry) => entry.type === AHEAD_UNUSED_ENTRY),
			).toEqual([
				{
					type: AHEAD_UNUSED_ENTRY,
					data: expect.objectContaining({ tries: 1, halved: false }),
				},
			]);
		});

		it("asks for a shorter summary after one that stopped at its cap", async () => {
			const { fire, ctx } = await failedOnce(capped);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));

			expect(closingOf(0)).toContain("Make it about");
			expect(closingOf(1)).toContain("Keep it to at most");
			expect(closingOf(1)).toContain("a limit, not a target");
		});

		// 8 December: six summaries of 26k to 41k tokens took 5 to 8
		// minutes to write, each session took in over 100k meanwhile, and
		// each was thrown away for one written on the spot, which held the
		// session 6 to 8 minutes more.
		it("writes a shorter one ahead, not one on the spot, once the conversation outgrew the one that is ready", async () => {
			completeSimple.mockResolvedValue(written);
			const { fire, entries, state, ctx } = await toTheEdge(true);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));

			state.tokens = 420_000;
			await endTurn(fire, ranTools, ctx);
			expect(state.compactions, "compacted on the spot").toHaveLength(0);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));
			await new Promise((r) => setTimeout(r, 0));
			expect(closingOf(1)).toContain("Keep it to at most");
			expect(
				entries.filter((entry) => entry.type === AHEAD_UNUSED_ENTRY),
			).toEqual([
				{
					type: AHEAD_UNUSED_ENTRY,
					data: {
						reason:
							"the conversation grew from 300,000 to 420,000 tokens since it was written",
						tries: 1,
						halved: false,
					},
				},
			]);

			// The shorter one is applied as any written ahead is.
			await endTurn(fire, ranTools, ctx);
			expect(state.compactions).toHaveLength(1);
		});

		// Halving is one step, so a third ahead would be outgrown as the
		// second was, and the session would run on to the window's edge.
		it("compacts once the shorter one is outgrown too, rather than trying ahead for ever", async () => {
			completeSimple.mockResolvedValue(written);
			const { fire, state, ctx } = await toTheEdge(true);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));
			state.tokens = 420_000;
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));
			await new Promise((r) => setTimeout(r, 0));

			state.tokens = 540_000;
			await endTurn(fire, ranTools, ctx);

			expect(state.compactions, "left uncompacted").toHaveLength(1);
			expect(completeSimple, "a third written ahead").toHaveBeenCalledTimes(2);
		});

		it("applies one the conversation grew a little past while it was written", async () => {
			completeSimple.mockResolvedValue(written);
			const { fire, state, ctx } = await toTheEdge(true);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));

			state.tokens = 400_000;
			await endTurn(fire, ranTools, ctx);
			expect(state.compactions).toHaveLength(1);
			expect(completeSimple).toHaveBeenCalledTimes(1);
		});

		// A summary written on the spot holds the conversation's next turn
		// for as long as it takes, which on 22 November was 7 to 16 minutes.
		it("never compacts on the spot once a second try ahead has failed too, but waits longer each time before it tries ahead again", async () => {
			completeSimple.mockResolvedValue(capped);
			const { fire, entries, state, ctx } = await toTheEdge(true);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));
			await new Promise((r) => setTimeout(r, 0));
			expect(state.compactions).toHaveLength(0);

			/** The firing turns until the next try ahead, at most `most`. */
			const turnsToNextTry = async (most: number) => {
				const calls = completeSimple.mock.calls.length;
				for (let turn = 1; turn <= most; turn++) {
					await endTurn(fire, ranTools, ctx);
					if (completeSimple.mock.calls.length > calls) {
						// One tick, for the try's failure to be counted.
						await new Promise((r) => setTimeout(r, 0));
						return turn;
					}
				}
				return Number.POSITIVE_INFINITY;
			};
			expect(await turnsToNextTry(10), "after the second failure").toBe(3);
			expect(await turnsToNextTry(10), "after the third failure").toBe(5);
			expect(await turnsToNextTry(20), "after the fourth failure").toBe(9);
			expect(await turnsToNextTry(40), "after the fifth failure").toBe(17);
			expect(await turnsToNextTry(40), "after the sixth failure").toBe(33);
			// Doubling would wait 64 now: never more than 32 firing turns pass
			// between tries, so the try comes on the 33rd (5BACCAC3's F84 on
			// #2082), and one that keeps failing is still tried now and then.
			expect(await turnsToNextTry(40), "after the seventh, at the cap").toBe(
				33,
			);
			expect(state.compactions, "compacted on the spot").toHaveLength(0);
			expect(completeSimple).toHaveBeenCalledTimes(8);
			expect(closingOf(7), "still asked for less").toContain(
				"Keep it to at most",
			);
			// Each recorded with which try it was, the second asked for half.
			expect(
				entries
					.filter((entry) => entry.type === AHEAD_UNUSED_ENTRY)
					.map((entry) => entry.data),
			).toEqual([
				expect.objectContaining({ tries: 1, halved: false }),
				expect.objectContaining({ tries: 2, halved: true }),
				expect.objectContaining({ tries: 3, halved: true }),
				expect.objectContaining({ tries: 4, halved: true }),
				expect.objectContaining({ tries: 5, halved: true }),
				expect.objectContaining({ tries: 6, halved: true }),
				expect.objectContaining({ tries: 7, halved: true }),
				expect.objectContaining({ tries: 8, halved: true }),
			]);
		});

		// What the trigger says of a wait, and of the try that ends it
		// (5BACCAC3's F26 and F30 on #2082).
		it("says when it waits to try ahead again, and that the try ending the wait follows a failure", async () => {
			const at = await failedTwice();
			const { fire, ctx } = at;
			const notify = vi.fn((_message: string, _kind: string) => {});
			Object.assign(ctx, { hasUI: true, ui: { notify } });
			const written = vi
				.spyOn(process.stderr, "write")
				.mockImplementation(() => true);
			try {
				await endTurn(fire, ranTools, ctx);
				// A screen shows the wait, and the journal doesn't say it twice.
				expect(written, "journalled beside the screen").not.toHaveBeenCalled();
			} finally {
				written.mockRestore();
			}
			expect(notify).toHaveBeenCalledTimes(1);
			expect(notify.mock.calls[0]?.[0]).toMatch(
				/failed again: the summary hit the token cap\. Another is written in the background after 2 more turns that call for a compaction, and nothing waits for it meanwhile\./,
			);

			await endTurn(fire, ranTools, ctx);
			expect(notify, "nothing said while it waits").toHaveBeenCalledTimes(1);
			await endTurn(fire, ranTools, ctx);
			expect(completeSimple).toHaveBeenCalledTimes(3);
			expect(notify).toHaveBeenCalledTimes(2);
			expect(notify.mock.calls[1]?.[0]).toMatch(
				/^Writing a compaction summary in the background at \d+k tokens again, since the last one failed: the summary hit the token cap/,
			);
		});

		// A background host's session has no UI, and its journal is all that
		// says it waits (5BACCAC3's F91 on #2082).
		it("journals a wait in a session no one watches", async () => {
			const { fire, ctx } = await failedTwice();
			const written = vi
				.spyOn(process.stderr, "write")
				.mockImplementation(() => true);
			try {
				await endTurn(fire, ranTools, ctx);
				const said = written.mock.calls.map(([line]) => String(line));
				expect(said).toContainEqual(
					expect.stringMatching(
						/^compaction-workflow: At \d+k tokens, a compaction summary written in the background failed again: the summary hit the token cap\. Another is written in the background after 2 more turns/,
					),
				);
			} finally {
				written.mockRestore();
			}
		});

		// Past the ceiling, which fires whatever rent was paid, a summary that
		// keeps failing ahead still waits out its turns, as the README says
		// (5BACCAC3's F86 on #2082).
		it("waits out its turns past the ceiling too", async () => {
			completeSimple.mockResolvedValue(capped);
			// Past the ceiling at 250k, the rent of $0.032 a turn comes to about
			// $0.22 over the seven turns here, short of the cost: only the
			// ceiling fires each one, as the wait's notice says.
			vi.stubEnv("PI_COMPACTION_CEILING_TOKENS", "200000");
			const { fire } = activate();
			const { state, ctx } = session();
			await fire("session_start", { reason: "startup" }, ctx);
			await fire("before_provider_request", { payload }, ctx);
			state.branch = [userEntry, replyEntry];
			state.leaf = "a1";
			await endTurn(fire, ranTools, ctx);
			state.tokens = 250_000;
			for (let tried = 1; tried <= 2; tried++) {
				await endTurn(fire, ranTools, ctx);
				await vi.waitFor(() =>
					expect(completeSimple).toHaveBeenCalledTimes(tried),
				);
				await new Promise((r) => setTimeout(r, 0));
			}
			const notify = vi.fn((_message: string, _kind: string) => {});
			Object.assign(ctx, { hasUI: true, ui: { notify } });
			await endTurn(fire, ranTools, ctx);
			expect(notify).toHaveBeenCalledTimes(1);
			expect(notify.mock.calls[0]?.[0], "fired by the ceiling").toMatch(
				/after 2 more turns .* past the 200k-token ceiling/,
			);
			await new Promise((r) => setTimeout(r, 0));
			expect(completeSimple, "tried as the wait began").toHaveBeenCalledTimes(
				2,
			);
			await endTurn(fire, ranTools, ctx);
			await new Promise((r) => setTimeout(r, 0));
			expect(completeSimple, "tried while it waits").toHaveBeenCalledTimes(2);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(3));
			expect(state.compactions, "compacted on the spot").toHaveLength(0);
		});

		// The wait counts only the turns that call for a compaction, as its
		// notice says (5BACCAC3's F20 on #2087 and F86 on #2082).
		it("leaves a wait where it is through turns that don't call for a compaction", async () => {
			const { fire, state, ctx } = await failedTwice();
			await endTurn(fire, ranTools, ctx);
			// Under the floor, which no turn at the edge is, nothing is compacted.
			vi.stubEnv("PI_COMPACTION_FLOOR_TOKENS", "100000");
			state.tokens = 60_000;
			for (let turn = 0; turn < 5; turn++) await endTurn(fire, ranTools, ctx);
			state.tokens = 300_000;
			await endTurn(fire, ranTools, ctx);
			expect(
				completeSimple,
				"tried before the wait was out",
			).toHaveBeenCalledTimes(2);
			await endTurn(fire, ranTools, ctx);
			expect(
				completeSimple,
				"tried once the wait was out",
			).toHaveBeenCalledTimes(3);
		});

		/** The session at the edge, two summaries ahead failed at their cap. */
		async function failedTwice() {
			completeSimple.mockResolvedValue(capped);
			const at = await toTheEdge(true);
			for (let tried = 1; tried <= 2; tried++) {
				await endTurn(at.fire, ranTools, at.ctx);
				await vi.waitFor(() =>
					expect(completeSimple).toHaveBeenCalledTimes(tried),
				);
				await new Promise((r) => setTimeout(r, 0));
			}
			return at;
		}
		/**
		 * The conversation back at the edge: whether the first the trigger
		 * does there is compact on the spot, rather than write ahead.
		 */
		async function compactsOnTheSpotAgain({
			fire,
			state,
			ctx,
		}: Awaited<ReturnType<typeof failedTwice>>) {
			const before = completeSimple.mock.calls.length;
			const compacted = state.compactions.length;
			// The first turn measures what is kept; the next request is sent and
			// the conversation grows back to the edge.
			state.tokens = 60_000;
			await endTurn(fire, ranTools, ctx);
			state.branch = [userEntry];
			state.leaf = "u1";
			await fire("before_provider_request", { payload }, ctx);
			state.branch = [userEntry, replyEntry];
			state.leaf = "a1";
			state.tokens = 300_000;

			const acted = () =>
				completeSimple.mock.calls.length > before ||
				state.compactions.length > compacted;
			for (let turn = 0; turn < 40 && !acted(); turn++) {
				await endTurn(fire, ranTools, ctx);
			}
			expect(acted(), "did nothing at the edge").toBe(true);
			return state.compactions.length > compacted;
		}
		/**
		 * The count started again: the try ahead made afresh fails too, and
		 * the next firing turn still writes ahead rather than on the spot.
		 */
		async function triesAheadOnceMore({
			fire,
			state,
			ctx,
		}: Awaited<ReturnType<typeof failedTwice>>) {
			const calls = completeSimple.mock.calls.length;
			const compacted = state.compactions.length;
			// One tick, for the afresh try's failure to be counted.
			await new Promise((r) => setTimeout(r, 0));
			await endTurn(fire, ranTools, ctx);
			expect(state.compactions, "compacted on the spot").toHaveLength(
				compacted,
			);
			await vi.waitFor(() =>
				expect(completeSimple).toHaveBeenCalledTimes(calls + 1),
			);
		}

		it("tries ahead afresh for the next compaction once one has landed", async () => {
			const at = await failedTwice();
			const { fire, ctx } = at;
			// pi compacts at the window's edge and asks for the summary, which
			// fails again on the spot, asked for less; pi's own summariser
			// lands the compaction.
			await fire("session_before_compact", compactEvent(), ctx);
			expect(closingOf(2)).toContain("Keep it to at most");
			await fire("session_compact", { compactionEntry: {} }, ctx);

			expect(await compactsOnTheSpotAgain(at), "compacted on the spot").toBe(
				false,
			);
			expect(closingOf(3), "asked full size again").toContain("Make it about");
			await triesAheadOnceMore(at);
		});

		it.each([
			["the session starts again", false],
			["the session moves in its tree off the point summaries covered", true],
		])("tries ahead afresh once %s", async (_, moves) => {
			const at = await failedTwice();
			if (moves) {
				await movesBackOff(at);
			} else {
				await at.fire("session_start", { reason: "resume" }, at.ctx);
			}

			expect(await compactsOnTheSpotAgain(at), "compacted on the spot").toBe(
				false,
			);
			expect(closingOf(2), "asked full size again").toContain("Make it about");
			await triesAheadOnceMore(at);
		});

		// The compaction to come still covers that point, so what was
		// tried for it still counts.
		it("keeps counting across a move in the tree that keeps the point summaries covered", async () => {
			const at = await failedTwice();
			const { fire, state, ctx } = at;
			await movesOnPast(at);

			// Past its tries, so it waits before the next, which is still asked
			// for less.
			await endTurn(fire, ranTools, ctx);
			await endTurn(fire, ranTools, ctx);
			expect(completeSimple).toHaveBeenCalledTimes(2);
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(3));
			expect(state.compactions, "compacted on the spot").toHaveLength(0);
			expect(closingOf(2), "still asked for less").toContain(
				"Keep it to at most",
			);
		});

		// A failure the trigger has taken leaves nothing held ahead, only
		// the count, which the point it covered still holds (5BACCAC3's
		// F74 on #2033).
		it("keeps counting across such a move once nothing is held ahead", async () => {
			const at = await failedTwice();
			const { fire, state, ctx } = at;
			await endTurn(fire, ranTools, ctx);
			expect(completeSimple).toHaveBeenCalledTimes(2);
			await movesOnPast(at);

			for (let turn = 0; turn < 40; turn++) {
				if (completeSimple.mock.calls.length > 2) break;
				await endTurn(fire, ranTools, ctx);
			}
			expect(completeSimple).toHaveBeenCalledTimes(3);
			expect(state.compactions, "tried ahead, not on the spot").toHaveLength(0);
			expect(closingOf(2), "still asked for less").toContain(
				"Keep it to at most",
			);
		});

		// The count alone remembers the point it covered, and a move off
		// it starts the count again (5BACCAC3's F93 on #2033).
		it("tries ahead afresh once such a move leaves the point, nothing held ahead", async () => {
			const at = await failedTwice();
			const { fire, ctx } = at;
			// The failure taken, and the wait begun, before the move ends both.
			await endTurn(fire, ranTools, ctx);
			expect(completeSimple).toHaveBeenCalledTimes(2);
			await movesBackOff(at);

			expect(await compactsOnTheSpotAgain(at), "compacted on the spot").toBe(
				false,
			);
			expect(closingOf(2), "asked full size again").toContain("Make it about");
		});

		it("ends the wait for the next try ahead once a move leaves the point the failed tries covered", async () => {
			const at = await failedTwice();
			const { fire, state, ctx } = at;
			await endTurn(fire, ranTools, ctx);
			expect(completeSimple).toHaveBeenCalledTimes(2);
			await movesBackOff(at);
			const reply = { ...replyEntry, id: "b1" };
			state.branch = [userEntry, reply];
			state.leaf = reply.id;

			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(3));
			expect(closingOf(2), "asked full size again").toContain("Make it about");
		});

		// A retry covers more than the try that failed before it, so a
		// move between the two leaves the retry's point but keeps the
		// count's (5BACCAC3's F92 on #2033).
		it("keeps counting across a move off a retry's point that keeps the failed try's", async () => {
			completeSimple.mockResolvedValue(capped);
			const at = await toTheEdge(true);
			const { fire, state, ctx } = at;
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));
			// The retry is written once the branch has grown past the point
			// the first try covered.
			const firstPoint = state.leaf;
			await movesOnPast(at);
			completeSimple.mockReturnValue(new Promise(() => undefined));
			await endTurn(fire, ranTools, ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));
			const oldLeafId = state.leaf;
			// Back off the reply the move went on past, its last entry.
			state.branch = state.branch.slice(0, -1);
			state.leaf = firstPoint;
			await fire("session_tree", { newLeafId: firstPoint, oldLeafId }, ctx);

			completeSimple.mockResolvedValue(capped);
			for (let turn = 0; turn < 40; turn++) {
				if (completeSimple.mock.calls.length > 2) break;
				await endTurn(fire, ranTools, ctx);
			}
			expect(completeSimple).toHaveBeenCalledTimes(3);
			expect(closingOf(2), "still asked for less").toContain(
				"Keep it to at most",
			);
		});
	});

	describe("a summary written ahead across a move in the tree", () => {
		const written = {
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		};
		/** The session at the edge, a summary written ahead and ready. */
		async function writtenAhead() {
			completeSimple.mockResolvedValue(written);
			const at = await toTheEdge(true);
			await endTurn(at.fire, ranTools, at.ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));
			return at;
		}

		it("is applied when the move keeps the point it covers", async () => {
			const at = await writtenAhead();
			const { fire, entries, state, ctx } = at;
			await movesOnPast(at);

			await endTurn(fire, ranTools, ctx);
			expect(state.compactions).toHaveLength(1);
			expect(completeSimple).toHaveBeenCalledTimes(1);
			expect(
				entries.filter((entry) => entry.type === AHEAD_UNUSED_ENTRY),
			).toEqual([]);
		});

		const movedOff = {
			reason: "the session moved in its tree off the point it covers",
		};
		const unusedOf = (entries: AtTheEdge["entries"]) =>
			entries
				.filter((entry) => entry.type === AHEAD_UNUSED_ENTRY)
				.map((entry) => entry.data);
		/**
		 * The next turns on the branch moved to, until the trigger acts:
		 * whether it compacted, rather than writing a summary ahead afresh.
		 * The branch grows a reply of its own first, since one holding only
		 * the first message has nothing to summarise and compacts on the
		 * spot whatever was held.
		 */
		async function compactsNext({ fire, state, ctx }: AtTheEdge) {
			const reply = { ...replyEntry, id: "b1" };
			state.branch = [userEntry, reply];
			state.leaf = reply.id;
			const calls = completeSimple.mock.calls.length;
			const acted = () =>
				completeSimple.mock.calls.length > calls ||
				state.compactions.length > 0;
			for (let turn = 0; turn < 40 && !acted(); turn++) {
				await endTurn(fire, ranTools, ctx);
			}
			expect(acted(), "did nothing").toBe(true);
			return state.compactions.length > 0;
		}

		// 5BACCAC3's F77 on #2033: the record, the drop and each state a
		// summary can be in when the move comes.
		it("is recorded as unused when the move leaves that point, and dropped", async () => {
			const at = await writtenAhead();
			await movesBackOff(at);

			expect(unusedOf(at.entries)).toEqual([movedOff]);
			expect(await compactsNext(at), "applied the dropped summary").toBe(false);
		});

		it("drops one still being written, which lands as nothing", async () => {
			let finish: (value: unknown) => void = () => {};
			completeSimple.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			);
			const at = await toTheEdge(true);
			await endTurn(at.fire, ranTools, at.ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await movesBackOff(at);
			finish(written);
			await new Promise((r) => setTimeout(r, 0));

			expect(unusedOf(at.entries)).toEqual([movedOff]);
			expect(await compactsNext(at), "applied the dropped summary").toBe(false);
		});

		it("records a failed one only as it failed", async () => {
			completeSimple.mockResolvedValueOnce({
				stopReason: "length",
				content: [{ type: "text", text: "## Goal\nand on and" }],
				usage: {},
			});
			const at = await toTheEdge(true);
			await endTurn(at.fire, ranTools, at.ctx);
			await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(1));
			await new Promise((r) => setTimeout(r, 0));
			const failed = unusedOf(at.entries);
			expect(failed).toHaveLength(1);
			await movesBackOff(at);

			expect(unusedOf(at.entries)).toEqual(failed);
		});
	});

	it("applies a summary that finishes while the session is idle at once, without resuming", async () => {
		let finish: (value: unknown) => void = () => {};
		completeSimple.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		const { fire, resumed, state, ctx } = await toTheEdge(true);
		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalled());

		state.idle = true;
		finish({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});
		await vi.waitFor(() => expect(state.compactions).toHaveLength(1));
		state.compactions[0]?.onComplete?.();
		expect(resumed).toHaveLength(0);
	});

	// Written on the spot, it would hold whatever reached the session
	// next for as long as the first took to write; left for the next
	// turn's end, the session would sit at its full size meanwhile.
	it("writes a shorter one at once where the conversation outgrew the one that finished, the session idle", async () => {
		let finish: (value: unknown) => void = () => {};
		completeSimple.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		let finishShorter: (value: unknown) => void = () => {};
		completeSimple.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finishShorter = resolve;
				}),
		);
		const written = {
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		};
		const { fire, state, ctx } = await toTheEdge(true);
		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalled());

		state.tokens = 420_000;
		state.idle = true;
		finish(written);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalledTimes(2));
		expect(state.compactions, "compacted on the spot").toHaveLength(0);

		// Nothing has run since, and the shorter one is applied as it lands.
		finishShorter(written);
		await vi.waitFor(() => expect(state.compactions).toHaveLength(1));
	});

	// Left there, an idle session would sit at its full size with no
	// summary on its way and no turn coming to ask for one.
	it("compacts on the spot where a shorter one can't be begun, the session idle", async () => {
		let finish: (value: unknown) => void = () => {};
		completeSimple.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		const { fire, state, ctx } = await toTheEdge(true);
		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalled());

		state.tokens = 420_000;
		state.idle = true;
		state.leaf = null;
		finish({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});

		await vi.waitFor(() => expect(state.compactions).toHaveLength(1));
		expect(completeSimple, "a second one was begun").toHaveBeenCalledTimes(1);
	});
});

/**
 * pi's compact() stops the run and waits for the session to go idle,
 * but a prompt sent as the stopped run settles starts the next run
 * first. On 9 November two sessions waited about nine hours that way,
 * with nothing in their logs to say so.
 */
describe("a compaction overtaken by a run", () => {
	const stalls = (entries: ReadonlyArray<{ type: string }>) =>
		entries.filter((entry) => entry.type === "compaction-stalled");

	it("is logged when a run starts before the compaction it asked for begins", async () => {
		const { fire, entries, state, ctx } = await toTheEdge(false);
		await endTurn(fire, ranTools, ctx);
		expect(state.compactions, "the trigger asked pi to compact").toHaveLength(
			1,
		);

		await fire("agent_start", {}, ctx);
		await fire("agent_start", {}, ctx);

		expect(stalls(entries)).toHaveLength(1);
		expect(stalls(entries)[0]).toMatchObject({
			data: { contextTokens: 300_000 },
		});
	});

	it("is not logged for the run a landed compaction resumes", async () => {
		const { fire, entries, state, ctx } = await toTheEdge(false);
		await endTurn(fire, ranTools, ctx);
		await fire("session_compact", { compactionEntry: {} }, ctx);
		state.compactions[0]?.onComplete?.();

		await fire("agent_start", {}, ctx);

		expect(stalls(entries)).toEqual([]);
	});
});

/**
 * What the first turn after a compaction reads is what the next one is
 * expected to keep, and only the rest pays rent. On 9 November two
 * compactions that had waited nine hours kept 510k and 616k; counted
 * from there, the next waited until 748k and 903k.
 */
describe("a compaction that kept an outsized amount", () => {
	const LIMIT = 400;

	/** Turns at `tokens` until the trigger asks pi to compact again. */
	async function turnsUntilCompacting(
		fire: (name: string, event: unknown, ctx: unknown) => Promise<unknown>,
		state: ReturnType<typeof session>["state"],
		ctx: unknown,
		tokens: number,
	) {
		const before = state.compactions.length;
		state.tokens = tokens;
		for (let turn = 1; turn <= LIMIT; turn++) {
			await endTurn(fire, ranTools, ctx);
			if (state.compactions.length > before) return turn;
		}
		return LIMIT;
	}

	async function fresh() {
		const { fire } = activate();
		const { state, ctx } = session();
		await fire("session_start", { reason: "startup" }, ctx);
		state.branch = [userEntry, replyEntry];
		state.leaf = "a1";
		await endTurn(fire, ranTools, ctx);
		return turnsUntilCompacting(fire, state, ctx, 600_000);
	}

	it("does not set what the next compaction is expected to keep", async () => {
		const { fire, state, ctx } = await toTheEdge(false);
		await endTurn(fire, ranTools, ctx);
		await fire("session_compact", { compactionEntry: {} }, ctx);
		state.tokens = 510_000;
		await endTurn(fire, ranTools, ctx);

		const after = await turnsUntilCompacting(fire, state, ctx, 600_000);
		const usual = await fresh();

		expect(usual, "a fresh session compacts at 600k").toBeLessThan(LIMIT);
		// The 510k turn paid rent of its own, so it may come a turn sooner.
		expect(after).toBeLessThanOrEqual(usual);
	});

	it("is not taken from the log of a resumed session either", async () => {
		const prompt = (id: string, input: number) => ({
			...replyEntry,
			id,
			message: { ...replyEntry.message, usage: { input } },
		});
		const { fire } = activate();
		const { state, ctx } = session();
		state.branch = [
			userEntry,
			prompt("a1", 60_000),
			{ type: "compaction", id: "c1" },
			prompt("a2", 510_000),
		];
		state.leaf = "a2";
		await fire("session_start", { reason: "resume" }, ctx);

		const after = await turnsUntilCompacting(fire, state, ctx, 600_000);

		expect(after).toBeLessThanOrEqual(await fresh());
	});

	it("still sets it when the keep is near what compactions keep", async () => {
		const { fire, state, ctx } = await toTheEdge(false);
		await endTurn(fire, ranTools, ctx);
		await fire("session_compact", { compactionEntry: {} }, ctx);
		state.tokens = 150_000;
		await endTurn(fire, ranTools, ctx);

		const after = await turnsUntilCompacting(fire, state, ctx, 600_000);

		expect(after, "less rent a turn above a 150k keep").toBeGreaterThan(
			await fresh(),
		);
	});
});

/**
 * A turn whose request failed or was stopped is where pi retries, or
 * where somebody pressed Escape. Compacting there aborts the run pi was
 * about to retry, so the trigger waits for a turn that completed.
 */
describe("a turn that did not complete", () => {
	const failed = {
		message: { stopReason: "error" },
		toolResults: [],
		outcome: "error",
	};
	const stopped = {
		message: { stopReason: "aborted" },
		toolResults: [],
		outcome: "aborted",
	};

	it.each([
		["failed", failed],
		["was stopped", stopped],
	])("never compacts on the spot on a turn that %s", async (_, turn) => {
		const { fire, state, ctx } = await toTheEdge(false);
		await endTurn(fire, turn, ctx);
		expect(state.compactions).toHaveLength(0);

		await endTurn(fire, ranTools, ctx);
		expect(state.compactions).toHaveLength(1);
	});

	it("reads a failure from the stop reason where pi gives no outcome", async () => {
		const { fire, state, ctx } = await toTheEdge(false);
		await endTurn(
			fire,
			{ message: { stopReason: "error" }, toolResults: [] },
			ctx,
		);
		expect(state.compactions).toHaveLength(0);
	});

	it("holds a summary written ahead until the next turn that completes", async () => {
		completeSimple.mockResolvedValue({
			stopReason: "stop",
			content: [{ type: "text", text: "## Goal" }],
			usage: {},
		});
		const { fire, state, ctx } = await toTheEdge(true);
		await endTurn(fire, ranTools, ctx);
		await vi.waitFor(() => expect(completeSimple).toHaveBeenCalled());
		await new Promise((r) => setTimeout(r, 0));

		await endTurn(fire, failed, ctx);
		expect(state.compactions).toHaveLength(0);
		await endTurn(fire, ranTools, ctx);
		expect(state.compactions).toHaveLength(1);
	});
});

describe("compacting an idle session before its cache expires", () => {
	const FIFTY_FOUR_MINUTES = 54 * 60_000;
	const ONE_MINUTE = 60_000;

	async function idleAt(tokens: number) {
		vi.useFakeTimers();
		vi.stubEnv("PI_CACHE_RETENTION", "long");
		const { fire } = activate();
		const { state, ctx } = session();
		await fire("session_start", { reason: "startup" }, ctx);
		await fire("before_provider_request", { payload }, ctx);
		state.branch = [userEntry, replyEntry];
		state.leaf = "a1";
		await endTurn(fire, ranTools, ctx);
		state.tokens = tokens;
		await endTurn(fire, ranTools, ctx);
		state.idle = true;
		await fire("agent_end", {}, ctx);
		return { fire, state, ctx };
	}

	it("compacts a large context five minutes before the hour is up", async () => {
		// Back after the hour, 280k would be written at $8/M; compacted,
		// only the 90k kept is. $1.52 avoided against about $0.50: the
		// summary read from cache and written, and the re-fetching.
		const { state } = await idleAt(280_000);
		vi.advanceTimersByTime(FIFTY_FOUR_MINUTES);
		expect(state.compactions).toHaveLength(0);
		vi.advanceTimersByTime(ONE_MINUTE);
		expect(state.compactions).toHaveLength(1);
	});

	it("leaves no outside-stop mark when no run is under way to stop", async () => {
		const { state } = await idleAt(280_000);
		withSession("s1", takeStoppedFromOutside);
		vi.advanceTimersByTime(FIFTY_FOUR_MINUTES + ONE_MINUTE);
		expect(state.compactions).toHaveLength(1);
		expect(
			withSession("s1", takeStoppedFromOutside),
			"a mark with no run would be taken by the next run the person stops",
		).toBe(false);
	});

	it("leaves a context barely past what a compaction keeps", async () => {
		const { state } = await idleAt(100_000);
		vi.advanceTimersByTime(FIFTY_FOUR_MINUTES + ONE_MINUTE);
		expect(state.compactions).toHaveLength(0);
	});

	it("stands down when the user comes back first", async () => {
		const { fire, state, ctx } = await idleAt(280_000);
		vi.advanceTimersByTime(FIFTY_FOUR_MINUTES);
		state.idle = false;
		await fire("agent_start", {}, ctx);
		vi.advanceTimersByTime(ONE_MINUTE);
		expect(state.compactions).toHaveLength(0);
	});
});
