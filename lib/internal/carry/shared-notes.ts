/**
 * A quest's notes, written beside its record by each machine that keeps
 * some, for the other machines the quest is shared with to read.
 *
 * A quest's facts live in each machine's own memory store. Its record
 * (README, Journey, documents, attachments) crosses with every share
 * to another machine, and its facts stayed behind, so a session started
 * on a shared quest elsewhere woke knowing none of what its sessions at
 * home had kept. A carried session takes its notes in its done file
 * (`notes.ts`); a share has no done file, so the notes ride the record
 * itself, an attachment for each machine:
 * `attachments/notes-from-<machine>.json`.
 *
 * Each machine writes its own file and no other, so no two machines
 * contend for one, and reads the others' without taking them into its
 * store. Read that way a note stays its writer's: what the writer
 * amends or forgets changes or goes here with the file's next version,
 * and nothing a reader does can bring a forgotten fact back or send
 * one home again.
 *
 * Nothing but the quest's own facts is written: no project's, no
 * global one, no other quest's. Each fact is read for a credential
 * before the file is written. Where one holds one the file is written
 * with no notes at all, naming the facts held by id, never with that
 * fact left out, since a file missing a fact reads as the quest never
 * having kept it. A fact once held stays held until it is invalidated,
 * whichever session looks next: a value one session's environment knows
 * for a credential is no less one where the next session's doesn't.
 */

import {
	closeSync,
	constants,
	existsSync,
	fstatSync,
	mkdirSync,
	openSync,
	readFileSync,
} from "node:fs";
import { open, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	ATTACHMENT_LIMITS,
	ATTACHMENTS_FOLDER,
	SHARED_NOTES_ATTACHMENT,
} from "../../core/internal/quest/record.ts";
import type { MemoryStore } from "../../memory/index.ts";
import { isMachineName } from "../machine/machine.ts";
import { atomicWriteFile, withQuestLock } from "../quest/io.ts";
import { isRecord } from "../record.ts";
import {
	type KnownSecret,
	knownSecrets,
	scrubSecrets,
} from "../secrets/secrets.ts";
import { type CarriedNote, isCarriedNote } from "./notes.ts";

/**
 * The most notes a file may hold. The largest quest held 448 facts on
 * 2 December 2026; a file past this is something else's work.
 */
export const SHARED_NOTES_MOST = 2000;

/**
 * The most characters one note may hold. A fact is a sentence or a few;
 * a note past this would fill a reader's prompt with one writer's text.
 */
export const SHARED_NOTE_MOST = 8000;

/** The most machines' files read for one quest. */
export const SHARED_FILES_MOST = 16;

/** How often a write starts over when another session wrote meanwhile. */
const WRITE_TRIES = 3;

/**
 * The one shape a file's time may have, as `toISOString` writes it. The
 * time is said in a reader's resident prompt and the quest's log, so a
 * file may put nothing there but a time.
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
	 * The facts, by id in their machine's store, that read as holding a
	 * credential: while there are any, the file holds no notes.
	 */
	readonly held: readonly number[];
}

/** What came of writing a machine's notes beside a quest's record. */
export type Shared =
	/** The file holds this many notes now. */
	| { readonly kind: "written"; readonly notes: number }
	/** The file already said just this. */
	| { readonly kind: "unchanged" }
	/**
	 * Facts read as holding a credential, so the file holds no notes.
	 * `kinds` names what this look found; a fact held by an earlier look
	 * alone adds none.
	 */
	| {
			readonly kind: "held";
			readonly facts: readonly number[];
			readonly kinds: readonly string[];
	  }
	/** The notes are more than a file may hold, so it was left as it is. */
	| { readonly kind: "too-much"; readonly why: string }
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

/** What the other machines keep for a quest, as their files say. */
export interface SharedView {
	/** Each machine's notes this one's store doesn't hold, by machine. */
	readonly from: readonly SharedNotes[];
	/** Each file dropped whole, by name, and why. */
	readonly dropped: readonly { readonly name: string; readonly why: string }[];
}

/** The attachment `machine`'s notes are kept in. */
export function sharedNotesName(machine: string): string {
	return `notes-from-${machine}.json`;
}

/** Where `machine`'s notes are kept, in the record at `questDir`. */
export function sharedNotesPath(questDir: string, machine: string): string {
	return join(questDir, ATTACHMENTS_FOLDER, sharedNotesName(machine));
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
	| { readonly kind: "unreadable"; readonly why: string };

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
): Promise<Read> {
	let file: { text: string } | { why: string };
	try {
		file = await regularFileText(path);
	} catch (error) {
		if (isMissing(error)) return { kind: "none" };
		return { kind: "unreadable", why: whyUnopened(error) };
	}
	if ("why" in file) return { kind: "unreadable", why: file.why };
	const notes = sharedNotesIn(file.text, quest, machine);
	return typeof notes === "string"
		? { kind: "unreadable", why: notes }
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

/**
 * The notes `text` holds for `quest` as `machine`'s, or why it holds
 * none.
 */
function sharedNotesIn(
	text: string,
	quest: string,
	machine: string,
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
	const { written, notes, held } = parsed;
	if (
		typeof written !== "string" ||
		!WRITTEN_AT.test(written) ||
		Number.isNaN(Date.parse(written))
	) {
		return "it doesn't say when";
	}
	if (!Array.isArray(notes)) return "it holds no list of notes";
	if (notes.length > SHARED_NOTES_MOST) {
		return `it holds ${notes.length} notes, past the ${SHARED_NOTES_MOST} a file may`;
	}
	if (!notes.every(isCarriedNote)) return "one of its notes isn't a note";
	if (notes.some((note) => note.text.length > SHARED_NOTE_MOST)) {
		return `one of its notes is past the ${SHARED_NOTE_MOST} characters a note may be`;
	}
	if (!Array.isArray(held) || !held.every(isFactId)) {
		return "it doesn't say which facts are held";
	}
	return { quest, machine, written, notes, held };
}

function isFactId(value: unknown): value is number {
	return Number.isSafeInteger(value);
}

/**
 * Writes `quest`'s facts in `store` beside its record at `questDir`, as
 * `machine`'s notes for the other machines the quest is shared with,
 * where they differ from what its file says. A fact that reads as
 * holding a credential, by its shape or as one of `known`'s values (the
 * environment's unless given), or that the file already names as held,
 * leaves the file with no notes, naming every such fact. A file of this
 * machine's name that can't be read as its notes is written over: no
 * other machine writes it.
 */
export async function shareNotes(opts: {
	readonly store: MemoryStore;
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string;
	readonly now?: () => Date;
	readonly known?: readonly KnownSecret[];
}): Promise<Shared> {
	const { store, quest, questDir, machine } = opts;
	if (!existsSync(join(questDir, "README.md"))) return { kind: "no-record" };
	if (!isMachineName(machine)) {
		return {
			kind: "unwritable",
			why: `this machine's name, ${JSON.stringify(machine)}, names no file`,
			readOnly: false,
		};
	}
	const path = sharedNotesPath(questDir, machine);
	for (let tried = 0; tried < WRITE_TRIES; tried++) {
		const there = await readShared(path, quest, machine);
		const facts = await store.active({ kind: "quest", id: quest });
		if (facts.length === 0 && there.kind === "none") return { kind: "nothing" };

		const known = opts.known ?? knownSecrets();
		const before = new Set(there.kind === "notes" ? there.notes.held : []);
		const held: number[] = [];
		const kinds = new Set<string>();
		for (const fact of facts) {
			const said = [fact.text, ...fact.tags, fact.source ?? ""].join("\n");
			const found = scrubSecrets(said, known).kinds;
			if (found.length === 0 && !before.has(fact.id)) continue;
			held.push(fact.id);
			for (const kind of found) kinds.add(kind);
		}
		const notes: CarriedNote[] =
			held.length > 0
				? []
				: facts.map((fact) => ({
						text: fact.text,
						tags: [...fact.tags],
						...(fact.source === undefined ? {} : { source: fact.source }),
					}));
		const outcome: Shared =
			held.length > 0
				? { kind: "held", facts: held, kinds: [...kinds] }
				: { kind: "written", notes: notes.length };
		if (
			there.kind === "notes" &&
			sameNotes(there.notes.notes, notes) &&
			sameIds(there.notes.held, held)
		) {
			return outcome.kind === "held" ? outcome : { kind: "unchanged" };
		}
		const long = facts.find((fact) => fact.text.length > SHARED_NOTE_MOST);
		if (held.length === 0 && long !== undefined) {
			return {
				kind: "too-much",
				why: `fact #${long.id} is ${long.text.length} characters, past the ${SHARED_NOTE_MOST} a note may be`,
			};
		}
		if (notes.length > SHARED_NOTES_MOST) {
			return {
				kind: "too-much",
				why: `the quest keeps ${notes.length} facts, past the ${SHARED_NOTES_MOST} a file may hold`,
			};
		}
		const file: SharedNotes = {
			quest,
			machine,
			written: (opts.now?.() ?? new Date()).toISOString(),
			notes,
			held,
		};
		const text = `${JSON.stringify(file, null, "\t")}\n`;
		const bytes = Buffer.byteLength(text);
		if (bytes > ATTACHMENT_LIMITS.textBytes) {
			return {
				kind: "too-much",
				why: `they come to ${bytes} bytes, past the ${ATTACHMENT_LIMITS.textBytes} an attachment may be`,
			};
		}
		let wrote: boolean;
		try {
			wrote = writeUnlessChanged(questDir, path, seenAs(there), text);
		} catch (error) {
			return {
				kind: "unwritable",
				why: `the record can't be written (${codeOf(error)})`,
				readOnly: READ_ONLY.has(codeOf(error)),
			};
		}
		if (wrote) return outcome;
		// Another session of the quest wrote meanwhile, from facts this
		// look may not have seen: look again rather than write over it.
	}
	return { kind: "unchanged" };
}

/** The error codes a record that may only be read answers a write with. */
const READ_ONLY = new Set(["EACCES", "EPERM", "EROFS"]);

/**
 * What a look saw at the file's path, to tell a change since by: its
 * text, that there was none, or something unreadable, which any write
 * may replace.
 */
type Seen =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "none" }
	| { readonly kind: "unreadable" };

function seenAs(there: Read): Seen {
	return there.kind === "notes"
		? { kind: "text", text: there.text }
		: { kind: there.kind };
}

/**
 * Writes `text` to `path` under the quest's lock, unless what is there
 * is no longer what `seen` saw, answering whether it wrote.
 */
function writeUnlessChanged(
	questDir: string,
	path: string,
	seen: Seen,
	text: string,
): boolean {
	return withQuestLock(questDir, () => {
		const now = textNow(path);
		if (seen.kind === "text" && now !== seen.text) return false;
		if (seen.kind === "none" && now !== undefined) return false;
		mkdirSync(dirname(path), { recursive: true });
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
 * beside its record at `questDir`, less every note whose text `store`
 * holds already. `machine` undefined reads every machine's. Nothing is
 * added to `store`. A file that can't be read as its machine's notes
 * for the quest is dropped whole.
 */
export async function readSharedNotes(opts: {
	readonly store: MemoryStore;
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string | undefined;
}): Promise<SharedView> {
	const { store, quest, questDir, machine } = opts;
	const folder = join(questDir, ATTACHMENTS_FOLDER);
	let names: string[];
	try {
		names = await readdir(folder);
	} catch (error) {
		if (isMissing(error)) return { from: [], dropped: [] };
		return {
			from: [],
			dropped: [{ name: ATTACHMENTS_FOLDER, why: whyUnopened(error) }],
		};
	}
	const theirs: { name: string; writer: string }[] = [];
	for (const name of names.sort()) {
		const writer = writerOf(name);
		if (writer !== undefined && writer !== machine) {
			theirs.push({ name, writer });
		}
	}
	const from: SharedNotes[] = [];
	const dropped: { name: string; why: string }[] = [];
	const facts = await store.active({ kind: "quest", id: quest });
	const known = new Set(facts.map((fact) => fact.text));
	for (const [at, { name, writer }] of theirs.entries()) {
		if (at >= SHARED_FILES_MOST) {
			dropped.push({
				name,
				why: `the record holds more than ${SHARED_FILES_MOST} machines' notes`,
			});
			continue;
		}
		const there = await readShared(join(folder, name), quest, writer);
		if (there.kind === "none") continue;
		if (there.kind === "unreadable") {
			dropped.push({ name, why: there.why });
			continue;
		}
		from.push({
			...there.notes,
			notes: there.notes.notes.filter((note) => !known.has(note.text)),
		});
	}
	return { from, dropped };
}

/** The machine an attachment's name says wrote it, if it is a notes file. */
function writerOf(name: string): string | undefined {
	if (!SHARED_NOTES_ATTACHMENT.test(`${ATTACHMENTS_FOLDER}/${name}`)) {
		return undefined;
	}
	const writer = name.slice("notes-from-".length, -".json".length);
	return isMachineName(writer) ? writer : undefined;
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
