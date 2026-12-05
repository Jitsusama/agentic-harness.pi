/**
 * Sessions that lived on a linked machine and have gone, as this
 * machine's node keeps them. When one ends, or its machine stops telling
 * of it, the node removes its stub presence and keeps its last body for
 * seven days in its claims folder, a file a linked machine:
 * `<machine>.gone`, one JSON object keyed by session id, each
 * `{"at": <ms>, "presence": <body>}`, rewritten whole (KP0L6A,
 * 3 December, mycelium a9df31cd, to be pinned in its PROTOCOL.md).
 *
 * No ended presence is left in the mesh, so a reply to such a session
 * would be written where nothing reads it while its sender took it as
 * sent. Read only for an address no presence holds, so the files' size
 * is paid only then.
 */

import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { sessionRealm } from "../internal/machine/realm.ts";
import { isRecord } from "../internal/record.ts";

/** The ending a gone session's file names, after its linked machine. */
const GONE = ".gone";

/** A session on another machine the node was told has gone. */
export interface GoneElsewhere {
	/** The machine it lived on, as its presence last named it. */
	readonly machine: string;
	/** When the node was told, in ms since the epoch. */
	readonly at: number;
}

/**
 * The variable a machine whose node runs as an account of its own names
 * that node's claims folder in, its realm already applied: a room's node
 * keeps its state under its own home, which the worker's lanes can't
 * read, so they would find no session gone (KP0L6A, 3 December).
 */
export const CLAIMS_VARIABLE = "MYCELIUM_CLAIMS";

/**
 * The node's claims folder for the session's realm: the one the machine
 * names in {@link CLAIMS_VARIABLE} where it is an absolute path, and
 * otherwise the machine's own realm keeps its state in `mycelium`, and
 * another in `mycelium/<name>`, as core starts each realm's node.
 */
export function nodeClaims(env: NodeJS.ProcessEnv = process.env): string {
	const named = env[CLAIMS_VARIABLE];
	if (named && isAbsolute(named)) return named;
	const state = env.XDG_STATE_HOME || join(homedir(), ".local", "state");
	const realm = sessionRealm(env);
	return join(
		state,
		"mycelium",
		...(realm.kind === "other" ? [realm.name] : []),
		"claims",
	);
}

/**
 * The latest gone session in `claims` that went by `address`, or none:
 * none when no node keeps a folder there, or no file names it.
 */
export function goneElsewhere(
	address: string,
	claims: string,
): GoneElsewhere | undefined {
	let names: string[];
	try {
		names = readdirSync(claims);
	} catch {
		// No node runs here, so none was told of a session elsewhere.
		return undefined;
	}
	let latest: GoneElsewhere | undefined;
	for (const name of names) {
		if (!name.endsWith(GONE)) continue;
		const link = name.slice(0, -GONE.length);
		for (const gone of goneIn(join(claims, name), link)) {
			if (!gone.addresses.includes(address)) continue;
			if (latest === undefined || gone.at > latest.at) {
				latest = { machine: gone.machine, at: gone.at };
			}
		}
	}
	return latest;
}

/**
 * How long the node must have kept a session gone before what it asked
 * is no longer asked again: a link dropping a moment, or a machine's
 * presence read a tick late, says for that long that a live session has
 * gone (round 000015 on #2788, B).
 */
export const GONE_FOR_MS = 2 * 60 * 1000;

/**
 * Whether a session gone elsewhere went after it said what it said at
 * `said`, an ISO time: never where that time can't be read, so a message
 * whose time is garbled is taken as from a session still there (round
 * 000015 on #2788, C).
 */
export function wentAfter(gone: GoneElsewhere, said: string): boolean {
	const at = Date.parse(said);
	return Number.isFinite(at) && gone.at > at;
}

/**
 * Whether a session the node keeps gone is to be taken as gone for what
 * it said at `said`: it went after, and the node has kept it gone for
 * {@link GONE_FOR_MS}, so a question it asked is held back only past a
 * moment's gap in its presence (round 000015 on #2788, B).
 */
export function goneSince(
	gone: GoneElsewhere,
	said: string,
	now = Date.now(),
): boolean {
	return wentAfter(gone, said) && now - gone.at >= GONE_FOR_MS;
}

/** A gone session's addresses, with where it lived and when it went. */
interface GoneSession extends GoneElsewhere {
	readonly addresses: readonly string[];
}

/**
 * The sessions one `.gone` file holds, those it says in another shape
 * left out; none from a file being rewritten or not yet whole.
 */
function goneIn(file: string, link: string): GoneSession[] {
	let kept: unknown;
	try {
		kept = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		// Removed, or caught mid-write: the node rewrites it whole, so the
		// next read finds it again.
		return [];
	}
	if (!isRecord(kept)) return [];
	return Object.values(kept).flatMap((entry) => {
		if (!(isRecord(entry) && typeof entry.at === "number")) return [];
		const presence = entry.presence;
		if (!(isRecord(presence) && Array.isArray(presence.addresses))) return [];
		const addresses = presence.addresses.filter(
			(address): address is string => typeof address === "string",
		);
		const machine =
			textOr(presence.relayedFrom) ?? textOr(presence.machine) ?? link;
		return [{ addresses, machine, at: entry.at }];
	});
}

function textOr(value: unknown): string | undefined {
	return typeof value === "string" && value !== "" ? value : undefined;
}
