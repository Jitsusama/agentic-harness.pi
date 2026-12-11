/**
 * A group's bearing: the one note a group keeps of where its work is
 * headed, handed whole to a peer as it joins.
 *
 * A group's talk is a week of messages, and a peer joining late read
 * the last ten of them. What the group had settled, its direction and
 * the rules its members hold each other to, was said once in that talk
 * and then again, reworded, each time a newcomer asked: on 11 December
 * 2026 one group's direction stood at its sixth telling, each a message
 * a late peer might or might not have heard. So a group keeps one note:
 * a version, who keeps it, when it was laid and its words whole. It is
 * replaced, never added to, and by its keeper alone, since a note any
 * member rewrites is the group's talk again. A keeper no longer on the
 * mesh keeps nothing: any member then lays the next and keeps it.
 *
 * It is a file on each machine, one a group, under the mesh's own
 * state, with no record at the node. Laying one says it whole in the
 * group, as a message that opens with a line naming the group, the
 * version and the keeper, so every member hears it again when its
 * version moves, and each machine a member is on keeps what it heard.
 * The message's opening is read as words, not as a field of its own:
 * what a node carries between machines is a message's words, and a
 * reader on an older harness reads the same note as any message. A
 * machine on which nobody heard a bearing keeps none, and a peer
 * joining there is handed none.
 */

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeWhole } from "../internal/write-whole.ts";
import { isAddress } from "./address.ts";
import { groupNamed, isJoinable } from "./group.ts";
import type { Message } from "./message.ts";

/** One group's bearing, as a machine keeps it. */
export interface Bearing {
	/** The canonical named group it is the bearing of, as `#portal`. */
	readonly group: string;
	/** Counted from one; each laying is one more than the last kept. */
	readonly version: number;
	/** The address of the peer that laid it, which alone replaces it. */
	readonly keeper: string;
	/** When it was laid, as an ISO time. */
	readonly when: string;
	/** Its words, whole. */
	readonly text: string;
}

/**
 * The longest a bearing's words may be. It is handed whole at every
 * join and said whole each time it moves, so its length is paid by
 * every member each time: a direction and its rules fit in this, and a
 * history doesn't.
 */
export const MOST_BEARING_CHARS = 12_000;

/** The folder a machine keeps its groups' bearings in, under the mesh's state. */
export function bearingsIn(mesh: string): string {
	return join(mesh, "bearings");
}

/** Whether `group` is one that may keep a bearing: a named group. */
export function keepsBearing(group: string): boolean {
	return (
		group.startsWith("#") && groupNamed(group) === group && isJoinable(group)
	);
}

/**
 * The file a group's bearing is kept in. A group's parts are joined by
 * `/`, which no file's name holds, and never hold a dot, so a dot
 * stands for each.
 */
function fileOf(folder: string, group: string): string {
	return join(folder, `${group.slice(1).replaceAll("/", ".")}.json`);
}

function whole(value: unknown, group: string): Bearing | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const one = value as Record<string, unknown>;
	const valid =
		one.group === group &&
		typeof one.version === "number" &&
		Number.isSafeInteger(one.version) &&
		one.version >= 1 &&
		typeof one.keeper === "string" &&
		isAddress(one.keeper) &&
		typeof one.when === "string" &&
		!Number.isNaN(Date.parse(one.when)) &&
		typeof one.text === "string" &&
		one.text.trim() !== "" &&
		one.text.length <= MOST_BEARING_CHARS;
	if (!valid) return undefined;
	return {
		group,
		version: one.version as number,
		keeper: one.keeper as string,
		when: one.when as string,
		text: one.text as string,
	};
}

/**
 * The bearing this machine keeps for `group`, or nothing: where none
 * was laid or heard here, and where the file is not one bearing of
 * that group, whole.
 */
export function bearingKept(
	folder: string,
	group: string,
): Bearing | undefined {
	if (!keepsBearing(group)) return undefined;
	try {
		return whole(
			JSON.parse(readFileSync(fileOf(folder, group), "utf8")),
			group,
		);
	} catch {
		return undefined;
	}
}

function keep(folder: string, bearing: Bearing): void {
	mkdirSync(folder, { recursive: true });
	writeWhole(fileOf(folder, bearing.group), `${JSON.stringify(bearing)}\n`);
}

/**
 * Whether the peer keeping a bearing under the address `kept` still
 * stands against a laying by `next`.
 */
export type KeeperStands = (kept: string, next: string) => boolean;

/** Not built yet: every keeper stands. */
export function keeperStands(
	_present: readonly { readonly addresses: readonly string[] }[],
): KeeperStands {
	return () => true;
}

/**
 * Whether `next` replaces `kept`: where none is kept, and where it is a
 * later version from the same keeper, or from another once the keeper
 * is no longer on the mesh (`live`).
 */
function replaces(
	kept: Bearing | undefined,
	next: Pick<Bearing, "version" | "keeper">,
	live: KeeperStands,
): boolean {
	if (kept === undefined) return true;
	return (
		next.version > kept.version &&
		(next.keeper === kept.keeper || !live(kept.keeper, next.keeper))
	);
}

/** What laying a bearing came to. */
export type Laid =
	| { readonly laid: Bearing }
	/** Another peer keeps it and is on the mesh: nothing was written. */
	| { readonly keptBy: Bearing };

/**
 * Lay `group`'s bearing as `by`, with `text` its words whole: the first
 * where none is kept here, else the next version, kept by `by` from now
 * on. Where another peer keeps it and is on the mesh (`live`), nothing
 * is written and what is kept is answered, for the caller to say whom
 * to ask.
 */
export function layBearing(
	folder: string,
	bearing: { group: string; by: string; text: string },
	now: Date,
	live: KeeperStands,
	_said?: (bearing: Bearing) => void,
): Laid {
	const kept = bearingKept(folder, bearing.group);
	const next: Bearing = {
		group: bearing.group,
		version: (kept?.version ?? 0) + 1,
		keeper: bearing.by,
		when: now.toISOString(),
		text: bearing.text,
	};
	if (kept !== undefined && !replaces(kept, next, live)) {
		return { keptBy: kept };
	}
	keep(folder, next);
	return { laid: next };
}

/** The line a bearing opens with wherever it is said. */
function opening(bearing: Bearing): string {
	return `BEARING of ${bearing.group}, version ${bearing.version}, kept by ${bearing.keeper}, laid ${bearing.when}, replacing every earlier one:`;
}

/** A bearing as it is said: its opening line, then its words whole. */
export function bearingSaid(bearing: Bearing): string {
	return `${opening(bearing)}\n${bearing.text}`;
}

/**
 * A bearing's opening as a message's words begin with it. A node that
 * carries a message from another machine says where it was said in
 * square brackets before its words, so one such note may stand first.
 */
const SAID =
	/^(?:\[[^\]\n]{1,200}\] )?BEARING of (#[a-z0-9/-]{1,95}), version ([1-9][0-9]{0,8}), kept by ([A-Za-z0-9]{6,8}), laid (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z), replacing every earlier one:\s([\s\S]+)$/;

/**
 * The bearing `message` lays, or nothing: its words open as a bearing
 * is said, it went to the group it names, as an fyi from this realm,
 * and the keeper it names is the peer that sent it, so no peer lays a
 * bearing in another's name.
 */
export function bearingHeard(message: Message): Bearing | undefined {
	if (message.intent !== "fyi" || message.fromRealm !== undefined) {
		return undefined;
	}
	const said = SAID.exec(message.text);
	if (said === null) return undefined;
	const [, group, version, keeper, when, text] = said as unknown as [
		string,
		string,
		string,
		string,
		string,
		string,
	];
	if (keeper !== message.from || !message.to.includes(group)) return undefined;
	return whole({ group, version: Number(version), keeper, when, text }, group);
}

/**
 * Keep the bearing `message` lays, where it lays one that replaces what
 * this machine keeps; whether it was kept.
 */
export function keepHeard(
	folder: string,
	message: Message,
	live: KeeperStands,
	_hears?: (group: string) => boolean,
): boolean {
	const heard = bearingHeard(message);
	if (heard === undefined) return false;
	if (!replaces(bearingKept(folder, heard.group), heard, live)) return false;
	try {
		keep(folder, heard);
	} catch {
		// A disk that won't take it leaves what was kept; the message was
		// heard all the same, and the next laying is kept if it can be.
		return false;
	}
	return true;
}
