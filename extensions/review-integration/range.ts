/**
 * A local range of commits as something models can be asked about.
 *
 * A council, its findings and its rounds are all held against a change,
 * and a range nobody has proposed had none, so every round on one was
 * refused. Sessions either opened a pull request they did not want or gave
 * up on the review. A range is named the way a person names it, base..head,
 * and that name is as stable as a pull request's number: findings stay
 * with it while the branch moves, as they stay with a pull request while
 * its head moves.
 *
 * The provider named on the change is this module's own, never the repo's
 * host, so nothing can hand the name to a host as if it were one of its
 * changes and get somebody else's pull request back.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
	BoundTarget,
	Change,
	ChangeRef,
} from "../../lib/core/review/index.ts";
import type { UpstreamBase } from "../../lib/core/review/upstream-base.ts";
import { count } from "../../lib/ui/count.ts";

/** The provider a range's change names, which no host answers to. */
export const RANGE_PROVIDER = "local-range";

/** Room for the log of a long range; git's own default is 1 MiB. */
const LOG_BYTES = 16 * 1024 * 1024;

const run = promisify(execFile);

/** The change a range is held as, or undefined for anything else. */
export function rangeChange(bound: BoundTarget): ChangeRef | undefined {
	const target = bound.target;
	if (target.kind !== "range") return undefined;
	const name = `${target.base}..${target.head}`;
	return {
		provider: RANGE_PROVIDER,
		repo: bound.repo,
		id: name,
		label: `${name} in ${bound.repo.key}`,
	};
}

/**
 * What a reader of the round is told when its base was read somewhere
 * other than as named, so a finding about commits the named base lacks
 * makes sense and the record shows both commits.
 */
export function upstreamNote(
	base: string,
	head: string,
	upstream: UpstreamBase,
): string {
	if (upstream.reason === "behind") {
		return `The local ${base} is ${count(upstream.behind, "commit")} behind ${upstream.ref}, so ${base} is read at ${upstream.ref} (${short(upstream.commit)}).`;
	}
	const read =
		upstream.commit === upstream.named
			? []
			: [
					`${base === upstream.named ? "The base" : base} (${short(upstream.named)}) is read from ${short(upstream.commit)}, the merge base of ${upstream.ref} and ${head}.`,
				];
	const stale = upstream.stale
		? [
				`${upstream.ref} could not be fetched (${upstream.stale}), so it is read as this checkout last fetched it.`,
			]
		: [];
	return [...read, ...stale].join(" ");
}

function short(commit: string): string {
	return commit.slice(0, SHORT_SHA);
}

/** How much of a commit id a person reads. */
const SHORT_SHA = 12;

/** One commit of a range, as its log tells it. */
interface Commit {
	author: string;
	subject: string;
	body: string;
}

/**
 * The range told as a proposal, or undefined for anything else: its
 * commits' messages are its description, and its head is pinned to the
 * commit it names now, so a round reads exactly what was asked about even
 * if the branch moves while it runs. Read from the checkout the core
 * diffs the range in, so the description and the diff cannot disagree
 * about which repository they came from.
 */
export async function rangeProposal(
	bound: BoundTarget,
): Promise<Change | undefined> {
	const range = bound.target;
	const change = rangeChange(bound);
	if (range.kind !== "range" || change === undefined) return undefined;
	const root = bound.repo.localPath ?? range.repo.localPath;
	if (root === undefined) {
		throw new Error(
			`${bound.repo.key} has no local checkout to read ${change.id} from. Pass the checkout as repo.`,
		);
	}
	const git = async (...args: string[]) =>
		(await run("git", ["-C", root, ...args], { maxBuffer: LOG_BYTES })).stdout;
	const headCommit = (
		await git("rev-parse", "--verify", `${range.head}^{commit}`)
	).trim();
	// The same base the core diffs from, so the description and the diff
	// cover the same commits.
	const from = range.upstream?.commit ?? range.base;
	// Pinned like the head, so a round's record names the commit it read
	// from, which a ref such as origin/main stops meaning elsewhere.
	const baseCommit = (
		await git("rev-parse", "--verify", `${from}^{commit}`)
	).trim();
	const log = await git(
		"log",
		"--reverse",
		"--format=%an%x00%s%x00%b%x1e",
		`${baseCommit}..${headCommit}`,
	);
	const commits = log
		.split("\x1e")
		.map((record) => record.trim())
		.filter((record) => record.length > 0)
		.map((record): Commit => {
			const [author = "", subject = "", body = ""] = record.split("\x00");
			return { author, subject, body: body.trim() };
		});
	const last = commits.at(-1);
	if (last === undefined) {
		throw new Error(
			`${range.base}..${range.head} holds no commits in ${root}, so there is nothing to put to a reviewer.`,
		);
	}
	const messages = commits.map((one) =>
		one.body ? `${one.subject}\n\n${one.body}` : one.subject,
	);
	return {
		ref: change,
		title:
			commits.length === 1
				? last.subject
				: `${count(commits.length, "commit")} from ${range.base} to ${range.head}`,
		body: [
			...(range.upstream
				? [upstreamNote(range.base, range.head, range.upstream)]
				: []),
			...messages,
		].join("\n\n"),
		state: "open",
		draft: false,
		author: { id: last.author },
		base: range.base,
		head: range.head,
		headCommit,
		baseCommit,
	};
}
