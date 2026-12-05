/**
 * How much of the record folder a reading opens. Every call reads the
 * whole folder, several times over, and on 5 December a Mac holding
 * 2,600 records, where opening a file costs about two milliseconds, took
 * 58 seconds for one release and half an hour for a listing. A record
 * whose file hasn't changed is not opened again, and a listing asks
 * once which of its trees already name it.
 */

import fs, {
	mkdirSync,
	mkdtempSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";

let root: string;
let cut: string;
const opened: string[] = [];
const readFile = fs.readFileSync;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "work-memory-reads-"));
	cut = join(root, "cut");
	opened.length = 0;
	// Counted where every module reads it: node's own export, which the
	// memory's import of it follows.
	fs.readFileSync = ((path: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
		if (typeof path === "string" && path.startsWith(cut)) opened.push(path);
		return Reflect.apply(readFile, fs, [path, ...rest]);
	}) as typeof fs.readFileSync;
	syncBuiltinESMExports();
});

afterEach(() => {
	fs.readFileSync = readFile;
	syncBuiltinESMExports();
	rmSync(root, { recursive: true, force: true });
});

/** A tree on disk under `key`, with what else its record says. */
function tree(key: string, more: Partial<HeldTree> = {}): HeldTree {
	// A real directory, since recall drops a record whose tree has gone.
	const path = join(root, key);
	mkdirSync(path, { recursive: true });
	return {
		identity: { key, shareable: true },
		path,
		providerId: "git",
		...more,
	};
}

/** A process that answers for itself, as a session's own does. */
const facts = { alive: () => true, startedAt: async () => 5000 };

it("opens a record again only once its file has changed", () => {
	const memory = createTreeMemory(cut);
	for (const key of ["one", "two", "three"]) memory.remember(tree(key));

	memory.recall();
	const first = opened.length;
	memory.recall();
	memory.recall();

	expect(first, "the first reading opens each record").toBe(3);
	expect(opened.length - first, "later readings open none again").toBe(0);

	memory.remember(tree("two", { usedAt: 7 }));
	opened.length = 0;
	const again = memory.recall();

	expect(opened, "only the record rewritten is opened").toEqual([
		join(cut, "two.json"),
	]);
	expect(again.find((one) => one.identity.key === "two")?.usedAt).toBe(7);
});

it("sees what another session wrote, though the file's size and time are as they were", () => {
	const ours = createTreeMemory(cut);
	const theirs = createTreeMemory(cut);
	ours.remember(tree("shared", { usedAt: 1111 }));
	const file = join(cut, "shared.json");
	const before = statSync(file);
	ours.recall();

	// A write that isn't an ask puts the record's time back, and this one
	// is the same length to the byte.
	theirs.remember(tree("shared", { usedAt: 2222 }));
	utimesSync(file, before.atime, before.mtime);

	expect(statSync(file).size, "the two records are one length").toBe(
		before.size,
	);
	expect(ours.recall()[0]?.usedAt, "the earlier record was read").toBe(2222);
});

it("hands each reading records of its own, so one changed in hand changes no other", () => {
	const memory = createTreeMemory(cut);
	memory.remember(tree("one", { owners: [{ pid: 1, startedAt: 1 }] }));

	const first = memory.recall()[0];
	(first?.owners as unknown[] | undefined)?.push({ pid: 2, startedAt: 2 });

	expect(memory.recall()[0]?.owners).toEqual([{ pid: 1, startedAt: 1 }]);
});

it("drops a record gone from the folder, and reads one written again at its name", () => {
	const memory = createTreeMemory(cut);
	memory.remember(tree("one"));
	memory.recall();

	rmSync(join(cut, "one.json"));
	expect(memory.recall(), "a record removed is still read").toEqual([]);

	writeFileSync(
		join(cut, "one.json"),
		JSON.stringify(tree("one", { usedAt: 9 })),
	);
	expect(memory.recall()[0]?.usedAt).toBe(9);
});

it("names the trees whose records already hold this session, in one reading for them all", async () => {
	const memory = createTreeMemory(cut, { sessions: () => ["this-session"] });
	const named = tree("named");
	const another = tree("another", { owners: [{ pid: 1, startedAt: 1 }] });
	const unsessioned = tree("unsessioned");
	await memory.rememberHeldByUs(named, facts);
	memory.remember(another);
	// Held by this process, as a record filed before sessions were kept.
	await createTreeMemory(cut).rememberHeldByUs(unsessioned, facts);
	memory.recall();
	opened.length = 0;

	const settled = await memory.namingUs([named, another, unsessioned], facts);

	expect(
		[...settled],
		"only a record naming this holder and its session",
	).toEqual([named.path]);
	expect(opened, "no record opened again to say so").toEqual([]);
});
