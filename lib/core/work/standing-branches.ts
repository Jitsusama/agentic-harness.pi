/**
 * What stands on a repository's origin besides its trunk, and what
 * became of each: a census, never an act.
 *
 * A merge and a close by the review tools end the branch they settled
 * (merged-ending.ts, closed-ending.ts), and a sweep reads no remote. So
 * a branch pushed and never proposed, and a draft nobody closed, stand
 * on origin for good, and nothing said how many: on 11 December 2026
 * one repository held 136, 104 of them a week or more old with nothing
 * merged. Tidy says them, so whoever asks what is spent sees the pile
 * a local listing can't show.
 *
 * It errs toward keeping. Only a change merged into trunk at a
 * branch's tip lets it go: one merged into another branch, one closed,
 * which whoever opened it may do, and a list of changes its host cut
 * short each leave it kept or a person's call. Trunk is the branch its
 * host calls the default and the one tidy was asked of, since a tidy
 * asked of another name would otherwise judge the real trunk.
 */

import { graphqlFile } from "../../internal/github/graphql-file.ts";
import { isRecord } from "../../internal/record.ts";
import type { Exec } from "../exec/index.ts";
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

/** The name git gives origin's copy of a branch, before the branch's own. */
const ORIGINS = "origin/";

/** What became of a branch's change, and the change that says so. */
type Became =
	| { readonly kind: "cut"; readonly listed: number; readonly of: number }
	| { readonly kind: "open"; readonly by: StandingChange }
	| { readonly kind: "merged"; readonly by: StandingChange }
	| { readonly kind: "aside"; readonly by: StandingChange }
	| { readonly kind: "closed"; readonly by: StandingChange }
	| { readonly kind: "unproposed"; readonly earlier?: StandingChange };

/**
 * What became of `branch`'s change, where `trunks` are the names trunk
 * goes by. A list its host cut short is judged by none, since the open
 * one may be among those unlisted. An open one counts before any
 * settled, and a settled one only where it settled at the branch's tip,
 * since a branch that moved on holds commits no change proposed. A
 * merge counts as one only into trunk: into another branch it says
 * nothing of whether trunk holds it.
 */
function became(branch: StandingBranch, trunks: ReadonlySet<string>): Became {
	const { changes } = branch;
	if (branch.unlisted !== undefined && branch.unlisted > 0) {
		return {
			kind: "cut",
			listed: changes.length,
			of: changes.length + branch.unlisted,
		};
	}
	const open = changes.find((change) => change.state === "open");
	if (open) return { kind: "open", by: open };
	const settled = changes.filter((change) => change.state !== "open");
	const atTip = settled.filter((change) => change.head === branch.sha);
	const merged = atTip.filter((change) => change.state === "merged");
	const intoTrunk = merged.find((change) => trunks.has(change.base));
	if (intoTrunk) return { kind: "merged", by: intoTrunk };
	const [aside] = merged;
	if (aside) return { kind: "aside", by: aside };
	const closed = atTip.find((change) => change.state === "closed");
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
	// The age is the tip's, as its committer wrote it: when the branch
	// was pushed or last moved, its host doesn't say.
	const age = now - Date.parse(branch.committed);
	const rested = age >= RESTED_MS;
	const days = Math.floor(age / DAY_MS);
	const old = Number.isNaN(age)
		? "its host didn't say how old its tip is"
		: rested
			? `its tip is ${days} days old`
			: "its tip is under a week old";
	// A week old with nothing settling it is a person's call; a fresh
	// one is somebody's work under way.
	const byAge = rested ? "decide" : "kept";
	const said = (
		verdict: StandingRecord["verdict"],
		why: string,
	): { readonly record: StandingRecord; readonly rested: boolean } => ({
		record: { what: `${ORIGINS}${branch.name}`, verdict, why, tip: branch.sha },
		rested,
	});
	switch (was.kind) {
		case "cut":
			return said(
				"kept",
				`its host listed ${was.listed} of the ${was.of} changes that name it, so none is judged`,
			);
		case "open":
			return said(
				"kept",
				`#${was.by.number} is open on it${was.by.draft ? ", a draft" : ""}${rested ? `, and ${old}` : ""}`,
			);
		case "merged":
			return said("can go", `#${was.by.number} merged it into ${was.by.base}`);
		case "aside":
			return said(
				byAge,
				`#${was.by.number} merged it into ${was.by.base}, which is not trunk, and ${old}`,
			);
		case "closed":
			// Whoever opened a change may close it, so a close lets
			// nothing go by itself.
			return said(
				"decide",
				`#${was.by.number} was closed unmerged at this tip, which its host keeps`,
			);
		default: {
			const moved = was.earlier
				? `, which moved on since #${was.earlier.number}`
				: "";
			return said(byAge, `no change proposes its tip${moved}, and ${old}`);
		}
	}
}

/**
 * What stands on origin besides trunk, counted by what became of each
 * branch's change, with the tips over a week old at `now` counted
 * apart. Trunk is the branch `listing`'s host calls the default and
 * the one tidy was asked of as `trunk`, bare or as origin's: both are
 * left out, and a merge into either counts.
 */
export function standingCensus(
	listing: StandingListing,
	at: { readonly trunk: string; readonly now: number },
): StandingCensus {
	const asked = at.trunk.startsWith(ORIGINS)
		? at.trunk.slice(ORIGINS.length)
		: at.trunk;
	const trunks = new Set(
		listing.trunk === undefined ? [asked] : [listing.trunk, asked],
	);
	// Only a trunk its host lists is named: one it doesn't was left out
	// of nothing.
	const left = [...trunks].filter((name) =>
		listing.branches.some((branch) => branch.name === name),
	);
	const besides = left.length === 0 ? "" : ` besides ${left.join(" and ")}`;
	const standing = listing.branches
		.filter((branch) => !trunks.has(branch.name))
		.map((branch) => {
			const was = became(branch, trunks);
			return { was, ...judged(branch, was, at.now) };
		});
	if (standing.length === 0) {
		return { lines: [`On origin, no branch stands${besides}.`], records: [] };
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
	const aside = of("aside");
	const rows: [number, string][] = [
		[
			open.length,
			`under an open change${drafts === 0 ? "" : `, ${drafts} of them drafts`}${rested(open)}`,
		],
		[unproposed.length, `no change proposes${rested(unproposed)}`],
		[aside.length, `whose change merged into another branch${rested(aside)}`],
		[of("closed").length, "whose change was closed unmerged"],
		[of("merged").length, "whose change merged"],
		[
			of("cut").length,
			"with more changes than its host listed, judged by none",
		],
	];
	return {
		lines: [
			`On origin, ${standing.length} ${standing.length === 1 ? "branch stands" : "branches stand"}${besides}.`,
			...rows
				.filter(([count]) => count > 0)
				.map(([count, words]) => `   ${count} ${words}`),
		],
		records: standing.map((one) => one.record),
	};
}

/**
 * Every branch of a repository with its tip and the changes naming it
 * as their head, a page of a hundred at a time, and its default branch.
 */
const LISTING = graphqlFile(
	new URL("./standing-branches.graphql", import.meta.url),
);

/**
 * What each page of the listing is cut to: a line naming its host's
 * default branch, then a line a branch.
 */
const LINES =
	".data.repository | {trunk: .defaultBranchRef.name}, .refs.nodes[]";

/** Why a listing a line of which names no branch is trusted for nothing. */
const UNREADABLE =
	"gh's listing of its origin's branches held a line that names none";

const STATES = { OPEN: "open", CLOSED: "closed", MERGED: "merged" } as const;

/** Whether `state` is one a host says of a change, and no name an object inherits. */
function isState(state: unknown): state is keyof typeof STATES {
	return typeof state === "string" && Object.hasOwn(STATES, state);
}

/**
 * The change one node of a branch's pull requests names, if it names
 * one whole; `"fork"` for one proposed from another repository, which
 * says nothing of this one's branch.
 */
function changeIn(value: unknown): StandingChange | "fork" | undefined {
	if (!isRecord(value)) return undefined;
	const { number, state, isDraft, headRefOid, baseRefName } = value;
	const { isCrossRepository: fork } = value;
	if (
		typeof number !== "number" ||
		!isState(state) ||
		typeof isDraft !== "boolean" ||
		typeof headRefOid !== "string" ||
		typeof baseRefName !== "string" ||
		typeof fork !== "boolean"
	) {
		return undefined;
	}
	if (fork) return "fork";
	return {
		number,
		state: STATES[state],
		draft: isDraft,
		head: headRefOid,
		base: baseRefName,
	};
}

/** What one line of the listing names: a branch whole, or its host's trunk. */
type Line =
	| { readonly branch: StandingBranch }
	| { readonly trunk: string | undefined };

/** What `line` of the listing names, if it names a branch whole or a trunk. */
function lineIn(line: string): Line | undefined {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isRecord(value)) return undefined;
	if (Object.hasOwn(value, "trunk")) {
		const { trunk } = value;
		if (trunk === null) return { trunk: undefined };
		return typeof trunk === "string" ? { trunk } : undefined;
	}
	if (!isRecord(value.target)) return undefined;
	const { name, target, associatedPullRequests: pulls } = value;
	const { oid, committedDate } = target as Record<string, unknown>;
	const nodes = isRecord(pulls) ? pulls.nodes : undefined;
	const total = isRecord(pulls) ? pulls.totalCount : undefined;
	if (
		typeof name !== "string" ||
		typeof oid !== "string" ||
		typeof committedDate !== "string" ||
		!Array.isArray(nodes) ||
		typeof total !== "number" ||
		!Number.isInteger(total) ||
		total < nodes.length
	) {
		return undefined;
	}
	const changes: StandingChange[] = [];
	for (const node of nodes) {
		const change = changeIn(node);
		// One that can't be read may be the open one, so the line names
		// no branch whole.
		if (change === undefined) return undefined;
		if (change !== "fork") changes.push(change);
	}
	return {
		branch: {
			name,
			sha: oid,
			committed: committedDate,
			changes,
			...(total > nodes.length ? { unlisted: total - nodes.length } : {}),
		},
	};
}

/**
 * The branches `checkout`'s origin holds, with the changes naming each
 * as their head and the branch its host calls the default, in one
 * listing; or why there is none: an origin elsewhere than GitHub, which
 * is asked nothing, gh unable to say, as without a login or a network
 * or past the time `exec` gives it, or a listing with a line that names
 * no branch or a second trunk, which is trusted for nothing.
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
		LINES,
	]);
	if (listed.code !== 0) {
		const first = listed.stderr.trim().split("\n")[0] ?? "";
		return `gh couldn't list its origin's branches (exit ${listed.code}${first === "" ? "" : `: ${first}`})`;
	}
	const branches: StandingBranch[] = [];
	const trunks = new Set<string | undefined>();
	for (const line of listed.stdout.split("\n")) {
		if (line.trim() === "") continue;
		const named = lineIn(line);
		if (named === undefined) return UNREADABLE;
		if ("branch" in named) branches.push(named.branch);
		else trunks.add(named.trunk);
	}
	// Every page names the trunk, and a host that names two in one
	// listing was renamed under it.
	if (trunks.size > 1) return UNREADABLE;
	const [trunk] = trunks;
	return { ...(trunk === undefined ? {} : { trunk }), branches };
}
