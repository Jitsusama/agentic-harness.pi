/**
 * Whether a session whose carry from this machine failed before
 * anything started elsewhere is away, as the word its node left beside
 * the done file says.
 *
 * A carry closes its session before its node pushes what it wrote. On
 * 8 December a push failed after that, nothing started anywhere, and
 * every start of the session here was turned away for a carry that
 * never left.
 */

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carriedAway,
	carryFailedHere,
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

/** The done file a carry of the session from here wrote at `at`, for `quest`. */
function done(workspaces: string, at: number, quest = QUEST): string {
	return writtenAt(
		join(workspaces, quest, "handover", HERE, `${SESSION}.done.json`),
		at,
		JSON.stringify({ session: SESSION, quest, cwd: "~", trees: [] }),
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
 * The word a node left at `at` beside the session's done file here that
 * its carry failed at `step`, naming `session`.
 */
function failed(
	workspaces: string,
	at: number,
	step = "push",
	session = SESSION,
): string {
	return writtenAt(
		join(workspaces, QUEST, "handover", HERE, `${SESSION}.carry-failed.json`),
		at,
		JSON.stringify({
			session,
			carry: `${SESSION}:2026-12-07T07:00:00Z`,
			to: "kestrel",
			step,
			at: new Date(at).toISOString(),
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
			failed(workspaces, LEFT + 5_000, step);

			expect(carriedAway(asked(workspaces))).toBeUndefined();
			expect(carryFailedHere(asked(workspaces))).toBe(step);
		},
	);

	it("is let in to start, with its log here", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT + 5_000);
		const log = writtenAt(
			join(folder(made, "logs"), `${SESSION}.jsonl`),
			LEFT - 1,
			"",
		);

		expect(
			startTurnedAway({ ...asked(workspaces, log), env: {} }),
		).toBeUndefined();
	});

	// The next carry writes a newer done file, which the old word
	// doesn't answer.
	it("is away again once a later carry of it went, the word of the failed one still there", () => {
		const workspaces = folder(made, "workspaces");
		failed(workspaces, LEFT - 60_000);
		done(workspaces, LEFT);

		expect(carriedAway(asked(workspaces))?.at).toBe(LEFT);
		expect(carryFailedHere(asked(workspaces))).toBeUndefined();
	});

	it("is still away where the word names another session, or a step a start may follow", () => {
		const other = folder(made, "workspaces");
		done(other, LEFT);
		failed(other, LEFT + 5_000, "push", "01a19111-other");
		const arrive = folder(made, "workspaces");
		done(arrive, LEFT);
		failed(arrive, LEFT + 5_000, "arrive");

		expect(carriedAway(asked(other))?.at, "another session").toBe(LEFT);
		expect(carriedAway(asked(arrive))?.at, "another step").toBe(LEFT);
		expect(carryFailedHere(asked(arrive))).toBeUndefined();
	});

	// A word answers the done file it lies beside, and no other quest's.
	it("is still away by another quest's carry that went, where only one quest's failed", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT - 60_000);
		failed(workspaces, LEFT - 50_000);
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
		failed(back, LEFT + 5_000);
		const gone = folder(made, "workspaces");
		done(gone, LEFT - 60_000, OTHER);
		done(gone, LEFT);
		failed(gone, LEFT + 5_000);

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
