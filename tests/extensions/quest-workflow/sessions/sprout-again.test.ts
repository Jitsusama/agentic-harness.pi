/**
 * A start made again on a sprouted session's own conversation reads
 * its seed for one thing, whose ask it was: the seed it is handed, or
 * the one its log kept. Only a fresh session does a sprout's work.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	pendingWords,
	resolveStartup,
} from "../../../../extensions/quest-workflow/lifecycle.ts";
import {
	hushReplayedSprout,
	startSprouted,
} from "../../../../extensions/quest-workflow/sessions/sprout-start.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import {
	create,
	load,
} from "../../../../extensions/quest-workflow/verbs/lifecycle.ts";
import {
	clearDiscoveryCache,
	discoverQuests,
} from "../../../../lib/internal/quest/discovery/discovery.ts";
import { KEPT_SEED } from "../../../../lib/internal/quest/sessions/kept-seed.ts";
import {
	clearRefTypes,
	registerBuiltinRefTypes,
} from "../../../../lib/refs/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard } from "../_helpers.ts";

const SEED = "QUEST_WORKFLOW_SPROUT";
const PROSE = "QUEST_WORKFLOW_FIRST_TEXT";
const RAW = JSON.stringify({ v: 1, words: "tea", id: "S20", from: "TERN02" });
const SESSION = "sess-seat";
const BEGUN = { type: "message" };

let tmpRoot: string;
let savedHome: string | undefined;
const envGuard = createEnvGuard();

beforeEach(() => {
	vi.spyOn(process.stderr, "write").mockImplementation(() => true);
	registerBuiltinRefTypes();
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "sprout-again-"));
	savedHome = process.env.HOME;
	process.env.HOME = tmpRoot;
});
afterEach(() => {
	if (savedHome !== undefined) process.env.HOME = savedHome;
	else delete process.env.HOME;
	delete process.env[SEED];
	delete process.env[PROSE];
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
	clearRefTypes();
	vi.restoreAllMocks();
});

/** A log entry keeping `seed` as `session` wrote it. */
function kept(seed: string, session = SESSION) {
	return { type: "custom", customType: KEPT_SEED, data: { session, seed } };
}

/** The seat's context, its log holding `entries`. */
function ctxOf(entries: readonly unknown[] = []) {
	return {
		cwd: tmpRoot,
		sessionManager: {
			getSessionId: () => SESSION,
			isPersisted: () => true,
			getEntries: () => entries,
		},
	} as unknown as Parameters<typeof resolveStartup>[2];
}

/** The quests on disk. */
function questIds(): string[] {
	return [...discoverQuests(join(tmpRoot, "quests")).index.quests.keys()];
}

/** Rewrite quest `id`'s README by `change`, as another hand's write reads. */
function rewrite(id: string, change: (text: string) => string): void {
	const entry = discoverQuests(join(tmpRoot, "quests")).index.quests.get(id);
	if (!entry) throw new Error(`no quest ${id} to rewrite`);
	const readme = join(entry.dir, "README.md");
	writeFileSync(readme, change(readFileSync(readme, "utf8")));
	clearDiscoveryCache();
}

/** Take the seat off quest `id`, as a session that left it reads. */
function leave(id: string): void {
	rewrite(id, (text) =>
		text.replace(/^ {4}status: active$/mu, "    status: detached"),
	);
}

/** Mark quest `id` concluded, as an ended quest reads. */
function seal(id: string): void {
	rewrite(id, (text) => text.replace(/^status: .*$/mu, "status: concluded"));
}

/** What a start came to. */
interface Started {
	/** What the start resolved its quest from. */
	readonly source: string;
	/** The quest the start left loaded. */
	readonly quest: string | null;
	/** Each seed the node was asked of, off the start's path. */
	readonly asked: string[];
	/** Each entry the start wrote to its log. */
	readonly written: unknown[][];
	/** The first words the start left to be said. */
	readonly words: string | undefined;
}

/**
 * A start, as the session's wiring runs it: handed `handed` as its
 * seed, on a log holding `entries`. A sprout's start does its quest
 * work; every other is hushed.
 */
async function start(
	handed: string | undefined,
	entries: readonly unknown[] = [],
): Promise<Started> {
	if (handed !== undefined) {
		process.env[SEED] = handed;
		process.env[PROSE] = "the node's prose";
	}
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const pi = fakePi();
	const ctx = ctxOf(entries);
	const source = resolveStartup(state, pi, ctx).source;
	const asked: string[] = [];
	if (source === "sprout") {
		await startSprouted(state, pi, ctx, {
			create: (params) => create(state, pi, ctx, { ...params, url: undefined }),
			load: (id) => load(state, pi, ctx, { action: "load", id }),
			run: async () => ({ code: 0, stdout: "", stderr: "" }),
		});
	} else {
		hushReplayedSprout(
			state,
			ctx,
			async (_ctx, seed) => {
				asked.push(seed);
			},
			pi.appendEntry,
		);
	}
	return {
		source,
		quest: state.questId,
		asked,
		written: pi.recorded.entries.map((one) => [one.customType, one.data]),
		words: pendingWords(ctx).hints?.firstWords,
	};
}

/** The seed kept, as the log's entry of it reads. */
const keeps = (seed: string) => [KEPT_SEED, { session: SESSION, seed }];

/** Only the entries that keep a seed. */
const seeds = (written: unknown[][]) =>
	written.filter(([type]) => type === KEPT_SEED);

describe("a fresh session handed a sprout's seed", () => {
	it("makes its quest and keeps its seed in its log, once", async () => {
		const first = await start(RAW);

		expect(first.source).toBe("sprout");
		expect(first.quest).toBe(questIds()[0]);
		expect(seeds(first.written)).toEqual([keeps(RAW)]);
	});
});

describe("a start made again on a sprouted session's conversation", () => {
	it("restores its quest, says nothing and asks of its seed", async () => {
		const first = await start(RAW);

		const again = await start(RAW, [BEGUN]);

		expect(again.source).toBe("record");
		expect(again.quest).toBe(first.quest);
		expect(again.words).toBe("");
		expect(again.asked).toEqual([RAW]);
	});

	it("takes up no quest the session left, and still asks of its seed", async () => {
		const first = await start(RAW);
		leave(first.quest ?? "");

		const again = await start(RAW, [BEGUN]);

		expect(again.source, "a sprout's work is a fresh session's").not.toBe(
			"sprout",
		);
		expect(again.quest, "the quest it left stays left").toBeNull();
		expect(again.words, "the node's prose is said once").toBe("");
		expect(again.asked).toEqual([RAW]);
	});

	it("makes no second quest where its seed names no sprout", async () => {
		const nameless = JSON.stringify({ v: 1, words: "tea" });
		const first = await start(nameless);
		leave(first.quest ?? "");

		const again = await start(nameless, [BEGUN]);

		expect(questIds()).toEqual([first.quest]);
		expect(again.words).toBe("");
		expect(again.asked).toEqual([nameless]);
	});

	it("is told its quest has ended, as before, and asks of nothing", async () => {
		const first = await start(RAW);
		seal(first.quest ?? "");
		leave(first.quest ?? "");

		const again = await start(RAW, [BEGUN]);

		expect(again.quest).toBeNull();
		expect(again.words).toContain("which has since ended");
		expect(again.asked).toEqual([]);
		expect(questIds()).toEqual([first.quest]);
	});
});

describe("the seed a sprouted session keeps in its log", () => {
	it("is written by a start made again that is handed one its log lacks", async () => {
		await start(RAW);

		const again = await start(RAW, [BEGUN]);

		expect(seeds(again.written)).toEqual([keeps(RAW)]);
	});

	it("is not written again where the log keeps the same", async () => {
		await start(RAW);

		const again = await start(RAW, [kept(RAW), BEGUN]);

		expect(seeds(again.written)).toEqual([]);
		expect(again.asked).toEqual([RAW]);
	});

	it("is what a start handed none asks of, its own first words left as they are", async () => {
		await start(RAW);
		process.env[PROSE] = "words a spawn left";

		const again = await start(undefined, [kept(RAW), BEGUN]);

		expect(again.asked).toEqual([RAW]);
		expect(seeds(again.written)).toEqual([]);
		expect(again.words).toBe("words a spawn left");
	});

	it("is asked of, and nothing else, where the start restores no quest", async () => {
		const fresh = await start(undefined, [kept(RAW)]);
		const begun = await start(undefined, [kept(RAW), BEGUN]);

		expect([fresh.source, begun.source]).toEqual(["none", "none"]);
		expect([fresh.asked, begun.asked]).toEqual([[RAW], [RAW]]);
		expect(questIds()).toEqual([]);
	});

	it("is asked of nothing where the quest it was sprouted for has ended", async () => {
		const first = await start(RAW);
		seal(first.quest ?? "");
		leave(first.quest ?? "");

		const again = await start(undefined, [kept(RAW), BEGUN]);

		expect(again.asked).toEqual([]);
		expect(again.words, "a kept seed says no words").toBeUndefined();
	});

	it("is none where another session wrote it, or it reads as no seed", async () => {
		const forked = await start(undefined, [kept(RAW, "its-parent"), BEGUN]);
		const unread = await start(undefined, [kept("not a seed"), BEGUN]);

		expect([forked.asked, unread.asked]).toEqual([[], []]);
	});

	it("gives way to the seed a start is handed", async () => {
		const other = JSON.stringify({ v: 1, words: "coffee", id: "S21" });
		await start(RAW);

		const again = await start(other, [kept(RAW), BEGUN]);

		expect(again.asked).toEqual([other]);
		expect(seeds(again.written)).toEqual([keeps(other)]);
	});
});
