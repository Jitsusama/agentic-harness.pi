/**
 * Unread Write Interceptor Extension
 *
 * Keeps aside what a file held before a write replaces it unseen: one
 * its conversation hasn't read whole, or one that changed since the
 * conversation last read or wrote it. pi's write tool replaces a file
 * whole whether it was read or not, and on 25 November a session lost a
 * state file's asks that way. Until 6 December such a write was refused;
 * in the week before, 454 of 628 refusals ended with the same content
 * written again. So the write goes, the old content is copied into the
 * session's own state folder first (lib/internal/files/kept-aside.ts),
 * and the write's result says where in one line.
 *
 * pi's own process makes the copy, which no fence reaches, and the
 * state folder is one fenced commands may read; so no copy is made of a
 * file the conversation's own file tools would be refused to read or to
 * write, judged here by the sandbox-file interceptor's rule rather than
 * by which handler runs first, nor of one the agent fence hides from a
 * read (a key, a registry token), even in a conversation that runs
 * unfenced. A copy for a write that then fails, or
 * that another guard blocks, is taken back, since the file still holds
 * what it held. Where nothing can be kept, the write is refused as it
 * was before 6 December, and the same write sent again goes unkept.
 *
 * Each conversation keeps the stamp each file had when it last saw all
 * of it (lib/internal/files/unread-write.ts says what a stamp is and
 * which writes lose nothing). The stamps sit in a session slot, so a
 * reload keeps them and a host keeps each conversation's apart; a
 * compaction or a move in the session tree forgets them, since the
 * context may no longer hold what was read. A same-size change within
 * the filesystem's mtime resolution passes as unchanged. Under the
 * guard's default mode the write is mended this way; set to block, it
 * is refused every time, and off, it goes with nothing kept.
 */

import { rmSync } from "node:fs";
import {
	type ExtensionAPI,
	type ExtensionContext,
	isToolCallEventType,
} from "@earendil-works/pi-coding-agent";
import { sessionCwd, sessionSlot } from "../../lib/core/session/index.ts";
import { mendUnder } from "../../lib/guardian/apply.ts";
import { keepAside } from "../../lib/internal/files/kept-aside.ts";
import { toolPath } from "../../lib/internal/files/tool-path.ts";
import {
	editDelta,
	hiddenWriteRefusal,
	stampNow,
	stampSize,
	unreadWriteRefusal,
	writtenAsSent,
} from "../../lib/internal/files/unread-write.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import {
	fenceReadRefusal,
	sessionFileRefusal,
} from "../../lib/internal/sandbox/session-file-fence.ts";

/** The state folder the old contents are kept in, a folder a session. */
const KEPT = "unread-write";

/** The tools whose success can show the conversation a file as it now is. */
const SEEING = new Set(["read", "write", "edit"]);

/** The slot holding a conversation's stamps, by the file's absolute path. */
const STAMPS = "pi:unread-write-stamps";

/** How many of a file's earlier stamps an edit may have begun from. */
const HELD_STAMPS = 8;

/**
 * What a conversation knows of a file: its stamp when last seen whole,
 * and the stamps it held before that through its own writes and edits,
 * so edits sent together each count from the one before.
 */
interface Seen {
	readonly now: string;
	readonly held: readonly string[];
}

/** A finished call on a file, as its tool_result reports it. */
interface Finished {
	readonly toolName: string;
	readonly input: unknown;
	readonly details?: unknown;
}

export default function unreadWriteInterceptor(pi: ExtensionAPI) {
	declareGuards(GUARDS.unreadWrite);
	// The stamp each file had as a read or edit began, by its call, so a
	// change made while it ran is not taken as seen.
	const before = new Map<string, string | undefined>();
	// The copy a mended write kept, by its call.
	const mended = new Map<string, string>();

	pi.on("tool_call", async (event, ctx) => {
		const file = fileOf(event.input, sessionCwd(ctx));
		if (file === undefined || !SEEING.has(event.toolName)) return undefined;
		if (!isToolCallEventType("write", event)) {
			before.set(event.toolCallId, stampNow(file));
			return undefined;
		}
		const unseen = unreadWriteRefusal(file, stampsOf(ctx)?.get(file)?.now);
		const refused =
			unseen !== undefined && hiddenByFence(file, ctx)
				? hiddenWriteRefusal(file)
				: unseen;
		let kept: string | undefined;
		const verdict = mendUnder(
			GUARDS.unreadWrite.name,
			refused === undefined ? undefined : { block: true, reason: refused },
			"A write over an unread file",
			() => {
				kept = keepFor(file, ctx);
				return kept === undefined ? undefined : keptLine(file, kept);
			},
			`${file}\0${stampNow(file) ?? ""}`,
		);
		if (verdict.mended !== undefined && kept !== undefined)
			mended.set(event.toolCallId, kept);
		return verdict.refusal;
	});

	pi.on("tool_result", async (event, ctx) => {
		const began = before.get(event.toolCallId);
		before.delete(event.toolCallId);
		const kept = mended.get(event.toolCallId);
		mended.delete(event.toolCallId);
		seeResult(event, ctx, began);
		if (kept === undefined) return undefined;
		const file = fileOf(event.input, sessionCwd(ctx));
		if (event.isError || file === undefined) {
			// The write failed, so the file still holds what was kept.
			takeBack(kept);
			return undefined;
		}
		const text = keptLine(file, kept);
		return { content: [...event.content, { type: "text" as const, text }] };
	});

	// A call another guard blocked has no tool_result, only this; the file
	// it would have written still holds what was kept.
	pi.on("tool_execution_end", async (event) => {
		before.delete(event.toolCallId);
		const kept = mended.get(event.toolCallId);
		mended.delete(event.toolCallId);
		if (kept !== undefined) takeBack(kept);
	});

	// The context may no longer hold what was read before either.
	pi.on("session_compact", async (_event, ctx) => stampsOf(ctx)?.clear());
	pi.on("session_tree", async (_event, ctx) => stampsOf(ctx)?.clear());

	pi.on("session_shutdown", async (event, ctx) => {
		// A reload carries on the same conversation; anything else ends it.
		if (event.reason !== "reload") stampsOf(ctx)?.clear();
	});
}

/** Stamp what a finished call showed the conversation of its file. */
function seeResult(
	event: Finished & { readonly isError: boolean },
	ctx: ExtensionContext,
	began: string | undefined,
): void {
	if (event.isError || !SEEING.has(event.toolName)) return;
	const file = fileOf(event.input, sessionCwd(ctx));
	const stamps = stampsOf(ctx);
	if (file === undefined || stamps === undefined) return;
	const now = stampNow(file);
	const seen = stamps.get(file);
	if (now === undefined) stamps.delete(file);
	else if (seesItWhole(event, file, began, now, seen))
		stamps.set(file, seenNow(event.toolName, now, seen));
	// A call that showed less leaves a stamp the file still has.
	else if (seen?.now !== now) stamps.delete(file);
}

/**
 * Keep what `file` holds aside in this session's folder and say where,
 * or nothing when it can't be kept, and the write is refused instead.
 * Nothing is copied of a file the conversation's file tools may not
 * read or write, since the copy is made where no fence reaches, nor of
 * one the agent fence hides from a read, whatever sandbox the
 * conversation asked, since the copy lands where fenced commands read.
 */
function keepFor(file: string, ctx: ExtensionContext): string | undefined {
	let session: string;
	try {
		session = ctx.sessionManager.getSessionId();
		if (
			sessionFileRefusal("read", file, ctx) !== undefined ||
			sessionFileRefusal("write", file, ctx) !== undefined ||
			fenceReadRefusal(file, ctx) !== undefined
		) {
			return undefined;
		}
	} catch {
		// A stale context names no session to keep the copy under, nor a
		// fence to judge it by: nothing kept, so the write is refused.
		return undefined;
	}
	return keepAside(file, stateDir(KEPT), session);
}

/**
 * Whether the agent fence hides `file` from a read, so its refusal says
 * not to read it. One that can't be judged reads as not hidden: the
 * copy still asks the fence itself, and keeps nothing on a throw.
 */
function hiddenByFence(file: string, ctx: ExtensionContext): boolean {
	try {
		return fenceReadRefusal(file, ctx) !== undefined;
	} catch {
		// Judged again by keepFor, which keeps nothing when it throws.
		return false;
	}
}

/** The line a mended write's result ends with, saying where `kept` is. */
function keptLine(file: string, kept: string): string {
	return `${file} held content this conversation hadn't read; it was kept at ${kept} before the write replaced it.`;
}

/** Take back a copy whose write never replaced the file. */
function takeBack(kept: string): void {
	try {
		rmSync(kept, { force: true });
	} catch {
		// A copy left behind costs disk alone, and goes with the session's
		// older copies.
	}
}

/**
 * What the conversation knows of a file it now sees whole: a read starts
 * afresh, and a write or an edit keeps what it held before, so a later
 * edit sent beside it still counts.
 */
function seenNow(tool: string, now: string, seen: Seen | undefined): Seen {
	if (tool === "read" || seen === undefined) return { now, held: [now] };
	return { now, held: [...seen.held, now].slice(-HELD_STAMPS) };
}

/**
 * Whether a finished call leaves the conversation knowing the whole file
 * as it now is: a write whose text the file still holds; a read of all
 * of it that nothing changed under, its stamp the same at its start and
 * its end; or an edit that began from a version the conversation knew
 * and moved the file's size by just its own replacements, so nothing
 * appended while it waited its turn is taken as seen.
 */
function seesItWhole(
	event: Finished,
	file: string,
	began: string | undefined,
	now: string,
	seen: Seen | undefined,
): boolean {
	if (event.toolName === "write") {
		const input = event.input;
		const content =
			typeof input === "object" && input !== null && "content" in input
				? input.content
				: undefined;
		return writtenAsSent(file, content);
	}
	if (began === undefined) return false;
	if (event.toolName === "edit") {
		const delta = editDelta(event.input);
		return (
			seen !== undefined &&
			delta !== undefined &&
			seen.held.includes(began) &&
			stampSize(now) === stampSize(seen.now) + delta
		);
	}
	return began === now && isWholeRead(event.input, event.details);
}

/**
 * Whether a read showed the whole file: from its first line, with no
 * limit, and not cut short, which pi's read tool says by putting
 * `truncation` in its details only when it cut the text.
 */
function isWholeRead(input: unknown, details: unknown): boolean {
	if (typeof input !== "object" || input === null) return false;
	const offset = "offset" in input ? input.offset : undefined;
	const limit = "limit" in input ? input.limit : undefined;
	const fromTheTop =
		offset === undefined || (typeof offset === "number" && offset <= 1);
	const cut =
		typeof details === "object" && details !== null && "truncation" in details;
	return fromTheTop && limit === undefined && !cut;
}

/**
 * This conversation's stamps, or nothing where it can't say which
 * conversation it is (a context its session already replaced, in a
 * host), in which case nothing is stamped and every write over a file
 * is refused once.
 */
function stampsOf(ctx: ExtensionContext): Map<string, Seen> | undefined {
	try {
		return sessionSlot(STAMPS, ctx, () => new Map<string, Seen>());
	} catch {
		// A stale context, or none in a host: no stamps, so no write over a
		// file goes through unrefused, at the cost of a refusal.
		return undefined;
	}
}

/** The absolute file a file tool's input names, or nothing. */
function fileOf(input: unknown, cwd: string): string | undefined {
	if (typeof input !== "object" || input === null || !("path" in input))
		return undefined;
	const { path } = input;
	if (typeof path !== "string") return undefined;
	try {
		return toolPath(path, cwd);
	} catch {
		// An address no tool can read is no file a write would replace.
		return undefined;
	}
}
