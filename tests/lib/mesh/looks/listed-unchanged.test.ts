/**
 * The looks listed off the thread, as every session's looks clock lists
 * them each minute: a look's file is read once, and again only once it
 * has changed, while the list says what the files say.
 */
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type Look,
	looksIn,
	looksListed,
	openLook,
	pointAt,
} from "../../../../lib/mesh/looks/looks.ts";

// Counted, so a case sees which look files a listing read.
vi.mock("node:fs/promises", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs/promises")>();
	return { ...real, readFile: vi.fn(real.readFile) };
});

let dir: string;
/** A folder beside the looks', for what a case takes out of theirs. */
let aside: string;
beforeEach(() => {
	// The clock stands still, so a file counts as written lately or as
	// left alone by the time a case gives it, however long a run takes.
	vi.useFakeTimers({ toFake: ["Date"] });
	dir = mkdtempSync(join(tmpdir(), "looks-listed-"));
	aside = mkdtempSync(join(tmpdir(), "looks-aside-"));
});
afterEach(() => {
	vi.useRealTimers();
	for (const one of [dir, aside]) rmSync(one, { recursive: true, force: true });
});

const who = { session: "S1", address: "AAA111", quest: "Q1" };
const t0 = new Date("2026-11-08T09:00:00Z");

/** Point at the file `name`, a minute after the look before it. */
function pointed(name: string, minutes: number): Look {
	return pointAt(
		dir,
		{
			kind: "file",
			target: `/notes/${name}.md`,
			title: name,
			why: "The plan changed since you read it.",
			ask: "Say whether it still reads right.",
		},
		who,
		new Date(t0.getTime() + minutes * 60_000),
	);
}

/** The file that keeps `look`. */
const fileOf = (look: Look): string => join(dir, `${look.id}.json`);

/**
 * Date each look file written lately a minute back, as a folder nothing
 * has written for a while holds it; one dated back already is left as
 * it is, since a new time would say it changed.
 */
function leftAlone(): void {
	const lately = Date.now() - 30_000;
	const then = new Date(Date.now() - 60_000);
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (name.endsWith(".json") && statSync(path).mtimeMs > lately)
			utimesSync(path, then, then);
	}
}

/** The look files read off the thread so far, by name, in order. */
function read(): string[] {
	return vi
		.mocked(readFile)
		.mock.calls.map(([path]) => String(path))
		.filter((path) => path.startsWith(dir))
		.map((path) => path.slice(dir.length + 1))
		.sort();
}

/** A look's file as the launcher writes it: in place, with `change`. */
function writtenInPlace(
	look: Look,
	change: Partial<Look>,
	path: string = fileOf(look),
): void {
	const kept: Record<string, unknown> = JSON.parse(readFileSync(path, "utf8"));
	writeFileSync(path, `${JSON.stringify({ ...kept, ...change }, null, 2)}\n`);
}

/**
 * Clear the look kept at `path` in place, leaving the file its inode,
 * time and size: `waiting` and `cleared` are as long as each other. So
 * only a listing that had let its parse go reads that it is cleared.
 */
function clearedUnseen(look: Look, path: string): void {
	const before = statSync(path);
	writtenInPlace(look, { state: "cleared" }, path);
	utimesSync(path, before.atime, before.mtime);
	const after = statSync(path);
	expect(
		[after.ino, after.mtimeMs, after.size],
		"the file's stamp says no change",
	).toEqual([before.ino, before.mtimeMs, before.size]);
}

/** Whether `value` and every part of it is frozen. */
function frozenThrough(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return true;
	return Object.isFrozen(value) && Object.values(value).every(frozenThrough);
}

describe("the looks listed off the thread", () => {
	// K205V7, 7 December: at home 1,061 look files were read 1,218 times
	// a second by some 69 sessions, and none had been written.
	it("reads no look file at a second listing of a folder left as it was", async () => {
		const looks = [pointed("one", 0), pointed("two", 1), pointed("three", 2)];
		writeFileSync(join(dir, "torn.json"), "{not json");
		leftAlone();

		const first = await looksListed(dir);
		const firstRead = read();
		const second = await looksListed(dir);

		expect(firstRead, "each file read once, the torn one too").toEqual(
			[...looks.map((look) => `${look.id}.json`), "torn.json"].sort(),
		);
		expect(read(), "nothing read again").toEqual(firstRead);
		expect(second, "the list as it was").toEqual(first);
		expect(second, "and as the files say").toEqual(looksIn(dir));
		expect(second.map((look) => look.title)).toEqual(["three", "two", "one"]);
	});

	it("reads again a look renamed in over its file, and no other", async () => {
		const one = pointed("one", 0);
		pointed("two", 1);
		leftAlone();
		await looksListed(dir);
		vi.mocked(readFile).mockClear();

		openLook(dir, one.id);
		leftAlone();
		const listed = await looksListed(dir);

		expect(read(), "the look opened").toEqual([`${one.id}.json`]);
		expect(listed.map((look) => `${look.title} ${look.state}`)).toEqual([
			"two waiting",
			"one opened",
		]);
		expect(listed).toEqual(looksIn(dir));
	});

	it("reads again a look written in place, as the launcher marks one", async () => {
		const one = pointed("one", 0);
		pointed("two", 1);
		leftAlone();
		await looksListed(dir);
		vi.mocked(readFile).mockClear();

		writtenInPlace(one, { state: "opened" });
		const listed = await looksListed(dir);

		expect(read(), "the look marked").toEqual([`${one.id}.json`]);
		expect(listed.map((look) => `${look.title} ${look.state}`)).toEqual([
			"two waiting",
			"one opened",
		]);
	});

	// A disk's clock ticks coarser than two writes can land, so a look
	// written in place twice in one tick, to the same length, keeps its
	// inode, its time and its size.
	it("reads again a look written since in the tick it was last written in", async () => {
		const one = pointed("one", 0);
		const tick = new Date(Math.floor(Date.now() / 1000) * 1000);
		utimesSync(fileOf(one), tick, tick);
		const before = statSync(fileOf(one));
		await looksListed(dir);

		writtenInPlace(one, { state: "cleared" });
		utimesSync(fileOf(one), tick, tick);
		const after = statSync(fileOf(one));
		const listed = await looksListed(dir);

		expect(
			[after.ino, after.mtimeMs, after.size],
			"the file's stamp says no change",
		).toEqual([before.ino, before.mtimeMs, before.size]);
		expect(listed.map((look) => look.state)).toEqual(["cleared"]);
	});

	it("lists a look pointed at since, reading it alone, and none whose file went", async () => {
		const one = pointed("one", 0);
		pointed("two", 1);
		leftAlone();
		await looksListed(dir);
		vi.mocked(readFile).mockClear();

		rmSync(fileOf(one));
		const three = pointed("three", 2);
		leftAlone();
		const listed = await looksListed(dir);

		expect(read(), "the new look").toEqual([`${three.id}.json`]);
		expect(listed.map((look) => look.title)).toEqual(["three", "two"]);
	});

	it("lists a look written again at a file that went and came back", async () => {
		const one = pointed("one", 0);
		leftAlone();
		await looksListed(dir);
		rmSync(fileOf(one));
		expect(await looksListed(dir), "gone").toEqual([]);

		pointed("one", 5);
		leftAlone();

		expect((await looksListed(dir)).map((look) => look.at)).toEqual([
			new Date(t0.getTime() + 5 * 60_000).toISOString(),
		]);
	});

	it("reads a torn file again only once it is written whole", async () => {
		const one = pointed("one", 0);
		const whole = readFileSync(fileOf(one), "utf8");
		writeFileSync(fileOf(one), whole.slice(0, 40));
		leftAlone();

		expect(await looksListed(dir), "torn").toEqual([]);
		expect(await looksListed(dir), "torn still").toEqual([]);
		expect(read(), "read once while it stood torn").toEqual([`${one.id}.json`]);
		writeFileSync(fileOf(one), whole);
		leftAlone();

		expect((await looksListed(dir)).map((look) => look.title)).toEqual(["one"]);
	});

	// A read that fails says nothing of what the file holds, so nothing
	// is kept of it: the next listing reads it, as every listing did.
	it("reads again at the next listing a look whose read failed", async () => {
		pointed("one", 0);
		leftAlone();
		vi.mocked(readFile).mockRejectedValueOnce(
			Object.assign(new Error("EIO: i/o error, read"), { code: "EIO" }),
		);

		expect(await looksListed(dir), "unread").toEqual([]);
		expect((await looksListed(dir)).map((look) => look.title)).toEqual(["one"]);
	});

	// What is kept is bounded by the folder: a listing lets go of every
	// parse whose file it no longer lists. A file can come back as the
	// file it was, so a parse held past its file would answer for it.
	it("lets go of a look whose file went, though it comes back the same file", async () => {
		const one = pointed("one", 0);
		pointed("two", 1);
		leftAlone();
		await looksListed(dir);
		const taken = join(aside, `${one.id}.json`);
		renameSync(fileOf(one), taken);
		expect(
			(await looksListed(dir)).map((look) => look.title),
			"gone",
		).toEqual(["two"]);

		clearedUnseen(one, taken);
		renameSync(taken, fileOf(one));

		expect(
			(await looksListed(dir)).map((look) => `${look.title} ${look.state}`),
		).toEqual(["two waiting", "one cleared"]);
	});

	it("lets go of a folder's looks once the folder went, though it comes back", async () => {
		const one = pointed("one", 0);
		leftAlone();
		await looksListed(dir);
		const away = join(aside, "looks");
		renameSync(dir, away);
		expect(await looksListed(dir), "its folder gone").toEqual([]);

		clearedUnseen(one, join(away, `${one.id}.json`));
		renameSync(away, dir);

		expect((await looksListed(dir)).map((look) => look.state)).toEqual([
			"cleared",
		]);
	});

	// Kept by the file's whole path: a file of the same name, and the
	// same file, in another folder is that folder's own to read.
	it("reads a look moved to another folder as that folder's own", async () => {
		const one = pointed("one", 0);
		leftAlone();
		await looksListed(dir);
		const moved = join(aside, `${one.id}.json`);
		renameSync(fileOf(one), moved);
		clearedUnseen(one, moved);

		expect((await looksListed(aside)).map((look) => look.state)).toEqual([
			"cleared",
		]);
		expect(await looksListed(dir), "and no longer the first's").toEqual([]);
	});

	// One parse answers every listing in the process, so none may change
	// it under the rest.
	it("answers looks that nothing listing them can change", async () => {
		pointAt(
			dir,
			{
				kind: "file",
				target: "/notes/asked.md",
				title: "asked",
				why: "The plan changed since you read it.",
				ask: "Say which way it goes.",
				choices: ["Keep It", "Roll It Back"],
			},
			who,
			t0,
		);
		const lately = await looksListed(dir);
		leftAlone();
		const kept = await looksListed(dir);

		expect(lately.map((look) => look.choices?.length)).toEqual([2]);
		expect(lately.every(frozenThrough), "read lately").toBe(true);
		expect(kept.every(frozenThrough), "and kept").toBe(true);
		expect(await looksListed(dir), "the same looks at each listing").toEqual(
			kept,
		);
	});
});
