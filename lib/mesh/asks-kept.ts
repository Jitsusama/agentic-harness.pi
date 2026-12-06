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
	/** When it opened, as an ISO time. */
	readonly at: string;
	/** What it said, as its sayer reckons it, so the same said again is known. */
	readonly said: string;
	/** Its title, for the line that closes it once what it is of is gone. */
	readonly title?: string;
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

/** The to-do a kept ask is of, by its quest and name; nothing for an ask of anything else. */
export function toDoOfAsk(
	of: string,
): { readonly quest: string; readonly id: string } | undefined {
	const [, quest, id] = /^to-do\|([^|]+)\|(.+)$/s.exec(of) ?? [];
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
	let kept: unknown;
	try {
		kept = JSON.parse(readFileSync(fileOf(dir, of), "utf8"));
	} catch {
		// None kept, or torn: the ask it named stays as it was said.
		return undefined;
	}
	if (!isRecord(kept) || kept.of !== of) return undefined;
	const { ask, message, from, at, said, title } = kept;
	if (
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
	};
}

/**
 * Every ask kept in `dir` within its time. A file that is no such
 * record, or lies under another name than what it is of gives, is
 * none.
 */
export function asksKeptIn(dir: string, now: number = Date.now()): KeptAsk[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		// No folder yet: nothing is kept.
		return [];
	}
	return names.flatMap((name) => {
		let read: unknown;
		try {
			read = JSON.parse(readFileSync(join(dir, name), "utf8"));
		} catch {
			// Torn, or gone as another session closed it.
			return [];
		}
		const of = isRecord(read) ? read.of : undefined;
		if (typeof of !== "string" || fileOf(dir, of) !== join(dir, name)) {
			return [];
		}
		return askKept(dir, of, now) ?? [];
	});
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
