import {
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	readSettledOff,
	readStamped,
	readStampedOff,
	SETTLED_MS,
	type Stamped,
} from "../../../../lib/internal/files/stamped-read.ts";

describe("a stamped read", () => {
	let dir: string;
	let path: string;
	let parses: number;
	let kept: Map<string, Stamped<string>>;
	// A blank file stands for a torn one, which reads as nothing.
	const parse = (text: string) => {
		parses += 1;
		return text.trim() === "" ? undefined : text.trim();
	};
	const read = (at: string) => parse(readFileSync(at, "utf8"));
	const readOff = async (at: string) => parse(await readFile(at, "utf8"));

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "stamped-"));
		path = join(dir, "one.json");
		parses = 0;
		kept = new Map();
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("parses a file once while it stays the file it was", () => {
		writeFileSync(path, "first");

		expect(readStamped(kept, path, read)).toBe("first");
		expect(readStamped(kept, path, read)).toBe("first");
		expect(parses).toBe(1);
	});

	it("parses again once a new file is renamed in", () => {
		writeFileSync(path, "first");
		readStamped(kept, path, read);
		writeFileSync(join(dir, "next.tmp"), "second");
		renameSync(join(dir, "next.tmp"), path);

		expect(readStamped(kept, path, read)).toBe("second");
		expect(parses).toBe(2);
	});

	it("keeps what an unreadable file read as, until it changes", () => {
		writeFileSync(path, " ");

		expect(readStamped(kept, path, read)).toBeUndefined();
		expect(readStamped(kept, path, read)).toBeUndefined();
		expect(parses).toBe(1);
	});

	it("forgets a file gone since it was read", () => {
		writeFileSync(path, "first");
		readStamped(kept, path, read);
		rmSync(path);

		expect(readStamped(kept, path, () => "never read")).toBeUndefined();
		expect([...kept.keys()]).toEqual([]);
	});

	it("reads off the thread as it reads on it, sharing what each kept", async () => {
		writeFileSync(path, "first");
		let turned = false;
		setImmediate(() => {
			turned = true;
		});

		const off = await readStampedOff(kept, path, readOff);

		expect(turned, "the thread turned while the file was read").toBe(true);
		expect(off).toBe("first");
		expect(readStamped(kept, path, read)).toBe("first");
		expect(parses).toBe(1);
		rmSync(path);
		expect(
			await readStampedOff(kept, path, async () => "never read"),
		).toBeUndefined();
		expect([...kept.keys()]).toEqual([]);
	});

	/** Date the file back to when it has just stood long enough to keep. */
	const stood = () => {
		const then = new Date(Date.now() - SETTLED_MS);
		utimesSync(path, then, then);
	};

	it("keeps off the thread the parse of a file that has stood unwritten", async () => {
		writeFileSync(path, "first");
		stood();

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses).toBe(1);
		expect(readStamped(kept, path, read), "shared with a read on it").toBe(
			"first",
		);
		expect(parses).toBe(1);
	});

	// Written again in the tick of its last write, to the same length, it
	// would keep its stamp, and a parse kept before would stand for good.
	it("reads a file written lately at each ask, until it has stood", async () => {
		writeFileSync(path, "first");

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses, "read at each ask").toBe(2);
		expect([...kept.keys()], "and nothing kept of it").toEqual([]);
		stood();

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses, "read once more, and kept").toBe(3);
	});

	it("reads again a settled file once it is written in place", async () => {
		writeFileSync(path, "first");
		stood();
		await readSettledOff(kept, path, readOff);
		writeFileSync(path, "other");

		expect(await readSettledOff(kept, path, readOff)).toBe("other");
		expect(parses).toBe(2);
	});

	it("keeps nothing of a settled read that throws, and throws on", async () => {
		writeFileSync(path, "first");
		stood();
		const failing = async (): Promise<string | undefined> => {
			throw new Error("unreadable now");
		};

		await expect(readSettledOff(kept, path, failing)).rejects.toThrow(
			"unreadable now",
		);
		expect([...kept.keys()]).toEqual([]);
		expect(await readSettledOff(kept, path, readOff), "read at the next").toBe(
			"first",
		);
	});

	it("forgets a settled file gone since it was read", async () => {
		writeFileSync(path, "first");
		stood();
		await readSettledOff(kept, path, readOff);
		rmSync(path);

		expect(
			await readSettledOff(kept, path, async () => "never read"),
		).toBeUndefined();
		expect([...kept.keys()]).toEqual([]);
	});
});
