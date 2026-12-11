/**
 * What stands on a repository's origin besides its trunk, and what
 * became of each: a census, never an act.
 *
 * A merge and a close by the review tools end the branch they settled
 * (merged-ending.ts, closed-ending.ts), and a sweep reads no remote. So
 * a branch pushed and never proposed, and a draft nobody closed, stand
 * on origin for good, and nothing said how many: on 11 December 2026
 * one repository held 136, 96 of them a week or more old with nothing
 * merged. Tidy says them, so whoever asks what is spent sees the pile
 * a local listing can't show.
 */

import { isRecord } from "../../internal/record.ts";
import type { Exec } from "../exec/index.ts";
import { graphqlFile } from "../review/providers/github/graphql-file.ts";
import { GITHUB_REMOTE, NOT_ON_GITHUB } from "./merged-branch.ts";

/** A change that names a branch as its head, as its host lists it. */
export interface StandingChange {
	readonly number: number;
	readonly state: "open" | "closed" | "merged";
	readonly draft: boolean;
	/** The commit the change's head stood at when its host last saw it. */
	readonly head: string;
	/** The branch it asked to be merged into. */
	readonly base: string;
}

/** One branch standing on origin. */
export interface StandingBranch {
	readonly name: string;
	readonly sha: string;
	/** When its tip was committed, as its host says it. */
	readonly committed: string;
	readonly changes: readonly StandingChange[];
	/** How many more changes name it than its host listed, where any do. */
	readonly unlisted?: number;
}

/** What a host lists of a repository: its own trunk and every branch. */
export interface StandingListing {
	/** The branch its host calls the default, where it has one. */
	readonly trunk?: string;
	readonly branches: readonly StandingBranch[];
}

/** One branch of the census, as tidy's stored listing holds it. */
export interface StandingRecord {
	readonly what: string;
	readonly verdict: "can go" | "decide" | "kept";
	readonly why: string;
	/** The commit the branch stood at when it was judged. */
	readonly tip: string;
}

/** The census: its lines for a reader, and a record for each branch. */
export interface StandingCensus {
	readonly lines: readonly string[];
	readonly records: readonly StandingRecord[];
}

/** How old a tip is before a branch nothing proposes is a person's call. */
export const RESTED_MS = 7 * 24 * 60 * 60_000;

const DAY_MS = 24 * 60 * 60_000;

/** What became of a branch's change, and the change that says so. */
type Became =
	| { readonly kind: "open"; readonly by: StandingChange }
	| { readonly kind: "merged"; readonly by: StandingChange }
	| { readonly kind: "closed"; readonly by: StandingChange }
	| { readonly kind: "unproposed"; readonly earlier?: StandingChange };

/**
 * What became of `branch`'s change: an open one counts before any
 * settled, and a settled one only where it settled at the branch's tip,
 * since a branch that moved on holds commits no change proposed.
 */
function became(branch: StandingBranch): Became {
	const open = branch.changes.find((change) => change.state === "open");
	if (open) return { kind: "open", by: open };
	const settled = branch.changes.filter((change) => change.state !== "open");
	const atTip = (state: "merged" | "closed") =>
		settled.find(
			(change) => change.state === state && change.head === branch.sha,
		);
	const merged = atTip("merged");
	if (merged) return { kind: "merged", by: merged };
	const closed = atTip("closed");
	if (closed) return { kind: "closed", by: closed };
	const [earlier] = settled;
	return earlier ? { kind: "unproposed", earlier } : { kind: "unproposed" };
}

/** One branch's record, and whether its tip is over a week old. */
function judged(
	branch: StandingBranch,
	was: Became,
	now: number,
): { readonly record: StandingRecord; readonly rested: boolean } {
	const age = now - Date.parse(branch.committed);
	const rested = age >= RESTED_MS;
	const days = Math.floor(age / DAY_MS);
	const what = `origin/${branch.name}`;
	if (was.kind === "open") {
		const why = `#${was.by.number} is open on it${was.by.draft ? ", a draft" : ""}${rested ? `, and its tip is ${days} days old` : ""}`;
		return { record: { what, verdict: "kept", why, tip: "" }, rested };
	}
	if (was.kind === "merged") {
		const why = `#${was.by.number} merged it`;
		return { record: { what, verdict: "can go", why, tip: "" }, rested };
	}
	if (was.kind === "closed") {
		const why = `#${was.by.number} was closed unmerged at this tip, which its host keeps`;
		return { record: { what, verdict: "can go", why, tip: "" }, rested };
	}
	const moved = was.earlier
		? `, which moved on since #${was.earlier.number}`
		: "";
	const old = Number.isNaN(age)
		? "its host didn't say how old it is"
		: rested
			? `it is ${days} days old`
			: "it is under a week old";
	return {
		record: {
			what,
			// A week old with nothing proposing it is a person's call; a
			// fresh one is somebody's work under way.
			verdict: rested ? "decide" : "kept",
			why: `no change proposes its tip${moved}, and ${old}`,
			tip: "",
		},
		rested,
	};
}

/**
 * What stands on origin besides `trunk`, counted by what became of each
 * branch's change, with the tips over a week old at `now` counted apart.
 */
export function standingCensus(
	listing: StandingListing,
	at: { readonly trunk: string; readonly now: number },
): StandingCensus {
	const standing = listing.branches
		.filter((branch) => branch.name !== at.trunk)
		.map((branch) => {
			const was = became(branch);
			return { was, ...judged(branch, was, at.now) };
		});
	if (standing.length === 0) {
		return {
			lines: [`On origin, no branch stands besides ${at.trunk}.`],
			records: [],
		};
	}
	const of = (kind: Became["kind"]) =>
		standing.filter((one) => one.was.kind === kind);
	const rested = (some: typeof standing) => {
		const count = some.filter((one) => one.rested).length;
		return count === 0 ? "" : `; ${count} with a tip over a week old`;
	};
	const open = of("open");
	const drafts = open.filter(
		(one) => one.was.kind === "open" && one.was.by.draft,
	).length;
	const unproposed = of("unproposed");
	const rows: [number, string][] = [
		[
			open.length,
			`under an open change${drafts === 0 ? "" : `, ${drafts} of them drafts`}${rested(open)}`,
		],
		[unproposed.length, `no change proposes${rested(unproposed)}`],
		[of("closed").length, "whose change was closed unmerged"],
		[of("merged").length, "whose change merged"],
	];
	return {
		lines: [
			`On origin, ${standing.length} ${standing.length === 1 ? "branch stands" : "branches stand"} besides ${at.trunk}.`,
			...rows
				.filter(([count]) => count > 0)
				.map(([count, words]) => `   ${count} ${words}`),
		],
		records: standing.map((one) => one.record),
	};
}

/**
 * Every branch of a repository with its tip and the changes naming it
 * as their head, a page of a hundred at a time.
 */
const LISTING = graphqlFile(
	new URL("./standing-branches.graphql", import.meta.url),
);

/** Why a listing a line of which names no branch is trusted for nothing. */
const UNREADABLE =
	"gh's listing of its origin's branches held a line that names none";

const STATES = { OPEN: "open", CLOSED: "closed", MERGED: "merged" } as const;

/** The change one node of a branch's pull requests names, if it names one. */
function changeIn(value: unknown): StandingChange | undefined {
	if (!isRecord(value)) return undefined;
	const { number, state, isDraft, headRefOid } = value;
	if (
		typeof number !== "number" ||
		typeof state !== "string" ||
		!(state in STATES) ||
		typeof isDraft !== "boolean" ||
		typeof headRefOid !== "string"
	) {
		return undefined;
	}
	return {
		number,
		state: STATES[state as keyof typeof STATES],
		draft: isDraft,
		head: headRefOid,
		base: "",
	};
}

/** The branch one line of the listing names, if it names one whole. */
function branchIn(line: string): StandingBranch | undefined {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isRecord(value) || !isRecord(value.target)) return undefined;
	const { name, target, associatedPullRequests: pulls } = value;
	const { oid, committedDate } = target as Record<string, unknown>;
	const nodes = isRecord(pulls) ? pulls.nodes : undefined;
	if (
		typeof name !== "string" ||
		typeof oid !== "string" ||
		typeof committedDate !== "string" ||
		!Array.isArray(nodes)
	) {
		return undefined;
	}
	const changes = nodes.map(changeIn);
	if (changes.some((change) => change === undefined)) return undefined;
	return {
		name,
		sha: oid,
		committed: committedDate,
		changes: changes.filter((change) => change !== undefined),
	};
}

/**
 * The branches `checkout`'s origin holds, with the changes naming each
 * as their head, in one listing; or why there is none: an origin
 * elsewhere than GitHub, which is asked nothing, gh unable to say, as
 * without a login or a network, or a listing with a line that names no
 * branch, which is trusted for nothing.
 */
export async function standingBranches(
	exec: Exec,
	checkout: string,
): Promise<StandingListing | string> {
	const origin = await exec("git", [
		"-C",
		checkout,
		"remote",
		"get-url",
		"origin",
	]);
	const repository = GITHUB_REMOTE.exec(origin.stdout.trim())?.[1];
	if (origin.code !== 0 || repository === undefined) return NOT_ON_GITHUB;
	const [owner = "", name = ""] = repository.split("/");
	const listed = await exec("gh", [
		"api",
		"graphql",
		// Named with its host, so a GH_HOST set to another forge can't send
		// the listing to a same-named repository there.
		"--hostname",
		"github.com",
		"--paginate",
		"-f",
		`query=${LISTING}`,
		"-f",
		`owner=${owner}`,
		"-f",
		`name=${name}`,
		"--jq",
		".data.repository.refs.nodes[]",
	]);
	if (listed.code !== 0) {
		const first = listed.stderr.trim().split("\n")[0] ?? "";
		return `gh couldn't list its origin's branches (exit ${listed.code}${first === "" ? "" : `: ${first}`})`;
	}
	const branches: StandingBranch[] = [];
	for (const line of listed.stdout.split("\n")) {
		if (line.trim() === "") continue;
		const branch = branchIn(line);
		if (branch === undefined) return UNREADABLE;
		branches.push(branch);
	}
	return { branches };
}
