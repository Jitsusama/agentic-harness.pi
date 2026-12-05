import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mutateQuestFrontMatter } from "../../../../../lib/internal/quest/fields/mutate.ts";

let root: string;
let questDir: string;

function writeQuest(fields: Record<string, string>): void {
	const lines = ["---"];
	for (const [key, value] of Object.entries(fields))
		lines.push(`${key}: ${value}`);
	lines.push("---", "# A quest", "", "Body stays put.");
	writeFileSync(join(questDir, "README.md"), lines.join("\n"));
}

const BASE = {
	id: "QEST-20260101-AAAAAA",
	kind: "quest",
	parent: "null",
	status: "active",
	priority: "active",
	rank: "1",
	started: "2026-01-01",
	updated: "2026-01-01",
};

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "quest-mutate-"));
	questDir = join(root, "QEST-20260101-AAAAAA");
	mkdirSync(questDir, { recursive: true });
	writeQuest(BASE);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("mutateQuestFrontMatter", () => {
	it("names this machine on a tree from before machines were named, while its folder is here", () => {
		const here = join(root, "a-tree");
		mkdirSync(here);
		const gone = join(root, "a-tree-elsewhere-or-gone");
		writeQuest({
			...BASE,
			trees: `\n  - path: ${here}\n    providerId: git-worktree\n  - path: ${gone}\n    providerId: git-worktree`,
		});

		const result = mutateQuestFrontMatter(questDir, (fm) => ({
			...fm,
			priority: "driving",
		}));

		expect(result).toMatchObject({ ok: true });
		if (!result.ok) return;
		expect(result.fm.trees?.map((tree) => tree.host)).toEqual([
			hostname(),
			undefined,
		]);
		expect(readFileSync(join(questDir, "README.md"), "utf8")).toContain(
			`host: ${hostname()}`,
		);
	});

	it("applies a valid field change and reports the diff", () => {
		const result = mutateQuestFrontMatter(questDir, (fm) => ({
			...fm,
			priority: "driving",
		}));

		expect(result).toMatchObject({ ok: true });
		if (!result.ok) return;
		expect(result.fm.priority).toBe("driving");
		expect(result.changes).toContainEqual({
			id: "QEST-20260101-AAAAAA",
			field: "priority",
			old: "active",
			new: "driving",
		});
		expect(readFileSync(join(questDir, "README.md"), "utf8")).toContain(
			"priority: driving",
		);
	});

	// A README crosses whole to every machine its quest is shared with,
	// so each needless write is one more version for another machine's
	// write to clash with: a day's second stamp changes nothing.
	it("writes the README only when its text changes", () => {
		const path = join(questDir, "README.md");
		mutateQuestFrontMatter(questDir, (fm) => fm);
		const stamped = readFileSync(path, "utf8");
		const long = new Date("2020-01-01T00:00:00Z");
		utimesSync(path, long, long);

		const again = mutateQuestFrontMatter(questDir, (fm) => fm);

		expect(again).toMatchObject({ ok: true, changes: [] });
		expect(stamped).not.toContain("updated: 2026-01-01");
		expect(readFileSync(path, "utf8")).toBe(stamped);
		expect(statSync(path).mtimeMs, "left as it was").toBe(long.getTime());
	});

	// A room's day is UTC's: for hours of every day it is a day ahead of
	// home, and a stamp that went back had each rewrite the README in turn.
	it("never puts updated back, so a machine a day behind writes nothing", () => {
		const path = join(questDir, "README.md");
		mutateQuestFrontMatter(questDir, (fm) => fm);
		const ahead = readFileSync(path, "utf8").replace(
			/^updated: .*$/m,
			"updated: 2999-01-01",
		);
		writeFileSync(path, ahead);
		const long = new Date("2020-01-01T00:00:00Z");
		utimesSync(path, long, long);

		const stamped = mutateQuestFrontMatter(questDir, (fm) => fm);

		expect(stamped).toMatchObject({ ok: true });
		expect(readFileSync(path, "utf8")).toBe(ahead);
		expect(statSync(path).mtimeMs, "left as it was").toBe(long.getTime());
	});

	it("refuses a transform that would produce an unreadable record", () => {
		const before = readFileSync(join(questDir, "README.md"), "utf8");
		const result = mutateQuestFrontMatter(questDir, (fm) => ({
			...fm,
			status: "parked" as QuestStatusCast,
		}));

		expect(result).toMatchObject({ ok: false });
		expect(readFileSync(join(questDir, "README.md"), "utf8")).toBe(before);
	});

	it("refuses an out-of-vocabulary priority", () => {
		const before = readFileSync(join(questDir, "README.md"), "utf8");
		const result = mutateQuestFrontMatter(questDir, (fm) => ({
			...fm,
			priority: "urgent" as QuestPriorityCast,
		}));

		expect(result).toMatchObject({ ok: false });
		expect(readFileSync(join(questDir, "README.md"), "utf8")).toBe(before);
	});

	it("refuses a non-integer rank", () => {
		const before = readFileSync(join(questDir, "README.md"), "utf8");
		const result = mutateQuestFrontMatter(questDir, (fm) => ({
			...fm,
			rank: Number.NaN,
		}));

		expect(result).toMatchObject({ ok: false });
		expect(readFileSync(join(questDir, "README.md"), "utf8")).toBe(before);
	});

	it("preserves the body and stamps updated by default", () => {
		const result = mutateQuestFrontMatter(questDir, (fm) => ({
			...fm,
			priority: "queued",
		}));

		expect(result).toMatchObject({ ok: true });
		const text = readFileSync(join(questDir, "README.md"), "utf8");
		expect(text).toContain("Body stays put.");
		expect(text).not.toContain("updated: 2026-01-01");
	});

	it("reports no changes for a no-op transform", () => {
		const result = mutateQuestFrontMatter(questDir, (fm) => fm);

		expect(result).toMatchObject({ ok: true });
		if (!result.ok) return;
		expect(result.changes).toEqual([]);
	});

	it("journals the diff when an op is named", () => {
		mutateQuestFrontMatter(questDir, (fm) => ({ ...fm, priority: "driving" }), {
			op: "drive",
			questsRoot: root,
		});

		const journal = readFileSync(
			join(root, ".structural-journal.jsonl"),
			"utf8",
		);
		expect(journal).toContain('"op":"drive"');
		expect(journal).toContain('"field":"priority"');
	});
});

// The cast mirrors the drift the write-time gate must catch: a caller
// forcing an out-of-vocabulary value past the type system.
type QuestStatusCast = "active";
type QuestPriorityCast = "active";
