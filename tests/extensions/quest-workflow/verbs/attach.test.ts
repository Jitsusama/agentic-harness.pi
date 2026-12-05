/**
 * The quest verbs that tie things to a quest: an alias, a session, and
 * the tree a working folder resolves to.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { questIdFromCwd } from "../../../../extensions/quest-workflow/verbs/lifecycle.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { fakeCtx } from "../_helpers.ts";
import { buildState, createQuest, fixture } from "../support/verbs.ts";

describe("questIdFromCwd", () => {
	function addTree(readmePath: string, treePath: string): void {
		const text = readFileSync(readmePath, "utf8");
		const block = `\ntrees:\n  - path: ${treePath}\n    providerId: dev-tree\n    repoRoot: ${treePath}\n    origin: scaffolded\n---\n`;
		writeFileSync(readmePath, text.replace(/\n---\n/, block));
	}

	it("prefers a live quest over a sealed one sharing a tree path", async () => {
		const state = buildState();
		const treePath = join(fixture.root, "shared-tree");
		mkdirSync(treePath, { recursive: true });
		// Sealed quest created first, so without a status preference its
		// tree would win the tie by iteration order.
		const sealed = await createQuest(state, "Sealed");
		const live = await createQuest(state, "Live");
		addTree(sealed.path, treePath);
		addTree(live.path, treePath);
		const withSeal = readFileSync(sealed.path, "utf8").replace(
			/^status: active$/m,
			"status: concluded",
		);
		writeFileSync(sealed.path, withSeal);

		expect(questIdFromCwd(state, treePath)).toBe(live.id);
	});
});

describe("alias verbs", () => {
	it("adds and removes an alias", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "load",
			id: a.id,
		});
		const add = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "alias-add",
			ref: "github-pr:shop/world#47281",
		});
		expect(add).toMatchObject({ ok: true });
		const text = readFileSync(a.path, "utf8");
		expect(text).toContain("type: github-pr");
		expect(text).toContain("value: shop/world#47281");

		const remove = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "alias-remove",
			ref: "github-pr:shop/world#47281",
		});
		expect(remove).toMatchObject({ ok: true });
		const after = readFileSync(a.path, "utf8");
		// Frontmatter `aliases` list should be empty; Journey
		// log keeps the historical mention.
		expect(after).toMatch(/aliases: \[\s*\]/);
	});

	it("refuses an unrecognised input", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "load",
			id: a.id,
		});
		const result = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "alias-add",
			ref: "not a valid alias",
		});
		expect(result).toMatchObject({ ok: false });
	});
});

describe("session verbs", () => {
	it("attaches the current session and then detaches it", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "load",
			id: a.id,
		});
		const attach = await handle(
			state,
			fakePi(),
			fakeCtx(fixture.root, "sess-99"),
			{
				action: "session-attach",
				name: "investigation",
			},
		);
		expect(attach).toMatchObject({ ok: true });
		let text = readFileSync(a.path, "utf8");
		expect(text).toContain("id: sess-99");
		expect(text).toContain("name: investigation");
		expect(text).toContain("status: active");

		const detach = await handle(
			state,
			fakePi(),
			fakeCtx(fixture.root, "sess-99"),
			{
				action: "session-detach",
			},
		);
		expect(detach).toMatchObject({ ok: true });
		text = readFileSync(a.path, "utf8");
		expect(text).toMatch(/status: detached/);
	});

	// On 5 December a session detached itself twice from a quest whose
	// work had moved on, and each reload attached it again, since it
	// still had the quest loaded; cadence then woke it as idle there.
	it("puts the quest down in the session that detaches itself from the one it has loaded", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		const own = fakeCtx(fixture.root, "sess-99");
		await handle(state, fakePi(), own, { action: "load", id: a.id });
		expect(state.questId).toBe(a.id);

		const detach = await handle(state, fakePi(), own, {
			action: "session-detach",
		});

		expect(detach).toMatchObject({ ok: true });
		expect(JSON.stringify(detach)).toContain(
			`Detached session sess-99 from ${a.id} and put the quest down here; this session's later starts leave it down`,
		);
		expect(
			state.questId,
			"nothing is loaded, so no start attaches it",
		).toBeNull();
		expect(readFileSync(a.path, "utf8")).toMatch(/status: detached/);
	});

	it("puts the quest down though another session detached this one first", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		const own = fakeCtx(fixture.root, "sess-99");
		await handle(state, fakePi(), own, { action: "load", id: a.id });
		await handle(buildState(), fakePi(), fakeCtx(fixture.root, "sess-tidy"), {
			action: "session-detach",
			id: a.id,
			sessionId: "sess-99",
		});

		const detach = await handle(state, fakePi(), own, {
			action: "session-detach",
		});

		expect(detach).toMatchObject({ ok: true });
		expect(JSON.stringify(detach)).toContain(
			"(or was detached already), so only the quest is put down here",
		);
		expect(state.questId).toBeNull();
	});

	it("lets go of a quest the session still waits to load, when it detaches itself from it", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		const own = fakeCtx(fixture.root, "sess-99");
		await handle(state, fakePi(), own, { action: "load", id: a.id });
		await handle(state, fakePi(), own, { action: "unload" });
		state.pendingQuest = { questId: a.id };

		const detach = await handle(state, fakePi(), own, {
			action: "session-detach",
			id: a.id,
		});

		expect(detach).toMatchObject({ ok: true });
		expect(state.pendingQuest, "nothing loads it behind the detach").toBe(
			undefined,
		);
	});

	it("refuses to detach another session that isn't attached, and leaves the quest loaded", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		const own = fakeCtx(fixture.root, "sess-99");
		await handle(state, fakePi(), own, { action: "load", id: a.id });

		const detach = await handle(state, fakePi(), own, {
			action: "session-detach",
			sessionId: "sess-stranger",
		});

		expect(detach).toMatchObject({ ok: false });
		expect(state.questId).toBe(a.id);
	});

	it("leaves the quest loaded when the session detaches itself from another", async () => {
		const state = buildState();
		const loaded = await createQuest(state, "Loaded");
		const other = await createQuest(state, "Other");
		const own = fakeCtx(fixture.root, "sess-99");
		await handle(state, fakePi(), own, { action: "load", id: loaded.id });
		await handle(state, fakePi(), own, {
			action: "session-attach",
			id: other.id,
		});

		const detach = await handle(state, fakePi(), own, {
			action: "session-detach",
			id: other.id,
		});

		expect(detach).toMatchObject({ ok: true });
		expect(state.questId).toBe(loaded.id);
		expect(readFileSync(other.path, "utf8")).toMatch(/status: detached/);
	});

	it("leaves the quest loaded when it detaches another session from it", async () => {
		const state = buildState();
		const a = await createQuest(state, "Alpha");
		const own = fakeCtx(fixture.root, "sess-99");
		await handle(state, fakePi(), own, { action: "load", id: a.id });
		await handle(state, fakePi(), own, {
			action: "session-attach",
			sessionId: "sess-other",
		});

		const detach = await handle(state, fakePi(), own, {
			action: "session-detach",
			sessionId: "sess-other",
		});

		expect(detach).toMatchObject({ ok: true });
		expect(JSON.stringify(detach)).not.toContain("put the quest down");
		expect(state.questId).toBe(a.id);
	});

	it("acts on the quest `id` names, not the one loaded", async () => {
		// 29 October: a detach naming another quest found nothing on the
		// loaded one, and the moved session stayed active where it was.
		const state = buildState();
		const loaded = await createQuest(state, "Loaded");
		const other = await createQuest(state, "Other");
		await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "load",
			id: loaded.id,
		});
		const named = { id: other.id, sessionId: "sess-elsewhere" };
		const attach = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "session-attach",
			...named,
		});
		expect(attach).toMatchObject({ ok: true });
		expect(readFileSync(other.path, "utf8")).toContain("id: sess-elsewhere");
		expect(readFileSync(loaded.path, "utf8")).not.toContain("sess-elsewhere");

		const rename = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "session-rename",
			name: "moved",
			...named,
		});
		expect(rename).toMatchObject({ ok: true });
		const detach = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "session-detach",
			...named,
		});
		expect(detach).toMatchObject({ ok: true });
		expect(state.questId, "the loaded one stays loaded").toBe(loaded.id);
		const text = readFileSync(other.path, "utf8");
		expect(text).toContain("name: moved");
		expect(text).toMatch(/status: detached/);
	});
});
