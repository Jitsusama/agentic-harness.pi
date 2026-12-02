import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordOutsideWrites } from "../../../../extensions/quest-workflow/outside-writes.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { defaultWorkspaceRoot } from "../../../../extensions/quest-workflow/workspace.ts";
import {
	clearRefTypes,
	registerBuiltinRefTypes,
} from "../../../../lib/refs/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard, fakeCtx, journeyOf, succeeded } from "../_helpers.ts";

let tmpRoot: string;

/** One verb, as this session in the scratch folder. */
function act(
	state: ReturnType<typeof buildState>,
	params: Parameters<typeof handle>[3],
) {
	return handle(state, fakePi(), fakeCtx(tmpRoot), params);
}

/** A new quest, loaded. */
async function loadedQuest(
	state: ReturnType<typeof buildState>,
	title: string,
) {
	const quest = await createQuest(state, title);
	await act(state, { action: "load", id: quest.id });
	return quest;
}

/** A plan thought about and drafted on the loaded quest. */
async function draftedPlan(state: ReturnType<typeof buildState>) {
	await act(state, { action: "think", kind: "plan", note: "scope" });
	await act(state, { action: "draft", title: "The plan" });
}

function buildState() {
	return createQuestState({ questsRoot: join(tmpRoot, "quests") });
}

async function createQuest(
	state: ReturnType<typeof buildState>,
	title: string,
) {
	const result = await act(state, {
		action: "create",
		title,
	});
	if (!result.ok) throw new Error(result.guidance);
	return result.details as { id: string; path: string };
}

const envGuard = createEnvGuard();

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "quest-scope-"));
	clearRefTypes();
	registerBuiltinRefTypes();
});

afterEach(() => {
	rmSync(tmpRoot, { recursive: true, force: true });
	clearRefTypes();
	envGuard.leave();
});

/** Create a quest named Parent with one subquest, Child, answering the parent. */
async function parentWithChild(state: ReturnType<typeof buildState>) {
	const parent = await createQuest(state, "Parent");
	await act(state, {
		action: "create",
		title: "Child",
		parent: parent.id,
		kind: "subquest",
	});
	return parent;
}

/** Create a quest of kind quest and load it, answering its id and README's path. */
async function loadedAsQuest(
	state: ReturnType<typeof buildState>,
): Promise<{ id: string; path: string }> {
	const q = await act(state, {
		action: "create",
		title: "Q",
		kind: "quest",
	});
	if (!q.ok) throw new Error(q.guidance);
	const { id, path } = q.details as { id: string; path: string };
	await act(state, { action: "load", id });
	return { id, path };
}

describe("reclassify verb", () => {
	it("changes the loaded quest's kind", async () => {
		const state = buildState();
		const { path } = await loadedAsQuest(state);

		const result = await act(state, {
			action: "reclassify",
			kind: "sidequest",
		});
		expect(result).toMatchObject({ ok: true });
		expect(readFileSync(path, "utf8")).toMatch(/^kind: sidequest$/m);
	});

	it("is reversible: undo restores the prior kind", async () => {
		const state = buildState();
		const { id, path } = await loadedAsQuest(state);
		await act(state, {
			action: "reclassify",
			kind: "sidequest",
		});
		expect(readFileSync(path, "utf8")).toMatch(/^kind: sidequest$/m);

		const undone = await act(state, {
			action: "undo",
			id,
		});
		expect(undone).toMatchObject({ ok: true });
		expect(readFileSync(path, "utf8")).toMatch(/^kind: quest$/m);
	});

	// The mycelium's words (Joel, 1 December 18:16), while the README
	// keeps the kind every reader of the folders knows.
	it("takes ramus for a subquest and hypha for a quest, answering in them", async () => {
		const state = buildState();
		const parent = await createQuest(state, "Parent");
		const made = await act(state, {
			action: "create",
			title: "Child",
			parent: parent.id,
			kind: "ramus",
		});
		if (!made.ok) throw new Error(made.guidance);
		const { id, path } = made.details as { id: string; path: string };
		expect(made.message).toMatch(/^Created ramus /);
		expect(readFileSync(path, "utf8")).toMatch(/^kind: subquest$/m);

		await act(state, { action: "load", id });
		const moved = await act(state, { action: "reclassify", kind: "hypha" });
		if (!moved.ok) throw new Error(moved.guidance);
		expect(moved.message).toBe(`Quest ${id} is now a hypha (was ramus).`);
		expect(readFileSync(path, "utf8")).toMatch(/^kind: quest$/m);
	});

	it("lists and finds by either word for a kind", async () => {
		const state = buildState();
		// A create naming no kind makes a sidequest, so Parent is named a hypha.
		const parent = await act(state, {
			action: "create",
			title: "Parent",
			kind: "hypha",
		});
		if (!parent.ok) throw new Error(parent.guidance);
		const { id } = parent.details as { id: string };
		await act(state, {
			action: "create",
			title: "Child",
			parent: id,
			kind: "ramus",
		});

		for (const action of ["list", "find"]) {
			const ramus = await act(state, { action, kind: "ramus" });
			if (!ramus.ok) throw new Error(ramus.guidance);
			expect(ramus.message, action).toContain("Child");
			expect(ramus.message, action).not.toContain("Parent");

			const hypha = await act(state, { action, kind: "hypha" });
			if (!hypha.ok) throw new Error(hypha.guidance);
			expect(hypha.message, action).toContain("Parent");
			expect(hypha.message, action).not.toContain("Child");
		}
	});

	it("names the new words when it takes no kind it knows", async () => {
		const state = buildState();
		await loadedAsQuest(state);

		const result = await act(state, { action: "reclassify", kind: "spore" });
		if (result.ok) throw new Error("took a kind it doesn't know");
		expect(result.guidance).toContain(
			"hypha (or quest), ramus (or subquest) or sidequest",
		);
	});

	it("refuses a subquest with no parent", async () => {
		const state = buildState();
		const q = await act(state, {
			action: "create",
			title: "Q",
			kind: "quest",
		});
		if (!q.ok) throw new Error(q.guidance);
		const { id } = q.details as { id: string };
		await act(state, { action: "load", id });

		const result = await act(state, {
			action: "reclassify",
			kind: "subquest",
		});
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("unreachable");
		expect(result.guidance).toMatch(/parent/i);
	});
});

describe("priority verbs", () => {
	it("promote shifts the loaded quest up one bucket", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		const result = await act(state, {
			action: "promote",
		});
		expect(result).toMatchObject({ ok: true });
		const text = readFileSync(a.path, "utf8");
		expect(text).toMatch(/priority: driving/);
	});

	it("lands two quests driven into one bucket at distinct ranks", async () => {
		const state = buildState();
		const a = await createQuest(state, "A");
		const b = await createQuest(state, "B");
		await act(state, {
			action: "load",
			id: a.id,
		});
		await act(state, { action: "drive" });
		await act(state, {
			action: "load",
			id: b.id,
		});
		await act(state, { action: "drive" });

		const rankA = readFileSync(a.path, "utf8").match(/^rank: (\d+)/m)?.[1];
		const rankB = readFileSync(b.path, "utf8").match(/^rank: (\d+)/m)?.[1];
		expect(rankA).toBeDefined();
		expect(rankB).toBeDefined();
		expect(rankA).not.toBe(rankB);
	});

	it("park jumps the loaded quest to bench", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		const result = await act(state, {
			action: "park",
		});
		expect(result).toMatchObject({ ok: true });
		const text = readFileSync(a.path, "utf8");
		expect(text).toMatch(/priority: bench/);
	});

	it("defer sets priority to someday", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		await act(state, { action: "defer" });
		const text = readFileSync(a.path, "utf8");
		expect(text).toMatch(/priority: someday/);
	});

	it("drive sets priority to driving", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		await act(state, { action: "drive" });
		const text = readFileSync(a.path, "utf8");
		expect(text).toMatch(/priority: driving/);
	});
});

describe("conclude / retire scope", () => {
	it("with nothing focused, refuses to guess the quest and names it", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		const result = await act(state, {
			action: "conclude",
		});
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("expected a refusal");
		expect(result.guidance).toContain(`id: ${a.id}`);
		expect(result.guidance).toContain("unload");
		expect(readFileSync(a.path, "utf8")).toMatch(/status: active/);
	});

	it("concludes the loaded quest when named, and names it back", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Named Quest");
		const result = await act(state, {
			action: "conclude",
			id: a.id,
		});
		expect(result).toMatchObject({ ok: true });
		if (!result.ok) throw new Error("expected ok");
		expect(result.message).toContain(`Concluded quest ${a.id} (Named Quest).`);
		expect(readFileSync(a.path, "utf8")).toMatch(/status: concluded/);
	});

	it("names what the quest wrote outside its trees, in its message and Journey", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Busy Quest");
		recordOutsideWrites(defaultWorkspaceRoot(), a.id, ["/etc/a", "/etc/b"]);
		recordOutsideWrites(defaultWorkspaceRoot(), a.id, ["/etc/a"]);

		const result = await act(state, {
			action: "conclude",
			id: a.id,
		});

		const said = "Outside its trees it wrote 2 paths: /etc/a, /etc/b.";
		if (!result.ok) throw new Error(result.guidance);
		expect(result.message).toContain(said);
		expect(journeyOf(dirname(a.path))).toContain(said);
	});

	it("cascades on conclude: resets priority to someday and seals documents", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		await act(state, { action: "drive" });
		await draftedPlan(state);
		const planPath = state.documentPath as string;
		// Unfocus so conclude targets the quest, not the focused plan.
		await act(state, { action: "unfocus" });

		const result = await act(state, {
			action: "conclude",
			id: a.id,
		});
		expect(result).toMatchObject({ ok: true });

		const quest = readFileSync(a.path, "utf8");
		expect(quest).toMatch(/status: concluded/);
		expect(quest).toMatch(/priority: someday/);
		const plan = readFileSync(planPath, "utf8");
		expect(plan).toMatch(/stage: concluded/);
	});

	it("retire requires a reason in quest scope", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		const result = await act(state, {
			action: "retire",
			id: a.id,
		});
		expect(result).toMatchObject({ ok: false });
	});

	it("retire stamps status retired when reason is given", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		const result = await act(state, {
			action: "retire",
			id: a.id,
			reason: "no longer relevant",
		});
		expect(result).toMatchObject({ ok: true });
		const text = readFileSync(a.path, "utf8");
		expect(text).toMatch(/status: retired/);
	});

	it("warns when the primary plan still has unchecked items", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		await draftedPlan(state);
		// Replace the scaffold body with a known checkbox set:
		// one done, one open.
		writeFileSync(
			state.documentPath as string,
			"# The plan\n\n## Work\n- [x] done item\n- [ ] open item\n",
		);
		const result = await act(state, {
			action: "conclude",
			id: a.id,
		});
		expect(result).toMatchObject({ ok: true });
		if (!result.ok) throw new Error("expected ok");
		expect(result.message).toMatch(/unchecked|open work|item/i);
		const drift = (
			result.details as { planDrift?: { done: number; total: number } }
		).planDrift;
		expect(drift).toMatchObject({ done: 1, total: 2 });
	});

	it("does not warn when the primary plan is fully checked", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Q");
		await draftedPlan(state);
		writeFileSync(
			state.documentPath as string,
			"# The plan\n\n## Work\n- [x] done item\n",
		);
		const result = await act(state, {
			action: "conclude",
			id: a.id,
		});
		expect(result).toMatchObject({ ok: true });
		if (!result.ok) throw new Error("expected ok");
		expect(
			(result.details as { planDrift?: unknown }).planDrift,
		).toBeUndefined();
	});

	it("explicit scope=document with no focused document refuses cleanly", async () => {
		const state = buildState();
		await loadedQuest(state, "Q");
		const result = await act(state, {
			action: "conclude",
			scope: "document",
		});
		expect(result).toMatchObject({ ok: false });
	});
});

describe("tree and expand", () => {
	it("tree returns top-level quests with their children as listing rows", async () => {
		const state = buildState();
		const parent = await parentWithChild(state);

		const result = await act(state, {
			action: "tree",
		});
		const details = succeeded(result).details as {
			listing: { rows: { id: string; depth: number }[] };
		};
		const parentIdx = details.listing.rows.findIndex((r) => r.id === parent.id);
		expect(parentIdx).toBeGreaterThanOrEqual(0);
		expect(details.listing.rows[parentIdx]?.depth).toBe(0);
		// Child sits at depth 1 directly after its parent
		// in the flattened listing.
		expect(details.listing.rows[parentIdx + 1]?.depth).toBe(1);
		expect(succeeded(result).message).toMatch(/^ {2}/m);
	});

	it("expand returns the named subtree", async () => {
		const state = buildState();
		const parent = await parentWithChild(state);

		const result = await act(state, {
			action: "expand",
			id: parent.id,
		});
		// expand attaches a listing payload with the parent
		// at depth 0 and each child at depth 1.
		const details = succeeded(result).details as {
			listing: { rows: { id: string; depth: number }[] };
		};
		expect(details.listing.rows[0]?.id).toBe(parent.id);
		expect(details.listing.rows[0]?.depth).toBe(0);
		const childRows = details.listing.rows.filter((r) => r.depth === 1);
		expect(childRows.length).toBe(1);
	});

	it("surfaces orphan subquests under a synthetic orphans group", async () => {
		const state = buildState();
		// Seed an orphan as legacy drift: a subquest whose parent no longer
		// exists. create refuses to mint one now, but the tree must still
		// surface orphans already on disk.
		const orphanId = "QEST-20260603-ORPHAN";
		const orphanDir = join(tmpRoot, "quests", orphanId);
		mkdirSync(orphanDir, { recursive: true });
		writeFileSync(
			join(orphanDir, "README.md"),
			`---\nid: ${orphanId}\nkind: subquest\nparent: QEST-20260603-NOPRNT\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-06-03\nupdated: 2026-06-03\n---\n\n# Orphan\n\nBody.\n`,
		);
		const result = await act(state, {
			action: "tree",
		});
		const details = succeeded(result).details as {
			listing: {
				rows: {
					id: string;
					depth: number;
					updated: string;
					parent: string | null;
				}[];
			};
		};
		const orphansRow = details.listing.rows.find((r) => r.id === "(orphans)");
		expect(orphansRow).toBeDefined();
		expect(orphansRow?.depth).toBe(0);
		// Sparse row: the synthetic node has no discovery
		// entry, so updated is empty and parent is null.
		expect(orphansRow?.updated).toBe("");
		expect(orphansRow?.parent).toBeNull();
		// The orphan child sits at depth 1 under the group.
		const childRows = details.listing.rows.filter((r) => r.depth === 1);
		expect(childRows.length).toBe(1);
	});
});

describe("find with extended filters", () => {
	it("filters by parent=null for top-level quests", async () => {
		const state = buildState();
		const parent = await parentWithChild(state);
		const result = await act(state, {
			action: "find",
			parent: "null",
		});
		const rows = (
			succeeded(result).details as {
				listing: { rows: { id: string; kind: string }[] };
			}
		).listing.rows;
		expect(rows.filter((r) => r.kind === "subquest")).toEqual([]);
		expect(rows).toContainEqual(expect.objectContaining({ id: parent.id }));
	});

	it("accepts field=activity and rejects an unknown field", async () => {
		const state = buildState();
		await createQuest(state, "Q");
		const ok = await act(state, {
			action: "find",
			field: "activity",
		});
		expect(ok).toMatchObject({ ok: true });

		// Under an activity window, a quest with no recorded activity is
		// excluded rather than slipping through on an undefined date.
		const windowed = await act(state, {
			action: "find",
			field: "activity",
			since: "2026-01-01",
		});
		const rows = (
			succeeded(windowed).details as { listing: { rows: { id: string }[] } }
		).listing.rows;
		expect(rows).toHaveLength(0);
		const bad = await act(state, {
			action: "find",
			field: "banana",
		});
		expect(bad).toMatchObject({ ok: false });
	});

	it("filters by refType", async () => {
		const state = buildState();
		const a = await loadedQuest(state, "Aliased");
		await act(state, {
			action: "alias-add",
			ref: "github-pr:shop/world#1",
		});
		await createQuest(state, "Plain");
		const result = await act(state, {
			action: "find",
			refType: "github-pr",
		});
		const rows = (
			succeeded(result).details as { listing: { rows: { id: string }[] } }
		).listing.rows;
		expect(rows.map((r) => r.id)).toEqual([a.id]);
	});
});

describe("show projection", () => {
	it("includes documents, sessions and Echoes", async () => {
		const state = buildState();
		await loadedQuest(state, "Alpha");
		// Scaffold a plan document under the loaded quest.
		await act(state, {
			action: "think",
			note: "investigate",
			kind: "plan",
		});
		await act(state, {
			action: "draft",
			title: "First plan",
		});
		await act(state, {
			action: "session-attach",
			name: "primary",
		});

		const result = await act(state, {
			action: "show",
		});
		const projection = (
			succeeded(result).details as {
				projection: {
					documents: { kind: string; stage: string }[];
					sessions: { id: string }[];
					links: { quests: unknown[]; refs: unknown[]; urls: unknown[] };
					echoes: unknown[];
				};
			}
		).projection;
		expect(projection.documents.length).toBe(1);
		expect(projection.documents[0]?.kind).toBe("plan");
		expect(projection.sessions.length).toBe(1);
		expect(projection.sessions[0]?.id).toBe("sess-1");
		expect(projection.links).toBeDefined();
		expect(projection.echoes).toBeDefined();
		// renderShow emits a Sessions block listing the attached session.
		if (!result.ok) throw new Error("expected ok");
		expect(result.message).toContain("Sessions:");
		expect(result.message).toContain("sess-1");
	});
});
