/**
 * Which change a tool call reads the state of.
 *
 * On 4 December optimus made 3,038 reads of a change's state from 73
 * sessions, and 806 of the 2,096 that named their change were one
 * session reading the same change again within ten minutes: a session
 * waiting on CI or a merge by looking (K205V7's count). The commonest
 * forms are told here by the command or the tool's own words, so the
 * change is known without running anything: `devx ci status` and
 * `drill why`, `dt pr view` and `checks`, `gh pr view` and `checks`
 * with the repository named, `devx binks` reading a review, and Merge
 * Garden's read of one pull request.
 *
 * A read is named as the node's receptors name its change:
 * `changes/delta/shop/world/N` for World, whose number devx, dt and
 * Merge Garden share, and `changes/github.com/OWNER/NAME/N` for
 * GitHub (J181AW, ea11cf64). A command that starts something, such as
 * `devx ci run`, is no read. One whose change can't be told from its
 * words, a number filled in by xargs or a repository taken from the
 * folder, is passed over rather than guessed at.
 */

import { isRecord } from "../../lib/internal/record.ts";
import { stripHeredocBodies, stripShellData } from "../../lib/shell/index.ts";

/** A change a call read, as the node names it and as a person would. */
export interface ChangeRead {
	/** The unit the node's receptors tell of. */
	readonly unit: string;
	/** How the change is named to the model, such as `shop/world#12`. */
	readonly label: string;
}

/** The most changes one call is taken to read: more is a sweep, not a wait. */
const READS_MOST = 3;

/** The rest of one command: up to what ends it. */
const REST = String.raw`[^;&|\n]*`;

/** One part of a repository's name on GitHub. */
const PART = "[A-Za-z0-9][A-Za-z0-9._-]{0,99}";

/** World's change `number`, as the node's tables open it. */
function world(number: string): ChangeRead {
	return {
		unit: `changes/delta/shop/world/${number}`,
		label: `shop/world#${number}`,
	};
}

/** GitHub's pull request `number` in `owner`'s `name`. */
function github(owner: string, name: string, number: string): ChangeRead {
	return {
		unit: `changes/github.com/${owner}/${name}/${number}`,
		label: `${owner}/${name}#${number}`,
	};
}

/** Each form of a read on World, its first group the change's number. */
const WORLD_READS: readonly RegExp[] = [
	new RegExp(
		String.raw`\bdevx\s+ci\s+status\b${REST}?--pr[=\s]\s*(\d+)\b`,
		"g",
	),
	/\bdevx\s+ci\s+drill\s+why\s+(?:--pr[=\s]\s*)?(\d+)\b/g,
	/\bdevx\s+binks\s+(?:--json\s+)?review\s+status\s+(\d+)\b/g,
	/\bdevx\s+binks\s+(?:--json\s+)?check\s+view\s+shop\/world#(\d+)\b/g,
	new RegExp(
		String.raw`\bdevx\s+binks\s+(?:--json\s+)?review\s+list\b${REST}?--pr[=\s]\s*shop/world#(\d+)\b`,
		"g",
	),
];

/** `dt pr view N` or `checks N`, and the rest of its command. */
const DT_READ = new RegExp(
	String.raw`\bdt\s+pr\s+(?:view|checks)\s+(\d+)\b(${REST})`,
	"g",
);

/** The repository a `dt` command names, where it names one. */
const DT_REPO = /--repo[=\s]\s*(\S+)/;

/** `gh pr view N` or `checks N`, and the rest of its command. */
const GH_READ = new RegExp(
	String.raw`\bgh\s+pr\s+(?:view|checks)\s+(\d+)\b(${REST})`,
	"g",
);

/** The repository a `gh` command names, where it names one. */
const GH_REPO = new RegExp(
	String.raw`(?:-R|--repo)[=\s]\s*(${PART})/(${PART})(?=\s|$)`,
);

/** `gh pr view` or `checks` of a pull request by its address. */
const GH_ADDRESS = new RegExp(
	String.raw`\bgh\s+pr\s+(?:view|checks)\s+https://github\.com/(${PART})/(${PART})/pull/(\d+)\b`,
	"g",
);

/** The changes a bash command reads, by its own words. */
function inBash(command: string): ChangeRead[] {
	const text = stripShellData(stripHeredocBodies(command));
	const reads: ChangeRead[] = [];
	for (const form of WORLD_READS) {
		for (const [, number = ""] of text.matchAll(form))
			reads.push(world(number));
	}
	for (const [, number = "", rest = ""] of text.matchAll(DT_READ)) {
		const repo = DT_REPO.exec(rest)?.[1];
		if (repo === undefined || repo === "shop/world") reads.push(world(number));
	}
	for (const [, number = "", rest = ""] of text.matchAll(GH_READ)) {
		const [, owner, name] = GH_REPO.exec(rest) ?? [];
		if (owner !== undefined && name !== undefined) {
			reads.push(github(owner, name, number));
		}
	}
	for (const [, owner = "", name = "", number = ""] of text.matchAll(
		GH_ADDRESS,
	)) {
		reads.push(github(owner, name, number));
	}
	return reads;
}

/** The tool that reads one pull request of Merge Garden's. */
const MERGE_GARDEN_READ = "merge_garden_get_pull_request";

/** The tools that run another by its name, with its arguments. */
const RUNNERS: ReadonlySet<string> = new Set([
	"tool_gateway_run_read_tool",
	"tool_gateway_run_tool",
]);

/** The change Merge Garden's read names, where it is World's. */
function inMergeGarden(input: Record<string, unknown>): ChangeRead[] {
	const { owner, repo, pr_number: number } = input;
	if (typeof owner !== "string" || typeof repo !== "string") return [];
	if (owner.toLowerCase() !== "shopify" || repo.toLowerCase() !== "world") {
		return [];
	}
	return typeof number === "number" &&
		Number.isSafeInteger(number) &&
		number > 0
		? [world(String(number))]
		: [];
}

/**
 * The changes a call of `tool` with `input` reads the state of, by
 * its own words: none for a call that reads none, or reads more than
 * a session waits on at once.
 */
export function changeReads(tool: string, input: unknown): ChangeRead[] {
	if (!isRecord(input)) return [];
	let found: ChangeRead[] = [];
	if (tool === "bash" && typeof input.command === "string") {
		found = inBash(input.command);
	} else if (tool === MERGE_GARDEN_READ) {
		found = inMergeGarden(input);
	} else if (
		RUNNERS.has(tool) &&
		input.tool_name === MERGE_GARDEN_READ &&
		isRecord(input.arguments)
	) {
		found = inMergeGarden(input.arguments);
	}
	const units = new Map(found.map((read) => [read.unit, read]));
	return units.size > READS_MOST ? [] : [...units.values()];
}
