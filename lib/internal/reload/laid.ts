/**
 * A room's seat and the harness its node lays.
 *
 * On a room, a worker machine of the mycelium, pi's settings name no
 * package: the launcher resolves the node's harness link once, as a
 * session starts, and hands pi that store folder. So the install the
 * follower watches (follow.ts) never moves there, and a reload would
 * read the same folder again. On 5 December, by the delivery loop's
 * count, one seat of 94 ran the harness its node had laid (00DF4U
 * [84540fe6]): the rest ran the one they had started on, and only a
 * start made again by hand moved one.
 *
 * Only a new process takes a laid harness, and only the node may start
 * one in the seat's place: a worker's session can't write the file its
 * hold reads its next command from. So the seat asks its node on the
 * worker socket (`AgainOwn`, mycelium's PROTOCOL.md) to start its hold
 * again on the command that resumes its conversation, and then quits
 * as parked. A seat that asked and then stays asks the node to take
 * the naming back (`UnnameOwn`). This file holds the halves that touch
 * the machine: where the link leads, the asks of a seat's own hold
 * (the ask to end it among them, `EndOwn`), the command, and whether
 * that command would find the seat's conversation (`startMisses`). The
 * ask of who started the hold (`StartedOwn`) goes the same way, and is
 * read by lib/mesh/started-own.ts.
 */

import { existsSync, realpathSync, statSync } from "node:fs";
import { createConnection } from "node:net";
import { basename, dirname, isAbsolute, join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { recordSays } from "../carry/begins.ts";
import { isGone } from "../files/errno.ts";
import { sessionFolderOf } from "../quest/reopening/carried.ts";
import { sitsInRemoved } from "../session/remade-folder.ts";

/** The link a room's node lays its harness under, read as a session starts. */
export const LAID_HARNESS = "/nix/var/nix/profiles/node-harness";

/**
 * The variable a room's launcher sets to `1` where it keeps a seat's
 * conversation across a start (its sessions folder on the room's disk,
 * under its hold's id). Without it a start made again opens an empty
 * conversation, so a seat that doesn't read it never asks.
 */
export const KEEPS_SESSIONS_ENV = "PI_ROOM_KEEPS_SESSIONS";

/**
 * The variable a room's launcher sets to `1` where it begins a start
 * made again in the folder a carried session arrived in: it asks
 * `pi-carry begins` which folder the record of the id it is given
 * runs in, enters it and names the folder pi keeps for it, as it does
 * at the arrival. Without it such a start reads pi's sessions folder
 * alone, so a carried seat that doesn't read it never asks.
 */
export const BEGINS_CARRIED_ENV = "PI_ROOM_BEGINS_CARRIED";

/** What a seat on such a room puts the launcher's question with. */
export interface BeginsCarried {
	/** The id the start made again will name its session by. */
	readonly session: string;
	/**
	 * What the launcher's own asking is answered with for that id: the
	 * folder, or nothing (begins-asked.ts, `askBegins`).
	 */
	readonly asks: (session: string) => string | undefined;
}

/**
 * What the launcher needs of a laid harness before it starts a session
 * on it: the fence's own extensions. One without them is passed over
 * for the image's, so starting again for it would start nothing new.
 */
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];

/**
 * The harness `link` leads to, when it is another than the one
 * `running` and one the launcher would start a session on; nothing
 * where there is no link, it leads here, or it leads to less. Nothing
 * either where this pi runs no harness laid as that one is, beside it
 * in the same store: one run from a tree on purpose is not the
 * launcher's to move, as the install's follower leaves a tree alone.
 */
export function laidElsewhere(
	running: string,
	link: string = LAID_HARNESS,
): string | undefined {
	let laid: string;
	try {
		laid = realpathSync(link);
	} catch {
		// No link, or one that leads nowhere: nothing is laid.
		return undefined;
	}
	const runs = real(running);
	if (laid === runs || dirname(laid) !== dirname(runs)) return undefined;
	return NEEDED.every((file) => existsSync(join(laid, file)))
		? laid
		: undefined;
}

function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// A folder that has gone is still the one this process runs, in
		// the store it was laid in.
		try {
			return join(realpathSync(dirname(path)), basename(path));
		} catch {
			// Its store has gone too.
			return path;
		}
	}
}

/**
 * Why a room's seat is neither started again nor parked where a start
 * made again wouldn't find its conversation.
 */
export const START_MISSES =
	"its conversation lies where a start made again on its room doesn't read it, as one a carry brought does";

/** Why neither is done where that can't be told. */
export const START_UNREAD =
	"where its conversation lies, or where a start made again on its room would read it, can't be told";

/**
 * The folder a start made again on a room reads a conversation from:
 * pi's sessions folder itself, which a room's launcher names for every
 * start but a carry's arrival.
 */
export function roomStartReads(): string {
	return join(getAgentDir(), "sessions");
}

/**
 * Why a start made again on a room wouldn't find the conversation in
 * `sessionFile`, or nothing where it would.
 *
 * A room's launcher starts a seat again as `pi --session ID` and
 * nothing more: read from the one folder it names, `startReads`, and
 * begun in its hold's folder. pi reads only the records lying directly
 * in the folder it is named. A session a carry brought lies in a
 * folder of its own beneath, named for where it arrived, so the start
 * finds no record. On 8 December a hub carried to a room quit for a
 * laid harness, nothing came back, and it was out for seventeen
 * minutes until a hand found it. So a seat asks for a start, or parks,
 * only where its record lies directly in that folder, and never where
 * no record is named or either folder can't be read: an exit nothing
 * undoes is refused on what can't be told.
 *
 * A record a hand lays in that folder afterwards passes, though it
 * still names the folder it arrived in as where it runs, and pi asks
 * of such a start whether to fork it. Only a hand's copy has that
 * shape, and whoever lays it sets the folder it names.
 *
 * Where the launcher begins a carried session's start in the folder
 * it arrived in (`begins`, {@link BEGINS_CARRIED_ENV}), a record
 * beneath passes too, when it is the one the launcher's own asking is
 * answered with: the seat puts that question to the program the
 * launcher asks, for the id the start will name, so it goes only
 * where that start would follow. What it is answered holds for that
 * moment: a record laid beside it afterwards, or another launcher or
 * program under a seat that waits long for its start, as a parked one
 * does, is not seen.
 */
export function startMisses(
	sessionFile: string | undefined,
	startReads = roomStartReads(),
	begins?: BeginsCarried,
): string | undefined {
	if (sessionFile === undefined) return START_UNREAD;
	let reads: string;
	let lies: string;
	try {
		reads = realpathSync(startReads);
		lies = realpathSync(dirname(sessionFile));
	} catch {
		// A folder that isn't there holds no record a start could read.
		return START_UNREAD;
	}
	if (lies === reads) return undefined;
	return begins !== undefined &&
		beginsWhereItLies(sessionFile, reads, lies, begins)
		? undefined
		: START_MISSES;
}

/**
 * Why a room's seat asks for no start made again where the folder it
 * runs in is gone.
 */
export const FOLDER_GONE =
	"the folder it runs in is gone, where a start made again would begin";

/**
 * Why not where that folder was removed and one stands at its path
 * again: a holder keeps the folder it began in, not the path.
 */
export const FOLDER_REMADE =
	"the folder it runs in was removed, whatever stands at its path now, and a start made again may begin in the removed one";

/** Why not where that can't be told. */
export const FOLDER_UNREAD =
	"whether the folder it runs in still stands can't be told";

/** How {@link folderMisses} reads the folder; the machine's own by default. */
export interface FolderReads {
	readonly stat?: (path: string) => { isDirectory(): boolean };
	/** Whether the kernel names the folder this process sits in removed. */
	readonly removed?: () => boolean;
}

/**
 * Why a start made again on a room would have nowhere to begin, or
 * nothing where the folder the seat runs in still stands.
 *
 * A room's node starts a seat again in its hold's folder, the one its
 * pi runs in. A seat whose work is done may sit on for days with that
 * folder removed under it. On 9 December such a seat heard of a laid
 * harness, asked, was told yes and quit, and nothing came back. So a
 * seat asks for a start only where that folder stands as a folder, by
 * a whole path, and never where it can't be told.
 *
 * Nor where the kernel names the folder this pi sits in removed,
 * though one stands at its path again: a holder that has run for hours
 * keeps the folder it began in, not the path (session/remade-folder.ts),
 * and whether a room's hold enters the path afresh is not read from
 * here. A park's own way out is another's (session/park.ts) and asks
 * nothing of this.
 */
export function folderMisses(
	folder: string | undefined,
	{ stat = statSync, removed = sitsInRemoved }: FolderReads = {},
): string | undefined {
	// A path that isn't whole names a folder only from where this pi
	// sits, which is the very thing in question.
	if (folder === undefined || !isAbsolute(folder)) return FOLDER_UNREAD;
	try {
		if (!stat(folder).isDirectory()) return FOLDER_GONE;
	} catch (error) {
		// Nothing there, or a file along the way, is a folder gone; any
		// other failure says nothing of it either way.
		return isGone(error) ? FOLDER_GONE : FOLDER_UNREAD;
	}
	return removed() ? FOLDER_REMADE : undefined;
}

/**
 * Whether the record in `sessionFile`, lying in `lies`, is the one a
 * launcher that asks where a carried session begins is led to: it is
 * the record of the id the start names, and the folder that id is
 * answered with is the one pi keeps `lies` for.
 */
function beginsWhereItLies(
	sessionFile: string,
	reads: string,
	lies: string,
	{ session, asks }: BeginsCarried,
): boolean {
	if (recordSays(sessionFile)?.id !== session) return false;
	const answered = asks(session);
	return answered !== undefined && sessionFolderOf(reads, answered) === lies;
}

/** What the node answered an ask to start a hold again. */
export type AgainAnswer =
	| { readonly ok: true; readonly held: string }
	| { readonly ok: false; readonly why: string };

/** How long the node gets to answer before the ask is given up. */
const ANSWERS_WITHIN_MS = 10_000;

/** The most of an answer read: a line longer than this is no answer. */
const MOST_ANSWER = 16 * 1024;

/** The most of a node's refusal kept, as one line. */
const MOST_WHY = 300;

/**
 * Ask the node at `socket` to start the hold this process runs in again
 * on `command`, at once as that hold's program next exits as parked.
 * The ask opens a connection of its own and is its only line, as the
 * node takes it. Answers the hold's id, or why not: the node's own
 * words where it refused, and what failed where it never answered.
 */
export function askAgain(
	socket: string,
	command: readonly string[],
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<AgainAnswer> {
	return asked(
		socket,
		{ AgainOwn: { command, at_once: true } },
		"Named",
		withinMs,
	);
}

/**
 * Ask the node at `socket` to name `command` as what the hold this
 * process runs in starts with at its next wake, and no sooner: the node
 * writes no wake of its own, so a hold that parks stays parked until
 * something wakes it. For a session that parks or is carried away,
 * whose hold waits (lib/mesh/own-hold.ts). Asked and answered as
 * {@link askAgain} is.
 */
export function nameAgain(
	socket: string,
	command: readonly string[],
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<AgainAnswer> {
	return asked(
		socket,
		{ AgainOwn: { command, at_once: false } },
		"Named",
		withinMs,
	);
}

/**
 * Ask the node at `socket` to take back what this process's hold was
 * named to start again with: the command, and the wake and parked word
 * where the node's own naming wrote them. For a seat that asked and
 * then stays, so that its hold starts nothing it no longer means. The
 * node answers the hold's id whether or not anything was named, so a
 * seat also asks it first, to know its node can take a naming back.
 */
export function takeBackAgain(
	socket: string,
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<AgainAnswer> {
	return asked(socket, { UnnameOwn: {} }, "Unnamed", withinMs);
}

/** What the node answered an ask to end the hold a process runs in. */
export type EndAnswer =
	| { readonly ok: true }
	| { readonly ok: false; readonly why: string };

/**
 * Ask the node at `socket` to end the hold this process runs in, which
 * it answers `{"Ok": "Ending"}` before it begins. For a seat that
 * quits for good after its hold was marked parked: nothing takes that
 * mark back, and an exit after an end was asked is an end all the same.
 */
export async function endOwn(
	socket: string,
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<EndAnswer> {
	const answer = await asked(socket, { EndOwn: {} }, "Ending", withinMs);
	return answer.ok ? { ok: true } : answer;
}

/** What the node answered an ask of who started the hold a process runs in. */
export type StartedAnswer =
	| { readonly ok: true; readonly said: unknown }
	| { readonly ok: false; readonly why: string };

/**
 * Ask the node at `socket` who started the hold this process runs in
 * (`StartedOwn`), which it answers from its own book of starts and
 * writes nothing for. Answers the line it said, read as JSON and no
 * further, or why none came.
 */
export function askStarted(
	socket: string,
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<StartedAnswer> {
	return said<StartedAnswer>(socket, { StartedOwn: {} }, withinMs, (line) => {
		try {
			return { ok: true, said: JSON.parse(line) };
		} catch {
			return { ok: false, why: "its node answered what doesn't read" };
		}
	});
}

/**
 * Ask the node at `socket` the mark the person's own machine keeps of
 * whether they are there (`HereMark`), which it answers from what its
 * link last brought it and writes nothing for. The ask is the bare
 * word, as the node takes an ask with nothing to say beside it.
 * Answers the line it said, read as JSON and no further, or why none
 * came.
 */
export function askHereMark(
	socket: string,
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<StartedAnswer> {
	return said<StartedAnswer>(socket, "HereMark", withinMs, (line) => {
		try {
			return { ok: true, said: JSON.parse(line) };
		} catch {
			return { ok: false, why: "its node answered what doesn't read" };
		}
	});
}

/**
 * One ask on a connection of its own, its only line, answered in one:
 * the hold's id under `{"Ok": {<ok>: {"held": id}}}`, an ending as
 * `{"Ok": "Ending"}` with no id, or why not.
 */
function asked(
	socket: string,
	ask: Record<string, unknown>,
	ok: "Named" | "Unnamed" | "Ending",
	withinMs: number,
): Promise<AgainAnswer> {
	return said<AgainAnswer>(socket, ask, withinMs, (line) => answered(line, ok));
}

/**
 * One ask on a connection of its own, its only line: the node's one
 * line back as `read` takes it, or why none came.
 */
function said<T>(
	socket: string,
	ask: Record<string, unknown> | string,
	withinMs: number,
	read: (line: string) => T | { ok: false; why: string },
): Promise<T | { ok: false; why: string }> {
	return new Promise((resolve) => {
		const connection = createConnection(socket);
		let heard = "";
		const settle = (answer: T | { ok: false; why: string }) => {
			clearTimeout(late);
			connection.destroy();
			resolve(answer);
		};
		const late = setTimeout(
			() =>
				settle({
					ok: false,
					why: `its node didn't answer in ${Math.round(withinMs / 1000)} s`,
				}),
			withinMs,
		);
		connection.setEncoding("utf8");
		connection.on("connect", () => {
			connection.write(`${JSON.stringify(ask)}\n`);
		});
		connection.on("data", (chunk: string) => {
			heard += chunk;
			const end = heard.indexOf("\n");
			if (end >= 0) settle(read(heard.slice(0, end)));
			else if (heard.length > MOST_ANSWER) {
				settle({ ok: false, why: "its node answered what doesn't read" });
			}
		});
		connection.on("error", (error) =>
			settle({
				ok: false,
				why: `its node's worker socket couldn't be asked: ${error.message}`,
			}),
		);
		connection.on("close", () =>
			settle({ ok: false, why: "its node hung up without an answer" }),
		);
	});
}

/** One line of the node's, read as an answer to the ask. */
function answered(
	line: string,
	ok: "Named" | "Unnamed" | "Ending",
): AgainAnswer {
	let said: unknown;
	try {
		said = JSON.parse(line);
	} catch {
		return { ok: false, why: "its node answered what doesn't read" };
	}
	const done = field(said, "Ok");
	if (ok === "Ending" && done === ok) return { ok: true, held: "" };
	const held = ok === "Ending" ? undefined : field(field(done, ok), "held");
	if (typeof held === "string") return { ok: true, held };
	const why = field(said, "Err");
	return {
		ok: false,
		why:
			typeof why === "string"
				? why.replace(/\s+/g, " ").trim().slice(0, MOST_WHY)
				: "its node answered what doesn't read",
	};
}

function field(value: unknown, name: string): unknown {
	return typeof value === "object" && value !== null
		? Reflect.get(value, name)
		: undefined;
}

/** The flags a room's node lets a seat's start name, each with one value. */
const NAMED_FLAGS = new Set([
	"--model",
	"--models",
	"--provider",
	"--thinking",
]);

/**
 * The command a seat names to be started again with, as its node's
 * screen takes it (KP0L6A, 5 December): `pi`, `--session`, the
 * session's bare id, then each model flag at most once with its value
 * as a word of its own. `carried` is those flags as this pi was started
 * with them (`restartCommand`'s), where one may be said twice or as
 * `--flag=value`: the last said wins, as pi reads them.
 */
export function againCommand(
	session: string,
	carried: readonly string[],
): string[] {
	const flags = new Map<string, string>();
	for (let at = 0; at < carried.length; at += 1) {
		const word = carried[at] ?? "";
		const cut = word.indexOf("=");
		const flag = cut < 0 ? word : word.slice(0, cut);
		if (!NAMED_FLAGS.has(flag)) continue;
		if (cut >= 0) flags.set(flag, word.slice(cut + 1));
		else {
			const value = carried[at + 1];
			if (value === undefined) break;
			flags.set(flag, value);
			at += 1;
		}
	}
	return ["pi", "--session", session, ...[...flags].flat()];
}

/** Whether a refusal is a node's from before it took the ask. */
export function fromBeforeAgain(why: string): boolean {
	return why.startsWith("not an ask of the worker socket");
}
