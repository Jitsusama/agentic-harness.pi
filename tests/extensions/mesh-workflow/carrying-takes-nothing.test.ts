/**
 * A session being carried takes nothing here: from the time its carry
 * ends its run it is marked as a start turned away is, so a prompt or a
 * run begun on it writes nothing into a log the session is leaving, and
 * a carry that fails puts back what the session was marked with before.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carriedAwayWorkflow } from "../../../extensions/carried-away-workflow/index.ts";
import {
	type CarriedContext,
	carryThisSession,
	markCarriedStill,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { createOrderedCarrying } from "../../../extensions/mesh-workflow/ordered-carry.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	CARRY_HOLDS_MOST_MS,
	type CarryHold,
	closeLanded,
	holdForCarry,
} from "../../../lib/internal/carry/under-way.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import {
	letIn,
	staysOpen,
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";

const QUEST = "QEST-20261208-TAKES0";
const IDS = [
	"s-leaving",
	"s-stuck",
	"s-questless",
	"s-twice",
	"s-untaken",
	"s-again",
	"s-hung",
	"s-typed",
	"s-ordered",
	"s-reopened",
];

/** What a session is turned away with while its carry to penelope is under way. */
const LEAVING =
	"This session is being carried to penelope, so it takes nothing here until that ends, a quarter hour at most: what it took now would stay in a log it is leaving.";

/** What a session was turned away with at one look, and whether as staying open. */
interface Seen {
	readonly line: string | undefined;
	readonly open: boolean;
}

const made: string[] = [];
/** Holds a test took itself, let go after it. */
const held: CarryHold[] = [];
afterEach(() => {
	for (const hold of held.splice(0)) hold.release();
	for (const id of IDS) {
		closeLanded(id);
		letIn(id);
	}
	removeAll(made);
});

/**
 * A session as carrying reads it, idle once `busyFor` looks have
 * passed; `seen` takes what it was turned away with at each look.
 */
function session(id: string, busyFor: number, seen: Seen[]) {
	const home = folder(made, "home");
	const file = join(folder(made, "sessions"), `2026-12-08_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	let looks = 0;
	const ctx: CarriedContext = {
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => file,
			getSessionName: () => "Carry me",
			getCwd: () => home,
		} as unknown as CarriedContext["sessionManager"],
		isIdle: () => {
			seen.push({ line: turnedAway(id), open: staysOpen(id) });
			return looks++ >= busyFor;
		},
		hasUI: false,
		ui: {} as CarriedContext["ui"],
	};
	return { ctx, home };
}

/** Whether a prompt typed into `ctx`'s session is taken, as the start that turns sessions away answers it. */
function takesPrompt(ctx: CarriedContext): boolean {
	const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
	carriedAwayWorkflow()({
		on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) =>
			handlers.set(name, handler),
	} as never);
	const answer = handlers.get("input")?.(
		{ text: "hello", source: "interactive" },
		ctx,
	);
	return answer === undefined;
}

/** The quest workflow's record of `id` working on the quest. */
function loaded(id: string): void {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		join(sessionRegistryDir(), `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/home/joel",
			quest: QUEST,
			openedAt: "2026-12-08T07:00:00.000Z",
		}),
	);
}

// A host frees a conversation's marks as it closes, a person's Close
// goes through a carry, and the host may open the conversation again
// before the carry its close left running has ended.
describe("a session opened again part-way through its carry", () => {
	it("is marked anew as being carried, for as long as a carry holds it", () => {
		const hold = holdForCarry("s-reopened", "penelope");
		held.push(hold);

		markCarriedStill("s-reopened");

		expect(turnedAway("s-reopened")).toBe(LEAVING);
		expect(staysOpen("s-reopened"), "whoever prompts it is told").toBe(true);

		hold.release();

		expect(turnedAway("s-reopened"), "once the carry let go").toBeUndefined();
	});

	it("is left unmarked where no carry holds it", () => {
		markCarriedStill("s-reopened");

		expect(turnedAway("s-reopened")).toBeUndefined();
	});

	it("keeps what it is marked with already", () => {
		held.push(holdForCarry("s-reopened", "penelope"));
		turnAway("s-reopened", "It runs on laptop.");

		markCarriedStill("s-reopened");

		expect(turnedAway("s-reopened")).toBe("It runs on laptop.");
	});
});

describe("a session being carried", () => {
	it("takes nothing here from the time its run is ending, and nothing once it has carried", async () => {
		const seen: Seen[] = [];
		const { ctx, home } = session("s-leaving", 2, seen);
		loaded("s-leaving");

		await carryThisSession(ctx, "penelope", { home });

		expect(seen.length, "looks while its run wound down").toBeGreaterThan(0);
		for (const { line, open } of seen) {
			expect(line, "what a prompt was answered meanwhile").toBe(LEAVING);
			expect(open, "whoever prompted it meanwhile was told").toBe(true);
		}
		expect(turnedAway("s-leaving")).toBe(
			"This session was carried to penelope and is closing here, so it takes nothing here: what it took now would stay in a log it has left. `mycelium sessions` says where each session runs.",
		);
		expect(staysOpen("s-leaving"), "whoever prompts it is told").toBe(true);
	});

	it("takes prompts again where its run never wound down", async () => {
		const seen: Seen[] = [];
		const { ctx, home } = session("s-stuck", Number.POSITIVE_INFINITY, seen);
		loaded("s-stuck");

		await expect(
			carryThisSession(ctx, "penelope", { home, windDownMs: 1 }),
		).rejects.toThrow();

		expect(seen[0]?.line, "it took nothing while it waited").toBe(LEAVING);
		expect(turnedAway("s-stuck")).toBeUndefined();
	});

	it("takes prompts again where it has no quest to carry into", async () => {
		const seen: Seen[] = [];
		const { ctx, home } = session("s-questless", 0, seen);

		await expect(carryThisSession(ctx, "penelope", { home })).rejects.toThrow(
			/no quest is loaded/,
		);

		expect(seen[0]?.line, "it took nothing while it waited").toBe(LEAVING);
		expect(turnedAway("s-questless")).toBeUndefined();
	});

	// Whoever took the hold for it may keep it a while yet, as an order
	// does until it has told the session to carry on.
	it("takes prompts again as soon as its carry fails, though its hold is kept", async () => {
		const { ctx, home } = session("s-questless", 0, []);
		const hold = holdForCarry("s-questless", "penelope");
		held.push(hold);

		await expect(
			carryThisSession(ctx, "penelope", { home, hold }),
		).rejects.toThrow(/no quest is loaded/);

		expect(hold.holds(), "its hold is kept by whoever took it").toBe(true);
		expect(turnedAway("s-questless")).toBeUndefined();
	});

	// The start that turns sessions away answers a prompt by the same
	// mark, so what the carry marks is what a typed prompt meets.
	it("has a typed prompt come to nothing while it is carried and once it has", async () => {
		const { ctx, home } = session("s-typed", 1, []);
		loaded("s-typed");
		const before = takesPrompt(ctx);
		const during: boolean[] = [];
		const looking: CarriedContext = {
			...ctx,
			isIdle: () => {
				during.push(takesPrompt(ctx));
				return ctx.isIdle();
			},
		};

		await carryThisSession(looking, "penelope", { home });

		expect(before, "before its carry").toBe(true);
		expect(during, "at each look while its run wound down").toEqual([
			false,
			false,
		]);
		expect(takesPrompt(ctx), "once it has carried").toBe(false);
	});

	// A hold lapses at its time so a hung carry never strands a session
	// that hasn't left; what it marked lapses with it.
	it("takes prompts again once its carry outlasts its hold, until it has carried", async () => {
		let now = 0;
		const hold = holdForCarry("s-hung", "penelope", { now: () => now });
		held.push(hold);
		const seen: Seen[] = [];
		const { ctx, home } = session("s-hung", 2, seen);
		loaded("s-hung");
		const hanging: CarriedContext = {
			...ctx,
			isIdle: () => {
				const idle = ctx.isIdle();
				now += CARRY_HOLDS_MOST_MS;
				return idle;
			},
		};

		await carryThisSession(hanging, "penelope", { home, hold });

		expect(seen.map((one) => one.line)).toEqual([
			LEAVING,
			undefined,
			undefined,
		]);
		expect(turnedAway("s-hung"), "once it has carried").toMatch(
			/was carried to penelope/,
		);
	});

	// An order that ended a run to go, then couldn't, tells the session
	// to carry on, which it must take.
	it("takes what its ordered carry tells it once that couldn't go", async () => {
		const { ctx, home } = session("s-ordered", 0, []);
		let hold: CarryHold | undefined;
		const toldAs: Array<string | undefined> = [];
		const ordering = createOrderedCarrying({
			session: () => "s-ordered",
			idle: () => true,
			abort: () => undefined,
			holds: async () => undefined,
			hold: (to) => {
				hold = holdForCarry("s-ordered", to);
				return hold;
			},
			carry: async (ordered) => {
				// A run that started as it went, which the order ends.
				ordering.started();
				await carryThisSession(ctx, ordered, {
					home,
					...(hold ? { hold } : {}),
				});
			},
			refuse: async () => undefined,
			tell: () => undefined,
			close: () => undefined,
			carryOn: () => toldAs.push(turnedAway("s-ordered")),
		});

		await ordering.order({ to: "penelope", why: "a test", by: "WCJQSG" });

		expect(toldAs, "what a prompt met as it was told to carry on").toEqual([
			undefined,
		]);
	});

	// Looked at before its run is touched, so a carry that can't go ends
	// nothing and marks nothing.
	it("is never marked where the room it would go to takes no tree it holds", async () => {
		const room = "v2s-gcp-provider-lane-1";
		const seen: Seen[] = [];
		const { ctx, home } = session("s-untaken", 0, seen);
		const tree = join(home, "src", "app");
		mkdirSync(tree, { recursive: true });
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "app-untaken", shareable: false },
			path: tree,
			providerId: "git",
			sessions: ["s-untaken"],
		});
		loaded("s-untaken");

		await expect(
			carryThisSession(ctx, room, { home, trees: join(home, "trees") }),
		).rejects.toThrow(`which ${room} doesn't take.`);

		expect(seen, "its run was never waited on").toEqual([]);
		expect(turnedAway("s-untaken")).toBeUndefined();
	});

	// The first carry's done file is written, so the session is leaving
	// whatever a second one is told.
	it("still takes nothing once a second carry of it is refused", async () => {
		const { ctx, home } = session("s-twice", 0, []);
		loaded("s-twice");
		await carryThisSession(ctx, "penelope", { home });

		await expect(carryThisSession(ctx, "laptop", { home })).rejects.toThrow(
			/already under way/,
		);

		expect(turnedAway("s-twice")).toMatch(/was carried to penelope/);
	});

	// Its close never landed and its hold lapsed, so a second carry may
	// go: one that fails leaves a session whose done file is written.
	it("still takes nothing once a later carry of it fails", async () => {
		const { ctx, home } = session("s-again", 0, []);
		loaded("s-again");
		await carryThisSession(ctx, "penelope", { home, timing: { mostMs: 0 } });
		rmSync(join(sessionRegistryDir(), "s-again.json"));

		await expect(carryThisSession(ctx, "laptop", { home })).rejects.toThrow(
			/no quest is loaded/,
		);

		expect(turnedAway("s-again")).toMatch(/was carried to penelope/);
		expect(staysOpen("s-again"), "whoever prompts it is told").toBe(true);
	});
});
