/**
 * How asking what a carry's records say of a session reads the
 * scratch root (lib/internal/carry/closed-here.ts): it is listed
 * once, whatever the records then say, and a root that can't be
 * looked at or listed, for any reason but not being there, fails the
 * asking, since it says nothing either way. A standing carry's done
 * file is read once too, and a second time only where the session's
 * log alone says it is back.
 */

import {
	accessSync,
	chmodSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endingHere } from "../../../../lib/internal/carry/closed-here.ts";
import {
	arrived,
	asked,
	done,
	LEFT,
	SESSION,
	stampOf,
} from "./support/failed-carry.ts";

// Counted, and made to fail once, so a case sees how the root is read.
vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	return {
		...real,
		accessSync: vi.fn(real.accessSync),
		readdirSync: vi.fn(real.readdirSync),
	};
});

const read = vi.hoisted(() => ({ files: [] as string[] }));

// Each done file read whole, by the one reader that opens them.
vi.mock("../../../../lib/internal/carry/handover.ts", async (original) => {
	const real =
		await original<
			typeof import("../../../../lib/internal/carry/handover.ts")
		>();
	return {
		...real,
		readHandover: (path: string, sure?: boolean) => {
			read.files.push(path);
			return real.readHandover(path, sure);
		},
	};
});

let workspaces: string;
let logs: string;
beforeEach(() => {
	workspaces = mkdtempSync(join(tmpdir(), "closed-here-listed-"));
	logs = mkdtempSync(join(tmpdir(), "closed-here-listed-logs-"));
	vi.mocked(readdirSync).mockClear();
	vi.mocked(accessSync).mockClear();
	read.files.length = 0;
});
afterEach(() => {
	rmSync(workspaces, { recursive: true, force: true });
	rmSync(logs, { recursive: true, force: true });
});

/** Every folder listed so far, in order. */
const listed = (): string[] =>
	vi.mocked(readdirSync).mock.calls.map(([path]) => String(path));

/** How many times the scratch root has been listed so far. */
const listings = (): number =>
	listed().filter((path) => path === workspaces).length;

/** How many times the done file at `path` has been read whole so far. */
const reads = (path: string): number =>
	read.files.filter((file) => file === path).length;

/** An error the filesystem gives with `code`. */
const failure = (code: string): Error =>
	Object.assign(new Error(`${code}: made up`), { code });

/** The session's log here, holding a message stamped at `at`. */
function logged(at: number): string {
	const log = join(logs, `${SESSION}.jsonl`);
	const line = JSON.stringify({
		type: "message",
		timestamp: stampOf(at),
		message: { role: "user" },
	});
	writeFileSync(log, `${line}\n`);
	return log;
}

describe("the scratch root, asked of a session heard to end here", () => {
	it("is listed once for a session never carried from here", () => {
		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("ended");
		expect(listings()).toBe(1);
	});

	it("is listed once for a session a carry closes still", () => {
		done(workspaces, LEFT);

		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("carried");
		expect(listings()).toBe(1);
	});

	it("is listed once for a session that came back", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 30_000);

		expect(endingHere(asked(workspaces), LEFT + 20_000)).toBe("back");
		expect(listings()).toBe(1);
	});

	it("is listed once where its log holds nothing since it left", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT - 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("carried");
		expect(listings()).toBe(1);
	});

	it("is listed once where its log alone says it is back", () => {
		done(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
		expect(listings()).toBe(1);
	});
});

describe("the done file of a carry that stands", () => {
	// A handover takes files from fenced commands, and a done file may
	// be as large as a share takes.
	it("is read once for a session a carry closes still", () => {
		const file = done(workspaces, LEFT);

		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("carried");
		expect(reads(file)).toBe(1);
	});

	it("is read once for a session that came back", () => {
		const file = done(workspaces, LEFT);
		arrived(workspaces, LEFT + 30_000);

		expect(endingHere(asked(workspaces), LEFT + 40_000)).toBe("ended");
		expect(reads(file)).toBe(1);
	});

	it("is read once where its log holds nothing since it left", () => {
		const file = done(workspaces, LEFT);
		const log = logged(LEFT - 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("carried");
		expect(reads(file)).toBe(1);
	});

	// The newest done file of the session here is asked for then, over
	// every machine's: this machine's is read again.
	it("is read a second time where its log alone says it is back", () => {
		const file = done(workspaces, LEFT);
		const log = logged(LEFT + 30_000);

		expect(endingHere(asked(workspaces, log), LEFT + 60_000)).toBe("ended");
		expect(reads(file)).toBe(2);
	});
});

describe("a scratch root that is there and can't be read", () => {
	// Read as no carry, a session its carry closes would read as ended
	// here, and every look of it would go.
	it("fails the asking where its listing fails", () => {
		done(workspaces, LEFT);
		vi.mocked(readdirSync).mockImplementationOnce(() => {
			throw failure("EIO");
		});

		expect(() => endingHere(asked(workspaces), LEFT + 60_000)).toThrow("EIO");
		expect(listed(), "the listing that failed is the root's").toEqual([
			workspaces,
		]);
	});

	it("fails that asking alone: the next reads the records", () => {
		done(workspaces, LEFT);
		vi.mocked(readdirSync).mockImplementationOnce(() => {
			throw failure("EIO");
		});

		expect(() => endingHere(asked(workspaces), LEFT + 60_000)).toThrow("EIO");
		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("carried");
	});

	it("fails the asking before it is listed, where it can't be looked at", () => {
		done(workspaces, LEFT);
		vi.mocked(accessSync).mockImplementationOnce(() => {
			throw failure("EACCES");
		});

		expect(() => endingHere(asked(workspaces), LEFT + 60_000)).toThrow(
			"EACCES",
		);
		expect(listings()).toBe(0);
	});

	// A root that lists its names and lets none be looked at would read
	// every quest in it as holding no carry. Root's account is held
	// back by no mode.
	it.skipIf(process.getuid?.() === 0)(
		"fails the asking where it lists its names and lets none be looked at",
		() => {
			done(workspaces, LEFT);
			chmodSync(workspaces, 0o400);

			try {
				expect(() => endingHere(asked(workspaces), LEFT + 60_000)).toThrow(
					"EACCES",
				);
			} finally {
				chmodSync(workspaces, 0o700);
			}
		},
	);

	it("is none where the root isn't there: nothing was carried from here", () => {
		const gone = join(workspaces, "gone");

		expect(endingHere(asked(gone), LEFT + 60_000)).toBe("ended");
	});
});
