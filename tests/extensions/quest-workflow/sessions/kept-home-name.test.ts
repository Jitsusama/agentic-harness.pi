/**
 * A session is named after the quest it loads, and its name is read
 * well past its own window: on its presence, in a carry's handover.
 * One on a quest that keeps its documents home is named by the
 * quest's id.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadQuest } from "../../../../extensions/quest-workflow/lifecycle.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { fakePi } from "../../../support/fake-pi.ts";

const ID = "QEST-20261203-K3STR1";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "kept-home-name-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** The names a session was given by loading the quest, its front matter holding `front`. */
function namedByLoading(front: string): readonly string[] {
	mkdirSync(join(root, ID), { recursive: true });
	writeFileSync(
		join(root, ID, "README.md"),
		`---\nid: ${ID}\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-12-03\nupdated: 2026-12-03\nshort: Robin\n${front}---\n# The Case Against Sending Robin\n`,
	);
	const pi = fakePi();
	const loaded = loadQuest(createQuestState({ questsRoot: root }), pi, ID);
	expect(loaded, "the quest loads").toMatchObject({ ok: true });
	return pi.recorded.sessionNames;
}

describe("the name a session takes from the quest it loads", () => {
	it("is the quest's id where it keeps its documents home", () => {
		expect(namedByLoading("documents: home\n")).toEqual([ID]);
	});

	it("is its short name as for any other quest", () => {
		expect(namedByLoading("")).toEqual(["Robin"]);
	});
});
