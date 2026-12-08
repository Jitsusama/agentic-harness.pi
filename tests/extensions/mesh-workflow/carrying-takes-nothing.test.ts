/**
 * A session being carried takes nothing here: from the time its carry
 * ends its run it is marked as a start turned away is, so a prompt or a
 * run begun on it writes nothing into a log the session is leaving, and
 * a carry that fails takes the mark back.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type CarriedContext,
	carryThisSession,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import {
	letIn,
	staysOpen,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";

const QUEST = "QEST-20261208-TAKES0";
const IDS = ["s-leaving", "s-stuck", "s-questless", "s-twice", "s-untaken"];

/** What a session was turned away with at one look, and whether as staying open. */
interface Seen {
	readonly line: string | undefined;
	readonly open: boolean;
}

const made: string[] = [];
afterEach(() => {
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

describe("a session being carried", () => {
	it("takes nothing here from the time its run is ending, and nothing once it has carried", async () => {
		const seen: Seen[] = [];
		const { ctx, home } = session("s-leaving", 2, seen);
		loaded("s-leaving");

		await carryThisSession(ctx, "penelope", { home });

		expect(seen.length, "looks while its run wound down").toBeGreaterThan(0);
		for (const { line, open } of seen) {
			expect(line, "what a prompt was answered meanwhile").toBe(
				"This session is being carried to penelope, so it takes nothing here until that ends: what it took now would stay in a log it is leaving.",
			);
			expect(open, "whoever prompted it meanwhile was told").toBe(true);
		}
		expect(turnedAway("s-leaving")).toBe(
			"This session was carried to penelope and is closing here, so it takes nothing here: what it took now would stay in a log it has left. `mycelium sessions` says where each session runs.",
		);
		expect(staysOpen("s-leaving"), "whoever prompts it is told").toBe(true);
	});

	it("takes prompts again where its run never wound down", async () => {
		const { ctx, home } = session("s-stuck", Number.POSITIVE_INFINITY, []);
		loaded("s-stuck");

		await expect(
			carryThisSession(ctx, "penelope", { home, windDownMs: 1 }),
		).rejects.toThrow();

		expect(turnedAway("s-stuck")).toBeUndefined();
	});

	it("takes prompts again where it has no quest to carry into", async () => {
		const { ctx, home } = session("s-questless", 0, []);

		await expect(carryThisSession(ctx, "penelope", { home })).rejects.toThrow(
			/no quest is loaded/,
		);

		expect(turnedAway("s-questless")).toBeUndefined();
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
});
