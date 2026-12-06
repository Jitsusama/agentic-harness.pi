/**
 * What a row of a quest's run table is (`shared-runs.ts`): the checks
 * a value passes to be read as a run, and the tighter one a table a
 * worker sent home is held to (`runs-outbox.ts`).
 *
 * A row says how a run did and what it cost, in words held to one
 * line each and numbers from nought up, and for a review round's the
 * change it read, by its repository's key and its id. Nothing else a
 * file says of a run is kept.
 */

import type {
	RunChange,
	RunCost,
	RunRecord,
	RunTokens,
} from "../../core/observability/types.ts";
import { isRecord } from "../record.ts";

/** The longest a row's word (an id, a model, a persona) may be. */
export const SHARED_RUN_WORD_MOST = 200;

const VERIFIED = new Set(["passed", "failed", "none"]);

/** A whole number from nought up, as a count is. */
export function isCount(value: unknown): value is number {
	return Number.isSafeInteger(value) && (value as number) >= 0;
}

/** A number from nought up that is a number, as a cost or a time is. */
function isAmount(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** What no word of a row may hold: it is said on a line of its own. */
const UNSHOWN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/**
 * A row's word: text no longer than a word may be, empty or not, that
 * holds nothing which could end the line it is said on.
 */
function isWord(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length <= SHARED_RUN_WORD_MOST &&
		!UNSHOWN.test(value)
	);
}

/** The letters every word of a table a worker sent home is made of. */
const PLAIN = /^[A-Za-z0-9._\-/:]*$/;

/** A name of those letters alone, as a change's repository and id are. */
function isPlainName(value: unknown): value is string {
	return isName(value) && PLAIN.test(value);
}

/** A word that names something, so never empty. */
function isName(value: unknown): value is string {
	return isWord(value) && value !== "";
}

/** The letters a run's id is made of, and how long one may be. */
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/**
 * A run's id: a round's, a fleet's or an advisor's, each letters,
 * digits, dots, dashes and underscores. It is the one word of another
 * machine's row a reader is shown and asked to pass back, so it is no
 * sentence (the round on #2737, C).
 */
function isRunId(value: unknown): value is string {
	return typeof value === "string" && RUN_ID.test(value);
}

/** A run's five amounts, by channel and in all, or undefined. */
function amountsIn(value: unknown): RunTokens | RunCost | undefined {
	if (!isRecord(value)) return undefined;
	const { input, output, cacheRead, cacheWrite, total } = value;
	return isAmount(input) &&
		isAmount(output) &&
		isAmount(cacheRead) &&
		isAmount(cacheWrite) &&
		isAmount(total)
		? { input, output, cacheRead, cacheWrite, total }
		: undefined;
}

/**
 * The change `value` names, its repository's key and its id and no
 * more, or undefined where it names none in the letters a table sent
 * home may hold. A row is a run with or without one, so a change said
 * any other way costs the row only its change. So does one whose
 * repository is keyed `local:`, which is a folder on its writer: a
 * row says no folder, whoever wrote it.
 */
function changeIn(value: unknown): RunChange | undefined {
	if (!isRecord(value)) return undefined;
	const { repo, id } = value;
	if (!isPlainName(repo) || !isPlainName(id)) return undefined;
	return repo.startsWith("local:") ? undefined : { repo, id };
}

/**
 * The run `value` is, with what a file may say of one and nothing
 * else, or undefined where it is no run.
 */
export function sharedRunIn(value: unknown): RunRecord | undefined {
	if (!isRecord(value)) return undefined;
	const tokens = value.tokens === null ? null : amountsIn(value.tokens);
	const cost = value.cost === null ? null : amountsIn(value.cost);
	const { runId, subagentId, kind, model, persona, verifyOutcome } = value;
	const { retriesToValid, warningCount, exitCode, startedAt } = value;
	const thinkingLevel = value.thinkingLevel ?? null;
	const sessionId = value.sessionId ?? null;
	const endedAt = value.endedAt ?? null;
	const change = changeIn(value.change);
	if (
		!isRunId(runId) ||
		!isName(subagentId) ||
		!isName(kind) ||
		!isWord(model) ||
		!isWord(persona) ||
		typeof verifyOutcome !== "string" ||
		!VERIFIED.has(verifyOutcome) ||
		!isCount(retriesToValid) ||
		!isCount(warningCount) ||
		!Number.isSafeInteger(exitCode) ||
		tokens === undefined ||
		cost === undefined ||
		!isAmount(startedAt) ||
		!(thinkingLevel === null || isWord(thinkingLevel)) ||
		!(sessionId === null || isWord(sessionId)) ||
		!(endedAt === null || isAmount(endedAt))
	) {
		return undefined;
	}
	return {
		runId,
		subagentId,
		kind,
		model,
		persona,
		verifyOutcome: verifyOutcome as RunRecord["verifyOutcome"],
		retriesToValid,
		warningCount,
		exitCode: exitCode as number,
		tokens,
		cost,
		startedAt,
		thinkingLevel,
		// Its subagents' sessions are the writer's own, and none is kept.
		subagentSessionIds: null,
		sessionId,
		endedAt,
		...(change === undefined ? {} : { change }),
	};
}

/**
 * Whether every word of `run` is of the letters a table sent home
 * may hold, and every number of it none below nought: a worker's file
 * is a stranger's, so none of it is free text (HBZALA's ruling on the
 * outbox, 4 December). Every value of the row is asked, whatever its
 * field: until then seven fields were listed by hand, so a string in
 * a field added later would have reached home unasked (the round on
 * #2791, E).
 *
 * An exit code is the one number that may be below nought, as any
 * whole one: a member whose file says none, and a subagent that
 * never started, are recorded at -1, and a rule that refused it left
 * such a room's whole table unread at home (the hold on #2795).
 */
export function isPlain(run: RunRecord): boolean {
	return Number.isSafeInteger(run.exitCode) && plain({ ...run, exitCode: 0 });
}

/** Whether `value`, and every value within it, is one a table sent home may hold. */
function plain(value: unknown): boolean {
	if (value === null || typeof value === "boolean") return true;
	if (typeof value === "string") {
		return value.length <= SHARED_RUN_WORD_MOST && PLAIN.test(value);
	}
	if (typeof value === "number") return Number.isFinite(value) && value >= 0;
	if (Array.isArray(value)) return value.every(plain);
	return isRecord(value) && Object.values(value).every(plain);
}
