/**
 * Usage: what a session's model calls have taken, said in its presence
 * for the launcher's drawer.
 *
 * The launcher drew no figures for a session, and guessing them from its
 * log would be one more file it reads for every session it lists. So a
 * session says its own, under OpenTelemetry's gen_ai names where there
 * is one: the model asked for and the one that answered, its provider,
 * the tokens of its last call and of today, how full its context is, how
 * many calls it made today and how long the last one took, and what they
 * cost at the prices pi put on them. Spend-watch stays the authority on
 * the bill; these are the session's own reading.
 *
 * Today is the local day. It carries across a reload, a restart and a
 * rollover in the presence the peer takes over; one from an earlier day
 * gives only its last call, and a session that takes over none counts
 * its own log since midnight.
 *
 * A reader on another machine can't tell when that day began: a
 * presence names no time zone, and a day begins up to 26 hours apart
 * across the clocks there are. A spend ledger that takes a session's
 * turns here off the day it says elsewhere guessed, and took a carried
 * session's evening here off its next day there (round 000037 on
 * #2719, B). So a count says the moment it began beside its day.
 */

/** Tokens, in gen_ai's names. */
export interface Tokens {
	readonly "gen_ai.usage.input_tokens": number;
	readonly "gen_ai.usage.output_tokens": number;
	readonly "gen_ai.usage.cache_read.input_tokens": number;
	readonly "gen_ai.usage.cache_creation.input_tokens": number;
}

/** The last model call: when it ended, how long it took, and its first token. */
export interface LastTurn {
	readonly at: string;
	readonly duration_ms: number;
	/** Missing when the call streamed nothing before it ended. */
	readonly first_token_ms?: number;
}

/** A session's usage, as its presence says it. */
export interface SessionUsage {
	/**
	 * The day `today` counts, as YYYY-MM-DD: the local day, or the day
	 * after on a session carried in from a clock ahead of this one.
	 */
	readonly day: string;
	/**
	 * When today's count began, as an ISO time, so no call counted today
	 * was made before it: the day's start on the clock that counts it,
	 * or, for a count begun afresh from a presence carried in from
	 * another day, the moment it was carried in. A count carried in
	 * from a clock ahead that said none says one with its next call:
	 * that call's start where it is the count's first, else the
	 * earliest that day began on any clock. Missing while nothing is
	 * counted in a session that carried none in, from a count begun by
	 * a version before this one, and from one carried in whole from
	 * such a count for this clock's own day.
	 */
	readonly since?: string;
	readonly "gen_ai.request.model"?: string;
	readonly "gen_ai.response.model"?: string;
	readonly "gen_ai.provider.name"?: string;
	readonly last?: Tokens;
	readonly today: Tokens;
	/** Context tokens in use and the window's size, when pi can say. */
	readonly context?: { readonly used: number | null; readonly limit: number };
	readonly turns: { readonly today: number; readonly last?: LastTurn };
	readonly "pi.cost.usd": { readonly last?: number; readonly today: number };
}

/** What a model call's message says of itself, as pi records it. */
export interface CallMessage {
	readonly role: string;
	readonly provider?: string;
	readonly model?: string;
	readonly responseModel?: string;
	readonly usage?: {
		readonly input?: number;
		readonly output?: number;
		readonly cacheRead?: number;
		readonly cacheWrite?: number;
		readonly cost?: { readonly total?: number };
	};
}

const NONE: Tokens = {
	"gen_ai.usage.input_tokens": 0,
	"gen_ai.usage.output_tokens": 0,
	"gen_ai.usage.cache_read.input_tokens": 0,
	"gen_ai.usage.cache_creation.input_tokens": 0,
};

/** The local day a time falls on, as YYYY-MM-DD. */
export function localDay(at: Date): string {
	const month = String(at.getMonth() + 1).padStart(2, "0");
	const day = String(at.getDate()).padStart(2, "0");
	return `${at.getFullYear()}-${month}-${day}`;
}

/** When the local day a time falls on began, as an ISO time. */
function dayBegan(at: Date): string {
	const midnight = new Date(at);
	midnight.setHours(0, 0, 0, 0);
	return midnight.toISOString();
}

/** The widest a clock runs ahead of UTC, so the earliest a day begins anywhere. */
const CLOCKS_AHEAD_MS = 14 * 60 * 60_000;

/**
 * Whether a count for `day` was begun on a clock ahead of this one,
 * which hasn't reached that day yet at `at`: a session carried west
 * to a machine whose date is still the one before. A day no clock has
 * reached at `at` is a slip, not a clock ahead.
 */
function countedAhead(day: string, at: Date): boolean {
	if (day <= localDay(at)) return false;
	return at.getTime() >= earliestStart(day);
}

/** The earliest `day` begins on any clock, in milliseconds. */
function earliestStart(day: string): number {
	return Date.parse(`${day}T00:00:00.000Z`) - CLOCKS_AHEAD_MS;
}

/**
 * When a count for a day a clock ahead began is said to have begun,
 * where it says no beginning itself and a call is counted on to it. A
 * day counted on runs from its start on the clock ahead until this
 * clock passes it, up to fifty hours, and a ledger that hears no
 * beginning takes a day for no longer than one clock's, so the turns
 * made here early in it were counted twice (the round on #2731, A).
 *
 * With nothing counted yet, no call was made before this one, so the
 * count begins with it. This clock's midnight would be a beginning
 * before calls the session counted under this clock's own date, which
 * a ledger would take off this count (the same round, B). With calls
 * counted already, by a version that said no beginning, it can only
 * be said to have begun no earlier than that day did anywhere.
 */
function aheadBegan(usage: SessionUsage, timing: CallTiming): string {
	const called = Math.min(
		timing.startedAt ?? timing.at.getTime(),
		timing.at.getTime(),
	);
	const began = usage.turns.today === 0 ? called : earliestStart(usage.day);
	return new Date(began).toISOString();
}

/** Usage with nothing counted, for a day. */
export function noUsage(day: string): SessionUsage {
	return { day, today: NONE, turns: { today: 0 }, "pi.cost.usd": { today: 0 } };
}

/**
 * Usage carried in from an earlier presence. One that counted another
 * day starts today's counts afresh but keeps the last call, which is no
 * less the last for the day having turned: on 9 November a session
 * reloaded at 02:36 said no last turn at all, so a reader took it as
 * never having made one, and idle since it began (80ECO2 [800fe3db]).
 *
 * The fresh count begins now, not with this clock's day: a session
 * carried here across a date line made calls on the clock it left
 * after this one's midnight, and they are in that machine's count for
 * its own day, not in this one (the round on #2720, C).
 *
 * One that counted a day this clock hasn't reached is carried in whole
 * and counted on under that day: a session carried west arrives on a
 * date it may already have counted, on this machine or another, before
 * it went east. A count begun afresh for that date would be a second
 * one of the same session and day, and the ledger that hears both
 * keeps one row a session and day, the greater, so the lesser's turns
 * were lost (the round on #2722).
 */
export function carriedUsage(
	value: unknown,
	now: Date,
): SessionUsage | undefined {
	if (!isUsage(value)) return undefined;
	const day = localDay(now);
	if (value.day === day || countedAhead(value.day, now)) return value;
	const fresh = noUsage(day);
	const last = value.turns.last;
	return {
		...fresh,
		since: now.toISOString(),
		...(value["gen_ai.request.model"]
			? { "gen_ai.request.model": value["gen_ai.request.model"] }
			: {}),
		...(value["gen_ai.response.model"]
			? { "gen_ai.response.model": value["gen_ai.response.model"] }
			: {}),
		...(value["gen_ai.provider.name"]
			? { "gen_ai.provider.name": value["gen_ai.provider.name"] }
			: {}),
		turns: { today: 0, ...(last ? { last } : {}) },
	};
}

/** How a call went, beside what its message says. */
export interface CallTiming {
	/** When it ended. */
	readonly at: Date;
	/** When it was asked, if seen. */
	readonly startedAt?: number;
	/** When its first token came, if any did. */
	readonly firstTokenAt?: number;
	/** The context pi reports after it. */
	readonly context?: { readonly used: number | null; readonly limit: number };
}

/**
 * Usage with one more model call counted, starting today afresh when the
 * day has turned. A count for a day this clock hasn't reached, carried
 * in from a clock ahead, is counted on under that day until this clock
 * passes it. A message that is not a model call's leaves it as it was.
 */
export function withCall(
	usage: SessionUsage,
	message: CallMessage,
	timing: CallTiming,
): SessionUsage {
	if (message.role !== "assistant" || !message.usage) return usage;
	const ahead = countedAhead(usage.day, timing.at);
	const day = ahead ? usage.day : localDay(timing.at);
	const base = usage.day === day ? usage : noUsage(day);
	// A count keeps the beginning it says: a carry's moment, or its
	// day's start. One this call opens with none said began with its
	// day; one under way that says none was begun by an earlier version,
	// or carried in whole from one, and still says none. One counted on
	// from a clock ahead always says one (`aheadBegan`).
	const unsaid = base.turns.today === 0 ? dayBegan(timing.at) : undefined;
	const since = base.since ?? (ahead ? aheadBegan(base, timing) : unsaid);
	const last = tokensOf(message.usage);
	const cost = message.usage.cost?.total ?? 0;
	const end = timing.at.getTime();
	const started = timing.startedAt;
	return {
		day,
		...(since ? { since } : {}),
		...(message.model ? { "gen_ai.request.model": message.model } : {}),
		"gen_ai.response.model": message.responseModel ?? message.model ?? "",
		...(message.provider ? { "gen_ai.provider.name": message.provider } : {}),
		last,
		today: added(base.today, last),
		...(timing.context ? { context: timing.context } : {}),
		turns: {
			today: base.turns.today + 1,
			...(started === undefined
				? {}
				: {
						last: {
							at: timing.at.toISOString(),
							duration_ms: Math.max(0, end - started),
							...(timing.firstTokenAt === undefined
								? {}
								: {
										first_token_ms: Math.max(0, timing.firstTokenAt - started),
									}),
						},
					}),
		},
		"pi.cost.usd": { last: cost, today: base["pi.cost.usd"].today + cost },
	};
}

/**
 * Today's usage from a session's own log: every model call recorded
 * since local midnight, for a session that carried none in.
 *
 * A session carried west whose presence didn't come with it is counted
 * this way too, under this clock's date, and that count holds the calls
 * it made on the clock ahead since this clock's midnight, which its
 * count there for the day ahead holds as well. A log says when a call
 * was made and not on which clock, and only an ordered carry leaves a
 * note in it, so nothing here can tell those calls apart; a ledger that
 * hears both counts them twice (the round on #2731, C, left open).
 */
export function usageFromLog(
	entries: readonly unknown[],
	now: Date,
): SessionUsage {
	const midnight = new Date(now);
	midnight.setHours(0, 0, 0, 0);
	let usage = noUsage(localDay(now));
	for (const entry of entries) {
		const call = callOf(entry, midnight.getTime());
		if (call) usage = withCall(usage, call.message, { at: call.at });
	}
	return usage;
}

/** A logged model call made at or after `since`, or nothing. */
function callOf(
	entry: unknown,
	since: number,
): { message: CallMessage; at: Date } | undefined {
	if (typeof entry !== "object" || entry === null) return undefined;
	const { type, timestamp, message } = entry as Record<string, unknown>;
	if (type !== "message" || typeof timestamp !== "string") return undefined;
	const at = Date.parse(timestamp);
	if (!Number.isFinite(at) || at < since) return undefined;
	if (typeof message !== "object" || message === null) return undefined;
	const call = message as CallMessage;
	return call.role === "assistant"
		? { message: call, at: new Date(at) }
		: undefined;
}

function tokensOf(usage: NonNullable<CallMessage["usage"]>): Tokens {
	return {
		"gen_ai.usage.input_tokens": usage.input ?? 0,
		"gen_ai.usage.output_tokens": usage.output ?? 0,
		"gen_ai.usage.cache_read.input_tokens": usage.cacheRead ?? 0,
		"gen_ai.usage.cache_creation.input_tokens": usage.cacheWrite ?? 0,
	};
}

function added(one: Tokens, other: Tokens): Tokens {
	return {
		"gen_ai.usage.input_tokens":
			one["gen_ai.usage.input_tokens"] + other["gen_ai.usage.input_tokens"],
		"gen_ai.usage.output_tokens":
			one["gen_ai.usage.output_tokens"] + other["gen_ai.usage.output_tokens"],
		"gen_ai.usage.cache_read.input_tokens":
			one["gen_ai.usage.cache_read.input_tokens"] +
			other["gen_ai.usage.cache_read.input_tokens"],
		"gen_ai.usage.cache_creation.input_tokens":
			one["gen_ai.usage.cache_creation.input_tokens"] +
			other["gen_ai.usage.cache_creation.input_tokens"],
	};
}

function isTokens(value: unknown): value is Tokens {
	if (typeof value !== "object" || value === null) return false;
	const one = value as Record<string, unknown>;
	return Object.keys(NONE).every((key) => typeof one[key] === "number");
}

/** Whether a value read from outside is usage as this version says it. */
export function isUsage(value: unknown): value is SessionUsage {
	if (typeof value !== "object" || value === null) return false;
	const one = value as Record<string, unknown>;
	const turns = one.turns as Record<string, unknown> | undefined;
	const cost = one["pi.cost.usd"] as Record<string, unknown> | undefined;
	return (
		typeof one.day === "string" &&
		isTokens(one.today) &&
		typeof turns?.today === "number" &&
		typeof cost?.today === "number"
	);
}
