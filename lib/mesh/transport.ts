/**
 * Transport: where messages travel and rest.
 *
 * The mesh asks a transport for very little, so another one (a socket,
 * a network) can take the folder's place without the rest changing. The
 * folder transport keeps one JSON file per message, written to a
 * dot-file and renamed into place, so a reader never sees half a
 * message and a watcher is told about each message once it is whole.
 * Ids begin with the time they were stamped, so sorted ids are the order
 * messages were sent in, and a peer remembers how far it has read by the
 * last id it was handed.
 *
 * Every peer looks through the folder once a minute for anything its
 * watch missed, and a week of messages ran to 48,299 files on 11
 * November 2026, growing by nine thousand a day. So messages past their
 * first hours move into a folder for their day (`2026-11-11/`), which
 * the minute's look passes by and reads of an id still reach. A hold
 * stays where every reader lists it, with every answer to it, until its
 * end is as old, since a peer on older code and readers outside the
 * harness, such as merge-net, look only at the top.
 */

import { randomBytes } from "node:crypto";
import {
	closeSync,
	constants,
	type Dir,
	existsSync,
	fstatSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmdirSync,
	rmSync,
	statSync,
	watch,
} from "node:fs";
import { type FileHandle, open, opendir } from "node:fs/promises";
import { join } from "node:path";
import { processGlobal } from "../internal/process/process-global.ts";
import { clearWriting, writeWhole } from "../internal/write-whole.ts";
import { type Draft, ENVELOPE, type Message, messageFrom } from "./message.ts";
import { omniRefusal } from "./omni.ts";
import { sentBy } from "./thread.ts";
import type { TidyKind } from "./worker-tidies.ts";

/** What the mesh needs of wherever messages travel. */
export interface Transport {
	/** Stamp a draft and send it; answers the message as sent. */
	send(draft: Draft): Message;
	/** Every message id kept, oldest first, however long ago it was sent. */
	ids(): string[];
	/**
	 * The ids kept from the day this id was stamped on, oldest first: what
	 * {@link ids} answers, less the days before it, which hold nothing
	 * sent after it. For a reader catching up from what it last read.
	 */
	idsFromDayOf(id: string): string[];
	/**
	 * The ids of messages not yet moved to their day's folder, oldest
	 * first: the last hours' messages, and holds. Far fewer than
	 * {@link ids}, for a reader after what came lately.
	 */
	recentIds(): string[];
	/**
	 * The recent ids, as {@link recentIds} answers, read a little at a
	 * time, for a reader that looks again on a clock and can wait.
	 */
	listIds(): Promise<string[]>;
	/**
	 * Every id, as {@link ids} answers, read a little at a time, for a
	 * reader on a host's thread, which every conversation it holds waits on.
	 */
	listAllIds(): Promise<string[]>;
	/**
	 * The ids from the day this id was stamped on, as {@link idsFromDayOf}
	 * answers, read a little at a time, for a peer catching up as it
	 * starts on a host's thread; and those at the top, as
	 * {@link listIds} answers, from the same listing, since listing the
	 * top twice at once was the slowest step of a start.
	 */
	listFromDayOf(id: string): Promise<{ top: string[]; ids: string[] }>;
	/** One message, or nothing when it will not read. */
	read(id: string): Message | undefined;
	/** One message, as {@link read} answers, read off the thread. */
	readOff(id: string): Promise<Message | undefined>;
	/**
	 * One message off the thread, as {@link readOff} answers, or what kept
	 * its file from being read now, for a reader that holds its place
	 * rather than pass by a message it couldn't read.
	 */
	readOffNow(id: string): Promise<Message | Unread | undefined>;
	/**
	 * One message on the thread, as {@link read} answers, or what kept
	 * its file from being read now, as {@link readOffNow} answers off it,
	 * for a reader that keeps what it read as no message, and must not
	 * keep so a file it couldn't read.
	 */
	readNow(id: string): Message | Unread | undefined;
	/**
	 * How an id is filed now: the inode, ctime and size of its file at
	 * the top or, with none there, in its day's folder, empty where
	 * neither holds one, or nothing when that can't be told now. A file
	 * renamed into place has another inode, and one written on, or
	 * whose mode or owner changed, which lets a file refused before be
	 * read, another ctime or size, so a reader that looks again on a
	 * clock reads again only an id filed otherwise than it was. Asked
	 * before the read it
	 * is kept beside, never after: a file written on between the two is
	 * then filed otherwise than kept, and read again. The day's folder
	 * is not asked after beside a file at the top, which halves what a
	 * look over thousands costs: a settle files a message in its day
	 * only by taking the top's away, so a day's file changing under one
	 * at the top that stays as it was, which would read as filed as it
	 * was, is written by nothing here.
	 */
	filedAs(id: string): string | undefined;
	/** The last id handed to a peer under any of these addresses. */
	lastRead(addresses: readonly string[]): string | undefined;
	/** Note that a peer under this address has been handed this id. */
	markRead(address: string, id: string): void;
	/**
	 * Call back with each message id as it arrives, until the answer is
	 * called. Throws when arrivals cannot be watched at all.
	 */
	watch(arrived: (id: string) => void): () => void;
	/**
	 * Move messages stamped before this time into their day's folder,
	 * out of what every peer looks through each minute. A hold not yet
	 * ended stays, and so does every answer to it; an ended one moves
	 * with its end.
	 */
	settle(before: number): void;
	/**
	 * Let go of what was stamped before this time: messages, the read
	 * markers of peers that have read nothing since, and writes staged
	 * and never renamed. Each kind in `left` is somebody else's to let
	 * go of, the machine's node's on a room, and is not looked at.
	 */
	expire(before: number, left?: ReadonlySet<TidyKind>): void;
}

/** No kind left to anybody else: a sweep lets go of all of it. */
const NONE_LEFT: ReadonlySet<TidyKind> = new Set();

/** A fresh id, sorting after every one stamped before it. */
export function stampId(draft: Pick<Draft, "from" | "pid">): string {
	// One process's ids always rise, even within a millisecond, since a
	// later id is how a reply or a replacement is known to come after
	// what it names. A random tail keeps two processes' ids apart.
	stamps.last = Math.max(Date.now(), stamps.last + 1);
	return `${stamps.last}-${draft.from}-${draft.pid}-${randomBytes(4).toString("hex")}`;
}

/** The address a stamped id was sent from, or nothing for another id. */
export function senderOf(id: string): string | undefined {
	const [stamp, from] = id.split("-");
	return stamp && /^\d+$/.test(stamp) && from ? from : undefined;
}

/**
 * The time the last id this process stamped carries, kept once for the
 * process: a host loads a fresh copy of this module for each of its
 * conversations, and a count per copy would let one copy's burst within
 * a millisecond leave the next copy's id sorting before it, so a reader
 * who had read that far would pass the later message by.
 */
const stamps = processGlobal("agentic-harness.mesh.stamps.v1", () => ({
	last: 0,
}));

/**
 * The time an id was stamped at, from the number it begins with, or
 * nothing for one that does not, which no expiry then touches.
 */
export function stampedAt(id: string): number | undefined {
	const at = Number(id.split("-")[0]);
	return Number.isFinite(at) && at > 0 ? at : undefined;
}

/**
 * How many names a listing reads at a time. A week of messages is tens
 * of thousands of files (46,838 on 10 November 2026), and reading them
 * in one go held pi's main thread 70 to 95 ms on a loaded machine, with
 * every key typed meanwhile waiting; in batches of this size no one
 * step took more than 3 ms.
 *
 * Each batch is read synchronously from the open folder, then the
 * thread is given back. Iterating the folder with `for await` instead
 * made a promise and more for every entry: on 11 November an idle pi
 * allocated 260 MB in 90 s that way, one listing a minute, and the
 * collections that followed paged swapped heap back in.
 */
const LISTING_BATCH = 256;

/** Gives the thread back, so what waits on it runs before the next batch. */
const yieldThread = (): Promise<void> =>
	new Promise((resolve) => setImmediate(resolve));

/** Whether a file in a transport folder holds a message. */
function isMessageFile(file: string): boolean {
	return file.endsWith(".json") && !file.startsWith(".");
}

/** The id a message file holds. */
function idOf(file: string): string {
	return file.slice(0, -".json".length);
}

/** Whether a name in a transport folder is a day's folder of messages. */
function isDay(name: string): boolean {
	return /^\d{4}-\d{2}-\d{2}$/.test(name);
}

/**
 * The folder of the day an id was stamped on, in UTC, or nothing for an
 * id with no time, or one past what a date holds: anyone on the account
 * can name a file so, and a throw here stopped a start's whole catch-up.
 * Ids from a day before another's sort before its day.
 */
export function dayOf(id: string): string | undefined {
	const at = stampedAt(id);
	if (at === undefined) return undefined;
	const day = new Date(at);
	return Number.isNaN(day.getTime())
		? undefined
		: day.toISOString().slice(0, 10);
}

/** The message ids in one folder, unsorted, or none when it won't list. */
function idsIn(dir: string): string[] {
	try {
		return readdirSync(dir).filter(isMessageFile).map(idOf);
	} catch {
		return [];
	}
}

/** The day folders a transport folder holds. */
function daysIn(dir: string): string[] {
	try {
		return readdirSync(dir).filter(isDay);
	} catch {
		return [];
	}
}

/**
 * The ids at the top and in the day folders from `first` on, once each,
 * oldest first; from "" that is every day's.
 */
function idsFrom(dir: string, first: string): string[] {
	// Once each: a link to another machine can write a moved message back
	// at the top, and it stays there beside its day's copy until the next
	// settle.
	return [
		...new Set([
			...idsIn(dir),
			...daysIn(dir)
				.filter((day) => day >= first)
				.flatMap((day) => idsIn(join(dir, day))),
		]),
	].sort();
}

/** What one folder holds, as listed off the thread. */
interface Listed {
	/** Its message ids, unsorted. */
	readonly ids: string[];
	/** Its day folders, unsorted. */
	readonly days: string[];
}

/**
 * The message ids and day folders in one folder, read a little at a
 * time; none when it won't list, and what was read of it when it goes
 * while listed.
 */
async function listedIn(dir: string): Promise<Listed> {
	const listed: Listed = { ids: [], days: [] };
	let folder: Dir;
	try {
		folder = await opendir(dir, { bufferSize: LISTING_BATCH });
	} catch {
		// A folder not made yet holds no messages, as ids() answers.
		return listed;
	}
	try {
		for (;;) {
			for (let read = 0; read < LISTING_BATCH; read++) {
				// Off the thread: a batch read at once waits on the disk with
				// every conversation the host holds.
				const entry = await folder.read();
				if (entry === null) return listed;
				// A file alone: a pipe so named would hold its read, off the
				// thread, until something wrote to it, and the catch-up with it.
				if (isMessageFile(entry.name) && entry.isFile())
					listed.ids.push(idOf(entry.name));
				else if (isDay(entry.name)) listed.days.push(entry.name);
			}
			await yieldThread();
		}
	} catch {
		// A folder taken away while listed answers what was read of it.
		return listed;
	} finally {
		await folder.close().catch(() => {
			// Closed already, or gone: nothing is left open either way.
		});
	}
}

/**
 * The ids at the top and in the day folders from `first` on, once each,
 * oldest first, off the thread, from "" every day's; and the top's
 * alone, oldest first.
 */
async function listedFrom(
	dir: string,
	first: string,
): Promise<{ top: string[]; ids: string[] }> {
	const top = await listedIn(dir);
	const found = new Set(top.ids);
	// One day at a time, so a week of folders never opens all at once.
	for (const day of top.days.filter((one) => one >= first)) {
		for (const id of (await listedIn(join(dir, day))).ids) found.add(id);
	}
	return { top: top.ids.sort(), ids: [...found].sort() };
}

/** How many messages a reader of many reads at once off the thread. */
const READING_AT_ONCE = 32;

/**
 * The messages these ids name, in their order, read off the thread a
 * few at a time. A week's are thousands of files: opened all at once
 * they would fill the thread pool every conversation in a host shares,
 * and past the open-file limit each would read as no message. Stops
 * between batches once `going` answers false, answering only those read,
 * so a reader no longer wanted doesn't read on through a week.
 */
export async function readEachOff<Read>(
	transport: { readOff(id: string): Promise<Read> },
	ids: readonly string[],
	going: () => boolean = () => true,
): Promise<Read[]> {
	const read: Read[] = [];
	for (let from = 0; from < ids.length && going(); from += READING_AT_ONCE) {
		const batch = ids.slice(from, from + READING_AT_ONCE);
		read.push(...(await Promise.all(batch.map((id) => transport.readOff(id)))));
	}
	return read;
}

/**
 * What kept a message file from being read now, though a message may
 * lie in it: a read failing for a passing reason ({@link PASSING}), as a
 * full table of open files fails one.
 */
export interface Unread {
	/** The error's code, as the system named it. */
	readonly unreadFor: string;
}

/** Whether a read off the thread found a file it couldn't read now. */
export function isUnread(read: Message | Unread | undefined): read is Unread {
	return read !== undefined && "unreadFor" in read;
}

/**
 * The codes that say a file couldn't be read now but may be soon: the
 * process or the system had no file left to open, or no memory, or the
 * read was interrupted or busy, or the disk failed to give it back. A
 * disk's fault is held too: the marker kept behind it a while costs
 * less than a message lost for good to a read that failed once. Any
 * other, a file gone or one never to be read, as a refused permission,
 * says no message lies there: held, one never read would keep every
 * catching-up peer's marker behind it at each start until the folder's
 * week let it go.
 */
const PASSING = new Set([
	"EIO",
	"EMFILE",
	"ENFILE",
	"ENOMEM",
	"EAGAIN",
	"EINTR",
	"EBUSY",
	"ETIMEDOUT",
]);

/** The code a system error carries, or nothing for any other throw. */
function codeOf(error: unknown): string | undefined {
	return error instanceof Error &&
		"code" in error &&
		typeof error.code === "string"
		? error.code
		: undefined;
}

/**
 * Why a file couldn't be read now ({@link PASSING}), or nothing where
 * no message lies in it: one gone or never to be read, or torn or not a
 * message, which throws with no code.
 */
function unreadOrNone(error: unknown): Unread | undefined {
	const code = codeOf(error);
	return code !== undefined && PASSING.has(code)
		? { unreadFor: code }
		: undefined;
}

/**
 * How a message file is opened: without waiting, so a pipe or a device
 * under a message's name opens at once, to be refused, rather than
 * holding its reader until something writes to it.
 */
const OPENED_AT_ONCE = constants.O_RDONLY | constants.O_NONBLOCK;

/** A message read from a file, or nothing when it will not read. */
function readMessage(path: string): Message | undefined {
	const read = readMessageNow(path);
	return isUnread(read) ? undefined : read;
}

/**
 * A message read from a file, or nothing where none lies in it, or why
 * it couldn't be read now, for a passing reason, so its reader doesn't
 * take the file for one that holds no message. Read from the file
 * opened, and only from a file alone: a pipe so named would hold the
 * thread, and every conversation a host holds on it, until something
 * wrote to it.
 */
function readMessageNow(path: string): Message | Unread | undefined {
	let opened: number;
	try {
		opened = openSync(path, OPENED_AT_ONCE);
	} catch (error) {
		return unreadOrNone(error);
	}
	try {
		if (!fstatSync(opened).isFile()) return undefined;
		return messageFrom(JSON.parse(readFileSync(opened, "utf8")));
	} catch (error) {
		return unreadOrNone(error);
	} finally {
		closeSync(opened);
	}
}

/**
 * The message an id names, at the top or in its day's folder, or why
 * it couldn't be read now in either, or nothing: on the thread, what
 * {@link readOffEither} answers off it.
 */
function readEither(dir: string, id: string): Message | Unread | undefined {
	const top = readMessageNow(join(dir, `${id}.json`));
	if (top !== undefined && !isUnread(top)) return top;
	const day = dayOf(id);
	const settled =
		day === undefined
			? undefined
			: readMessageNow(join(dir, day, `${id}.json`));
	if (settled !== undefined && !isUnread(settled)) return settled;
	// Unread in either place, a message may still lie there.
	return isUnread(top) ? top : settled;
}

/**
 * How one path is filed: its file's inode, ctime and size, empty where
 * no file lies there, or nothing when that can't be told now. The
 * ctime rather than the mtime, which every write moves it with: it is
 * all a change of mode or owner moves, and without it a file refused
 * as it was read, and let be read since, would be filed as it was.
 * The size beside it, since two writes within one tick of the
 * kernel's clock leave one ctime.
 */
function filedAt(path: string): string | undefined {
	try {
		const found = statSync(path, { throwIfNoEntry: false });
		if (found === undefined) return "";
		return `${found.ino}:${found.ctimeMs}:${found.size}`;
	} catch {
		// Untold, its reader reads the file rather than pass it by.
		return undefined;
	}
}

/**
 * A message read from a file off the thread, as {@link readMessage}
 * reads it: from the file opened, and only from a file alone, since a
 * pipe so named would hold a start's catch-up until written to. One
 * that couldn't be read now, for a passing reason, says
 * why, so its reader can hold it rather than let it go.
 */
async function readMessageOff(
	path: string,
): Promise<Message | Unread | undefined> {
	let opened: FileHandle;
	try {
		opened = await open(path, OPENED_AT_ONCE);
	} catch (error) {
		return unreadOrNone(error);
	}
	try {
		if (!(await opened.stat()).isFile()) return undefined;
		return messageFrom(JSON.parse(await opened.readFile("utf8")));
	} catch (error) {
		return unreadOrNone(error);
	} finally {
		await opened.close().catch(() => {
			// Closed already: nothing is left open either way.
		});
	}
}

/**
 * The message an id names off the thread, at the top or in its day's
 * folder, or why it couldn't be read now in either, or nothing.
 */
async function readOffEither(
	dir: string,
	id: string,
): Promise<Message | Unread | undefined> {
	const top = await readMessageOff(join(dir, `${id}.json`));
	if (top !== undefined && !isUnread(top)) return top;
	const day = dayOf(id);
	const settled =
		day === undefined
			? undefined
			: await readMessageOff(join(dir, day, `${id}.json`));
	if (settled !== undefined && !isUnread(settled)) return settled;
	// Unread in either place, a message may still lie there.
	return isUnread(top) ? top : settled;
}

/**
 * A draft as the message it is sent as: stamped with a fresh id and the
 * time that id carries, to the millisecond, as a mycelium node holds a
 * message sent through it to (mycelium#421). A proposal is only ever
 * beside the ask it is for, as it is read.
 *
 * Throws on a draft whose `omni` no node would carry (omni.ts): a
 * sender judges it first and refuses in its own words, so one that
 * reaches here unjudged is stopped rather than sent short of what
 * its text counts on, or sent whole to be refused by a room's node.
 */
export function stamped(draft: Draft): Message {
	const unfit = draft.omni === undefined ? undefined : omniRefusal(draft.omni);
	if (unfit !== undefined) throw new Error(`A message wasn't sent: ${unfit}.`);
	const id = stampId(draft);
	const { proposes, ...rest } = draft;
	return {
		v: ENVELOPE,
		id,
		at: new Date(stampedAt(id) ?? Date.now()).toISOString(),
		...rest,
		...(proposes === true && rest.re !== undefined
			? { proposes: true as const }
			: {}),
	};
}

/** Messages as files in this folder, made on first send. */
export function folderTransport(dir: string): Transport {
	const marker = (address: string) => join(dir, `.read-${address}`);
	const lastRead = (addresses: readonly string[]) =>
		addresses
			.map((address) => readMarker(marker(address)))
			.filter((id): id is string => id !== undefined)
			.sort()
			.pop();
	return {
		send(draft) {
			const message = stamped(draft);
			writeAtomically(dir, `${message.id}.json`, JSON.stringify(message));
			return message;
		},
		ids: () => idsFrom(dir, ""),
		// A message settles into the day it was stamped on, so one sent
		// after this id rests at the top or in that day's folder or a
		// later one. An id with no time to read lists every day.
		idsFromDayOf: (id) => idsFrom(dir, dayOf(id) ?? ""),
		recentIds: () => idsIn(dir).sort(),
		listIds: async () => (await listedIn(dir)).ids.sort(),
		listAllIds: async () => (await listedFrom(dir, "")).ids,
		listFromDayOf: (id) => listedFrom(dir, dayOf(id) ?? ""),
		read(id) {
			const read = readEither(dir, id);
			return isUnread(read) ? undefined : read;
		},
		async readOff(id) {
			const read = await readOffEither(dir, id);
			return isUnread(read) ? undefined : read;
		},
		readOffNow: (id) => readOffEither(dir, id),
		readNow: (id) => readEither(dir, id),
		filedAs(id) {
			const top = filedAt(join(dir, `${id}.json`));
			if (top !== "") return top;
			const day = dayOf(id);
			return day === undefined ? "" : filedAt(join(dir, day, `${id}.json`));
		},
		lastRead,
		markRead(address, id) {
			// Only ever forward, so a late watcher event for an older message
			// cannot wind the marker back and hand messages out twice.
			const before = lastRead([address]);
			if (before !== undefined && before >= id) return;
			writeAtomically(dir, `.read-${address}`, id);
		},
		watch(arrived) {
			mkdirSync(dir, { recursive: true });
			const watcher = watch(dir, (_kind, file) => {
				// A message moved to its day's folder leaves this one, and is no
				// arrival.
				if (file && isMessageFile(file) && existsSync(join(dir, file))) {
					arrived(idOf(file));
				}
			});
			return () => watcher.close();
		},
		settle: (before) => settleFolder(dir, before),
		expire: (before, left = NONE_LEFT) => {
			if (!left.has("messages")) {
				for (const day of daysIn(dir)) expireDay(join(dir, day), before);
			}
			expireFolder(dir, before, left);
		},
	};
}

/**
 * Move each message stamped before this time into its day's folder,
 * keeping a hold and its thread together where a reader outside the
 * harness finds them. A hold stays at the top until its end is past
 * this time too, and then moves with it; an answer to a hold that stays,
 * stays beside it. Two peers settling at once each move what the other
 * hasn't, since a file already moved won't rename again.
 *
 * On 11 November merge-net, which reads holds from the top alone, saw
 * 16V6F4's ended Monday hold as standing for half an hour and started
 * no runs, because the hold had stayed and its end had moved. So a hold
 * whose end an older settle moved away is found ended among its
 * holder's files in the day folders, and moves to join it.
 */
function settleFolder(dir: string, before: number): void {
	const old = new Map<string, Message>();
	for (const id of idsIn(dir).sort()) {
		const at = stampedAt(id);
		if (at === undefined || at >= before) continue;
		const message = readMessage(join(dir, `${id}.json`));
		if (message !== undefined) old.set(id, message);
	}
	const holds = [...old.values()].filter((one) => one.intent === "hold");
	const ended = new Set(
		[...old.values()].flatMap((one) =>
			holds.filter((hold) => ends(one, hold)).map((hold) => hold.id),
		),
	);
	const days = dayListings(dir);
	for (const hold of holds) {
		if (!ended.has(hold.id) && endedAway(hold, days)) ended.add(hold.id);
	}
	const standing = new Set(
		holds.filter((hold) => !ended.has(hold.id)).map((hold) => hold.id),
	);
	for (const [id, message] of old) {
		if (standing.has(id) || answersOneOf(message, standing)) continue;
		moveToDay(dir, id);
	}
}

/** Whether a message ends this hold: its holder answering or replacing it, or anyone on the person's word. */
function ends(message: Message, hold: Message): boolean {
	if (message.re !== hold.id && message.supersedes !== hold.id) return false;
	return (
		message.endsHold === true ||
		sentBy(hold, {
			addresses: [message.from],
			pid: message.pid,
			...(message.hosted ? { hosted: true } : {}),
		})
	);
}

/** Whether a message answers or replaces one of these. */
function answersOneOf(message: Message, ids: ReadonlySet<string>): boolean {
	return (
		(message.re !== undefined && ids.has(message.re)) ||
		(message.supersedes !== undefined && ids.has(message.supersedes))
	);
}

/**
 * Whether the holder's end of this hold already sits in a day folder.
 * Only the holder's own files from the hold's day on are read, picked
 * out by the sender each name carries, so a week of messages is listed
 * but hardly read. An end on the person's word from another peer is
 * not looked for: the hold then moves once that end is at the top.
 */
function endedAway(hold: Message, days: DayListings): boolean {
	const since = dayOf(hold.id);
	if (since === undefined) return false;
	return days(since).some(({ day, ids }) =>
		ids.some((id) => {
			if (id <= hold.id || senderOf(id) !== hold.from) return false;
			const message = readMessage(join(day, `${id}.json`));
			return message !== undefined && ends(message, hold);
		}),
	);
}

/** Each day folder from a day on, with the ids it holds. */
type DayListings = (first: string) => { day: string; ids: string[] }[];

/** The day folders' ids, each folder listed once however many holds ask. */
function dayListings(dir: string): DayListings {
	const listed = new Map<string, string[]>();
	return (first) =>
		daysIn(dir)
			.filter((name) => name >= first)
			.sort()
			.map((name) => {
				const day = join(dir, name);
				let ids = listed.get(name);
				if (ids === undefined) {
					ids = idsIn(day);
					listed.set(name, ids);
				}
				return { day, ids };
			});
}

/** Move one message into its day's folder. */
function moveToDay(dir: string, id: string): void {
	const day = dayOf(id);
	if (day === undefined) return;
	try {
		mkdirSync(join(dir, day), { recursive: true });
		renameSync(join(dir, `${id}.json`), join(dir, day, `${id}.json`));
	} catch {
		// Moved already by another peer, or taken away: either way gone.
	}
}

/** Take out of a day's folder what was stamped before this time, and the folder once empty. */
function expireDay(day: string, before: number): void {
	for (const id of idsIn(day)) {
		const at = stampedAt(id);
		if (at !== undefined && at < before) removeQuietly(join(day, `${id}.json`));
	}
	try {
		rmdirSync(day);
	} catch {
		// Still holding messages, or gone already.
	}
}

/**
 * Take out of a folder of messages what was stamped before this time:
 * message files, read markers whose last id is older, and files a
 * writer staged and never renamed into place. A file that names no
 * time is left alone, and so is each kind in `left`; with all three
 * left the folder is not listed at all.
 */
function expireFolder(
	dir: string,
	before: number,
	left: ReadonlySet<TidyKind>,
): void {
	const messages = !left.has("messages");
	const markers = !left.has("markers");
	let files: string[] = [];
	try {
		files = messages || markers ? readdirSync(dir) : [];
	} catch {
		return;
	}
	for (const file of files) {
		const path = join(dir, file);
		const stamp = isMessageFile(file)
			? messages
				? stampedAt(idOf(file))
				: undefined
			: markers && file.startsWith(".read-")
				? stampedAt(readMarker(path) ?? "")
				: undefined;
		if (stamp !== undefined && stamp < before) removeQuietly(path);
	}
	if (!left.has("staged")) removeStaged(dir, before);
}

/**
 * Take away files staged for an atomic write and last touched before
 * this time: a writer that died between writing and renaming leaves
 * one, and nothing else ever would. They are staged in the folder's
 * `.writing`; older code staged them beside it, ending `.tmp`.
 */
export function removeStaged(dir: string, before: number): void {
	clearWriting(dir, before);
	let files: string[] = [];
	try {
		files = readdirSync(dir).filter((file) => file.endsWith(".tmp"));
	} catch {
		return;
	}
	for (const file of files) {
		const path = join(dir, file);
		if (touchedAt(path) < before) removeQuietly(path);
	}
}

/** When a file last changed, or never (infinitely late) when unreadable. */
export function touchedAt(path: string): number {
	try {
		return statSync(path).mtimeMs;
	} catch {
		return Number.POSITIVE_INFINITY;
	}
}

/** Remove a file, saying nothing if another peer already has. */
export function removeQuietly(path: string): void {
	try {
		rmSync(path, { force: true });
	} catch {
		// Left for the next sweep.
	}
}

/** Write a file whole, through the folder's `.writing`, renamed into place. */
export function writeAtomically(dir: string, file: string, text: string): void {
	mkdirSync(dir, { recursive: true });
	writeWhole(join(dir, file), text);
}

function readMarker(path: string): string | undefined {
	try {
		return readFileSync(path, "utf8").trim() || undefined;
	} catch {
		return undefined;
	}
}
