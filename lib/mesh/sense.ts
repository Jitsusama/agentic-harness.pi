/**
 * Senses: what a cell wants word of from outside the machine, said in
 * its presence so the node's receptors can watch for it.
 *
 * A cell that waited on a pull request's checks, a review or a merge
 * looked again and again: on 4 December Joel called receptors "super
 * critical" for "anything that we are tempted to poll really that is
 * some sort of media from outside of the system". A sense names a unit
 * (one change, or every change of a repository; a Slack channel, a
 * thread, or one person's mentions) and the fields whose
 * change the cell wants word of, and the node's receptor keeps what it
 * sensed for the cell to read (sensed.ts), so the cell asks once and
 * polls nothing.
 *
 * A sense is one entry of the presence's `wanting` list, beside its
 * wants, of kind `sense`. It is no want: it waits on no person, so it
 * is never the presence's `wants` and marks no session as needing its
 * person. Lowering it is taking the entry out, and it ends with the
 * session.
 *
 * The grammar is mycelium's (its `src/sense.rs` at b1224fc5, J181AW,
 * 4 December),
 * checked here too so a cell is told at once what is wrong with a line
 * rather than reading a refusal later. Which fields a source has is the
 * node's to judge alone, since sources and fields are added there: the
 * Slack source was shaped on 5 December (J181AW's v0), before any node
 * had it, with no change to this grammar, and the cases here hold that
 * its units and what it tells still fit.
 */

/** The kind a sense is said as in a presence's `wanting` list. */
export const SENSE_KIND = "sense";

/** The most senses one cell may hold; the node refuses any past it. */
export const SENSES_MOST = 16;

/** The most bytes a sense's line may be. */
export const SENSE_BYTES = 256;

/** The most bytes a sense's id may be, in visible ASCII. */
const ID_BYTES = 64;

/** The most parts under a unit's source, terms a line, and values a term. */
const MOST = 8;

const SOURCE = /^[a-z]{1,16}$/;
const PART = /^[A-Za-z0-9._][A-Za-z0-9._-]{0,99}$/;
const ONLY_DOTS = /^\.+$/;
const KEY = /^[a-z]{1,16}$/;
const VALUE = /^[A-Za-z0-9._:/()][A-Za-z0-9._\-:/()]{0,99}$/;

/** The term whose values name fields rather than what a field holds. */
const ON = "on";

/** What follows `sense@` in an id: letters, digits and `._:+-`. */
const ID_STAMP = /^[A-Za-z0-9._:+-]+$/;

/** Whether `key` may name a term, or a field a receptor reads. */
export function isSenseKey(key: string): boolean {
	return KEY.test(key);
}

/** Whether `value` may be one value of a term, or of a field read. */
export function isSenseValue(value: string): boolean {
	return VALUE.test(value);
}

/** Whether `id` is one a sense goes by. */
export function isSenseId(id: string): boolean {
	return (
		id.startsWith(`${SENSE_KIND}@`) &&
		id.length <= ID_BYTES &&
		ID_STAMP.test(id.slice(SENSE_KIND.length + 1))
	);
}

/** One thing a cell wants word of, as its presence says it. */
export interface Sense {
	/** `sense@` and when it began; no two in one presence share one. */
	readonly id: string;
	readonly kind: typeof SENSE_KIND;
	/** When it was first said, as an ISO time. */
	readonly since: string;
	/** Its unit and terms, on one line with one space between each. */
	readonly said: string;
	/**
	 * Said for a watch this harness runs (sense-watch.ts), not by the
	 * conversation: the watcher lowers it with its watch, and one left
	 * standing with no watcher, its process killed, is lowered as the
	 * session next starts. A node reads a want's id, kind and said alone.
	 */
	readonly watch?: true;
}

/** A sense's line with one space between its unit and each term. */
function spaced(said: string): string {
	return said.trim().split(/\s+/u).join(" ");
}

/** Why a unit is not one, or nothing when it is. */
export function unitRefusal(unit: string): string | undefined {
	const [source = "", ...parts] = unit.split("/");
	if (!SOURCE.test(source)) {
		return `its unit opens with a source of 1 to 16 lowercase letters, such as changes, and "${source}" is not one`;
	}
	if (parts.length < 1 || parts.length > MOST) {
		return `its unit names 1 to 8 parts after its source, such as changes/HOST/OWNER/NAME/NUMBER, and this names ${parts.length}`;
	}
	const bad = parts.find((part) => !PART.test(part) || ONLY_DOTS.test(part));
	if (bad !== undefined) {
		return `each part of its unit is 1 to 100 letters, digits, dots, underscores and dashes, opening with no dash and not dots alone, and "${bad}" is not`;
	}
	return undefined;
}

/** Why one term is not one, or nothing when it is. */
function termRefusal(term: string, named: Set<string>): string | undefined {
	const at = term.indexOf("=");
	if (at < 0) {
		return `each term after its unit reads key=value,value, and "${term}" has no =`;
	}
	const key = term.slice(0, at);
	if (!KEY.test(key)) {
		return `a term's key is 1 to 16 lowercase letters, and "${key}" is not`;
	}
	if (named.has(key)) return `the key ${key} is named twice`;
	named.add(key);
	const values = term.slice(at + 1).split(",");
	if (values.length > MOST) {
		return `a term holds 1 to 8 values, and ${key} holds ${values.length}`;
	}
	const bad = values.find((value) => !VALUE.test(value));
	if (bad !== undefined) {
		return `a value is 1 to 100 letters, digits and ._-:/(), opening with no dash, and ${key}'s "${bad}" is not`;
	}
	const field =
		key === ON ? values.find((value) => !KEY.test(value)) : undefined;
	if (field !== undefined) {
		return `on names fields, each 1 to 16 lowercase letters, and "${field}" is not one`;
	}
	return undefined;
}

/**
 * Why a sense's line is not one the node would take, or nothing when it
 * reads well: a unit, then at most 8 terms, in at most 256 bytes.
 */
export function senseRefusal(said: string): string | undefined {
	const line = spaced(said);
	if (Buffer.byteLength(line, "utf8") > SENSE_BYTES) {
		return `a sense is at most 256 bytes, and this is ${Buffer.byteLength(line, "utf8")}`;
	}
	const [unit = "", ...terms] = line.split(" ");
	const refused = unitRefusal(unit);
	if (refused !== undefined) return refused;
	if (terms.length > MOST) {
		return `a sense holds at most 8 terms, and this holds ${terms.length}`;
	}
	const named = new Set<string>();
	for (const term of terms) {
		const why = termRefusal(term, named);
		if (why !== undefined) return why;
	}
	return undefined;
}

/**
 * The sense `said` makes beside those `standing`, begun `now`, or why
 * it makes none: its line is malformed, it is said already, or the cell
 * holds its most. Its stamp is moved on a millisecond past any standing
 * sense's, so its id is its own.
 */
export function senseOf(
	said: string,
	now: Date,
	standing: readonly Sense[],
): Sense | string {
	const refused = senseRefusal(said);
	if (refused !== undefined) return refused;
	const line = spaced(said);
	const same = standing.find((one) => one.said === line);
	if (same !== undefined) return `it is wanted already, as ${same.id}`;
	if (standing.length >= SENSES_MOST) {
		return `a cell holds at most ${SENSES_MOST} senses, and this one holds ${standing.length}; drop one first`;
	}
	const taken = new Set(standing.map((one) => one.id));
	let at = now.getTime();
	while (taken.has(senseId(new Date(at).toISOString()))) at += 1;
	const since = new Date(at).toISOString();
	return { id: senseId(since), kind: SENSE_KIND, since, said: line };
}

/** The id a sense begun then goes by. */
function senseId(since: string): string {
	return `${SENSE_KIND}@${since}`;
}

/** A sense read from outside, or nothing when it is not one. */
export function senseFrom(value: unknown): Sense | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { id, kind, since, said, watch } = value as Record<string, unknown>;
	if (kind !== SENSE_KIND) return undefined;
	if (typeof id !== "string" || typeof since !== "string") return undefined;
	if (typeof said !== "string" || senseRefusal(said) !== undefined) {
		return undefined;
	}
	const at = Date.parse(since);
	if (!isSenseId(id) || !Number.isFinite(at)) return undefined;
	// The time is said again as this harness writes one, never as found.
	return {
		id,
		kind: SENSE_KIND,
		since: new Date(at).toISOString(),
		said: spaced(said),
		...(watch === true ? { watch: true as const } : {}),
	};
}

/**
 * The senses a presence's `wanting` list holds, any other entry passed
 * over, and no more than a cell may hold: the node reads only the first
 * 32 entries of the kind whatever becomes of each, so a list is never
 * left with one it would refuse ahead of one it would take.
 */
export function sensesIn(wanting: unknown): Sense[] {
	if (!Array.isArray(wanting)) return [];
	const seen = new Set<string>();
	return wanting
		.flatMap((one) => {
			const sense = senseFrom(one);
			if (!sense || seen.has(sense.id)) return [];
			seen.add(sense.id);
			return [sense];
		})
		.slice(0, SENSES_MOST);
}
