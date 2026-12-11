import { execFile } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	clearTreeProviders,
	registerBuiltinTreeProviders,
} from "../../../../lib/core/tree/index.ts";
import { thisMachine } from "../../../../lib/internal/machine/machine.ts";
import { parseQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import { addTreeToQuest } from "../../../../lib/internal/quest/workspace/trees.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { freshRepo } from "../../../support/git-fixture.ts";
import { createEnvGuard } from "../_helpers.ts";

const execFileAsync = promisify(execFile);
let tmpRoot: string;
let repoRoot: string;

function fakeCtx(cwd: string) {
	return {
		cwd,
		sessionManager: { getSessionId: () => "sess-1" },
	} as unknown as Parameters<typeof handle>[2];
}

const envGuard = createEnvGuard();

beforeEach(async () => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "tree-adopt-state-"));
	repoRoot = await freshRepo("tree-adopt-repo");
	clearTreeProviders();
	registerBuiltinTreeProviders();
});

afterEach(() => {
	rmSync(tmpRoot, { recursive: true, force: true });
	rmSync(repoRoot, { recursive: true, force: true });
	clearTreeProviders();
	envGuard.leave();
});

describe("tree-adopt", () => {
	it("registers a main working tree as adopted with force", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Adopt the Root",
		});
		if (!created.ok) throw new Error(created.guidance);
		// repoRoot is the repository's main working tree, so the guard
		// requires force to bind a quest to a shared checkout.
		const result = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "tree-adopt",
			cwd: repoRoot,
			force: true,
		});
		expect(result).toMatchObject({ ok: true });
		const fm = parseQuestFrontMatter(
			readFileSync(join(state.questDir ?? "", "README.md"), "utf8"),
		)?.frontMatter;
		expect(fm?.trees?.[0]?.origin).toBe("adopted");
	});

	it("refuses a main working tree without force", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Guard Main Tree",
		});
		if (!created.ok) throw new Error(created.guidance);
		const result = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "tree-adopt",
			cwd: repoRoot,
		});
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("unreachable");
		expect(result.guidance).toMatch(/main working tree|force/i);
	});

	it("adopts a repository with no commits yet without force", async () => {
		// One just made with git init: nobody else can share it.
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Start a Repository",
		});
		if (!created.ok) throw new Error(created.guidance);
		const fresh = realpathSync(mkdtempSync(join(tmpRoot, "new-repo-")));
		await execFileAsync("git", ["init", "-q"], { cwd: fresh });

		const result = await handle(state, fakePi(), fakeCtx(fresh), {
			action: "tree-adopt",
			cwd: fresh,
		});

		if (!result.ok) throw new Error(result.guidance);
		const fm = parseQuestFrontMatter(
			readFileSync(join(state.questDir ?? "", "README.md"), "utf8"),
		)?.frontMatter;
		expect(fm?.trees?.[0]).toMatchObject({ origin: "adopted", path: fresh });
	});

	// A session adopted a tree by hand, was carried to another machine
	// and learnt only there that the tree had stayed behind.
	it("says that a carry of the session leaves the tree, and what takes it", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Say What Stays",
		});
		if (!created.ok) throw new Error(created.guidance);
		const wt = join(tmpRoot, "said-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "said", wt], {
			cwd: repoRoot,
		});

		const adopted = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});
		const again = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});

		if (!adopted.ok) throw new Error(adopted.guidance);
		// Whole, so no clause that keeps it true can go unseen: which record
		// takes it, the machine by name, and what the quest's carry needs.
		const here = thisMachine();
		expect(adopted.message).toBe(
			`Adopted tree at ${realpathSync(wt)}; it will not be auto-pruned. Adopting wrote no tree record, and a session's carry takes a tree only by one: unless a tree record on ${here} names this session on it, count on it staying on ${here} when this session is carried to another machine, so push its branch first. What stays goes only with a carry of the whole quest (\`mycelium carry ${state.questId} --to <machine>\`), after the quest's sessions have left ${here}, and only where it is on a branch and has an origin.`,
		);
		if (!again.ok) throw new Error(again.guidance);
		expect(again.message, "said at the adoption alone").toBe(
			`Tree at ${realpathSync(wt)} is already tracked on this quest.`,
		);
	});

	it("refuses a path another quest already tracks without force", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		// A linked worktree the first quest adopts cleanly.
		const wt = join(tmpRoot, "shared-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "shared", wt], {
			cwd: repoRoot,
		});
		const first = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "First Owner",
		});
		if (!first.ok) throw new Error(first.guidance);
		expect(
			await handle(state, fakePi(), fakeCtx(wt), {
				action: "tree-adopt",
				cwd: wt,
			}),
		).toMatchObject({ ok: true });

		const second = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Second Owner",
		});
		if (!second.ok) throw new Error(second.guidance);
		await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "load",
			id: String(second.details?.id),
		});
		const blocked = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});
		expect(blocked).toMatchObject({ ok: false });
		if (blocked.ok) throw new Error("unreachable");
		expect(blocked.guidance).toMatch(/already tracked|force/i);
	});

	it("lets a live quest adopt a checkout a concluded quest still lists", async () => {
		// The guard exists because two quests holding one checkout make a
		// fresh session resolve to an arbitrary one. A sealed quest cannot
		// magnetize a session at all, and the cwd resolver already prefers
		// a live quest over a sealed one, so a concluded holder is not a
		// competing claim and blocking on it strands the checkout for good:
		// the quest that could release it is finished.
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const wt = join(tmpRoot, "handed-on-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "handed-on", wt], {
			cwd: repoRoot,
		});
		const first = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Finished Owner",
		});
		if (!first.ok) throw new Error(first.guidance);
		expect(
			await handle(state, fakePi(), fakeCtx(wt), {
				action: "tree-adopt",
				cwd: wt,
			}),
		).toMatchObject({ ok: true });
		const concluded = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "conclude",
			id: state.questId ?? "",
		});
		if (!concluded.ok) throw new Error(concluded.guidance);

		const second = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Live Successor",
		});
		if (!second.ok) throw new Error(second.guidance);
		const adopted = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});

		expect(adopted).toMatchObject({ ok: true });
	});

	it("still refuses when the other holder is live", async () => {
		// The complement of the test above: gating on status must not turn
		// the guard off, only narrow it to claims that can actually compete.
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const wt = join(tmpRoot, "contested-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "contested", wt], {
			cwd: repoRoot,
		});
		const first = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Live Holder",
		});
		if (!first.ok) throw new Error(first.guidance);
		await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});
		const second = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Other Live Quest",
		});
		if (!second.ok) throw new Error(second.guidance);
		await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "load",
			id: String(second.details?.id),
		});

		const blocked = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});

		expect(blocked).toMatchObject({ ok: false });
	});

	it("releases an adopted tree without force by its record alone", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Adopted Prune Guard",
		});
		if (!created.ok) throw new Error(created.guidance);
		// A real, clean secondary worktree, which a release of a tree the
		// tool cut would delete.
		const wt = join(tmpRoot, "adopted-guard-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "guard", wt], {
			cwd: repoRoot,
		});
		const adopted = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});
		expect(adopted).toMatchObject({ ok: true });

		const released = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "tree-release",
			target: realpathSync(wt),
		});
		if (!released.ok) throw new Error(released.guidance);
		expect(released.message).toMatch(/adopted.*folder stays/);
		// The adopted checkout is untouched.
		expect(existsSync(wt), `${wt} is kept`).toBe(true);
	});

	it("keeps an adopted tree when the quest is retired", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Keep My Tree",
		});
		if (!created.ok) throw new Error(created.guidance);
		// A real, prunable worktree that retire would remove if it were
		// scaffolded; adopting it must spare it.
		const wt = join(tmpRoot, "adopted-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "adopted", wt], {
			cwd: repoRoot,
		});
		const adopted = await handle(state, fakePi(), fakeCtx(wt), {
			action: "tree-adopt",
			cwd: wt,
		});
		expect(adopted).toMatchObject({ ok: true });
		const retired = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "retire",
			id: state.questId ?? "",
			reason: "done",
		});
		expect(retired).toMatchObject({ ok: true });
		if (retired.ok) {
			const details = retired.details as { prunedTrees?: string[] };
			// prunedTrees records canonicalized paths, so compare against
			// the canonical form of wt rather than its raw mkdtemp path,
			// which on macOS differs (/var versus /private/var) and would
			// make the assertion pass vacuously.
			expect(details.prunedTrees ?? []).not.toContain(realpathSync(wt));
		}
		expect(existsSync(wt), `${wt} is kept`).toBe(true);
	});

	it("keeps a legacy tree with no origin marker when retired", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const created = await handle(state, fakePi(), fakeCtx(tmpRoot), {
			action: "create",
			title: "Legacy Tree",
		});
		if (!created.ok) throw new Error(created.guidance);
		const wt = join(tmpRoot, "legacy-wt");
		await execFileAsync("git", ["worktree", "add", "-b", "legacy", wt], {
			cwd: repoRoot,
		});
		// Register it the way a pre-marker tree would be recorded: with
		// no origin field at all.
		const added = addTreeToQuest(state.questDir ?? "", {
			path: realpathSync(wt),
			providerId: "git-worktree",
		});
		expect(added).toMatchObject({ ok: true });
		const retired = await handle(state, fakePi(), fakeCtx(repoRoot), {
			action: "retire",
			id: state.questId ?? "",
			reason: "done",
		});
		expect(retired).toMatchObject({ ok: true });
		if (retired.ok) {
			const details = retired.details as { prunedTrees?: string[] };
			expect(details.prunedTrees ?? []).not.toContain(realpathSync(wt));
		}
		expect(existsSync(wt), `${wt} is kept`).toBe(true);
	});
});
