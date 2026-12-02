/**
 * A session's part in its quest's shared notes: what it says of a
 * write and of a taking, what it logs to the quest and how often, and
 * that neither fails the tool that asked.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createSharing,
	questRecordOf,
	type Sharing,
} from "../../../extensions/memory-integration/shared.ts";
import { sharedNotesPath } from "../../../lib/internal/carry/shared-notes.ts";
import { dataDir } from "../../../lib/internal/paths.ts";
import type { MemoryStore } from "../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../lib/memory/store.ts";

const QUEST = "QEST-20261202-SHARE3";
const SCOPE = { kind: "quest", id: QUEST } as const;
/** A GitHub token's shape, made here so no file holds one. */
const TOKEN = `github_pat_${"a1B2c3D4".repeat(4)}`;

/** A session whose log's last quest entry names `quest`, or none. */
function sessionOn(quest: string | undefined): ExtensionContext {
	const entries =
		quest === undefined
			? []
			: [
					{
						type: "custom",
						customType: "quest-workflow",
						data: { questId: quest },
					},
				];
	return {
		cwd: "/work",
		sessionManager: { getEntries: () => entries },
	} as unknown as ExtensionContext;
}

let root: string;
let questDir: string;
let store: MemoryStore;
let logged: string[];
let sharing: Sharing;
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "sharing-"));
	questDir = join(root, QUEST);
	mkdirSync(questDir);
	writeFileSync(join(questDir, "README.md"), "# A Quest\n");
	store = await openMemoryStore(":memory:");
	logged = [];
	sharing = createSharing({
		record: async () => ({ quest: QUEST, dir: questDir }),
		machine: () => "room-4",
		log: (dir, line) => {
			logged.push(`${dir === questDir ? "quest" : dir}: ${line}`);
		},
	});
});
afterEach(async () => {
	await store.close();
	rmSync(root, { recursive: true, force: true });
});

/** Puts notes beside the record as `machine` would have written them. */
function plant(machine: string, texts: readonly string[]): void {
	const path = sharedNotesPath(questDir);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		JSON.stringify({
			quest: QUEST,
			machine,
			written: "2026-12-02T09:00:00.000Z",
			notes: texts.map((text) => ({ text, tags: [] })),
		}),
	);
}

const ctx = sessionOn(QUEST);

describe("a session's sharing of its quest's notes", () => {
	it("says nothing of a write that went well, and logs nothing", async () => {
		await store.retain({ scope: SCOPE, text: "kept here" });

		expect(await sharing.share(store, ctx)).toBeUndefined();
		expect(logged).toEqual([]);
	});

	it("names the facts that hold the notes back, and logs it to the quest once while it stands", async () => {
		const first = await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });
		const second = await store.retain({ scope: SCOPE, text: `two ${TOKEN}` });
		const says = `This quest's notes for other machines were not written: facts #${first.id}, #${second.id} read as holding a credential (GitHub token). Amend or invalidate each with memory_edit, and the notes are written at the next change.`;

		expect(await sharing.share(store, ctx)).toBe(says);
		expect(await sharing.share(store, ctx), "said at every write").toBe(says);
		expect(logged, "logged once").toEqual([`quest: ${says}`]);
	});

	it("logs the same trouble anew once it was mended and came back", async () => {
		const dirty = await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });
		const first = await sharing.share(store, ctx);
		await store.edit(dirty.id, { text: "clean now" });
		expect(await sharing.share(store, ctx), "mended").toBeUndefined();

		await store.edit(dirty.id, { text: `one ${TOKEN}` });
		const again = await sharing.share(store, ctx);

		expect(again).toContain(`fact #${dirty.id} reads as holding a credential`);
		expect(again, "the same words as before").toBe(first);
		expect(logged).toEqual([`quest: ${first}`, `quest: ${first}`]);
	});

	it("says how many notes it took and from where, and nothing the second time", async () => {
		plant("optimus", ["Joel wants parity", "the room is room 4"]);

		expect(await sharing.take(store, ctx)).toBe(
			"Took 2 of the 2 notes this quest's sessions kept on optimus.",
		);
		expect(await sharing.take(store, ctx)).toBeUndefined();
		expect(logged, "a taking that went well logs nothing").toEqual([]);
		expect((await store.active(SCOPE)).map((fact) => fact.text)).toEqual([
			"Joel wants parity",
			"the room is room 4",
		]);
	});

	it("says a file it dropped whole, and logs that once", async () => {
		const path = sharedNotesPath(questDir);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, "{ not json");
		const says =
			"This quest's notes from another machine were not taken: the file beside its record was dropped whole, since it isn't JSON.";

		expect(await sharing.take(store, ctx)).toBe(says);
		expect(await sharing.take(store, ctx)).toBe(says);
		expect(logged).toEqual([`quest: ${says}`]);
	});

	it("keeps a taking's trouble logged once, however many writes go well between", async () => {
		const path = sharedNotesPath(questDir);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, "[]");

		await sharing.take(store, ctx);
		await sharing.share(store, ctx);
		await sharing.take(store, ctx);

		expect(logged.length).toBe(1);
	});

	it("does nothing for a session on no quest", async () => {
		const off = createSharing({
			record: async () => undefined,
			machine: () => "room-4",
			log: (_dir, line) => {
				logged.push(line);
			},
		});
		await store.retain({ scope: SCOPE, text: "kept here" });

		expect(await off.share(store, ctx)).toBeUndefined();
		expect(await off.take(store, ctx)).toBeUndefined();
		expect(logged).toEqual([]);
	});

	it("still says what went wrong where the quest's log can't be written", async () => {
		const unlogged = createSharing({
			record: async () => ({ quest: QUEST, dir: questDir }),
			machine: () => "room-4",
			log: () => {
				throw new Error("EROFS: read-only file system");
			},
		});
		await store.retain({ scope: SCOPE, text: `one ${TOKEN}` });

		expect(await unlogged.share(store, ctx)).toContain("were not written");
	});

	it("says a failure of the store in the tool's answer, and throws nothing", async () => {
		const broken = {
			...store,
			active: vi.fn(async () => {
				throw new Error("database is locked.");
			}),
		} as MemoryStore;
		plant("optimus", ["Joel wants parity"]);

		expect(await sharing.take(broken, ctx)).toBe(
			"This quest's notes from another machine were not taken: database is locked.",
		);
		rmSync(sharedNotesPath(questDir));
		expect(await sharing.share(broken, ctx)).toBe(
			"This quest's notes for other machines were not written: database is locked.",
		);
		expect(logged.length).toBe(2);
	});
});

describe("where a session's quest keeps its record", () => {
	beforeEach(() => {
		vi.stubEnv("XDG_CONFIG_HOME", join(root, "config"));
		vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	});
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("is the quest's folder among this machine's quests", async () => {
		expect(await questRecordOf(sessionOn(QUEST))).toEqual({
			quest: QUEST,
			dir: join(dataDir("quest-workflow"), "quests", QUEST),
		});
		expect(dataDir("quest-workflow").startsWith(join(root, "data"))).toBe(true);
	});

	it("is where the config says quests are kept, when it says", async () => {
		const config = join(root, "config", "pi", "agentic-harness.pi");
		mkdirSync(config, { recursive: true });
		writeFileSync(
			join(config, "config.json"),
			JSON.stringify({
				version: 1,
				sections: { "quest-workflow": { questsRoot: join(root, "elsewhere") } },
			}),
		);

		expect((await questRecordOf(sessionOn(QUEST)))?.dir).toBe(
			join(root, "elsewhere", QUEST),
		);
	});

	it("is nowhere for a session on no quest, or where the config can't be read", async () => {
		expect(await questRecordOf(sessionOn(undefined))).toBeUndefined();

		const config = join(root, "config", "pi", "agentic-harness.pi");
		mkdirSync(config, { recursive: true });
		writeFileSync(join(config, "config.json"), "{ not json");
		expect(await questRecordOf(sessionOn(QUEST))).toBeUndefined();
	});
});
