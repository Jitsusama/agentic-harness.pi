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
import {
	createTreeBroker,
	type HeldTree,
} from "../../../lib/core/work/broker.ts";
import {
	createTreeMemory as memoryAt,
	type TreeMemory,
} from "../../../lib/core/work/memory.ts";

let root: string;
let cut: string;
const opened: string[] = [];
let listings = 0;
const readFile = fs.readFileSync;
const readDir = fs.readdirSync;

/**
 * A memory whose clock runs ten seconds on, so a record just written
 * reads as long unchanged and what it holds is kept.
 */
const createTreeMemory = (
	dir: string,
	known: { sessions?: () => readonly string[] } = {},
): TreeMemory => memoryAt(dir, { ...known, now: () => Date.now() + 10_000 });

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "work-memory-reads-"));
	cut = join(root, "cut");
	opened.length = 0;
	listings = 0;
	// Counted where every module reads it: node's own export, which the
	// memory's import of it follows.
	fs.readFileSync = ((path: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
		if (typeof path === "string" && path.startsWith(cut)) opened.push(path);
		return Reflect.apply(readFile, fs, [path, ...rest]);
	}) as typeof fs.readFileSync;
	fs.readdirSync = ((path: fs.PathLike, ...rest: unknown[]) => {
		if (path === cut) listings += 1;
		return Reflect.apply(readDir, fs, [path, ...rest]);
	}) as typeof fs.readdirSync;
	syncBuiltinESMExports();
});

afterEach(() => {
	fs.readFileSync = readFile;
	fs.readdirSync = readDir;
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

it("reads again a record changed where it stands, its size and written time put back", async () => {
	// Only when it last changed tells the two apart: the same file, as
	// long, and dated as it was.
	const memory = createTreeMemory(cut);
	memory.remember(tree("shared", { usedAt: 1111 }));
	const file = join(cut, "shared.json");
	// A whole second, which putting a time back can say exactly.
	const written = new Date(1_796_000_000_000);
	utimesSync(file, written, written);
	const before = statSync(file);
	memory.recall();
	// any time: past a tick of the disk's clock, which dates a change no
	// finer; within one the two would read as one, which is why a record
	// just written is never kept.
	await new Promise((resolve) => setTimeout(resolve, 30));

	writeFileSync(file, readFile(file, "utf8").replace("1111", "2222"));
	utimesSync(file, written, written);

	const after = statSync(file);
	expect(
		[after.ino, after.size, after.mtimeMs],
		"the same file, as long, dated as it was",
	).toEqual([before.ino, before.size, before.mtimeMs]);
	expect(memory.recall()[0]?.usedAt, "the earlier record was read").toBe(2222);
});

it("keeps nothing of a record written within the last seconds, so two writes in one tick are both read", () => {
	// The machine's own clock: every record here was just written.
	const memory = memoryAt(cut);
	memory.remember(tree("fresh"));

	memory.recall();
	opened.length = 0;
	memory.recall();

	expect(opened, "a record just written is opened each reading").toEqual([
		join(cut, "fresh.json"),
	]);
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
	listings = 0;

	const settled = await memory.namingUs([named, another, unsessioned], facts);

	expect(
		[...settled],
		"only a record naming this holder and its session",
	).toEqual([named.path]);
	expect(listings, "the folder is read once for them all").toBe(1);
	expect(opened, "no record opened again to say so").toEqual([]);
});

it("names no tree a removal has marked, which holding it must refuse", async () => {
	const memory = createTreeMemory(cut, { sessions: () => ["this-session"] });
	const going = tree("going");
	await memory.rememberHeldByUs(going, facts);
	const [held] = memory.recall();
	if (held === undefined) throw new Error("no record of the tree");
	memory.remember({
		...held,
		going: { by: { pid: 1, startedAt: 1 }, at: 1 },
	} as HeldTree);

	expect([...(await memory.namingUs([going], facts))]).toEqual([]);
});

it("holds in a listing's one reading each tree already naming this session, a tree filed twice once", async () => {
	const provider = {
		id: "git",
		specificity: 1,
		appliesTo: () => true,
		ensure: async () => {
			throw new Error("nothing is cut here");
		},
		release: async () => undefined,
	};
	const first = createTreeBroker({
		providers: () => [provider],
		memory: createTreeMemory(cut),
	});
	// The same tree under two keys, as World files one.
	const one = tree("one");
	const twin: HeldTree = {
		...one,
		identity: { key: "one-twin", shareable: true },
	};
	await first.used(one);
	await first.used(twin);
	// A broker of the same process that cut neither, as after a reload.
	const reloaded = createTreeBroker({
		providers: () => [provider],
		memory: createTreeMemory(cut),
	});

	const already = await reloaded.heldAlready([one, twin]);

	expect([...already]).toEqual([one.path]);
	expect(reloaded.cutHere(one.path), "held by the session now").toBe(true);
	expect(
		reloaded.held().filter((held) => held.path === one.path).length,
		"held once, though filed twice",
	).toBe(1);
	expect(
		[...(await createTreeBroker([provider]).heldAlready([one]))],
		"a broker with no memory settles none",
	).toEqual([]);
});

// What is held answers a folder once, by this session's own record of
// it, so a caller asking whose a folder is must be shown every record.
it("answers every record filed of a folder held once, the one another filed beside this session's included", async () => {
	const provider = {
		id: "git",
		specificity: 1,
		appliesTo: () => true,
		ensure: async () => {
			throw new Error("nothing is cut here");
		},
		release: async () => undefined,
	};
	const memory = createTreeMemory(cut);
	const one = tree("one");
	memory.remember({
		...one,
		identity: { key: "one-twin", shareable: false },
		providerId: "another",
	});
	const broker = createTreeBroker({ providers: () => [provider], memory });
	await broker.used(one);

	expect(
		broker.held().map((held) => held.identity.key),
		"held once",
	).toEqual(["one"]);
	expect(
		broker
			.filed()
			.map((held) => `${held.identity.key} by ${held.providerId}`)
			.sort(),
	).toEqual(["one by git", "one-twin by another"]);
	expect(
		createTreeBroker([provider]).filed(),
		"a broker with no memory has none filed",
	).toEqual([]);
});
