/**
 * A host's children put together: routes, supervisor and policy, as the
 * backend and its stop use them. Long because it tests one module,
 * child-hosting.ts, whose ends, end marks and cut-off wakes all read the
 * same supervisor and fake units, so its cases share one bed.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	END_ASKED_HOLDS_MS,
	type HostedChildren,
	hostChildren,
	WAKES_A_DAY,
	WAKES_COUNTED_OVER_MS,
	WOKEN_AGAIN_AFTER_MS,
} from "../../../host/service/child-hosting.ts";
import type { ChildPolicy } from "../../../host/service/child-policy.ts";
import {
	BEGIN_TOO_LATE,
	childUnreachable,
	fromChild,
} from "../../../host/service/child-requests.ts";
import type { KeptRoster } from "../../../host/service/child-supervisor.ts";
import type { UnitEnding } from "../../../host/service/child-units.ts";
import type { ControlReply } from "../../../host/service/dispatch.ts";
import type { ControlRequest } from "../../../host/service/protocol.ts";
import type { RosterEntry } from "../../../lib/core/session/roster.ts";
import {
	conversationIn,
	entryIn,
	type FakeUnits,
	fakeUnits,
} from "./support/fake-children.ts";

const key = "work-background";
const a = "a0000000-0000-4000-8000-000000000001";
const b = "b0000000-0000-4000-8000-000000000002";

let folder: string;
let held: RosterEntry[];
let units: FakeUnits;
let reported: unknown[];
let said: string[];
let told: [string, string][];
let rested: RosterEntry[];
let givenUp: RosterEntry[];
let resting: boolean;
// Why the engine can't rest one given up, or nothing once it rests.
let givingUp: string | undefined;
// Each conversation woken, in order, and how its wake goes.
let woken: string[];
// Each rest and wake, in the order they came.
let order: string[];
let waking: () => Promise<void>;
// Why the host refuses wakes, as a refused wake is read by, if it does.
let stopping: string | undefined;
// Whether the host itself runs what a wake started, as it does for one
// that doesn't move; a child that runs it is read from the routes.
let hostRunning: boolean;
// Each conversation left for the next start, and why one can't be.
let leftToStart: string[];
let leavingToStart: string | undefined;
let clock: number;
// Whether the roster refuses to replace one, as a write that fails does.
let replaceFails: boolean;
let policy: ChildPolicy & { moving: Set<string>; opening: boolean };
let children: HostedChildren;

/** A roster in memory, as much of one as the supervisor keeps. */
function roster(): KeptRoster {
	return {
		entries: () => [...held],
		async hold(entry) {
			held = [...held, entry];
		},
		async replace(previousId, entry) {
			if (replaceFails) throw new Error("the roster won't write");
			held = held.map((one) => (one.sessionId === previousId ? entry : one));
		},
		async drop(sessionId) {
			held = held.filter((one) => one.sessionId !== sessionId);
		},
	};
}

beforeEach(async () => {
	// Short, since a socket's path may run to no more than 107 bytes.
	folder = await mkdtemp(join(tmpdir(), "ch-"));
	held = [entryIn(folder, a)];
	units = fakeUnits(folder, key, (error) => reported.push(error));
	reported = [];
	said = [];
	told = [];
	rested = [];
	givenUp = [];
	resting = true;
	givingUp = undefined;
	woken = [];
	order = [];
	waking = async () => undefined;
	stopping = undefined;
	hostRunning = true;
	leftToStart = [];
	leavingToStart = undefined;
	clock = 0;
	replaceFails = false;
	const moving = new Set<string>();
	policy = {
		moving,
		opening: false,
		moves: (sessionId) => moving.has(sessionId),
		opens: () => policy.opening,
		close: vi.fn(),
	};
	children = hosting(true);
});

/** The hosting, with the engine resting one given up, or not able to. */
function hosting(restsGivenUp: boolean): HostedChildren {
	return hostChildren({
		key,
		folder,
		units,
		policy,
		roster: roster(),
		restsParked(entry) {
			rested.push(entry);
			order.push(`rested ${entry.sessionId}`);
			return resting;
		},
		...(restsGivenUp
			? {
					restGivenUp(entry: RosterEntry) {
						givenUp.push(entry);
						return givingUp;
					},
				}
			: {}),
		report: (error) => reported.push(error),
		say: (line) => said.push(line),
		became: (previousId, nextId) => told.push([previousId, nextId]),
		wake(sessionId) {
			woken.push(sessionId);
			order.push(`woken ${sessionId}`);
			return waking();
		},
		hostRuns: () => hostRunning,
		stopping: () => stopping,
		leaveToStart(entry) {
			leftToStart.push(entry.sessionId);
			return leavingToStart;
		},
		now: () => clock,
		timings: {
			listensWithinMs: 5_000,
			answersWithinMs: 500,
			exitsWithinMs: 500,
		},
	});
}

afterEach(async () => {
	children.close();
	for (const child of units.children.values()) await child?.exit();
	await rm(folder, { recursive: true, force: true });
});

describe("a host's children", () => {
	it("moves what the policy says, as it says it now", () => {
		expect(children.backend.moves(a), "nothing named, nothing moves").toBe(
			false,
		);
		policy.moving.add(a);
		policy.opening = true;
		expect(children.backend.moves(a), "one named moves").toBe(true);
		expect(children.backend.opens(), "opens move when all do").toBe(true);
	});

	it("lists one a child runs as the child lists it, and none once it ends", async () => {
		const shown = await children.backend.resume(held[0] as RosterEntry, false);
		expect(children.backend.running(a)).toEqual(shown);
		expect(children.routes.routeOf(a), "routed to its child").toBeDefined();
		await units.childOf(a).end("closed");
		await vi.waitFor(() =>
			expect(children.backend.running(a), "no child runs it").toBeUndefined(),
		);
	});

	it("rests one whose child ended parked, so its wake is watched again", async () => {
		await children.backend.resume(held[0] as RosterEntry, true);
		await units.childOf(a).end("parked");
		await vi.waitFor(() =>
			expect(rested.map(({ sessionId }) => sessionId)).toEqual([a]),
		);
		expect(
			held.map(({ sessionId }) => sessionId),
			"still held",
		).toEqual([a]);
	});

	it("rests one whose child failed, since it is still held", async () => {
		await children.backend.resume(held[0] as RosterEntry, false);
		await units.childOf(a).exit();
		await vi.waitFor(() =>
			expect(rested.map(({ sessionId }) => sessionId)).toEqual([a]),
		);
	});

	describe("one whose child failed mid-turn", () => {
		/** Resume one in a child that says it is busy, as one mid-turn does. */
		async function busy(id = a) {
			await children.backend.resume(entryIn(folder, id), true);
			units.childOf(id).say({
				type: "state",
				conversation: { ...conversationIn(folder, id), state: "busy" },
			});
			await vi.waitFor(() =>
				expect(children.backend.running(id)?.state).toBe("busy"),
			);
		}

		/**
		 * Wait until a wake of `id` would have been asked: it is asked once
		 * systemd says how the unit ended, which is read before the slot is
		 * free, so a test that sees it rested sees no wake yet either way.
		 */
		async function decided(id = a) {
			await children.backend.left(id);
			await new Promise((resolve) => setImmediate(resolve));
		}

		// Item 7: rested, a turn its child was killed in waited for a window or
		// a message, though a host's own restart carries every such turn on.
		it("wakes it at once, once rested", async () => {
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(woken, "woken").toEqual([a]));
			expect(order, "rested first, so its wake stays watched").toEqual([
				`rested ${a}`,
				`woken ${a}`,
			]);
			expect(said).toContain(
				`${a}: its child failed mid-turn (SIGSEGV), so it is woken to carry the turn on`,
			);
		});

		it("wakes one whose busy child said it failed", async () => {
			await busy();
			await units.childOf(a).end("failed");

			await vi.waitFor(() =>
				expect(woken, "no word says which turn it left").toEqual([a]),
			);
		});

		it("says it is woken, not left unwatched, when the engine can't rest it", async () => {
			resting = false;
			givingUp = "it has no marker";
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(woken).toEqual([a]));
			expect(said).toContain(
				`${a}: its child ended failed, and nothing watches its wake, as it has no marker, so it is woken now instead, if systemd says a crash ended it`,
			);
			expect(
				said.some((line) => line.includes("until it is asked for")),
				"never said to wait for a window",
			).toBe(false);
		});

		it("spaces each conversation's wakes on its own", async () => {
			held = [...held, entryIn(folder, b)];
			await busy(a);
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(woken).toEqual([a]));

			await busy(b);
			await units.childOf(b).exit();
			await vi.waitFor(() =>
				expect(woken, "a's wake leaves b's spacing alone").toEqual([a, b]),
			);
		});

		it("leaves one idle as its child failed resting", async () => {
			await children.backend.resume(entryIn(folder, a), true);
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "nothing left unanswered").toEqual([]);
		});

		it("leaves one resting whose child went idle again before it failed", async () => {
			await busy();
			units.childOf(a).say({
				type: "state",
				conversation: { ...conversationIn(folder, a), state: "idle" },
			});
			await vi.waitFor(() =>
				expect(children.backend.running(a)?.state).toBe("idle"),
			);
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "its last state decides, and it had answered").toEqual([]);
		});

		it("rests it once it was woken so as often as a day allows, however far apart", async () => {
			// Hours apart, so a window much shorter than a day would let more in.
			const apart = 2 * 60 * 60_000;
			for (const wake of Array.from({ length: WAKES_A_DAY }, (_, n) => n)) {
				clock = wake * apart;
				await busy();
				await units.childOf(a).exit();
				await vi.waitFor(() => expect(woken).toHaveLength(wake + 1));
			}

			clock = WAKES_A_DAY * apart;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn after ${WAKES_A_DAY} wakes for that in a day, so it rests until it is asked for`,
				),
			);
			expect(woken, "not woken past the day's count").toHaveLength(WAKES_A_DAY);

			// F126 on #2330: its first wake counts until a whole day has passed.
			clock = WAKES_COUNTED_OVER_MS - 1;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(
					said.filter((line) => line.includes(`after ${WAKES_A_DAY} wakes`)),
					"still a day's count, a moment short of a day",
				).toHaveLength(2),
			);
			expect(woken).toHaveLength(WAKES_A_DAY);

			clock = WAKES_COUNTED_OVER_MS;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "woken once its first wake is a day old").toHaveLength(
					WAKES_A_DAY + 1,
				),
			);
		});

		it("leaves one whose busy child said it parked resting", async () => {
			await busy();
			await units.childOf(a).end("parked");

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "a park keeps its turn for the next wake").toEqual([]);
		});

		it("rests it when it fails so again within the spacing of its last wake, and wakes it past it", async () => {
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(woken).toEqual([a]));

			clock += WOKEN_AGAIN_AFTER_MS - 1;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn again within 10 minutes of its last wake, so it rests until it is asked for`,
				),
			);
			expect(woken, "not woken a second time").toEqual([a]);

			clock += 1;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "woken once the spacing has passed").toEqual([a, a]),
			);
		});

		it("leaves one whose busy child died as its close was asked resting", async () => {
			// The fake takes a close and answers none, as a child stuck mid-turn
			// does.
			await busy();
			const closing = children.backend.ask(a, {
				v: 1,
				id: "c",
				op: "close",
				sessionId: a,
			});
			const refused = closing.then(
				() => "answered",
				() => "refused",
			);
			await vi.waitFor(() =>
				expect(units.childOf(a).asked.map((one) => one.op)).toContain("close"),
			);
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn as it was asked to end it or its turn, so it rests until it is asked for`,
				),
			);
			expect(await refused, "the close failed with its child").toBe("refused");
			expect(woken, "the close it was asked isn't undone").toEqual([]);
		});

		/** An end of `a`, as a person's window or the mesh asks one. */
		function ending(op: "close" | "release" | "abort"): ControlRequest {
			return { v: 1, id: op, op, sessionId: a };
		}

		/** The routes' note of a request, which a wired hosting always has. */
		function asking(request: ControlRequest) {
			const note = children.routes.asking;
			if (!note) throw new Error("the routes note no request");
			return note(request);
		}

		/** Note an end of a turn, and how to settle it, which one always has. */
		function marked(request: ControlRequest) {
			const settle = asking(request);
			if (!settle) throw new Error(`${request.op} marked nothing`);
			return settle;
		}

		// The server passes a person's close straight to the child, never
		// through the backend, and notes it through the routes; F130 on #2330:
		// a release and an abort are noted as a close is.
		it.each(["close", "release", "abort"] as const)(
			"leaves one resting whose child died as a %s the server passed on was asked",
			async (op) => {
				await busy();
				marked(ending(op));
				await units.childOf(a).exit();

				await vi.waitFor(() =>
					expect(said).toContain(
						`${a}: its child failed mid-turn as it was asked to end it or its turn, so it rests until it is asked for`,
					),
				);
				expect(woken, "the server's end isn't undone").toEqual([]);
			},
		);

		it("leaves one resting whose child died as its abort was asked", async () => {
			await busy();
			const aborting = children.backend
				.ask(a, ending("abort"))
				.catch(() => "refused");
			await vi.waitFor(() =>
				expect(units.childOf(a).asked.map((one) => one.op)).toContain("abort"),
			);
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(await aborting).toBe("refused");
			expect(woken, "the turn the person aborted isn't carried on").toEqual([]);
		});

		/** Say `a`'s state as its child does, once the routes have it. */
		async function says(state: "idle" | "busy") {
			units.childOf(a).say({
				type: "state",
				conversation: { ...conversationIn(folder, a), state },
			});
			await vi.waitFor(() =>
				expect(children.backend.running(a)?.state).toBe(state),
			);
		}

		// F70, F91: an abort the child took ends its turn, not the child, so a
		// death before the child says that turn is over is still the abort's.
		it("leaves one resting whose child took its abort and died before its turn was over", async () => {
			await busy();
			marked(ending("abort"))({
				v: 1,
				id: "abort",
				ok: true,
				result: null,
			});
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "still the aborted turn").toEqual([]);
		});

		// F129 on #2330: only a word that the turn is at rest ends an abort's
		// mark; a busy state, as a heap tick repeats, says the turn goes on.
		const abortReplies: [string, ControlReply][] = [
			["took", { v: 1, id: "abort", ok: true, result: null }],
			["never answered", childUnreachable("abort")],
		];
		it.each(abortReplies)(
			"leaves one resting whose child %s its abort, said its turn was busy still, and died",
			async (_, reply) => {
				await busy();
				marked(ending("abort"))(reply);
				// With a heap, as a tick says one, so its hearing shows.
				units.childOf(a).say({
					type: "state",
					conversation: { ...conversationIn(folder, a), state: "busy" },
					heap: { used: 1, limit: 2 },
				});
				await vi.waitFor(() =>
					expect(children.routes.child(a)?.heap, "heard").toBeDefined(),
				);
				await units.childOf(a).exit();

				await vi.waitFor(() => expect(rested).toHaveLength(1));
				await decided();
				expect(woken, "still the aborted turn").toEqual([]);
			},
		);

		it("wakes one whose child took its abort and then died in a later turn", async () => {
			await busy();
			marked(ending("abort"))({
				v: 1,
				id: "abort",
				ok: true,
				result: null,
			});
			await says("idle");
			await says("busy");
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(
					woken,
					"the aborted turn ended, so this death is its own",
				).toEqual([a]),
			);
		});

		it("wakes one whose child died long after it took its abort, though it never said its turn was over", async () => {
			await busy();
			marked(ending("abort"))({
				v: 1,
				id: "abort",
				ok: true,
				result: null,
			});
			clock += END_ASKED_HOLDS_MS;
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the abort's hold has lapsed").toEqual([a]),
			);
		});

		// F85, F94: only the host's own word says the child wasn't reached; a
		// child may refuse with any code, that one included.
		it("wakes one whose child refused its abort with the code of one not reached", async () => {
			await busy();
			marked(ending("abort"))({
				v: 1,
				id: "abort",
				ok: false,
				error: { code: "child_unreachable", message: "refused" },
			});
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the child's own refusal").toEqual([a]),
			);
		});

		// F84, F90: the server settles with nothing an end whose window left
		// before the child was reached, so the child never heard it.
		it("wakes one whose child died after an end that was never sent", async () => {
			await busy();
			marked(ending("close"))(undefined);
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(woken, "no close reached it").toEqual([a]));
		});

		it("leaves one resting whose child died in the turn of an abort it never answered, however late", async () => {
			await busy();
			marked(ending("abort"))(childUnreachable("abort"));
			clock += 10 * END_ASKED_HOLDS_MS;
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "still the aborted turn").toEqual([]);
		});

		it("wakes one whose child, past an abort it never answered, died in a later turn", async () => {
			await busy();
			marked(ending("abort"))(childUnreachable("abort"));
			units.childOf(a).say({
				type: "state",
				conversation: { ...conversationIn(folder, a), state: "idle" },
			});
			await vi.waitFor(() =>
				expect(children.backend.running(a)?.state).toBe("idle"),
			);
			units.childOf(a).say({
				type: "state",
				conversation: { ...conversationIn(folder, a), state: "busy" },
			});
			await vi.waitFor(() =>
				expect(children.backend.running(a)?.state).toBe("busy"),
			);
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(
					woken,
					"the aborted turn ended, so this death is its own",
				).toEqual([a]),
			);
		});

		it("keeps a close it never answered past its turn's end, as a close ends the child", async () => {
			await busy();
			marked(ending("close"))(childUnreachable("close"));
			units.childOf(a).say({
				type: "state",
				conversation: { ...conversationIn(folder, a), state: "idle" },
			});
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the close may still be held").toEqual([]);
		});

		it("wakes one whose child died long after it agreed to a close", async () => {
			await busy();
			marked(ending("close"))({
				v: 1,
				id: "close",
				ok: true,
				result: null,
			});
			clock += END_ASKED_HOLDS_MS;
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the close's hold has lapsed").toEqual([a]),
			);
		});

		it("leaves one resting whose child died just after it agreed to a close", async () => {
			await busy();
			marked(ending("close"))({
				v: 1,
				id: "close",
				ok: true,
				result: null,
			});
			clock += END_ASKED_HOLDS_MS - 1;
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "still the close's ending").toEqual([]);
		});

		it("leaves one resting whose child died long after a close it never answered", async () => {
			await busy();
			marked(ending("close"))(childUnreachable("close"));
			clock += 10 * END_ASKED_HOLDS_MS;
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(
				woken,
				"a close the child may still hold stays its ending",
			).toEqual([]);
		});

		it("keeps one end's mark when another asked beside it is refused", async () => {
			await busy();
			marked(ending("close"));
			marked(ending("release"))({
				v: 1,
				id: "release",
				ok: false,
				error: { code: "invalid_request", message: "refused" },
			});
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the close still waits on its answer").toEqual([]);
		});

		// F97: one mark for each op, counting its asks, rather than one each.
		it("keeps a close's mark while a second close asked beside it is unanswered", async () => {
			await busy();
			marked(ending("close"));
			marked(ending("close"))({
				v: 1,
				id: "close",
				ok: false,
				error: { code: "invalid_request", message: "refused" },
			});
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the first close still waits on its answer").toEqual([]);
		});

		it("wakes one whose child refused each close asked of it and then died mid-turn", async () => {
			await busy();
			const refused = {
				v: 1,
				id: "close",
				ok: false,
				error: { code: "invalid_request", message: "refused" },
			} as const;
			const first = marked(ending("close"));
			const second = marked(ending("close"));
			first?.(refused);
			second?.(refused);
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(woken, "no close it holds").toEqual([a]));
		});

		// F92: one given up before its child ran has no child left to end as
		// it was asked, so a later child's death is its own.
		it("forgets an end asked of one whose child was given up", async () => {
			marked(ending("close"));
			units.next = { silent: true };
			await expect(
				children.backend.resume(entryIn(folder, a), false, true),
			).rejects.toThrow("as children.json says");
			await vi.waitFor(() => expect(givenUp).toHaveLength(1));

			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the close went with the child given up").toEqual([a]),
			);
		}, 15_000);

		// F103: a conversation that became another ends as that one, so what
		// was asked of the one it was is forgotten, not kept for a later child.
		it("forgets an end asked of a conversation once it became another", async () => {
			await busy();
			const first = units.childOf(a);
			marked(ending("close"));
			first.say({
				type: "became",
				previousId: a,
				conversation: conversationIn(folder, b),
				entry: entryIn(folder, b),
			});
			await vi.waitFor(() => expect(told).toEqual([[a, b]]));
			await first.end("parked");
			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			// Its file resumed again later, as a person may.
			held = [...held, entryIn(folder, a)];

			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the close was of what it became from").toEqual([a]),
			);
		});

		// F117, F120: no ending of a forsaken child is heard, so what was
		// asked of it goes with it, not to the next child of its conversation.
		it("forgets an end asked of one whose child was forsaken", async () => {
			held = [...held, entryIn(folder, b)];
			await busy();
			const first = units.childOf(a);
			marked(ending("close"));
			// Onto one the roster holds already, so it is forsaken and stopped.
			first.say({
				type: "became",
				previousId: a,
				conversation: conversationIn(folder, b),
				entry: entryIn(folder, b),
			});
			await vi.waitFor(() => expect(units.children.size).toBe(0));

			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the close went with the child forsaken").toEqual([a]),
			);
		});

		// F4 on #2423: one whose new name couldn't be held is forsaken, and
		// what was asked of its old name goes with it, as became would drop it.
		it("forgets an end asked of one forsaken as its new name couldn't be held", async () => {
			await busy();
			const first = units.childOf(a);
			marked(ending("close"));
			replaceFails = true;
			first.say({
				type: "became",
				previousId: a,
				conversation: conversationIn(folder, b),
				entry: entryIn(folder, b),
			});
			await vi.waitFor(() => expect(units.children.size).toBe(0));
			replaceFails = false;

			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "the close went with the child forsaken").toEqual([a]),
			);
		});

		// F7 on #2423: a stale child forsaken leaves what was asked of the
		// conversation another child runs now.
		it("keeps an end asked of one as a stale child of it is forsaken", async () => {
			held = [...held, entryIn(folder, b)];
			await children.backend.resume(entryIn(folder, a), true);
			await children.backend.resume(entryIn(folder, b), true);
			const stale = units.childOf(a);
			const newer = children.routes.routeOf(b);
			if (!newer) throw new Error("b's child holds no route");
			children.routes.hold(
				{ ...conversationIn(folder, a), state: "busy" },
				newer,
			);
			marked(ending("close"));
			// Onto the one another child runs, so it is forsaken and stopped.
			stale.say({
				type: "became",
				previousId: a,
				conversation: conversationIn(folder, b),
				entry: entryIn(folder, b),
			});
			await vi.waitFor(() => expect(units.children.size).toBe(1));

			children.routes.drop(a);
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the close is still asked").toEqual([]);
		});

		// F123, F2, F14: a stale child's ending leaves what was asked of the
		// child that runs its conversation now, and rests nothing of it.
		it("keeps an end asked of one as a stale child of it ends, resting nothing", async () => {
			held = [...held, entryIn(folder, b)];
			await children.backend.resume(entryIn(folder, a), true);
			await children.backend.resume(entryIn(folder, b), true);
			const stale = units.childOf(a);
			const newer = children.routes.routeOf(b);
			if (!newer) throw new Error("b's child holds no route");
			// The child in b's slot runs a now, as a newer child of it would.
			children.routes.hold(
				{ ...conversationIn(folder, a), state: "busy" },
				newer,
			);
			marked(ending("close"));
			await stale.exit();
			await vi.waitFor(() =>
				expect(
					said.some((line) => line.includes(`(${a}): its process ended`)),
					"the supervisor says its end",
				).toBe(true),
			);
			await decided();
			expect(rested, "the newer child runs it, so it isn't rested").toEqual([]);

			// A child of a that dies busy while the close still waits.
			children.routes.drop(a);
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			// F6, F15: a wake is asked only once systemd says how the unit ended.
			await decided();
			expect(woken, "the close is still asked").toEqual([]);
		});

		// F124: a release ends a conversation as a close does.
		it("leaves one resting whose child died just after it agreed to a release", async () => {
			await busy();
			marked(ending("release"))({
				v: 1,
				id: "release",
				ok: true,
				result: null,
			});
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the release it took").toEqual([]);
		});

		// F107, F109: a child the host can't reach may be dying as it is
		// asked, so the close holds as one asked, not as one never sent.
		it("leaves one resting whose child died as a close the host asked couldn't reach it", async () => {
			await busy();
			const route = children.routes.routeOf(a);
			if (!route) throw new Error("a holds no route");
			// Its socket gone, as a dying child's goes, while its watch runs on.
			await rm(route.socket);
			await expect(
				children.backend.ask(a, { v: 1, id: "c", op: "close", sessionId: a }),
			).rejects.toThrow();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the close may have been its end").toEqual([]);
		});

		// F114: the server passes an id as it was typed; the child says its own.
		it("leaves one resting whose child died as a close asked in capitals was", async () => {
			await busy();
			marked({
				v: 1,
				id: "close",
				op: "close",
				sessionId: a.toUpperCase(),
			});
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "the same conversation").toEqual([]);
		});

		// F104: the host tells a child's refusal of the host it names as one
		// not reached, but the child heard the close and turned it down.
		it("wakes one whose child refused its close as asked of another host and then died mid-turn", async () => {
			await busy();
			const refused = fromChild(
				Buffer.from(
					JSON.stringify({
						v: 1,
						id: "close",
						ok: false,
						error: { code: "stale_host", message: "another host" },
					}),
				),
				"close",
			);
			marked(ending("close"))(refused);
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "it turned the close down").toEqual([a]),
			);
		});

		it("leaves one resting whose child died after an answer to its close it couldn't read", async () => {
			await busy();
			const unread = fromChild(Buffer.from("not a reply"), "close");
			marked(ending("close"))(unread);
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();
			expect(woken, "it may have taken the close").toEqual([]);
		});

		it("takes every end's mark back with its child's ending", async () => {
			await busy();
			marked(ending("close"))({
				v: 1,
				id: "close",
				ok: true,
				result: null,
			});
			await units.childOf(a).end("parked");
			await vi.waitFor(() => expect(rested).toHaveLength(1));
			await decided();

			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "the next child's death is its own").toEqual([a]),
			);
		});

		it("notes nothing for a request that ends no turn", () => {
			expect(
				asking({ v: 1, id: "l", op: "list" }),
				"no conversation",
			).toBeUndefined();
			expect(
				asking({
					v: 1,
					id: "v",
					op: "attach",
					sessionId: a,
					rows: 20,
					columns: 80,
				}),
				"a window's attach",
			).toBeUndefined();
		});

		it("wakes one whose child refused its close and then died mid-turn", async () => {
			units.next = { refusesAsks: true };
			await busy();
			await expect(
				children.backend.ask(a, { v: 1, id: "c", op: "close", sessionId: a }),
				"refused by a child that lives on",
			).rejects.toThrow("refused");
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "its own death, not the close's").toEqual([a]),
			);
		});

		it("reports a wake that didn't land while the host runs on", async () => {
			const refusal = new Error("its slot won't free");
			waking = () => Promise.reject(refusal);
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() => expect(reported).toEqual([refusal]));
			expect(said).toContain(
				`${a}: its wake after its child failed mid-turn didn't land: its slot won't free, so it rests until it is asked for`,
			);
		});

		// F101: a wake that didn't land spent none of the spacing, so the next
		// death mid-turn is woken again.
		it("counts no wake that didn't land against its spacing", async () => {
			waking = () => Promise.reject(new Error("its slot won't free"));
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(reported).toHaveLength(1));

			waking = async () => undefined;
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(woken, "woken again within the spacing").toEqual([a, a]),
			);
		});

		it("rests one whose child fails mid-turn again while its last wake is still landing", async () => {
			let land = (): void => undefined;
			waking = () =>
				new Promise<void>((resolve) => {
					land = resolve;
				});
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(woken).toEqual([a]));

			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn as its last wake was still landing, so it rests until it is asked for`,
				),
			);
			expect(woken, "not woken a second time").toEqual([a]);
			land();
		});

		// F139 on #2330: a stopping host's refusal leaves the conversation for
		// its next start, which a park marker would have it decline.
		it("says a wake a stopping host refused, rather than reporting it, and leaves it to the next start", async () => {
			stopping = "the host is stopping";
			waking = () => Promise.reject(new Error("the host is stopping"));
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its wake after its child failed mid-turn didn't land, as the host is stopping (the host is stopping), so the host's next start takes it up`,
				),
			);
			expect(leftToStart, "its marker cleared for the next start").toEqual([a]);
			expect(reported).toEqual([]);
		});

		// F21 on #2423: the journal says why the host refuses wakes as it is.
		it("says a wake refused as the host's start failed, as the start's", async () => {
			stopping = "the host's start failed";
			waking = () => Promise.reject(new Error("its resume didn't start"));
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its wake after its child failed mid-turn didn't land, as the host's start failed (its resume didn't start), so the host's next start takes it up`,
				),
			);
			expect(leftToStart).toEqual([a]);
			expect(reported, "the start's own refusal").toEqual([]);
		});

		it("says why a wake a stopping host refused can't be left to the next start", async () => {
			stopping = "the host is stopping";
			leavingToStart = "its marker names another holder's wake, elsewhere";
			waking = () => Promise.reject(new Error("the host is stopping"));
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its wake after its child failed mid-turn didn't land, as the host is stopping (the host is stopping), and its marker names another holder's wake, elsewhere, so it rests until it is asked for`,
				),
			);
			expect(reported).toEqual([]);
		});

		// F1, F12 on #2423 and F7, F9 on #2499: a host that stops watching
		// as a child that failed mid-turn leaves, before systemd says how its
		// unit ended, can't tell a crash from a person's stop, so the turn
		// rests on its marker and the journal says why.
		it("rests one whose child failed mid-turn as the host stopped watching", async () => {
			let lingering = true;
			const gone = units.gone;
			units.gone = async (named) => !lingering && gone(named);
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(rested).toHaveLength(1));

			stopping = "the host is stopping";
			children.close();

			await vi.waitFor(() =>
				expect(
					said.filter((line) => line.startsWith(`${a}: its child failed`)),
				).toEqual([
					`${a}: its child failed mid-turn, but the host stopped watching its children before systemd said how its unit ended, so it rests until it is asked for, as a person's stop may have ended it`,
				]),
			);
			expect(leftToStart, "its marker kept, so it rests").toEqual([]);
			expect(rested, "rested once, as it left").toHaveLength(1);
			expect(woken, "a stopping host wakes nothing").toEqual([]);
			expect(reported).toEqual([]);
			lingering = false;
		});

		// F136 on #2330: a person's kill or stop of a turn gone wrong is an
		// emergency stop, which a wake must not undo. F3, F5, F13, F17 on
		// #2423: the host's own stop of one whose watch failed reads the same,
		// so the words name no one.
		it.each(["SIGKILL", "SIGTERM", "SIGINT", "SIGHUP"])(
			"leaves one resting whose child %s ended mid-turn, as a stop or a kill sends",
			async (signal) => {
				await busy();
				await units.childOf(a).exit({ result: "signal", signal });

				await vi.waitFor(() =>
					expect(said).toContain(
						`${a}: its child failed mid-turn, but systemd says ${signal} ended its unit (signal), as a stop or a kill sends, a person's or the host's own, so it rests until it is asked for`,
					),
				);
				expect(woken, "no crash, so not woken").toEqual([]);
			},
		);

		it("leaves one resting whose unit's stop timed out", async () => {
			await busy();
			await units.childOf(a).exit({ result: "timeout", signal: "SIGKILL" });

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn, but systemd says its unit's stop timed out, as a stop that had to kill it does, so it rests until it is asked for`,
				),
			);
			expect(woken).toEqual([]);
		});

		it("leaves one resting whose unit's ending systemd won't say", async () => {
			units.endingUnsaid = true;
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn, but systemd didn't say how its unit ended, so it rests until it is asked for`,
				),
			);
			expect(woken, "fails closed").toEqual([]);
		});

		// F9, F16, F18 on #2423: every crash signal, a core dump only by one
		// of them.
		it.each<[UnitEnding, string]>([
			...[
				"SIGSEGV",
				"SIGABRT",
				"SIGBUS",
				"SIGILL",
				"SIGFPE",
				"SIGTRAP",
				"SIGSYS",
			].map((signal): [UnitEnding, string] => [
				{ result: "signal", signal },
				signal,
			]),
			[{ result: "oom-kill" }, "oom-kill"],
			[{ result: "oom-kill", signal: "SIGKILL" }, "oom-kill by SIGKILL"],
			[{ result: "exit-code" }, "exit-code"],
			[{ result: "core-dump", signal: "SIGSEGV" }, "core-dump by SIGSEGV"],
			[{ result: "core-dump", signal: "SIGABRT" }, "core-dump by SIGABRT"],
		])("wakes one whose unit ended as a crash, %o", async (how, crash) => {
			await busy();
			await units.childOf(a).exit(how);

			await vi.waitFor(() => expect(woken).toEqual([a]));
			expect(said).toContain(
				`${a}: its child failed mid-turn (${crash}), so it is woken to carry the turn on`,
			);
		});

		// F9, F16 on #2423: the borderline endings no crash reads as. F15,
		// F17 on #2499: a SIGKILL rests whatever OOM kills its unit counted,
		// since a person's `kill -9` after a tool's OOM kill reads the same.
		it.each<[UnitEnding, string]>([
			[
				{ result: "core-dump", signal: "SIGQUIT" },
				"its unit ended core-dump by SIGQUIT, which isn't read as a crash",
			],
			[
				{ result: "signal", signal: "SIGQUIT" },
				"its unit ended signal by SIGQUIT, which isn't read as a crash",
			],
			[
				{ result: "watchdog", signal: "SIGABRT" },
				"its unit ended watchdog by SIGABRT, which isn't read as a crash",
			],
			[
				{ result: "resources" },
				"its unit ended resources, which isn't read as a crash",
			],
			[
				{ result: "protocol" },
				"its unit ended protocol, which isn't read as a crash",
			],
			[
				{ result: "start-limit-hit" },
				"its unit ended start-limit-hit, which isn't read as a crash",
			],
			[
				{ result: "success", signal: "SIGTERM" },
				"SIGTERM ended its unit (success), as a stop or a kill sends, a person's or the host's own",
			],
			[
				{ result: "signal", signal: "SIGKILL", oomKills: 0 },
				"SIGKILL ended its unit (signal), as a stop or a kill sends, a person's or the host's own",
			],
			[
				{ result: "signal", signal: "SIGKILL", oomKills: 1 },
				"SIGKILL ended its unit (signal, with an OOM kill in its unit), as a stop or a kill sends, a person's or the host's own",
			],
			[
				{ result: "signal", signal: "SIGKILL", oomKills: 2 },
				"SIGKILL ended its unit (signal, with 2 OOM kills in its unit), as a stop or a kill sends, a person's or the host's own",
			],
		])(
			"leaves one resting whose unit ended %o, which is no crash",
			async (how, why) => {
				await busy();
				await units.childOf(a).exit(how);

				await vi.waitFor(() =>
					expect(said).toContain(
						`${a}: its child failed mid-turn, but systemd says ${why}, so it rests until it is asked for`,
					),
				);
				expect(woken).toEqual([]);
			},
		);

		it("spends none of the spacing on one a person's kill ended", async () => {
			await busy();
			await units.childOf(a).exit({ result: "signal", signal: "SIGKILL" });
			await vi.waitFor(() =>
				expect(said.some((line) => line.includes("SIGKILL ended"))).toBe(true),
			);

			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "the crash after it is woken").toEqual([a]),
			);
		});

		// F141 on #2330: a wake that resolved having started nothing carried
		// no turn on, so it is neither said as one nor counted.
		it("counts no wake that started nothing, and says so", async () => {
			hostRunning = false;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its wake after its child failed mid-turn started nothing, as the roster no longer holds it or an end was asked since`,
				),
			);
			expect(
				said.some((line) => line.includes("woken to carry the turn on")),
				"never said as woken",
			).toBe(false);

			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "woken again within the spacing").toEqual([a, a]),
			);
		});

		// F11 on #2423: a wake a child carries on is read from the routes,
		// with the host itself running nothing.
		it("counts a wake that started a child, as its routes say", async () => {
			hostRunning = false;
			waking = () =>
				children.backend.resume(entryIn(folder, a), true).then(() => undefined);
			await busy();
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(said).toContain(
					`${a}: its child failed mid-turn (SIGSEGV), so it is woken to carry the turn on`,
				),
			);
			expect(
				said.some((line) => line.includes("started nothing")),
				"a child runs it",
			).toBe(false);
		});

		it("wakes nothing the roster no longer holds", async () => {
			await busy();
			held = [];
			await units.childOf(a).exit();

			await vi.waitFor(() =>
				expect(children.backend.running(a), "its child gone").toBeUndefined(),
			);
			await children.backend.left(a);
			expect(rested, "nothing held to rest").toEqual([]);
			expect(woken, "closed or released, so nothing wakes").toEqual([]);
		});

		// F132, F140 on #2330: every step after the ending is caught, so
		// none escapes, and the conversation never stays landing.
		it("reports a wake that throws as it is asked, and leaves it landing no longer", async () => {
			const thrown = new Error("no wake today");
			waking = () => {
				throw thrown;
			};
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(reported).toEqual([thrown]));

			waking = async () => undefined;
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "the next death wakes it").toEqual([a, a]),
			);
		});

		it("reports a stopping host's question that throws, and leaves it landing no longer", async () => {
			const thrown = new Error("the stop can't say");
			children.close();
			children = hostChildren({
				key,
				folder,
				units,
				policy,
				roster: roster(),
				restsParked: () => true,
				report: (error) => reported.push(error),
				say: (line) => said.push(line),
				wake(sessionId) {
					woken.push(sessionId);
					return woken.length === 1
						? Promise.reject(new Error("refused"))
						: Promise.resolve();
				},
				hostRuns: () => true,
				stopping: () => {
					throw thrown;
				},
				now: () => clock,
				timings: {
					listensWithinMs: 5_000,
					answersWithinMs: 500,
					exitsWithinMs: 500,
				},
			});
			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() => expect(reported).toEqual([thrown]));

			await busy();
			await units.childOf(a).exit();
			await vi.waitFor(() =>
				expect(woken, "the next death wakes it").toEqual([a, a]),
			);
		});
	});

	// F167: a bounded resume, as a start's, that gives its child up before
	// its first answer ends no watch, so no ending rests it; left unrested,
	// a message written to its wake file would wake nothing until a window
	// asked for it. restsParked would decline one that never parked, so it
	// rests as given up, which writes the marker a park would.
	it("rests one whose bounded resume gave its child up as given up, since it is still held", async () => {
		units.next = { silent: true };

		await expect(
			children.backend.resume(entryIn(folder, a), false, true),
		).rejects.toThrow("as children.json says");

		expect(
			held.map(({ sessionId }) => sessionId),
			"still held",
		).toEqual([a]);
		await vi.waitFor(() =>
			expect(
				givenUp.map(({ sessionId }) => sessionId),
				"its wake watched again",
			).toEqual([a]),
		);
		expect(rested, "not asked whether it parked").toEqual([]);
		expect(
			said.filter((line) => line.includes("nothing watches its wake")),
			"rested, so nothing is said",
		).toEqual([]);
	});

	// F28, F31: one the engine can't rest is said, with the engine's why.
	it("says one given up that the engine can't rest, and why", async () => {
		units.next = { silent: true };
		givingUp = "this host runs it now";

		await expect(
			children.backend.resume(entryIn(folder, a), false, true),
		).rejects.toThrow("as children.json says");

		await vi.waitFor(() =>
			expect(said).toContain(
				`${a}: its child was given up, and nothing watches its wake until it is asked for, as this host runs it now`,
			),
		);
	});

	// F36: the one fallback, for an engine with no rest for one given up.
	it("says one given up that an engine with no rest for it can't rest", async () => {
		children.close();
		children = hosting(false);
		units.next = { silent: true };

		await expect(
			children.backend.resume(entryIn(folder, a), false, true),
		).rejects.toThrow("as children.json says");

		await vi.waitFor(() =>
			expect(said).toContain(
				`${a}: its child was given up, and nothing watches its wake until it is asked for, as this engine rests none given up`,
			),
		);
	});

	// F26: a window's attach may wake one nothing watches, so a wake's
	// give-up is said too; the engine keeps a watch that stands (F23).
	it("rests one whose wake gave its child up as given up", async () => {
		units.next = { silent: true };

		await expect(
			children.backend.resume(entryIn(folder, a), true),
		).rejects.toThrow("as children.json says");
		await vi.waitFor(() =>
			expect(units.stopped, "its child stopped").toHaveLength(1),
		);

		await vi.waitFor(() =>
			expect(
				givenUp.map(({ sessionId }) => sessionId),
				"rested as given up",
			).toEqual([a]),
		);
		expect(rested, "not asked whether it parked").toEqual([]);
		expect(
			held.map(({ sessionId }) => sessionId),
			"still held",
		).toEqual([a]);
	}, 15_000);

	it("rests nothing as given up for a resume its child takes, nor for one whose child ended", async () => {
		await children.backend.resume(entryIn(folder, a), false);
		expect(givenUp, "an ordinary resume writes no marker").toEqual([]);
		await units.childOf(a).end("parked");
		await vi.waitFor(() =>
			expect(rested.map(({ sessionId }) => sessionId)).toEqual([a]),
		);
		expect(givenUp, "a park writes its own marker").toEqual([]);
	});

	it("lets a child start still waiting go at once as it closes", async () => {
		const resuming = children.backend.resume(held[0] as RosterEntry, false);
		await vi.waitFor(() => expect(units.started).toHaveLength(1));
		children.close();

		await expect(resuming).rejects.toThrow();
		expect(rested, "left to the next host, not rested").toEqual([]);
		expect(givenUp, "nor rested as given up").toEqual([]);
		const [unit] = units.started;
		expect(
			units.children.get(unit as string),
			"failed before its child listened",
		).toBeUndefined();
		expect(units.stopped, "its child is left to run").toEqual([]);
		// It listens later, for the next host; end it before the folder goes.
		await vi.waitFor(() =>
			expect(units.children.get(unit as string)).toBeDefined(),
		);
		await units.children.get(unit as string)?.exit();
	});

	it("says the policy moved one whose child didn't start", async () => {
		units.next = { diesBeforeListening: true };

		await expect(
			children.backend.resume(held[0] as RosterEntry, false),
		).rejects.toThrow("as children.json says");
	});

	it("says once the child that ran one has gone, and not while its unit runs on", async () => {
		await children.backend.resume(held[0] as RosterEntry, false);
		const [unit] = units.started;
		// Its socket closes, but systemd says its unit still runs.
		let lingering = true;
		const gone = units.gone;
		units.gone = async (named) => !lingering && gone(named);
		await units.childOf(a).exit();
		await vi.waitFor(() => expect(rested).toHaveLength(1));

		await expect(children.backend.left(a)).rejects.toThrow(
			`${a} still runs in ${unit}`,
		);

		expect(units.forgotten, "its slot still held").not.toContain(unit);

		lingering = false;
		await children.backend.left(a);
		expect(units.forgotten, "freed by left").toContain(unit);
	});

	it("says one whose child failed before its first answer has left only once its unit has gone", async () => {
		units.next = { silent: true };
		let lingering = true;
		const gone = units.gone;
		units.gone = async (named) => !lingering && gone(named);

		await expect(
			children.backend.resume(held[0] as RosterEntry, false),
		).rejects.toThrow();
		const [unit] = units.started;

		await expect(children.backend.left(a)).rejects.toThrow(
			`${a} still runs in ${unit}`,
		);

		lingering = false;
		await children.backend.left(a);
		expect(units.forgotten, "its slot let go").toContain(unit);
	}, 15_000);

	it("tells on what a child's conversation became, once the roster holds it", async () => {
		await children.backend.resume(held[0] as RosterEntry, false);

		units.childOf(a).say({
			type: "became",
			previousId: a,
			conversation: conversationIn(folder, b),
			entry: entryIn(folder, b),
		});

		await vi.waitFor(() => expect(told).toEqual([[a, b]]));
		expect(
			held.map(({ sessionId }) => sessionId),
			"held in its place",
		).toEqual([b]);
	});

	// 23 November (ff6ecdd4): the backend's census can use up a begin's
	// time, which runs from when the host took the request.
	it("counts a begin's time from when the backend took it", async () => {
		const reply = await children.backend.begin(
			{ v: 1, id: "open-1", op: "open", cwd: folder, attended: false },
			Date.now() - 200_000,
		);

		expect(reply).toMatchObject({ ok: false, error: { code: BEGIN_TOO_LATE } });
		expect(units.started, "no child started").toEqual([]);
	});

	it("refuses to ask a child of one no child runs", async () => {
		await expect(
			children.backend.ask(a, { v: 1, id: "x", op: "abort", sessionId: a }),
		).rejects.toThrow("not hosted");
	});

	it("rests none that closed, which no longer is held", async () => {
		await children.backend.resume(held[0] as RosterEntry, false);
		await units.childOf(a).end("closed");
		await vi.waitFor(() => expect(held, "no longer held").toEqual([]));
		expect(rested, "nothing rested").toEqual([]);
	});

	// 23 November: two children ended parked that restsParked declined,
	// and nothing watched a hub's wake for 19 minutes.
	it("rests one whose park the engine won't take as given up, so its wake is watched", async () => {
		resting = false;
		await children.backend.resume(held[0] as RosterEntry, false);
		await units.childOf(a).end("parked");
		await vi.waitFor(() =>
			expect(
				givenUp.map(({ sessionId }) => sessionId),
				"rested as given up",
			).toEqual([a]),
		);
		expect(
			said.filter((line) => line.includes("nothing watches its wake")),
			"rested, so nothing is said",
		).toEqual([]);
	});

	it("says so, and why, when nothing can watch a parked one's wake", async () => {
		resting = false;
		givingUp = "its marker names another holder's wake, /elsewhere/wake";
		await children.backend.resume(held[0] as RosterEntry, false);
		await units.childOf(a).end("parked");
		await vi.waitFor(() =>
			expect(said).toContain(
				`${a}: its child ended parked, and nothing watches its wake until it is asked for, as its marker names another holder's wake, /elsewhere/wake`,
			),
		);
	});

	it("leaves each child running as it closes, and stops reading the policy", async () => {
		await children.backend.resume(held[0] as RosterEntry, false);
		children.close();
		// A turn of the loop, so a stop the close set off would have begun.
		await new Promise((turned) => setImmediate(turned));
		expect(policy.close, "the policy is no longer read").toHaveBeenCalled();
		expect(units.stopped, "no child is stopped").toEqual([]);
		expect(units.childOf(a), "the child still runs").toBeDefined();
	});
});
