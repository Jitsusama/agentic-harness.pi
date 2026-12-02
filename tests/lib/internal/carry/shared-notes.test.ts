/**
 * A quest's shared notes: its facts written beside its record by the
 * machine that keeps them, and taken up by a machine the quest was
 * shared with, each once and one way.
 */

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
import { ATTACHMENT_LIMITS } from "../../../../lib/core/internal/quest/record.ts";
import {
	SHARED_NOTES_MOST,
	type SharedNotes,
	sharedNotesPath,
	shareNotes,
	takeSharedNotes,
} from "../../../../lib/internal/carry/shared-notes.ts";
import type { MemoryStore } from "../../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../../lib/memory/store.ts";

const QUEST = "QEST-20261202-SHARE1";
const OTHER = "QEST-20261202-SHARE2";
const SCOPE = { kind: "quest", id: QUEST } as const;
const WRITTEN = new Date("2026-12-02T09:00:00.000Z");
/** A GitHub token's shape, made here so no file holds one. */
const TOKEN = `github_pat_${"a1B2c3D4".repeat(4)}`;

let root: string;
let questDir: string;
let home: MemoryStore;
let room: MemoryStore;
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "shared-notes-"));
	questDir = join(root, QUEST);
	mkdirSync(questDir);
	writeFileSync(join(questDir, "README.md"), "# A Quest\n");
	home = await openMemoryStore(":memory:");
	room = await openMemoryStore(":memory:");
});
afterEach(async () => {
	await home.close();
	await room.close();
	rmSync(root, { recursive: true, force: true });
});

/** Writes the home's notes as `optimus`, with nothing known to be a secret. */
function share(store: MemoryStore = home, machine = "optimus") {
	return shareNotes({
		store,
		quest: QUEST,
		questDir,
		machine,
		now: () => WRITTEN,
		known: [],
	});
}

/** Takes the notes into `store` as `machine`. */
function take(store: MemoryStore = room, machine = "room-4") {
	return takeSharedNotes({ store, quest: QUEST, questDir, machine });
}

/** The file as it stands, as text; undefined where there is none. */
function fileText(): string | undefined {
	try {
		return readFileSync(sharedNotesPath(questDir), "utf8");
	} catch {
		// No file: the caller asserts on that.
		return undefined;
	}
}

/** Puts `value` where the notes are kept, as another hand might. */
function plant(value: unknown): void {
	const path = sharedNotesPath(questDir);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		typeof value === "string" ? value : JSON.stringify(value),
	);
}

/** A file as `machine` would have written it. */
function fileOf(machine: string, notes: SharedNotes["notes"]): SharedNotes {
	return { quest: QUEST, machine, written: WRITTEN.toISOString(), notes };
}

describe("a quest's notes, written beside its record", () => {
	it("are its own facts with their tags and source, under the machine that wrote them, and nothing of another scope", async () => {
		await home.retain({
			scope: SCOPE,
			text: "the gate is host-gate.sh",
			tags: ["gate"],
			source: "Joel, 1 Dec 16:30",
		});
		await home.retain({ scope: SCOPE, text: "the lock is held by FEC87W" });
		await home.retain({
			scope: { kind: "quest", id: OTHER },
			text: "not ours",
		});
		await home.retain({ scope: { kind: "global" }, text: "everyone's" });
		await home.retain({
			scope: { kind: "project", path: "/somewhere" },
			text: "a project's",
		});

		const shared = await share();

		expect(shared).toEqual({ kind: "written", notes: 2 });
		expect(sharedNotesPath(questDir)).toBe(
			join(questDir, "attachments", "notes-for-rooms.json"),
		);
		expect(JSON.parse(fileText() ?? "")).toEqual({
			quest: QUEST,
			machine: "optimus",
			written: "2026-12-02T09:00:00.000Z",
			notes: [
				{
					text: "the gate is host-gate.sh",
					tags: ["gate"],
					source: "Joel, 1 Dec 16:30",
				},
				{ text: "the lock is held by FEC87W", tags: [] },
			],
		});
	});

	it("are left as they are while the quest's facts are the same, and written anew once one goes", async () => {
		const kept = await home.retain({ scope: SCOPE, text: "stays" });
		const gone = await home.retain({ scope: SCOPE, text: "goes" });
		await share();
		const first = fileText();

		const again = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => new Date("2026-12-03T00:00:00.000Z"),
			known: [],
		});
		expect(again).toEqual({ kind: "unchanged" });
		expect(fileText(), "a later look changes not even its time").toBe(first);

		await home.invalidate(gone.id);
		expect(await share()).toEqual({ kind: "written", notes: 1 });
		const notes = (JSON.parse(fileText() ?? "") as SharedNotes).notes;
		expect(notes.map((note) => note.text)).toEqual([kept.text]);
	});

	it("write nothing for a quest that keeps nothing", async () => {
		expect(await share()).toEqual({ kind: "nothing" });
		expect(fileText()).toBeUndefined();
	});

	it.each([
		[
			"by its shape",
			`the token is ${TOKEN}`,
			[] as { name: string; value: string }[],
			"GitHub token",
		],
		[
			"as a value this machine holds",
			"the door opens with correct-horse-battery-staple-91",
			[{ name: "DOOR_TOKEN", value: "correct-horse-battery-staple-91" }],
			"DOOR_TOKEN",
		],
	])(
		"are held whole, as they were, while a fact reads as holding a credential %s",
		async (_how, text, known, kind) => {
			await home.retain({ scope: SCOPE, text: "clean" });
			await share();
			const before = fileText();
			const dirty = await home.retain({ scope: SCOPE, text });
			await home.retain({ scope: SCOPE, text: "also clean" });

			const shared = await shareNotes({
				store: home,
				quest: QUEST,
				questDir,
				machine: "optimus",
				known,
			});

			expect(shared.kind).toBe("held");
			if (shared.kind !== "held") return;
			expect(shared.facts, "the fact is named by its id").toEqual([dirty.id]);
			expect(shared.kinds.join(" ")).toContain(kind);
			expect(
				fileText(),
				"neither the credential nor the clean fact kept after it is written",
			).toBe(before);
		},
	);

	it("are held for a credential in a fact's source or tags too", async () => {
		const inSource = await home.retain({
			scope: SCOPE,
			text: "clean",
			source: `read with ${TOKEN}`,
		});
		const inTag = await home.retain({
			scope: SCOPE,
			text: "clean too",
			tags: [TOKEN],
		});

		const shared = await share();

		expect(shared.kind === "held" && shared.facts).toEqual([
			inSource.id,
			inTag.id,
		]);
		expect(fileText()).toBeUndefined();
	});

	it("leave another machine's file as it is", async () => {
		const theirs = fileOf("penelope", [{ text: "kept on penelope", tags: [] }]);
		plant(theirs);
		const before = fileText();
		await home.retain({ scope: SCOPE, text: "kept here" });

		expect(await share()).toEqual({ kind: "theirs", machine: "penelope" });
		expect(fileText()).toBe(before);
	});

	it("write over a file nothing can be read from", async () => {
		plant("{ not json");
		await home.retain({ scope: SCOPE, text: "kept here" });

		expect(await share()).toEqual({ kind: "written", notes: 1 });
		expect((JSON.parse(fileText() ?? "") as SharedNotes).machine).toBe(
			"optimus",
		);
	});

	it("say there is nowhere to write for a quest with no record here", async () => {
		await home.retain({ scope: SCOPE, text: "kept here" });
		rmSync(join(questDir, "README.md"));

		const shared = await share();

		expect(shared).toEqual({
			kind: "nowhere",
			why: "the quest has no record here",
		});
		expect(fileText()).toBeUndefined();
	});

	it("say so, and fail nothing, where the record can't be written", async () => {
		await home.retain({ scope: SCOPE, text: "kept here" });
		// A file where the attachments folder goes: nothing can be made in it.
		writeFileSync(join(questDir, "attachments"), "in the way");

		const shared = await share();

		expect(shared.kind).toBe("nowhere");
		expect(shared.kind === "nowhere" && shared.why).toMatch(
			/^the record can't be written \(E[A-Z]+\)$/,
		);
	});

	it("are not written past what an attachment may be", async () => {
		await home.retain({
			scope: SCOPE,
			text: "x".repeat(ATTACHMENT_LIMITS.textBytes),
		});

		const shared = await share();

		expect(shared.kind).toBe("too-many");
		expect(shared.kind === "too-many" && shared.why).toMatch(
			/^they come to \d+ bytes, past the 1048576 an attachment may be$/,
		);
		expect(fileText()).toBeUndefined();
	});
});

describe("a quest's notes, taken from beside its record", () => {
	it("are added where another machine wrote them, each once, with their tags and source", async () => {
		await home.retain({
			scope: SCOPE,
			text: "Joel wants parity",
			tags: ["aim"],
			source: "Joel, 2 Dec 00:00",
		});
		await home.retain({ scope: SCOPE, text: "the room is room 4" });
		await share();
		await room.retain({ scope: SCOPE, text: "the room is room 4" });

		const first = await take();
		const again = await take();

		expect(first).toEqual({ kind: "taken", added: 1, of: 2, from: "optimus" });
		expect(again).toEqual({ kind: "taken", added: 0, of: 2, from: "optimus" });
		const facts = await room.active(SCOPE);
		expect(facts.map((fact) => [fact.text, fact.tags, fact.source])).toEqual([
			["the room is room 4", [], undefined],
			["Joel wants parity", ["aim"], "Joel, 2 Dec 00:00"],
		]);
		expect(await room.active({ kind: "quest", id: OTHER })).toEqual([]);
	});

	it("are not taken back by the machine that wrote them, so a fact it forgot stays forgotten", async () => {
		const forgotten = await home.retain({ scope: SCOPE, text: "no longer so" });
		await share();
		await home.invalidate(forgotten.id);

		expect(await take(home, "optimus")).toEqual({ kind: "ours" });
		expect(await home.active(SCOPE)).toEqual([]);
	});

	it("leave the home's file as it is when the machine that took them keeps a fact of its own", async () => {
		await home.retain({ scope: SCOPE, text: "kept at home" });
		await share();
		const before = fileText();
		await take();
		await room.retain({ scope: SCOPE, text: "kept on the room" });

		expect(await share(room, "room-4")).toEqual({
			kind: "theirs",
			machine: "optimus",
		});
		expect(fileText()).toBe(before);
	});

	it("find nothing where the record holds no notes", async () => {
		expect(await take()).toEqual({ kind: "none" });
	});

	it.each([
		["text that isn't JSON", "{ not json", "it isn't JSON"],
		["a list", [], "it isn't an object"],
		[
			"another quest's notes",
			{ ...fileOf("optimus", []), quest: OTHER },
			"it names another quest, or none",
		],
		[
			"notes that name no machine",
			{ ...fileOf("optimus", []), machine: "-rf /" },
			"it names no machine",
		],
		[
			"notes that don't say when",
			{ quest: QUEST, machine: "optimus", notes: [] },
			"it doesn't say when",
		],
		[
			"no list of notes",
			{ ...fileOf("optimus", []), notes: { text: "one" } },
			"it holds no list of notes",
		],
		[
			"one note that isn't a note, among good ones",
			{
				...fileOf("optimus", []),
				notes: [
					{ text: "good", tags: [] },
					{ text: "no tags" },
					{ text: "good too", tags: [] },
				],
			},
			"one of its notes isn't a note",
		],
		[
			"more notes than a file may hold",
			{
				...fileOf("optimus", []),
				notes: Array.from({ length: SHARED_NOTES_MOST + 1 }, (_, at) => ({
					text: `note ${at}`,
					tags: [],
				})),
			},
			`it holds ${SHARED_NOTES_MOST + 1} notes, past the ${SHARED_NOTES_MOST} a file may`,
		],
	])("are dropped whole when the file is %s", async (_what, planted, why) => {
		plant(planted);

		expect(await take()).toEqual({ kind: "dropped", why });
		expect(await room.active(SCOPE), "nothing of it is taken").toEqual([]);
	});

	it("are dropped whole when the file is larger than an attachment may be, unread", async () => {
		const large = fileOf("optimus", [
			{ text: "x".repeat(ATTACHMENT_LIMITS.textBytes), tags: [] },
		]);
		plant(large);

		const taken = await take();

		expect(taken.kind === "dropped" && taken.why).toMatch(
			/^it is \d+ bytes, past the 1048576 an attachment may be$/,
		);
		expect(await room.active(SCOPE)).toEqual([]);
	});
});
