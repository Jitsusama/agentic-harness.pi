/**
 * Where each change a quest's sessions proposed stands on its host,
 * kept beside the record of what they proposed, and the count made of
 * them: how many are on trunk, of how many.
 *
 * A quest's Landed line was whatever its session last said, so "where
 * are we at" was answered only when a session took a turn to say it,
 * and a change merged by a queue, from another machine or on its
 * host's own page moved no line at all. The record of what a quest
 * proposed (own-changes.ts) already names every change; this keeps how
 * each stands, read from its host on a clock by one session at a time,
 * so the count moves with no session's turn.
 *
 * How a change stands is a file beside the one that keeps the change,
 * written whole each read. It is no `.json`, so the record's own
 * readers and a rollover's carry pass it by. An answer never replaces a
 * newer one, nor one that settled the change, so two asks in flight
 * leave what the later ask read.
 *
 * Only a change merged onto its repository's trunk is settled, and
 * never asked of again. An open one is asked of every turn. One
 * closed, which its author may open again, and one merged that its
 * host didn't place, are asked of again each hour. One its host gave
 * no answer for keeps why, beside what was last read of it, and waits a
 * turn longer each time, so a change no host knows neither holds the
 * others back nor is asked of every turn for good.
 *
 * A change merged onto another branch isn't on trunk by that. It counts
 * as on trunk once the change whose branch it went into, among the same
 * quest's, is on trunk and merged no earlier than it did; until then,
 * and where no such change is known or a host says no times, the count
 * says it merged beneath another.
 */

import { readFileSync } from "node:fs";
import { isRecord } from "../../internal/record.ts";
import { writeWhole } from "../../internal/write-whole.ts";
import { type PullRef, pullOf } from "./github.ts";
import { changeKeptIn, proposedFiles } from "./own-changes.ts";

/** The version of a kept standing's shape. */
const STANDS_VERSION = 1;

/** The most pull requests one ask of GitHub names. */
export const MOST_PULLS_ASKED = 50;

/** The most changes on other hosts one turn asks of. */
export const MOST_ASKED_ELSEWHERE = 10;

/** A turn of the ask: how long a change given no answer waits, a try. */
export const UNANSWERED_WAIT_MS = 5 * 60_000;

/** The most turns a change given no answer waits between two tries. */
const MOST_TURNS_WAITED = 12;

/** How long a change closed, or merged and not placed, waits to be asked of again. */
export const SLOW_ASK_MS = 60 * 60_000;

/** The most characters of why a host gave no answer that are kept. */
const MOST_WHY = 160;

/** What a host with no word of its trunk is taken to call one. */
const TRUNKS: ReadonlySet<string> = new Set(["main", "master", "trunk"]);

/** How a change stands on its host, as last read. */
export interface Stands {
	readonly state: "open" | "merged" | "closed";
	/** When the ask that read it began, in milliseconds. */
	readonly readAt: number;
	/** When it merged, in milliseconds, where its host says. */
	readonly mergedAt?: number;
	/** Whether what it merged onto is its repository's trunk. */
	readonly onTrunk?: boolean;
	/** The branch it merges into, where its host says. */
	readonly base?: string;
	/** The branch that holds it, where its host says. */
	readonly head?: string;
}

/** A host asked of a change and giving no answer for it. */
export interface Unanswered {
	/** When the last such ask began, in milliseconds. */
	readonly at: number;
	/** How many asks running went unanswered. */
	readonly tries: number;
	readonly why: string;
}

/** What is kept beside a change: how it stands, and an ask unanswered since. */
interface Kept {
	readonly stands?: Stands;
	readonly unanswered?: Unanswered;
}

/** A change a quest's sessions proposed, and how it stands where read. */
export interface OwnChange extends Kept {
	readonly url: string;
	/** The file that keeps the change. */
	readonly file: string;
}

/** The file a change's standing is kept in, beside the change's own. */
function standsFile(file: string): string {
	return file.replace(/\.json$/, ".state");
}

/** A time as kept: a number a date holds. */
function time(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value)
		? value
		: undefined;
}

/** A branch's name as kept, or none. */
function branch(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== ""
		? value.trim()
		: undefined;
}

/** The standing among what a file keeps, or none where it holds none whole. */
function standsIn(parsed: Record<string, unknown>): Stands | undefined {
	const { state } = parsed;
	const readAt = time(parsed.readAt);
	if (state !== "open" && state !== "merged" && state !== "closed") {
		return undefined;
	}
	if (readAt === undefined) return undefined;
	const mergedAt = time(parsed.mergedAt);
	const base = branch(parsed.base);
	const head = branch(parsed.head);
	return {
		state,
		readAt,
		...(mergedAt === undefined ? {} : { mergedAt }),
		...(typeof parsed.onTrunk === "boolean" ? { onTrunk: parsed.onTrunk } : {}),
		...(base === undefined ? {} : { base }),
		...(head === undefined ? {} : { head }),
	};
}

/** The unanswered ask among what a file keeps, or none. */
function unansweredIn(parsed: Record<string, unknown>): Unanswered | undefined {
	const kept = parsed.unanswered;
	if (!isRecord(kept)) return undefined;
	const at = time(kept.at);
	const tries = time(kept.tries);
	if (at === undefined || tries === undefined) return undefined;
	return { at, tries, why: typeof kept.why === "string" ? kept.why : "" };
}

/** What a file keeps beside its change: nothing where it is missing or torn. */
function readKept(file: string): Kept {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(standsFile(file), "utf8"));
	} catch {
		// Never read, or a write that never finished: unread, asked again.
		return {};
	}
	if (!isRecord(parsed)) return {};
	const stands = standsIn(parsed);
	const unanswered = unansweredIn(parsed);
	return {
		...(stands === undefined ? {} : { stands }),
		...(unanswered === undefined ? {} : { unanswered }),
	};
}

/** Whether a change's host need never be asked of it again. */
function settled(stands: Stands | undefined): boolean {
	return stands?.state === "merged" && stands.onTrunk === true;
}

/**
 * The settled changes read so far, by the file that keeps each: one
 * never changes again, and every session reads its quest's record each
 * half minute, so each is read from disk once a process.
 */
const SETTLED = new Map<string, OwnChange>();

/** The most settled changes remembered before they are read afresh. */
const MOST_REMEMBERED = 2_000;

/**
 * Every change kept as proposed under `owner`, with how each stands. A
 * record that is there and can't be listed throws (own-changes.ts).
 */
export function ownChanges(dir: string, owner: string): OwnChange[] {
	return proposedFiles(dir, owner).flatMap((file) => {
		const remembered = SETTLED.get(file);
		if (remembered) return [remembered];
		const url = changeKeptIn(file);
		if (url === undefined) return [];
		const change: OwnChange = { url, file, ...readKept(file) };
		if (settled(change.stands)) {
			if (SETTLED.size >= MOST_REMEMBERED) SETTLED.clear();
			SETTLED.set(file, change);
		}
		return [change];
	});
}

/** Write what is kept beside a change, whole. */
function keep(file: string, kept: Kept): void {
	writeWhole(
		standsFile(file),
		`${JSON.stringify({
			v: STANDS_VERSION,
			...kept.stands,
			...(kept.unanswered ? { unanswered: kept.unanswered } : {}),
		})}\n`,
	);
}

/**
 * Keep how `change` stands, in place of what was kept: unless what is
 * kept settled it, or was read by an ask that began later, since an
 * answer in flight as the change merged would put it back to open.
 */
export function keepStands(
	change: Pick<OwnChange, "file">,
	stands: Stands,
): void {
	const kept = readKept(change.file);
	if (settled(kept.stands)) return;
	if (kept.stands && kept.stands.readAt > stands.readAt) return;
	const later =
		kept.unanswered && kept.unanswered.at > stands.readAt
			? { unanswered: kept.unanswered }
			: {};
	keep(change.file, { stands, ...later });
}

/**
 * Keep that the ask of `change` begun `at` got no answer, and `why`,
 * beside how it last stood: one more try unanswered. A settled change
 * keeps none, nor does one an ask begun later already read.
 */
export function keepUnanswered(
	change: Pick<OwnChange, "file">,
	at: number,
	why: string,
): void {
	const kept = readKept(change.file);
	if (settled(kept.stands)) return;
	if (kept.stands && kept.stands.readAt > at) return;
	if (kept.unanswered && kept.unanswered.at > at) return;
	const [line = ""] = why.trim().split("\n");
	keep(change.file, {
		...(kept.stands ? { stands: kept.stands } : {}),
		unanswered: {
			at,
			tries: (kept.unanswered?.tries ?? 0) + 1,
			why: line.slice(0, MOST_WHY),
		},
	});
}

/** Whether the newest ask of a change went unanswered. */
function unansweredNow(
	change: Kept,
): change is Kept & { unanswered: Unanswered } {
	return (
		change.unanswered !== undefined &&
		(change.stands === undefined || change.unanswered.at > change.stands.readAt)
	);
}

/** When a change was last asked of, answered or not; never, as the earliest. */
function lastAsked(change: Kept): number {
	return Math.max(
		change.stands?.readAt ?? Number.NEGATIVE_INFINITY,
		change.unanswered?.at ?? Number.NEGATIVE_INFINITY,
	);
}

/** How long a change waits, from its last ask, to be asked of again. */
function waits(change: Kept): number {
	if (unansweredNow(change)) {
		return (
			Math.min(change.unanswered.tries, MOST_TURNS_WAITED) * UNANSWERED_WAIT_MS
		);
	}
	if (change.stands === undefined || change.stands.state === "open") return 0;
	return SLOW_ASK_MS;
}

/** The changes to ask their hosts of on one turn. */
export interface Due {
	/** GitHub's, asked in one query. */
	readonly pulls: readonly (OwnChange & { readonly pull: PullRef })[];
	/** Every other host's, asked a change at a time. */
	readonly elsewhere: readonly OwnChange[];
}

/**
 * The changes to ask of at `now`: each whose wait has passed, the one
 * asked longest ago first and those never asked before any, so every
 * one is asked in its turn however many there are. A settled change is
 * never among them.
 */
export function dueToAsk(changes: readonly OwnChange[], now: number): Due {
	const due = changes
		.filter(
			(change) =>
				!settled(change.stands) && now - lastAsked(change) >= waits(change),
		)
		.sort((a, b) => lastAsked(a) - lastAsked(b));
	const pulls: (OwnChange & { pull: PullRef })[] = [];
	const elsewhere: OwnChange[] = [];
	for (const change of due) {
		const pull = pullOf(change.url);
		if (pull) pulls.push({ ...change, pull });
		else if (/^https?:\/\//.test(change.url.trim())) elsewhere.push(change);
	}
	return {
		pulls: pulls.slice(0, MOST_PULLS_ASKED),
		elsewhere: elsewhere.slice(0, MOST_ASKED_ELSEWHERE),
	};
}

/** The name a query asks one pull request under, by its place among those asked. */
function aliasOf(at: number): string {
	return `p${at}`;
}

/** One GraphQL query asking how each pull request stands, and its trunk. */
export function ownQueryFor(pulls: readonly PullRef[]): string {
	const asked = pulls.map(
		(pull, at) =>
			`${aliasOf(at)}: repository(owner: ${JSON.stringify(pull.owner)}, name: ${JSON.stringify(pull.repo)}) { defaultBranchRef { name } pullRequest(number: ${pull.number}) { state mergedAt baseRefName headRefName } }`,
	);
	return `query { ${asked.join(" ")} }`;
}

/** A value as an object whose fields may be read, or none. */
function fields(value: unknown): Record<string, unknown> | undefined {
	return isRecord(value) ? value : undefined;
}

/** What a host said of one change asked of: how it stands, or why nothing. */
export type Answered = Stands | { readonly why: string };

/** Whether a host said how the change stands. */
export function saidStands(answered: Answered): answered is Stands {
	return "state" in answered;
}

/** What an answer with no word of a change says of it. */
export const NO_ANSWER = "its host gave no answer for it";

/** Why GitHub answered nothing for each name asked under, where it said. */
function whyNot(answer: unknown): Map<string, string> {
	const errors = fields(answer)?.errors;
	const said = new Map<string, string>();
	if (!Array.isArray(errors)) return said;
	for (const error of errors) {
		const path = fields(error)?.path;
		const message = fields(error)?.message;
		const [name] = Array.isArray(path) ? path : [];
		if (
			typeof name === "string" &&
			typeof message === "string" &&
			!said.has(name)
		)
			said.set(name, message);
	}
	return said;
}

/**
 * What GitHub's answer to {@link ownQueryFor} says of each of `count`
 * pull requests asked of at `now`, in the order asked: how it stands,
 * or why nothing where GitHub answered nothing for it.
 */
export function standsFrom(
	count: number,
	answer: unknown,
	now: number,
): Answered[] {
	const data = fields(fields(answer)?.data);
	const refused = whyNot(answer);
	return Array.from({ length: count }, (_, at): Answered => {
		const repository = fields(data?.[aliasOf(at)]);
		const pull = fields(repository?.pullRequest);
		const nothing = { why: refused.get(aliasOf(at)) ?? NO_ANSWER };
		if (!pull) return nothing;
		const base = branch(pull.baseRefName);
		const head = branch(pull.headRefName);
		const named = {
			...(base === undefined ? {} : { base }),
			...(head === undefined ? {} : { head }),
		};
		if (pull.state === "CLOSED") {
			return { state: "closed", readAt: now, ...named };
		}
		if (pull.state === "OPEN") return { state: "open", readAt: now, ...named };
		if (pull.state !== "MERGED") return nothing;
		const merged =
			typeof pull.mergedAt === "string"
				? Date.parse(pull.mergedAt)
				: Number.NaN;
		const trunk = branch(fields(repository?.defaultBranchRef)?.name);
		return {
			state: "merged",
			readAt: now,
			...(Number.isFinite(merged) ? { mergedAt: merged } : {}),
			...(trunk !== undefined && base !== undefined
				? { onTrunk: base === trunk }
				: {}),
			...named,
		};
	});
}

/**
 * How a change stands from what another host's provider read of it:
 * its state, and the branches it merges from and into. Such a host
 * says nothing here of which branch is its trunk or of when a change
 * merged, so a merge onto a branch by one of trunk's usual names counts
 * as on trunk, one onto any other as beneath it, and one onto a branch
 * not named is left unplaced, counted as on trunk and asked of again.
 */
export function standsOf(
	read: {
		readonly state: Stands["state"];
		readonly base?: string;
		readonly head?: string;
	},
	now: number,
): Stands {
	const base = branch(read.base);
	const head = branch(read.head);
	return {
		state: read.state,
		readAt: now,
		...(read.state === "merged" && base !== undefined
			? { onTrunk: TRUNKS.has(base) }
			: {}),
		...(base === undefined ? {} : { base }),
		...(head === undefined ? {} : { head }),
	};
}

/** The count of a quest's changes. */
export interface Tally {
	/** The changes proposed, without those closed unmerged. */
	readonly proposed: number;
	/** Those on trunk. */
	readonly onMain: number;
	/** When the newest of those landed, in milliseconds. */
	readonly last?: number;
	/** That time is when it was read as landed, its host saying no time. */
	readonly lastSeen?: boolean;
	/** Those merged onto a branch not known to have reached trunk. */
	readonly beneath: number;
	/** Those no host was yet asked of. */
	readonly unread: number;
	/** Those whose host gave no answer at the newest ask. */
	readonly unanswered: number;
	/** When the open one read longest ago was read, in milliseconds. */
	readonly readAt?: number;
}

/** When a change reached trunk, and whether that is only when it was read so. */
interface Landing {
	readonly at: number;
	readonly seen: boolean;
}

/** The repository a change is in, as far as its URL says. */
function repositoryOf(url: string): string {
	const pull = pullOf(url);
	if (pull) return `github.com/${pull.owner}/${pull.repo}`;
	return url.trim().replace(/\/[^/]*\/?$/, "");
}

/** What names a branch among a quest's changes: its repository and name. */
function branchKey(url: string, name: string): string {
	return `${repositoryOf(url)} ${name}`;
}

/**
 * When `change` reached trunk, or none where it hasn't or nothing here
 * shows it: merged onto trunk, or onto the branch of a change that
 * itself reached trunk, having merged no later than that one did.
 * `within` are the changes already followed, so branches naming each
 * other end.
 */
function landingOf(
	change: OwnChange,
	byBranch: ReadonlyMap<string, OwnChange>,
	within: ReadonlySet<OwnChange> = new Set(),
): Landing | undefined {
	const stands = change.stands;
	if (stands?.state !== "merged") return undefined;
	if (stands.onTrunk !== false) {
		return {
			at: stands.mergedAt ?? stands.readAt,
			seen: stands.mergedAt === undefined,
		};
	}
	if (stands.base === undefined || stands.mergedAt === undefined) {
		return undefined;
	}
	const into = byBranch.get(branchKey(change.url, stands.base));
	if (!into || into === change || within.has(into)) return undefined;
	const mergedInto = into.stands?.mergedAt;
	if (mergedInto === undefined || stands.mergedAt > mergedInto) {
		return undefined;
	}
	return landingOf(into, byBranch, new Set([...within, change]));
}

/**
 * The count of `changes`, or none where there is nothing to count:
 * nothing proposed, or every change closed unmerged.
 */
export function tallyOf(changes: readonly OwnChange[]): Tally | undefined {
	const counted = changes.filter((one) => one.stands?.state !== "closed");
	if (counted.length === 0) return undefined;
	const byBranch = new Map<string, OwnChange>();
	for (const one of changes) {
		if (one.stands?.head === undefined) continue;
		byBranch.set(branchKey(one.url, one.stands.head), one);
	}
	const landings = counted.map((one) => landingOf(one, byBranch));
	const landed = landings.filter((one) => one !== undefined);
	const [last] = [...landed].sort((a, b) => b.at - a.at);
	const open = counted.flatMap((one) =>
		one.stands?.state === "open" ? [one.stands.readAt] : [],
	);
	return {
		proposed: counted.length,
		onMain: landed.length,
		...(last ? { last: last.at } : {}),
		...(last?.seen ? { lastSeen: true } : {}),
		beneath: counted.filter(
			(one, at) => one.stands?.state === "merged" && landings[at] === undefined,
		).length,
		unread: counted.filter(
			(one) => one.stands === undefined && one.unanswered === undefined,
		).length,
		unanswered: counted.filter(unansweredNow).length,
		...(open.length > 0 ? { readAt: Math.min(...open) } : {}),
	};
}
