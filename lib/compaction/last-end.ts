/**
 * A cache marker kept where the request before ended.
 *
 * Anthropic looks for a cached prefix only at a marker and twenty
 * blocks before it, and pi puts one marker on the messages, at their
 * end. A request that adds more than twenty blocks to the one before
 * (a reply's tool calls and their results, then a burst of peers'
 * messages) leaves the last cached end out of reach: everything past
 * the system prompt is written again though none of it changed. On 8
 * December two sessions did that nine times in forty minutes, each
 * time on a call that had 24 blocks or more added, at up to 765,000
 * tokens a write.
 *
 * So each request is marked a second time, on the block the request
 * before ended on, which is found at once however much came since.
 * The marker is the request's own, copied, since it says how long the
 * entry lives. A request is left as it is where that block is no
 * longer there or no longer the same (a compaction, a reload onto
 * other messages), where it marks nothing (caching is off), and where
 * it has no room for another marker: one too many and the request is
 * refused whole.
 */

import { createHash } from "node:crypto";
import { isRecord } from "../internal/record.ts";

/** Where a request's cached prefix ended: its last marked block. */
export interface RequestEnd {
	/** The message's place in the request. */
	readonly message: number;
	/** The block's place in the message. */
	readonly block: number;
	/** What the block held, to know it again. */
	readonly print: string;
}

/** The most cache markers one request may carry. */
const MOST_MARKERS = 4;

/** The last marked block of `payload`'s messages, or nothing when none is. */
export function endOf(payload: unknown): RequestEnd | undefined {
	return lastMarked(payload)?.end;
}

/** A request's last marked block, and the marker on it. */
function lastMarked(
	payload: unknown,
): { readonly end: RequestEnd; readonly marker: unknown } | undefined {
	if (!isRecord(payload) || !Array.isArray(payload.messages)) return undefined;
	const messages: unknown[] = payload.messages;
	for (let message = messages.length - 1; message >= 0; message -= 1) {
		const content = blocksOf(messages[message]);
		for (let block = content.length - 1; block >= 0; block -= 1) {
			const found = content[block];
			if (isRecord(found) && found.cache_control !== undefined) {
				return {
					end: { message, block, print: printOf(found) },
					marker: found.cache_control,
				};
			}
		}
	}
	return undefined;
}

/**
 * `payload` with a marker on the block the request before ended on,
 * `last`, or nothing where it is left as it is.
 */
export function withLastEnd(
	payload: unknown,
	last: RequestEnd | undefined,
): Record<string, unknown> | undefined {
	if (last === undefined) return undefined;
	if (!isRecord(payload) || !Array.isArray(payload.messages)) return undefined;
	const marked = lastMarked(payload);
	if (marked === undefined) return undefined;
	const message: unknown = payload.messages[last.message];
	const content = blocksOf(message);
	const block = content[last.block];
	if (!isRecord(message) || !isRecord(block)) return undefined;
	if (block.cache_control !== undefined) return undefined;
	if (printOf(block) !== last.print) return undefined;
	if (markersIn(payload) >= MOST_MARKERS) return undefined;
	const messages = [...payload.messages];
	messages[last.message] = {
		...message,
		content: content.map((one, at) =>
			at === last.block ? { ...block, cache_control: marked.marker } : one,
		),
	};
	return { ...payload, messages };
}

/** Whether `payload` still holds the block `end` names, as it was. */
export function holdsEnd(payload: unknown, end: RequestEnd): boolean {
	if (!isRecord(payload) || !Array.isArray(payload.messages)) return false;
	const block = blocksOf(payload.messages[end.message])[end.block];
	return isRecord(block) && printOf(block) === end.print;
}

/**
 * A message's blocks. One sent as words alone is read as its one
 * block of text, which is how it went when it ended a request.
 */
function blocksOf(message: unknown): unknown[] {
	if (!isRecord(message)) return [];
	const { content } = message;
	if (typeof content === "string") return [{ type: "text", text: content }];
	return Array.isArray(content) ? content : [];
}

/** What a block holds, whatever marker it carries. */
function printOf(block: Record<string, unknown>): string {
	const { cache_control: _marker, ...held } = block;
	return createHash("sha256").update(JSON.stringify(held)).digest("hex");
}

/** How many cache markers `value` carries, anywhere in it. */
function markersIn(value: unknown): number {
	if (Array.isArray(value)) {
		return value.reduce<number>((sum, item) => sum + markersIn(item), 0);
	}
	if (!isRecord(value)) return 0;
	return Object.entries(value).reduce<number>(
		(sum, [key, item]) => sum + (key === "cache_control" ? 1 : markersIn(item)),
		0,
	);
}
