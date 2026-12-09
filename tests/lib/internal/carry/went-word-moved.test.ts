/**
 * What a session's carries from this machine say where the word of a
 * failed one moved since it was first read: taken back by its node
 * between two looks, answered by a later carry's word home, or by a
 * machine that said a pi started there after the done file was set
 * aside.
 */

import {
	existsSync,
	linkSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carriedAway,
	carryFailedHere,
	dropFailedCarries,
	letInHere,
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
		const names: string[][] = [];

		const settled = letInHere(asked(workspaces), (from, to) => {
			linkSync(from, to);
			names.push([from, to]);
			rmSync(word);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(names, "what was named beside the done file").toEqual([
			[file, asideIn(workspaces)],
		]);
		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
	});

	// Named a second time by another start, whose own look at the word
	// came before it went: that name is the other's to take back.
	it("leaves both names where another start had named it a second time and the word was taken back since", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		linkSync(file, asideIn(workspaces));

		const settled = letInHere(asked(workspaces), (from, to) => {
			rmSync(word);
			linkSync(from, to);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "the other's name").toBe(true);
	});

	// Its node takes a word back once the done file is gone, too, so the
	// done file stands under both names until the word was read again.
	it("leaves the done file standing until the word was read again", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const stood: boolean[] = [];

		dropFailedCarries(asked(workspaces), (from, to) => {
			linkSync(from, to);
			stood.push(existsSync(file));
		});

		expect(stood, "as it was named a second time").toEqual([true]);
		expect(existsSync(file), "once the word was read again").toBe(false);
	});

	// Another start read the word while it stood and took the first name
	// away; then its node took the word back. The second name is this
	// start's own: taken back as it was, the done file had no name left,
	// and nothing a machine's later word home is weighed against.
	it("gives the done file its own name again where another start took that away and the word was taken back since", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		let named = 0;

		const settled = letInHere(asked(workspaces), (from, to) => {
			linkSync(from, to);
			named += 1;
			if (named > 1) return;
			rmSync(from);
			rmSync(word);
		});

		expect(settled).toEqual({ away: { at: LEFT, quests: [QUEST] } });
		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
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

			const settled = letInHere(asked(workspaces), (from, to) => {
				if (over) renameSync(done(workspaces, later, OTHER), file);
				else done(workspaces, later);
				linkSync(from, to);
			});

			expect(settled).toEqual({ away: { at: later, quests: [QUEST] } });
			expect(JSON.parse(readFileSync(file, "utf8")).at).toBe(stampOf(later));
			expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
		},
	);

	it("says that a done file left for a newer carry's stands, and why", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), (from, to) => {
			done(workspaces, LEFT + 60_000);
			linkSync(from, to);
		});

		expect(stood).toEqual([
			{
				file,
				why: "what stood under its name by the time it was set aside isn't the done file its word names, so it was left as it is",
			},
		]);
	});

	it("answers what was left standing, with why, where the file couldn't be moved", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		// A folder that holds something, where the file set aside would go.
		mkdirSync(join(asideIn(workspaces), "held"), { recursive: true });

		expect(letInHere(asked(workspaces))).toEqual({
			stood: [{ file, why: expect.stringMatching(/EISDIR|ENOTEMPTY|EEXIST/) }],
		});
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

		expect(there, "a file set aside, at each naming").toEqual([true, true]);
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
