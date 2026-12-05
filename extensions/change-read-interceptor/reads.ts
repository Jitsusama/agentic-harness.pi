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
 * with the repository named, `devx binks check view`, and Merge
 * Garden's read of one pull request.
 *
 * Only a read of what a watch tells counts: a change's checks, its
 * state and its place in a merge queue. A `view` asked for its
 * comments, for the browser or for fields that hold none of those is
 * a session reading something else, and so is a read of a review's
 * progress, which no watch here tells of.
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

/** A unit of World's, its group the change's number. */
const WORLD_UNIT = /^changes\/delta\/shop\/world\/([1-9]\d*)$/;

/** A unit of GitHub's: its groups the owner, the name and the number. */
const GITHUB_UNIT = new RegExp(
	String.raw`^changes/github\.com/(${PART})/(${PART})/([1-9]\d*)$`,
);

/**
 * The read that names the change at `unit`, where `unit` is one a
 * read here would say: nothing for any other, so a unit from outside
 * this file, as one a move carried, is never said to a session as it
 * came.
 */
export function readOf(unit: string): ChangeRead | undefined {
	const [, number] = WORLD_UNIT.exec(unit) ?? [];
	if (number !== undefined) return world(number);
	const [, owner, name, pull] = GITHUB_UNIT.exec(unit) ?? [];
	return owner !== undefined && name !== undefined && pull !== undefined
		? github(owner, name, pull)
		: undefined;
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
	/\bdevx\s+binks\s+(?:--json\s+)?check\s+view\s+shop\/world#(\d+)\b/g,
];

/** `dt pr view N` or `checks N`, and the rest of its command. */
const DT_READ = new RegExp(
	String.raw`\bdt\s+pr\s+(view|checks)\s+(\d+)\b(${REST})`,
	"g",
);

/** The repository a `dt` command names, where it names one. */
const DT_REPO = /--repo[=\s]\s*(\S+)/;

/** `gh pr view N` or `checks N`, and the rest of its command. */
const GH_READ = new RegExp(
	String.raw`\bgh\s+pr\s+(view|checks)\s+(\d+)\b(${REST})`,
	"g",
);

/** The repository a `gh` command names, where it names one. */
const GH_REPO = new RegExp(
	String.raw`(?:-R|--repo)[=\s]\s*(${PART})/(${PART})(?=\s|$)`,
);

/** `gh pr view` or `checks` of a pull request by its address. */
const GH_ADDRESS = new RegExp(
	String.raw`\bgh\s+pr\s+(view|checks)\s+https://github\.com/(${PART})/(${PART})/pull/(\d+)\b(${REST})`,
	"g",
);

/** A `view` asked for a change's comments, or to open it in a browser. */
const VIEWS_ELSE = /(?:^|\s)(?:--comments|-c|--web|-w)(?=\s|$)/;

/** The fields a `view` is asked for as JSON, where it names them bare. */
const JSON_FIELDS = /(?:^|\s)--json(?:[=\s]\s*([A-Za-z][A-Za-z,]*))?(?=\s|$)/;

/** The JSON fields of a change that say what a watch tells. */
const STATE_FIELDS: ReadonlySet<string> = new Set([
	"state",
	"statusCheckRollup",
	"mergeStateStatus",
	"mergeable",
	"mergedAt",
	"merged",
	"closed",
	"closedAt",
]);

/**
 * Whether `verb` with the `rest` of its command reads what a watch
 * tells. `checks` always does. A `view` does unless it asks for
 * comments, a browser, or JSON fields that name none of a change's
 * state; fields this can't read, quoted ones among them, count.
 */
function readsState(verb: string, rest: string): boolean {
	if (verb === "checks") return true;
	if (VIEWS_ELSE.test(rest)) return false;
	const fields = JSON_FIELDS.exec(rest)?.[1];
	if (fields === undefined) return true;
	return fields.split(",").some((field) => STATE_FIELDS.has(field));
}

/** The changes a bash command reads, by its own words. */
function inBash(command: string): ChangeRead[] {
	const text = stripShellData(stripHeredocBodies(command));
	const reads: ChangeRead[] = [];
	for (const form of WORLD_READS) {
		for (const [, number = ""] of text.matchAll(form))
			reads.push(world(number));
	}
	for (const [, verb = "", number = "", rest = ""] of text.matchAll(DT_READ)) {
		if (!readsState(verb, rest)) continue;
		const repo = DT_REPO.exec(rest)?.[1];
		if (repo === undefined || repo === "shop/world") reads.push(world(number));
	}
	for (const [, verb = "", number = "", rest = ""] of text.matchAll(GH_READ)) {
		if (!readsState(verb, rest)) continue;
		const [, owner, name] = GH_REPO.exec(rest) ?? [];
		if (owner !== undefined && name !== undefined) {
			reads.push(github(owner, name, number));
		}
	}
	for (const [
		,
		verb = "",
		owner = "",
		name = "",
		number = "",
		rest = "",
	] of text.matchAll(GH_ADDRESS)) {
		if (readsState(verb, rest)) reads.push(github(owner, name, number));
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
	// A number no node would take, as one with a leading zero, is no read.
	const units = new Map(
		found
			.filter((read) => readOf(read.unit) !== undefined)
			.map((read) => [read.unit, read]),
	);
	return units.size > READS_MOST ? [] : [...units.values()];
}
