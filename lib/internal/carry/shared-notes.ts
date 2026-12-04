/**
 * A quest's notes, written beside its record by each machine that keeps
 * some, for the other machines the quest is shared with to read.
 *
 * A quest's facts live in each machine's own memory store. Its record
 * (README, Journey, documents, attachments) crosses with every share
 * to another machine, and its facts stayed behind, so a session started
 * on a shared quest elsewhere woke knowing none of what its sessions at
 * home had kept. A carried session takes its notes in its done file
 * (`notes.ts`), into the store of the machine it arrives on, where they
 * become that machine's own; a share has no done file, so the notes
 * ride the record itself, an attachment for each machine:
 * `attachments/notes-from-<machine>.json`.
 *
 * Each machine writes its own file and no other, so no two machines
 * contend for one, and reads the others' without taking them into its
 * store. Read that way a note stays its writer's: what the writer
 * amends or forgets changes or goes here with the file's next version,
 * and nothing a reader of the file does can bring a forgotten fact back
 * or send one home again.
 *
 * That each machine writes only its own file is a rule this code keeps
 * for itself. A reader can't hold another machine to it: a file is
 * read as the machine's its name says, and what stops one machine
 * writing another's is whatever carries the record. Mycelium's share
 * lands what a worker wrote in the quest's scratch, never its record;
 * between peer machines nothing does yet. So a reader is told a file's
 * notes are what that file says, and they are never taken for this
 * machine's own or for instructions.
 *
 * Nothing but the quest's own facts is written: no project's, no
 * global one, no other quest's. Each fact is judged by the drop rule
 * (`lib/memory/drop-rule.ts`) before the file is written. Where it
 * holds one the file is written with no notes at all, naming the facts
 * held by id, never with that fact left out, since a file missing a
 * fact reads as the quest never having kept it. The hold is kept in
 * this machine's store, not in the file, which only reports it: a fact
 * once held stays held until it is invalidated, whichever session looks
 * next and whatever became of the file, since a value one session's
 * environment knows for a credential is no less one where the next
 * session's doesn't. Every note read from another machine's file is
 * judged by the same rule before it is shown.
 */

import {
	closeSync,
	constants,
	existsSync,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
} from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	ATTACHMENT_LIMITS,
	ATTACHMENTS_FOLDER,
	SHARED_NOTES_ATTACHMENT,
} from "../../core/internal/quest/record.ts";
import { type HeldReason, heldFact } from "../../memory/drop-rule.ts";
import type { HeldEntry } from "../../memory/held-log.ts";
import type { Fact, MemoryStore } from "../../memory/index.ts";
import { isMachineName } from "../machine/machine.ts";
import { atomicWriteFile, withQuestLock } from "../quest/io.ts";
import { isRecord } from "../record.ts";
import { type KnownSecret, knownSecrets } from "../secrets/secrets.ts";
import { type Judged, judgedFirst, lookWith } from "./judged-notes.ts";
import { type CarriedNote, isCarriedNote, noToolListed } from "./notes.ts";

/**
 * The most notes a file may hold. The largest quest held 448 facts on
 * 2 December 2026; a file past this is something else's work.
 */
export const SHARED_NOTES_MOST = 2000;

/**
 * The most characters one note may hold, its text, tags and source
 * together. A fact is a sentence or a few; a note past this would fill
 * a reader's answer with one writer's text.
 */
export const SHARED_NOTE_MOST = 8000;

/** The most tags one note may carry. */
export const SHARED_TAGS_MOST = 64;

/** The most machines' notes read for one quest: those written last. */
export const SHARED_FILES_MOST = 16;

/**
 * The most files named as notes that are opened for one quest, so a
 * folder of planted names costs a reader no more than this many reads.
 */
export const SHARED_NAMES_MOST = 64;

/**
 * The longest a machine's name may be, a host's label: a file's name is
 * its writer's to choose, and it is said in a recall and the quest's
 * log.
 */
export const MACHINE_NAME_MOST = 63;

/** How often a write starts over when another session wrote meanwhile. */
const WRITE_TRIES = 3;

/** How many unread files a reading names before it counts the rest. */
const DROPPED_NAMED = 8;

/**
 * How far ahead of this machine's clock a file's time may be before it
 * is no time: the newest files are the ones read, so a file may not
 * claim to be written tomorrow.
 */
const AHEAD_MOST_MS = 5 * 60_000;

/**
 * The one shape a file's time may have, as `toISOString` writes it. The
 * time is said in a recall and the quest's log, so a file may put
 * nothing there but a time.
 */
const WRITTEN_AT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/;

/** How a file is opened to be read: no link followed, no pipe waited on. */
const READ_AS_FILE =
	constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** A machine's notes for a quest, as its file holds them. */
export interface SharedNotes {
	readonly quest: string;
	/** The machine that wrote the file, and keeps these notes. */
	readonly machine: string;
	/** When the file last changed, as an ISO time. */
	readonly written: string;
	readonly notes: readonly CarriedNote[];
	/**
	 * The facts, by id in their machine's store, that its drop rule
	 * holds: while there are any, the file holds no notes.
	 */
	readonly held: readonly number[];
	/**
	 * Set where the machine keeps notes that are more than a file may
	 * hold, so the file holds none rather than an older list.
	 */
	readonly withheld?: "too-much";
}

/** What came of writing a machine's notes beside a quest's record. */
export type Shared =
	/** The file holds this many notes now. */
	| { readonly kind: "written"; readonly notes: number }
	/** The file already said just this. */
	| { readonly kind: "unchanged" }
	/**
	 * The drop rule holds facts, so the file holds no notes. `reasons`
	 * names why this look held some; a fact held by an earlier look
	 * alone adds none.
	 */
	| {
			readonly kind: "held";
			readonly facts: readonly number[];
			readonly reasons: readonly string[];
	  }
	/**
	 * The notes are more than a file may hold, so the file says only
	 * that, with no notes.
	 */
	| { readonly kind: "too-much"; readonly why: string }
	/**
	 * Other sessions of the quest wrote the file each time this one
	 * looked, so it may not hold what this session keeps.
	 */
	| { readonly kind: "behind" }
	/** The quest keeps nothing here, and no file says otherwise. */
	| { readonly kind: "nothing" }
	/** The quest has no record on this machine to write beside. */
	| { readonly kind: "no-record" }
	/**
	 * The file can't be written. `readOnly` says the record itself may
	 * only be read here, as on a machine given the quest to read.
	 */
	| {
			readonly kind: "unwritable";
			readonly why: string;
			readonly readOnly: boolean;
	  };

/** One machine's notes as a reader takes them. */
export interface MachineNotes extends SharedNotes {
	/** How many of its notes this machine's drop rule held back. */
	readonly heldHere: number;
}

/** What the other machines keep for a quest, as their files say. */
export interface SharedView {
	/**
	 * Each machine's notes this one's store doesn't hold, the machine
	 * whose file was written last first.
	 */
	readonly from: readonly MachineNotes[];
	/** Files dropped whole, by name, and why: the first few of them. */
	readonly dropped: readonly { readonly name: string; readonly why: string }[];
	/** What else was not read, each a sentence without its period. */
	readonly more: readonly string[];
	/**
	 * Each note the drop rule held back, for the held log: never its
	 * text. They follow `from`'s order, each machine's `heldHere` of
	 * them together, so a reader can tell whose file each came from.
	 */
	readonly holds: readonly HeldEntry[];
}

/** The attachment `machine`'s notes are kept in. */
export function sharedNotesName(machine: string): string {
	return `notes-from-${machine}.json`;
}

/** Where `machine`'s notes are kept, in the record at `questDir`. */
export function sharedNotesPath(questDir: string, machine: string): string {
	return join(questDir, ATTACHMENTS_FOLDER, sharedNotesName(machine));
}

/** Whether `name` can name a machine's file: a host's label or labels. */
function namesAFile(name: string): boolean {
	return isMachineName(name) && name.length <= MACHINE_NAME_MOST;
}

/** What the file at a path turned out to be. */
type Read =
	| {
			readonly kind: "notes";
			readonly notes: SharedNotes;
			/** The file as it read, to tell a later change by. */
			readonly text: string;
	  }
	| { readonly kind: "none" }
	| {
			readonly kind: "unreadable";
			readonly why: string;
			/** What was read, where it was text that held no notes. */
			readonly text?: string;
	  };

/**
 * The notes at `path`, read as data. Only a regular file is read, never
 * a link or anything else that sits there, and never past what an
 * attachment may be. A file that isn't the shape written here, or that
 * names another quest than `quest` or another machine than `machine`,
 * is unreadable as a whole, never read in part.
 */
async function readShared(
	path: string,
	quest: string,
	machine: string,
	now: Date,
): Promise<Read> {
	let file: { text: string } | { why: string };
	try {
		file = await regularFileText(path);
	} catch (error) {
		if (isMissing(error)) return { kind: "none" };
		return { kind: "unreadable", why: whyUnopened(error) };
	}
	if ("why" in file) return { kind: "unreadable", why: file.why };
	const notes = sharedNotesIn(file.text, quest, machine, now);
	return typeof notes === "string"
		? { kind: "unreadable", why: notes, text: file.text }
		: { kind: "notes", notes, text: file.text };
}

/**
 * The text of the regular file at `path`, or why what is there isn't
 * read: opened without following a link and without waiting on a pipe,
 * and judged by what was opened rather than by its name.
 */
async function regularFileText(
	path: string,
): Promise<{ text: string } | { why: string }> {
	const file = await open(path, READ_AS_FILE);
	try {
		const stats = await file.stat();
		if (!stats.isFile()) return { why: "it isn't a regular file" };
		if (stats.size > ATTACHMENT_LIMITS.textBytes) {
			return {
				why: `it is ${stats.size} bytes, past the ${ATTACHMENT_LIMITS.textBytes} an attachment may be`,
			};
		}
		return { text: await file.readFile("utf8") };
	} finally {
		await file.close();
	}
}

/** Why a file wasn't opened, in words. */
function whyUnopened(error: unknown): string {
	// What opening a link without following it answers.
	if (codeOf(error) === "ELOOP") return "it is a link, not a file";
	return `it can't be read (${codeOf(error)})`;
}

/** How many characters a note holds, its text, tags and source together. */
function noteSize(note: CarriedNote): number {
	return (
		note.text.length +
		note.tags.reduce((sum, tag) => sum + tag.length, 0) +
		(note.source?.length ?? 0)
	);
}

/**
 * The notes `text` holds for `quest` as `machine`'s, or why it holds
 * none, read at `now`.
 */
function sharedNotesIn(
	text: string,
	quest: string,
	machine: string,
	now: Date,
): SharedNotes | string {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		// Not JSON at all: nothing in it is read.
		return "it isn't JSON";
	}
	if (!isRecord(parsed)) return "it isn't an object";
	if (parsed.quest !== quest) return "it names another quest, or none";
	if (parsed.machine !== machine) {
		return "it names another machine than its name does, or none";
	}
	const { written, notes, held, withheld } = parsed;
	if (
		typeof written !== "string" ||
		!WRITTEN_AT.test(written) ||
		Number.isNaN(Date.parse(written))
	) {
		return "it doesn't say when";
	}
	if (Date.parse(written) > now.getTime() + AHEAD_MOST_MS) {
		return "it says a time yet to come";
	}
	if (!Array.isArray(notes)) return "it holds no list of notes";
	if (notes.length > SHARED_NOTES_MOST) {
		return `it holds ${notes.length} notes, past the ${SHARED_NOTES_MOST} a file may`;
	}
	if (!notes.every(isCarriedNote)) return "one of its notes isn't a note";
	if (notes.some((note) => noteSize(note) > SHARED_NOTE_MOST)) {
		return `one of its notes is past the ${SHARED_NOTE_MOST} characters a note may be`;
	}
	if (notes.some((note) => note.tags.length > SHARED_TAGS_MOST)) {
		return `one of its notes carries more than the ${SHARED_TAGS_MOST} tags a note may`;
	}
	if (
		!Array.isArray(held) ||
		held.length > SHARED_NOTES_MOST ||
		!held.every(isFactId)
	) {
		return "it doesn't say which facts are held";
	}
	if (withheld !== undefined && withheld !== "too-much") {
		return "it doesn't say why its notes are withheld";
	}
	if ((held.length > 0 || withheld !== undefined) && notes.length > 0) {
		return "it holds notes it says are held back";
	}
	return {
		quest,
		machine,
		written,
		notes: notes.map(noteOnly),
		held,
		...(withheld === undefined ? {} : { withheld }),
	};
}

/** A note's text, tags and source alone, whatever else sat beside them. */
function noteOnly(note: CarriedNote): Omit<CarriedNote, "origin"> {
	return {
		text: note.text,
		tags: [...note.tags],
		...(note.source === undefined ? {} : { source: note.source }),
	};
}

function isFactId(value: unknown): value is number {
	return Number.isSafeInteger(value);
}

/** What a look decided the file should say, and what to answer for it. */
interface Composed {
	readonly notes: readonly CarriedNote[];
	readonly withheld?: "too-much";
	readonly outcome: Shared;
}

/**
 * What `facts` come to as a file, given the ids the drop rule holds:
 * no notes where any is held or they are more than a file may hold,
 * else a note for each fact that says something.
 */
function composed(
	facts: readonly Fact[],
	held: readonly number[],
	reasons: readonly string[],
): Composed {
	if (held.length > 0) {
		return { notes: [], outcome: { kind: "held", facts: held, reasons } };
	}
	// A fact amended to nothing says nothing, and one blank note would
	// make the whole file no notes to its readers.
	const notes = facts.filter((fact) => fact.text.trim() !== "").map(noteOnly);
	const long = facts.find((fact) => noteSize(fact) > SHARED_NOTE_MOST);
	const tagged = facts.find((fact) => fact.tags.length > SHARED_TAGS_MOST);
	let why: string | undefined;
	if (long !== undefined) {
		why = `fact #${long.id} is ${noteSize(long)} characters with its tags and source, past the ${SHARED_NOTE_MOST} a note may be`;
	} else if (tagged !== undefined) {
		why = `fact #${tagged.id} carries ${tagged.tags.length} tags, past the ${SHARED_TAGS_MOST} a note may`;
	} else if (notes.length > SHARED_NOTES_MOST) {
		why = `the quest keeps ${notes.length} facts, past the ${SHARED_NOTES_MOST} a file may hold`;
	}
	return why === undefined
		? { notes, outcome: { kind: "written", notes: notes.length } }
		: tooMuch(why);
}

/** A file that says only that its machine's notes are too much for it. */
function tooMuch(why: string): Composed {
	return {
		notes: [],
		withheld: "too-much",
		outcome: { kind: "too-much", why },
	};
}

/**
 * Writes `quest`'s facts in `store` beside its record at `questDir`, as
 * `machine`'s notes for the other machines the quest is shared with,
 * where they differ from what its file says. A fact the drop rule
 * holds, by its words or as one of `known`'s values (the environment's
 * unless given), or that `store` has marked held before, leaves the
 * file with no notes, naming every such fact; each fact newly held is
 * marked in `store` and told to `held`. Notes that are more than a file
 * may hold leave it saying only that. A file of this machine's name
 * that can't be read as its notes is written over: no other machine
 * writes it.
 */
export async function shareNotes(opts: {
	readonly store: MemoryStore;
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string;
	readonly now?: () => Date;
	readonly known?: readonly KnownSecret[];
	readonly held?: (entry: HeldEntry) => void;
}): Promise<Shared> {
	const { store, quest, questDir, machine } = opts;
	if (!existsSync(join(questDir, "README.md"))) return { kind: "no-record" };
	if (!namesAFile(machine)) {
		return {
			kind: "unwritable",
			why: `this machine's name, ${JSON.stringify(machine.slice(0, MACHINE_NAME_MOST))}, names no file`,
			readOnly: false,
		};
	}
	const scope = { kind: "quest", id: quest } as const;
	const path = sharedNotesPath(questDir, machine);
	const known = opts.known ?? knownSecrets();
	for (let tried = 0; tried < WRITE_TRIES; tried++) {
		const now = opts.now?.() ?? new Date();
		const there = await readShared(path, quest, machine, now);
		const facts = await store.active(scope);
		if (facts.length === 0 && there.kind === "none") return { kind: "nothing" };

		const found = new Map<number, HeldReason>();
		for (const fact of facts) {
			const why = heldFact(fact, noToolListed, known);
			if (why !== undefined) found.set(fact.id, why.reason);
		}
		const marked = await store.hold(
			[...found].map(([id, reason]) => ({ id, reason })),
		);
		for (const id of marked) {
			const reason = found.get(id);
			if (reason !== undefined) {
				opts.held?.({ quest, way: "leaving", reason, fact: id });
			}
		}
		const held = await store.held(scope);
		let made = composed(facts, held, [...new Set(found.values())]);
		if (
			there.kind === "notes" &&
			sameNotes(there.notes.notes, made.notes) &&
			sameIds(there.notes.held, held) &&
			there.notes.withheld === made.withheld
		) {
			return made.outcome.kind === "written"
				? { kind: "unchanged" }
				: made.outcome;
		}
		let text = fileText(quest, machine, now, made, held);
		const bytes = Buffer.byteLength(text);
		if (bytes > ATTACHMENT_LIMITS.textBytes) {
			made = tooMuch(
				`they come to ${bytes} bytes, past the ${ATTACHMENT_LIMITS.textBytes} an attachment may be`,
			);
			text = fileText(quest, machine, now, made, held);
		}
		const back = sharedNotesIn(text, quest, machine, now);
		if (typeof back === "string") {
			return {
				kind: "unwritable",
				why: `what would be written doesn't read back as notes: ${back}`,
				readOnly: false,
			};
		}
		let wrote: boolean;
		try {
			wrote = writeUnlessChanged(questDir, path, textSeen(there), text);
		} catch (error) {
			return {
				kind: "unwritable",
				why: whyUnwritten(error),
				readOnly: READ_ONLY.has(codeOf(error)),
			};
		}
		// Another session of the quest wrote meanwhile, or changed a fact
		// between this look and its write: look again rather than leave
		// a list the store no longer agrees with.
		if (wrote && sameFacts(facts, await store.active(scope))) {
			return made.outcome;
		}
	}
	return { kind: "behind" };
}

/** The file's text for what a look composed. */
function fileText(
	quest: string,
	machine: string,
	now: Date,
	made: Composed,
	held: readonly number[],
): string {
	const file: SharedNotes = {
		quest,
		machine,
		written: now.toISOString(),
		notes: made.notes,
		held,
		...(made.withheld === undefined ? {} : { withheld: made.withheld }),
	};
	return `${JSON.stringify(file, null, "\t")}\n`;
}

/** The error codes a record that may only be read answers a write with. */
const READ_ONLY = new Set(["EACCES", "EPERM", "EROFS"]);

/** The longest a failure's own words are said at. */
const WHY_MOST = 300;

/**
 * Why a write failed, in words: its error code where it has one, else
 * what the failure itself said, since the quest's lock and the staging
 * folder refuse in sentences that say what to do.
 */
function whyUnwritten(error: unknown): string {
	const code = codeOf(error);
	if (code !== "unknown") return `the record can't be written (${code})`;
	const said = error instanceof Error ? error.message : String(error);
	const line = said.trim().replace(/\s+/g, " ").replace(/\.$/, "");
	return line === ""
		? "the record can't be written"
		: `the record can't be written: ${line.slice(0, WHY_MOST)}`;
}

/**
 * The text a look read at the file's path, to tell a change since by:
 * undefined where it read none, the path empty or holding something
 * that is no file to read.
 */
function textSeen(there: Read): string | undefined {
	return there.kind === "none" ? undefined : there.text;
}

/**
 * Writes `text` to `path` under the quest's lock, unless what is there
 * is no longer what the look `seen` read, answering whether it wrote.
 * The folder it writes in must be a folder of the record's own, never a
 * link to one elsewhere.
 */
function writeUnlessChanged(
	questDir: string,
	path: string,
	seen: string | undefined,
	text: string,
): boolean {
	return withQuestLock(questDir, () => {
		const folder = dirname(path);
		const stats = lstatSync(folder, { throwIfNoEntry: false });
		if (stats === undefined) {
			mkdirSync(folder);
		} else if (!stats.isDirectory()) {
			throw new Error(
				`${ATTACHMENTS_FOLDER} beside the record is a link or no folder, so nothing is written through it`,
			);
		}
		if (textNow(path) !== seen) return false;
		atomicWriteFile(path, text);
		return true;
	});
}

/**
 * What the regular file at `path` holds now, or undefined where there is
 * none to read: gone, a link, a pipe or anything else, which is opened
 * as `regularFileText` opens it, so a pipe planted there can't hold the
 * quest's lock waiting for a writer.
 */
function textNow(path: string): string | undefined {
	let file: number;
	try {
		file = openSync(path, READ_AS_FILE);
	} catch {
		// Gone, or a link: there is no text to compare.
		return undefined;
	}
	try {
		const stats = fstatSync(file);
		if (!stats.isFile() || stats.size > ATTACHMENT_LIMITS.textBytes) {
			return undefined;
		}
		return readFileSync(file, "utf8");
	} catch {
		// Unreadable: there is no text to compare.
		return undefined;
	} finally {
		closeSync(file);
	}
}

/**
 * What the other machines than `machine` keep for `quest`, read from
 * beside its record at `questDir`: the notes of the machines whose
 * files were written last, less every note whose text `store` holds
 * already and every note the drop rule holds, by its words or as one of
 * `known`'s values (the environment's unless given). Nothing is added
 * to `store`. A file that can't be read as its machine's notes for the
 * quest is dropped whole.
 *
 * A note `judged` holds is not judged again, and one the look has no
 * time left for is left out and counted in what was not read. The
 * machines whose notes took least to judge on the last look are judged
 * first, so one that writes its file anew before each look doesn't
 * keep the others' notes unread (judged-notes.ts).
 */
export async function readSharedNotes(opts: {
	readonly store: MemoryStore;
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string;
	readonly now?: () => Date;
	readonly known?: readonly KnownSecret[];
	readonly judged?: Judged;
	readonly elapsed?: () => number;
}): Promise<SharedView> {
	const { store, quest, questDir, machine } = opts;
	const folder = join(questDir, ATTACHMENTS_FOLDER);
	const unread = (why: string): SharedView => ({
		from: [],
		dropped: [{ name: ATTACHMENTS_FOLDER, why }],
		more: [],
		holds: [],
	});
	let names: string[];
	try {
		// The folder itself may be a link planted for a reader to follow.
		if (!(await lstat(folder)).isDirectory()) {
			return unread("it is a link or no folder");
		}
		names = await readdir(folder);
	} catch (error) {
		if (isMissing(error)) return { from: [], dropped: [], more: [], holds: [] };
		return unread(whyUnopened(error));
	}
	const theirs: { name: string; writer: string }[] = [];
	for (const name of names.sort()) {
		const writer = writerOf(name);
		if (writer !== undefined && writer !== machine) {
			theirs.push({ name, writer });
		}
	}
	const now = opts.now?.() ?? new Date();
	const read: SharedNotes[] = [];
	const dropped: { name: string; why: string }[] = [];
	for (const { name, writer } of theirs.slice(0, SHARED_NAMES_MOST)) {
		const there = await readShared(join(folder, name), quest, writer, now);
		if (there.kind === "notes") read.push(there.notes);
		if (there.kind === "unreadable") dropped.push({ name, why: there.why });
	}
	// The machines written last are the ones still at work on the quest;
	// a name is the writer's to choose, so it only breaks a tie.
	read.sort(
		(one, other) =>
			Date.parse(other.written) - Date.parse(one.written) ||
			one.machine.localeCompare(other.machine),
	);
	const more: string[] = [];
	if (dropped.length > DROPPED_NAMED) {
		more.push(
			`${dropped.length - DROPPED_NAMED} more files named as notes were not read either`,
		);
	}
	if (read.length > SHARED_FILES_MOST) {
		more.push(
			`${read.length - SHARED_FILES_MOST} more machines' notes were not read: only the ${SHARED_FILES_MOST} written last are`,
		);
	}
	if (theirs.length > SHARED_NAMES_MOST) {
		more.push(
			`${theirs.length - SHARED_NAMES_MOST} more files named as notes were not opened: no more than ${SHARED_NAMES_MOST} are`,
		);
	}
	const facts = await store.active({ kind: "quest", id: quest });
	const kept = new Set(facts.map((fact) => fact.text));
	const known = opts.known ?? knownSecrets();
	const heldOf = new Map<SharedNotes, HeldEntry[]>();
	const look = lookWith(known, opts.judged, opts.elapsed);
	const files = read.slice(0, SHARED_FILES_MOST);
	const judgedOf = new Map<SharedNotes, MachineNotes>();
	for (const notes of judgedFirst(files, opts.judged)) {
		const shown: CarriedNote[] = [];
		const holds: HeldEntry[] = [];
		for (const note of notes.notes) {
			if (kept.has(note.text)) continue;
			const why = look.judge(noteOnly(note), notes.machine);
			if (why === undefined) continue;
			if (why === null) {
				shown.push(note);
				continue;
			}
			holds.push({ quest, way: "arriving", reason: why });
		}
		heldOf.set(notes, holds);
		judgedOf.set(notes, { ...notes, notes: shown, heldHere: holds.length });
	}
	// Shown as they were read, the machines written last first.
	const from = files.flatMap((notes) => judgedOf.get(notes) ?? []);
	const holds = files.flatMap((notes) => heldOf.get(notes) ?? []);
	more.push(...look.end());
	return { from, dropped: dropped.slice(0, DROPPED_NAMED), more, holds };
}

/** The machine an attachment's name says wrote it, if it is a notes file. */
function writerOf(name: string): string | undefined {
	if (!SHARED_NOTES_ATTACHMENT.test(`${ATTACHMENTS_FOLDER}/${name}`)) {
		return undefined;
	}
	const writer = name.slice("notes-from-".length, -".json".length);
	return namesAFile(writer) ? writer : undefined;
}

/** Whether two lists hold the same notes in the same order. */
function sameNotes(
	one: readonly CarriedNote[],
	other: readonly CarriedNote[],
): boolean {
	if (one.length !== other.length) return false;
	return one.every((note, at) => {
		const beside = other[at];
		return (
			beside !== undefined &&
			note.text === beside.text &&
			note.source === beside.source &&
			note.tags.length === beside.tags.length &&
			note.tags.every((tag, index) => tag === beside.tags[index])
		);
	});
}

/** Whether two looks at the store saw the same facts saying the same. */
function sameFacts(one: readonly Fact[], other: readonly Fact[]): boolean {
	return (
		sameIds(
			one.map((fact) => fact.id),
			other.map((fact) => fact.id),
		) && sameNotes(one, other)
	);
}

function sameIds(one: readonly number[], other: readonly number[]): boolean {
	return one.length === other.length && one.every((id, at) => id === other[at]);
}

function isMissing(error: unknown): boolean {
	return codeOf(error) === "ENOENT" || codeOf(error) === "ENOTDIR";
}

/** A failure's error code, or `unknown` where it has none. */
function codeOf(error: unknown): string {
	if (!(error instanceof Error) || !("code" in error)) return "unknown";
	return typeof error.code === "string" ? error.code : "unknown";
}
