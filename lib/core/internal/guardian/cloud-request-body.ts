/**
 * A request's JSON body, for the door's judge of one
 * (cloud-request.ts): parsed, and walked for its keys and strings. A
 * body that writes a key twice in one record is not read, since the
 * door can't know which of the two Google takes.
 */

import { isRecord } from "../../../internal/record.ts";

/** A parsed body. */
export type Json = unknown;

/** A string as JSON writes one, from its opening quote. */
const STRING = /"(?:[^"\\]|\\.)*"/y;

/**
 * `body` as JSON, or nothing where there is none, it isn't JSON, it
 * isn't a record or a list, or it writes a key twice.
 */
export function parsed(body: string | undefined): Json {
	if (body === undefined || body.trim() === "") return undefined;
	try {
		const value: Json = JSON.parse(body);
		const holds = typeof value === "object" && value !== null;
		return holds && !saysTwice(body) ? value : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Whether `text`, which parsed as JSON, writes a key twice in one
 * record, however each is escaped. Read forwards and once.
 */
function saysTwice(text: string): boolean {
	const open: (Set<string> | undefined)[] = [];
	let at = 0;
	while (at < text.length) {
		const mark = text[at];
		at += 1;
		if (mark === "{") open.push(new Set());
		else if (mark === "[") open.push(undefined);
		else if (mark === "}" || mark === "]") open.pop();
		if (mark !== '"') continue;
		STRING.lastIndex = at - 1;
		const [written] = STRING.exec(text) ?? [];
		if (written === undefined) return true;
		at = STRING.lastIndex;
		const keys = open.at(-1);
		let after = at;
		while (/[ \t\n\r]/.test(text[after] ?? "")) after += 1;
		if (keys === undefined || text[after] !== ":") continue;
		const key: Json = JSON.parse(written);
		if (typeof key !== "string" || keys.has(key)) return true;
		keys.add(key);
	}
	return false;
}

/** What `value` holds under `name`, where it is a record. */
export function field(value: Json, name: string): Json {
	return isRecord(value) ? value[name] : undefined;
}

/** The keys `value` itself holds, where it is a record. */
export function ownKeys(value: Json): string[] {
	return isRecord(value) ? Object.keys(value) : [];
}

/**
 * Every string `value` holds, its keys and its numbers among them, at
 * any depth: a project's number may be written as one.
 */
export function strings(value: Json): string[] {
	return walked(value).flatMap((held) => {
		if (typeof held === "string") return [held];
		if (typeof held === "number") return [String(held)];
		return ownKeys(held);
	});
}

/** Every key `value` holds, at any depth. */
export function keysOf(value: Json): string[] {
	return walked(value).flatMap(ownKeys);
}

/** `value` and everything it holds, at any depth. */
function walked(value: Json): Json[] {
	const found: Json[] = [];
	const waiting: Json[] = [value];
	while (waiting.length > 0) {
		const next = waiting.pop();
		found.push(next);
		if (typeof next !== "object" || next === null) continue;
		// One at a time: a long list spread would be too many arguments.
		for (const held of Object.values(next)) waiting.push(held);
	}
	return found;
}
