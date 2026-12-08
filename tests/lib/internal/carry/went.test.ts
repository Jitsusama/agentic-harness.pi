/**
 * Whether a session was carried from this machine and hasn't come
 * back, and where it went, as what its carries left here says.
 */

import {
	appendFileSync,
	lutimesSync,
	mkdirSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { handoverOf } from "../../../../lib/internal/carry/handover.ts";
import {
	carriedAway,
	OPEN_HERE_ENV,
	startTurnedAway,
	whereItWent,
} from "../../../../lib/internal/carry/went.ts";
import type { NodeSession } from "../../../../lib/mesh/node.ts";
import { exec, folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-went";
const QUEST = "QEST-20261107-CARRY4";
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

/** The done file a carry of the session from `machine` wrote at `at`, saying `said`. */
function done(
	workspaces: string,
	machine: string,
	at: number,
	quest = QUEST,
	said: unknown = { session: SESSION, quest, cwd: "~", trees: [] },
): string {
	return writtenAt(
		join(workspaces, quest, "handover", machine, `${SESSION}.done.json`),
		at,
		JSON.stringify(said),
	);
}

/** The record an arrival of the session here left at `at`, saying `record`. */
function arrived(
	workspaces: string,
	at: number,
	quest = QUEST,
	record: unknown = { whole: true },
): string {
	return writtenAt(
		join(workspaces, quest, "arrivals", `${SESSION}.json`),
		at,
		JSON.stringify(record),
	);
}

/** The session's log here, last written at `at`. */
function logWritten(at: number): string {
	return writtenAt(join(folder(made, "logs"), `${SESSION}.jsonl`), at, "");
}

describe("whether a session was carried from this machine and hasn't come back", () => {
	const away = (workspaces: string, session = SESSION, log?: string) =>
		carriedAway({
			workspaces,
			session,
			here: HERE,
			now: NOW,
			...(log === undefined ? {} : { log }),
		});

	it("says nothing of a session no done file here names", () => {
		const workspaces = folder(made, "workspaces");
		mkdirSync(join(workspaces, QUEST, "handover", HERE), { recursive: true });

		expect(away(workspaces)).toBeUndefined();
		expect(away(join(workspaces, "none")), "no such folder").toBeUndefined();
	});

	it("says when it last left, by the newest done file its carries wrote, under any quest", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT - 60_000);
		done(workspaces, HERE, LEFT, "QEST-20261107-OTHER1");

		expect(away(workspaces)).toEqual({
			at: LEFT,
			quests: ["QEST-20261107-CARRY4", "QEST-20261107-OTHER1"],
		});
	});

	it("says nothing once an arrival here was recorded since it left, under any quest", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		arrived(workspaces, LEFT + 1, "QEST-20261107-OTHER1");

		expect(away(workspaces)).toBeUndefined();
	});

	it("says nothing where the arrival was recorded in the very tick it left", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		arrived(workspaces, LEFT);

		expect(away(workspaces)).toBeUndefined();
	});

	it("is still away where the arrival recorded here is the one before it left", () => {
		const workspaces = folder(made, "workspaces");
		arrived(workspaces, LEFT - 1);
		done(workspaces, HERE, LEFT);

		expect(away(workspaces)?.at).toBe(LEFT);
	});

	// An arrival is recorded whole or not, and one that didn't come whole
	// started no pi here and placed no log: the log here is the old one.
	it("is still away where the arrival recorded here since says it didn't come whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "penelope", LEFT + 1);
		arrived(workspaces, LEFT + 2, QUEST, { whole: false });

		expect(away(workspaces, SESSION, logWritten(LEFT - 1))?.at).toBe(LEFT);
	});

	it("says nothing where the record of an arrival since can't be read, as one that came", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		writtenAt(
			join(workspaces, QUEST, "arrivals", `${SESSION}.json`),
			LEFT + 1,
			"not json",
		);

		expect(away(workspaces)).toBeUndefined();
	});

	// Only a record that says the arrival didn't come whole speaks
	// against it.
	it("says nothing where the record of an arrival since has no word of whether it came whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		arrived(workspaces, LEFT + 1, QUEST, { session: SESSION });

		expect(away(workspaces)).toBeUndefined();
	});

	// An arrival starts pi though its record couldn't be written. The
	// done file it read lies here from before it began, and it places
	// the log last, written anew.
	it("says nothing once another machine's done file for it lies here and its log was placed since", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "penelope", LEFT + 1, "QEST-20261107-OTHER1");

		expect(away(workspaces, SESSION, logWritten(LEFT + 2))).toBeUndefined();
	});

	// Opened then, the old log would run under an arrival that writes
	// the newer copy over it.
	it("is still away while another machine's done file lies here and its log is the one from before", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "penelope", LEFT + 2);

		expect(away(workspaces, SESSION, logWritten(LEFT - 1))?.at).toBe(LEFT);
		expect(
			away(workspaces, SESSION, logWritten(LEFT + 2))?.at,
			"written in the done file's own tick",
		).toBe(LEFT);
		expect(away(workspaces)?.at, "with no log here").toBe(LEFT);
	});

	it("is still away where the other machine's done file is the one it first came by", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, "penelope", LEFT - 1);
		done(workspaces, HERE, LEFT);
		const log = logWritten(LEFT + 5);

		expect(away(workspaces, SESSION, log)?.at).toBe(LEFT);
		done(workspaces, "penelope", LEFT);
		expect(away(workspaces, SESSION, log)?.at, "in the very tick").toBe(LEFT);
	});

	// pi itself adds an entry as it starts, before anything can ask: a
	// thinking level that differs from the log's is one. That write is
	// the start's own, on the old log, and no arrival's.
	it("is still away where all its log took since the other machine's done file is an entry added here", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "penelope", LEFT + 1000);
		const entry = (type: string, at: number) =>
			JSON.stringify({ type, timestamp: new Date(at).toISOString() });
		const log = (...lines: string[]) =>
			writtenAt(
				join(folder(made, "logs"), `${SESSION}.jsonl`),
				LEFT + 2000,
				lines.map((one) => `${one}\n`).join(""),
			);
		const old = entry("message", LEFT - 1000);
		const added = entry("thinking_level_change", LEFT + 1001);

		expect(away(workspaces, SESSION, log(old, added))?.at).toBe(LEFT);
		expect(
			away(workspaces, SESSION, log(old, added, "cut sho"))?.at,
			"with a line cut short after it",
		).toBe(LEFT);
		expect(
			away(workspaces, SESSION, log(old, entry("custom", LEFT + 1000))),
			"placed since, its last entry from the done file's own tick",
		).toBeUndefined();
		expect(
			away(workspaces, SESSION, log(added, entry("custom", LEFT + 999))),
			"placed since, only an earlier entry stamped later",
		).toBeUndefined();
	});

	// A carry writes its done file by this machine's clock. One stamped
	// ahead would outlast every message the log takes, and turn the
	// session away for good.
	it("believes no done file stamped more than a minute ahead of this clock", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, HERE, NOW + 60_001, "QEST-20261107-OTHER1");

		expect(away(workspaces)).toEqual({ at: LEFT, quests: [QUEST] });
		done(workspaces, HERE, NOW + 60_000, "QEST-20261107-OTHER1");
		expect(away(workspaces)?.at, "within what clocks differ by").toBe(
			NOW + 60_000,
		);
	});

	// A quest's scratch takes files from commands run under a fence.
	it("believes no done file that holds no handover, or one of another session", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT, QUEST, {});
		done(workspaces, HERE, LEFT, "QEST-20261107-OTHER1", {
			session: "another",
			quest: "QEST-20261107-OTHER1",
			cwd: "~",
			trees: [],
		});

		expect(away(workspaces)).toBeUndefined();
	});

	it("takes no other machine's file that holds no handover of it for its coming back", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "penelope", LEFT + 1, QUEST, {});

		expect(away(workspaces, SESSION, logWritten(LEFT + 2))?.at).toBe(LEFT);
	});

	it("takes this machine's folder under a longer name for no other machine's", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "Desk.local", LEFT + 1);

		expect(away(workspaces, SESSION, logWritten(LEFT + 2))?.at).toBe(LEFT);
	});

	it("reads no link as a done file or a record, and no folder as one", () => {
		const workspaces = folder(made, "workspaces");
		const real = done(workspaces, HERE, LEFT);
		const record = join(workspaces, QUEST, "arrivals", `${SESSION}.json`);
		mkdirSync(join(record, ".."), { recursive: true });
		symlinkSync(real, record);
		lutimesSync(record, (LEFT + 1) / 1000, (LEFT + 1) / 1000);
		const other = join(
			workspaces,
			QUEST,
			"handover",
			"penelope",
			`${SESSION}.done.json`,
		);
		mkdirSync(other, { recursive: true });
		utimesSync(other, (LEFT + 1) / 1000, (LEFT + 1) / 1000);

		expect(away(workspaces, SESSION, logWritten(LEFT + 2))?.at).toBe(LEFT);
	});

	// What a real carry writes and a real log holds, met as they stand.
	it("reads a carry's own done file against the log it left, and that log run again", async () => {
		const workspaces = folder(made, "workspaces");
		const home = folder(made, "home");
		const log = join(folder(made, "logs"), `2026-12-07_${SESSION}.jsonl`);
		const entry = (type: string, at: number) =>
			`${JSON.stringify({ type, id: "a1", timestamp: new Date(at).toISOString() })}\n`;
		writeFileSync(log, entry("session", 0) + entry("message", 1000));
		await carryAway({
			exec,
			into: handoverOf(workspaces, QUEST, HERE),
			home,
			quest: QUEST,
			session: { id: SESSION, cwd: home, file: log },
			trees: [],
		});
		const asked = { workspaces, session: SESSION, here: HERE, log };
		const left = carriedAway({ ...asked, now: Date.now() + 1000 });

		expect(left?.quests).toEqual([QUEST]);
		appendFileSync(log, entry("message", (left?.at ?? 0) + 1));
		expect(
			carriedAway({ ...asked, now: Date.now() + 1000 }),
			"once it took a message here",
		).toBeUndefined();
	});

	it("looks up no session whose id could lead out of a folder", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		// What each such id would reach, were it joined to the folder: a
		// handover of that very id, which only the id's shape turns away.
		const handover = join(workspaces, QUEST, "handover");
		const of = (session: string) =>
			JSON.stringify({ session, quest: QUEST, cwd: "~", trees: [] });
		writtenAt(join(handover, "x.done.json"), LEFT, of("../x"));
		writtenAt(join(handover, HERE, "a", "b.done.json"), LEFT, of("a/b"));
		writtenAt(join(handover, HERE, ".done.json"), LEFT, of(""));
		writtenAt(join(handover, HERE, "a b.done.json"), LEFT, of("a b"));

		for (const id of ["", ".", "..", "a/b", "../x", "a b"]) {
			expect(away(workspaces, id), JSON.stringify(id)).toBeUndefined();
		}
	});
});

describe("whether a start on a session carried from this machine is turned away", () => {
	const turned = (env: NodeJS.ProcessEnv, log = true) => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		return startTurnedAway({
			workspaces,
			session: SESSION,
			here: HERE,
			now: NOW,
			env,
			...(log ? { log: logWritten(LEFT - 1) } : {}),
		});
	};

	it("is, for the carry it hasn't come back from, where its log lies here", () => {
		expect(turned({})?.at).toBe(LEFT);
	});

	// A start with no log here makes a new session of that id, which
	// has nothing to run beside its copy.
	it("isn't where it has no log here", () => {
		expect(turned({}, false)).toBeUndefined();
	});

	it("isn't where the person's variable names this session, and still is where it names another", () => {
		expect(turned({ [OPEN_HERE_ENV]: SESSION })).toBeUndefined();
		expect(turned({ [OPEN_HERE_ENV]: "01a19111-other" })?.at).toBe(LEFT);
		expect(turned({ [OPEN_HERE_ENV]: "" })?.at, "set to nothing").toBe(LEFT);
	});
});

/** How much of a log's end one read takes, as went.ts reads it. */
const ONE_READ = 1024 * 1024;

describe("whether a session carried from this machine has run here since", () => {
	/** One line of a session's log, of `type`, stamped `at`. */
	const line = (type: string, at: number | string, more = {}) =>
		JSON.stringify({
			type,
			timestamp: typeof at === "number" ? new Date(at).toISOString() : at,
			...more,
		});

	/** The session's log here, holding `lines`, and whether it is still away. */
	function awayWith(lines: readonly string[]) {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		const log = join(folder(made, "logs"), `${SESSION}.jsonl`);
		writeFileSync(log, lines.map((one) => `${one}\n`).join(""));
		return carriedAway({
			workspaces,
			session: SESSION,
			here: HERE,
			log,
			now: NOW,
		});
	}

	it("says nothing of one whose log here holds a message later than it left", () => {
		expect(
			awayWith([
				line("session", LEFT - 5000),
				line("message", LEFT - 1000),
				line("message", LEFT + 1),
				line("custom", LEFT + 2),
			]),
		).toBeUndefined();
	});

	// A start that was turned away may still write an entry, and a carry
	// writes its note; neither is the session running.
	it("is still away where its messages are from before it left, whatever else its log took since", () => {
		expect(
			awayWith([
				line("message", LEFT),
				line("custom", LEFT + 60_000),
				line("custom_message", LEFT + 60_000),
				"not json",
				line("message", "no time"),
				JSON.stringify({ type: "message" }),
				JSON.stringify(["message"]),
			])?.at,
		).toBe(LEFT);
	});

	// A run stopped as it began, on a session turned away, leaves only
	// this, and the next start must still find the session away.
	it("counts no assistant message whose run was aborted, reading on to the message before it", () => {
		const said = (at: number, message: Record<string, unknown>) =>
			line("message", at, { message });
		const aborted = said(LEFT + 2, {
			role: "assistant",
			stopReason: "aborted",
		});

		expect(awayWith([said(LEFT, { role: "user" }), aborted])?.at).toBe(LEFT);
		expect(
			awayWith([said(LEFT + 1, { role: "user" }), aborted]),
			"a prompt it took here since",
		).toBeUndefined();
		expect(
			awayWith([said(LEFT + 2, { role: "assistant", stopReason: "stop" })]),
			"a run that ended by itself",
		).toBeUndefined();
	});

	it("finds the message at the end of a log longer than it reads", () => {
		const old = line("message", LEFT - 1000, { text: "x".repeat(4000) });
		const long = Array.from({ length: 400 }, () => old);

		expect(awayWith([...long, line("message", LEFT + 1)])).toBeUndefined();
		expect(awayWith([line("message", LEFT + 1), ...long])?.at).toBe(LEFT);
	});

	// A tool result holding an image is megabytes on one line, and a log
	// ends on one whenever its run stopped there.
	it("finds a last message longer than one read takes, and one with more than a read of other entries after it", () => {
		const image = { text: "x".repeat(ONE_READ + 10) };
		const other = line("custom", LEFT + 2, { text: "x".repeat(4000) });
		const others = Array.from({ length: 300 }, () => other);

		expect(awayWith([line("message", LEFT + 1, image)])).toBeUndefined();
		expect(awayWith([line("message", LEFT + 1), ...others])).toBeUndefined();
		expect(awayWith([line("message", LEFT, image), ...others])?.at).toBe(LEFT);
	});

	it("is still away where it has no log here, or one that can't be read", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		const asked = { workspaces, session: SESSION, here: HERE, now: NOW };

		expect(carriedAway({ ...asked, log: join(workspaces, "none") })?.at).toBe(
			LEFT,
		);
		expect(carriedAway({ ...asked, log: workspaces })?.at, "a folder").toBe(
			LEFT,
		);
	});
});

describe("where a session carried from this machine went", () => {
	const row = (
		machine: string | undefined,
		id = SESSION,
		attach?: readonly string[],
		state: NodeSession["state"] = "idle",
	): NodeSession => ({
		id,
		state,
		...(machine === undefined ? {} : { machine }),
		...(attach === undefined ? {} : { attach }),
	});

	/** What the worker `worker` said home of the session's arrival, taken into `quest`. */
	function said(
		workspaces: string,
		worker: string,
		word: Record<string, unknown>,
		quest = QUEST,
	): void {
		writtenAt(
			join(
				workspaces,
				quest,
				`outbox.from-${worker}`,
				`${SESSION}.arrival.json`,
			),
			NOW,
			JSON.stringify({
				session: SESSION,
				at: new Date(LEFT + 60_000).toISOString(),
				...word,
			}),
		);
	}

	const where = (
		workspaces: string,
		rows: readonly NodeSession[] | undefined,
		now = NOW,
	) =>
		whereItWent(
			{ at: LEFT, quests: [QUEST] },
			{ workspaces, session: SESSION, here: HERE, now, rows },
		);

	// A row with no words to join it by may be one left behind on a
	// machine the session only passed through.
	it("is only listed on a machine whose row doesn't say how to join it", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		expect(
			where(workspaces, [row("laptop", "another"), row("penelope")]),
		).toEqual({ kind: "listed", to: "penelope" });
	});

	it("runs on the machine whose row says how to join it, over one whose row doesn't", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		for (const state of ["idle", "busy"] as const) {
			expect(
				where(workspaces, [
					row("laptop"),
					row("v2s-gcp-provider-lane-1", SESSION, []),
					row("penelope", SESSION, ["ssh", "penelope"], state),
				]),
				state,
			).toEqual({ kind: "there", to: "penelope", seen: "runs" });
		}
	});

	// The word a worker said stays in its outbox after the session is
	// carried on from it, so the row that runs now is asked first.
	it("runs on the machine whose row says how to join it, over a worker that said it came whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { whole: true });

		expect(
			where(workspaces, [row("penelope", SESSION, ["ssh", "penelope"])]),
		).toEqual({ kind: "there", to: "penelope", seen: "runs" });
	});

	// A row of a session that ended, or on a machine the node can't
	// reach, says where it was, not that it runs.
	it("is only listed on a machine whose row says it ended, can't be reached or isn't known", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		for (const state of ["ended", "unreachable", "unknown"] as const) {
			expect(
				where(workspaces, [
					row("penelope", SESSION, ["ssh", "penelope"], state),
				]),
				state,
			).toEqual({ kind: "listed", to: "penelope" });
		}
		said(workspaces, "v2s-gcp-provider-lane-1", { whole: true });
		expect(
			where(workspaces, [
				row("penelope", SESSION, ["ssh", "penelope"], "ended"),
			]),
			"under a worker that said it came whole",
		).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-1",
			seen: "arrived",
		});
	});

	it("arrived on a worker that said it came whole, over a machine whose row has no words", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { whole: true });

		expect(where(workspaces, [row("laptop")])).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-1",
			seen: "arrived",
		});
	});

	it("takes no row on this machine, with no machine, or with a name no window could join", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		for (const machine of [HERE, "Desk.local", undefined, "a b", "-x"]) {
			expect(where(workspaces, [row(machine)]), String(machine)).toEqual({
				kind: "unknown",
			});
		}
	});

	it("is the worker that said home it arrived whole, where the node holds no row of it or didn't answer", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { whole: true });

		for (const rows of [[], undefined]) {
			expect(where(workspaces, rows)).toEqual({
				kind: "there",
				to: "v2s-gcp-provider-lane-1",
				seen: "arrived",
			});
		}
	});

	// pi starts only after an arrival that came whole, so it never ran
	// there, and the log here is the only one.
	it("never started where the worker said its arrival didn't come whole, saying its why", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", {
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: [],
		});

		expect(where(workspaces, [])).toEqual({
			kind: "unstarted",
			to: "v2s-gcp-provider-lane-1",
			why: "No file came in 25 minutes.",
		});
	});

	it("is where the node holds it, whatever a worker said of an arrival that didn't come whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", {
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: [],
		});

		expect(where(workspaces, [row("v2s-gcp-provider-lane-1")])).toEqual({
			kind: "listed",
			to: "v2s-gcp-provider-lane-1",
		});
	});

	it("is a worker that said it came whole over one that said it didn't", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", {
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: [],
		});
		said(workspaces, "v2s-gcp-provider-lane-2", { whole: true });

		expect(where(workspaces, [])).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-2",
			seen: "arrived",
		});
	});

	it("is a worker whose arrival is under way over one that said it didn't come whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", {
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: [],
		});
		said(workspaces, "v2s-gcp-provider-lane-2", { arriving: true });

		expect(where(workspaces, [])).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-2",
			seen: "arriving",
		});
	});

	it("isn't known where no machine holds it and no worker said a word of its arrival", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		expect(where(workspaces, [])).toEqual({ kind: "unknown" });
		expect(where(workspaces, undefined)).toEqual({ kind: "unknown" });
	});

	// The join there waits for an arrival, so the window lands in the
	// session once it is up rather than being turned away meanwhile.
	it("is the worker that said its arrival is under way, for as long as an arrival may take", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { arriving: true });
		const stamped = LEFT + 60_000;

		expect(
			where(workspaces, [row("laptop")]),
			"over a row with no words",
		).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-1",
			seen: "arriving",
		});
		expect(where(workspaces, [], stamped + 20 * 60_000), "at its end").toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-1",
			seen: "arriving",
		});
		expect(
			where(workspaces, [], stamped + 20 * 60_000 + 1),
			"past it, an arrival that never said how it ended",
		).toEqual({ kind: "unknown" });
	});

	// Read by other versions than the one that wrote it, a word may say
	// neither how the arrival ended nor that one is under way.
	it("is no worker whose latest word says neither that it ended nor that it is under way", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { arriving: "soon" });

		expect(where(workspaces, [])).toEqual({ kind: "unknown" });
	});

	it("is a worker whose arrival came whole over one whose arrival is under way", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { arriving: true });
		said(workspaces, "v2s-gcp-provider-lane-2", { whole: true });

		expect(where(workspaces, [])).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-2",
			seen: "arrived",
		});
	});

	// The quests it left by are those whose done file was believed.
	it("reads a worker's word only in a quest it left by, not one whose done file wasn't believed", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, HERE, LEFT - 1, "QEST-20261107-OTHER1", {});
		said(
			workspaces,
			"v2s-gcp-provider-lane-1",
			{ whole: true },
			"QEST-20261107-OTHER1",
		);

		expect(where(workspaces, [])).toEqual({ kind: "unknown" });
	});
});
