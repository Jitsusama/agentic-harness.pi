/**
 * Whether a session whose carry from this machine failed before
 * anything started elsewhere is away, as the word its node left beside
 * the done file says: one that names that very done file, of a carry
 * no machine has said home since that a pi started there.
 *
 * A carry closes its session before its node pushes what it wrote. On
 * 8 December a push failed after that, nothing started anywhere, and
 * every start of the session here was turned away for a carry that
 * never left.
 */

import {
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	dropFailedCarries,
	dropWrongCarries,
} from "../../../../lib/internal/carry/set-aside.ts";
import {
	carriedAway,
	carryFailedHere,
	failedCarryHere,
	neverLeft,
	startTurnedAway,
	whereItWent,
} from "../../../../lib/internal/carry/went.ts";
import {
	arrived,
	asideIn,
	asked,
	done,
	failed,
	HERE,
	LEFT,
	NOW,
	OTHER,
	openedIn,
	QUEST,
	SESSION,
	saidHome,
	stampOf,
	writtenAt,
} from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

describe("whether a session whose carry from this machine failed is away", () => {
	it.each(["push", "share"] as const)(
		"isn't, where the word beside its done file says its carry failed at its %s",
		(step) => {
			const workspaces = folder(made, "workspaces");
			done(workspaces, LEFT);
			failed(workspaces, LEFT, step);

			expect(carriedAway(asked(workspaces))).toBeUndefined();
			expect(carryFailedHere(asked(workspaces))).toBe(step);
		},
	);

	it("is let in to start, with its log here", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const log = writtenAt(
			join(folder(made, "logs"), `${SESSION}.jsonl`),
			LEFT - 1,
			"",
		);

		expect(
			startTurnedAway({ ...asked(workspaces, log), env: {} }),
		).toBeUndefined();
	});

	// The next carry writes its own done file, which the old word
	// doesn't name.
	it("is away again once a later carry of it went, the word of the failed one still there", () => {
		const workspaces = folder(made, "workspaces");
		failed(workspaces, LEFT - 60_000);
		done(workspaces, LEFT);

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	// A push that times out says so late: by then the session was
	// opened here by hand and carried again, and that carry went.
	it("is away by a later carry that went, though the word of the one before it was written after", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT - 60_000, "push", SESSION, LEFT + 5_000);

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	// A done file put back by copy is stamped anew by its file system,
	// and is still the one the word names.
	it("isn't, where the word names its done file and was written before the file's own time", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT, QUEST, stampOf(LEFT - 60_000));
		failed(workspaces, LEFT - 60_000);

		expect(carriedAway(asked(workspaces))).toBeUndefined();
		expect(carryFailedHere(asked(workspaces))).toBe("push");
	});

	// An older harness's done file holds no stamp for a word to name.
	it("is still away where its done file holds no stamp", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT, QUEST, undefined);
		writtenAt(
			join(workspaces, QUEST, "handover", HERE, `${SESSION}.carry-failed.json`),
			LEFT + 5_000,
			JSON.stringify({ session: SESSION, to: "kestrel", step: "push" }),
		);

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	// The word says nothing started there. A machine that said home
	// since that the session's arrival is under way, or came whole, says
	// something did: the same done file pushed again and gone through,
	// or a word that is wrong.
	it.each([
		["its arrival is under way", { arriving: true }],
		["it came whole", { whole: true }],
	])("is still away where a machine said home since that %s", (_, word) => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, word, "osprey");

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	// A share that fails part-way may hand over the done file without
	// its bundles. The arrival that finds it so starts no pi, which is
	// what the node's word says too.
	it("isn't, where all a machine said home since is that its arrival didn't come whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT, "share");
		saidHome(
			workspaces,
			LEFT + 90_000,
			{ whole: false, why: "No file came." },
			"osprey",
		);

		expect(carriedAway(asked(workspaces))).toBeUndefined();
		expect(carryFailedHere(asked(workspaces))).toBe("share");
		expect(neverLeft(asked(workspaces))).toBe("share");
	});

	it("is still away where one machine's arrival didn't come whole and another's is under way", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, { whole: false }, "osprey");
		saidHome(workspaces, LEFT + 95_000, { arriving: true }, "kestrel");

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	it("isn't, where what a machine said home is of a carry before this one", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT - 61_000, { whole: true });

		expect(carriedAway(asked(workspaces))).toBeUndefined();
		expect(carryFailedHere(asked(workspaces))).toBe("push");
	});

	// A done file put back by copy is written anew, minutes after its
	// carry: weighed by the file's time, what a machine said home in
	// between read as an earlier carry's, and the wrong word stood.
	it("is still away where a machine said home after its carry and before its done file was put back by copy", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT + 5 * 60_000, QUEST, stampOf(LEFT));
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 2 * 60_000, { arriving: true });
		const away = carriedAway(asked(workspaces));

		expect(away).toEqual({
			at: LEFT + 5 * 60_000,
			made: LEFT,
			quests: [QUEST],
			wrong: true,
		});
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
		// The machine is looked for by the time the carry was weighed by:
		// by the file's, the word that decided it read as an earlier
		// carry's, and the start turned away was told of no machine.
		expect(
			whereItWent(away ?? { at: 0, quests: [] }, {
				...asked(workspaces),
				rows: undefined,
			}),
		).toEqual({ kind: "there", to: "kestrel", seen: "arriving" });
	});

	it("was made when the earliest stamp says, where two quests' done files were written at one time", () => {
		const workspaces = folder(made, "workspaces");
		const put = LEFT + 5 * 60_000;
		done(workspaces, put, QUEST, stampOf(LEFT + 60_000));
		done(workspaces, put, OTHER, stampOf(LEFT));

		expect(carriedAway(asked(workspaces))).toMatchObject({
			at: put,
			made: LEFT,
		});
	});

	// A machine whose clock runs ahead says home a word stamped ahead of
	// this one. Left out, the word that the carry failed stood for as
	// long as that clock was ahead, and a start was let in beside it.
	it("is still away where a machine said home since, stamped ahead of this machine's clock", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, NOW + 5 * 60_000, { arriving: true });

		expect(carriedAway(asked(workspaces))?.wrong, "its word was wrong").toBe(
			true,
		);
		expect(neverLeft(asked(workspaces))).toBeUndefined();
	});

	it("is still away where the word names another session, or a step a start may follow", () => {
		const other = folder(made, "workspaces");
		done(other, LEFT);
		failed(other, LEFT, "push", "01a19111-other");
		const arrive = folder(made, "workspaces");
		done(arrive, LEFT);
		failed(arrive, LEFT, "arrive");

		expect(carriedAway(asked(other))?.at, "another session").toBe(LEFT);
		expect(carriedAway(asked(arrive))?.at, "another step").toBe(LEFT);
		expect(carryFailedHere(asked(arrive))).toBeUndefined();
	});

	// A word answers the done file it lies beside, and no other quest's.
	it("is still away by another quest's carry that went, where only one quest's failed", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT - 60_000);
		failed(workspaces, LEFT - 60_000);
		done(workspaces, LEFT, OTHER);

		expect(carriedAway(asked(workspaces))).toEqual({
			at: LEFT,
			quests: [OTHER],
		});
		expect(
			carryFailedHere(asked(workspaces)),
			"its newest carry didn't fail",
		).toBeUndefined();
	});

	// The carry before the failed one is judged as it was: come back
	// from, or not.
	it("is judged by the carry before it, where its newest failed", () => {
		const back = folder(made, "workspaces");
		done(back, LEFT - 60_000, OTHER);
		arrived(back, LEFT - 30_000, OTHER);
		done(back, LEFT);
		failed(back, LEFT);
		const gone = folder(made, "workspaces");
		done(gone, LEFT - 60_000, OTHER);
		done(gone, LEFT);
		failed(gone, LEFT);

		expect(carriedAway(asked(back)), "come back from").toBeUndefined();
		expect(carriedAway(asked(gone)), "not come back from").toEqual({
			at: LEFT - 60_000,
			quests: [OTHER],
		});
		expect(carryFailedHere(asked(gone)), "its newest did fail").toBe("push");
	});

	it("says no carry failed of a session never carried from here, or one no file could be named for", () => {
		const workspaces = folder(made, "workspaces");
		failed(workspaces, LEFT);
		const climbing = folder(made, "workspaces");
		plantedAbove(climbing);

		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
		expect(
			carryFailedHere({ ...asked(climbing), session: "../x" }),
			"an id that climbs out of the handover",
		).toBeUndefined();
	});

	// A session still open here asks this before it takes anything again.
	it("never left, where its newest carry failed and no carry before it is still away", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT, "share");
		const gone = folder(made, "workspaces");
		done(gone, LEFT - 60_000, OTHER);
		done(gone, LEFT);
		failed(gone, LEFT);
		const went = folder(made, "workspaces");
		done(went, LEFT);
		// A word of the carry before lies there still, and the session
		// went by its next carry and came back: no carry of it failed.
		const back = folder(made, "workspaces");
		failed(back, LEFT - 20 * 60_000);
		done(back, LEFT);
		arrived(back, LEFT + 60_000);

		expect(neverLeft(asked(workspaces))).toBe("share");
		expect(
			neverLeft(asked(back)),
			"come back, beside an earlier carry's word",
		).toBeUndefined();
		expect(
			neverLeft(asked(gone)),
			"a carry before it is not come back from",
		).toBeUndefined();
		expect(neverLeft(asked(went)), "no word").toBeUndefined();
		expect(
			neverLeft(asked(folder(made, "workspaces"))),
			"no done file yet, as while its carry is under way",
		).toBeUndefined();
	});
});

/**
 * A done file and its word for the id `../x`, which names a file one
 * folder above this machine's handover: where they would lie if an id
 * were ever joined to a path unread.
 */
function plantedAbove(workspaces: string): string {
	const above = join(workspaces, QUEST, "handover");
	mkdirSync(join(above, HERE), { recursive: true });
	writtenAt(
		join(above, "x.carry-failed.json"),
		LEFT + 5_000,
		JSON.stringify({
			session: "../x",
			carry: "x:2026-12-07T07:00:00Z",
			to: "kestrel",
			step: "push",
			done: stampOf(LEFT),
			at: stampOf(LEFT + 5_000),
		}),
	);
	return writtenAt(
		join(above, "x.done.json"),
		LEFT,
		JSON.stringify({
			session: "../x",
			quest: QUEST,
			cwd: "~",
			trees: [],
			at: stampOf(LEFT),
		}),
	);
}

// Once the session runs here again its failed carry's done file still
// stood: a later carry of its quest pushed that file as it was, and a
// second copy started on the other machine. So the start that is let
// in sets it aside, under a name no share reads as a done file.
describe("setting aside the done file of each carry of a session that failed", () => {
	it("renames the done file the word names, as it was written, and leaves the word", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const held = readFileSync(file, "utf8");
		const word = failed(workspaces, LEFT);

		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([]);

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(readFileSync(asideIn(workspaces), "utf8")).toBe(held);
		expect(existsSync(word), "the word stands").toBe(true);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});

	// A window that waits on the carry may look only after the start
	// that was let in: with the done file gone it saw no failed carry,
	// and waited its twenty minutes for an arrival nothing would make.
	it("still says the carry failed to a window that looks after it, and sets nothing aside twice", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT, "share");
		dropFailedCarries(asked(workspaces));

		expect(carryFailedHere(asked(workspaces))).toBe("share");
		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([]);
		expect(existsSync(asideIn(workspaces)), "set aside still").toBe(true);
	});

	// The word may be wrong: a push that timed out as its bytes landed.
	// With the done file removed, nothing here said the session had left
	// once the other machine's arrival began, and every later start was
	// let in beside it.
	it("is away again where a machine said home of that carry after the start that was let in", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { arriving: true });

		expect(carriedAway(asked(workspaces))).toEqual({
			at: LEFT,
			quests: [QUEST],
			wrong: true,
		});
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
		expect(neverLeft(asked(workspaces))).toBeUndefined();
	});

	// A session let in on the word takes messages, which read as its
	// having run here since it left: they were taken on the word's say,
	// so they don't answer a machine that says the carry reached it.
	it.each([
		["its done file was set aside", "aside"],
		["its done file still stands", "stands"],
		// Its node takes the word back before it pushes that handover again.
		["its done file was set aside and the word taken back since", "unsaid"],
	])(
		"is away again though it took a message here once let in, where %s",
		(_, how) => {
			const workspaces = folder(made, "workspaces");
			done(workspaces, LEFT);
			const word = failed(workspaces, LEFT);
			if (how !== "stands") dropFailedCarries(asked(workspaces));
			const log = join(folder(made, "logs"), `${SESSION}.jsonl`);
			writeFileSync(
				log,
				`${JSON.stringify({ type: "message", timestamp: stampOf(LEFT + 120_000) })}\n`,
			);
			const before = carriedAway(asked(workspaces, log));

			saidHome(workspaces, LEFT + 90_000, { arriving: true });
			if (how === "unsaid") rmSync(word);

			expect(before, "while only the word stands").toBeUndefined();
			expect(carriedAway(asked(workspaces, log))).toEqual({
				at: LEFT,
				quests: [QUEST],
				wrong: true,
			});
		},
	);

	// An arrival that didn't come whole started no pi, so the word was
	// right, and what the session took here since is its own.
	it("lives here once it took a message, where all a machine said home is that its arrival didn't come whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT, "share");
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { whole: false });
		const log = join(folder(made, "logs"), `${SESSION}.jsonl`);
		writeFileSync(
			log,
			`${JSON.stringify({ type: "message", timestamp: stampOf(LEFT + 120_000) })}\n`,
		);

		expect(carriedAway(asked(workspaces, log))).toBeUndefined();
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});

	// Its node tries again under the same quest, and that carry truly
	// fails: set aside over the first, the first's done file would be
	// gone, and with it all that the other machine's word answers.
	it("is away for a carry whose word was wrong, though a later carry of the same quest then failed", () => {
		const workspaces = folder(made, "workspaces");
		const first = LEFT - 5 * 60_000;
		done(workspaces, first);
		failed(workspaces, first);
		dropFailedCarries(asked(workspaces));
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, first + 90_000, { whole: true });

		expect(carriedAway(asked(workspaces))).toEqual({
			at: first,
			quests: [QUEST],
			wrong: true,
		});
		expect(neverLeft(asked(workspaces))).toBeUndefined();
	});

	// Its quest then holds two carries of it, and is named once.
	it("is away for its next carry of the same quest, the quest named once, where the one set aside went after all", () => {
		const workspaces = folder(made, "workspaces");
		const first = LEFT - 5 * 60_000;
		done(workspaces, first);
		const word = failed(workspaces, first);
		dropFailedCarries(asked(workspaces));
		rmSync(word);
		done(workspaces, LEFT);
		saidHome(workspaces, first + 90_000, { whole: true });

		expect(carriedAway(asked(workspaces))).toEqual({
			at: LEFT,
			quests: [QUEST],
		});
	});

	// Only its newest carry's wrong word outweighs what it took since.
	it("lives here once it took a message after a later carry that went, whatever word was wrong before it", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT - 60_000);
		failed(workspaces, LEFT - 60_000);
		saidHome(workspaces, LEFT - 30_000, { arriving: true });
		done(workspaces, LEFT, OTHER);
		const log = join(folder(made, "logs"), `${SESSION}.jsonl`);
		writeFileSync(
			log,
			`${JSON.stringify({ type: "message", timestamp: stampOf(LEFT + 120_000) })}\n`,
		);

		expect(carriedAway(asked(workspaces))?.at, "with no log").toBe(LEFT);
		expect(carriedAway(asked(workspaces, log))).toBeUndefined();
	});

	// One no word was ever said of lives here once it took a message.
	it("still reads as run here since where no word said its carry failed", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, { arriving: true });
		const log = join(folder(made, "logs"), `${SESSION}.jsonl`);
		writeFileSync(
			log,
			`${JSON.stringify({ type: "message", timestamp: stampOf(LEFT + 120_000) })}\n`,
		);

		expect(carriedAway(asked(workspaces, log))).toBeUndefined();
	});

	// Its node takes the word away before the next push. What was set
	// aside then says nothing, of a failure or of a leaving.
	it("answers nothing once its word is gone", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		rmSync(word);

		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});

	it("is judged by its next carry's done file, whatever was set aside before it", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT - 60_000);
		failed(workspaces, LEFT - 60_000);
		dropFailedCarries(asked(workspaces));
		done(workspaces, LEFT);

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	it("sets a second failed carry's aside over the first's", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT - 60_000);
		failed(workspaces, LEFT - 60_000);
		dropFailedCarries(asked(workspaces));
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([]);

		expect(
			JSON.parse(readFileSync(asideIn(workspaces), "utf8")).at,
			"the stamp of what is set aside",
		).toBe(stampOf(LEFT));
		expect(carryFailedHere(asked(workspaces))).toBe("push");
	});

	// A fenced command writes its own quest's scratch, and can swap a
	// folder there for a link to a handover it can't write: read through
	// it, another quest's done file would be the one set aside. Nor is
	// a name given to rename it to by hand, which would go through it.
	it("moves nothing through a handover that is a link, and says what it left standing, naming no way to move it", () => {
		const unwritable = folder(made, "workspaces");
		const real = done(unwritable, LEFT);
		failed(unwritable, LEFT);
		const workspaces = folder(made, "workspaces");
		mkdirSync(join(workspaces, QUEST, "handover"), { recursive: true });
		symlinkSync(
			join(unwritable, QUEST, "handover", HERE),
			join(workspaces, QUEST, "handover", HERE),
		);
		const through = join(
			workspaces,
			QUEST,
			"handover",
			HERE,
			`${SESSION}.done.json`,
		);

		expect(dropFailedCarries(asked(workspaces)), "left standing").toEqual([
			{
				file: through,
				why: `${join(workspaces, QUEST, "handover", HERE)} is a link or no folder, so the carry isn't placed through it.`,
			},
		]);

		expect(existsSync(real), "the done file the link led to").toBe(true);
	});

	it("says why a done file it couldn't move stands, as the disk said it", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		// A folder that holds something, where the file set aside would go.
		mkdirSync(join(asideIn(workspaces), "held"), { recursive: true });

		const [stood, ...more] = dropFailedCarries(asked(workspaces));

		expect(more, "what else stands").toEqual([]);
		expect(stood?.file).toBe(file);
		expect(stood?.why).toMatch(/EISDIR|ENOTEMPTY|EEXIST/);
		expect(existsSync(file), "its done file stands").toBe(true);
	});

	// Two starts of one session, or a start and the session still open,
	// read the same carry and set it aside a moment apart.
	it("counts a done file another start set aside meanwhile as none left standing", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		let named = 0;

		const stood = dropFailedCarries(asked(workspaces), (from, to) => {
			named += 1;
			// The moment between the look and the setting aside.
			renameSync(from, asideIn(workspaces));
			linkSync(from, to);
		});

		expect(stood, "left standing").toEqual([]);
		expect(named, "it came to be set aside").toBe(1);
		expect(existsSync(file), "its done file stands").toBe(false);
		expect(existsSync(asideIn(workspaces)), "set aside by the other").toBe(
			true,
		);
	});

	it("answers when its node said the newest carry failed, beside the step", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT, "share");

		expect(failedCarryHere(asked(workspaces))).toEqual({
			step: "share",
			said: LEFT + 5_000,
		});
		dropFailedCarries(asked(workspaces));
		expect(failedCarryHere(asked(workspaces)), "once set aside").toEqual({
			step: "share",
			said: LEFT + 5_000,
		});
	});

	it("answers no time where the word holds none that reads as one", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		const said = JSON.parse(readFileSync(word, "utf8"));
		writeFileSync(word, JSON.stringify({ ...said, at: "lately" }));

		expect(failedCarryHere(asked(workspaces))).toEqual({ step: "push" });
		expect(failedCarryHere(asked(folder(made, "none")))).toBeUndefined();
	});

	it("leaves the done file of a carry that went, under another quest", () => {
		const workspaces = folder(made, "workspaces");
		const went = done(workspaces, LEFT - 60_000, OTHER);
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		dropFailedCarries(asked(workspaces));

		expect(existsSync(file), "the failed carry's").toBe(false);
		expect(existsSync(went), "the one that went").toBe(true);
	});

	it("leaves a done file no believed word names, or one a machine said home of since", () => {
		const stale = folder(made, "workspaces");
		const later = done(stale, LEFT);
		failed(stale, LEFT - 60_000);
		const arrived = folder(made, "workspaces");
		const there = done(arrived, LEFT);
		failed(arrived, LEFT);
		saidHome(arrived, LEFT + 90_000, { arriving: true });

		const climbing = folder(made, "workspaces");
		const above = plantedAbove(climbing);

		dropFailedCarries(asked(stale));
		dropFailedCarries(asked(arrived));
		dropFailedCarries({ ...asked(climbing), session: "../x" });

		expect(existsSync(later), "a word of the carry before").toBe(true);
		expect(existsSync(there), "said home of since").toBe(true);
		expect(existsSync(above), "one an id climbing out would name").toBe(true);
	});
});

// A word that was wrong outweighs what the session took here since, so
// a start the person's variable opened would be turned away again the
// next time without it. He chose this machine: the carry is settled.
describe("setting aside each carry of a session whose word was wrong, opened here by the person's variable", () => {
	it("sets its standing done file aside under a name nothing reads, so the session is away no more", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, { arriving: true });

		expect(dropWrongCarries(asked(workspaces)), "left standing").toEqual([]);

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(existsSync(openedIn(workspaces)), "set aside as opened").toBe(true);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});

	it("sets aside again the one a start that was let in had set aside", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { whole: true });

		expect(dropWrongCarries(asked(workspaces)), "left standing").toEqual([]);

		expect(existsSync(asideIn(workspaces)), "what was set aside").toBe(false);
		expect(existsSync(openedIn(workspaces)), "set aside as opened").toBe(true);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});

	it("leaves a carry no word said failed, and one whose word stands", () => {
		const went = folder(made, "workspaces");
		const gone = done(went, LEFT);
		saidHome(went, LEFT + 90_000, { arriving: true });
		const stayed = folder(made, "workspaces");
		const here = done(stayed, LEFT);
		failed(stayed, LEFT);

		expect(dropWrongCarries(asked(went))).toEqual([]);
		expect(dropWrongCarries(asked(stayed))).toEqual([]);

		expect(existsSync(gone), "the carry that went").toBe(true);
		expect(existsSync(here), "the carry that failed").toBe(true);
	});

	it("moves nothing through a handover that is a link, and says what it left standing, naming no way to move it", () => {
		const unwritable = folder(made, "workspaces");
		const real = done(unwritable, LEFT);
		failed(unwritable, LEFT);
		const workspaces = folder(made, "workspaces");
		mkdirSync(join(workspaces, QUEST, "handover"), { recursive: true });
		symlinkSync(
			join(unwritable, QUEST, "handover", HERE),
			join(workspaces, QUEST, "handover", HERE),
		);
		saidHome(workspaces, LEFT + 90_000, { arriving: true });

		expect(dropWrongCarries(asked(workspaces)), "left standing").toEqual([
			{
				file: join(workspaces, QUEST, "handover", HERE, `${SESSION}.done.json`),
				why: `${join(workspaces, QUEST, "handover", HERE)} is a link or no folder, so the carry isn't placed through it.`,
			},
		]);

		expect(existsSync(real), "the done file the link led to").toBe(true);
	});
});
