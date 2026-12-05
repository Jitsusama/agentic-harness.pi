/**
 * What the node says over the worker socket, read: a reply to an ask on
 * the presence's connection, and a line the watch heard. Its own module
 * so the link (`worker-link.ts`) holds the connections and this holds
 * how their lines are read.
 *
 * What the node hands over is judged here only as far as keeping it
 * safely: an id that isn't a bare stamped id never becomes a file's
 * name, and a line that is no JSON says nothing.
 */

import { type Message, messageFrom } from "./message.ts";
import { stampedAt } from "./transport.ts";

/** The latest a Date can hold, past which an id's stamp is no time at all. */
const LATEST_TIME_MS = 8.64e15;

/** An id as `stampId` mints it: millis, sender, pid and tail, no path in it. */
const BARE_ID = /^\d{1,16}-[A-Za-z0-9]+-\d+-[A-Za-z0-9]+$/;

/**
 * Whether an id heard over the socket is a bare stamped id, safe to name
 * a file by and to date: anything else, a path or a stamp past what a
 * Date holds, is dropped before it is kept.
 */
export function isBareId(id: string): boolean {
	const at = stampedAt(id);
	return BARE_ID.test(id) && at !== undefined && at <= LATEST_TIME_MS;
}

/** A node's reply: done, or refused with why. */
type Reply =
	| { readonly ok: true }
	| { readonly ok: false; readonly why: string };

/** What a reply line says, an unreadable one read as refused. */
export function replyFrom(line: string): Reply {
	const read = parsed(line);
	if (read !== undefined && "Ok" in read) return { ok: true };
	const why = read === undefined ? undefined : refusalIn(read);
	if (why !== undefined) return { ok: false, why };
	return {
		ok: false,
		why: `the node said what this harness can't read: ${line.slice(0, 200)}`,
	};
}

/** What a line a watch heard comes to. */
type Heard =
	| { readonly kind: "messages"; readonly messages: readonly Message[] }
	| { readonly kind: "refused"; readonly why: string };

/**
 * The messages a watch's line carries, its first reply's included, which
 * carries none; a refusal says why, and any other line carries none.
 */
export function eventFrom(line: string): Heard {
	const read = parsed(line);
	if (read === undefined) return { kind: "messages", messages: [] };
	const why = refusalIn(read);
	if (why !== undefined) return { kind: "refused", why };
	const many = record(read.MessagesChanged)?.messages;
	const one = record(read.Message)?.message;
	const bodies = Array.isArray(many) ? many : one !== undefined ? [one] : [];
	return {
		kind: "messages",
		messages: bodies
			.map(messageFrom)
			.filter(
				(message): message is Message =>
					message !== undefined && isBareId(message.id),
			),
	};
}

/**
 * Whether the node refused the send of `id` because it already holds
 * that id (mycelium#421: "<id> is said already, and a worker can't write
 * over it"), which means the message reached it. Only a why that opens
 * with this send's own id counts, so a refusal naming another message,
 * or quoting words a sender chose, is still told.
 */
export function saidAlready(why: string, id: string): boolean {
	return why.startsWith(`${id} is said already`);
}

/**
 * The why of a refusal, in either shape the node says one: `{Err}` as
 * the worker socket does, or `{Refused: {code, why}}` as a crossing does
 * (lib/mesh/flow.ts); nothing for a line that refuses nothing.
 */
function refusalIn(read: Record<string, unknown>): string | undefined {
	if (typeof read.Err === "string") return read.Err;
	const refused = record(read.Refused);
	if (refused === undefined) return undefined;
	return typeof refused.why === "string" ? refused.why : "it gave no why";
}

/** A line's JSON object, or nothing for any other line. */
function parsed(line: string): Record<string, unknown> | undefined {
	try {
		return record(JSON.parse(line));
	} catch {
		// Not JSON: read as saying nothing this harness understands.
		return undefined;
	}
}

/** A value as an object's fields, or nothing when it is no object. */
function record(value: unknown): Record<string, unknown> | undefined {
	return isFields(value) ? value : undefined;
}

/** Whether a value is an object, not an array, read by its fields. */
function isFields(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
