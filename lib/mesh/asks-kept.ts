/**
 * The asks this machine's sessions opened for a look or a to-do and
 * have not closed, each under what it is of.
 *
 * An ask's later word (said again, taken back, settled) is a message
 * `re` the one that opened it, so whoever says it must know that
 * message's id, and may be another session of the quest than the one
 * that opened the ask, or the same one after a restart. It then signs
 * with its own address, so whose later word a reader believes is the
 * reader's rule. A look and a
 * to-do are read by programs that aren't ours, so the id is kept here
 * rather than in their files.
 *
 * One is kept as long as a message is (retention.ts): past that the
 * message it names is gone, and a word `re` it would answer nothing.
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../internal/record.ts";
import { writeWhole } from "../internal/write-whole.ts";
import { KEEP_MS } from "./retention.ts";

/** An ask a session opened, as it is kept until it is closed. */
export interface KeptAsk {
	/** What it is of: see {@link askOfLook} and {@link askOfToDo}. */
	readonly of: string;
	/** The ask's own id. */
	readonly ask: string;
	/** The id of the message that opened it. */
	readonly message: string;
	/** The address that opened it, which its message is from. */
	readonly from: string;
	/**
	 * The session that opened it, which stays the same while the
	 * address it signs with moves, as it does when a session loads a
	 * quest or stops yielding one to another lane.
	 */
	readonly session?: string;
	/** When it opened, as an ISO time. */
	readonly at: string;
	/** What it said, as its sayer reckons it, so the same said again is known. */
	readonly said: string;
	/** Its title, for the line that closes it once what it is of is gone. */
	readonly title?: string;
}

/**
 * How long an ask is kept before it is said again in its own place: a
 * day short of how long the message that opened it is kept, while a
 * word can still answer that message. Past that nothing could close
 * it, and what it is of may stand for weeks.
 */
const RENEWS_AFTER_MS = KEEP_MS - 24 * 60 * 60 * 1000;

/** Whether `kept` has stood so long that it is said again in its own place. */
export function askRenews(kept: KeptAsk, now: number = Date.now()): boolean {
	return now - Date.parse(kept.at) >= RENEWS_AFTER_MS;
}

/** What a look's ask is kept under: the look's own id, one a session's look at one thing keeps. */
export function askOfLook(look: string): string {
	return `look|${look}`;
}

/** What a to-do's ask is kept under: its quest and its name within it. */
export function askOfToDo(quest: string, id: string): string {
	return `to-do|${quest}|${id}`;
}

/** The look a kept ask is of, by its id; nothing for an ask of anything else. */
export function lookOfAsk(of: string): string | undefined {
	return of.startsWith("look|") ? of.slice("look|".length) : undefined;
}

/**
 * The to-do a kept ask is of, by its quest and name; nothing for an
 * ask of anything else, or one whose quest is no name a file could go
 * by, since a quest is read as a file's name in the to-dos folder.
 */
export function toDoOfAsk(
	of: string,
): { readonly quest: string; readonly id: string } | undefined {
	const [, quest, id] = /^to-do\|(\w[\w.-]*)\|(.+)$/s.exec(of) ?? [];
	return quest !== undefined && id !== undefined ? { quest, id } : undefined;
}

function fileOf(dir: string, of: string): string {
	const name = createHash("sha256").update(of).digest("hex").slice(0, 32);
	return join(dir, `${name}.json`);
}

/**
 * The ask kept in `dir` for `of`, or nothing: none kept, one past the
 * time its message is kept for, or a file that is no such record.
 */
export function askKept(
	dir: string,
	of: string,
	now: number = Date.now(),
): KeptAsk | undefined {
	let kept: KeptAsk | undefined;
	try {
		kept = keptIn(readFileSync(fileOf(dir, of), "utf8"), now);
	} catch {
		// None kept, or torn: the ask it named stays as it was said.
		return undefined;
	}
	return kept?.of === of ? kept : undefined;
}

/** The kept ask a file's `text` holds, where it is one within its time; it throws on a torn one. */
function keptIn(text: string, now: number): KeptAsk | undefined {
	const kept: unknown = JSON.parse(text);
	if (!isRecord(kept)) return undefined;
	const { of, ask, message, from, at, said, title, session } = kept;
	if (
		typeof of !== "string" ||
		typeof ask !== "string" ||
		typeof message !== "string" ||
		typeof from !== "string" ||
		typeof at !== "string" ||
		typeof said !== "string" ||
		!(now - Date.parse(at) < KEEP_MS)
	) {
		return undefined;
	}
	return {
		of,
		ask,
		message,
		from,
		at,
		said,
		...(typeof title === "string" ? { title } : {}),
		...(typeof session === "string" ? { session } : {}),
	};
}

/**
 * Every ask kept in `dir` within its time, read off the thread: a
 * host reads them each minute for every conversation it runs. A file
 * that is no such record, or lies under another name than what it is
 * of gives, is none. It throws where the folder is there and can't be
 * listed, since a reader told nothing is kept would open every ask
 * again.
 */
export async function asksKeptOff(
	dir: string,
	now: number = Date.now(),
): Promise<KeptAsk[]> {
	const names = await readdir(dir).catch((error: unknown) => {
		if (isRecord(error) && error.code === "ENOENT") return [];
		throw error;
	});
	const read = await Promise.all(
		names.map(async (name) => {
			try {
				const kept = keptIn(await readFile(join(dir, name), "utf8"), now);
				return kept && fileOf(dir, kept.of) === join(dir, name) ? kept : [];
			} catch {
				// Torn, a folder, or gone as another session closed it.
				return [];
			}
		}),
	);
	return read.flat();
}

/** Keep `kept` in `dir` in the place of any kept for what it is of, and forget those past their time. */
export function keepAsk(
	dir: string,
	kept: KeptAsk,
	now: number = Date.now(),
): void {
	const written = fileOf(dir, kept.of);
	writeWhole(written, `${JSON.stringify(kept)}\n`);
	for (const name of readdirSync(dir)) {
		const file = join(dir, name);
		if (!name.endsWith(".json") || file === written) continue;
		try {
			if (now - statSync(file).mtimeMs >= KEEP_MS) rmSync(file);
		} catch {
			// Gone already, removed by another session sweeping beside this one.
		}
	}
}

/** Forget the ask kept in `dir` for `of`, once it is closed. */
export function dropAsk(dir: string, of: string): void {
	rmSync(fileOf(dir, of), { force: true });
}
