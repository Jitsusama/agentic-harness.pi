/**
 * The count of the person's lines in a span, said in plain words for
 * a session that asked: how many, to which sessions and when, where
 * the record begins and ends, and what of it could not be read.
 *
 * It is made from the count alone, which holds no word of any line,
 * and it says so: a session reading it must not take the count for
 * the lines, nor this machine's and realm's record for every one's.
 * It opens by naming the record it reads, since a record is no proof
 * of who was at a machine, and its first line says where some of the
 * record went unread, since that line is all a person's row shows.
 */

import type { OwnLinesCounted } from "./own-lines-count.ts";

/** `n` lines, in words. */
const lines = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;

/** `n` sessions, in words. */
const sessions = (n: number) => `${n} ${n === 1 ? "session" : "sessions"}`;

/** `ms` as the record writes a time. */
const time = (ms: number) => new Date(ms).toISOString();

/** What `counted` holds of the span from `from` to `to`, in words. */
export function ownLinesCountedText(
	counted: OwnLinesCounted,
	from: number,
	to: number,
): string {
	const span = `By the record kept on this machine, between ${time(from)} and ${time(to)} the person said`;
	const whole =
		counted.saidTo === 0
			? `${span} no line to any session.`
			: `${span} ${lines(counted.said)} to ${sessions(counted.saidTo)}.`;
	// The first line is all a person's row shows of an answer.
	const partly = counted.unread > 0 || counted.passedOver.length > 0;
	const text = [
		partly ? `${whole} Some of the record was not read, as said below.` : whole,
	];
	for (const each of counted.sessions) {
		const when =
			each.first === each.last
				? `at ${each.first}`
				: `first ${each.first}, last ${each.last}`;
		const handed =
			each.started === 0
				? ""
				: `, and ${each.started} handed to it as it started`;
		text.push(
			`- ${each.address} on ${each.quest ?? "no quest"}: ${lines(each.said)}, ${when}${handed}`,
		);
	}
	const others = counted.saidTo - counted.sessions.length;
	if (others > 0) {
		const theirs =
			counted.said - counted.sessions.reduce((sum, each) => sum + each.said, 0);
		text.push(
			others === 1
				? `The other session, said ${lines(theirs)}, is not listed: a shorter span lists it.`
				: `The other ${others} sessions, said ${lines(theirs)} between them, are not listed: a shorter span lists them.`,
		);
	}
	if (counted.started > 0) {
		text.push(
			`${lines(counted.started)} ${
				counted.started === 1 ? "was" : "were"
			} handed to ${sessions(counted.startedIn)} as ${
				counted.startedIn === 1 ? "it" : "they"
			} started, on a command line by a script, a reopen or a hand: counted apart, since which is not known.`,
		);
	}
	text.push(recordSaid(counted, from));
	if (counted.unread > 0) {
		text.push(
			`${lines(counted.unread)} in the files read ${
				counted.unread === 1 ? "names" : "name"
			} no time or session as the record writes one, and ${
				counted.unread === 1 ? "is" : "are"
			} not counted.`,
		);
	}
	if (counted.passedOver.length > 0) {
		text.push(`Not read: ${counted.passedOver.join("; ")}.`);
	}
	text.push(
		"No word of any line is read out. This is the record of this machine and of this session's realm: a line said at another machine, or to a session of another realm, is in that one's record alone.",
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
