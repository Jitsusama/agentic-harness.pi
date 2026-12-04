/**
 * A quest's notes, carried with its session: the facts its sessions
 * remembered, which live in each machine's own memory store, so a
 * session that moves would otherwise wake without them. The quest's
 * plans, journal and scratch already go with the share; the facts are
 * all that stayed (FZ9MFJ's "A Web, Not a Funnel": a move takes the
 * cell's forage, notes and tree).
 *
 * On arrival each note the store here lacks is added, judged by its
 * quest and text, so arriving twice, or two sessions of one quest
 * arriving, adds each once.
 *
 * Each way, the drop rule judges every note first: a note it holds
 * neither leaves nor is taken up, and the hold is told by its reason
 * and origin alone (lib/memory/drop-rule.ts). A fact leaving is also
 * asked of the store's own mark: one held once, by a carry or by the
 * quest's shared notes, stays home whatever the rule says of it now,
 * since the credential that held it may no longer be one this machine
 * knows, and its words may have been amended since.
 */

import {
	type FactOrigin,
	type Held,
	type HeldReason,
	heldFact,
	type ToolClasses,
} from "../../memory/drop-rule.ts";
import { type HeldEntry, logHeld } from "../../memory/held-log.ts";
import type { MemoryStore } from "../../memory/index.ts";
import { type KnownSecret, knownSecrets } from "../secrets/secrets.ts";

/** One fact as a done file carries it. */
export interface CarriedNote {
	readonly text: string;
	readonly tags: readonly string[];
	readonly source?: string;
	/**
	 * The tool it was drawn from, when its machine kept that, as the done
	 * file gave it: read as a {@link FactOrigin} only once it is one.
	 */
	readonly origin?: unknown;
}

/** How notes are judged on their way, and where each hold is told. */
export interface NoteJudging {
	readonly tools: ToolClasses;
	readonly held: (entry: HeldEntry) => void;
	/** Credentials this machine holds by value, held wherever a note says one. */
	readonly known?: readonly KnownSecret[];
}

/**
 * No tool is known here to read other people's data or answer a
 * credential: those lists are the gateway's owner's, in a package this
 * one can't import, so until they are handed over only Talent's tools
 * and a note's words decide.
 */
export const noToolListed: ToolClasses = {
	readsOthers: () => false,
	answersCredential: () => false,
};

/**
 * Judging with no list of tools, but this machine's credentials by
 * value, keeping each hold in `holds` so the caller can see what
 * the look held. A leaving fact's hold is recorded from what the store
 * owes ({@link recordOwed}), not from these.
 */
export function keepingHolds(): {
	readonly judging: NoteJudging;
	readonly holds: HeldEntry[];
} {
	const holds: HeldEntry[] = [];
	return {
		judging: {
			tools: noToolListed,
			held: (entry) => holds.push(entry),
			known: knownSecrets(),
		},
		holds,
	};
}

/**
 * How writing what a store owes went: the record has them, or which
 * side didn't answer. The store unread, no hold is known unwritten
 * and the record wasn't asked, so it isn't said of the record that it
 * can't be written (the second round on #2767, B).
 */
export type Recorded = "recorded" | "store unread" | "record unwritten";

/**
 * Writes the holds `store` owes the record of holds for `quest` and,
 * where the record took them, says so to the store, answering how it
 * went. A hold the record didn't take stays owed, so the quest's
 * next carry or sharing on this machine writes it, in whichever
 * session: until 4 December a carry's unwritten holds were told to
 * nobody, and a sharing's were owed only as long as its session lived
 * (the round on #2755, C).
 *
 * What is written is what the store owes, not what one look judged: a
 * look judges only the facts that are active and held by today's
 * rule, and tells every one of those again, recorded or not (the
 * round on #2767, D).
 *
 * It never throws, since a carry and a sharing never stop for their
 * record: a store that can't be read or a record that threw leaves the
 * holds owed, and a store that couldn't be told the record took them
 * has them written once more, not lost (the same round, A and C).
 */
export async function recordOwed(
	store: MemoryStore,
	quest: string,
	record: (entries: readonly HeldEntry[]) => Promise<unknown> = logHeld,
): Promise<Recorded> {
	let owed: readonly { readonly id: number; readonly reason: string }[];
	try {
		owed = await store.owed({ kind: "quest", id: quest });
	} catch {
		return "store unread";
	}
	if (owed.length === 0) return "recorded";
	try {
		const took = await record(
			owed.map(({ id, reason }) => ({
				quest,
				way: "leaving",
				// Written by the store from a hold's own reason.
				reason: reason as HeldReason,
				fact: id,
			})),
		);
		if (took === false) return "record unwritten";
	} catch {
		return "record unwritten";
	}
	await store.recorded(owed.map(({ id }) => id)).catch(() => undefined);
	return "recorded";
}

/**
 * The quest's facts in `store` that may leave, as a done file carries
 * them. Each the drop rule holds is marked held in `store` and told to
 * `judging`; one the store marked held before stays behind too, untold,
 * since its hold was told when the mark was made.
 */
export async function notesOf(
	store: MemoryStore,
	quest: string,
	judging: NoteJudging,
): Promise<CarriedNote[]> {
	const scope = { kind: "quest", id: quest } as const;
	const facts = await store.active(scope);
	const marked = new Set(await store.marked(facts.map((fact) => fact.id)));
	const notes: CarriedNote[] = [];
	for (const fact of facts) {
		const held = heldFact(fact, judging.tools, judging.known);
		if (held !== undefined) {
			await store.hold([{ id: fact.id, reason: held.reason }]);
			judging.held({
				quest,
				way: "leaving",
				reason: held.reason,
				fact: fact.id,
			});
			continue;
		}
		if (marked.has(fact.id)) continue;
		notes.push({
			text: fact.text,
			tags: [...fact.tags],
			...(fact.source === undefined ? {} : { source: fact.source }),
		});
	}
	return notes;
}

/**
 * Adds each of `notes` that `store` lacks for `quest` and the drop rule
 * lets in, answering how many it added; each it holds is told to
 * `judging`.
 */
export async function takeNotes(
	store: MemoryStore,
	quest: string,
	notes: readonly CarriedNote[],
	judging: NoteJudging,
): Promise<number> {
	const scope = { kind: "quest", id: quest } as const;
	const known = new Set((await store.active(scope)).map((fact) => fact.text));
	let added = 0;
	for (const note of notes) {
		if (known.has(note.text)) continue;
		const held = arrivingHeld(note, judging);
		if (held !== undefined) {
			judging.held({
				quest,
				way: "arriving",
				reason: held.reason,
				...(isOrigin(note.origin) ? { origin: originOnly(note.origin) } : {}),
			});
			continue;
		}
		await store.retain({
			scope,
			text: note.text,
			tags: note.tags,
			...(note.source === undefined ? {} : { source: note.source }),
		});
		known.add(note.text);
		added += 1;
	}
	return added;
}

/**
 * Why an arriving note is held: an origin it gives that can't be read
 * says nothing of where it came from, so it is held rather than judged
 * by its words alone, and any other note is judged by the drop rule.
 */
function arrivingHeld(
	note: CarriedNote,
	{ tools, known }: NoteJudging,
): Held | undefined {
	const said = { text: note.text, tags: note.tags, source: note.source };
	if (note.origin === undefined) return heldFact(said, tools, known);
	if (!isOrigin(note.origin)) return { reason: "unreadable-origin" };
	return heldFact({ ...said, origin: originOnly(note.origin) }, tools, known);
}

/**
 * An origin's tool and call alone, so what else a peer's done file put
 * beside them is never written to the held log.
 */
function originOnly(origin: FactOrigin): FactOrigin {
	return {
		tool: origin.tool,
		...(origin.call === undefined ? {} : { call: origin.call }),
	};
}

/**
 * Whether a done file's field is one note it may carry. Its origin is
 * not judged here, since one note's unreadable origin holds that note
 * alone rather than turning the whole done file away.
 */
export function isCarriedNote(value: unknown): value is CarriedNote {
	if (typeof value !== "object" || value === null) return false;
	const note = value as Record<string, unknown>;
	return (
		typeof note.text === "string" &&
		note.text.trim() !== "" &&
		Array.isArray(note.tags) &&
		note.tags.every((tag) => typeof tag === "string") &&
		(note.source === undefined || typeof note.source === "string")
	);
}

/** Whether a note's origin names a tool, and a call only as text. */
function isOrigin(value: unknown): value is FactOrigin {
	if (typeof value !== "object" || value === null) return false;
	const origin = value as Record<string, unknown>;
	return (
		typeof origin.tool === "string" &&
		(origin.call === undefined || typeof origin.call === "string")
	);
}
