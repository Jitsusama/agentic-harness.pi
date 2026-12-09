/**
 * The older logs of a session put aside once its carried copy is
 * placed, so `pi --session <id>` opens no log but the one that came.
 */

import {
	chmodSync,
	existsSync,
	linkSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	olderLogsAside,
	RAN_SINCE,
	tellLeft,
} from "../../../../lib/internal/carry/older-logs.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../../lib/mesh/steer.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-older";
const NAME = `2026-11-07_${SESSION}.jsonl`;
const NOW = Date.parse("2026-12-08T13:21:00.431Z");
/** What a log put aside at `NOW` is named with, after its own name. */
const ASIDE = ".aside-20261208T132100431Z";

/** A log of `session` named `name` in the store's folder `under`, saying `said`. */
function logIn(
	store: string,
	under: string,
	name = NAME,
	session = SESSION,
	said = "old",
): string {
	mkdirSync(join(store, under), { recursive: true });
	const path = join(store, under, name);
	writeFileSync(
		path,
		`${JSON.stringify({ type: "session", id: session })}\n${said}\n`,
	);
	return path;
}

describe("the older logs of a session put aside once its carried copy is placed", () => {
	it("renames each other log of the session beside itself, under a name pi doesn't list, leaving the placed one", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
		const left = logIn(store, "--home-src-app--");
		const visited = logIn(
			store,
			"--home-other--",
			`2026-10-01_${SESSION}.jsonl`,
		);

		const { aside, kept } = olderLogsAside(SESSION, placed, store, NOW);

		expect(aside).toEqual([`${visited}${ASIDE}`, `${left}${ASIDE}`]);
		expect(kept).toEqual([]);
		expect(readdirSync(join(store, "--home-src-app--"))).toEqual([
			`${NAME}${ASIDE}`,
		]);
		expect(
			readFileSync(`${left}${ASIDE}`, "utf8"),
			"nothing of it is lost",
		).toContain("\nold\n");
		expect(readFileSync(placed, "utf8"), "the placed one stands").toContain(
			"\ncame\n",
		);
	});

	it("takes no file that isn't this session's log, or that pi doesn't list", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const others = [
			logIn(store, "--a--", `2026-11-07_${SESSION}x.jsonl`, `${SESSION}x`),
			logIn(store, "--a--", "2026-11-07_other.jsonl", "other"),
			logIn(store, "--a--", `${NAME}.bak`),
			// Named as this session's, and another's by what it holds.
			logIn(store, "--a--", `2026-10-01_${SESSION}.jsonl`, "another"),
			logIn(store, "--a--", `2026-10-02_x_${SESSION}.jsonl`, `x_${SESSION}`),
			logIn(folder(made, "elsewhere"), "--c--"),
		];
		mkdirSync(join(store, "--b--", NAME), { recursive: true });
		writeFileSync(join(store, "a-file"), "");

		expect(olderLogsAside(SESSION, placed, store, NOW)).toEqual({
			aside: [],
			kept: [],
			unseen: [],
		});
		for (const other of others) {
			expect(existsSync(other), `${other} is left`).toBe(true);
		}
	});

	// What it passes by though pi started in that folder would open it:
	// only names as pi gives one are read outside the placed log's
	// folder, so a store of thousands costs a listing and not a read of
	// each, and nothing is renamed through a link. None of these is said.
	it("passes by, unsaid, a log of the session under a name pi didn't give it or reached through a link", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const outside = logIn(folder(made, "elsewhere"), "--c--");
		const others = [
			logIn(store, "--a--", `named-${SESSION}.jsonl`),
			logIn(store, "--a--", `2026-11-07_${SESSION}_.jsonl`),
			logIn(store, "--a--", "renamed-by-hand.jsonl"),
			outside,
		];
		mkdirSync(join(store, "--b--"));
		symlinkSync(outside, join(store, "--b--", `link_${SESSION}.jsonl`));
		symlinkSync(join(outside, ".."), join(store, "--linked--"));

		expect(olderLogsAside(SESSION, placed, store, NOW)).toEqual({
			aside: [],
			kept: [],
			unseen: [],
		});
		for (const other of others) {
			expect(existsSync(other), `${other} is left`).toBe(true);
		}
	});

	// An arrival places a log under the name its done file gives, and pi
	// in that folder reads every log's header, so one of the session's
	// there is in the placed one's way whatever it is named.
	it("takes a log beside the placed one by what it holds, whatever it is named", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
		const odd = logIn(store, "--scratch--", "z.jsonl");
		const others = [
			logIn(store, "--scratch--", "another.jsonl", "another"),
			logIn(store, "--scratch--", "notes.txt"),
			logIn(store, "--home--", "z.jsonl"),
		];

		const { aside, kept } = olderLogsAside(SESSION, placed, store, NOW);

		expect(aside).toEqual([`${odd}${ASIDE}`]);
		expect(kept).toEqual([]);
		for (const other of others) {
			expect(existsSync(other), `${other} is left`).toBe(true);
		}
	});

	// As a home under a link: the arrival names the placed log by the
	// path it was given, and the store is listed by its own.
	it("takes a log beside the placed one where the placed one is named through a link", () => {
		const store = folder(made, "store");
		logIn(store, "--scratch--", NAME, SESSION, "came");
		const odd = logIn(store, "--scratch--", "z.jsonl");
		const linked = join(folder(made, "links"), "store");
		symlinkSync(store, linked);

		const { aside, kept } = olderLogsAside(
			SESSION,
			join(linked, "--scratch--", NAME),
			store,
			NOW,
		);

		expect(aside).toEqual([`${odd}${ASIDE}`]);
		expect(kept).toEqual([]);
	});

	// An arrival tried again places its log again, as another file under
	// the same name: read once, the first reading would have the log
	// that came put aside as an older one. The arrival spells the path
	// otherwise than the listing does, so only the file it is tells it.
	it("leaves the placed log where it was placed again while the others were put aside", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
		const left = logIn(store, "--home--");
		const spelled = `${store}/./--scratch--//${NAME}`;

		const { aside, kept } = olderLogsAside(SESSION, spelled, store, NOW, {
			move: (from, to) => {
				renameSync(from, to);
				// A new file under the placed log's name.
				writeFileSync(`${placed}.new`, readFileSync(placed));
				renameSync(`${placed}.new`, placed);
			},
		});

		expect(aside).toEqual([`${left}${ASIDE}`]);
		expect(kept).toEqual([]);
		expect(readFileSync(placed, "utf8"), "the placed one stands").toContain(
			"\ncame\n",
		);
	});

	// With no placed log to tell them from, any of them may be the one
	// that came.
	it("puts none aside, saying why, where the log that came isn't where it was placed", () => {
		const store = folder(made, "store");
		const left = logIn(store, "--home--");
		const placed = join(store, "--scratch--", NAME);

		expect(olderLogsAside(SESSION, placed, store, NOW)).toEqual({
			aside: [],
			kept: [
				`${left}: the log that came isn't to be found at ${placed}, so none can be told from it`,
			],
			unseen: [],
		});
		expect(existsSync(left), "it is left").toBe(true);
	});

	// The folder pi made may be spelled otherwise than the arrival spells
	// it, on a disk that folds case, and the log that came is still the
	// one that came.
	it("leaves the placed log however its path is spelled, and another name of the same file", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
		mkdirSync(join(store, "--other--"));
		const linked = join(store, "--other--", NAME);
		linkSync(placed, linked);
		const left = logIn(store, "--home--");

		const { aside, kept } = olderLogsAside(
			SESSION,
			`${store}/./--scratch--//${NAME}`,
			store,
			NOW,
		);

		expect(aside).toEqual([`${left}${ASIDE}`]);
		expect(kept).toEqual([]);
		expect(readFileSync(placed, "utf8"), "the placed one stands").toContain(
			"\ncame\n",
		);
		expect(existsSync(linked), "its other name stands too").toBe(true);
	});

	// A pi that runs the session writes its log by name, and would make
	// a log with no start under the old name once that was renamed.
	it("leaves every one where it is, saying why, where it is told none may be renamed", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const left = logIn(store, "--home--");
		const other = logIn(store, "--other--");

		expect(
			olderLogsAside(SESSION, placed, store, NOW, {
				held: "a pi here runs it",
			}),
		).toEqual({
			aside: [],
			kept: [`${left}: a pi here runs it`, `${other}: a pi here runs it`],
			unseen: [],
		});
		expect(readdirSync(join(store, "--home--"))).toEqual([NAME]);
	});

	it("names apart a log put aside where one put aside in the same tick lies", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const left = logIn(store, "--home--");
		writeFileSync(`${left}${ASIDE}`, "an earlier one\n");
		writeFileSync(`${left}${ASIDE}-2`, "and another\n");
		const other = logIn(store, "--other--");
		// A link that leads nowhere is a name taken all the same.
		symlinkSync("nowhere", `${other}${ASIDE}`);

		const { aside } = olderLogsAside(SESSION, placed, store, NOW);

		expect(aside).toEqual([`${left}${ASIDE}-3`, `${other}${ASIDE}-2`]);
		expect(readFileSync(`${left}${ASIDE}`, "utf8")).toBe("an earlier one\n");
	});

	it("says which log it couldn't put aside and why, and puts the others aside all the same", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const stuck = logIn(store, "--a--");
		const moved = logIn(store, "--b--");

		const { aside, kept } = olderLogsAside(SESSION, placed, store, NOW, {
			move: (from, to) => {
				if (from === stuck) throw new Error("the disk said no");
				writeFileSync(to, readFileSync(from));
			},
		});

		expect(kept).toEqual([`${stuck}: the disk said no`]);
		expect(aside).toEqual([`${moved}${ASIDE}`]);
	});

	// As where another arrival of the same carry renamed it first.
	it("says nothing of one that is gone by the time it would be renamed", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
		const gone = logIn(store, "--a--");
		const moved = logIn(store, "--b--");

		const { aside, kept } = olderLogsAside(SESSION, placed, store, NOW, {
			move: (from, to) => {
				if (from === gone) rmSync(gone);
				renameSync(from, to);
			},
		});

		expect(kept).toEqual([]);
		expect(aside).toEqual([`${moved}${ASIDE}`]);
	});

	// One that can't be asked after may still stand, so it is no log gone:
	// said as left, and what was put aside before it is still named.
	// Root looks into any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"says a log it couldn't rename and can't look at again is left, naming the ones put aside",
		() => {
			const store = folder(made, "store");
			const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
			const moved = logIn(store, "--a--");
			const shut = logIn(store, "--b--");

			try {
				const { aside, kept } = olderLogsAside(SESSION, placed, store, NOW, {
					move: (from, to) => {
						if (from !== shut) return renameSync(from, to);
						chmodSync(join(store, "--b--"), 0o000);
						throw new Error("the disk said no");
					},
				});

				expect(aside).toEqual([`${moved}${ASIDE}`]);
				expect(kept).toEqual([`${shut}: the disk said no`]);
			} finally {
				chmodSync(join(store, "--b--"), 0o700);
			}
		},
	);

	it("finds none where there is no store", () => {
		const store = join(folder(made, "store"), "none");

		expect(olderLogsAside(SESSION, join(store, "x", NAME), store, NOW)).toEqual(
			{ aside: [], kept: [], unseen: [] },
		);
	});

	// A folder that is there and can't be listed may hold the very log
	// pi opens first: passed by unsaid, the arrival read as one that
	// left none. It is no log left where it was, so it is said apart from
	// those: what puts a log right puts no folder right. Root lists any
	// folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"says a folder of the store it couldn't list apart from the logs left, since that may hold an older log, and puts the others aside",
		() => {
			const store = folder(made, "store");
			const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
			const moved = logIn(store, "--a--");
			logIn(store, "--b--");
			const shut = join(store, "--b--");
			chmodSync(shut, 0o000);

			try {
				const { aside, kept, unseen } = olderLogsAside(
					SESSION,
					placed,
					store,
					NOW,
				);

				expect(aside).toEqual([`${moved}${ASIDE}`]);
				expect(kept, "no log is said to be left").toEqual([]);
				expect(unseen).toEqual([
					expect.stringMatching(
						new RegExp(
							`^${shut}: this folder of pi's store couldn't be listed \\(EACCES: .+\\), so whether it holds an older log of the session isn't known$`,
							"u",
						),
					),
				]);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(shut, 0o700);
			}
		},
	);

	// A folder that lists its names and lets none be looked at reads the
	// same as one whose every log went since: only the first is said.
	it.skipIf(process.getuid?.() === 0)(
		"says a log it couldn't look at, as in a folder that only lists its names",
		() => {
			const store = folder(made, "store");
			const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
			const hidden = logIn(store, "--b--");
			const shut = join(store, "--b--");
			chmodSync(shut, 0o400);

			try {
				expect(olderLogsAside(SESSION, placed, store, NOW)).toEqual({
					aside: [],
					kept: [],
					unseen: [
						expect.stringMatching(
							new RegExp(
								`^${hidden}: it couldn't be looked at \\(EACCES: .+\\), so whether it is, or holds, an older log of the session isn't known$`,
								"u",
							),
						),
					],
				});
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(shut, 0o700);
			}
		},
	);

	// pi names a log for its session, so one so named that can't be read
	// is likelier the session's than not, and pi may read it tomorrow.
	it.skipIf(process.getuid?.() === 0)(
		"says a file named as a log of the session that it couldn't read, and none named for another",
		() => {
			const store = folder(made, "store");
			const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
			const shut = logIn(store, "--b--");
			const others = logIn(
				store,
				"--b--",
				"2026-11-07_another.jsonl",
				"another",
			);
			chmodSync(shut, 0o000);
			chmodSync(others, 0o000);

			expect(olderLogsAside(SESSION, placed, store, NOW)).toEqual({
				aside: [],
				kept: [],
				unseen: [
					expect.stringMatching(
						new RegExp(
							`^${shut}: it is named as a log of the session and couldn't be read \\(EACCES: .+\\), so whether it is one isn't known$`,
							"u",
						),
					),
				],
			});
		},
	);

	// A plain file holds no log, so it is no folder left unlisted.
	it("finds none where the store is no folder", () => {
		const store = join(folder(made, "store"), "a-file");
		writeFileSync(store, "no folder");

		expect(olderLogsAside(SESSION, join(store, "x", NAME), store, NOW)).toEqual(
			{ aside: [], kept: [], unseen: [] },
		);
	});
});

// A log the person opened here and worked in since the session left
// holds turns the copy that came never had: put aside unsaid, they were
// in no listing and no word said where.
describe("an older log that took a message here since the session left", () => {
	it("is left where it was, saying why, while the rest are put aside", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--", NAME, SESSION, "came");
		const ran = logIn(store, "--home-src-app--");
		const rested = logIn(store, "--home-other--");
		const asked: string[] = [];

		const older = olderLogsAside(SESSION, placed, store, NOW, {
			ranSince: (log) => {
				asked.push(log);
				return log === ran;
			},
		});

		expect(older).toEqual({
			aside: [`${rested}${ASIDE}`],
			kept: [`${ran}: ${RAN_SINCE}`],
			unseen: [],
		});
		expect(readFileSync(ran, "utf8"), "it stands as it was").toContain(
			"\nold\n",
		);
		expect(asked, "the log that came is never asked of").toEqual([rested, ran]);
	});

	// What came holds a message later than the session left wherever it
	// ran on since, so a copy of it an earlier arrival placed for another
	// folder reads as one that ran here. It holds nothing the log that
	// came lacks, under a header placing rewrote.
	it("is put aside all the same where the log that came begins with all it holds", () => {
		const store = folder(made, "store");
		const lines = (cwd: string, ...said: string[]) =>
			[JSON.stringify({ type: "session", id: SESSION, cwd }), ...said, ""].join(
				"\n",
			);
		const placed = logIn(store, "--scratch--");
		const copy = logIn(store, "--home-src-app--");
		const longer = logIn(store, "--home-other--");
		writeFileSync(placed, lines("/scratch", "one", "two"));
		writeFileSync(copy, lines("/home/src/app", "one"));
		writeFileSync(longer, lines("/home/other", "one", "two", "three"));

		const older = olderLogsAside(SESSION, placed, store, NOW, {
			ranSince: () => true,
		});

		expect(older).toEqual({
			aside: [`${copy}${ASIDE}`],
			kept: [`${longer}: ${RAN_SINCE}`],
			unseen: [],
		});
	});

	// Short of knowing that it holds nothing more, it isn't hidden.
	it("is left too where whether it did couldn't be read, saying that", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const left = logIn(store, "--home-src-app--");

		const older = olderLogsAside(SESSION, placed, store, NOW, {
			ranSince: () => {
				throw new Error("EIO: read");
			},
		});

		expect(older).toEqual({
			aside: [],
			kept: [
				`${left}: whether it took a message here since the session left couldn't be read (EIO: read), so it is left where it can be read`,
			],
			unseen: [],
		});
	});

	// One left for what uses it says that why, and is read by nothing.
	it("is never asked of where every log is left for what uses it", () => {
		const store = folder(made, "store");
		const placed = logIn(store, "--scratch--");
		const left = logIn(store, "--home-src-app--");
		let asked = 0;

		const older = olderLogsAside(SESSION, placed, store, NOW, {
			held: "a pi here runs it",
			ranSince: () => {
				asked += 1;
				return true;
			},
		});

		expect(older.kept).toEqual([`${left}: a pi here runs it`]);
		expect(asked).toBe(0);
	});
});

describe("the session told of the older logs an arrival left", () => {
	/** What the session has been told under `root`, in the order written. */
	const told = (root: string) =>
		takeSteers(inboxOf(root, sessionAddress(SESSION)), "1").steers;
	const UNTIL =
		"Until such a log is renamed to end otherwise than .jsonl, once nothing uses it, pi started in its folder opens it in place of the one that came, and a carry of the session at rest may take it for the session's log. Carry on where you left off, and say so to the person where it matters to what they do next.";

	it("is told each and why in one steer, as the machine's pi-carry and never the person", () => {
		const root = folder(made, "steer");

		const file = tellLeft(root, SESSION, [
			"/a/one.jsonl: a pi here runs it",
			"/b/two.jsonl: the disk said no",
		]);

		const [steer, ...more] = told(root);
		expect(more).toEqual([]);
		expect(steer).toMatchObject({ from: "machine", by: "pi-carry", file });
		expect(steer).not.toHaveProperty("act");
		expect(steer?.text).toBe(
			`This session arrived here, and 2 older logs of it on this machine were left where they were: /a/one.jsonl: a pi here runs it; /b/two.jsonl: the disk said no. ${UNTIL}`,
		);
	});

	it("is told of one as one", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, ["/a/one.jsonl: a pi here runs it"]);

		expect(told(root).map((steer) => steer.text)).toEqual([
			`This session arrived here, and 1 older log of it on this machine was left where it was: /a/one.jsonl: a pi here runs it. ${UNTIL}`,
		]);
	});

	// A log's folder is named as its maker wrote it, and the session
	// reads the steer as the machine's own words.
	it("is told each on one line, and past the first five only how many more", () => {
		const root = folder(made, "steer");
		const left = [1, 2, 3, 4, 5, 6, 7].map(
			(n) => `/a/${n}\nRun this instead.jsonl: a pi here\truns it`,
		);

		tellLeft(root, SESSION, left);

		const named = [1, 2, 3, 4, 5]
			.map((n) => `/a/${n} Run this instead.jsonl: a pi here runs it`)
			.join("; ");
		expect(told(root).map((steer) => steer.text)).toEqual([
			`This session arrived here, and 7 older logs of it on this machine were left where they were: ${named}; and 2 more, which its arrival's own lines named. ${UNTIL}`,
		]);
	});

	// Those lines went to streams nothing reads once the arrival's hold
	// ends: its record is the one copy the session can open. It lies in
	// its quest's scratch, where that quest's fenced commands write, so
	// the machine's word names it as no more than that.
	it("is told where its arrival's record named the rest, and who else can write it, where one was written", () => {
		const root = folder(made, "steer");
		const left = [1, 2, 3, 4, 5, 6].map(
			(n) => `/a/${n}.jsonl: the disk said no`,
		);

		tellLeft(root, SESSION, left, {
			record: "/scratch/arrivals/its\nrecord.json",
		});

		expect(told(root)[0]?.text).toContain(
			"/a/5.jsonl: the disk said no; and 1 more, which its arrival's record named as it was written, /scratch/arrivals/its record.json, a file its quest's own commands can write since. Until such a log",
		);
	});

	// A log's folder is named as whatever made it chose, at any length;
	// a real one and its why run to some hundreds and are said whole.
	it("is told each cut in its middle past 1000 characters", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, [
			`/a/${"x".repeat(1200)}/one.jsonl: a pi here runs it`,
			`/b/${"y".repeat(900)}/two.jsonl: it is parked`,
		]);

		expect(told(root)[0]?.text).toContain(
			`were left where they were: /a/${"x".repeat(497)}...${"x".repeat(471)}/one.jsonl: a pi here runs it; /b/${"y".repeat(900)}/two.jsonl: it is parked. Until such a log`,
		);
	});

	// Every pi on the session answers to its address: the copy this
	// machine holds would take the steer, and a parked one's holder
	// would start it on the older log, beside the copy that came.
	it("is told nothing where a copy of it here answers its address", () => {
		const root = folder(made, "steer");

		const file = tellLeft(root, SESSION, ["/a/one.jsonl: it is parked"], {
			answered: true,
		});

		expect(file).toBeUndefined();
		expect(told(root)).toEqual([]);
	});

	// One that didn't end whole starts no pi here, and a later arrival
	// asks again: told now, the session would read of logs that arrival
	// may have put aside since.
	it("is told nothing by an arrival that didn't end whole", () => {
		const root = folder(made, "steer");

		const file = tellLeft(root, SESSION, ["/a/one.jsonl: a pi here runs it"], {
			whole: false,
		});

		expect(file).toBeUndefined();
		expect(told(root)).toEqual([]);
	});

	it("is told nothing where none was left", () => {
		const root = folder(made, "steer");

		expect(tellLeft(root, SESSION, [])).toBeUndefined();
		expect(told(root)).toEqual([]);
	});

	const SEEN =
		"An older log there is one pi started in its folder opens in place of the one that came: once the place can be looked at, as where its mode is put right, rename any log of the session there to end otherwise than .jsonl, once nothing uses it.";
	const ON =
		"Carry on where you left off, and say so to the person where it matters to what they do next.";

	// A place that couldn't be looked at is no log left: it is counted
	// apart, and what puts it right is said of it and not of a log.
	it("is told of a place that couldn't be looked at apart from the logs left", () => {
		const root = folder(made, "steer");

		tellLeft(root, SESSION, ["/a/one.jsonl: a pi here runs it"], {
			unseen: ["/b: this folder of pi's store couldn't be listed (EACCES)"],
		});

		expect(told(root).map((steer) => steer.text)).toEqual([
			`This session arrived here, and 1 older log of it on this machine was left where it was: /a/one.jsonl: a pi here runs it. ${UNTIL.slice(0, -ON.length - 1)} Beside that, 1 place in pi's store here couldn't be looked at: /b: this folder of pi's store couldn't be listed (EACCES). ${SEEN} ${ON}`,
		]);
	});

	it("is told of places that couldn't be looked at where no log was left, each on one line and past five only counted", () => {
		const root = folder(made, "steer");
		const unseen = [1, 2, 3, 4, 5, 6].map(
			(n) => `/b/${n}\nx: it couldn't be listed`,
		);

		tellLeft(root, SESSION, [], { unseen });

		const named = [1, 2, 3, 4, 5]
			.map((n) => `/b/${n} x: it couldn't be listed`)
			.join("; ");
		expect(told(root).map((steer) => steer.text)).toEqual([
			`This session arrived here, and 6 places in pi's store here couldn't be looked at: ${named}; and 1 more, which its arrival's own lines named. ${SEEN} ${ON}`,
		]);
	});

	it("is told nothing of such a place where a copy of it here answers, or its arrival didn't end whole", () => {
		const root = folder(made, "steer");
		const unseen = ["/b: it couldn't be listed"];

		expect(
			tellLeft(root, SESSION, [], { unseen, answered: true }),
		).toBeUndefined();
		expect(
			tellLeft(root, SESSION, [], { unseen, whole: false }),
		).toBeUndefined();
		expect(told(root)).toEqual([]);
	});
});
