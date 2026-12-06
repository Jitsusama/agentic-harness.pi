/**
 * A change sent to a merge queue is said landed once it merges.
 *
 * On 8 November the landings record held 320 changes and not one of
 * World's, whose every merge goes through a queue (80ECO2 [a624bb26]).
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberSession } from "../../../../extensions/review-integration/engine.ts";
import {
	noteQueued,
	QUEUED_FOR_MS,
	QUEUED_LOOK_MS,
	QUEUED_SENSED_MS,
	queuedHere,
	queuedLooks,
	type Seen,
	seenOf,
	settleQueued,
} from "../../../../extensions/review-integration/queued.ts";
import {
	type BoundTarget,
	type ChangeRef,
	type ConversationFacet,
	clearReviewProviders,
	clearTargetBindings,
	createDraftStore,
	createReviewEngine,
	registerReviewProvider,
} from "../../../../lib/core/review/index.ts";
import {
	SESSION_CLOSED_CHANGE,
	SESSION_LANDED,
} from "../../../../lib/internal/session/landings.ts";
import {
	announceSenseWatcher,
	type Heard,
} from "../../../../lib/mesh/sense-watch.ts";
import type { Sensed } from "../../../../lib/mesh/sensed.ts";
import { fakeExec } from "../../../support/fake-exec.ts";
import {
	ownChanges,
	SIGNED_IN,
	stubProvider,
} from "../../../support/stub-provider.ts";
import { until } from "../../../support/until.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const NOW = Date.parse("2026-11-09T06:00:00Z");

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "queued-"));
	vi.stubEnv("XDG_STATE_HOME", root);
	rememberSession("01a1b240-2928-74b2-80e2-553612fecd1a");
});

afterEach(() => {
	rememberSession(undefined);
	vi.unstubAllEnvs();
	clearReviewProviders();
	clearTargetBindings();
	rmSync(root, { recursive: true, force: true });
});

const change = (id: string): ChangeRef => ({
	provider: "delta",
	repo: { key: "delta:shop/world" },
	id,
	label: `shop/world#${id}`,
});

/** What a bus was told, by event. */
function bus() {
	const said: { event: string; data: unknown }[] = [];
	return {
		said,
		emit: (event: string, data: unknown) => said.push({ event, data }),
	};
}

/** A read that finds each change as `states` says, by id. */
function reading(states: Record<string, Seen | Error>) {
	return async (ref: ChangeRef): Promise<Seen> => {
		const seen = states[ref.id];
		if (seen instanceof Error) throw seen;
		return seen ?? null;
	};
}

const open: Seen = { state: "open", title: "Open", url: "https://d/1" };

describe("a change sent to a queue", () => {
	it("is kept once, however often it is sent, with the line its merge carried", () => {
		noteQueued(change("1"), undefined, NOW);
		noteQueued(change("1"), "Try it now.", NOW);

		expect(queuedHere()).toEqual([
			{
				change: change("1"),
				since: new Date(NOW).toISOString(),
				person: "Try it now.",
			},
		]);
	});

	it("is said landed once it merges, by its title and page, and let go", async () => {
		const told = bus();
		noteQueued(change("2399124"), "Nothing to try.", NOW);

		await settleQueued(
			reading({
				"2399124": {
					state: "merged",
					title: "Delete Unread Settings",
					url: "https://delta.example/shop/world/pull/2399124",
					mergeCommit: "9c0ffee1",
					base: "main",
				},
			}),
			told,
			NOW,
		);

		expect(told.said).toEqual([
			{
				event: SESSION_LANDED,
				data: expect.objectContaining({
					ref: "world#2399124",
					what: "Delete Unread Settings",
					url: "https://delta.example/shop/world/pull/2399124",
					person: "Nothing to try.",
					commit: "9c0ffee1",
					onto: "main",
				}),
			},
		]);
		expect(queuedHere()).toEqual([]);
	});

	it("says the areas its files are in once it merges", async () => {
		const told = bus();
		noteQueued(change("5"), undefined, NOW);

		await settleQueued(
			reading({
				"5": {
					state: "merged",
					title: "Five",
					url: "https://d/5",
					files: ["lib/mesh/peer.ts", "lib/mesh/presence.ts"],
				},
			}),
			told,
			NOW,
		);

		expect(told.said).toEqual([
			{
				event: SESSION_LANDED,
				data: expect.objectContaining({ areas: ["lib/mesh"] }),
			},
		]);
	});

	it("is said closed once it closes unmerged, and let go", async () => {
		const told = bus();
		noteQueued(change("3"), undefined, NOW);

		await settleQueued(
			reading({ "3": { state: "closed", title: "Gone", url: "https://d/3" } }),
			told,
			NOW,
		);

		expect(told.said).toEqual([
			{ event: SESSION_CLOSED_CHANGE, data: { url: "https://d/3" } },
		]);
		expect(queuedHere()).toEqual([]);
	});

	it("is kept while it waits or can't be read, and let go unsaid after a week", async () => {
		const told = bus();
		noteQueued(change("4"), undefined, NOW);
		noteQueued(change("5"), undefined, NOW);
		noteQueued(change("6"), undefined, NOW - QUEUED_FOR_MS - 1);

		await settleQueued(
			reading({ "4": open, "5": new Error("host down"), "6": open }),
			told,
			NOW,
		);

		expect(told.said).toEqual([]);
		expect(queuedHere().map((one) => one.change.id)).toEqual(["4", "5"]);
	});
});

describe("what sends a change to the queue", () => {
	/** A Delta host whose comments are recorded. */
	function delta(said: string[]): void {
		const unused = async (): Promise<never> => {
			throw new Error("this test never asks for that");
		};
		const conversation: ConversationFacet = {
			reviews: unused,
			threads: async () => [],
			messages: async () => [],
			postReview: unused,
			reply: unused,
			resolve: unused,
			comment: async (_ref: ChangeRef, body: string) => {
				said.push(body);
				return {};
			},
			viewer: async () => SIGNED_IN,
		};
		registerReviewProvider(
			stubProvider({
				id: "delta",
				priority: 40,
				claimReference: (input) => {
					const id = /\/pull\/(\d+)$/.exec(input)?.[1];
					return id === undefined ? null : change(id);
				},
				facets: { changes: ownChanges, conversation },
			}),
		);
	}

	it("is a /merge comment, which is watched until it lands; any other comment isn't", async () => {
		const said: string[] = [];
		delta(said);
		const say = toolNamed(activate(), "review_say");
		const comment = (url: string, body: string) =>
			say.execute(
				"comment",
				{ action: "comment", change: url, body },
				undefined,
				undefined,
				HEADLESS,
			);

		await comment("https://delta.example/shop/world/pull/7", "/merge");
		await comment("https://delta.example/shop/world/pull/8", "Looks good.");

		expect(said).toEqual(["/merge", "Looks good."]);
		expect(queuedHere().map((one) => one.change.label)).toEqual([
			"shop/world#7",
		]);
	});
});

/**
 * A change bound over a provider that finds it in `state` and diffs it
 * as `diff` says, its every diff and fetch into a checkout counted.
 */
async function boundIn(
	state: "open" | "merged",
	diff: string | Error,
): Promise<{ bound: BoundTarget; asked: string[] }> {
	const asked: string[] = [];
	const repo = { key: "delta:shop/world", localPath: root };
	registerReviewProvider(
		stubProvider({
			id: "delta",
			priority: 1,
			facets: {
				changes: {
					fetch: async (ref) => ({
						ref,
						title: "Delete Unread Settings",
						body: "",
						state,
						draft: false,
						author: { id: "someone" },
						base: "main",
						head: "feature",
						url: "https://delta.example/shop/world/pull/9",
					}),
					diff: async () => {
						asked.push("diff");
						if (diff instanceof Error) throw diff;
						return diff;
					},
					fetchAsRef: async () => {
						asked.push("fetch into the checkout");
						return "refs/fetched";
					},
				},
			},
		}),
	);
	const { exec } = fakeExec([]);
	const engine = createReviewEngine({ exec, store: createDraftStore(root) });
	return { bound: await engine.bound({ ...change("9"), repo }), asked };
}

describe("a look at a queued change", () => {
	it("finds the paths a merged change touched, from its diff", async () => {
		const { bound } = await boundIn(
			"merged",
			"diff --git a/lib/mesh/peer.ts b/lib/mesh/peer.ts\n--- a/lib/mesh/peer.ts\n+++ b/lib/mesh/peer.ts\n@@ -1 +1 @@\n-a\n+b\n",
		);

		expect((await seenOf(bound))?.files).toEqual(["lib/mesh/peer.ts"]);
	});

	it("never diffs a change still queued", async () => {
		const { bound, asked } = await boundIn("open", "");

		const seen = await seenOf(bound);

		expect(seen?.state).toBe("open");
		expect(asked).toEqual([]);
	});

	// The engine's fallback for a refused diff fetches into the checkout
	// and diffs against a local base that may be stale.
	it("finds no paths, fetching nothing, when its backend refuses the diff", async () => {
		const { bound, asked } = await boundIn(
			"merged",
			new Error("HTTP 406: the diff exceeded the maximum number of lines"),
		);

		const seen = await seenOf(bound);

		expect(seen?.state).toBe("merged");
		expect(seen).not.toHaveProperty("files");
		expect(asked).toEqual(["diff"]);
	});
});

describe("the looks at queued changes where the node senses them", () => {
	const unitOf = async (ref: ChangeRef) => `changes/delta/shop/world/${ref.id}`;

	/** A tray record telling of change `id` with `fields`. */
	function told(id: string, fields: Record<string, readonly string[]>): Sensed {
		return {
			want: "sense@2026-11-09T06:00:00.000Z",
			state: "taken",
			told: [
				{
					unit: `changes/delta/shop/world/${id}`,
					at: "2026-11-09T06:01:00Z",
					changed: Object.keys(fields),
					fields,
				},
			],
			unread: 0,
		};
	}

	/**
	 * A session's bus, what it was told landed, and, unless `senses` is
	 * false, a sense watcher keeping each watch asked of it (or refusing
	 * each with `refusal`).
	 */
	function session(senses: boolean | string = true) {
		const events = createEventBus();
		const landed: unknown[] = [];
		events.on(SESSION_LANDED, (data) => landed.push(data));
		const asked: { said: string; heard: Heard; stopped: boolean }[] = [];
		// How often a watch was asked for, the refused among them.
		const tries = { count: 0 };
		if (senses !== false) {
			announceSenseWatcher(events, () => ({
				watch(said, heard) {
					tries.count += 1;
					if (typeof senses === "string") return senses;
					const one = { said, heard, stopped: false };
					asked.push(one);
					return () => {
						one.stopped = true;
					};
				},
				reads: () => false,
			}));
		}
		return { events, landed, asked, tries };
	}

	/** Looks over `states`, counting each read of a change, on a clock a case moves. */
	function looking(
		events: ReturnType<typeof createEventBus>,
		states: Record<string, Seen>,
		units: (ref: ChangeRef) => Promise<string | undefined> = unitOf,
	) {
		const reads: string[] = [];
		const clock = { at: NOW };
		const looks = queuedLooks({
			read: async (ref) => {
				reads.push(ref.id);
				return states[ref.id] ?? null;
			},
			unitOf: units,
			bus: events,
			now: () => clock.at,
		});
		return { looks, reads, clock };
	}

	it("asks for word of a queued change, and reads it once as it is first looked at", async () => {
		const { events, asked } = session();
		const { looks, reads } = looking(events, { "1": open });
		noteQueued(change("1"), undefined, NOW);

		await looks.look();

		expect(asked.map((one) => one.said)).toEqual([
			"changes/delta/shop/world/1 on=checks,state,queue",
		]);
		expect(reads).toEqual(["1"]);
	});

	it("reads it again only on word that it is no longer open, not at each look", async () => {
		const { events, asked, landed } = session();
		const states: Record<string, Seen> = { "1": open };
		const { looks, reads, clock } = looking(events, states);
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		clock.at += QUEUED_LOOK_MS;
		await looks.look();
		asked[0]?.heard.word(told("1", { state: ["open"], queue: ["running"] }));
		clock.at += QUEUED_LOOK_MS;
		await looks.look();
		expect(reads).toEqual(["1"]);

		states["1"] = { state: "merged", title: "Merged", url: "https://d/1" };
		asked[0]?.heard.word(told("1", { state: ["merged"] }));
		await until("the change to be said landed", () => landed.length === 1);

		expect(reads).toEqual(["1", "1"]);
		expect(queuedHere()).toEqual([]);
		await looks.look();
		expect(asked[0]?.stopped, "its sense is let go").toBe(true);
	});

	it.each([
		["its state wasn't told", { queue: ["ejected"] }],
		["its state holds two words", { state: ["open", "merged"] }],
	])("reads it on word of it where %s", async (_, fields) => {
		const { events, asked } = session();
		const { looks, reads } = looking(events, { "1": open });
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		asked[0]?.heard.word(told("1", fields));

		await until("the change to be read again", () => reads.length === 2);
	});

	it("reads it half an hour on though no word came, and not before", async () => {
		const { events } = session();
		const { looks, reads, clock } = looking(events, { "1": open });
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		clock.at += QUEUED_SENSED_MS - 1;
		await looks.look();
		expect(reads).toEqual(["1"]);
		clock.at += 1;
		await looks.look();
		expect(reads).toEqual(["1", "1"]);
		clock.at += QUEUED_SENSED_MS - 1;
		await looks.look();
		expect(reads).toEqual(["1", "1"]);
	});

	it("reads it at the next look where a read of it failed", async () => {
		const { events } = session();
		const reads: string[] = [];
		const clock = { at: NOW };
		const looks = queuedLooks({
			read: async (ref) => {
				reads.push(ref.id);
				if (reads.length === 2) throw new Error("the host didn't answer");
				return open;
			},
			unitOf,
			bus: events,
			now: () => clock.at,
		});
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		clock.at += QUEUED_SENSED_MS;
		await looks.look();
		clock.at += QUEUED_LOOK_MS;
		await looks.look();
		clock.at += QUEUED_LOOK_MS;
		await looks.look();

		expect(reads).toEqual(["1", "1", "1"]);
	});

	// Word of one change began a whole look, which read every queued
	// change no node tells of off its five-minute clock.
	it("reads on word only the change word came of, not those no node tells of", async () => {
		const { events, asked } = session();
		const { looks, reads } = looking(
			events,
			{ "1": open, "2": open },
			async (ref) => (ref.id === "1" ? unitOf(ref) : undefined),
		);
		noteQueued(change("1"), undefined, NOW);
		noteQueued(change("2"), undefined, NOW);
		await looks.look();
		expect([...reads].sort()).toEqual(["1", "2"]);

		asked[0]?.heard.word(told("1", { state: ["merged"] }));

		await until("the change to be read again", () => reads.length === 3);
		expect(reads.at(-1)).toBe("1");
	});

	// A forge may be a moment behind the node.
	it("reads it at each look after word that it is no longer open, until word says it is open", async () => {
		const { events, asked } = session();
		const { looks, reads, clock } = looking(events, { "1": open });
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		asked[0]?.heard.word(told("1", { state: ["merged"] }));
		await until("the change to be read again", () => reads.length === 2);
		clock.at += QUEUED_LOOK_MS;
		await looks.look();
		expect(reads, "read at the next look too").toHaveLength(3);

		asked[0]?.heard.word(told("1", { state: ["open"] }));
		clock.at += QUEUED_LOOK_MS;
		await looks.look();

		expect(reads, "left to word again").toHaveLength(3);
	});

	it("reads nothing again for the clock's turn that comes while a look is out", async () => {
		const { events } = session(false);
		const answers: ((seen: Seen) => void)[] = [];
		const looks = queuedLooks({
			read: () =>
				new Promise((answer) => {
					answers.push(answer);
				}),
			unitOf,
			bus: events,
			now: () => NOW,
		});
		noteQueued(change("1"), undefined, NOW);

		const first = looks.look();
		await until("the first read to be out", () => answers.length === 1);
		await looks.look();
		answers[0]?.(open);
		await first;
		// The look made after it, for what word made due, has its turn.
		await new Promise((turn) => setImmediate(turn));

		expect(answers).toHaveLength(1);
	});

	it("looks once more where word came while a look was out", async () => {
		const { events, asked, landed } = session();
		const answers: ((seen: Seen) => void)[] = [];
		const looks = queuedLooks({
			read: () =>
				new Promise((answer) => {
					answers.push(answer);
				}),
			unitOf,
			bus: events,
			now: () => NOW,
		});
		noteQueued(change("1"), undefined, NOW);

		const first = looks.look();
		await until("the first read to be out", () => answers.length === 1);
		asked[0]?.heard.word(told("1", { state: ["merged"] }));
		answers[0]?.(open);
		await first;
		await until("a second read to be out", () => answers.length === 2);
		answers[1]?.({ state: "merged", title: "Merged", url: "https://d/1" });

		await until("the change to be said landed", () => landed.length === 1);
	});

	it.each([
		["no cell answers for a watcher", false, unitOf],
		["its sense is refused", "a cell holds at most 16 senses", unitOf],
		["its backend names no unit", true, async () => undefined],
		[
			"its unit can't be read",
			true,
			async () => {
				throw new Error("no provider serves it");
			},
		],
	] as const)(
		"reads a change at every look where %s",
		async (_, senses, units) => {
			const { events, asked } = session(senses);
			const { looks, reads, clock } = looking(events, { "1": open }, units);
			noteQueued(change("1"), undefined, NOW);

			await looks.look();
			clock.at += QUEUED_LOOK_MS;
			await looks.look();

			expect(reads).toEqual(["1", "1"]);
			expect(asked).toEqual([]);
		},
	);

	it("reads a change at every look again once nothing tells of it", async () => {
		const { events, asked } = session();
		const { looks, reads, clock } = looking(events, { "1": open });
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		asked[0]?.heard.lost("no node answers here");
		clock.at += QUEUED_LOOK_MS;
		await looks.look();
		clock.at += QUEUED_LOOK_MS;
		await looks.look();

		expect(reads).toEqual(["1", "1", "1"]);
		expect(asked).toHaveLength(1);
	});

	it("asks once for word of a change whose sense is refused, however often it looks", async () => {
		const { events, tries } = session("a cell holds at most 16 senses");
		const { looks, reads, clock } = looking(events, { "1": open });
		noteQueued(change("1"), undefined, NOW);

		await looks.look();
		clock.at += QUEUED_LOOK_MS;
		await looks.look();

		expect(reads).toEqual(["1", "1"]);
		expect(tries.count).toBe(1);
	});

	it("asks again for a change queued anew after it landed", async () => {
		const { events, asked } = session();
		const states: Record<string, Seen> = {
			"1": { state: "merged", title: "Merged", url: "https://d/1" },
		};
		const { looks } = looking(events, states);
		noteQueued(change("1"), undefined, NOW);
		await looks.look();
		expect(queuedHere()).toEqual([]);
		await looks.look();
		expect(asked[0]?.stopped, "its sense is let go").toBe(true);

		states["1"] = open;
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		expect(asked).toHaveLength(2);
	});

	it("asks again for a change queued anew after nothing told of it", async () => {
		const { events, asked } = session();
		const states: Record<string, Seen> = { "1": open };
		const { looks, clock } = looking(events, states);
		noteQueued(change("1"), undefined, NOW);
		await looks.look();
		asked[0]?.heard.lost("no node answers here");
		states["1"] = { state: "closed", title: "Closed", url: "https://d/1" };
		clock.at += QUEUED_LOOK_MS;
		await looks.look();
		expect(queuedHere()).toEqual([]);
		await looks.look();

		states["1"] = open;
		noteQueued(change("1"), undefined, NOW);
		await looks.look();

		expect(asked).toHaveLength(2);
	});

	it("lets every sense go when it stops", async () => {
		const { events, asked } = session();
		const { looks } = looking(events, { "1": open, "2": open });
		noteQueued(change("1"), undefined, NOW);
		noteQueued(change("2"), undefined, NOW);
		await looks.look();

		looks.stop();

		expect(asked.map((one) => one.stopped)).toEqual([true, true]);
	});
});
