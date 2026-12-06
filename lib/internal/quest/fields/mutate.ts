/**
 * The single validated, journalled mutation entry point for a
 * quest README.
 *
 * Every field change on a quest should flow through here. The
 * layer reads the README under the per-quest lock, applies a pure
 * transform, and refuses to write a result the strict parser
 * cannot read back, so an out-of-vocabulary value is blocked at
 * write time instead of landing on disk as an invisible record.
 * It reports the per-field diff and, when an operation name is
 * given, appends that diff to the structural journal so the change
 * is reversible.
 *
 * A room writes no session into a README (sessions/seat-sessions.ts):
 * there a transform is handed the README's sessions with the room's
 * own laid over, and the sessions it answers are kept beside the
 * README, which is written only for what else changed, with the
 * sessions it held. A change of sessions alone writes no README at
 * all, so it stamps no `updated` either; a transform that changes
 * nothing still stamps the day, as a touch means to. Where the room's
 * own file can't be read the mutation is refused and nothing written,
 * since what it holds would be written over.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { QuestFrontMatter, QuestSession } from "../../../quest/types.ts";
import { LeftUnread, whyUnwritten } from "../../carry/beside-record.ts";
import { nowYmd } from "../dates.ts";
import {
	parseQuestFrontMatter,
	serializeReadable,
	sessionsToPlain,
} from "../documents/frontmatter.ts";
import { atomicWriteFile, withQuestLock } from "../io.ts";
import {
	keepSeatSessions,
	readSeatSessions,
	type SeatSessions,
	seatKeepsSessions,
	seatSessionsFor,
	seatSessionsPath,
	withSeatSessions,
} from "../sessions/seat-sessions.ts";
import { withHostsBackfilled } from "../workspace/tree-place.ts";
import { lensForField, reversibleFields } from "./fields.ts";
import {
	type JournalChange,
	recordStructuralOp,
} from "./structural-journal.ts";

/** Outcome of a mutation attempt. */
export type MutateResult =
	| { ok: true; fm: QuestFrontMatter; changes: JournalChange[] }
	| { ok: false; guidance: string };

interface MutateOptions {
	/** Journal the diff under this operation name. Omit to skip. */
	op?: string;
	/** Journal location; defaults to the quest directory's parent. */
	questsRoot?: string;
	/** Stamp `updated` with today's date. Defaults to true. */
	stampUpdated?: boolean;
}

function diffTracked(
	id: string,
	before: QuestFrontMatter,
	after: QuestFrontMatter,
): JournalChange[] {
	const changes: JournalChange[] = [];
	// The fields worth journalling are exactly the ones undo can put
	// back, so both read the one lens table rather than keeping a list
	// here that has to be remembered to match.
	for (const field of reversibleFields()) {
		const lens = lensForField(field);
		if (!lens) continue;
		const old = lens.read(before);
		const next = lens.read(after);
		if (old !== next) changes.push({ id, field, old, new: next });
	}
	return changes;
}

/**
 * Apply a validated, locked write to a quest README, reporting the
 * per-field diff and optionally journalling it.
 */
export function mutateQuestFrontMatter(
	questDir: string,
	transform: (fm: QuestFrontMatter) => QuestFrontMatter | undefined,
	opts: MutateOptions = {},
): MutateResult {
	const path = join(questDir, "README.md");
	return withQuestLock(questDir, () => {
		let text: string;
		try {
			text = readFileSync(path, "utf8");
		} catch (err) {
			return {
				ok: false as const,
				guidance: `Cannot read ${path}: ${(err as Error).message}`,
			};
		}
		const parsed = parseQuestFrontMatter(text);
		if (!parsed) {
			return {
				ok: false as const,
				guidance: `Quest README ${path} has invalid frontmatter.`,
			};
		}

		// A room's own sessions lie beside the README: the transform reads
		// them laid over its list, and what it answers is kept there.
		const held = parsed.frontMatter.sessions;
		const beside = seatKeepsSessions();
		let kept: SeatSessions | undefined;
		try {
			kept = beside ? readSeatSessions(questDir) : undefined;
		} catch (err) {
			if (!(err instanceof LeftUnread)) throw err;
			return {
				ok: false as const,
				guidance: `This machine's sessions of the quest are kept in ${seatSessionsPath(questDir)}, and ${err.message}. Nothing was written, since a write would replace what it holds: make the file readable or move it aside, then try again.`,
			};
		}
		const handed: QuestFrontMatter = beside
			? { ...parsed.frontMatter, sessions: withSeatSessions(held, kept) }
			: parsed.frontMatter;
		const answered = transform(handed);
		if (!answered) {
			return { ok: true as const, fm: handed, changes: [] };
		}
		const sessions = answered.sessions;
		const seat = beside ? seatSessionsFor(held, sessions) : undefined;
		// Sessions alone changed: the README stands, unstamped. A transform
		// that changed nothing at all goes on to stamp the day.
		if (
			seat &&
			!sessionsAlike(handed.sessions, sessions) &&
			sameButSessions(handed, answered)
		) {
			const unkept = keepBeside(questDir, seat);
			if (unkept !== undefined) return { ok: false as const, guidance: unkept };
			return { ok: true as const, fm: answered, changes: [] };
		}
		const next: QuestFrontMatter = seat
			? { ...answered, sessions: held }
			: answered;
		// A tree from before trees named their machine is named this one's
		// while its folder is here, so a quest shared later can tell whose
		// it is (tree-place.ts). Only a write already under way does it.
		const trees = next.trees ? withHostsBackfilled(next.trees) : undefined;
		const placed = trees ? { ...next, trees } : next;
		// Only forward: a room's day is UTC's and home's its own, so for
		// hours of every day two machines disagree on the date, and one
		// that put it back would have each rewrite the README in turn.
		const today = nowYmd();
		const updated = placed.updated > today ? placed.updated : today;
		const stamped: QuestFrontMatter =
			opts.stampUpdated === false ? placed : { ...placed, updated };
		// Write-time validation: refuse a mutation that would produce a
		// record the strict parser cannot read back, so an out-of-vocab
		// value is blocked instead of written to invisible drift. Shared
		// with every other quest writer, which is the point of it living
		// beside the parser rather than here.
		const serialized = serializeReadable(stamped, parsed.body);
		if (!serialized.ok) {
			return { ok: false as const, guidance: serialized.reason };
		}
		const outText = serialized.text;

		const changes = diffTracked(
			parsed.frontMatter.id,
			parsed.frontMatter,
			stamped,
		);
		// The room's own sessions first: where they can't be kept, the
		// README isn't written either, so the two never say different things.
		const unkept = seat ? keepBeside(questDir, seat) : undefined;
		if (unkept !== undefined) return { ok: false as const, guidance: unkept };
		// Written only when it differs: a README crosses to every machine
		// the quest is shared with, whole, and a write that changes nothing,
		// as a second Journey entry's stamp of the same day is, would still
		// be one more version for another machine's write to clash with.
		if (outText !== text) atomicWriteFile(path, outText);
		if (opts.op && changes.length > 0) {
			recordStructuralOp(
				opts.questsRoot ?? dirname(questDir),
				opts.op,
				changes,
			);
		}
		return {
			ok: true as const,
			fm: seat ? { ...stamped, sessions } : stamped,
			changes,
		};
	});
}

/**
 * Keep a room's sessions beside the README at `questDir`, answering why
 * where they can't be: a file there that can't be read, or an
 * `attachments` that is a link, neither of which is written through.
 */
function keepBeside(questDir: string, seat: SeatSessions): string | undefined {
	try {
		keepSeatSessions(questDir, seat);
		return undefined;
	} catch (err) {
		return `This machine's sessions of the quest couldn't be kept in ${seatSessionsPath(questDir)}: ${whyUnwritten(err)}. Nothing was written.`;
	}
}

/** Whether two lists of sessions would be written alike. */
function sessionsAlike(
	one: readonly QuestSession[],
	other: readonly QuestSession[],
): boolean {
	return (
		JSON.stringify(sessionsToPlain(one)) ===
		JSON.stringify(sessionsToPlain(other))
	);
}

/** Whether two front matters differ in nothing but their sessions. */
function sameButSessions(
	one: QuestFrontMatter,
	other: QuestFrontMatter,
): boolean {
	return (
		JSON.stringify({ ...one, sessions: [] }) ===
		JSON.stringify({ ...other, sessions: [] })
	);
}
