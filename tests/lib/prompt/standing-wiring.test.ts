/**
 * A standing context's wiring into a session: whose state it reads at
 * a run's start, and what a copy a reload replaced still says.
 */

import { describe, expect, it } from "vitest";
import {
	newContributions,
	SUMMARY_CONTRIBUTIONS,
} from "../../../lib/compaction/contributions.ts";
import {
	registerStandingContext,
	type StandingContextWording,
} from "../../../lib/prompt/index.ts";

const WORDING: StandingContextWording = {
	customType: "probe-context",
	inPrompt: (text) => `\n\n[Probe] ${text}`,
	changed: (text) => `[Probe] Now: ${text ?? "nothing"}.`,
};

type Entry = { type: string; customType?: string; data?: unknown };
type Handler = (event: unknown, ctx: unknown) => unknown;

/** One session's log and bus, which outlive a reload of its extensions. */
function session() {
	const branch: Entry[] = [];
	const listeners = new Set<(data: unknown) => void>();
	const ctx = {
		sessionManager: { getEntries: () => branch, getBranch: () => branch },
	};
	return {
		branch,
		ctx,
		/** What a summary the harness writes is offered, by every listener left. */
		offered(): string[] {
			const request = newContributions({});
			for (const listener of [...listeners]) listener(request);
			return request.appendix;
		},
		/** A copy of the extension, registered on the session's bus as pi loads one. */
		copy(current: (ctx: unknown) => string | null) {
			const handlers = new Map<string, Handler>();
			const pi = {
				on: (name: string, fn: Handler) => handlers.set(name, fn),
				appendEntry: (customType: string, data: unknown) =>
					branch.push({ type: "custom", customType, data }),
				events: {
					on: (channel: string, fn: (data: unknown) => void) => {
						if (channel !== SUMMARY_CONTRIBUTIONS) return () => {};
						listeners.add(fn);
						return () => listeners.delete(fn);
					},
				},
			};
			registerStandingContext(
				pi as unknown as Parameters<typeof registerStandingContext>[0],
				WORDING,
				current,
			);
			const fire = (name: string, event: unknown = {}) =>
				handlers.get(name)?.(event, ctx);
			return {
				start: () => fire("session_start"),
				shutdown: () => fire("session_shutdown"),
				async prompt(): Promise<string | undefined> {
					const turn = (await fire("before_agent_start", {
						messageType: "user",
						systemPromptOptions: { sections: {} },
					})) as { message?: { customType: string; content: string } };
					if (!turn?.message) return undefined;
					branch.push({
						type: "custom_message",
						customType: turn.message.customType,
					});
					return turn.message.content;
				},
			};
		},
	};
}

describe("a standing context's wiring", () => {
	it("reads its state for the session whose run is starting", async () => {
		// A host runs many conversations in one process, and a state kept
		// for each is read by the context its run's start is given.
		const one = session();
		const asked: unknown[] = [];
		const copy = one.copy((ctx) => {
			asked.push(ctx);
			return "A";
		});
		await copy.start();
		await copy.prompt();

		expect(asked).toEqual([one.ctx]);
	});

	it("offers a summary nothing from a copy a reload replaced", async () => {
		// pi's bus outlives a reload, and the replaced copy's ledger stops
		// where it was: left listening, it tells every later summary the
		// state it last said, whatever the state has become.
		const one = session();
		const state = { current: "A" as string | null };
		one.branch.push({ type: "message" });
		const first = one.copy(() => state.current);
		await first.start();
		expect(await first.prompt(), "the first copy says A").toBe(
			"[Probe] Now: A.",
		);
		await first.shutdown();
		const second = one.copy(() => state.current);
		await second.start();
		state.current = null;
		expect(await second.prompt(), "its replacement says it ended").toBe(
			"[Probe] Now: nothing.",
		);

		expect(one.offered()).toEqual([]);
	});
});
