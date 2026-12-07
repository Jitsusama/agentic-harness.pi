/**
 * How a hosted conversation's log differs from plain pi's of the same
 * turns, with each side's own folders, times and ids made labels first,
 * as the parity suite does, and what differs on every run told apart
 * from what differs in substance.
 */
import { estimateTokens } from "@earendil-works/pi-coding-agent";
import { ANSWER_FIRST_MESSAGE } from "../../../extensions/job-workflow/answer-first.ts";
import { PARK_WOKE } from "../../../extensions/park-workflow/woke.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import {
	alignedEvents,
	type Difference,
	normalise,
} from "../parity/compare.ts";

/** How one conversation's two logs differ. */
export interface Parity {
	/** Set when a restart cut the conversation, so its custom entries went uncompared. */
	readonly customsLeftOut?: true;
	readonly entries: { readonly hosted: number; readonly plain: number };
	/** How many lines typed into a run each side recorded (recordsTypedLine). */
	readonly typedLines: { readonly hosted: number; readonly plain: number };
	/** How many times each side said it woke from a park (saysWake). */
	readonly wakesSaid: { readonly hosted: number; readonly plain: number };
	readonly differences: number;
	/** How many differ at each place, its entry's index left out. */
	readonly where: Readonly<Record<string, number>>;
	/** How many differ at a place that doesn't differ on every run. */
	readonly unexpected: number;
	/** The first few, for the report, those of substance first. */
	readonly first: readonly Difference[];
}

/**
 * Places a hosted log and plain pi's differ at on every run, by what
 * each side is: where an entry came from, a job's own id, the journal's
 * trace of the call that wrote it, and the entry a compaction keeps from,
 * named by an id each side draws at random.
 */
const EVERY_RUN = [
	/\.data\.source$/,
	/\.data\.workItemId$/,
	/\.data\.journal\.last\./,
	/\.firstKeptEntryId$/,
];

/**
 * Values a hosted log and plain pi's differ by on every run at a place
 * that otherwise counts: pi's interactive mode, which a hosted viewer
 * types into, names an aborted answer's error itself, where RPC mode
 * keeps the provider's.
 */
const EVERY_RUN_VALUES = [
	{
		place: /\.message\.errorMessage$/,
		expected: "Request aborted",
		actual: "Operation aborted",
	},
];

/**
 * Whether an entry records a line typed into a run (job-workflow's
 * answer-first.ts). A hosted viewer types its steer, so the hosted log
 * holds one for each; plain pi is sent its steer by a client, and holds
 * none. Left out of the hosted side alone, so one plain pi wrote is a
 * difference in substance, and counted on both for the soak to hold the
 * hosted side to its steers.
 */
function recordsTypedLine(entry: Readonly<Record<string, unknown>>): boolean {
	return entry.type === "custom" && entry.customType === ANSWER_FIRST_MESSAGE;
}

/**
 * Whether an entry is what a session says as it starts again after a
 * park (park-workflow's woke.ts). The soak parks every hosted
 * conversation at a checkpoint and wakes it again, so the hosted log
 * holds one for each wake that started it by the time the log is read;
 * plain pi is never parked, and holds none. Left out of the hosted
 * side alone, restarted or not, so one plain pi wrote is a difference
 * in substance, and counted on both for the soak to hold the hosted
 * side to its wakes.
 */
function saysWake(entry: Readonly<Record<string, unknown>>): boolean {
	return entry.type === "custom_message" && entry.customType === PARK_WOKE;
}

/**
 * Where a compaction says what it had before it: the tokens in its
 * context, and the messages it dropped before they were tagged.
 */
const COMPACTION_HELD =
	/^events\[(\d+):compaction\]\.(tokensBefore|details\.contributions\.selection\.untagged)$/;

/** What the wakes said before one compaction add to what it had. */
interface WakesBefore {
	/** The messages more it dropped untagged: one, or none. */
	readonly messages: number;
	/** The tokens more it had in its context. */
	readonly tokens: number;
}

/**
 * Whether an entry is an answer whose provider counted the context it
 * was given: pi takes no count from one aborted or failed.
 */
function isCountedAnswer(entry: Readonly<Record<string, unknown>>): boolean {
	if (entry.type !== "message" || !isRecord(entry.message)) return false;
	const { role, stopReason } = entry.message;
	return (
		role === "assistant" && stopReason !== "aborted" && stopReason !== "error"
	);
}

/**
 * For each compaction of a hosted log in turn, what the wakes said
 * before it add to what it had. A hosted conversation holds what it
 * said as it woke in its context, where plain pi, never parked, holds
 * nothing, and pi reads that context two ways as it compacts.
 *
 * Its tokens are the last counted answer's, as the provider counted
 * them, and an estimate of what was said since. So each wake said
 * since the last counted answer adds pi's estimate of it, and one an
 * answer came after adds nothing: the soak's provider counts every
 * request the same. The estimate is the tree's pi's, where the host's
 * pi does the compacting: both take a message of words alone as a
 * quarter of its letters, and soak-woken.test.ts fails if they part.
 *
 * The soak keeps no recent tokens, so pi keeps from the last thing
 * said and drops the rest: from the last answer on plain pi, and from
 * the wake where a wake was said after it, which drops that answer.
 * So a wake that is the last thing said adds one message dropped
 * untagged, never its own entry, which that count leaves out. The
 * soak's answers all have words to tag; one with none before a wake
 * would be allowed here and add nothing there.
 *
 * A compaction leaves a summary and what it kept, with no counted
 * answer a wake follows, so one straight after it is allowed nothing:
 * the soak's script never types one, and a person reads what it says.
 */
function wakesBeforeEach(
	hosted: readonly Readonly<Record<string, unknown>>[],
): WakesBefore[] {
	const each: WakesBefore[] = [];
	let messages = 0;
	let tokens = 0;
	for (const entry of hosted) {
		if (entry.type === "compaction") {
			each.push({ messages, tokens });
			// What a wake added is in the summary now: the next starts from here.
			messages = 0;
			tokens = 0;
		} else if (saysWake(entry)) {
			messages = 1;
			if (typeof entry.content === "string")
				tokens += estimateTokens({
					role: "custom",
					customType: PARK_WOKE,
					content: entry.content,
					display: false,
					timestamp: 0,
				});
		} else if (entry.type === "message") {
			messages = 0;
			if (isCountedAnswer(entry)) tokens = 0;
		}
	}
	return each;
}

/** Where a message's words are, whether said whole or as a part. */
const MESSAGE_TEXT = /\.message\.content(\[\d+\]\.text)?$/;

/**
 * How long a background job took, as its report says it
 * (lib/jobs/hand-off.ts, `status` and `spoken`): "exited 0 after 1
 * second", "failed after 2 minutes 5s". The time is the machine's, a
 * loaded one taking a second longer, so two reports alike but for it
 * are the same report; what ran, how it ended and what it said still count.
 */
const JOB_ELAPSED =
	/\b(exited -?\d+|failed|finished) after (?:\d+ seconds?|\d+ minutes?(?: \d+s)?)/g;

/** A message's words, each job report's elapsed time made one label. */
function withoutElapsed(text: string): string {
	return text.replace(JOB_ELAPSED, "$1 after <elapsed>");
}

/** Whether a difference is a message's words differing only by a job's elapsed time. */
function differsByElapsed(one: Difference): boolean {
	return (
		MESSAGE_TEXT.test(one.path) &&
		typeof one.expected === "string" &&
		typeof one.actual === "string" &&
		withoutElapsed(one.expected) === withoutElapsed(one.actual)
	);
}

/** How many differences a parity report names. */
const FIRST_DIFFERENCES = 10;

/**
 * How a hosted conversation's log differs from plain pi's, each side's
 * own folder made the label `<root>` first, by each of its `roots` in
 * turn: a seal's link before the real folder pi names, since the link's
 * path is the folder's with a letter added. Entries are aligned by type,
 * as the parity suite aligns events, so one extra entry reads as one;
 * and each entry's own id, its parent's and its time are left out, since
 * a shifted id would make every later one differ. A conversation a
 * restart cut mid-turn is `restarted`: the host keeps its own records of
 * the restart and the turn it carried on, which plain pi, never
 * restarted, has none of, so both sides' custom entries are left out and
 * its messages alone compared. The record of a line typed into a run
 * (recordsTypedLine) and what a session says as it wakes (saysWake) are
 * left out of the hosted side always, and a hosted compaction has more
 * before it by just what the wakes before it add (wakesBeforeEach).
 */
export function parityOf(
	hosted: readonly Record<string, unknown>[],
	plain: readonly Record<string, unknown>[],
	roots: {
		readonly hosted: readonly string[];
		readonly plain: readonly string[];
	},
	restarted = false,
): Parity {
	const comparable = (
		log: readonly Record<string, unknown>[],
		folders: readonly string[],
		isHosted = false,
	) => {
		const own = (entry: Readonly<Record<string, unknown>>) =>
			isHosted && (recordsTypedLine(entry) || saysWake(entry));
		const kept = log.filter(
			(entry) => !own(entry) && !(restarted && entry.type === "custom"),
		);
		const labelled = normalise(
			kept.map(withoutPlace),
			folders.map((folder): readonly [string, string] => [folder, "<root>"]),
		);
		return Array.isArray(labelled) ? labelled : [];
	};
	const plainEvents = comparable(plain, roots.plain);
	const found = alignedEvents(
		plainEvents,
		comparable(hosted, roots.hosted, true),
	);
	const wakes = wakesBeforeEach(hosted);
	// A difference names plain pi's entry, so its compaction is found by
	// how many came before it, and the hosted log's by the same count.
	const addedByWakes = ({ path, expected, actual }: Difference) => {
		const [, index, place] = COMPACTION_HELD.exec(path) ?? [];
		if (index === undefined) return false;
		if (typeof expected !== "number" || typeof actual !== "number")
			return false;
		const before = wakes.at(
			plainEvents
				.slice(0, Number(index))
				.filter((one) => isRecord(one) && one.type === "compaction").length,
		);
		const added = place === "tokensBefore" ? before?.tokens : before?.messages;
		return actual !== expected && actual - expected === added;
	};
	const where: Record<string, number> = {};
	for (const { path } of found) {
		const place = path.replace(/\[\d+(:|\])/g, "[$1");
		where[place] = (where[place] ?? 0) + 1;
	}
	const everyRun = (one: Difference) =>
		EVERY_RUN.some((place) => place.test(one.path)) ||
		EVERY_RUN_VALUES.some(
			({ place, expected, actual }) =>
				place.test(one.path) &&
				one.expected === expected &&
				one.actual === actual,
		) ||
		differsByElapsed(one) ||
		addedByWakes(one);
	const unexpected = found.filter((one) => !everyRun(one));
	return {
		...(restarted ? { customsLeftOut: true } : {}),
		entries: { hosted: hosted.length, plain: plain.length },
		typedLines: {
			hosted: hosted.filter(recordsTypedLine).length,
			plain: plain.filter(recordsTypedLine).length,
		},
		wakesSaid: {
			hosted: hosted.filter(saysWake).length,
			plain: plain.filter(saysWake).length,
		},
		differences: found.length,
		where,
		unexpected: unexpected.length,
		first: [...unexpected, ...found.filter(everyRun)].slice(
			0,
			FIRST_DIFFERENCES,
		),
	};
}

/**
 * An entry without its id, its parent's id and its time, and a message
 * without the id the soak's provider numbers its answers by, which runs
 * on across both sides.
 */
function withoutPlace(
	entry: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
	const { id: _id, parentId: _parent, timestamp: _time, ...rest } = entry;
	if (!isRecord(rest.message)) return rest;
	const { responseId: _response, ...message } = rest.message;
	return { ...rest, message };
}
