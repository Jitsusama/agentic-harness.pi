/**
 * An older log held against the one that came before it is renamed,
 * and the log the one that came is placed over held against it before
 * it is written: past one chunk of each, by the messages it holds
 * alone, where a side can't be read, and what the session that
 * arrived is told of the second.
 */

import {
	chmodSync,
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	HOLDS_MORE,
	keptBefore,
	NOT_COMPARED,
	olderLogsAside,
	putBackBefore,
	tellLeft,
} from "../../../../lib/internal/carry/older-logs.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-held";
const NAME = `2026-11-07_${SESSION}.jsonl`;
const NOW = Date.parse("2026-12-08T13:21:00.431Z");
/** What a log put aside at `NOW` is named with, after its own name. */
const ASIDE = ".aside-20261208T132100431Z";
/** What a log kept first is named with at the same moment. */
const KEPT = ".kept-20261208T132100431Z";

/** What a disk that names no file twice answers a hard link with. */
const namesNoneTwice = () => {
	throw Object.assign(new Error("EPERM: operation not permitted, link"), {
		code: "EPERM",
	});
};

/** The header of a log of the session that ran in `cwd`. */
const header = (cwd: string) =>
	JSON.stringify({ type: "session", id: SESSION, cwd });

/** A message's line, as pi writes one a person typed. */
const message = (text: string, more: Record<string, unknown> = {}) =>
	JSON.stringify({
		type: "message",
		timestamp: "2026-12-08T13:00:00.000Z",
		message: { role: "user", content: text, ...more },
	});

/** The line of an entry that is no message, as a closing pi writes. */
const entry = (kind: string) =>
	JSON.stringify({ type: "custom", customType: kind });

/** A log's whole text: its header for `cwd`, then each of `lines`. */
const logText = (cwd: string, ...lines: string[]) =>
	[header(cwd), ...lines, ""].join("\n");

/** A log of the session in the store's folder `under`, holding `text` whole. */
function logOf(store: string, under: string, text: string): string {
	mkdirSync(join(store, under), { recursive: true });
	const path = join(store, under, NAME);
	writeFileSync(path, text);
	return path;
}

// Real logs run to megabytes and are compared a chunk at a time, under
// headers of different lengths: each chunk is read from where the last
// one ended, in both, and the line they first differ on is read from
// where it began, chunks before.
describe("an older log held against the one that came, four bytes at a time", () => {
	const asked = { compared: 4 };

	it("is left where they differ only late in a message, past the chunks first compared", () => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			logText("/scratch", message("one"), message("aaaabbbbcXcc")),
		);
		const ran = logOf(
			store,
			"--home-src-app--",
			logText("/home/src/app", message("one"), message("aaaabbbbcccc")),
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
			aside: [],
			kept: [`${ran}: ${HOLDS_MORE}`],
			unseen: [],
		});
	});

	it("is put aside where the one that came begins with all its chunks, and goes on", () => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			logText("/scratch", message("one"), message("more")),
		);
		const copy = logOf(
			store,
			"--home-src-app--",
			logText("/home/src/app", message("one")),
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
			aside: [`${copy}${ASIDE}`],
			kept: [],
			unseen: [],
		});
	});

	it.each([
		["ends on a line", "\n"],
		["ends part-way through no line", ""],
	])(
		"is left where it holds a message more than the one that came, and %s",
		(_, end) => {
			const store = folder(made, "store");
			const placed = logOf(
				store,
				"--scratch--",
				logText("/scratch", message("one")),
			);
			const ran = logOf(
				store,
				"--home-src-app--",
				`${logText("/home/src/app", message("one"))}${message("typed here")}${end}`,
			);

			expect(olderLogsAside(SESSION, placed, store, NOW, asked).kept).toEqual([
				`${ran}: ${HOLDS_MORE}`,
			]);
		},
	);

	// A pi that closes writes entries once its copy is cut, and a start
	// that is turned away writes one: none is a turn, and counted, each
	// older log would be left for good.
	it.each([
		["entries of other kinds", [entry("presence-kept"), entry("leases-kept")]],
		["a line cut short", ['{"type":"message","timestamp":"2026-12-08T13:0']],
		[
			"a message whose run was stopped",
			[
				JSON.stringify({
					type: "message",
					timestamp: "2026-12-08T13:00:00.000Z",
					message: { role: "assistant", stopReason: "aborted" },
				}),
			],
		],
	])(
		"is put aside where all it holds beyond the one that came is %s",
		(_, beyond) => {
			const store = folder(made, "store");
			const placed = logOf(
				store,
				"--scratch--",
				logText("/scratch", message("one"), message("two")),
			);
			const closed = logOf(
				store,
				"--home-src-app--",
				logText("/home/src/app", message("one"), ...beyond),
			);

			expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
				aside: [`${closed}${ASIDE}`],
				kept: [],
				unseen: [],
			});
		},
	);

	// No time is asked of a message here, as one is by a start: a log
	// another tool wrote, or a hand, holds a turn all the same.
	it.each([
		["no time on it", {}],
		["a time that reads as none", { timestamp: "soon" }],
	])("is left where the message it holds beyond has %s", (_, stamped) => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			logText("/scratch", message("one")),
		);
		const ran = logOf(
			store,
			"--home-src-app--",
			logText(
				"/home/src/app",
				message("one"),
				JSON.stringify({
					type: "message",
					...stamped,
					message: { role: "user", content: "typed here" },
				}),
			),
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked).kept).toEqual([
			`${ran}: ${HOLDS_MORE}`,
		]);
	});

	it("is left where a message follows the entries it holds beyond", () => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			logText("/scratch", message("one")),
		);
		const ran = logOf(
			store,
			"--home-src-app--",
			logText(
				"/home/src/app",
				message("one"),
				entry("presence-kept"),
				message("typed here"),
			),
		);

		expect(olderLogsAside(SESSION, placed, store, NOW, asked).kept).toEqual([
			`${ran}: ${HOLDS_MORE}`,
		]);
	});
});

// A comparison that couldn't be made found no difference: the log is
// left all the same, and the word doesn't say it holds a message the
// other lacks.
describe("an older log that couldn't be held against the one that came", () => {
	it.each([
		["its own header", "older"],
		["the header of the one that came", "came"],
	] as const)("is left, saying so, where %s has no whole line", (_, which) => {
		const store = folder(made, "store");
		const whole = (cwd: string) => logText(cwd, message("one"));
		const placed = logOf(
			store,
			"--scratch--",
			which === "came" ? header("/scratch") : whole("/scratch"),
		);
		const left = logOf(
			store,
			"--home-src-app--",
			which === "older" ? header("/home/src/app") : whole("/home/src/app"),
		);

		expect(olderLogsAside(SESSION, placed, store, NOW)).toEqual({
			aside: [],
			kept: [`${left}: ${NOT_COMPARED}`],
			unseen: [],
		});
	});

	// A line is held whole to be read, and a log's lines are a fenced
	// command's to write where it lies in a folder one can reach.
	describe("where a line it holds beyond is read four bytes at a time, and sixteen at most", () => {
		const asked = { compared: 4, longest: 16 };
		/** An entry that is no message, `length` bytes long. */
		const entryOf = (length: number) => `{"type":"${"a".repeat(length - 11)}"}`;

		it("is put aside where that line is sixteen bytes and no message", () => {
			const store = folder(made, "store");
			const placed = logOf(store, "--scratch--", logText("/scratch"));
			const closed = logOf(
				store,
				"--home-src-app--",
				logText("/home/src/app", entryOf(16)),
			);

			expect(entryOf(16), "the line's length").toHaveLength(16);
			expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
				aside: [`${closed}${ASIDE}`],
				kept: [],
				unseen: [],
			});
		});

		it("is left, saying so, where that line runs a chunk past it, read or not", () => {
			const store = folder(made, "store");
			const placed = logOf(store, "--scratch--", logText("/scratch"));
			const left = logOf(
				store,
				"--home-src-app--",
				logText("/home/src/app", entryOf(20)),
			);

			expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
				aside: [],
				kept: [`${left}: ${NOT_COMPARED}`],
				unseen: [],
			});
		});

		it("is counted from each line's start, so short lines past it are read", () => {
			const store = folder(made, "store");
			const placed = logOf(store, "--scratch--", logText("/scratch"));
			const closed = logOf(
				store,
				"--home-src-app--",
				logText("/home/src/app", entryOf(12), entryOf(12), entryOf(12)),
			);

			expect(olderLogsAside(SESSION, placed, store, NOW, asked)).toEqual({
				aside: [`${closed}${ASIDE}`],
				kept: [],
				unseen: [],
			});
		});

		// Short of knowing, it is kept: what it holds is in no other copy.
		it("keeps the log the one that came is placed over under another name first", () => {
			const store = folder(made, "store");
			const coming = logOf(store, "handover", logText("/there"));
			const stood = logOf(
				store,
				"--home-src-app--",
				logText("/home/src/app", entryOf(20)),
			);

			expect(keptBefore(stood, coming, NOW, asked)).toBe(`${stood}${KEPT}`);
			expect(
				keptBefore(stood, coming, NOW, { compared: 4 }),
				"read whole, it holds no message",
			).toBeUndefined();
		});
	});

	// Another arrival of the same carry renamed it since it was listed:
	// nothing is left there to open, so nothing is said of it.
	it("says nothing of one that is gone by the time it would be held against the one that came", () => {
		const store = folder(made, "store");
		const placed = logOf(
			store,
			"--scratch--",
			logText("/scratch", message("one")),
		);
		const both = [
			logOf(store, "--a--", logText("/a", message("one"))),
			logOf(store, "--b--", logText("/b", message("one"))),
		];

		const older = olderLogsAside(SESSION, placed, store, NOW, {
			move: (from, to) => {
				renameSync(from, to);
				// The other, before it is looked at.
				for (const log of both) rmSync(log, { force: true });
			},
		});

		expect(older.aside).toHaveLength(1);
		expect(older.kept, "nothing is said of the one gone").toEqual([]);
		expect(older.unseen).toEqual([]);
	});

	// Root reads any file, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"is left, saying so, where the one that came can't be read",
		() => {
			const store = folder(made, "store");
			const placed = logOf(store, "--scratch--", logText("/scratch"));
			const left = logOf(
				store,
				"--home-src-app--",
				logText("/home/src/app", message("one")),
			);
			chmodSync(placed, 0o000);

			try {
				const older = olderLogsAside(SESSION, placed, store, NOW);

				expect(older.aside).toEqual([]);
				expect(older.kept).toEqual([`${left}: ${NOT_COMPARED}`]);
				// Named as a log of the session and not read as one: an
				// arrival wrote it a moment before, so it reads it there.
				expect(older.unseen).toEqual([
					expect.stringMatching(
						new RegExp(`^${placed}: .*couldn't be read`, "u"),
					),
				]);
			} finally {
				chmodSync(placed, 0o600);
			}
		},
	);
});

// A session that comes back to the folder it ran in is placed under
// the name its log there has. What that log took here meanwhile would
// be gone with the write, where every other log is only renamed.
describe("the log the one that came is about to be placed over", () => {
	/** A log coming with two messages, and one standing that took a third here. */
	const tookMore = () => {
		const store = folder(made, "store");
		const coming = logOf(
			store,
			"handover",
			logText("/there", message("one"), message("two")),
		);
		const stood = logOf(
			store,
			"--home-src-app--",
			logText("/home/src/app", message("one"), message("typed here")),
		);
		return { coming, stood };
	};

	// A start in its folder meanwhile opens it, never an empty session,
	// and an arrival killed here leaves it as it was.
	it("is given a second name where it holds a message the one coming doesn't, keeping its first until it is written over", () => {
		const { coming, stood } = tookMore();

		const kept = keptBefore(stood, coming, NOW);

		expect(kept).toBe(`${stood}${KEPT}`);
		expect(readFileSync(stood, "utf8")).toContain("typed here");
		expect(readFileSync(`${stood}${KEPT}`, "utf8")).toContain("typed here");
		expect(statSync(stood).ino, "the two names are one file's").toBe(
			statSync(`${stood}${KEPT}`).ino,
		);
	});

	it("is renamed where the disk names no file twice", () => {
		const { coming, stood } = tookMore();

		const kept = keptBefore(stood, coming, NOW, { name: namesNoneTwice });

		expect(kept).toBe(`${stood}${KEPT}`);
		expect(
			existsSync(stood),
			"a first name for it, before the copy is written",
		).toBe(false);
		expect(readFileSync(`${stood}${KEPT}`, "utf8")).toContain("typed here");
	});

	// Renamed there, it would write over the other arrival's kept log,
	// and leave the folder with no log under its name.
	it("takes the next free name where another arrival took the one it looked at, writing over nothing of its", () => {
		const { coming, stood } = tookMore();
		let named = 0;

		const kept = keptBefore(stood, coming, NOW, {
			name: (from, to) => {
				named += 1;
				// Taken between the look for a free name and the link.
				if (named === 1) writeFileSync(to, "another arrival's kept log");
				linkSync(from, to);
			},
		});

		expect(kept).toBe(`${stood}${KEPT}-2`);
		expect(readFileSync(`${stood}${KEPT}`, "utf8")).toBe(
			"another arrival's kept log",
		);
		expect(statSync(stood).ino, "it stands under its name too").toBe(
			statSync(`${stood}${KEPT}-2`).ino,
		);
	});

	// A done file and the log beside it are a quest's commands' to
	// write: on their word, only the asked session's log is replaced.
	it("throws where the one coming names another session than the arrival was asked for, leaving what stands as it is", () => {
		const { coming, stood } = tookMore();
		const was = readFileSync(stood, "utf8");

		expect(() =>
			keptBefore(stood, coming, NOW, { asked: "01b29222-asked" }),
		).toThrow(
			`the log that came names another session than 01b29222-asked, the one asked to arrive, so the log that stands at ${stood} isn't written over on its word`,
		);

		expect(readFileSync(stood, "utf8")).toBe(was);
		expect(existsSync(`${stood}${KEPT}`), "a second name for it").toBe(false);
	});

	it("keeps it as ever where the one coming names the session the arrival was asked for", () => {
		const { coming, stood } = tookMore();

		expect(keptBefore(stood, coming, NOW, { asked: SESSION })).toBe(
			`${stood}${KEPT}`,
		);
	});

	// With no log standing there nothing is written over, whoever asks.
	it("is nothing where no log stands there, whatever session was asked for", () => {
		const { coming, stood } = tookMore();
		rmSync(stood);

		expect(
			keptBefore(stood, coming, NOW, { asked: "01b29222-asked" }),
		).toBeUndefined();
	});

	// Nothing is then written over it.
	it.skipIf(process.getuid?.() === 0)(
		"throws where it can be given no second name and not renamed either",
		() => {
			const { coming, stood } = tookMore();
			chmodSync(dirname(stood), 0o500);

			try {
				expect(() => keptBefore(stood, coming, NOW)).toThrow(/EACCES/);
				expect(readFileSync(stood, "utf8")).toContain("typed here");
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(dirname(stood), 0o700);
			}
		},
	);

	// A done file is a fenced command's to write, and names the log.
	it("throws where the log that stands there is another session's, leaving it as it is", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", logText("/there", message("one")));
		const theirs = [
			JSON.stringify({ type: "session", id: "01b29222-other", cwd: "/x" }),
			message("another session's turn"),
			"",
		].join("\n");
		const stood = logOf(store, "--home-src-app--", theirs);

		expect(() => keptBefore(stood, coming, NOW)).toThrow(
			`the log that stands at ${stood} is another session's, so the one that came isn't written over it`,
		);

		expect(readFileSync(stood, "utf8")).toBe(theirs);
		expect(existsSync(`${stood}${KEPT}`), "a second name for it").toBe(false);
	});

	it.each([
		["the one coming begins with all it holds", []],
		// Counted, every return to the folder a session ran in would
		// rename a whole log and tell the person of turns nobody took.
		[
			"all it holds beyond is what its pi wrote as it closed",
			[entry("presence-kept")],
		],
	])("is left to be written over where %s", (_, beyond) => {
		const store = folder(made, "store");
		const coming = logOf(
			store,
			"handover",
			logText("/there", message("one"), message("two")),
		);
		const stood = logOf(
			store,
			"--home-src-app--",
			logText("/home/src/app", message("one"), ...beyond),
		);

		expect(keptBefore(stood, coming, NOW, { compared: 4 })).toBeUndefined();
		expect(existsSync(stood), "it stands under its name").toBe(true);
		expect(existsSync(`${stood}${KEPT}`), "a second name for it").toBe(false);
	});

	// What it may hold is in no other copy.
	it("is kept too where it can't be held against the one coming", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", logText("/there", message("one")));
		const stood = logOf(store, "--home-src-app--", "no header's line");

		expect(keptBefore(stood, coming, NOW)).toBe(`${stood}${KEPT}`);
		expect(readFileSync(`${stood}${KEPT}`, "utf8")).toBe("no header's line");
	});

	it("takes the first name that is free where one was put aside in the same tick", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", logText("/there", message("one")));
		const stood = logOf(
			store,
			"--home-src-app--",
			logText("/x", message("other")),
		);
		writeFileSync(`${stood}${KEPT}`, "an earlier one");

		expect(keptBefore(stood, coming, NOW)).toBe(`${stood}${KEPT}-2`);
		expect(readFileSync(`${stood}${KEPT}`, "utf8")).toBe("an earlier one");
	});

	it("is nothing where no log stands there, or what stands there is no plain file", () => {
		const store = folder(made, "store");
		const coming = logOf(store, "handover", logText("/there", message("one")));
		const under = join(store, "--home-src-app--");
		mkdirSync(join(under, "a-folder"), { recursive: true });
		symlinkSync(coming, join(under, "a-link"));

		expect(keptBefore(join(under, NAME), coming, NOW)).toBeUndefined();
		expect(keptBefore(join(under, "a-folder"), coming, NOW)).toBeUndefined();
		expect(keptBefore(join(under, "a-link"), coming, NOW)).toBeUndefined();
		expect(existsSync(join(under, "a-folder")), "the folder stands").toBe(true);
		expect(existsSync(join(under, "a-link")), "the link stands").toBe(true);
	});
});

// The log that came may not be placed after all, as where the disk
// fills as it is copied: the one renamed to make way for it is then
// the only log of the session there, under a name pi lists nowhere.
describe("the log kept first, where the one that came wasn't placed after all", () => {
	/** How a disk that names no file twice answers. */
	const name = namesNoneTwice;

	it("stands under its own name alone again", () => {
		const store = folder(made, "store");
		const stood = logOf(store, "--home-src-app--", "its lines");
		const coming = logOf(store, "handover", logText("/there"));
		const aside = keptBefore(stood, coming, NOW) ?? "";

		expect(putBackBefore(aside, stood)).toBeUndefined();

		expect(readFileSync(stood, "utf8")).toBe("its lines");
		expect(existsSync(aside), "the second name it was given").toBe(false);
	});

	it("has its name again where it was renamed", () => {
		const store = folder(made, "store");
		const stood = logOf(store, "--home-src-app--", "its lines");
		const coming = logOf(store, "handover", logText("/there"));
		const aside = keptBefore(stood, coming, NOW, { name }) ?? "";

		expect(putBackBefore(aside, stood)).toBeUndefined();

		expect(readFileSync(stood, "utf8")).toBe("its lines");
		expect(existsSync(aside), "the name it was given first").toBe(false);
	});

	// A link followed would read as the log itself, and its one real
	// name would then be taken away.
	it("keeps the name it was given where a link to it has its own by now", () => {
		const store = folder(made, "store");
		const stood = logOf(store, "--home-src-app--", "its lines");
		const coming = logOf(store, "handover", logText("/there"));
		const aside = keptBefore(stood, coming, NOW, { name }) ?? "";
		symlinkSync(aside, stood);

		expect(putBackBefore(aside, stood)).toEqual({
			at: aside,
			why: "another file has its name by now",
		});

		expect(readFileSync(aside, "utf8")).toBe("its lines");
	});

	it("keeps the name it was given, saying so, where another file has its own by now", () => {
		const store = folder(made, "store");
		const stood = logOf(store, "--home-src-app--", "its lines");
		const coming = logOf(store, "handover", logText("/there"));
		const aside = keptBefore(stood, coming, NOW) ?? "";
		rmSync(stood);
		writeFileSync(stood, "another's");

		expect(putBackBefore(aside, stood)).toEqual({
			at: aside,
			why: "another file has its name by now",
		});

		expect(readFileSync(stood, "utf8")).toBe("another's");
		expect(readFileSync(aside, "utf8")).toBe("its lines");
	});

	it("says where it lies and why where the disk won't rename it", () => {
		const store = folder(made, "store");
		const stood = join(store, "--home-src-app--", NAME);

		expect(putBackBefore(`${stood}${KEPT}`, stood)).toEqual({
			at: `${stood}${KEPT}`,
			why: expect.stringContaining("ENOENT"),
		});
	});
});

describe("the session told of the log the one that came was placed over", () => {
	/** What the session has been told under `root`, in the order written. */
	const told = (root: string) =>
		takeSteers(inboxOf(root, sessionAddress(SESSION)), "1").steers.map(
			(steer) => steer.text,
		);
	const READ =
		"What such a log took here while this session was away is there to read and in no other copy; pi lists it under no session.";
	const OVER = `a log of it that stood where the one that came is placed held a message that one doesn't, or couldn't be held against it, so it was kept under another name first: /a/one.jsonl.aside-1. ${READ}`;
	const ON =
		"Carry on where you left off, and say so to the person where it matters to what they do next.";

	it("is told where it lies now, and that its lines are in no other copy", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, [], { before: ["/a/one.jsonl.aside-1"] });

		expect(told(root)).toEqual([
			`This session arrived here, and ${OVER} ${ON}`,
		]);
	});

	// An arrival before this one kept one too and could tell nobody.
	it("is told of each kept so that no session was told of yet, counted", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, [], {
			before: ["/a/one.jsonl.aside-1", "/a/one.jsonl.aside-2"],
		});

		expect(told(root)).toEqual([
			`This session arrived here, and 2 logs of it that stood where one that came is placed held a message that one doesn't, or couldn't be held against it, so each was kept under another name first, by this arrival or one before it: /a/one.jsonl.aside-1; /a/one.jsonl.aside-2. ${READ} ${ON}`,
		]);
	});

	it("is told of it beside the older logs left", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, ["/b/two.jsonl: a pi here runs it"], {
			before: ["/a/one.jsonl.aside-1"],
		});

		const [text, ...more] = told(root);
		expect(more).toEqual([]);
		expect(text).toMatch(
			/^This session arrived here, and 1 older log of it on this machine was left where it was: \/b\/two\.jsonl: a pi here runs it\. .* Beside that, a log of it that stood where the one that came is placed held a message /u,
		);
		expect(text?.slice(-`${OVER} ${ON}`.length)).toBe(`${OVER} ${ON}`);
	});

	// A later arrival finds the logs left again, and never this one: the
	// copy the first placed stands where it stood. So it is told though
	// the arrival wasn't whole, to wait in the inbox until one is.
	it("is told of it alone by an arrival that didn't end whole", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, ["/b/two.jsonl: a pi here runs it"], {
			before: ["/a/one.jsonl.aside-1"],
			unseen: ["/c: EACCES"],
			whole: false,
		});

		expect(told(root)).toEqual([
			`This session arrived here, and ${OVER} ${ON}`,
		]);
	});

	it("is told nothing of it where a copy of it here that answers may be on another log", () => {
		const root = folder(made, "steer");

		expect(
			tellLeft(root, SESSION, [], {
				before: ["/a/one.jsonl.aside-1"],
				answered: true,
			}),
		).toBeUndefined();
		expect(told(root)).toEqual([]);
	});
});
