/**
 * What a session on a quest reads of the cells that ended on it: the
 * first read a fresh session is sent, and the tool's `necromass` action.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	FIRST_READ_MESSAGE,
	sayFirstRead,
} from "../../../../extensions/quest-workflow/sessions/first-read.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { fakeCtx, succeeded } from "../_helpers.ts";

let root: string;
let keptState: string | undefined;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "necromass-"));
	keptState = process.env.XDG_STATE_HOME;
	process.env.XDG_STATE_HOME = join(root, "state");
});

afterEach(() => {
	if (keptState === undefined) delete process.env.XDG_STATE_HOME;
	else process.env.XDG_STATE_HOME = keptState;
	rmSync(root, { recursive: true, force: true });
});

/** Keep lines for `hypha` in this machine's humus, one a session. */
function humus(hypha: string, sessions: readonly string[]): void {
	const dir = join(root, "state", "humus", "optimus");
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "2026-11-29.jsonl"),
		sessions
			.map((session, at) =>
				JSON.stringify({
					session,
					cell: `CELL${at}`,
					hypha,
					ended: `2026-11-29T2${at}:00:00-05:00`,
					how: "landed",
					learnt: [`lesson ${at}`],
					undone: [],
				}),
			)
			.join("\n"),
	);
}

async function questLoaded() {
	const state = createQuestState({ questsRoot: join(root, "quests") });
	const pi = { setSessionName: () => {} } as unknown as Parameters<
		typeof handle
	>[1];
	succeeded(
		await handle(state, pi, fakeCtx(root), {
			action: "create",
			title: "Worked Before",
		}),
	);
	return { state, pi, id: state.questId ?? "" };
}

describe("the necromass action", () => {
	it("says the loaded quest's cells newest first, as many as limit asks", async () => {
		const { state, pi, id } = await questLoaded();
		humus(id, ["s0", "s1", "s2"]);
		const one = succeeded(
			await handle(state, pi, fakeCtx(root), { action: "necromass", limit: 2 }),
		);
		expect(one.message).toContain(`3 cells on ${id} left a necromass`);
		expect(one.message.indexOf("CELL2")).toBeLessThan(
			one.message.indexOf("CELL1"),
		);
		expect(one.message).not.toContain("CELL0");
		expect(one.message).toContain("1 more; raise limit");
	});

	it("says so when no cell on the quest it names has ended", async () => {
		const { state, pi, id } = await questLoaded();
		humus(id, ["s0"]);
		const none = succeeded(
			await handle(state, pi, fakeCtx(root), {
				action: "necromass",
				id: "QEST-20200101-NOTHER",
			}),
		);
		expect(none.message).toContain("No cell on QEST-20200101-NOTHER");
		expect(none.message, "the loaded quest's cell isn't said").not.toContain(
			"CELL0",
		);
	});
});

describe("the first read", () => {
	const sent: { customType: string; content: string; display: boolean }[] = [];
	const pi = {
		sendMessage: (message: {
			customType: string;
			content: string;
			display: boolean;
		}) => sent.push(message),
	} as unknown as ExtensionAPI;
	const ctx = (entries: unknown[]) =>
		({
			sessionManager: { getEntries: () => entries },
		}) as unknown as ExtensionContext;

	beforeEach(() => {
		sent.length = 0;
	});

	it("tells a session with no turns yet the newest necromass on its quest, once", async () => {
		const { state, id } = await questLoaded();
		humus(id, ["s0", "s1"]);
		sayFirstRead(state, pi, ctx([]));
		expect(sent).toHaveLength(1);
		expect(sent[0]?.customType).toBe(FIRST_READ_MESSAGE);
		expect(sent[0]?.content).toContain("Cell CELL1");
		expect(sent[0]?.content).not.toContain("CELL0");
		expect(sent[0]?.display, "the person sees what it was told").toBe(true);
		sayFirstRead(
			state,
			pi,
			ctx([{ type: "custom_message", customType: FIRST_READ_MESSAGE }]),
		);
		expect(sent, "a reload finds it said").toHaveLength(1);
	});

	it("tells nothing to a session that has turns, or a quest with none", async () => {
		const { state, id } = await questLoaded();
		sayFirstRead(state, pi, ctx([]));
		expect(sent, "no cell has ended on it").toHaveLength(0);
		humus(id, ["s0"]);
		sayFirstRead(
			state,
			pi,
			ctx([{ type: "message", message: { role: "assistant", content: [] } }]),
		);
		expect(sent, "a resumed session has its own history").toHaveLength(0);
	});
});
