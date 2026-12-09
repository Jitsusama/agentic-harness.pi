/**
 * A person's asks for a review, kept while pi starts again.
 *
 * An ask lives in the process that heard it (asked.ts), and the hosts
 * that hold sessions start again several times a day: each start cost
 * the person a second word for a review already under way. So what a
 * session was asked is written beside pi's own state, and the same
 * session started again takes it back.
 *
 * What holds a record to its person's word, since anything that could
 * write one could ask in their name:
 *
 * - It is kept only on a machine whose fence holds its folder
 *   read-only for a fenced session's commands: Linux, no worker
 *   machine, and the folder truly beneath the home's
 *   `.local/state/pi`, which the fence binds read-only
 *   (lib/internal/fence/fence-home.ts). Elsewhere nothing is written
 *   and nothing read. A session whose commands run unfenced can write
 *   here, as it can drive pi: that is said, not mended.
 * - One process alone holds it. A record names the process that wrote
 *   it, by pid, start and boot, and no other takes it or writes over
 *   it at a start while that one runs: a second pi opening the same
 *   session takes nothing and keeps nothing, so two never hold one
 *   ask.
 * - Reading one back requires taking it: the pi that reads wins the
 *   making of a mark beside the record, named by the record's
 *   generation, and writes the record again one generation on, as
 *   its holder. A pi a fenced command starts with the same session
 *   can read and can't write, so it takes nothing; of two that read
 *   the same record one finds the mark made. A mark whose record was
 *   never written on is a taker that ended half-way: the record is
 *   forgotten, which is always safe, and kept from there.
 * - It only shrinks. It holds each ask's time, never renewed, the
 *   changes it named and the changes read in answering it; never the
 *   run a pointing line reaches, so a change first read after the
 *   start needs a new word, and never a head, so the session reads
 *   the change again before it posts. A change posted on is written
 *   down before the post: a start in between loses a post and never
 *   doubles one.
 * - It is this machine's: a record naming another is dropped.
 * - It holds no typed words and nothing made from them: each change
 *   as one printable line. A record with anything else in it is
 *   dropped whole, and so is one with an ask typed later than now.
 * - What is written is what is read back: an ask the reader would
 *   refuse is left out, which only says less, and where a settle or
 *   a turning down that still decides can't be written, no record
 *   is.
 */

import { randomBytes } from "node:crypto";
import {
	closeSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";
import type { NamedChange } from "../../lib/core/review/posting/posting.ts";
import { currentBootToken } from "../../lib/internal/boot-token.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { startTicksFromProcSync } from "../../lib/internal/process-ticks.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";

/** The most of a record read: a longer one is no record. */
const RECORD_MOST = 256 * 1024;

/** The most asks, changes and names a record may hold of each. */
const LIST_MOST = 500;

/** How long a record or a mark lies before a sweep removes it. */
const SWEPT_AFTER_MS = 2 * 24 * 60 * 60 * 1000;

/** The most files one sweep looks at. */
const SWEEP_MOST = 2000;

/** One printable line: what a change's key or a host's name may be. */
const ONE_LINE = /^[\x21-\x7e][\x20-\x7e]{0,399}$/u;

/** A session's id, as a file may be named by it. */
const SESSION_ID = /^[0-9A-Za-z][0-9A-Za-z_-]{0,127}$/u;

/** One ask as a record holds it. */
export interface KeptAsk {
	readonly at: number;
	readonly order: number;
	readonly names: readonly NamedChange[];
	readonly pointer?: true;
	/** Each change, by its key, read in answering a pointing line. */
	readonly read?: readonly string[];
}

/** What a session was asked, as a record holds it. */
export interface Kept {
	readonly order: number;
	readonly asks: readonly KeptAsk[];
	/** Each change's key with the place every earlier ask of it was settled at. */
	readonly settled: readonly (readonly [string, number])[];
	readonly declined: readonly string[];
}

/**
 * The process that holds a record, named so that another can tell
 * whether it still runs: its pid, its start in the kernel's ticks,
 * and the boot both count from.
 */
interface Holder {
	readonly pid: number;
	readonly ticks: number;
	readonly boot: string;
}

/** Where one session's record lies, the generation it stands at and who holds it. */
export interface Keeping {
	readonly folder: string;
	readonly session: string;
	/** This process. */
	readonly holder: Holder;
	gen: number;
	/** What was last written, so an unchanged state writes nothing. */
	last?: string;
}

/** This process as a record names its holder, or nothing where the machine can't say. */
function holderNow(): Holder | undefined {
	const pid = process.pid;
	const ticks = startTicksFromProcSync(pid);
	const boot = currentBootToken();
	return ticks === undefined || boot === undefined
		? undefined
		: { pid, ticks, boot };
}

/** Whether `holder` still runs and is another process than `mine`. */
function runsElsewhere(holder: Holder, mine: Holder): boolean {
	if (holder.boot !== mine.boot) return false;
	if (holder.pid === mine.pid && holder.ticks === mine.ticks) return false;
	return startTicksFromProcSync(holder.pid) === holder.ticks;
}

/** What the machine is, as far as where records may lie. */
interface Machine {
	readonly platform: string;
	readonly env: NodeJS.ProcessEnv;
	readonly home: string;
	/** pi's state folder for reviews. */
	readonly state: string;
}

/**
 * The folder asks are kept in on this machine, made if need be, or
 * nothing where the fence doesn't hold it read-only for a session's
 * commands, or it can't be made.
 */
export function keptFolder(
	at: Machine = {
		platform: process.platform,
		env: process.env,
		home: homedir(),
		state: stateDir("review"),
	},
): string | undefined {
	if (at.platform !== "linux" || workerSocket(at.env) !== undefined) {
		return undefined;
	}
	const folder = join(at.state, "asked");
	try {
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		const held = join(realpathSync(at.home), ".local", "state", "pi");
		return realpathSync(folder).startsWith(held + sep) ? folder : undefined;
	} catch {
		// A folder that can't be made or read keeps nothing.
		return undefined;
	}
}

/**
 * Where `session`'s record would lie in `folder`, held by this
 * process; or nothing for an id no file is named by, or where the
 * machine can't say which process this is.
 */
export function keepingOf(
	folder: string | undefined,
	session: string,
): Keeping | undefined {
	if (folder === undefined || !SESSION_ID.test(session)) return undefined;
	const holder = holderNow();
	return holder === undefined
		? undefined
		: { folder, session, holder, gen: Date.now() };
}

const recordOf = (keeping: Keeping) =>
	join(keeping.folder, `${keeping.session}.json`);

const markOf = (keeping: Keeping, gen: number) =>
	join(keeping.folder, `${keeping.session}.${gen}.taken`);

/** Whether nothing of `kept` is worth a record. */
const holdsNothing = (kept: Kept) =>
	kept.asks.length === 0 &&
	kept.settled.length === 0 &&
	kept.declined.length === 0;

/**
 * Write what a record can hold of `kept` ({@link fitting}) as
 * `keeping`'s, whole or not at all, in this process's hold; or remove
 * the record where nothing is left to keep. Answers whether what is on
 * disk now says that.
 */
export function writeKept(keeping: Keeping, kept: Kept): boolean {
	const fits = fitting(kept);
	if (fits === undefined) {
		removeKept(keeping);
		return false;
	}
	if (holdsNothing(fits)) return removeKept(keeping);
	const body = JSON.stringify({
		v: 1,
		machine: thisMachine(),
		gen: keeping.gen,
		holder: keeping.holder,
		...fits,
	});
	if (body === keeping.last) return true;
	const record = recordOf(keeping);
	const making = join(
		keeping.folder,
		`.${keeping.session}.${randomBytes(6).toString("hex")}.making`,
	);
	try {
		mkdirSync(keeping.folder, { recursive: true, mode: 0o700 });
		writeFileSync(making, body, { mode: 0o600 });
		renameSync(making, record);
		keeping.last = body;
		return true;
	} catch {
		// It couldn't be written: what lies there says less than is so,
		// and a record that says less is removed rather than read back.
		// Where it can't be removed either, as on a disk gone read-only,
		// it lies there stale: not held, and said in the README.
		delete keeping.last;
		try {
			unlinkSync(making);
		} catch {
			// None was made.
		}
		removeKept(keeping);
		return false;
	}
}

/** Remove `keeping`'s record. Answers whether none lies there now. */
export function removeKept(keeping: Keeping): boolean {
	delete keeping.last;
	return removed(recordOf(keeping));
}

/** Whether `value` is a whole number from nought up. */
const isCount = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Whether `value` is a list of at most {@link LIST_MOST}, each passing `each`. */
function isListOf<T>(
	value: unknown,
	each: (item: unknown) => item is T,
): value is T[] {
	return Array.isArray(value) && value.length <= LIST_MOST && value.every(each);
}

const isLine = (value: unknown): value is string =>
	typeof value === "string" && ONE_LINE.test(value);

/** Whether `value` holds only the members `known` names. */
const holdsOnly = (value: object, known: readonly string[]) =>
	Object.keys(value).every((member) => known.includes(member));

function isNamed(value: unknown): value is NamedChange {
	if (typeof value !== "object" || value === null) return false;
	const named = value as Record<string, unknown>;
	return (
		holdsOnly(named, ["host", "repo", "number"]) &&
		(named.host === undefined || isLine(named.host)) &&
		isLine(named.repo) &&
		typeof named.number === "string" &&
		/^\d{1,12}$/u.test(named.number)
	);
}

function isKeptAsk(value: unknown): value is KeptAsk {
	if (typeof value !== "object" || value === null) return false;
	const ask = value as Record<string, unknown>;
	return (
		holdsOnly(ask, ["at", "order", "names", "pointer", "read"]) &&
		isCount(ask.at) &&
		isCount(ask.order) &&
		isListOf(ask.names, isNamed) &&
		(ask.pointer === undefined || ask.pointer === true) &&
		(ask.read === undefined || isListOf(ask.read, isLine))
	);
}

const isSettled = (value: unknown): value is [string, number] =>
	Array.isArray(value) &&
	value.length === 2 &&
	isLine(value[0]) &&
	isCount(value[1]);

function isHolder(value: unknown): value is Holder {
	if (typeof value !== "object" || value === null) return false;
	const holder = value as Record<string, unknown>;
	return (
		holdsOnly(holder, ["pid", "ticks", "boot"]) &&
		isCount(holder.pid) &&
		holder.pid > 0 &&
		isCount(holder.ticks) &&
		isLine(holder.boot)
	);
}

/**
 * `kept` as a record can hold it, so that what is written is always
 * read back. An ask the reader would refuse is left out, which only
 * says less; so is a settle older than every ask written, which
 * decides none of them, so that a long-lived session's settles don't
 * outgrow a record. Nothing where a settle or a turning down that
 * still decides can't be written: a record without it would say more
 * than the session holds.
 */
function fitting(kept: Kept): Kept | undefined {
	const asks = kept.asks.filter(isKeptAsk).slice(-LIST_MOST);
	const oldest = Math.min(...asks.map((ask) => ask.order));
	const settled = kept.settled.filter(([, at]) => at > oldest);
	return isListOf(settled, isSettled) && isListOf(kept.declined, isLine)
		? { order: kept.order, asks, settled, declined: kept.declined }
		: undefined;
}

/** A record as read: what it holds, its generation and who holds it. */
interface Read {
	readonly kept: Kept;
	readonly gen: number;
	readonly holder: Holder;
}

/**
 * What `text` holds, where it is a record of this machine in the one
 * shape a record has, none of its asks typed later than `now`;
 * nothing where anything in it is otherwise.
 */
function recordIn(
	text: string,
	machine: string,
	now: number,
): Read | undefined {
	let read: unknown;
	try {
		read = JSON.parse(text);
	} catch {
		// No record.
		return undefined;
	}
	if (typeof read !== "object" || read === null) return undefined;
	const record = read as Record<string, unknown>;
	const whole =
		holdsOnly(record, [
			"v",
			"machine",
			"gen",
			"holder",
			"order",
			"asks",
			"settled",
			"declined",
		]) &&
		record.v === 1 &&
		record.machine === machine &&
		isCount(record.gen) &&
		isHolder(record.holder) &&
		isCount(record.order) &&
		isListOf(record.asks, isKeptAsk) &&
		isListOf(record.settled, isSettled) &&
		isListOf(record.declined, isLine);
	if (!whole) return undefined;
	const order = record.order as number;
	const asks = record.asks as KeptAsk[];
	const settled = record.settled as [string, number][];
	// Nothing in it may stand later than the record says it reached.
	if (asks.some((ask) => ask.order > order)) return undefined;
	if (settled.some(([, at]) => at > order)) return undefined;
	// An ask typed later than now would outlast its day: no clock that
	// was right wrote it.
	if (asks.some((ask) => ask.at > now)) return undefined;
	return {
		kept: { order, asks, settled, declined: record.declined as string[] },
		gen: record.gen as number,
		holder: record.holder as Holder,
	};
}

/**
 * `keeping`'s record as it lies now, or nothing where none lies or the
 * one that does can't be read; one that is read and isn't whole is
 * removed.
 */
function lying(keeping: Keeping, now: number): Read | undefined {
	const record = recordOf(keeping);
	let text: string;
	try {
		if (statSync(record).size > RECORD_MOST) throw new Error("too long");
		text = readFileSync(record, "utf8");
	} catch {
		// None lies there, or none that can be read.
		return undefined;
	}
	const read = recordIn(text, thisMachine(), now);
	if (read === undefined) removeKept(keeping);
	return read;
}

/**
 * Whether `keeping`'s record lies in the hold of another process that
 * still runs: that one alone keeps the session's asks.
 */
export function heldElsewhere(keeping: Keeping, now = Date.now()): boolean {
	const read = lying(keeping, now);
	return read !== undefined && runsElsewhere(read.holder, keeping.holder);
}

/**
 * Take back what `keeping`'s session was asked before pi started
 * again: its record, where it is whole, this machine's, in the hold
 * of no other process that still runs, and this process wins the
 * making of its generation's mark. The record is then written one
 * generation on in this process's hold, so whoever reads it next
 * must find this process ended and win a mark of its own.
 *
 * It is `none` where no record lies or the one that does isn't whole,
 * and where its mark was made and it was never written on: its taker
 * ended half-way, or it was laid back, and it is forgotten. It is
 * `lost` where another process holds it or took it meanwhile, or
 * this one can't write here, as a fenced command's pi can't.
 */
export function takeKept(
	keeping: Keeping,
	now = Date.now(),
): Kept | "none" | "lost" {
	sweep(keeping.folder, now);
	const read = lying(keeping, now);
	if (read === undefined) return "none";
	if (runsElsewhere(read.holder, keeping.holder)) return "lost";
	const mark = markOf(keeping, read.gen);
	try {
		closeSync(openSync(mark, "wx", 0o600));
	} catch (error) {
		// This process can't write here: it holds nothing.
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") return "lost";
		// Taken meanwhile, where the record has been written on.
		if (lying(keeping, now)?.gen !== read.gen) return "lost";
		return removeKept(keeping) && removed(mark) ? "none" : "lost";
	}
	keeping.gen = read.gen + 1;
	if (!writeKept(keeping, read.kept)) return "lost";
	removed(markOf(keeping, read.gen - 1));
	return read.kept;
}

/** Remove `file`. Answers whether none lies there now. */
function removed(file: string): boolean {
	try {
		unlinkSync(file);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "ENOENT";
	}
}

/** Remove from `folder` each file that has lain past {@link SWEPT_AFTER_MS}. */
function sweep(folder: string, now: number): void {
	let names: string[];
	try {
		names = readdirSync(folder).slice(0, SWEEP_MOST);
	} catch {
		// No folder yet: nothing to sweep.
		return;
	}
	for (const name of names) {
		const file = join(folder, name);
		try {
			if (now - statSync(file).mtimeMs > SWEPT_AFTER_MS) unlinkSync(file);
		} catch {
			// Gone already, or not this process's to remove.
		}
	}
}
