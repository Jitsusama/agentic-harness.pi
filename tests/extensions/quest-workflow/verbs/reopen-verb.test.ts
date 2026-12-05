import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard, journeyOf, refused, succeeded } from "../_helpers.ts";

let tmpRoot: string;

function fakeCtx(cwd: string) {
	return {
		cwd,
		sessionManager: { getSessionId: () => "sess-1" },
	} as unknown as Parameters<typeof handle>[2];
}

const envGuard = createEnvGuard();

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "reopen-verb-"));
});
afterEach(() => {
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

async function activeQuest() {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const ctx = fakeCtx(tmpRoot);
	const created = await handle(state, fakePi(), ctx, {
		action: "create",
		title: "Resuscitate Me",
	});
	if (!created.ok) throw new Error(created.guidance);
	return { state, ctx };
}

describe("reopen", () => {
	it("returns a concluded quest to active", async () => {
		const { state, ctx } = await activeQuest();
		await handle(state, fakePi(), ctx, {
			action: "conclude",
			id: state.questId ?? "",
		});
		const result = await handle(state, fakePi(), ctx, { action: "reopen" });
		expect(result).toMatchObject({ ok: true });
		const readme = readFileSync(
			join(state.questDir ?? "", "README.md"),
			"utf8",
		);
		expect(readme).toMatch(/status:\s*active/);
	});

	it("refuses to reopen a quest that is already active", async () => {
		const { state, ctx } = await activeQuest();
		const result = await handle(state, fakePi(), ctx, { action: "reopen" });
		expect(result).toMatchObject({ ok: false });
	});

	// On 4 December three asks to reopen a retired quest by its id each
	// answered about the asker's own loaded quest: the verb was handed no
	// id at all.
	describe("of a quest named by its id", () => {
		/** A second quest beside the loaded one, retired, and its folder. */
		async function retiredBeside() {
			const { state, ctx } = await activeQuest();
			const loaded = state.questId ?? "";
			const made = await handle(state, fakePi(), ctx, {
				action: "create",
				title: "Put Down Too Soon",
			});
			if (!made.ok) throw new Error(made.guidance);
			const other = String(made.details?.id ?? "");
			const retired = await handle(state, fakePi(), ctx, {
				action: "retire",
				id: other,
				reason: "thought finished",
			});
			if (!retired.ok) throw new Error(retired.guidance);
			const dir = join(tmpRoot, "quests", other);
			return { state, ctx, loaded, other, dir };
		}
		const readme = (dir: string) =>
			readFileSync(join(dir, "README.md"), "utf8");

		it("returns that quest to active and leaves the loaded one as it was", async () => {
			const { state, ctx, loaded, other, dir } = await retiredBeside();
			expect(readme(dir)).toMatch(/status:\s*retired/);

			const result = await handle(state, fakePi(), ctx, {
				action: "reopen",
				id: other,
			});

			expect(result).toMatchObject({ ok: true });
			expect(result.ok && result.message).toContain(
				`Reopened quest ${other}; now active.`,
			);
			expect(result.ok && result.message).toContain(
				`This session stays on ${loaded}.`,
			);
			expect(readme(dir)).toMatch(/status:\s*active/);
			expect(state.questId, "the session's own quest").toBe(loaded);
			expect(state.questStatus ?? "active").toBe("active");
		});

		it("says in that quest's journey that it was reopened", async () => {
			const { state, ctx, other, dir } = await retiredBeside();

			await handle(state, fakePi(), ctx, { action: "reopen", id: other });

			expect(readFileSync(join(dir, "JOURNEY.md"), "utf8")).toContain(
				"Reopened the quest.",
			);
		});

		it("reopens it with no quest loaded", async () => {
			const { state, ctx, other, dir } = await retiredBeside();
			await handle(state, fakePi(), ctx, { action: "unload" });

			const result = await handle(state, fakePi(), ctx, {
				action: "reopen",
				id: other,
			});

			expect(result.ok && result.message).toContain("Nothing was loaded.");
			expect(readme(dir)).toMatch(/status:\s*active/);
		});

		it("refuses one that is neither concluded nor retired, naming it and not the loaded quest", async () => {
			const { state, ctx, loaded, other } = await retiredBeside();
			await handle(state, fakePi(), ctx, { action: "reopen", id: other });

			const again = await handle(state, fakePi(), ctx, {
				action: "reopen",
				id: other,
			});

			expect(again).toMatchObject({ ok: false });
			expect(!again.ok && again.guidance).toContain(`Quest ${other} is active`);
			expect(!again.ok && again.guidance).not.toContain(loaded);
		});

		it("refuses an id no quest goes by, changing nothing", async () => {
			const { state, ctx, loaded } = await retiredBeside();

			const result = await handle(state, fakePi(), ctx, {
				action: "reopen",
				id: "QEST-20200101-NOSUCH",
			});

			expect(!result.ok && result.guidance).toContain(
				"No quest goes by QEST-20200101-NOSUCH",
			);
			expect(state.questId).toBe(loaded);
		});

		it("refuses a document's id, since a finished document is never reopened", async () => {
			const { state, ctx } = await retiredBeside();

			const result = await handle(state, fakePi(), ctx, {
				action: "reopen",
				id: "PLAN-20200101-NOSUCH",
			});

			expect(!result.ok && result.guidance).toContain(
				"a finished document is never reopened",
			);
		});

		it("reopens a concluded one as it does a retired one", async () => {
			const { state, ctx, other, dir } = await retiredBeside();
			await handle(state, fakePi(), ctx, { action: "reopen", id: other });
			succeeded(
				await handle(state, fakePi(), ctx, { action: "conclude", id: other }),
			);
			expect(readme(dir)).toMatch(/status:\s*concluded/);

			succeeded(
				await handle(state, fakePi(), ctx, { action: "reopen", id: other }),
			);

			expect(readme(dir)).toMatch(/status:\s*active/);
		});

		it("says what the seal left: its priority, and its documents as they were", async () => {
			const { state, ctx, other, dir } = await retiredBeside();

			const result = succeeded(
				await handle(state, fakePi(), ctx, { action: "reopen", id: other }),
			);

			expect(readme(dir)).toMatch(/priority:\s*someday/);
			expect(result.message).toContain(
				"Its priority is still someday and its documents stay as the seal left them.",
			);
		});

		// Council 000008, F1, F7, F16, F23: unjournalled, the asking
		// session's undo reached past the reopen to whatever it did before.
		it("is what undo takes back, leaving the quest retired and saying so in its journey", async () => {
			const { state, ctx, other, dir } = await retiredBeside();
			await handle(state, fakePi(), ctx, { action: "reopen", id: other });

			const undone = succeeded(
				await handle(state, fakePi(), ctx, { action: "undo" }),
			);

			expect(undone.message).toBe("Undid reopen of 1 quest.");
			expect(readme(dir)).toMatch(/status:\s*retired/);
			expect(journeyOf(dir)).toContain("Reverted the reopen (undo).");
		});

		it("refuses on the status its README holds, leaving it as it was", async () => {
			const { state, ctx, other, dir } = await retiredBeside();
			// Paused by another hand since it was retired.
			writeFileSync(
				join(dir, "README.md"),
				readme(dir).replace(/status:\s*retired/, "status: paused"),
			);

			const result = refused(
				await handle(state, fakePi(), ctx, { action: "reopen", id: other }),
			);

			expect(result.guidance).toContain(`Quest ${other} is paused`);
			expect(readme(dir)).toMatch(/status:\s*paused/);
		});

		it("reopens the loaded quest when the id names it", async () => {
			const { state, ctx } = await activeQuest();
			const loaded = state.questId ?? "";
			await handle(state, fakePi(), ctx, { action: "conclude", id: loaded });

			const result = await handle(state, fakePi(), ctx, {
				action: "reopen",
				id: loaded,
			});

			expect(result).toMatchObject({ ok: true });
			expect(state.questStatus).toBe("active");
		});
	});
});
