/**
 * Whether a session was carried from this machine and hasn't come
 * back, and where it went, as what its carries left here says.
 */

import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carriedAway,
	whereItWent,
} from "../../../../lib/internal/carry/went.ts";
import type { NodeSession } from "../../../../lib/mesh/node.ts";
import { folder, removeAll } from "./support/machines.ts";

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

/** The done file a carry of the session from `machine` wrote at `at`. */
function done(
	workspaces: string,
	machine: string,
	at: number,
	quest = QUEST,
): string {
	return writtenAt(
		join(workspaces, quest, "handover", machine, `${SESSION}.done.json`),
		at,
	);
}

/** The record an arrival of the session here left at `at`. */
function arrived(workspaces: string, at: number, quest = QUEST): string {
	return writtenAt(join(workspaces, quest, "arrivals", `${SESSION}.json`), at);
}

describe("whether a session was carried from this machine and hasn't come back", () => {
	const away = (workspaces: string, session = SESSION) =>
		carriedAway({ workspaces, session, here: HERE });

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

	it("is still away where the arrival recorded here is the one before it left", () => {
		const workspaces = folder(made, "workspaces");
		arrived(workspaces, LEFT - 1);
		done(workspaces, HERE, LEFT);

		expect(away(workspaces)?.at).toBe(LEFT);
	});

	// An arrival starts pi though its record couldn't be written, and the
	// done file it read lies here either way.
	it("says nothing once another machine's done file for it lies here, written since it left", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "penelope", LEFT + 1, "QEST-20261107-OTHER1");

		expect(away(workspaces)).toBeUndefined();
	});

	it("is still away where the other machine's done file is the one it first came by", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, "penelope", LEFT - 1);
		done(workspaces, HERE, LEFT);

		expect(away(workspaces)?.at).toBe(LEFT);
	});

	it("takes this machine's folder under a longer name for no other machine's", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		done(workspaces, "Desk.local", LEFT + 1);

		expect(away(workspaces)?.at).toBe(LEFT);
	});

	it("reads no link as a done file or a record, and no folder as one", () => {
		const workspaces = folder(made, "workspaces");
		const real = done(workspaces, HERE, LEFT);
		const record = join(workspaces, QUEST, "arrivals", `${SESSION}.json`);
		mkdirSync(join(record, ".."), { recursive: true });
		symlinkSync(real, record);
		mkdirSync(
			join(workspaces, QUEST, "handover", "penelope", `${SESSION}.done.json`),
			{ recursive: true },
		);

		expect(away(workspaces)?.at).toBe(LEFT);
	});

	it("looks up no session whose id could lead out of a folder", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		// What each such id would reach, were it joined to the folder.
		const handover = join(workspaces, QUEST, "handover");
		writtenAt(join(handover, "x.done.json"), LEFT);
		writtenAt(join(handover, HERE, "a", "b.done.json"), LEFT);
		writtenAt(join(handover, HERE, ".done.json"), LEFT);
		writtenAt(join(handover, HERE, "a b.done.json"), LEFT);

		for (const id of ["", ".", "..", "a/b", "../x", "a b"]) {
			expect(away(workspaces, id), JSON.stringify(id)).toBeUndefined();
		}
	});
});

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
		return carriedAway({ workspaces, session: SESSION, here: HERE, log });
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

	it("finds the message at the end of a log longer than it reads", () => {
		const old = line("message", LEFT - 1000, { text: "x".repeat(4000) });
		const long = Array.from({ length: 400 }, () => old);

		expect(awayWith([...long, line("message", LEFT + 1)])).toBeUndefined();
		expect(awayWith([line("message", LEFT + 1), ...long])?.at).toBe(LEFT);
	});

	it("is still away where it has no log here, or one that can't be read", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		const asked = { workspaces, session: SESSION, here: HERE };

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
	): NodeSession => ({
		id,
		state: "idle",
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

	it("is the machine the node holds it on, where that is another than this one", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		expect(
			where(workspaces, [row("laptop", "another"), row("penelope")]),
		).toEqual({ kind: "there", to: "penelope" });
	});

	// A row left behind on a machine it passed through has no words; the
	// one that holds it says how a window joins it.
	it("is the machine whose row says how to join it, over one whose row doesn't", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);

		expect(
			where(workspaces, [
				row("laptop"),
				row("v2s-gcp-provider-lane-1", SESSION, []),
				row("penelope", SESSION, ["ssh", "penelope"]),
			]),
		).toEqual({ kind: "there", to: "penelope" });
	});

	it("is a worker that said it came whole, over a machine whose row has no words", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(workspaces, "v2s-gcp-provider-lane-1", { whole: true });

		expect(where(workspaces, [row("laptop")])).toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-1",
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
			kind: "there",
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
		).toEqual({ kind: "there", to: "v2s-gcp-provider-lane-1" });
		expect(where(workspaces, [], stamped + 20 * 60_000), "at its end").toEqual({
			kind: "there",
			to: "v2s-gcp-provider-lane-1",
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
		});
	});

	it("reads a worker's word only in the quests its carries were for", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, HERE, LEFT);
		said(
			workspaces,
			"v2s-gcp-provider-lane-1",
			{ whole: true },
			"QEST-20261107-OTHER1",
		);

		expect(where(workspaces, [])).toEqual({ kind: "unknown" });
	});
});
