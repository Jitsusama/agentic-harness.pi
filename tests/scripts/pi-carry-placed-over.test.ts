/**
 * An arrival of a session that comes back to the folder it ran in on
 * the arriving machine, so the log that comes is placed under the name
 * its log there has. What that log took here meanwhile would be gone
 * with the write, where every other log is only renamed: it is kept
 * under another name first where it holds a message the one that came
 * doesn't, and the session is told of it, whole arrival or not. Where
 * a copy of the session here would take that word in its place, the
 * arrival's record carries the log's name on, and the first arrival
 * that can tell the session does.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	cameBackToItsLog as cameBack,
	recordedFor,
	thisProcess,
} from "./support/carried-back.ts";
import { linesOf } from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY7";
const SESSION = "01a19111-pi-placed";

const made: string[] = [];
afterEach(() => removeAll(made));

/** The session back where its log stands, which took a message since (support/carried-back.ts). */
const cameBackToItsLog = (refused = false) =>
	cameBack(made, QUEST, SESSION, refused);

/** A pi's record of the session, open or closed on a quit. */
const recorded = recordedFor(SESSION);

/**
 * Takes the session's record out of `registry`, as where its pi is
 * gone and the record with it: one closed on a quit that names a
 * process still running reads as a pi that is only ending.
 */
const unrecorded = (registry: string) =>
	rmSync(join(registry, `${SESSION}.json`));

/** What the arrival says where it tells the session of no log kept first. */
const UNSTEERED = new RegExp(
	`^pi-carry: ${SESSION} isn't steered of the logs kept before a copy was written over them, since a copy of it here may answer its address: its arrival's record names them, \\S+/arrivals/${SESSION}\\.json\\.$`,
	"mu",
);

describe("pi-carry, arriving where the session's log stands under the name the one that came takes", () => {
	it("keeps that log under another name first where it holds a message the one that came doesn't, saying so on both streams and to the session", {
		timeout: 90_000,
	}, async () => {
		const { arrive, tree, told, record, log, keptAs, steered } =
			await cameBackToItsLog();

		const arrived = await arrive();

		const before = keptAs.exec(arrived.stderr)?.[1] ?? "";
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr.split("\n")).toHaveLength(2);
		expect(linesOf(arrived.stdout).at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: tree }],
			before,
		});
		expect(readFileSync(before, "utf8")).toContain("one more thing");
		expect(readFileSync(log, "utf8"), "the one that came").not.toContain(
			"one more thing",
		);
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
		expect(record().untold, "it was told, so none is carried on").toBe(
			undefined,
		);
		expect(record().told, "the record names what was told").toEqual([before]);
	});

	// The early record is the only word of that log an arrival killed
	// while it reads the older ones leaves, so one that can't be written
	// is said as it fails, by name, and the arrival goes on.
	it("says at once where the log kept first couldn't be recorded, and arrives all the same", {
		timeout: 90_000,
	}, async () => {
		const { arrive, told, recordAt, keptAs, steered } =
			await cameBackToItsLog();
		// A link where the arrivals folder stood: no record is written
		// through one, since whoever made it chose where that lands.
		const elsewhere = join(dirname(dirname(recordAt)), "elsewhere");
		mkdirSync(elsewhere);
		rmSync(dirname(recordAt), { recursive: true });
		symlinkSync(elsewhere, dirname(recordAt));

		const arrived = await arrive();

		const before = keptAs.exec(arrived.stderr)?.[1] ?? "";
		const lines = arrived.stderr.split("\n");
		const early = lines.findIndex((line) =>
			line.startsWith(
				`pi-carry: couldn't record the log kept first at once, ${before}: `,
			),
		);
		const last = lines.findIndex((line) =>
			line.startsWith("pi-carry: couldn't record this arrival: "),
		);
		expect(before, "the log was kept first").not.toBe("");
		expect(early, "the early record's failure names the log").not.toBe(-1);
		expect(last, "the record written as it ends failed too").toBeGreaterThan(
			early,
		);
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(readdirSync(elsewhere), "nothing went through the link").toEqual([]);
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
	});

	// No later arrival finds that log again, so a steer that can't be
	// written mustn't be the last word of it.
	it("carries the name on where the session couldn't be told, and tells it once the next arrival can", {
		timeout: 120_000,
	}, async () => {
		const { arrive, told, record, recordAt, state, keptAs, steered } =
			await cameBackToItsLog();
		// A plain file where the steer inboxes go: none can be written.
		const UNTOLD =
			"pi-carry: couldn't tell the session of the logs kept before a copy was written over them: ";
		rmSync(state("steer"), { recursive: true, force: true });
		mkdirSync(dirname(state("steer")), { recursive: true });
		writeFileSync(state("steer"), "no folder");

		const untold = await arrive();
		const before = keptAs.exec(untold.stderr)?.[1] ?? "";
		const carriedOn = record();
		rmSync(state("steer"));
		const arrived = await arrive();

		expect(untold.code, "it arrived whole").toBe(0);
		// The line says what went untold as it was, a log kept first and
		// no older one left, and where the record lies that names it.
		const line = untold.stderr
			.split("\n")
			.find((one) => one.startsWith(UNTOLD));
		expect(line, untold.stderr).toBeDefined();
		expect(
			line?.endsWith(
				`; its arrival's record names the logs kept as untold still, ${recordAt}`,
			),
			line,
		).toBe(true);
		expect(existsSync(before), "the log was kept first").toBe(true);
		expect(carriedOn.untold).toEqual([before]);
		expect(carriedOn.told, "nothing was told").toBe(undefined);
		expect(arrived.code, "the next arrived whole").toBe(0);
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
		expect(record().untold, "told, so no more carried").toBe(undefined);
		expect(record().told).toEqual([before]);
	});

	// A steer names the first five and says the record names the rest.
	it("names every log kept first in the steer or in the record the steer names, where more were carried on than a steer says", {
		timeout: 90_000,
	}, async () => {
		const { arrive, told, record, recordAt, log, keptAs } =
			await cameBackToItsLog();
		const earlier = Array.from({ length: 6 }, (_, day) => {
			const kept = `${log}.kept-2026110${day + 1}T090000000Z`;
			writeFileSync(
				kept,
				`${JSON.stringify({ type: "session", id: SESSION })}\n`,
			);
			return kept;
		});
		writeFileSync(recordAt, JSON.stringify({ ...record(), untold: earlier }));

		const arrived = await arrive();

		const before = keptAs.exec(arrived.stderr)?.[1] ?? "";
		const all = [...earlier, before];
		const [steer, ...more] = told().map((one) => one.text);
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(more, "one steer").toEqual([]);
		expect(steer).toContain(
			`; and 2 more, which its arrival's record named as it was written, ${recordAt}, `,
		);
		expect(
			all.filter((kept) => steer?.includes(`${kept};`)),
			"those the steer names",
		).toEqual(earlier.slice(0, 5));
		expect(record().told, "the record names every one").toEqual(all);
		expect(record().untold, "told, so none is carried on").toBe(undefined);
	});

	// Its holder starts it by its log's path, which is the one that
	// came by now: no copy woken is on another log, so it is told.
	it("tells the session of the log kept first though it is held parked here, where no other log of it is left", {
		timeout: 90_000,
	}, async () => {
		const { parked, arrive, told, log, keptAs, steered } =
			await cameBackToItsLog();
		parked(log);

		const arrived = await arrive();

		const before = keptAs.exec(arrived.stderr)?.[1] ?? "";
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr).not.toContain("isn't steered of");
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
	});

	// An arrival that isn't whole starts no pi, and the one after finds
	// the copy this one placed where the log kept first stood: nothing
	// would ever say where the person's turns went.
	it("tells the session of the log kept first though the arrival didn't come whole, once, however many follow", {
		timeout: 120_000,
	}, async () => {
		const { arrive, told, keptAs, steered } = await cameBackToItsLog(true);

		const refused = await arrive();
		const again = await arrive();

		const before = keptAs.exec(refused.stderr)?.[1] ?? "";
		expect(refused.code, "it didn't arrive whole").toBe(1);
		expect(again.code, "nor the one after").toBe(1);
		expect(again.stderr, "which kept none").not.toContain(
			"kept under another name first",
		);
		expect(told().map((steer) => steer.text)).toEqual([steered(before)]);
	});

	// A pi that runs the session holds the turns of the log it opened,
	// whatever stands under that name by now: it would take either word
	// for its own, on a log that isn't the one that came.
	it("steers nothing where a pi here runs the session, of the log kept first or of who carried it, and keeps that log's name in its record", {
		timeout: 90_000,
	}, async () => {
		const { arrive, told, kept, record, state, tree, keptAs } =
			await cameBackToItsLog();
		recorded(join(state("quest-workflow"), "sessions"), tree, thisProcess());

		const arrived = await arrive("--by", "Z9Y8X7", "--why", "its camera work");

		const before = keptAs.exec(arrived.stderr)?.[1] ?? "";
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(existsSync(before), "the log was kept first").toBe(true);
		expect(arrived.stderr).toMatch(UNSTEERED);
		expect(told(), "a copy here would take either word").toEqual([]);
		expect(kept()).toMatchObject({ steer: "withheld" });
		expect(record().untold).toEqual([before]);
	});

	// No later arrival finds the log kept first again: the copy that
	// came stands where it stood, and holds all the next one brings.
	it("tells the session of a log an earlier arrival kept first and told nobody of, once no copy here would take the word", {
		timeout: 150_000,
	}, async () => {
		const { arrive, told, record, state, tree, keptAs, steered } =
			await cameBackToItsLog();
		const registry = join(state("quest-workflow"), "sessions");
		recorded(registry, tree, thisProcess());
		const untold = await arrive();
		const before = keptAs.exec(untold.stderr)?.[1] ?? "";
		unrecorded(registry);

		const arrived = await arrive();
		const again = await arrive();

		expect(record().untold, "once told, none is carried on").toBe(undefined);
		expect(existsSync(before), "the log was kept first").toBe(true);
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(arrived.stderr, "which kept none itself").not.toContain(
			"kept under another name first",
		);
		expect(again.code, "and the one after").toBe(0);
		expect(
			told().map((steer) => steer.text),
			"told once",
		).toEqual([steered(before)]);
	});

	// An arrival that isn't whole tells of nothing else, so short of
	// this it would ask nothing of who answers, and write no name down.
	it("carries the name on from an arrival that didn't come whole too, until one can tell the session", {
		timeout: 150_000,
	}, async () => {
		const { arrive, told, record, state, before, keptAs, steered } =
			await cameBackToItsLog(true);
		const registry = join(state("quest-workflow"), "sessions");
		recorded(registry, before, thisProcess());

		const refused = await arrive();
		const keptFirst = keptAs.exec(refused.stderr)?.[1] ?? "";
		const carriedOn = record().untold;
		const still = await arrive();
		const stillCarried = record().untold;
		unrecorded(registry);
		const freed = await arrive();

		expect(refused.code, "it didn't arrive whole").toBe(1);
		expect(refused.stderr).toMatch(UNSTEERED);
		expect(carriedOn).toEqual([keptFirst]);
		expect(still.stderr, "the next says so again").toMatch(UNSTEERED);
		expect(stillCarried, "and carries it on").toEqual([keptFirst]);
		expect(freed.code, "nor the last").toBe(1);
		expect(told().map((steer) => steer.text)).toEqual([steered(keptFirst)]);
		expect(record().untold, "told, so no more carried").toBe(undefined);
	});
});
