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
 * readers and a rollover's carry pass it by. One merged onto its
 * repository's trunk, or closed, is settled and never asked of again.
 * One merged onto another branch is settled too, and counts as
 * proposed but not as on trunk: nothing here follows the branch it
 * went into.
 */

import { readFileSync } from "node:fs";
import { isRecord } from "../../internal/record.ts";
import { writeWhole } from "../../internal/write-whole.ts";
import { type PullRef, pullOf } from "./github.ts";
import { proposedFiles } from "./own-changes.ts";

/** The version of a kept standing's shape. */
const STANDS_VERSION = 1;

/** The most pull requests one ask of GitHub names. */
export const MOST_PULLS_ASKED = 50;

/** The most changes on other hosts one turn asks of. */
export const MOST_ASKED_ELSEWHERE = 10;

/** What a host with no word of its trunk is taken to call one. */
const TRUNKS: ReadonlySet<string> = new Set(["main", "master", "trunk"]);

/** How a change stands on its host, as last read. */
export interface Stands {
	readonly state: "open" | "merged" | "closed";
	/** When its host was read, in milliseconds. */
	readonly readAt: number;
	/** When it merged, in milliseconds, where its host says. */
	readonly mergedAt?: number;
	/** Whether what it merged onto is its repository's trunk. */
	readonly onTrunk?: boolean;
}

/** A change a quest's sessions proposed, and how it stands where read. */
export interface OwnChange {
	readonly url: string;
	/** The file that keeps the change. */
	readonly file: string;
	readonly stands?: Stands;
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

/** The standing a file keeps, or none where it is missing or torn. */
function readStands(file: string): Stands | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(standsFile(file), "utf8"));
	} catch {
		// Never read, or a write that never finished: unread, asked again.
		return undefined;
	}
	if (!isRecord(parsed)) return undefined;
	const { state } = parsed;
	const readAt = time(parsed.readAt);
	if (state !== "open" && state !== "merged" && state !== "closed") {
		return undefined;
	}
	if (readAt === undefined) return undefined;
	const mergedAt = time(parsed.mergedAt);
	return {
		state,
		readAt,
		...(mergedAt === undefined ? {} : { mergedAt }),
		...(typeof parsed.onTrunk === "boolean" ? { onTrunk: parsed.onTrunk } : {}),
	};
}

/** Every change kept as proposed under `owner`, with how each stands. */
export function ownChanges(dir: string, owner: string): OwnChange[] {
	return proposedFiles(dir, owner).map((change) => {
		const stands = readStands(change.file);
		return stands === undefined ? change : { ...change, stands };
	});
}

/** Keep how `change` stands, in place of what was kept. */
export function keepStands(
	change: Pick<OwnChange, "file">,
	stands: Stands,
): void {
	writeWhole(
		standsFile(change.file),
		`${JSON.stringify({ v: STANDS_VERSION, ...stands })}\n`,
	);
}

/** Whether a change's host need never be asked of it again. */
function settled(stands: Stands | undefined): boolean {
	return stands?.state === "merged" || stands?.state === "closed";
}

/** The changes to ask their hosts of on one turn. */
export interface Due {
	/** GitHub's, asked in one query. */
	readonly pulls: readonly (OwnChange & { readonly pull: PullRef })[];
	/** Every other host's, asked a change at a time. */
	readonly elsewhere: readonly OwnChange[];
}

/**
 * The changes to ask of now: those never read first, then the open
 * ones, longest unread first, so every one is asked in its turn however
 * many there are. A settled change is never among them.
 */
export function dueToAsk(changes: readonly OwnChange[]): Due {
	const due = changes
		.filter((change) => !settled(change.stands))
		.sort(
			(a, b) =>
				(a.stands?.readAt ?? Number.NEGATIVE_INFINITY) -
				(b.stands?.readAt ?? Number.NEGATIVE_INFINITY),
		);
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

/** One GraphQL query asking how each pull request stands, and its trunk. */
export function ownQueryFor(pulls: readonly PullRef[]): string {
	const asked = pulls.map(
		(pull, at) =>
			`p${at}: repository(owner: ${JSON.stringify(pull.owner)}, name: ${JSON.stringify(pull.repo)}) { defaultBranchRef { name } pullRequest(number: ${pull.number}) { state mergedAt baseRefName } }`,
	);
	return `query { ${asked.join(" ")} }`;
}

/** A value as an object whose fields may be read, or none. */
function fields(value: unknown): Record<string, unknown> | undefined {
	return isRecord(value) ? value : undefined;
}

/**
 * How each of `count` pull requests asked of stands, from GitHub's
 * answer to {@link ownQueryFor}, in the order asked: nothing for one
 * GitHub didn't answer for, which stays as it was kept.
 */
export function standsFrom(
	count: number,
	answer: unknown,
	now: number,
): (Stands | undefined)[] {
	const data = fields(fields(answer)?.data);
	return Array.from({ length: count }, (_, at) => {
		const repository = fields(data?.[`p${at}`]);
		const pull = fields(repository?.pullRequest);
		if (!pull) return undefined;
		if (pull.state === "CLOSED") return { state: "closed", readAt: now };
		if (pull.state === "OPEN") return { state: "open", readAt: now };
		if (pull.state !== "MERGED") return undefined;
		const merged =
			typeof pull.mergedAt === "string"
				? Date.parse(pull.mergedAt)
				: Number.NaN;
		const trunk = fields(repository?.defaultBranchRef)?.name;
		const base = pull.baseRefName;
		return {
			state: "merged",
			readAt: now,
			...(Number.isFinite(merged) ? { mergedAt: merged } : {}),
			...(typeof trunk === "string" && typeof base === "string"
				? { onTrunk: base === trunk }
				: {}),
		};
	});
}

/**
 * How a change stands from what another host's provider read of it:
 * its state, and the branch it merges into. Such a host says nothing
 * here of which branch is its trunk or of when a change merged, so a
 * merge onto a branch by one of trunk's usual names, or onto one not
 * named, counts as on trunk, and its time is when it was read so.
 */
export function standsOf(
	read: { readonly state: Stands["state"]; readonly base?: string },
	now: number,
): Stands {
	if (read.state !== "merged") return { state: read.state, readAt: now };
	const base = read.base?.trim() ?? "";
	return {
		state: "merged",
		readAt: now,
		onTrunk: base === "" || TRUNKS.has(base),
	};
}

/** The count of a quest's changes. */
export interface Tally {
	/** The changes proposed, without those closed unmerged. */
	readonly proposed: number;
	/** Those merged onto trunk. */
	readonly onMain: number;
	/** When the newest of those landed, in milliseconds. */
	readonly last?: number;
	/** Those whose host was never read. */
	readonly unread: number;
	/** When the open one read longest ago was read, in milliseconds. */
	readonly readAt?: number;
}

/**
 * The count of `changes`, or none where there is nothing to count:
 * nothing proposed, or every change closed unmerged.
 */
export function tallyOf(changes: readonly OwnChange[]): Tally | undefined {
	const counted = changes.filter((one) => one.stands?.state !== "closed");
	if (counted.length === 0) return undefined;
	const landed = counted.flatMap((one) =>
		one.stands?.state === "merged" && one.stands.onTrunk !== false
			? [one.stands]
			: [],
	);
	const open = counted.flatMap((one) =>
		one.stands?.state === "open" ? [one.stands.readAt] : [],
	);
	return {
		proposed: counted.length,
		onMain: landed.length,
		...(landed.length > 0
			? {
					last: Math.max(
						...landed.map((stands) => stands.mergedAt ?? stands.readAt),
					),
				}
			: {}),
		unread: counted.filter((one) => one.stands === undefined).length,
		...(open.length > 0 ? { readAt: Math.min(...open) } : {}),
	};
}
