import {
	mkdtempSync,
	readFileSync,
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
	SETTLED_MS,
} from "../../../../lib/internal/files/settled-read.ts";
import {
	readStamped,
	type Stamped,
} from "../../../../lib/internal/files/stamped-read.ts";

describe("a settled read", () => {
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
	/** Date the file back to when it has just stood long enough to keep. */
	const stood = () => {
		const then = new Date(Date.now() - SETTLED_MS);
		utimesSync(path, then, then);
	};

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "settled-"));
		path = join(dir, "one.json");
		parses = 0;
		kept = new Map();
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("parses once a file that has stood unwritten, off the thread", async () => {
		writeFileSync(path, "first");
		stood();
		let turned = false;
		setImmediate(() => {
			turned = true;
		});

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(turned, "the thread turned while the file was read").toBe(true);
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses).toBe(1);
		expect(readStamped(kept, path, read), "kept as a stamped read's").toBe(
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

	it("parses again a file that had stood once it is written in place", async () => {
		writeFileSync(path, "first");
		stood();
		await readSettledOff(kept, path, readOff);
		writeFileSync(path, "other");

		expect(await readSettledOff(kept, path, readOff)).toBe("other");
		expect(parses).toBe(2);
		expect([...kept.keys()], "the old parse gone with the old file").toEqual(
			[],
		);
	});

	it("keeps what an unreadable file read as, once it has stood", async () => {
		writeFileSync(path, " ");
		stood();

		expect(await readSettledOff(kept, path, readOff)).toBeUndefined();
		expect(await readSettledOff(kept, path, readOff)).toBeUndefined();
		expect(parses).toBe(1);
	});

	it("keeps nothing of a read that throws, and throws on", async () => {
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

	it("forgets a file gone since it was read", async () => {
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
