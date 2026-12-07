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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
	// A whole second, which every disk's clock can say exactly.
	const tick = new Date("2026-12-07T12:00:00Z");
	/** Write the file, dated `at`: by default the tick every case writes in. */
	const written = (text: string, at: Date = tick) => {
		writeFileSync(path, text);
		utimesSync(path, at, at);
	};
	/**
	 * Set the clock `ms` after the tick. Only the clock is the case's:
	 * the disk keeps its own time, so how long a run takes changes nothing.
	 */
	const clockAt = (ms: number) => vi.setSystemTime(tick.getTime() + ms);

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		dir = mkdtempSync(join(tmpdir(), "settled-"));
		path = join(dir, "one.json");
		parses = 0;
		kept = new Map();
	});

	afterEach(() => {
		vi.useRealTimers();
		rmSync(dir, { recursive: true, force: true });
	});

	it("parses once a file that has stood unwritten", async () => {
		written("first");
		clockAt(SETTLED_MS);

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses).toBe(1);
		expect(readStamped(kept, path, read), "kept as a stamped read's").toBe(
			"first",
		);
		expect(parses).toBe(1);
	});

	// Asked of a file already kept, where its stat is all that is asked
	// of the disk: the first ask's read would turn the thread by itself.
	it("asks after a kept file off the thread", async () => {
		written("first");
		clockAt(SETTLED_MS);
		await readSettledOff(kept, path, readOff);
		let turned = false;
		setImmediate(() => {
			turned = true;
		});

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses, "kept, not read again").toBe(1);
		expect(turned, "the thread turned while the file was asked after").toBe(
			true,
		);
	});

	// Written again in the tick of its last write, to the same length, it
	// would keep its stamp, and a parse kept before would stand for good.
	it("reads a file written lately at each ask, until it has stood", async () => {
		written("first");
		clockAt(SETTLED_MS - 1);

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses, "read at each ask").toBe(2);
		expect([...kept.keys()], "and nothing kept of it").toEqual([]);
		// Left as it is: only the clock moves on.
		clockAt(SETTLED_MS);

		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses, "read once more, and kept").toBe(3);
	});

	// A write that lands after the read, in the tick of the last, leaves
	// the stamp as it was. Were the clock asked once the read came back,
	// a thread held up past the wait would keep what the read saw, under
	// a stamp the later write shares, for good.
	it("keeps nothing of a file that came to stand only while it was read", async () => {
		written("first");
		clockAt(SETTLED_MS - 100);
		const heldUp = async (at: string) => {
			const text = await readOff(at);
			clockAt(SETTLED_MS + 100);
			return text;
		};

		expect(await readSettledOff(kept, path, heldUp)).toBe("first");
		expect([...kept.keys()], "nothing kept of it").toEqual([]);
		expect(await readSettledOff(kept, path, readOff)).toBe("first");
		expect(parses, "read again, and only now kept").toBe(2);
		expect([...kept.keys()]).toEqual([path]);
	});

	it("parses again a file that had stood once it is written in place", async () => {
		written("first");
		clockAt(SETTLED_MS);
		await readSettledOff(kept, path, readOff);
		written("other", new Date(tick.getTime() + SETTLED_MS));

		expect(await readSettledOff(kept, path, readOff)).toBe("other");
		expect(parses).toBe(2);
		expect([...kept.keys()], "the old parse gone with the old file").toEqual(
			[],
		);
	});

	it("keeps what an unreadable file read as, once it has stood", async () => {
		written(" ");
		clockAt(SETTLED_MS);

		expect(await readSettledOff(kept, path, readOff)).toBeUndefined();
		expect(await readSettledOff(kept, path, readOff)).toBeUndefined();
		expect(parses).toBe(1);
	});

	it("keeps nothing of a read that throws, and throws on", async () => {
		written("first");
		clockAt(SETTLED_MS);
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
		written("first");
		clockAt(SETTLED_MS);
		await readSettledOff(kept, path, readOff);
		rmSync(path);

		expect(
			await readSettledOff(kept, path, async () => "never read"),
		).toBeUndefined();
		expect([...kept.keys()]).toEqual([]);
	});
});
