/**
 * The standing drawn as the strip above the input: a row a line said,
 * each led by its mark and name in its kind's colour, its time muted,
 * then its words, cut to the width rather than wrapped, so the strip
 * never grows past three rows. Where work has passed the Now line
 * (`passed.ts`), the row says how many turns ago it was said, before
 * the line's words and short enough to leave them room.
 */

import { truncateToWidth } from "@earendil-works/pi-tui";
import type { RenderTheme } from "../../lib/ui/tool-call.ts";
import type { Counted } from "./count.ts";
import {
	STANDING_PARTS,
	type Standing,
	type StandingPart,
} from "./standing.ts";

/** What stands between the count and the session's own words. */
const BESIDE = " · ";

/** How each line is named on the strip, with its mark and colour. */
const SHOWN: Record<
	StandingPart,
	{ readonly mark: string; readonly name: string; readonly role: string }
> = {
	landed: { mark: "✓", name: "Landed", role: "success" },
	now: { mark: "▸", name: "Now", role: "accent" },
	waitingOn: { mark: "◷", name: "Waiting on", role: "warning" },
};

/** The widest name, so every line's words start in one column. */
const NAME_WIDTH = Math.max(
	...Object.values(SHOWN).map((shown) => shown.name.length),
);

/**
 * The strip's rows for `standing` at `width`, times read against
 * `today`: a time from another day says its weekday too. `passed` is
 * what the strip says of work that has passed the Now line, when
 * enough has. `zone` is the person's, where the session's start named
 * one ({@link personZone}); with none the machine's clock is read.
 * `count` is the count of the quest's changes (`count.ts`), said on
 * the Landed row before the session's own words, and by itself, at the
 * time its last change landed, where the session said none.
 */
export function stripRows(
	standing: Standing,
	width: number,
	theme: RenderTheme,
	today: Date = new Date(),
	passed?: string,
	zone?: string,
	count?: Counted,
): string[] {
	const clock = clockIn(zone);
	const said = STANDING_PARTS.flatMap((part) => {
		const line = standing[part];
		// Stub: the count isn't drawn yet.
		void count;
		const beside = undefined as Counted | undefined;
		if (line === undefined && beside === undefined) return [];
		const at = line?.at ?? beside?.at;
		const words = [beside?.words, line?.text]
			.filter((one) => one !== undefined)
			.join(BESIDE);
		return [
			{
				part,
				words,
				time: at === undefined ? "" : timeBy(clock, new Date(at), today),
			},
		];
	});
	// Times line up too, though one from another day is longer.
	const timeWidth = Math.max(0, ...said.map((one) => one.time.length));
	return said.map(({ part, words, time }) => {
		const shown = SHOWN[part];
		const lead = theme.fg(
			shown.role,
			`${shown.mark} ${shown.name.padEnd(NAME_WIDTH)}`,
		);
		const when = theme.fg("muted", time.padStart(timeWidth));
		const behind =
			part === "now" && passed !== undefined
				? `${theme.fg("warning", `${passed}:`)} `
				: "";
		return truncateToWidth(`${lead}  ${when}  ${behind}${words}`, width);
	});
}

/**
 * The name whatever starts a session gives the person's zone by, where
 * the machine's clock is not theirs: a cloud room's runs in UTC, and a
 * session there is read through the person's one window as if it ran
 * at home, so on 6 December every time on a room's strip read five
 * hours out. The harness sets no other machine's environment, so the
 * start names it. Only the strip the person reads goes by it: what a
 * session is told of its lines' times stays on the machine's clock, as
 * every other time in its context is, and so does every command it
 * runs, which is why it is no `TZ`.
 */
export const PERSON_ZONE = "PI_PERSON_ZONE";

/** What stands for a time no clock can read, as a kept line's may be. */
const NO_TIME = "--:--";

/** What a clock reads of a moment: its day, weekday, hour and minute. */
type Clock = (at: Date) => Record<string, string>;

/**
 * A clock in `zone`, or the machine's with none. Throws for a name
 * that is no zone the runtime knows.
 */
function clockIn(zone: string | undefined): Clock {
	const format = new Intl.DateTimeFormat("en-GB", {
		...(zone === undefined ? {} : { timeZone: zone }),
		hourCycle: "h23",
		hour: "2-digit",
		minute: "2-digit",
		weekday: "short",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	return (at) =>
		Object.fromEntries(
			format.formatToParts(at).map(({ type, value }) => [type, value]),
		);
}

/**
 * The zone `env` names as the person's ({@link PERSON_ZONE}), when it
 * is one the runtime knows, and none otherwise, so the machine's clock
 * is read.
 */
export function personZone(
	env: Record<string, string | undefined>,
): string | undefined {
	const named = env[PERSON_ZONE]?.trim();
	if (!named) return undefined;
	try {
		clockIn(named);
		return named;
	} catch {
		// No zone the runtime knows: the machine's clock, as with none named.
		return undefined;
	}
}

/** `at` as `clock` reads it against `today`. */
function timeBy(clock: Clock, at: Date, today: Date): string {
	// A kept line's time may be a number no date holds, which a clock
	// refuses to read: the row is still drawn.
	if (Number.isNaN(at.getTime()) || Number.isNaN(today.getTime())) {
		return NO_TIME;
	}
	const said = clock(at);
	const now = clock(today);
	const time = `${said.hour}:${said.minute}`;
	const sameDay = ["year", "month", "day"].every(
		(part) => said[part] === now[part],
	);
	return sameDay ? time : `${said.weekday} ${time}`;
}

/**
 * A line's time: its hour and minute, with its weekday when not
 * today's, as a clock in `zone` reads them, or the machine's with none.
 */
export function timeOf(at: Date, today: Date, zone?: string): string {
	return timeBy(clockIn(zone), at, today);
}
