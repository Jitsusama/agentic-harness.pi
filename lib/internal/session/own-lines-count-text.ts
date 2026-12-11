/**
 * The count of the person's lines in a span, said in plain words for
 * a session that asked: how many, to which sessions and when, where
 * the record begins and ends, and what of it could not be read.
 *
 * It is made from the count alone, which holds no word of any line,
 * and it says so: a session reading it must not take the count for
 * the lines, nor this machine's record for every machine's.
 */

import type { OwnLinesCounted } from "./own-lines-count.ts";

/** `n` lines, in words. */
const lines = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;

/** `ms` as the record writes a time. */
const time = (ms: number) => new Date(ms).toISOString();

/** What `counted` holds of the span from `from` to `to`, in words. */
export function ownLinesCountedText(
	counted: OwnLinesCounted,
	from: number,
	to: number,
): string {
	const span = `Between ${time(from)} and ${time(to)} the person said`;
	const saidTo = counted.sessions.filter((each) => each.said > 0);
	const text =
		saidTo.length === 0
			? [`${span} no line to any session on this machine.`]
			: [
					`${span} ${lines(counted.said)} to ${saidTo.length} ${
						saidTo.length === 1 ? "session" : "sessions"
					} on this machine.`,
				];
	for (const each of saidTo) {
		const when =
			each.first === each.last
				? `at ${each.first}`
				: `first ${each.first}, last ${each.last}`;
		text.push(
			`- ${each.address} on ${each.quest ?? "no quest"} (${each.machine}): ${lines(each.said)}, ${when}`,
		);
	}
	if (counted.started > 0) {
		const each = counted.sessions
			.filter((one) => one.started > 0)
			.map((one) => `${one.started} to ${one.address}`)
			.join(", ");
		text.push(
			`${counted.started} more ${
				counted.started === 1 ? "line was" : "lines were"
			} handed to a pi as it started, which nobody at the machine typed: ${each}.`,
		);
	}
	text.push(recordSaid(counted, from));
	if (counted.unread > 0) {
		text.push(
			`${lines(counted.unread)} in the files read ${
				counted.unread === 1 ? "names" : "name"
			} no time, session or machine as the record writes one, and ${
				counted.unread === 1 ? "is" : "are"
			} not counted.`,
		);
	}
	if (counted.passedOver.length > 0) {
		text.push(`Not read: ${counted.passedOver.join("; ")}.`);
	}
	text.push(
		"No word of any line is read out. A line said at another machine is in that machine's record alone.",
	);
	return text.join("\n");
}

/** Where the record begins and ends, and what that leaves unknown. */
function recordSaid(counted: OwnLinesCounted, from: number): string {
	if (counted.recordFirst === undefined || counted.recordLast === undefined) {
		return "The record here holds no line at all, so this tells nothing of whether they were at this machine.";
	}
	const runs = `The record here runs from ${counted.recordFirst} to ${counted.recordLast}.`;
	return Date.parse(counted.recordFirst) > from
		? `${runs} It begins after the span does, so a line said before it is not known.`
		: runs;
}
