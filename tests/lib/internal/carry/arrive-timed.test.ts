/**
 * How long arriving took, step by step, through real git on a fake
 * clock: what it hands back for the timings log once it ends, whole,
 * refused or thrown.
 */

import { renameSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	ARRIVAL_WAIT_MS,
	type ArrivalLine,
	arrive,
} from "../../../../lib/internal/carry/arrive.ts";
import {
	doneFileOf,
	readHandover,
	writeHandover,
} from "../../../../lib/internal/carry/handover.ts";
import type { Timed } from "../../../../lib/internal/carry/timings.ts";
import {
	arrivals,
	fakeClock,
	QUEST,
	SESSION,
	scratchOf,
} from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

describe("timing an arrival", () => {
	it("times each step, from waiting for the done file to placing the session", async () => {
		const { from } = await carried(undefined, {
			notes: [{ text: "kept for later", tags: [] }],
		});
		const late = `${from}-landing`;
		renameSync(from, late);
		const clock = fakeClock((now) => {
			if (now === 4_000) renameSync(late, from);
		});

		const { whole, timings } = await arriveAt(
			folder(made, "arriving"),
			from,
			clock,
		);

		expect(whole, "it arrived whole").toBe(true);
		expect(timings).toEqual<Timed[]>([
			{
				at: 4_000,
				ms: 4_000,
				steps: [
					{ step: "wait", ms: 4_000 },
					{ step: "tree", ms: 0 },
					{ step: "notes", ms: 0 },
					{ step: "place", ms: 0 },
				],
			},
		]);
	});

	it("names the tree it failed at when one is refused, and goes on to place the session", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		await cloneAt(await bareOrigin(made), join(home, "src", "app"));

		const { whole, timings } = await arriveAt(home, from);

		expect(whole, "an arrival with a tree refused is not whole").toBe(false);
		expect(timings).toMatchObject([
			{
				failed: "tree",
				steps: [
					{ step: "wait" },
					{ step: "tree" },
					{ step: "notes" },
					{ step: "place" },
				],
			},
		]);
	});

	it("names the wait when nothing came in time", async () => {
		const from = join(folder(made, "scratch"), QUEST, "handover", "box");

		const { whole, timings } = await arriveAt(folder(made, "arriving"), from);

		expect(whole, "nothing arrived").toBe(false);
		expect(timings).toEqual<Timed[]>([
			{
				at: ARRIVAL_WAIT_MS,
				ms: ARRIVAL_WAIT_MS,
				failed: "wait",
				steps: [{ step: "wait", ms: ARRIVAL_WAIT_MS }],
			},
		]);
	});

	it("names the wait when told to stop while waiting, and says why", async () => {
		const from = join(folder(made, "scratch"), QUEST, "handover", "box");
		const stop = new AbortController();
		const clock = fakeClock((now) => {
			if (now === 3_000) stop.abort(new Error("it was told to stop (SIGTERM)"));
		});

		const { whole, said, timings } = await arriveAt(
			folder(made, "arriving"),
			from,
			clock,
			[],
			{ signal: stop.signal },
		);

		expect(whole, "a stopped arrival hasn't arrived").toBe(false);
		expect(timings).toEqual<Timed[]>([
			{
				at: 3_000,
				ms: 3_000,
				failed: "wait",
				steps: [{ step: "wait", ms: 3_000 }],
			},
		]);
		expect(said.at(-1)).toEqual({
			kind: "failed",
			why: `Stopped while waiting for ${doneFileOf(from, SESSION)}: it was told to stop (SIGTERM).`,
		});
	});

	it("names the wait when already stopped, though its done file is whole", async () => {
		const { from } = await carried();
		const stop = new AbortController();
		stop.abort("a person stopped it");

		const { whole, said, timings } = await arriveAt(
			folder(made, "arriving"),
			from,
			fakeClock(),
			[],
			{ signal: stop.signal },
		);

		expect(whole, "a stop wins over a done file already whole").toBe(false);
		expect(timings).toEqual<Timed[]>([
			{ at: 0, ms: 0, failed: "wait", steps: [{ step: "wait", ms: 0 }] },
		]);
		expect(said).toEqual([
			{
				kind: "failed",
				why: `Stopped while waiting for ${doneFileOf(from, SESSION)}: a person stopped it.`,
			},
		]);
	});

	// #2538's round (F1): a stop after the wait went unread, so an arrival
	// stopped while taking up its notes or placing its session still ended
	// whole, and pi started.
	it("names the notes when told to stop while taking them up, and places nothing", async () => {
		const { from } = await carried(undefined, {
			notes: [{ text: "kept for later", tags: [] }],
		});
		const stop = new AbortController();
		const said: ArrivalLine[] = [];
		const timings: Timed[] = [];

		const whole = await arrive({
			exec,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: (line) => said.push(line),
			signal: stop.signal,
			takeNotes: async (_quest, notes) => {
				stop.abort("a person stopped it");
				return notes.length;
			},
			timed: (timed) => {
				timings.push(timed);
			},
		});

		expect(whole, "a stopped arrival hasn't arrived").toBe(false);
		expect(timings).toMatchObject([
			{
				failed: "notes",
				steps: [{ step: "wait" }, { step: "tree" }, { step: "notes" }],
			},
		]);
		expect(said.at(-1)).toEqual({
			kind: "failed",
			why: "Stopped while taking up its notes: a person stopped it.",
		});
		expect(
			said.filter((line) => line.kind === "sessions"),
			"no session is said to stand here",
		).toEqual([]);
	});

	// #2640's round (A): a stop while its trees came was read only after
	// the notes, so they were taken up anyway and the stop named them.
	it("names the trees when told to stop while bringing them, and takes up no notes", async () => {
		const { from } = await carried(undefined, {
			notes: [{ text: "kept for later", tags: [] }],
		});
		const stop = new AbortController();
		const said: ArrivalLine[] = [];
		const timings: Timed[] = [];
		let noted = false;

		const whole = await arrive({
			exec,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: (line) => {
				said.push(line);
				if (line.kind === "tree") stop.abort("a person stopped it");
			},
			signal: stop.signal,
			takeNotes: async (_quest, notes) => {
				noted = true;
				return notes.length;
			},
			timed: (timed) => {
				timings.push(timed);
			},
		});

		expect(whole, "a stopped arrival hasn't arrived").toBe(false);
		expect(noted, "no notes are taken up").toBe(false);
		expect(timings).toMatchObject([
			{ failed: "tree", steps: [{ step: "wait" }, { step: "tree" }] },
		]);
		expect(said.at(-1)).toEqual({
			kind: "failed",
			why: "Stopped while bringing its trees: a person stopped it.",
		});
	});

	// #2640's round (B, C): a stop once the session was placed left the
	// line naming it as the last said, where every other place failure
	// says none stands here.
	it("names the place when told to stop while placing its session", async () => {
		const { from } = await carried();
		const stop = new AbortController();
		const said: ArrivalLine[] = [];
		const timings: Timed[] = [];

		const whole = await arrive({
			exec,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: (line) => {
				said.push(line);
				if (line.kind === "sessions") stop.abort("a person stopped it");
			},
			signal: stop.signal,
			takeNotes: async (_quest, notes) => notes.length,
			timed: (timed) => {
				timings.push(timed);
			},
		});

		expect(whole, "a stopped arrival hasn't arrived").toBe(false);
		expect(timings).toMatchObject([{ failed: "place" }]);
		expect(said.slice(-2)).toEqual([
			{
				kind: "failed",
				why: "Stopped while placing its session: a person stopped it.",
			},
			{ kind: "sessions", sessions: [] },
		]);
	});

	it("names the place when its session file can't be read here", async () => {
		const { from } = await carried();
		const handover = readHandover(doneFileOf(from, SESSION));
		if (handover?.sessionFile === undefined) throw new Error("none carried");
		const newer = `${handover.sessionFile}.zst`;
		renameSync(join(from, handover.sessionFile), join(from, newer));
		writeHandover(from, { ...handover, sessionFile: newer });

		const { whole, timings } = await arriveAt(folder(made, "arriving"), from);

		expect(whole, "a session not placed hasn't arrived").toBe(false);
		expect(timings).toMatchObject([{ failed: "place" }]);
	});

	it("names the notes when they can't be taken up, and goes on to place the session", async () => {
		const { from } = await carried(undefined, {
			notes: [{ text: "kept for later", tags: [] }],
		});
		const timings: Timed[] = [];

		const whole = await arrive({
			exec,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: () => {},
			takeNotes: () => Promise.reject(new Error("the store is locked")),
			timed: (timed) => {
				timings.push(timed);
			},
		});

		expect(whole, "notes not taken up aren't whole").toBe(false);
		expect(timings).toMatchObject([
			{
				failed: "notes",
				steps: [
					{ step: "wait" },
					{ step: "tree" },
					{ step: "notes" },
					{ step: "place" },
				],
			},
		]);
	});

	it("names the last step that finished when a throw comes between steps", async () => {
		const { from } = await carried();
		const timings: Timed[] = [];

		const arriving = arrive({
			exec,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: (line) => {
				if (line.kind === "tree") throw new Error("its output is closed");
			},
			takeNotes: async (_quest, notes) => notes.length,
			timed: (timed) => {
				timings.push(timed);
			},
		});

		await expect(arriving).rejects.toThrow("its output is closed");
		expect(timings).toMatchObject([
			{ failed: "tree", steps: [{ step: "wait" }, { step: "tree" }] },
		]);
	});

	it("arrives as it would have when timing it throws", async () => {
		const { from } = await carried();

		const whole = await arrive({
			exec,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: () => {},
			takeNotes: async (_quest, notes) => notes.length,
			timed: () => {
				throw new Error("the log is gone");
			},
		});

		expect(whole, "timing never fails the arrival").toBe(true);
	});

	it("still times an arrival a throw ended, naming the step it was thrown in", async () => {
		const { from } = await carried();
		const failing: Exec = (command, args) =>
			args.includes("clone")
				? Promise.reject(new Error("the link went down"))
				: exec(command, args);
		const timings: Timed[] = [];

		const arriving = arrive({
			exec: failing,
			from,
			session: SESSION,
			home: folder(made, "arriving"),
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: () => {},
			takeNotes: async (_quest, notes) => notes.length,
			timed: (timed) => {
				timings.push(timed);
			},
		});

		await expect(arriving).rejects.toThrow("the link went down");
		expect(timings).toMatchObject([
			{ failed: "tree", steps: [{ step: "wait" }, { step: "tree" }] },
		]);
	});
});
