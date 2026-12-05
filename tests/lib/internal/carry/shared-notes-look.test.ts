/**
 * A quest's shared notes where the store changes under the look that
 * writes them: what the look's own rule found is held, whatever the
 * store says of the fact by the time it is asked.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	sharedNotesPath,
	shareNotes,
} from "../../../../lib/internal/carry/shared-notes.ts";
import type { MemoryStore } from "../../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../../lib/memory/store.ts";

/** The notes' file's writes: how many were asked for, and which of them fail. */
const writes = vi.hoisted(() => ({ made: 0, failing: [] as number[] }));
vi.mock(
	"../../../../lib/internal/carry/beside-record.ts",
	async (importOriginal) => {
		const real =
			await importOriginal<
				typeof import("../../../../lib/internal/carry/beside-record.ts")
			>();
		return {
			...real,
			writeUnlessChanged: (
				...args: Parameters<typeof real.writeUnlessChanged>
			): boolean => {
				writes.made += 1;
				if (writes.failing.includes(writes.made)) {
					throw Object.assign(new Error("EACCES: permission denied"), {
						code: "EACCES",
					});
				}
				return real.writeUnlessChanged(...args);
			},
		};
	},
);

const QUEST = "QEST-20261204-LOOK01";
const SCOPE = { kind: "quest", id: QUEST } as const;
const WRITTEN = new Date("2026-12-04T09:00:00.000Z");
/** A GitHub token's shape, made here so no file holds one. */
const TOKEN = `github_pat_${"a1B2c3D4".repeat(4)}`;

let root: string;
let questDir: string;
let home: MemoryStore;
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "shared-notes-look-"));
	questDir = join(root, QUEST);
	mkdirSync(questDir);
	writeFileSync(join(questDir, "README.md"), "# A Quest\n");
	home = await openMemoryStore(":memory:");
	writes.made = 0;
	writes.failing = [];
});
afterEach(async () => {
	vi.restoreAllMocks();
	await home.close();
	rmSync(root, { recursive: true, force: true });
});

/** Every text the notes' file held when the store was next asked for its facts. */
function fileAtEachLook(): string[] {
	const seen: string[] = [];
	const path = sharedNotesPath(questDir, "optimus");
	const active = home.active.bind(home);
	vi.spyOn(home, "active").mockImplementation(async (scope) => {
		if (existsSync(path)) seen.push(readFileSync(path, "utf8"));
		return await active(scope);
	});
	return seen;
}

describe("a look whose store changes under it", () => {
	// The round on #2778, B: the file was withheld by what the store
	// answered as held, which leaves out a fact invalidated since the
	// look read it, so its note went out with its secret until the
	// next look wrote over it.
	it("writes no note of a fact its rule held that was invalidated before the store was asked", async () => {
		await home.retain({ scope: SCOPE, text: "clean" });
		const dirty = await home.retain({ scope: SCOPE, text: `uses ${TOKEN}` });
		const hold = home.hold.bind(home);
		vi.spyOn(home, "hold").mockImplementationOnce(async (holds) => {
			await home.invalidate(dirty.id);
			return await hold(holds);
		});
		const seen = fileAtEachLook();

		const shared = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		// Read after each write, the first among them.
		expect(seen.length).toBeGreaterThan(1);
		expect(seen.join("\n")).not.toContain(TOKEN);
		expect(shared, "the next look wrote what is left").toEqual({
			kind: "written",
			notes: 1,
		});
		expect(
			readFileSync(sharedNotesPath(questDir, "optimus"), "utf8"),
		).not.toContain(TOKEN);
	});

	// A fact the store no longer has can't be marked, so only what the
	// look's own rule found holds its note back.
	it("writes no note of a fact its rule held whose scope was dropped before it could be marked", async () => {
		await home.retain({ scope: SCOPE, text: `uses ${TOKEN}` });
		const hold = home.hold.bind(home);
		vi.spyOn(home, "hold").mockImplementationOnce(async (holds) => {
			await home.concludeScope(SCOPE, "drop");
			return await hold(holds);
		});
		const seen = fileAtEachLook();

		await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		expect(seen.length).toBeGreaterThan(0);
		expect(seen.join("\n")).not.toContain(TOKEN);
	});

	// The round on #2780, A: a fact marked before, for what this look's
	// rule doesn't find again (the tool it came from, a value another
	// session knew), was held only by what the store answered, which
	// left out a fact no longer active.
	it("writes no note of a fact marked before that was invalidated before the store was asked", async () => {
		await home.retain({ scope: SCOPE, text: "clean" });
		const marked = await home.retain({
			scope: SCOPE,
			text: "what another's tool said",
		});
		await home.hold([{ id: marked.id, reason: "reads-others" }]);
		const hold = home.hold.bind(home);
		vi.spyOn(home, "hold").mockImplementationOnce(async (holds) => {
			await home.invalidate(marked.id);
			return await hold(holds);
		});
		const seen = fileAtEachLook();

		const shared = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		expect(seen.length).toBeGreaterThan(1);
		expect(seen.join("\n")).not.toContain("another's tool");
		expect(shared, "the next look wrote what is left").toEqual({
			kind: "written",
			notes: 1,
		});
	});

	// The round on #2784, A: a mark was read through its fact, and a
	// scope dropped takes its facts with it, so the mark of a fact the
	// look had read was answered as none.
	it("writes no note of a fact marked before whose scope was dropped before the store was asked", async () => {
		const marked = await home.retain({
			scope: SCOPE,
			text: "what another's tool said",
		});
		await home.hold([{ id: marked.id, reason: "reads-others" }]);
		const hold = home.hold.bind(home);
		vi.spyOn(home, "hold").mockImplementationOnce(async (holds) => {
			await home.concludeScope(SCOPE, "drop");
			return await hold(holds);
		});
		const seen = fileAtEachLook();

		await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		expect(seen.length).toBeGreaterThan(0);
		expect(seen.join("\n")).not.toContain("another's tool");
	});

	// The same round's B: a mark changes no fact, so one made after the
	// look asked for its marks was seen by nothing, and the note stayed
	// until some later look.
	it("takes its notes back where a fact it wrote a note of was marked before its write", async () => {
		await home.retain({ scope: SCOPE, text: "clean" });
		const late = await home.retain({
			scope: SCOPE,
			text: "what another's tool said",
		});
		const asked = home.marked.bind(home);
		const marks = vi
			.spyOn(home, "marked")
			.mockImplementationOnce(async (ids) => {
				const before = await asked(ids);
				await home.hold([{ id: late.id, reason: "reads-others" }]);
				return before;
			});
		const looks = vi.spyOn(home, "active");

		const shared = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		expect(shared, "the same look held it").toEqual({
			kind: "held",
			facts: [late.id],
			reasons: [],
		});
		expect(
			readFileSync(sharedNotesPath(questDir, "optimus"), "utf8"),
		).not.toContain("another's tool");
		// One look: looking again would ask each a third time (the
		// round on #2792, B).
		expect(marks).toHaveBeenCalledTimes(2);
		expect(looks).toHaveBeenCalledTimes(2);
	});

	// The round on #2792, C: a late mark and a changed fact in one try,
	// its last, end behind, and the note is taken back all the same.
	it("leaves no note where it ends behind on a late mark and a fact kept meanwhile", async () => {
		await home.retain({ scope: SCOPE, text: "clean" });
		const late = await home.retain({
			scope: SCOPE,
			text: "what another's tool said",
		});
		const active = home.active.bind(home);
		let looks = 0;
		vi.spyOn(home, "active").mockImplementation(async (scope) => {
			looks += 1;
			if (looks % 2 === 0) {
				await home.retain({ scope: SCOPE, text: `kept meanwhile ${looks}` });
			}
			return await active(scope);
		});
		const asked = home.marked.bind(home);
		vi.spyOn(home, "marked").mockImplementation(async (ids) => {
			const before = await asked(ids);
			if (looks === 5 && before.length === 0) {
				await home.hold([{ id: late.id, reason: "reads-others" }]);
			}
			return before;
		});

		const shared = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		expect(shared).toEqual({ kind: "behind" });
		const text = readFileSync(sharedNotesPath(questDir, "optimus"), "utf8");
		expect(text).not.toContain("another's tool");
		expect(text).not.toContain("clean");
	});

	// The same round's A, and the round on #2793, B to D: the write
	// that takes the notes back may fail, and the look answered that
	// the file can't be written at once, with the note still in it.
	describe("whose write taking its notes back fails", () => {
		/** A look whose first write is followed by a mark, so its notes are to take back. */
		async function lookMarkedLate(): Promise<{
			shared: Awaited<ReturnType<typeof shareNotes>>;
			late: number;
			looks: number;
		}> {
			await home.retain({ scope: SCOPE, text: "clean" });
			const late = await home.retain({
				scope: SCOPE,
				text: "what another's tool said",
			});
			const looks = vi.spyOn(home, "active");
			const asked = home.marked.bind(home);
			vi.spyOn(home, "marked").mockImplementationOnce(async (ids) => {
				const before = await asked(ids);
				await home.hold([{ id: late.id, reason: "reads-others" }]);
				return before;
			});
			const shared = await shareNotes({
				store: home,
				quest: QUEST,
				questDir,
				machine: "optimus",
				now: () => WRITTEN,
				known: [],
			});
			return { shared, late: late.id, looks: looks.mock.calls.length };
		}

		it("tries it once more at once, and leaves no note", async () => {
			writes.failing = [2];

			const { shared, late, looks } = await lookMarkedLate();

			expect(shared).toEqual({ kind: "held", facts: [late], reasons: [] });
			expect(
				readFileSync(sharedNotesPath(questDir, "optimus"), "utf8"),
			).not.toContain("another's tool");
			expect(writes.made, "the file's writes").toBe(3);
			expect(looks, "one look, asking twice").toBe(2);
		});

		it("answers that the file can't be written where it fails twice, without looking again", async () => {
			writes.failing = [2, 3];

			const { shared, looks } = await lookMarkedLate();

			expect(shared).toEqual({
				kind: "unwritable",
				why: "the record can't be written (EACCES)",
				readOnly: true,
			});
			expect(writes.made, "the file's writes").toBe(3);
			expect(looks, "the one look's facts").toBe(1);
			// The limit that is left: the note stays until a later look.
			expect(
				readFileSync(sharedNotesPath(questDir, "optimus"), "utf8"),
			).toContain("another's tool");
		});
	});

	// The round on #2786, A: a late mark was answered by looking again,
	// and a look out of tries has no next look, so it ended behind with
	// the marked fact's note still in the file.
	it("leaves no note of a fact marked before its last try's write", async () => {
		await home.retain({ scope: SCOPE, text: "clean" });
		const late = await home.retain({
			scope: SCOPE,
			text: "what another's tool said",
		});
		// Two tries are spent on a fact another session keeps after each
		// write; each try asks for the quest's facts before and after.
		const active = home.active.bind(home);
		let looks = 0;
		vi.spyOn(home, "active").mockImplementation(async (scope) => {
			looks += 1;
			if (looks === 2 || looks === 4) {
				await home.retain({ scope: SCOPE, text: `kept meanwhile ${looks}` });
			}
			return await active(scope);
		});
		// The fourth write is the third try's, taking its notes back.
		writes.failing = [4];
		// The third try's marks are read, and then the fact is marked.
		const asked = home.marked.bind(home);
		vi.spyOn(home, "marked").mockImplementation(async (ids) => {
			const before = await asked(ids);
			if (looks === 5 && before.length === 0) {
				await home.hold([{ id: late.id, reason: "reads-others" }]);
			}
			return before;
		});

		const shared = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		// Its third try's write taking the notes back fails once too:
		// that write has a try of its own (the round on #2793, D).
		expect(writes.made, "three writes, the take-back and its second try").toBe(
			5,
		);
		expect(looks, "three tries, each asking twice").toBe(6);
		expect(
			readFileSync(sharedNotesPath(questDir, "optimus"), "utf8"),
		).not.toContain("another's tool");
		expect(shared).toEqual({ kind: "held", facts: [late.id], reasons: [] });
	});

	it("looks again where another session wrote the file before its notes could be taken back", async () => {
		await home.retain({ scope: SCOPE, text: "clean" });
		const late = await home.retain({
			scope: SCOPE,
			text: "what another's tool said",
		});
		const path = sharedNotesPath(questDir, "optimus");
		const asked = home.marked.bind(home);
		let asks = 0;
		vi.spyOn(home, "marked").mockImplementation(async (ids) => {
			asks += 1;
			const before = await asked(ids);
			if (asks === 1) {
				await home.hold([{ id: late.id, reason: "reads-others" }]);
			}
			// Asked after its first write: another session's write lands.
			if (asks === 2) writeFileSync(path, `${readFileSync(path, "utf8")}\n`);
			return before;
		});

		const shared = await shareNotes({
			store: home,
			quest: QUEST,
			questDir,
			machine: "optimus",
			now: () => WRITTEN,
			known: [],
		});

		expect(asks, "a second look").toBeGreaterThan(2);
		expect(readFileSync(path, "utf8")).not.toContain("another's tool");
		expect(shared).toEqual({ kind: "held", facts: [late.id], reasons: [] });
	});
});
