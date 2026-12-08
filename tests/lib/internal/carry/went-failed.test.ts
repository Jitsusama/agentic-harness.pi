/**
 * Whether a session whose carry from this machine failed before
 * anything started elsewhere is away, as the word its node left beside
 * the done file says: one that names that very done file, of a carry
 * no machine has said anything home of since.
 *
 * A carry closes its session before its node pushes what it wrote. On
 * 8 December a push failed after that, nothing started anywhere, and
 * every start of the session here was turned away for a carry that
 * never left.
 */

import { existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carriedAway,
	carryFailedHere,
	dropFailedCarries,
	startTurnedAway,
} from "../../../../lib/internal/carry/went.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-went";
const QUEST = "QEST-20261107-CARRY4";
const OTHER = "QEST-20261107-OTHER1";
const HERE = "desk";
const LEFT = Date.parse("2026-12-07T07:00:00.000Z");
const NOW = LEFT + 10 * 60_000;

/** A file at `path` last written at `at`. */
function writtenAt(path: string, at: number, text = "{}"): string {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
	utimesSync(path, at / 1000, at / 1000);
	return path;
}

/** The stamp a done file written at `at` holds. */
const stampOf = (at: number) => new Date(at).toISOString();

/**
 * The done file a carry of the session from here wrote at `at`, for
 * `quest`, holding `stamp` as when it was written.
 */
function done(
	workspaces: string,
	at: number,
	quest = QUEST,
	stamp: string | undefined = stampOf(at),
): string {
	return writtenAt(
		join(workspaces, quest, "handover", HERE, `${SESSION}.done.json`),
		at,
		JSON.stringify({
			session: SESSION,
			quest,
			cwd: "~",
			trees: [],
			...(stamp === undefined ? {} : { at: stamp }),
		}),
	);
}

/** What `worker` said home of the session's arrival, stamped `at`. */
function saidHome(
	workspaces: string,
	at: number,
	word: Record<string, unknown>,
	worker = "kestrel",
): string {
	return writtenAt(
		join(workspaces, QUEST, `outbox.from-${worker}`, `${SESSION}.arrival.json`),
		at,
		JSON.stringify({ session: SESSION, at: stampOf(at), ...word }),
	);
}

/** The record an arrival of the session here left at `at`, coming whole. */
function arrived(workspaces: string, at: number, quest = QUEST): string {
	return writtenAt(
		join(workspaces, quest, "arrivals", `${SESSION}.json`),
		at,
		JSON.stringify({ whole: true }),
	);
}

/**
 * The word a node left beside the session's done file here that the
 * carry whose done file was written at `of` failed at `step`, naming
 * `session`; the word itself written at `written`.
 */
function failed(
	workspaces: string,
	of: number,
	step = "push",
	session = SESSION,
	written = of + 5_000,
): string {
	return writtenAt(
		join(workspaces, QUEST, "handover", HERE, `${SESSION}.carry-failed.json`),
		written,
		JSON.stringify({
			session,
			carry: `${SESSION}:2026-12-07T07:00:00Z`,
			to: "kestrel",
			step,
			done: stampOf(of),
			at: stampOf(written),
		}),
	);
}

const asked = (workspaces: string, log?: string) => ({
	workspaces,
	session: SESSION,
	here: HERE,
	now: NOW,
	...(log === undefined ? {} : { log }),
});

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

	// The word says nothing started there. A machine that said anything
	// home of the session's arrival since says something did: the same
	// done file pushed again and gone through, or a word that is wrong.
	it.each([
		["its arrival is under way", { arriving: true }],
		["it came whole", { whole: true }],
		["it didn't come whole", { whole: false, why: "No file came." }],
	])("is still away where a machine said home since that %s", (_, word) => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, word, "osprey");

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

		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
		expect(
			carryFailedHere({ ...asked(workspaces), session: "../x" }),
		).toBeUndefined();
	});
});

// Once the session runs here again its failed carry's done file still
// stood: a later carry of its quest pushed that file as it was, and a
// second copy started on the other machine. So the start that is let
// in takes it away.
describe("taking away the done file of each carry of a session that failed", () => {
	it("removes the done file the word names, and leaves the word, which then answers nothing", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		dropFailedCarries(asked(workspaces));

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(existsSync(word), "the word stands").toBe(true);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
		expect(carriedAway(asked(workspaces))).toBeUndefined();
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

		dropFailedCarries(asked(stale));
		dropFailedCarries(asked(arrived));
		dropFailedCarries({ ...asked(stale), session: "../x" });

		expect(existsSync(later), "a word of the carry before").toBe(true);
		expect(existsSync(there), "said home of since").toBe(true);
	});
});
