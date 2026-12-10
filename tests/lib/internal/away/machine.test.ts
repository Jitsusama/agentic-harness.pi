/**
 * The machine's word on whether the person is away: written whole,
 * read back as written, watched, and agreed with only when it is the
 * newer word.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	agree,
	hereMarkPath,
	isTheVoid,
	keepHereMark,
	machineWordUnreadable,
	markAsWordStands,
	publishMachineWord,
	readMachineWord,
	watchMachineWord,
} from "../../../../lib/internal/away/machine.ts";

let dir: string;
let path: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "away-machine-"));
	path = join(dir, "away", "machine.json");
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("the machine's word", () => {
	it("reads back an absence as it was written", () => {
		publishMachineWord(
			{ since: "2026-10-22T03:15:00.000Z", goal: "overnight" },
			new Date("2026-10-22T03:15:01.000Z"),
			path,
		);

		expect(readMachineWord(path)).toEqual({
			away: { since: "2026-10-22T03:15:00.000Z", goal: "overnight" },
			at: "2026-10-22T03:15:01.000Z",
		});
	});

	it("reads back the person being here", () => {
		publishMachineWord(undefined, new Date("2026-10-22T12:00:00.000Z"), path);

		expect(readMachineWord(path)).toEqual({ at: "2026-10-22T12:00:00.000Z" });
	});

	it("says what brought the person back, and where", () => {
		const at = new Date("2026-10-22T12:00:00.000Z");
		publishMachineWord(undefined, at, path, "typed in pi 42 at /work");

		expect(readMachineWord(path)).toEqual({
			at: "2026-10-22T12:00:00.000Z",
			by: "typed in pi 42 at /work",
		});
	});

	it("says nothing when the file is missing or unreadable", () => {
		expect(readMachineWord(path)).toBeUndefined();
		publishMachineWord(undefined, new Date(), path);
		writeFileSync(path, "{ half a wo");

		expect(readMachineWord(path)).toBeUndefined();
	});

	it("tells a word that can't be read from one never written", () => {
		expect(machineWordUnreadable(path), "never written").toBe(false);
		publishMachineWord(undefined, new Date(), path);
		expect(machineWordUnreadable(path), "readable").toBe(false);
		writeFileSync(path, "{ half a wo");

		expect(machineWordUnreadable(path), "unreadable").toBe(true);
	});

	it("tells a watcher when another session writes it", async () => {
		const seen = vi.fn();
		const stop = watchMachineWord(seen, path);
		try {
			publishMachineWord(
				{ since: "2026-10-22T03:15:00.000Z" },
				new Date(),
				path,
			);

			await vi.waitFor(() =>
				expect(seen).toHaveBeenCalledWith(
					expect.objectContaining({
						away: { since: "2026-10-22T03:15:00.000Z" },
					}),
				),
			);
		} finally {
			stop();
		}
	});
});

describe("the mark beside the machine's word", () => {
	const LEFT = { since: "2026-12-10T03:00:00.000Z", goal: "overnight" };
	/** Date the mark an hour back, so a rewrite of it would show. */
	const anHourOld = (): number => {
		const then = new Date(Date.now() - 3_600_000);
		utimesSync(hereMarkPath(path), then, then);
		return statSync(hereMarkPath(path)).mtimeMs;
	};

	it("lies beside the word, under a name of its own", () => {
		expect(hereMarkPath(path)).toBe(join(dir, "away", "here-mark"));
	});

	it("says away, the bare word and no more, once the word says the person left", () => {
		publishMachineWord(LEFT, new Date(), path);

		expect(readFileSync(hereMarkPath(path), "utf8")).toBe("away");
	});

	it("says here once the word says the person is back", () => {
		publishMachineWord(LEFT, new Date(), path);
		publishMachineWord(undefined, new Date(), path);

		expect(readFileSync(hereMarkPath(path), "utf8")).toBe("here");
	});

	// Its time is when the person left or came back: a leave said again
	// through a session still away is the same leave.
	it("is left untouched by a word that says the same again", () => {
		publishMachineWord(LEFT, new Date(), path);
		const written = anHourOld();

		publishMachineWord({ ...LEFT, goal: "another" }, new Date(), path);

		expect(statSync(hereMarkPath(path)).mtimeMs).toBe(written);
	});

	it("is written anew as the word changes sides", () => {
		publishMachineWord(LEFT, new Date(), path);
		const written = anHourOld();

		publishMachineWord(undefined, new Date(), path);

		expect(statSync(hereMarkPath(path)).mtimeMs).toBeGreaterThan(written);
	});

	it("leaves no other file beside it once written", () => {
		publishMachineWord(LEFT, new Date(), path);

		expect(readdirSync(join(dir, "away")).sort()).toEqual([
			"here-mark",
			"machine.json",
		]);
	});

	it("is written over one that holds anything else", () => {
		mkdirSync(join(dir, "away"), { recursive: true });
		writeFileSync(hereMarkPath(path), "away\n");

		expect(keepHereMark("away", hereMarkPath(path)), "it was kept").toBe(true);

		expect(readFileSync(hereMarkPath(path), "utf8")).toBe("away");
	});

	it("says it wasn't kept where it can't be written", () => {
		writeFileSync(join(dir, "away"), "a file where its folder would be");

		expect(
			keepHereMark("here", hereMarkPath(path)),
			"no mark could be written",
		).toBe(false);
	});

	it("says here on a machine no word was ever written on, as a session starts", () => {
		markAsWordStands(path);

		expect(readFileSync(hereMarkPath(path), "utf8")).toBe("here");
	});

	it("says what the word standing says, as a session starts", () => {
		publishMachineWord(LEFT, new Date(), path);
		rmSync(hereMarkPath(path));

		markAsWordStands(path);

		expect(readFileSync(hereMarkPath(path), "utf8")).toBe("away");
	});

	// A room ends an absence said in its seat on a `here` home wrote
	// after it began, so a mark made late must not read as the person
	// coming back now.
	it("carries the time its word was said", () => {
		publishMachineWord(LEFT, new Date("2026-12-10T03:00:05.000Z"), path);

		expect(statSync(hereMarkPath(path)).mtimeMs).toBe(
			Date.parse("2026-12-10T03:00:05.000Z"),
		);
	});

	it("is dated by when the word was last said, where a session's start first makes it", () => {
		publishMachineWord(LEFT, new Date("2026-12-10T03:00:05.000Z"), path);
		publishMachineWord(undefined, new Date("2026-12-10T09:00:00.000Z"), path);
		rmSync(hereMarkPath(path));

		markAsWordStands(path);

		expect(statSync(hereMarkPath(path)).mtimeMs).toBe(
			Date.parse("2026-12-10T09:00:00.000Z"),
		);
	});

	it("is dated by the word where a session's start finds it on the other side", () => {
		publishMachineWord(LEFT, new Date("2026-12-10T03:00:05.000Z"), path);
		writeFileSync(hereMarkPath(path), "here");

		markAsWordStands(path);

		expect(readFileSync(hereMarkPath(path), "utf8")).toBe("away");
		expect(statSync(hereMarkPath(path)).mtimeMs).toBe(
			Date.parse("2026-12-10T03:00:05.000Z"),
		);
	});

	it("is dated before any absence on a machine no word was ever written on", () => {
		markAsWordStands(path);

		expect(statSync(hereMarkPath(path)).mtimeMs).toBe(0);
	});

	// A session the person came back to alone stays back from the leave
	// the mark was written at: a new leave must carry a new time.
	it("is written anew where a leave is said again from a later start", () => {
		publishMachineWord(LEFT, new Date(), path);
		const written = anHourOld();

		publishMachineWord({ since: "2026-12-10T05:00:00.000Z" }, new Date(), path);

		expect(statSync(hereMarkPath(path)).mtimeMs).toBeGreaterThan(written);
	});

	it("is left unwritten beside a word that can't be read", () => {
		mkdirSync(join(dir, "away"), { recursive: true });
		writeFileSync(path, "{ not a word");

		markAsWordStands(path);

		expect(existsSync(hereMarkPath(path)), "no mark was guessed").toBe(false);
	});

	it("wakes no watcher of the word", async () => {
		publishMachineWord(undefined, new Date(), path);
		let told = 0;
		const stop = watchMachineWord(() => {
			told += 1;
		}, path);
		try {
			keepHereMark("away", hereMarkPath(path));
			// Nothing to wait for: the watch is told of a write within
			// milliseconds, as the case above shows, and this one is none
			// of the word's.
			await new Promise((done) => setTimeout(done, 100));

			expect(told).toBe(0);
		} finally {
			stop();
		}
	});
});

describe("agreeing with the machine", () => {
	const since = "2026-10-22T03:15:00.000Z";

	it("goes away when the machine says the person left", () => {
		expect(agree({ away: { since, goal: "x" }, at: since }, {})).toEqual({
			kind: "go-away",
			since,
			goal: "x",
		});
	});

	it("takes a new goal into an absence already under way", () => {
		expect(
			agree(
				{ away: { since, goal: "new" }, at: since },
				{ since, goal: "old" },
			),
		).toMatchObject({ kind: "go-away", goal: "new" });
	});

	it("comes back on a word written after the absence began", () => {
		expect(agree({ at: "2026-10-22T12:00:00.000Z" }, { since })).toEqual({
			kind: "come-back",
		});
	});

	it("keeps an absence that began after the person last typed", () => {
		expect(agree({ at: "2026-10-22T01:00:00.000Z" }, { since })).toEqual({
			kind: "nothing",
		});
	});

	it("leaves a session back alone from an absence out of that absence, but not the next", () => {
		const word = { away: { since }, at: since };
		expect(agree(word, { hereFrom: since })).toEqual({ kind: "nothing" });
		expect(
			agree(
				{ away: { since: "2026-10-23T00:00:00.000Z" }, at: since },
				{ hereFrom: since },
			),
		).toMatchObject({ kind: "go-away" });
	});

	it("leaves the session as it is when the machine says nothing", () => {
		expect(agree(undefined, { since })).toEqual({ kind: "nothing" });
		expect(agree(undefined, {})).toEqual({ kind: "nothing" });
	});
});

describe("the void", () => {
	it("is the void's folder under home, however it is written", () => {
		expect(isTheVoid("/h/.local/state/void", "/h"), "the void's folder").toBe(
			true,
		);
		expect(
			isTheVoid("/h/.local/state/void/", "/h"),
			"the void's folder with a trailing slash",
		).toBe(true);
		expect(
			isTheVoid("/h/.local/state/x/../void", "/h"),
			"the void's folder through a dot-dot",
		).toBe(true);
	});

	it("is no folder beneath it or beside it", () => {
		expect(
			isTheVoid("/h/.local/state/void/sub", "/h"),
			"a folder beneath the void is not it",
		).toBe(false);
		expect(
			isTheVoid("/h/.local/state/voids", "/h"),
			"a folder beside the void is not it",
		).toBe(false);
		expect(
			isTheVoid("/other/.local/state/void", "/h"),
			"another home's void is not this one",
		).toBe(false);
	});

	it("is under XDG_STATE_HOME too, where core.nix puts it", () => {
		expect(
			isTheVoid("/s/void", "/h", "/s"),
			"the void under XDG_STATE_HOME",
		).toBe(true);
		expect(isTheVoid("/s/void", "/h", ""), "with no state set").toBe(false);
		expect(
			isTheVoid(resolve("void"), "/h", ""),
			"nor the void beside where it runs",
		).toBe(false);
		expect(
			isTheVoid(resolve("rel/void"), "/h", "rel"),
			"a relative one is ignored",
		).toBe(false);
		expect(isTheVoid("/s/void", "/h", " /s "), "one written loosely").toBe(
			true,
		);
	});

	it("is the void through a link to it", () => {
		const home = mkdtempSync(join(tmpdir(), "void-home-"));
		try {
			mkdirSync(join(home, ".local/state/void"), { recursive: true });
			const link = join(home, "bed");
			symlinkSync(join(home, ".local/state/void"), link);
			expect(isTheVoid(link, home, ""), "a link to the void is the void").toBe(
				true,
			);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});
