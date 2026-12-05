/**
 * Where a quest's Journey lives: a file for each machine and day in
 * `attachments/journey/`, newest entry first, with the README's Journey
 * section reduced to one line that points there. Entries from before
 * 4 December are in `JOURNEY.md` beside the README, which is read with
 * them and written no more.
 *
 * A quest is written from more than one machine, a cloud room and home,
 * and mycelium takes a room's file whole only where home's copy is the
 * one the room last held; anything else it keeps beside as a copy for a
 * hand to fold. One `JOURNEY.md` written whole at every entry clashed
 * whenever both wrote within a look. So each machine writes only files
 * named for it, which no other machine writes, and every reader merges
 * them by when each entry was written. Nothing folds them into one
 * file: whichever machine did would be writing a file the others write.
 *
 * The Journey was most of every busy README (176 KB of the mission's
 * 225 KB), and every session that read a README to learn what a quest
 * is for paid for its whole history. Kept apart, the README says what
 * the quest is and the Journey is read only when asked for.
 *
 * It sat first in `attachments/journey.md`, while the record and the
 * backup kept only the README, ID documents and cited attachments.
 * Both now keep `JOURNEY.md` as part of the record, so it moved up
 * beside the README. Until every session runs the new code, one still
 * on the old code writes the old place, so either file may hold the
 * newest entries: the two are read merged by when each entry was
 * written, with every machine's files, and neither is written again.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	ATTACHMENTS_FOLDER,
	FORMER_JOURNEY_FILE_NAME,
	JOURNEY_DAY_FILE_NAME,
	JOURNEY_FOLDER_NAME,
} from "../../../core/internal/quest/record.ts";
import type { JourneyEntry } from "../../../quest/types.ts";

/** The Journey's whole file from before it was kept by machine and day. */
export const JOURNEY_FILE = "JOURNEY.md";

/** The folder the Journey is written in, relative to its quest's folder. */
export const JOURNEY_FOLDER = `${ATTACHMENTS_FOLDER}/${JOURNEY_FOLDER_NAME}`;

/** Where the Journey lived before it moved beside the README. */
export const FORMER_JOURNEY_FILE = `${ATTACHMENTS_FOLDER}/${FORMER_JOURNEY_FILE_NAME}`;

const pointerTo = (file: string) => `Kept in [${file}](${file}), newest first.`;

/**
 * The one line a README's Journey section is given. It names the
 * folder, which is what has the backup keep every file in it: the
 * backup takes an attachment only when the README or a document
 * mentions it, and a mention of a folder cites all it holds. So a
 * section holding an earlier pointer is given this one, at the day's
 * first entry, when the README is written for its date anyway
 * (`journey-sweep.ts`); at any other time it keeps what it holds, since
 * a write for the wording alone would be one more for two machines to
 * clash on. It links nothing: a quest nobody has journaled has no
 * folder yet, and a link to what is not there is a broken citation.
 */
export const JOURNEY_POINTER = `Kept in \`${JOURNEY_FOLDER}/\`, a file for each day and machine, newest first.`;

/** The pointers a README's Journey section was given before. */
const EARLIER_POINTERS = [
	pointerTo(JOURNEY_FILE),
	pointerTo(FORMER_JOURNEY_FILE),
];

/** Whether a README line is the Journey's pointer, as given now or before. */
export function isJourneyPointer(line: string): boolean {
	const trimmed = line.trim();
	return trimmed === JOURNEY_POINTER || EARLIER_POINTERS.includes(trimmed);
}

/** The Journey file's own title. */
export const JOURNEY_TITLE = "# 🌄 Journey";

/** A README's Journey heading, with or without its glyph. */
export const JOURNEY_HEADING =
	/^##\s+(?:[\u{1F300}-\u{1FFFF}]\s+)?Journey\s*$/u;

const ANY_H2 = /^##\s+/;
/**
 * An entry's opening line: its day, then, on entries written since
 * 4 December, the minute and the offset from UTC it was written at,
 * as `- **2026-12-04 18:12 -05:00**: prose`. A bare day is still read:
 * every earlier entry has one, and a machine on older code writes one.
 */
const ENTRY =
	/^-\s+\*\*(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2})\s+([+-]\d{2}:\d{2}))?\*\*\s*:\s*(.*)$/;
const DEFINITION = /^ {0,3}\[([^\]]+)\]:\s/;
const CONTINUATION = /^\s+/;

/** The absolute path of a quest's Journey file. */
export function journeyFilePath(questDir: string): string {
	return join(questDir, JOURNEY_FILE);
}

/** The absolute path of the Journey's former file. */
export function formerJourneyFilePath(questDir: string): string {
	return join(questDir, FORMER_JOURNEY_FILE);
}

/**
 * A machine's name as its Journey files carry it: a host's label, any
 * other character said as a dash, so the name is one the record takes.
 */
export function journeyMachine(machine: string): string {
	const label = machine.replace(/[^A-Za-z0-9.-]/g, "-").replace(/^-+/, "");
	return label === "" ? "machine" : label;
}

/** The absolute path of one machine's Journey file for one day. */
export function journeyDayFilePath(
	questDir: string,
	machine: string,
	day: string,
): string {
	return join(
		questDir,
		JOURNEY_FOLDER,
		`${day}-from-${journeyMachine(machine)}.md`,
	);
}

/**
 * Every machine's Journey files of a quest, the newest day first; none
 * where the quest has no Journey folder yet.
 */
export function journeyDayFiles(questDir: string): string[] {
	const folder = join(questDir, JOURNEY_FOLDER);
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		// No folder: a quest nobody has journaled since the Journey was
		// kept by machine and day.
		return [];
	}
	return names
		.filter((name) => JOURNEY_DAY_FILE_NAME.test(name))
		.sort()
		.reverse()
		.map((name) => join(folder, name));
}

/**
 * The lines of a quest's whole Journey below its title, newest first:
 * every machine's files, the file beside the README and one still at
 * its former place, merged by when each entry was written. Empty when
 * the quest has none.
 */
export function readJourneyFile(questDir: string): string[] {
	return mergeJourneys([
		...journeyDayFiles(questDir).map(bodyAt),
		bodyAt(journeyFilePath(questDir)),
		bodyAt(formerJourneyFilePath(questDir)),
	]);
}

/**
 * What a new entry is stamped with: the day, the minute and the offset
 * from UTC, all as this machine's clock has them. Two machines write
 * one quest's Journey, each to files of its own, and a day alone can't
 * order what they wrote; a cloud room's clock runs in UTC besides, so
 * the offset is what makes its minute comparable with home's.
 */
export function entryStamp(now: Date): string {
	const two = (value: number) => String(Math.abs(value)).padStart(2, "0");
	const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
	const ahead = -now.getTimezoneOffset();
	const offset = `${ahead < 0 ? "-" : "+"}${two(Math.trunc(ahead / 60))}:${two(ahead % 60)}`;
	return `${day} ${two(now.getHours())}:${two(now.getMinutes())} ${offset}`;
}

/**
 * When an entry was written, for ordering it among others: its stamp's
 * instant, or for a bare day the end of that day by this machine's
 * clock. A machine on older code still writes bare days, and its newest
 * entry must not sort below the stamped ones of its day.
 */
function writtenAt(entry: RegExpExecArray): number {
	const [, day = "", minute, offset] = entry;
	const at =
		minute !== undefined && offset !== undefined
			? Date.parse(`${day}T${minute}:00${offset}`)
			: new Date(`${day}T23:59:59.999`).getTime();
	return Number.isFinite(at) ? at : 0;
}

/** A Journey body cut into its parts, for merging two of them. */
interface JourneyParts {
	/** Lines before the first entry. */
	lead: string[];
	/** Each dated entry with the lines that follow it, and when it was written. */
	entries: { at: number; lines: string[] }[];
	/** Reference-style link definitions, which sit at the end. */
	definitions: string[];
}

function partsOf(body: readonly string[]): JourneyParts {
	const parts: JourneyParts = { lead: [], entries: [], definitions: [] };
	for (const line of body) {
		const entry = ENTRY.exec(line);
		const current = parts.entries.at(-1);
		if (entry) parts.entries.push({ at: writtenAt(entry), lines: [line] });
		else if (DEFINITION.test(line)) parts.definitions.push(line);
		else if (current) current.lines.push(line);
		else parts.lead.push(line);
	}
	for (const entry of parts.entries) {
		while (entry.lines.at(-1)?.trim() === "") entry.lines.pop();
	}
	return parts;
}

/**
 * Two Journey bodies as one, newest first: entries merged by when
 * each was written, each body keeping its own order, and `first`'s
 * entry ahead on a tie; link definitions from both, one per label. A
 * body that is empty leaves the other exactly as it was.
 */
export function mergeJourneyBodies(
	first: readonly string[],
	second: readonly string[],
): string[] {
	return mergeJourneys([first, second]);
}

/**
 * Any number of Journey bodies as one, newest first, as
 * {@link mergeJourneyBodies} merges two: an earlier body's entry ahead
 * on a tie, an entry that repeats one already merged, line for line,
 * dropped, and a lone body that holds anything left exactly as it was.
 */
export function mergeJourneys(
	bodies: readonly (readonly string[])[],
): string[] {
	const held = bodies.filter((body) => body.length > 0);
	if (held.length < 2) return [...(held[0] ?? [])];
	const parts = held.map(partsOf);
	const merged: string[] = parts.flatMap((one) => trimBlank(one.lead));
	const heads = parts.map(() => 0);
	// An entry two machines each swept out of one README, or one a crash
	// left in the README and its file both, is said once.
	const said = new Set<string>();
	for (;;) {
		let newest = -1;
		for (let body = 0; body < parts.length; body++) {
			const head = parts[body]?.entries[heads[body] ?? 0];
			if (head === undefined) continue;
			const best = parts[newest]?.entries[heads[newest] ?? 0];
			if (best === undefined || head.at > best.at) newest = body;
		}
		const next = parts[newest]?.entries[heads[newest] ?? 0];
		if (next === undefined) break;
		heads[newest] = (heads[newest] ?? 0) + 1;
		const text = trimBlank(next.lines).join("\n");
		if (said.has(text)) continue;
		said.add(text);
		merged.push(...next.lines);
	}
	const labels = new Set<string>();
	const definitions = parts
		.flatMap((one) => one.definitions)
		.filter((line) => {
			const label = (DEFINITION.exec(line)?.[1] ?? "").toLowerCase();
			if (labels.has(label)) return false;
			labels.add(label);
			return true;
		});
	if (definitions.length > 0) merged.push("", ...definitions);
	return merged;
}

function trimBlank(lines: readonly string[]): string[] {
	const out = [...lines];
	while (out[0]?.trim() === "") out.shift();
	while (out.at(-1)?.trim() === "") out.pop();
	return out;
}

function bodyAt(path: string): string[] {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		// No file here: a quest that has never been journaled since the
		// move, or one already moved, which reads as nothing.
		return [];
	}
	return journeyBody(text);
}

/**
 * The lines of a Journey file's text below its title, leaving out any
 * pointer line. A session still on the old code takes the new pointer
 * in a README's Journey section for an entry and moves it into the
 * former file, so a pointer found in a Journey file is never one of
 * its entries.
 */
export function journeyBody(text: string): string[] {
	const lines = text.replace(/\n+$/, "").split("\n");
	let start = 0;
	if (lines[0]?.startsWith("# ")) start = 1;
	while (start < lines.length && lines[start]?.trim() === "") start++;
	return lines.slice(start).filter((line) => !isJourneyPointer(line));
}

/** Render a Journey file from the lines below its title. */
export function renderJourneyFile(body: string[]): string {
	return body.length === 0
		? `${JOURNEY_TITLE}\n`
		: `${JOURNEY_TITLE}\n\n${body.join("\n")}\n`;
}

/**
 * The lines of a README's Journey section, between its heading and the
 * next `##`, or undefined when it has none.
 */
export function readmeJourneySection(
	readme: string,
): { start: number; end: number; lines: string[] } | undefined {
	const lines = readme.split("\n");
	const heading = lines.findIndex((l) => JOURNEY_HEADING.test(l));
	if (heading < 0) return undefined;
	let end = heading + 1;
	while (end < lines.length && !ANY_H2.test(lines[end] ?? "")) end++;
	return { start: heading, end, lines: lines.slice(heading + 1, end) };
}

/**
 * Every line of a quest's Journey, newest first: whatever still sits
 * in the README's section (entries core's verbs append there until
 * the fold, not yet swept), then the Journey file.
 */
export function questJourneyLines(questDir: string, readme: string): string[] {
	const section = readmeJourneySection(readme)?.lines ?? [];
	// The pointer, and comment lines such as the citations the sweep
	// carries, are the section's machinery rather than its entries.
	const unswept = section.filter(
		(l) => !isJourneyPointer(l) && !/^<!--.*-->$/.test(l.trim()),
	);
	while (unswept[0]?.trim() === "") unswept.shift();
	while (unswept.at(-1)?.trim() === "") unswept.pop();
	return [...unswept, ...readJourneyFile(questDir)];
}

/**
 * Parse dated Journey entries out of lines: a `- **YYYY-MM-DD**:`
 * bullet, with or without its minute and offset, and the indented
 * lines that continue it.
 */
export function journeyEntriesFrom(lines: readonly string[]): JourneyEntry[] {
	const entries: JourneyEntry[] = [];
	let current: JourneyEntry | undefined;
	for (const line of lines) {
		const m = ENTRY.exec(line);
		if (m) {
			if (current) entries.push(current);
			current = { date: m[1] ?? "", prose: (m[4] ?? "").trim() };
			continue;
		}
		if (current && CONTINUATION.test(line) && line.trim()) {
			current.prose += `\n${line.trim()}`;
			continue;
		}
		if (current && line.trim() !== "") {
			entries.push(current);
			current = undefined;
		}
	}
	if (current) entries.push(current);
	return entries;
}

/** A quest's newest Journey entries, at most `limit` of them. */
export function recentJourney(
	questDir: string,
	readme: string,
	limit: number,
): JourneyEntry[] {
	return journeyEntriesFrom(questJourneyLines(questDir, readme)).slice(
		0,
		limit,
	);
}
