/**
 * The fence's census as a person reads it (`pi-fence census`): what
 * `fence-census.ts` judged, said in lines.
 */

import { codesShown } from "../../mesh/one-line.ts";
import { count, verb } from "../../ui/count.ts";
import type { Census, CensusRow, Judged } from "./fence-census.ts";
import type { LeftOut } from "./fence-stage.ts";

/** An hour, which a sighting's age is said in. */
const HOUR_MS = 60 * 60 * 1000;

/**
 * The census as a person reads it: the three counts, narrowed to the
 * stage the count it left out by why, then a line for each session left
 * out as neither a terminal's nor the attended host's, each not proven
 * fenced, a claimed one saying when it was last seen fenced, and each
 * whose claim differs from what its environment asks.
 */
export function censusText(census: Census): string {
	if (!census.read) {
		return "can't read this machine's processes, so no session was judged\n";
	}
	const judgedAs = (judged: Judged) =>
		census.rows.filter((row) => row.judged === judged).length;
	const where = census.unstaged === undefined ? "" : " in the stage";
	const lines = [
		`${count(census.rows.length, "live session")}${where}: ${judgedAs("proven")} proven fenced, ${judgedAs("claimed")} claimed, ${judgedAs("unfenced")} unfenced`,
	];
	if (census.unstaged !== undefined) {
		lines.push(unstagedLine(census.unstaged));
	}
	for (const row of census.unstaged ?? []) {
		if (row.outside !== "neither") continue;
		lines.push(
			`neither  ${rowName(row)}: outside the stage, though neither a terminal's nor the attended host's, so the stage should have taken it: ${row.command}, pid ${row.pid}`,
		);
	}
	for (const row of census.rows.filter((each) => each.judged === "unfenced")) {
		lines.push(`unfenced  ${rowName(row)}: ${row.why}`);
	}
	for (const row of census.rows.filter((each) => each.judged === "claimed")) {
		lines.push(`claimed  ${rowName(row)}: ${row.why}; ${seenAgo(census, row)}`);
	}
	for (const row of census.rows) {
		if (row.differs) lines.push(`differs  ${rowName(row)}: ${row.differs}`);
	}
	if (census.ownerless > 0) {
		const n = census.ownerless;
		lines.push(
			`${count(n, "presence")} ${verb(n, "names", "name")} no owner, so ${verb(n, "it isn't", "they aren't")} counted`,
		);
	}
	if (census.elsewhere > 0) {
		const n = census.elsewhere;
		lines.push(
			`${count(n, "presence")} ${verb(n, "is of a session", "are of sessions")} on another machine, so ${verb(n, "it isn't", "they aren't")} judged here`,
		);
	}
	// Each line as its codes where it could be forged: a process's name,
	// a path a judged command names in its own root, a presence's
	// session, all chosen by what is judged (#2554's round, F4 and F22;
	// #2558's round, A to C).
	return `${lines.map(codesShown).join("\n")}\n`;
}

/** How each reason the stage leaves a session out is said, in order. */
const LEFT_OUT_SAID: readonly (readonly [LeftOut, string])[] = [
	["terminal", "a terminal's"],
	["attended", "the attended host's"],
	["later", "a later step's"],
	["neither", "neither"],
];

/** The count of the sessions the stage leaves out, split by why. */
function unstagedLine(unstaged: readonly CensusRow[]): string {
	const said = `${unstaged.length} outside the stage, left unjudged`;
	const split = LEFT_OUT_SAID.flatMap(([why, words]) => {
		const n = unstaged.filter((row) => row.outside === why).length;
		return n === 0 ? [] : [`${n} ${words}`];
	});
	return split.length === 0 ? said : `${said}: ${split.join(", ")}`;
}

/** When a census last saw a claimed session's commands fenced. */
function seenAgo(census: Census, row: CensusRow): string {
	const at = census.sightings[row.session];
	if (at === undefined) return "not seen fenced in the last 24 hours";
	const hours = Math.floor((census.now - at) / HOUR_MS);
	return hours === 0
		? "seen fenced within the hour"
		: `seen fenced ${count(hours, "hour")} ago`;
}

/** A session as a line names it: its address, quest and title. */
function rowName(row: CensusRow): string {
	return [row.address ?? row.session, row.quest, row.title]
		.filter((part) => part !== undefined)
		.join("  ");
}
