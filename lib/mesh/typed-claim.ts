/**
 * What a session says of the line its person typed, as it starts a
 * seat for work that line asked for.
 *
 * The person types "review this change" to one session, and that
 * session starts a seat for the review on another machine. The seat
 * hears no line of theirs: its first words are its starter's, which
 * are nobody's ask, so on 11 December five reviews Joel had asked for
 * each waited on a line typed in a window he never opens ("I'm still
 * getting agents blocked from posting when I told them to review
 * something"). The session he typed to knows, in its harness and not
 * its model, that a line was typed in its own window and which
 * changes that line asks a review of. So its start hands on a claim:
 * the line's hash, when it was typed, and those changes, each as the
 * harness read it out of the line and never as the model said it.
 *
 * What a claim is worth: the starting session's word about its own
 * window, and no more. Its node stamps who asked beside it, and a
 * seat takes the two together (started-own.ts), for those changes
 * alone.
 *
 * The session that hears typed lines and the tool that starts a seat
 * live in extensions that may not import each other, so the first
 * leaves what says the claim here, in a session cell, and the second
 * reads it as it starts one.
 */

import { createHash } from "node:crypto";
import { type SessionRef, sessionCell } from "../core/session/index.ts";
import { isRecord } from "../internal/record.ts";

/** A session's claim of a line its person typed in its window. */
export interface TypedClaim {
	/** The line's hash, 64 small hex letters: its words go nowhere. */
	readonly line: string;
	/** When it was typed, by the session's clock, in milliseconds. */
	readonly at: number;
	/** Each change the line asks a review of, as the harness read it. */
	readonly changes: readonly string[];
}

/** The most changes one claim names, as a node keeps one. */
const CHANGES_MOST = 8;

/** The most bytes one change is said in, as a node keeps one. */
const CHANGE_BYTES = 512;

/** A hash as a claim says one: 64 small hex letters. */
const HASH = /^[0-9a-f]{64}$/u;

/** Whether `changes` is a list a node would keep: one to eight, each of a size. */
function kept(changes: readonly unknown[]): changes is string[] {
	return (
		changes.length >= 1 &&
		changes.length <= CHANGES_MOST &&
		changes.every(
			(one) =>
				typeof one === "string" &&
				one.length > 0 &&
				Buffer.byteLength(one) <= CHANGE_BYTES,
		)
	);
}

/**
 * The claim of `line`, typed at `at`, for the `changes` it asks a
 * review of; nothing where it names none, or more or longer than a
 * node keeps, since a node drops such a claim whole.
 */
export function typedClaimOf(
	line: string,
	at: number,
	changes: readonly string[],
): TypedClaim | undefined {
	if (!kept(changes) || !Number.isSafeInteger(at) || at <= 0) return undefined;
	return {
		line: createHash("sha256").update(line, "utf8").digest("hex"),
		at,
		changes: [...changes],
	};
}

/** The claim `value` holds, as a node says one back, or nothing where it is not one whole. */
export function typedClaimIn(value: unknown): TypedClaim | undefined {
	if (!isRecord(value)) return undefined;
	const { line, at, changes } = value;
	if (typeof line !== "string" || !HASH.test(line)) return undefined;
	if (typeof at !== "number" || !Number.isSafeInteger(at) || at < 0) {
		return undefined;
	}
	if (!Array.isArray(changes) || !kept(changes)) return undefined;
	return { line, at, changes: [...changes] };
}

const CELL = "agentic-harness.mesh.typed-claim";

/** Leave `says` as what a start made by the session `ref` names asks for its claim. */
export function offerTypedClaim(
	says: () => TypedClaim | undefined,
	ref?: SessionRef,
): void {
	sessionCell<() => TypedClaim | undefined>(CELL, ref).set(says);
}

/**
 * The claim a start made now by the session `ref` names hands on:
 * nothing where nothing says one, or where the run it is in follows
 * no line of its person's.
 */
export function typedClaimFor(ref?: SessionRef): TypedClaim | undefined {
	try {
		return sessionCell<() => TypedClaim | undefined>(CELL, ref).get()?.();
	} catch {
		// What says it reads a session that has gone: it says nothing, and
		// the start is made as any start.
		return undefined;
	}
}
