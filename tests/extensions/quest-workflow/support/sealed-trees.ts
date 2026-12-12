/**
 * What the tests of a quest's trees at its sealing run in: a fresh
 * root under a temporary folder with no tree provider but a case's
 * own, put back after each test, and a quest that cut a tree by a
 * provider that notes what it is asked. Importing this sets that up
 * around every test in the file.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, vi } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import type { StoodIn } from "../../../../lib/core/quest/state.ts";
import {
	clearTreeProviders,
	type ReleaseTreeInput,
	registerTreeProvider,
	type TreeProvider,
} from "../../../../lib/core/tree/index.ts";
import { clearUrlFetchers } from "../../../../lib/quest/index.ts";
import {
	clearRefTypes,
	registerBuiltinRefTypes,
} from "../../../../lib/refs/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard, fakeCtx, journeyOf, succeeded } from "../_helpers.ts";

/** The test's temporary folder, made fresh before each test. */
export const fixture = { root: "" };

const envGuard = createEnvGuard();

/**
 * The sessions that left a quest and still run, by id: none unless a
 * case says so, in place of asking the machine, where every session
 * of these cases is this one process.
 */
export const running = new Set<string>();

/** What a case has the machine say of a tree: a reason alone is of no live session. */
type Said = string | StoodIn | undefined;

/**
 * What the machine says of a tree: why its provider isn't told its
 * work has ended, for what else stands within it or couldn't be read,
 * with whether a live session is among it, or nothing where nobody
 * does. Nobody does unless a case says so, in place of asking the
 * machine, which a runner in a pid namespace of its own can't answer.
 */
export const machine: {
	stands: (path: string, own?: string) => Said | Promise<Said>;
} = {
	stands: () => undefined,
};

/** A session's own state over the cases' quests. */
export const sessionState = () =>
	createQuestState({
		questsRoot: join(fixture.root, "quests"),
		standsWithin: async (path, own) => {
			const said = await machine.stands(path, own);
			return typeof said === "string" ? { why: said, live: false } : said;
		},
		sessionRuns: (session) =>
			running.has(session.id) ? "a pi here runs it" : undefined,
	});

beforeEach(() => {
	envGuard.enter();
	fixture.root = mkdtempSync(join(tmpdir(), "sealed-trees-"));
	clearRefTypes();
	registerBuiltinRefTypes();
	clearUrlFetchers();
	clearTreeProviders();
});

afterEach(() => {
	rmSync(fixture.root, { recursive: true, force: true });
	clearRefTypes();
	clearUrlFetchers();
	clearTreeProviders();
	running.clear();
	machine.stands = () => undefined;
	vi.unstubAllEnvs();
	envGuard.leave();
});

/** What a provider does as it is asked to release a tree. */
export type Releasing = (input: ReleaseTreeInput) => void;

/** A provider under `id` that only notes what it was asked to release. */
export function noting(id: string, priority: number): ReleaseTreeInput[] {
	const asked: ReleaseTreeInput[] = [];
	registerTreeProvider({
		id,
		priority,
		appliesTo: () => true,
		create: async () => ({ path: "", providerId: id }),
		release: async (input) => {
			asked.push(input);
		},
	});
	return asked;
}

/**
 * A quest holding a tree it cut for each of `names`, by a provider
 * that makes a folder for each, notes each release it is asked for
 * and then does `releasing`, removing the folder unless that throws.
 * The session that made the quest stands outside every tree.
 */
export async function questWithTrees(
	releasing: Releasing = () => undefined,
	names: readonly string[] = ["its-tree"],
) {
	const state = sessionState();
	const asked: ReleaseTreeInput[] = [];
	const provider: TreeProvider = {
		id: "recording",
		priority: 10,
		appliesTo: () => true,
		create: async (input) => {
			const path = join(fixture.root, input.name);
			mkdirSync(path);
			return { path, providerId: "recording" };
		},
		release: async (input) => {
			asked.push(input);
			releasing(input);
			rmSync(input.path, { recursive: true });
		},
	};
	registerTreeProvider(provider);
	const ctx = fakeCtx(fixture.root);
	const act = (params: Parameters<typeof handle>[3], signal?: AbortSignal) =>
		handle(state, fakePi(), ctx, params, signal);
	succeeded(await act({ action: "create", title: "Sealed With a Tree" }));
	for (const name of names) {
		succeeded(await act({ action: "tree-add", name, cwd: fixture.root }));
	}
	const [path = ""] = names.map((name) => join(fixture.root, name));
	const seal = (action: "conclude" | "retire", signal?: AbortSignal) =>
		act(
			{ action, id: state.questId ?? "", reason: "its work is over" },
			signal,
		);
	/** Another session, attached to the quest from inside the tree at `within`. */
	const attach = async (id: string, within = path) =>
		succeeded(
			await handle(state, fakePi(), fakeCtx(within, id), {
				action: "session-attach",
				cwd: within,
			}),
		);
	const journey = () => journeyOf(state.questDir ?? "");
	return { state, asked, path, provider, act, seal, attach, journey };
}

/** What a provider says it did with a tree's work. */
export const KEPT =
	"put what the tree held by hand aside in /state/aside/its-tree";

/** How often `text` holds `part`. */
export const times = (text: string, part: string): number =>
	text.split(part).length - 1;
