/**
 * A quest's notes, written beside its record for the machines the quest
 * is shared with.
 *
 * A quest's facts live in each machine's own memory store. Its record
 * (README, Journey, documents, attachments) crosses with every share
 * to another machine, and its facts stayed behind, so a session started
 * on a shared quest elsewhere woke knowing none of what its sessions at
 * home had kept. A carried session takes its notes in its done file
 * (`notes.ts`); a share has no done file, so the notes ride the record
 * itself, as one attachment: `attachments/notes-for-rooms.json`.
 *
 * The file names the machine that wrote it, and that decides who does
 * what with it. A machine writes the file where there is none or where
 * the file is its own, and takes the notes where the file is another
 * machine's. So the quest's home never takes back what it wrote, which
 * would bring a fact it has since forgotten back from its own older
 * file, and a machine the quest was shared with never writes over the
 * home's. A quest whose home moves keeps its former home's file until
 * that file is removed.
 *
 * Nothing but the quest's own facts is written: no project's, no
 * global one, no other quest's. Each fact is read for a credential
 * before the file is written, and where one holds one the whole file
 * is held as it was, never written with that fact left out, since a
 * file missing a fact reads as the quest never having kept it. Notes
 * go one way: nothing a machine takes is sent back by this.
 */

import { existsSync, mkdirSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	ATTACHMENT_LIMITS,
	ATTACHMENTS_FOLDER,
} from "../../core/internal/quest/record.ts";
import type { MemoryStore } from "../../memory/index.ts";
import { isMachineName } from "../machine/machine.ts";
import { atomicWriteFile } from "../quest/io.ts";
import {
	type KnownSecret,
	knownSecrets,
	scrubSecrets,
} from "../secrets/secrets.ts";
import { type CarriedNote, isCarriedNote, takeNotes } from "./notes.ts";

/** The attachment a quest's shared notes are kept in. */
export const SHARED_NOTES_NAME = "notes-for-rooms.json";

/**
 * The most notes a file may hold. The largest quest held 448 facts on
 * 2 December 2026; a file past this is something else's work.
 */
export const SHARED_NOTES_MOST = 2000;

/** A quest's notes as the file holds them. */
export interface SharedNotes {
	readonly quest: string;
	/** The machine that wrote the file. */
	readonly machine: string;
	/** When its notes last changed, as an ISO time. */
	readonly written: string;
	readonly notes: readonly CarriedNote[];
}

/** What came of writing a quest's notes beside its record. */
export type Shared =
	/** The file holds this many notes now. */
	| { readonly kind: "written"; readonly notes: number }
	/** The file already held just these notes. */
	| { readonly kind: "unchanged" }
	/** The file is another machine's, so it was left as it is. */
	| { readonly kind: "theirs"; readonly machine: string }
	/** Facts read as holding a credential, so the file was left as it is. */
	| {
			readonly kind: "held";
			readonly facts: readonly number[];
			readonly kinds: readonly string[];
	  }
	/** The notes are more than a file may hold, so it was left as it is. */
	| { readonly kind: "too-many"; readonly why: string }
	/** The quest keeps nothing, and no file says otherwise. */
	| { readonly kind: "nothing" }
	/** The quest has no record here, or it can't be written. */
	| { readonly kind: "nowhere"; readonly why: string };

/** What came of taking a quest's notes from beside its record. */
export type Taken =
	/** This many notes the store lacked were added, of the file's. */
	| {
			readonly kind: "taken";
			readonly added: number;
			readonly of: number;
			readonly from: string;
	  }
	/** The file is this machine's own. */
	| { readonly kind: "ours" }
	/** The record holds no such file. */
	| { readonly kind: "none" }
	/** The file was dropped whole, and why. */
	| { readonly kind: "dropped"; readonly why: string };

/** Where a quest's shared notes are kept, in the record at `questDir`. */
export function sharedNotesPath(questDir: string): string {
	return join(questDir, ATTACHMENTS_FOLDER, SHARED_NOTES_NAME);
}

/** What the file at a path turned out to be. */
type Read =
	| { readonly kind: "notes"; readonly notes: SharedNotes }
	| { readonly kind: "none" }
	| { readonly kind: "unreadable"; readonly why: string };

/**
 * The shared notes at `path`, read as data: a file too large, one that
 * isn't the shape written here, or one naming another quest than
 * `quest` is unreadable as a whole, never read in part.
 */
async function readShared(path: string, quest: string): Promise<Read> {
	let text: string;
	try {
		const { size } = await stat(path);
		if (size > ATTACHMENT_LIMITS.textBytes) {
			return {
				kind: "unreadable",
				why: `it is ${size} bytes, past the ${ATTACHMENT_LIMITS.textBytes} an attachment may be`,
			};
		}
		text = await readFile(path, "utf8");
	} catch (error) {
		if (isMissing(error)) return { kind: "none" };
		return { kind: "unreadable", why: `it can't be read (${codeOf(error)})` };
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		// Not JSON at all: nothing in it is taken.
		return { kind: "unreadable", why: "it isn't JSON" };
	}
	const why = whyNotShared(parsed, quest);
	return why === undefined
		? { kind: "notes", notes: parsed as SharedNotes }
		: { kind: "unreadable", why };
}

/** Why `value` isn't `quest`'s shared notes, or undefined when it is. */
function whyNotShared(value: unknown, quest: string): string | undefined {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return "it isn't an object";
	}
	const file = value as Record<string, unknown>;
	if (file.quest !== quest) return "it names another quest, or none";
	if (!isMachineName(file.machine)) return "it names no machine";
	if (typeof file.written !== "string") return "it doesn't say when";
	if (!Array.isArray(file.notes)) return "it holds no list of notes";
	if (file.notes.length > SHARED_NOTES_MOST) {
		return `it holds ${file.notes.length} notes, past the ${SHARED_NOTES_MOST} a file may`;
	}
	if (!file.notes.every(isCarriedNote)) return "one of its notes isn't a note";
	return undefined;
}

/**
 * Writes `quest`'s facts in `store` beside its record at `questDir`,
 * as `machine`'s, for the machines the quest is shared with. It writes
 * only where there is no file or the file is `machine`'s own, and only
 * what differs from it; a file nothing can be read from is written
 * over. A fact that reads as holding a credential, by its shape or as
 * one of `known`'s values (the environment's unless given), holds the
 * whole file as it was.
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
	if (!existsSync(join(questDir, "README.md"))) {
		return { kind: "nowhere", why: "the quest has no record here" };
	}
	const path = sharedNotesPath(questDir);
	const there = await readShared(path, quest);
	if (there.kind === "notes" && there.notes.machine !== machine) {
		return { kind: "theirs", machine: there.notes.machine };
	}
	const facts = await store.active({ kind: "quest", id: quest });
	if (facts.length === 0 && there.kind === "none") return { kind: "nothing" };

	const known = opts.known ?? knownSecrets();
	const held: number[] = [];
	const kinds = new Set<string>();
	for (const fact of facts) {
		const said = [fact.text, ...fact.tags, fact.source ?? ""].join("\n");
		const found = scrubSecrets(said, known).kinds;
		if (found.length === 0) continue;
		held.push(fact.id);
		for (const kind of found) kinds.add(kind);
	}
	if (held.length > 0) return { kind: "held", facts: held, kinds: [...kinds] };

	const notes: CarriedNote[] = facts.map((fact) => ({
		text: fact.text,
		tags: [...fact.tags],
		...(fact.source === undefined ? {} : { source: fact.source }),
	}));
	if (there.kind === "notes" && sameNotes(there.notes.notes, notes)) {
		return { kind: "unchanged" };
	}
	if (notes.length > SHARED_NOTES_MOST) {
		return {
			kind: "too-many",
			why: `the quest keeps ${notes.length} facts, past the ${SHARED_NOTES_MOST} a file may hold`,
		};
	}
	const file: SharedNotes = {
		quest,
		machine,
		written: (opts.now?.() ?? new Date()).toISOString(),
		notes,
	};
	const text = `${JSON.stringify(file, null, "\t")}\n`;
	const bytes = Buffer.byteLength(text);
	if (bytes > ATTACHMENT_LIMITS.textBytes) {
		return {
			kind: "too-many",
			why: `they come to ${bytes} bytes, past the ${ATTACHMENT_LIMITS.textBytes} an attachment may be`,
		};
	}
	try {
		mkdirSync(dirname(path), { recursive: true });
		atomicWriteFile(path, text);
	} catch (error) {
		// A record this session may only read, as on a machine a quest
		// was shared with: the notes are the home's to write.
		return {
			kind: "nowhere",
			why: `the record can't be written (${codeOf(error)})`,
		};
	}
	return { kind: "written", notes: notes.length };
}

/**
 * Takes into `store` each of `quest`'s notes kept beside its record at
 * `questDir` that the store lacks, where another machine than `machine`
 * wrote them. A file that can't be read as the quest's notes is dropped
 * whole.
 */
export async function takeSharedNotes(opts: {
	readonly store: MemoryStore;
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string;
}): Promise<Taken> {
	const { store, quest, questDir, machine } = opts;
	const there = await readShared(sharedNotesPath(questDir), quest);
	if (there.kind === "none") return { kind: "none" };
	if (there.kind === "unreadable") return { kind: "dropped", why: there.why };
	const { notes } = there;
	if (notes.machine === machine) return { kind: "ours" };
	const added = await takeNotes(store, quest, notes.notes);
	return {
		kind: "taken",
		added,
		of: notes.notes.length,
		from: notes.machine,
	};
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

function isMissing(error: unknown): boolean {
	return codeOf(error) === "ENOENT" || codeOf(error) === "ENOTDIR";
}

/** A failure's error code, or `unknown` where it has none. */
function codeOf(error: unknown): string {
	const code = (error as NodeJS.ErrnoException | null)?.code;
	return typeof code === "string" ? code : "unknown";
}
