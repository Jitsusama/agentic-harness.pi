/**
 * What a session's carries from this machine say where the word of a
 * failed one moved since it was first read: taken back by its node
 * between two looks, answered by a later carry's word home, or by a
 * machine that said a pi started there after the done file was set
 * aside.
 */

import { spawnSync } from "node:child_process";
import {
	existsSync,
	linkSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	dropFailedCarries,
	dropWrongCarries,
	letInHere,
} from "../../../../lib/internal/carry/set-aside.ts";
import {
	finishStaged,
	stagingOf,
} from "../../../../lib/internal/carry/stage.ts";
import {
	carriedAway,
	carryFailedHere,
	neverLeft,
	whereItWent,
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
} from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

// Its node takes a word back where it finds the session started
// elsewhere, at any moment: also between the look that lets a start in
// and the move of its done file.
describe("letting a session in here on the word that its carry failed", () => {
	it("sets the failed carry's done file aside and answers none left standing", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(letInHere(asked(workspaces))).toEqual({ stood: [] });

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(true);
	});

	it("answers the carry it is away by, and moves nothing, where the word was taken back since", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		const before = carriedAway(asked(workspaces));
		rmSync(word);

		expect(before, "while the word stood").toBeUndefined();
		expect(letInHere(asked(workspaces))).toEqual({
			away: { at: LEFT, quests: [QUEST] },
		});

		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
	});

	// Between the read that found the word and the done file's setting
	// aside, too: read again once the file has its second name, a word
	// that went leaves the done file standing as it was.
	it("takes back what it set aside, and answers the carry it is away by, where the word was taken back as the file was set aside", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), (from, to) => {
			linkSync(from, to);
			if (to === asideIn(workspaces)) rmSync(word);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(readdirSync(dirname(file)), "all its handover holds").toEqual([
			basename(file),
		]);
	});

	// Named a second time by another start, whose own look at the word
	// came before it went. Each start restores by a name of its own, so
	// the second name is any start's to take back once the first stands.
	it("takes the second name back, though another start gave it, where the word was taken back since", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		linkSync(file, asideIn(workspaces));
		let named = 0;

		const settled = letInHere(asked(workspaces), (from, to) => {
			named += 1;
			if (named === 1) rmSync(word);
			linkSync(from, to);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(readdirSync(dirname(file)), "all its handover holds").toEqual([
			basename(file),
		]);
	});

	// Another start read the word while it stood and took the first name
	// away; then its node took the word back. Taken back as it was, the
	// done file had no name left, and nothing a machine's later word
	// home is weighed against.
	it("gives the done file its own name again where another start took that away and the word was taken back since", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), (from, to) => {
			linkSync(from, to);
			if (to !== asideIn(workspaces)) return;
			rmSync(file);
			rmSync(word);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
	});

	// Two starts set one carry aside as its node takes the word back:
	// the other, which read the word gone, gave the done file its name
	// again and took the second away, between this one's read of the
	// word and its taking the first name away.
	it("leaves the done file a name where another start took the second name back as this one took the first away", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), linkSync, (path) => {
			rmSync(asideIn(workspaces));
			rmSync(word);
			rmSync(path);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(readdirSync(dirname(file)), "all its handover holds").toEqual([
			basename(file),
		]);
	});

	// The word is read between the two names, and its node may take it
	// back and read the folder for its push between that read and the
	// first name's going: read once more after, a word that went gives
	// the done file its name again, and the session is away by it.
	it("gives the done file its own name again where the word was taken back as that name went", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), linkSync, (path) => {
			rmSync(path);
			rmSync(word);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
	});

	// By then the session's next carry may have written its own done
	// file under that name: the one set aside keeps its second name, a
	// carry long over, and the newer is the one the session is away by.
	it("keeps it set aside where the word went and a newer carry's done file has its name by then", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		const later = LEFT + 60_000;

		const settled = letInHere(asked(workspaces), linkSync, (path) => {
			rmSync(path);
			rmSync(word);
			done(workspaces, later);
		});

		expect(settled).toEqual({ away: { at: later, quests: [QUEST] } });
		expect(JSON.parse(readFileSync(file, "utf8")).at).toBe(stampOf(later));
		expect(
			JSON.parse(readFileSync(asideIn(workspaces), "utf8")).at,
			"the carry set aside",
		).toBe(stampOf(LEFT));
	});

	// A start and a carry of one session may run a moment apart, where
	// it is still open in another pi: the carry's done file takes the
	// name of the one this start read, whose word still stands. Set
	// aside on that word, the newer carry had no done file to push.
	it.each([
		["renamed over it", true],
		["written into it", false],
	])(
		"leaves a newer carry's done file standing, %s since the failed one was read",
		(_, over) => {
			const workspaces = folder(made, "workspaces");
			const file = done(workspaces, LEFT);
			failed(workspaces, LEFT);
			const later = LEFT + 60_000;
			let named = 0;

			const settled = letInHere(asked(workspaces), (from, to) => {
				named += 1;
				if (named > 1) return linkSync(from, to);
				if (over) renameSync(done(workspaces, later, OTHER), file);
				else done(workspaces, later);
				linkSync(from, to);
			});

			// The word that still lies there answers the carry before.
			expect(settled).toEqual({
				away: {
					at: later,
					quests: [QUEST],
					doubted: "it answers another done file than this one",
				},
			});
			expect(JSON.parse(readFileSync(file, "utf8")).at).toBe(stampOf(later));
			expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
		},
	);

	// What stands under the name is judged again once it is named: a
	// newer carry's file, one that reads as no done file, and one whose
	// stamp is no string where the one read held a string, are none of
	// them the file the word names.
	it.each([
		[
			"a newer carry's",
			(workspaces: string) => done(workspaces, LEFT + 60_000),
		],
		[
			"what reads as no done file",
			(workspaces: string) => {
				const file = done(workspaces, LEFT);
				writeFileSync(file, "no done file\n");
				return file;
			},
		],
		[
			"one whose stamp is no string",
			(workspaces: string) => {
				const file = done(workspaces, LEFT);
				const held = JSON.parse(readFileSync(file, "utf8"));
				writeFileSync(file, JSON.stringify({ ...held, at: [] }));
				utimesSync(file, LEFT / 1000, LEFT / 1000);
				return file;
			},
		],
	])("says that a done file left for %s stands, and why", (_, swapped) => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		let named = 0;

		const stood = dropFailedCarries(asked(workspaces), (from, to) => {
			named += 1;
			if (named === 1) swapped(workspaces);
			linkSync(from, to);
		});

		expect(stood).toEqual([
			{
				file,
				why: "what stood under its name by the time it was set aside isn't the done file its word names, so it was left as it is",
			},
		]);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
	});

	// The file has a name of the start's own by then, and the second
	// name holds something: a rename by hand to it is not the move
	// that failed, so none is named.
	it("answers what was left standing, with why and no name to move it to, where the file couldn't be moved", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		// A folder that holds something, where the file set aside would go.
		mkdirSync(join(asideIn(workspaces), "held"), { recursive: true });

		expect(letInHere(asked(workspaces))).toEqual({
			stood: [
				{
					file,
					why: expect.stringMatching(/EISDIR|ENOTEMPTY|EEXIST/),
				},
			],
		});
		// A name a start made for itself would be pushed with the handover.
		expect(
			readdirSync(dirname(file)).filter((name) =>
				name.includes(".carry-dropped.json."),
			),
			"names of its own left behind",
		).toEqual([]);
	});

	// A done file whose stamp is no string reads anew at each look, and
	// no two reads of it are one value: told apart, the file its
	// variable opens could never be set aside.
	it("sets aside, for the person's variable, a file whose stamp is no string", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		const aside = asideIn(workspaces);
		writeFileSync(
			aside,
			JSON.stringify({ ...JSON.parse(readFileSync(aside, "utf8")), at: [] }),
		);
		utimesSync(aside, LEFT / 1000, LEFT / 1000);
		saidHome(workspaces, LEFT + 90_000, { whole: true });

		expect(dropWrongCarries(asked(workspaces)).stood).toEqual([]);

		expect(readdirSync(dirname(file)).sort()).toEqual([
			`${SESSION}.carry-failed.json`,
			`${SESSION}.carry-opened.json`,
		]);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});

	// A carry killed after it placed its done file leaves its staging
	// folder, which the next carry judges by whether that done file
	// stands: found once the file was set aside, it would read as never
	// finished, and the done file of the carry before it be put back.
	it("finishes a carry staged for its handover whose process is gone, before its done file's name goes", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const left = join(stagingOf(dirname(file)), "carrying-left");
		mkdirSync(join(left, ".before"), { recursive: true });
		writeFileSync(join(left, ".before", basename(file)), "the one before\n");
		writeFileSync(
			join(left, ".carry.json"),
			JSON.stringify({
				into: dirname(file),
				owner: SESSION,
				machine: hostname(),
				pid: spawnSync(process.execPath, ["-e", ""]).pid,
				placed: [basename(file)],
			}),
		);

		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([]);
		finishStaged(dirname(file));

		expect(readdirSync(stagingOf(dirname(file))), "staged still").toEqual([]);
		expect(existsSync(file), "a done file was put back").toBe(false);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(true);
	});
});

describe("a failed carry's done file set aside where one was set aside before", () => {
	// An earlier carry of the quest failed and was set aside, and its
	// word is long gone: it is a carry long over, and this one's takes
	// its place.
	it("takes the place of an earlier carry's, long over", () => {
		const workspaces = folder(made, "workspaces");
		const first = LEFT - 30 * 60_000;
		done(workspaces, first);
		failed(workspaces, first);
		dropFailedCarries(asked(workspaces));
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([]);

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(
			JSON.parse(readFileSync(asideIn(workspaces), "utf8")).at,
			"the carry set aside",
		).toBe(new Date(LEFT).toISOString());
	});

	// Two starts doing so a moment apart each take the earlier one's
	// place: removed first and then named, the second start's removal
	// took the first start's fresh name, and the done file was lost.
	it("takes that place in one step, the name never empty and nothing else left beside it", () => {
		const workspaces = folder(made, "workspaces");
		const first = LEFT - 30 * 60_000;
		done(workspaces, first);
		failed(workspaces, first);
		dropFailedCarries(asked(workspaces));
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const there: boolean[] = [];

		dropFailedCarries(asked(workspaces), (from, to) => {
			there.push(existsSync(asideIn(workspaces)));
			linkSync(from, to);
		});

		expect(there, "a file set aside, at each naming").toEqual([
			true,
			true,
			true,
		]);
		expect(readdirSync(dirname(asideIn(workspaces))).sort()).toEqual([
			`${SESSION}.carry-dropped.json`,
			`${SESSION}.carry-failed.json`,
		]);
	});

	// Two starts of one session, or a start and the session still open,
	// read the same carry a moment apart: the other has named the done
	// file a second time and not yet taken its first name away.
	it("takes the done file's first name away where another start had just named it a second time", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		linkSync(file, asideIn(workspaces));

		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([]);

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(true);
	});
});

// A session still open here made one carry, and asks of that one: a
// later carry of it, made by another pi once it ran here again, writes
// its done file under the same name.
describe("asking whether a window's own carry is the one that failed", () => {
	it("answers the step where the failed carry holds the stamp the window's did", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(neverLeft(asked(workspaces), { stamp: stampOf(LEFT) })).toBe("push");
	});

	it("answers nothing where the failed carry is another, stamped since", () => {
		const workspaces = folder(made, "workspaces");
		const later = LEFT + 60_000;
		done(workspaces, later);
		failed(workspaces, later);

		expect(
			neverLeft(asked(workspaces), { stamp: stampOf(LEFT) }),
			"asked of the window's own",
		).toBeUndefined();
		expect(neverLeft(asked(workspaces)), "asked of the newest").toBe("push");
	});

	// A window whose own done file couldn't be read as it was marked
	// knows no stamp: it is not let in on a carry that holds one.
	it("answers nothing where the window knows no stamp and the failed carry holds one", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(neverLeft(asked(workspaces), { stamp: undefined })).toBeUndefined();
	});
});

describe("a failed carry set aside, answered by a word home since", () => {
	// A first carry truly failed and was set aside; the next of the same
	// quest went, and the worker's word home, stamped after both, reads
	// as the first's word having been wrong. The session came back, and
	// a third carry failed: the one set aside is then its newest carry
	// that no word says failed.
	it("isn't away once it came back here, though a later carry's word home answers the one set aside", () => {
		const workspaces = folder(made, "workspaces");
		const first = LEFT - 30 * 60_000;
		done(workspaces, first);
		const word = failed(workspaces, first);
		dropFailedCarries(asked(workspaces));
		rmSync(word);
		done(workspaces, LEFT - 20 * 60_000);
		saidHome(workspaces, LEFT - 19 * 60_000, { whole: true });
		const gone = carriedAway(asked(workspaces));
		arrived(workspaces, LEFT - 10 * 60_000);
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(gone?.at, "while it was away by the second").toBe(
			LEFT - 20 * 60_000,
		);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
		expect(carryFailedHere(asked(workspaces))).toBe("push");
		expect(neverLeft(asked(workspaces))).toBe("push");
	});

	// Its done file stands under no name a word home is weighed against
	// unless the carry is named, so a start turned away for it was told
	// nothing said where it runs.
	it("is said to have arrived on the machine whose word home says it came whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { whole: true });
		const away = carriedAway(asked(workspaces));

		expect(away, "the carry it is away by").toEqual({
			at: LEFT,
			quests: [QUEST],
			wrong: true,
		});
		expect(
			whereItWent(away ?? { at: 0, quests: [] }, {
				...asked(workspaces),
				rows: undefined,
			}),
		).toEqual({ kind: "there", to: "kestrel", seen: "arrived" });
	});

	it("is said to be arriving on the machine whose word home says its arrival is under way", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { arriving: true });
		const away = carriedAway(asked(workspaces));

		expect(
			whereItWent(away ?? { at: 0, quests: [] }, {
				...asked(workspaces),
				rows: undefined,
			}),
		).toEqual({ kind: "there", to: "kestrel", seen: "arriving" });
	});
});
