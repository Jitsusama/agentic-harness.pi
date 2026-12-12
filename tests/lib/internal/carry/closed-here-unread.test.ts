/**
 * What asking a carry's records of a session heard to end does where
 * a record below the scratch root is there and can't be read
 * (lib/internal/carry/closed-here.ts): the asking fails, since a done
 * file, the word that its carry failed, an arrival's record, a
 * machine's word home or a handover folder that can't be read says
 * nothing either way, and read as not there it would have a session
 * its carry closes, or one that came back, read as ended. A failure
 * that says no record can be there is none. Every other asker reads
 * as it did.
 */

import {
	chmodSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endingHere } from "../../../../lib/internal/carry/closed-here.ts";
import {
	carriedAway,
	startTurnedAway,
} from "../../../../lib/internal/carry/went.ts";
import {
	arrived,
	asideIn,
	asked,
	done,
	failed,
	LEFT,
	OTHER,
	QUEST,
	SESSION,
	saidHome,
	stampOf,
	writtenAt,
} from "./support/failed-carry.ts";

/** What fails for a moment, where a case names it. */
const failing = vi.hoisted(() => ({
	/** The path whose look fails once, after `skip` looks that don't. */
	look: undefined as string | undefined,
	skip: 0,
	/** The folder whose next listing fails. */
	listing: undefined as string | undefined,
	/**
	 * The path whose next read fails, once it is opened: a word home's.
	 * The reads of a done file and of an arrival's record aren't
	 * reached from here, so those are shut by their mode instead.
	 */
	read: undefined as string | undefined,
}));

/** An error the filesystem gives with `code`. */
const failure = (code: string): Error =>
	Object.assign(new Error(`${code}: made up`), { code });

// One path's look or read, or one folder's listing, made to fail
// once, as a disk under load may.
vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	let opened: unknown;
	return {
		...real,
		openSync: new Proxy(real.openSync, {
			apply(open, self, args) {
				const file: unknown = Reflect.apply(open, self, args);
				if (args[0] === failing.read) opened = file;
				return file;
			},
		}),
		readSync: new Proxy(real.readSync, {
			apply(read, self, args) {
				if (failing.read !== undefined && args[0] === opened) {
					failing.read = undefined;
					throw failure("EIO");
				}
				return Reflect.apply(read, self, args);
			},
		}),
		lstatSync: new Proxy(real.lstatSync, {
			apply(look, self, args) {
				if (args[0] === failing.look) {
					if (failing.skip === 0) {
						failing.look = undefined;
						throw failure("EIO");
					}
					failing.skip -= 1;
				}
				return Reflect.apply(look, self, args);
			},
		}),
		readdirSync: new Proxy(real.readdirSync, {
			apply(listing, self, args) {
				if (args[0] === failing.listing) {
					failing.listing = undefined;
					throw failure("EIO");
				}
				return Reflect.apply(listing, self, args);
			},
		}),
	};
});

let workspaces: string;
let logs: string;
beforeEach(() => {
	workspaces = mkdtempSync(join(tmpdir(), "closed-here-unread-"));
	logs = mkdtempSync(join(tmpdir(), "closed-here-unread-logs-"));
});
afterEach(() => {
	failing.look = undefined;
	failing.skip = 0;
	failing.listing = undefined;
	failing.read = undefined;
	rmSync(workspaces, { recursive: true, force: true });
	rmSync(logs, { recursive: true, force: true });
});

/** When the session was heard to end here: a minute after it left. */
const SAID = LEFT + 60_000;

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

/** The done file a carry of the session from `machine` left here at `at`. */
function cameFrom(machine: string, at: number): string {
	return writtenAt(
		join(workspaces, QUEST, "handover", machine, `${SESSION}.done.json`),
		at,
		JSON.stringify({
			session: SESSION,
			quest: QUEST,
			cwd: "~",
			trees: [],
			at: stampOf(at),
		}),
	);
}

/** What asking of `session` answers, or the words it fails with. */
function answered(log?: string, session = SESSION): string {
	try {
		return endingHere({ ...asked(workspaces, log), session }, SAID);
	} catch (error) {
		const words = error instanceof Error ? error.message : String(error);
		return `failed: ${words}`;
	}
}

/**
 * A done file from here for `session`, whose id is of any length,
 * holding when it was written unless `stamped` says it holds none.
 */
function doneOf(session: string, stamped = true): string {
	return writtenAt(
		join(workspaces, QUEST, "handover", "desk", `${session}.done.json`),
		LEFT,
		JSON.stringify({
			session,
			quest: QUEST,
			cwd: "~",
			trees: [],
			...(stamped ? { at: stampOf(LEFT) } : {}),
		}),
	);
}

/** What the asking fails with where the failed word can't be opened. */
const UNREAD = "failed: a carry's failed word can't be read: EACCES";

/** `path` with no right to it for as long as `during` runs. */
function shut(path: string, during: () => void): void {
	const mode = lstatSync(path).mode & 0o7777;
	chmodSync(path, 0o000);
	try {
		during();
	} finally {
		chmodSync(path, mode);
	}
}

/** Whether this account is held back by no mode: root's is not. */
const ROOT = process.getuid?.() === 0;

/**
 * The session's done file set aside, with a machine's word home since
 * that a pi started there, which keeps it a carry; answers that word.
 */
function setAside(): string {
	renameSync(done(workspaces, LEFT), asideIn(workspaces));
	return saidHome(workspaces, LEFT + 30_000, { arriving: true });
}

/** An arrival's record here, since the carry, that says it wasn't whole. */
function notWhole(): string {
	return writtenAt(
		join(workspaces, QUEST, "arrivals", `${SESSION}.json`),
		LEFT + 30_000,
		JSON.stringify({ whole: false }),
	);
}

describe("a done file of a carry from here that is there and can't be read", () => {
	// Read as no done file, the session reads as never carried: its
	// ending counts, and every look of it goes.
	it.skipIf(ROOT)("fails the asking where it can't be opened", () => {
		const file = done(workspaces, LEFT);

		shut(file, () => {
			expect(answered()).toContain("failed: ");
			expect(answered()).toContain("EACCES");
		});
		expect(answered(), "read again once it opens").toBe("carried");
	});

	it.skipIf(ROOT)("fails the asking where its folder can't be searched", () => {
		const file = done(workspaces, LEFT);

		shut(dirname(file), () => {
			expect(answered()).toContain("EACCES");
		});
	});

	it("fails that asking alone where looking at it fails for a moment", () => {
		failing.look = done(workspaces, LEFT);

		expect(answered()).toContain("EIO");
		expect(failing.look, "the look that failed was its own").toBeUndefined();
		expect(answered()).toBe("carried");
	});

	// A start let in on a word that was wrong sets the done file aside,
	// and a machine saying since that a pi started there says the carry
	// went after all.
	it.skipIf(ROOT)(
		"fails the asking where the one set aside can't be opened",
		() => {
			const file = done(workspaces, LEFT);
			renameSync(file, asideIn(workspaces));
			saidHome(workspaces, LEFT + 30_000, { arriving: true });
			expect(answered(), "its carry closes it while it reads").toBe("carried");

			shut(asideIn(workspaces), () => {
				expect(answered()).toContain("EACCES");
			});
		},
	);

	it("is none where no done file is there: nothing fails", () => {
		done(workspaces, LEFT, "QEST-20261107-ELSE01");
		rmSync(join(workspaces, "QEST-20261107-ELSE01", "handover"), {
			recursive: true,
		});

		expect(answered()).toBe("ended");
	});
});

describe("an arrival's record that is there and can't be looked at", () => {
	// The session came back, so the ending heard is of an earlier
	// stay. Read as no record, that ending would count.
	it("fails the asking where the look for when it came fails", () => {
		done(workspaces, LEFT);
		const record = arrived(workspaces, SAID + 30_000);
		expect(answered(), "it is back while the record reads").toBe("back");

		// The first look at it says the session came back; the second
		// asks whether it came since the ending heard.
		failing.look = record;
		failing.skip = 1;

		expect(answered()).toContain("EIO");
		expect(failing.look, "the look that failed was its own").toBeUndefined();
	});

	// An arrival that didn't come whole started no pi: the session
	// still runs where it went, and its carry closes it. Read as saying
	// nothing against the arrival, it counts as one that came, and the
	// ending counts.
	it.skipIf(ROOT)("fails the asking where it can't be opened", () => {
		done(workspaces, LEFT);
		const record = notWhole();
		expect(answered(), "its carry closes it while it reads").toBe("carried");

		shut(record, () => {
			expect(answered()).toContain("EACCES");
		});
	});
});

describe("a machine's word home that is there and can't be read", () => {
	// A done file set aside is a carry only while a machine's word
	// home says a pi started there. Read as no word, no carry is left,
	// and the ending counts.
	it.skipIf(ROOT)("fails the asking where it can't be opened", () => {
		const word = setAside();
		expect(answered(), "its carry closes it while it reads").toBe("carried");

		shut(word, () => {
			expect(answered()).toContain("EACCES");
		});
	});

	it("fails that asking alone where reading it fails once it opens", () => {
		failing.read = setAside();

		expect(answered()).toContain("EIO");
		expect(failing.read, "the read that failed was its own").toBeUndefined();
		expect(answered()).toBe("carried");
	});

	it("fails the asking where looking at its folder fails for a moment", () => {
		failing.look = dirname(setAside());

		expect(answered()).toContain("EIO");
		expect(failing.look, "the look that failed was its own").toBeUndefined();
		expect(answered()).toBe("carried");
	});

	it("fails the asking where the quest's listing fails for a moment", () => {
		setAside();
		failing.listing = join(workspaces, QUEST);

		expect(answered()).toContain("EIO");
		expect(failing.listing, "its listing failed").toBeUndefined();
		expect(answered()).toBe("carried");
	});

	it("is none where what lies at its name is a link: nothing fails", () => {
		const word = setAside();
		renameSync(word, `${word}.kept`);
		symlinkSync(`${word}.kept`, word);

		expect(answered()).toBe("ended");
	});

	it("is none where a machine's folder holds no word of it: nothing fails", () => {
		rmSync(setAside());

		expect(answered()).toBe("ended");
	});

	// Beside a done file that stands, the word home says the word that
	// its carry failed was wrong. Read as no word home, the carry reads
	// as failed, and what the session took here since has it read as
	// run here: its ending counts.
	it("fails the asking where it answers a carry said to have failed", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const word = saidHome(workspaces, LEFT + 30_000, { arriving: true });
		const log = logged(LEFT + 45_000);
		expect(answered(log), "its carry closes it while it reads").toBe("carried");

		failing.read = word;

		expect(answered(log)).toContain("EIO");
		expect(failing.read, "the read that failed was its own").toBeUndefined();
	});
});

describe("the word that a carry failed that is there and can't be read", () => {
	// A machine's word home says the word was wrong: the session went
	// after all, and what it took here once let in doesn't say it
	// lives here. Read as no word, nothing was wrong, and what it took
	// here has it read as run here: its ending counts.
	it.skipIf(ROOT)("fails the asking beside a done file that stands", () => {
		done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 30_000, { arriving: true });
		const log = logged(LEFT + 45_000);
		expect(answered(log), "its carry closes it while it reads").toBe("carried");

		shut(word, () => {
			expect(answered(log)).toBe(UNREAD);
		});
	});

	// A done file set aside with its word is a carry that failed, and
	// an arrival here since the ending says the session is back. Read
	// as no word, no carry is left to ask an arrival of, and the ending
	// counts.
	it.skipIf(ROOT)("fails the asking beside a done file set aside", () => {
		renameSync(done(workspaces, LEFT), asideIn(workspaces));
		const word = failed(workspaces, LEFT);
		arrived(workspaces, SAID + 30_000);
		expect(answered(), "it came back while it reads").toBe("back");

		shut(word, () => {
			expect(answered()).toBe(UNREAD);
		});
	});

	// A done file that holds no stamp is answered by no word, whatever
	// one holds: one that can't be read changes nothing.
	it.skipIf(ROOT)("is no matter beside a done file with no stamp", () => {
		doneOf(SESSION, false);
		const word = failed(workspaces, LEFT);
		expect(answered(), "while it reads").toBe("carried");

		shut(word, () => {
			expect(answered()).toBe("carried");
		});
	});
});

describe("a quest's handover that can't be searched", () => {
	// Whether the session's done file is there can't be told, in a
	// quest that may never have held one: the asking fails for every
	// session, which is this change's cost.
	it.skipIf(ROOT)("fails the asking of a session carried on another", () => {
		done(workspaces, LEFT);
		const other = dirname(dirname(done(workspaces, LEFT, OTHER)));
		rmSync(join(other, "desk"), { recursive: true });

		shut(other, () => {
			expect(answered()).toContain("EACCES");
		});
		expect(answered(), "read again once it opens").toBe("carried");
	});
});

describe("a record that can't be there", () => {
	// No file is named so long, and no folder lies past a link that
	// leads back to itself: neither is a record there and unread.
	it("is none where the session's id is longer than a file's name", () => {
		done(workspaces, LEFT);

		expect(answered(undefined, "s".repeat(250))).toBe("ended");
	});

	// A done file's name is shorter than its word's or a word home's:
	// an id can name the first and be too long for the others.
	it("is none where the id is too long for the failed word's name", () => {
		const long = "s".repeat(240);
		doneOf(long);

		expect(answered(undefined, long)).toBe("carried");
	});

	it("is none where the id is too long for a word home's name too", () => {
		const long = "s".repeat(244);
		doneOf(long);
		mkdirSync(join(workspaces, QUEST, "outbox.from-kestrel"));

		expect(answered(undefined, long)).toBe("carried");
	});

	it("is none in a quest whose handover is a link to itself", () => {
		done(workspaces, LEFT);
		mkdirSync(join(workspaces, OTHER));
		symlinkSync("handover", join(workspaces, OTHER, "handover"));

		expect(answered()).toBe("carried");
	});
});

describe("an asker that isn't sure", () => {
	// A start asks whether its session was carried away, and is let in
	// where the done file can't be read, as it was.
	const start = () =>
		startTurnedAway({ ...asked(workspaces, logged(LEFT - 60_000)), env: {} });

	it.skipIf(ROOT)("reads a done file that can't be opened as none", () => {
		const file = done(workspaces, LEFT);
		expect(carriedAway(asked(workspaces))?.at, "while it reads").toBe(LEFT);
		expect(start()?.at, "a start, while it reads").toBe(LEFT);

		shut(file, () => {
			expect(carriedAway(asked(workspaces))).toBeUndefined();
			expect(start(), "a start").toBeUndefined();
		});
	});

	it("reads one the look at fails for a moment as none", () => {
		const file = done(workspaces, LEFT);

		failing.look = file;
		expect(carriedAway(asked(workspaces))).toBeUndefined();
		failing.look = file;
		expect(start(), "a start").toBeUndefined();
		expect(failing.look, "the look that failed was its own").toBeUndefined();
	});

	it("reads a word home that can't be read as no word", () => {
		const word = setAside();
		expect(carriedAway(asked(workspaces))?.at, "while it reads").toBe(LEFT);

		failing.read = word;
		expect(carriedAway(asked(workspaces)), "unread").toBeUndefined();
		failing.look = dirname(word);
		expect(carriedAway(asked(workspaces)), "its folder").toBeUndefined();
		failing.listing = join(workspaces, QUEST);
		expect(carriedAway(asked(workspaces)), "the quest").toBeUndefined();
		expect(
			[failing.read, failing.look, failing.listing],
			"each failure was its own",
		).toEqual([undefined, undefined, undefined]);
	});

	it.skipIf(ROOT)("reads a word home that can't be opened as no word", () => {
		const word = setAside();

		shut(word, () => {
			expect(carriedAway(asked(workspaces))).toBeUndefined();
		});
		expect(carriedAway(asked(workspaces))?.at, "once it opens").toBe(LEFT);
	});

	it.skipIf(ROOT)("takes an arrival's record it can't open as come", () => {
		done(workspaces, LEFT);
		const record = notWhole();
		expect(carriedAway(asked(workspaces))?.at, "while it reads").toBe(LEFT);

		shut(record, () => {
			expect(carriedAway(asked(workspaces))).toBeUndefined();
		});
	});

	it.skipIf(ROOT)("doubts a word that a carry failed it can't open", () => {
		done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		expect(carriedAway(asked(workspaces)), "while it reads").toBeUndefined();

		shut(word, () => {
			const away = carriedAway(asked(workspaces));
			expect(away?.at).toBe(LEFT);
			expect(away?.doubted).toContain("couldn't be read (EACCES)");
		});
	});

	it("doubts a word whose name is too long for a disk as it did", () => {
		const long = "s".repeat(240);
		doneOf(long);

		const away = carriedAway({ ...asked(workspaces), session: long });
		expect(away?.doubted).toContain("couldn't be read (ENAMETOOLONG)");
	});

	it.skipIf(ROOT)("doubts one beside a done file set aside as it did", () => {
		renameSync(done(workspaces, LEFT), asideIn(workspaces));
		const word = failed(workspaces, LEFT);

		shut(word, () => {
			expect(carriedAway(asked(workspaces))).toBeUndefined();
			expect(start(), "a start").toBeUndefined();
		});
	});
});

describe("another machine's done file here that can't be read", () => {
	// Only the log says the session is back, and what it holds is from
	// before another machine's carry of it came here: it is about to
	// start, and the ending heard is of an earlier stay. Read as no
	// such done file, the log reads as a run here, and the ending counts.
	const CAME = LEFT + 40_000;

	it("is back where that done file reads", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);

		expect(answered(logged(LEFT + 30_000))).toBe("back");
	});

	it.skipIf(ROOT)("fails the asking where it can't be opened", () => {
		done(workspaces, LEFT);
		const file = cameFrom("kestrel", CAME);
		const log = logged(LEFT + 30_000);

		shut(file, () => {
			expect(answered(log)).toContain("EACCES");
		});
	});

	it("fails the asking where the handover's listing fails for a moment", () => {
		done(workspaces, LEFT);
		cameFrom("kestrel", CAME);
		const log = logged(LEFT + 30_000);
		// Its log holds a message since the carry left, so the records
		// are asked no further whether it is back: the handover is first
		// listed for the newest done file of the session here.
		failing.listing = join(workspaces, QUEST, "handover");

		const first = answered(log);

		expect(failing.listing, "its listing failed").toBeUndefined();
		expect(first).toContain("EIO");
	});
});
