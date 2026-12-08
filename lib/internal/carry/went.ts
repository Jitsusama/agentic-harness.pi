/**
 * Whether a session was carried from this machine and hasn't come
 * back, and where it went, read from what its carries left here.
 *
 * A carry writes its done file and closes the session, but the log
 * stays, and nothing kept a later `pi --session <id>` from opening it:
 * a holder woken by a message, a host taking up its roster, or the
 * person, each would run the log here beside the copy that runs on the
 * machine it went to, and whichever is carried next writes over the
 * other's lines. So whoever starts a session asks here first.
 *
 * It left where a done file names it in a quest's handover for this
 * machine (handover.ts). It came back where, since the newest of them,
 * an arrival here was recorded (arrival-record.ts) or another
 * machine's done file for it was written here: an arrival starts pi
 * though its record couldn't be written, and the done file it read
 * lies here either way. Both are this machine's own files, so their
 * times are compared as they stand.
 *
 * Where it went is the machine the node holds it on, other than this
 * one; else the worker that said home how its arrival ended
 * (arrival-home.ts). One that said the arrival didn't come whole never
 * started pi, so the log here is the only one. A done file names no
 * machine, so a carry not yet arrived, or one to a machine the node
 * can't see, is known only as away.
 */

import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { NodeSession } from "../../mesh/node.ts";
import { joinableMachine } from "../session/carried-note.ts";
import { arrivalSaidHome } from "./arrival-home.ts";
import { arrivalRecordOf } from "./arrival-record.ts";
import { namesAFile } from "./beside-record.ts";
import { sameMachine } from "./carried-join.ts";
import { doneFileOf, HANDOVER, handoverOf } from "./handover.ts";
import { TAKEN_FROM } from "./runs-outbox.ts";

/** A session's id as a file may be named for it: no path, no flag. */
const PLAIN_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** What asking whether a session left this machine needs. */
export interface AwayAsked {
	/** The folder every quest's scratch lies in. */
	readonly workspaces: string;
	readonly session: string;
	/** This machine, as its carries name their handover. */
	readonly here: string;
}

/** A session's newest carry from this machine, not come back from. */
export interface Away {
	/** When its done file was written, in epoch milliseconds. */
	readonly at: number;
	/** Each quest a carry of it from this machine was for, in order. */
	readonly quests: readonly string[];
}

/** When the plain file at `path` was last written, or nothing where none is. */
function writtenAt(path: string): number | undefined {
	try {
		const stats = lstatSync(path);
		return stats.isFile() ? stats.mtimeMs : undefined;
	} catch {
		// No such file.
		return undefined;
	}
}

/** The names in the folder at `path`, in order, or none where it can't be listed. */
function namesIn(path: string): string[] {
	try {
		return readdirSync(path).sort();
	} catch {
		return [];
	}
}

/**
 * The newest carry of `session` from this machine, where it hasn't come
 * back since; nothing for one never carried from here, one that came
 * back, or an id no file could be named for.
 */
export function carriedAway(asked: AwayAsked): Away | undefined {
	const { workspaces, session, here } = asked;
	if (!PLAIN_ID.test(session)) return undefined;
	const every = namesIn(workspaces);
	const carries = every.flatMap((quest) => {
		const at = writtenAt(
			doneFileOf(handoverOf(workspaces, quest, here), session),
		);
		return at === undefined ? [] : [{ quest, at }];
	});
	if (carries.length === 0) return undefined;
	const left = Math.max(...carries.map((carry) => carry.at));
	const back = every.some((quest) => {
		const scratch = join(workspaces, quest);
		const arrived = writtenAt(arrivalRecordOf(scratch, session));
		if (arrived !== undefined && arrived >= left) return true;
		return namesIn(join(scratch, HANDOVER)).some((machine) => {
			if (sameMachine(machine, here)) return false;
			const came = writtenAt(
				doneFileOf(handoverOf(workspaces, quest, machine), session),
			);
			return came !== undefined && came > left;
		});
	});
	return back
		? undefined
		: { at: left, quests: carries.map((carry) => carry.quest) };
}

/** What asking where a session that left went needs. */
export interface WhereAsked extends AwayAsked {
	/** Now, in epoch milliseconds. */
	readonly now: number;
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly rows: readonly NodeSession[] | undefined;
}

/** Where a session carried from this machine stands. */
export type Where =
	/** It runs, or arrived whole, on the machine `to`. */
	| { readonly kind: "there"; readonly to: string }
	/** Its arrival on `to` didn't come whole, so pi never started there. */
	| { readonly kind: "unstarted"; readonly to: string; readonly why: string }
	/** No machine says it holds it. */
	| { readonly kind: "unknown" };

/**
 * Where the session that left by `away` went: the machine the node
 * holds it on, where that is another than this one and a window could
 * join it there; else what a worker said home of its arrival since,
 * one that came whole before one that didn't; else unknown.
 */
export function whereItWent(away: Away, asked: WhereAsked): Where {
	const { workspaces, session, here, now, rows } = asked;
	const held = rows?.find(
		(row) =>
			row.id === session &&
			joinableMachine(row.machine) &&
			!sameMachine(row.machine, here),
	);
	if (held?.machine !== undefined) return { kind: "there", to: held.machine };
	const workers = new Set(
		away.quests.flatMap((quest) =>
			namesIn(join(workspaces, quest))
				.filter((folder) => folder.startsWith(TAKEN_FROM))
				.map((folder) => folder.slice(TAKEN_FROM.length))
				.filter((worker) => namesAFile(worker) && joinableMachine(worker)),
		),
	);
	let unstarted: Where | undefined;
	for (const to of [...workers].sort()) {
		const said = arrivalSaidHome({ workspaces, session, to, here, now });
		if (said === undefined) continue;
		if (said.whole) return { kind: "there", to };
		unstarted ??= { kind: "unstarted", to, why: said.why };
	}
	return unstarted ?? { kind: "unknown" };
}
