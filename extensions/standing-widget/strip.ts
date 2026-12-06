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
import {
	STANDING_PARTS,
	type Standing,
	type StandingPart,
} from "./standing.ts";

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
 * enough has.
 */
export function stripRows(
	standing: Standing,
	width: number,
	theme: RenderTheme,
	today: Date = new Date(),
	passed?: string,
): string[] {
	const said = STANDING_PARTS.flatMap((part) => {
		const line = standing[part];
		return line ? [{ part, line, time: timeOf(new Date(line.at), today) }] : [];
	});
	// Times line up too, though one from another day is longer.
	const timeWidth = Math.max(0, ...said.map((one) => one.time.length));
	return said.map(({ part, line, time }) => {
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
		return truncateToWidth(`${lead}  ${when}  ${behind}${line.text}`, width);
	});
}

/**
 * The name whatever starts a session gives the person's zone by, where
 * the machine's clock is not theirs: a cloud room's runs in UTC, and a
 * session there is read through the person's one window as if it ran
 * at home, so on 6 December every time on a room's strip read five
 * hours out. The harness sets no other machine's environment, so the
 * start names it. Only what the person reads goes by it, never a
 * command the session runs, which is why it is no `TZ`.
 */
export const PERSON_ZONE = "PI_PERSON_ZONE";

/** What a clock reads of a moment: its day, weekday, hour and minute. */
function readOf(at: Date, zone: string | undefined): Record<string, string> {
	const parts = new Intl.DateTimeFormat("en-GB", {
		...(zone === undefined ? {} : { timeZone: zone }),
		hourCycle: "h23",
		hour: "2-digit",
		minute: "2-digit",
		weekday: "short",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(at);
	return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

/**
 * A line's time: its hour and minute, with its weekday when not
 * today's, as a clock in the person's zone reads them where `env`
 * names one ({@link PERSON_ZONE}), and as the machine's does where it
 * names none, or no zone the runtime knows.
 */
export function timeOf(
	at: Date,
	today: Date,
	env: Record<string, string | undefined> = process.env,
): string {
	const named = env[PERSON_ZONE];
	const read = (zone: string | undefined) => {
		const said = readOf(at, zone);
		const now = readOf(today, zone);
		const clock = `${said.hour}:${said.minute}`;
		const sameDay = ["year", "month", "day"].every(
			(part) => said[part] === now[part],
		);
		return sameDay ? clock : `${said.weekday} ${clock}`;
	};
	if (!named) return read(undefined);
	try {
		return read(named);
	} catch {
		// No zone the runtime knows: the machine's clock, as with none named.
		return read(undefined);
	}
}
