/**
 * A command's clock, which stands still while the command says it waits
 * its turn.
 *
 * A clock that ends a command which will never finish should not end one
 * that is only queued. A push to World waits at the push gate's hook,
 * for as long as half an hour, while another push runs, and a clock
 * counting that wait stopped queued pushes before their turn came. So a
 * command that names a turn is read as it speaks: from the line saying
 * it waits until one saying its turn came, the run's clock stands still
 * and a wait's own clock runs instead, so a wait that never ends is
 * still ended. The wait's clock counts every wait together, so a command
 * saying it waits over and over still ends.
 *
 * A wait is heard only from a line that starts with its mark, as a
 * program's own words do, so a line another program passed on, as git's
 * `remote: ` lines, holds nothing. Given a phrase, the wait is heard
 * from a whole line that starts with the mark and holds the phrase
 * anywhere, so a program that rewords the rest of its line still holds
 * the clock. The end of a wait may be heard anywhere in a line, since
 * hearing one only starts the clock again. A carriage return starts a
 * line as a newline does, since a gate may redraw its line with one.
 *
 * Whoever listens is told as a wait starts and as it ends, in words that
 * name the command, so a command quiet for half an hour reads as waiting
 * its turn rather than hung, and a clock that runs out says how long the
 * command ran and how long it waited, each apart, since a run's ten
 * minutes said alone after forty reads as a clock that counted the wait.
 *
 * A clock may also be told how to ask whether the command still works.
 * Then, as the run's clock runs out, a command still working gets the
 * whole clock again, so the clock bounds how long it may go doing
 * nothing rather than how long it may take: a push under a disk
 * throttle read for over ten minutes and was ended as hung. A working
 * command gets the clock again only so many times, since whatever
 * trickles a byte now and then, as ssh's keepalives to a server that
 * answers them but no longer works, would otherwise keep it forever.
 * Six clocks of the work tool's ten minutes is an hour: the pushes ended
 * as hung on 1 December were still reading at ten, and the queue's own
 * record holds a 97-minute push, run on its clock of five hours, so an
 * hour is a step past ten minutes rather than a bound sized to every
 * push seen.
 *
 * Both clocks read the global `performance.now()`, which a change to
 * the wall clock doesn't move, and which a test's fake timers move as
 * they move the clocks' timers.
 */

/** How a command says it waits its turn, and how long it may wait. */
export interface Turn {
	/** What a line of its stderr starts with when a wait starts. */
	waits: string;
	/** What else that line holds, anywhere after the mark, if anything. */
	saying?: string;
	/** What it says when the wait ends: any one of these. */
	goes: readonly string[];
	/** The longest its waits, all together, may hold the run's clock. */
	longestMs: number;
	/** What holds the turn, as a person knows it, as `World's push gate`. */
	keeper?: string;
}

/** What the clock was told: what the command said since, and the end. */
export interface Clock {
	/** Read what the command has said on stderr so far, all of it. */
	heard(stderr: string): void;
	/** Stop every timer, the command having ended. */
	stop(): void;
}

/** How many milliseconds make a second. */
const MS_PER_SECOND = 1000;

/** How many seconds make a minute. */
const SECONDS_PER_MINUTE = 60;

/** How many times a command still working gets the whole clock again. */
export const WORKING_RENEWS_AT_MOST = 5;

/**
 * A clock of `timeoutMs` that calls `timedOut` with why once it runs out,
 * standing still through each wait `turn` names, and telling `told` as
 * each wait starts and ends. A turn with an empty mark is no turn, since
 * an empty mark is found everywhere. With `working`, asked each time the
 * run's clock runs out, a command that still works starts the clock
 * again, at most `WORKING_RENEWS_AT_MOST` times.
 */
export function startClock(
	timeoutMs: number,
	given: Turn | undefined,
	timedOut: (why: string) => void,
	command: string,
	told?: (words: string) => void,
	working?: () => boolean,
): Clock {
	const began = performance.now();
	let again = false;
	let renewed = 0;
	const turn = heardAs(given);
	const at = turn?.keeper === undefined ? "" : ` at ${turn.keeper}`;
	let left = timeoutMs;
	let waitLeft = turn?.longestMs ?? 0;
	let waits = 0;
	let since = performance.now();
	let timer: NodeJS.Timeout | undefined;
	let waiting = false;
	// How far into stderr, read after a line's end so its first line
	// starts as every other does, has been read for a mark, so each
	// mark is found once, including one split across two chunks.
	let read = 0;

	// Each clock keeps what it has left when the other takes over.
	const spent = (): number => {
		const now = performance.now();
		const took = now - since;
		since = now;
		return took;
	};
	const waited = (): number => (turn?.longestMs ?? 0) - waitLeft;
	const runOut = (): void => {
		const still = working?.() === true;
		if (still && renewed >= WORKING_RENEWS_AT_MOST) {
			const ran = inWords(timeoutMs * (renewed + 1));
			const turned =
				waits > 0
					? `, besides waiting its turn${at} for ${inWords(waited())}`
					: "";
			timedOut(
				`${command} timed out still working after running ${ran}, the most a working command may run${turned}`,
			);
			return;
		}
		if (still) {
			again = true;
			renewed += 1;
			spent();
			left = timeoutMs;
			timer = runFor();
			return;
		}
		const took = Math.round(performance.now() - began);
		const idle = again ? " doing nothing" : "";
		if (waits > 0) {
			timedOut(
				`${command} timed out after running ${inWords(timeoutMs)}${idle}, besides waiting its turn${at} for ${inWords(waited())}`,
			);
			return;
		}
		timedOut(
			again
				? `${command} timed out after ${timeoutMs} ms doing nothing, ${took} ms in`
				: `${command} timed out after ${timeoutMs} ms`,
		);
	};
	const runFor = (): NodeJS.Timeout => setTimeout(runOut, left);
	// Told once its clock is armed, since a listener that throws must
	// leave the command timed.
	const tell = (words: string): void => {
		try {
			told?.(words);
		} catch {
			// What the row shows is the listener's to keep; the clock goes on.
		}
	};
	const run = (): void => {
		const thisWait = spent();
		waitLeft = Math.max(0, waitLeft - thisWait);
		timer = runFor();
		tell(`${command}'s turn${at} came after ${inWords(thisWait)}`);
	};
	const hold = (longestMs: number): void => {
		left = Math.max(0, left - spent());
		waits += 1;
		timer = setTimeout(() => {
			const over = waits === 1 ? "" : ` over ${waits} waits`;
			timedOut(
				`${command} waited its turn${at} for ${inWords(longestMs)} in all${over}, the longest its waits may take, after running ${inWords(timeoutMs - left)}`,
			);
		}, waitLeft);
		tell(`${command} waits its turn${at}, its clock standing still`);
	};

	timer = runFor();
	return {
		heard(stderr) {
			if (turn === undefined) return;
			// A gate redrawing its line with a carriage return starts a line
			// there as a newline does; one character for one keeps `read` true.
			const text = `\n${stderr}`.replaceAll("\r", "\n");
			for (;;) {
				const found = waiting
					? endOf(text, turn.goes, read)
					: waitIn(text, turn, read);
				read = found.from;
				if (found.end === undefined) return;
				clearTimeout(timer);
				waiting = !waiting;
				if (waiting) hold(turn.longestMs);
				else run();
			}
		},
		stop() {
			clearTimeout(timer);
		},
	};
}

/** A span of time as a person reads it: milliseconds, seconds or minutes. */
function inWords(ms: number): string {
	const whole = Math.max(0, Math.round(ms));
	if (whole < MS_PER_SECOND) return `${whole} ms`;
	const seconds = Math.round(whole / MS_PER_SECOND);
	if (seconds < SECONDS_PER_MINUTE) return `${seconds} s`;
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
	const rest = seconds % SECONDS_PER_MINUTE;
	return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** The turn as read: without its empty marks, and none with no mark left. */
function heardAs(turn: Turn | undefined): Turn | undefined {
	if (turn === undefined || turn.waits === "") return undefined;
	const goes = turn.goes.filter((mark) => mark !== "");
	return goes.length === 0 ? undefined : { ...turn, goes };
}

/** Where a mark was found to end, if it was, and where to read on from. */
interface Found {
	readonly end?: number;
	readonly from: number;
}

/**
 * Where the first line from `from` saying `turn`'s wait ends: a line
 * starting with its mark and, given a phrase, holding it, the wait ending
 * where the phrase does, so a turn said past it is heard however the line
 * was split. A line not yet ended already holding it is a wait, since the
 * gate may wait before it ends the line; one not holding it yet is read
 * again once more is said, since its phrase may follow.
 */
function waitIn(text: string, turn: Turn, from: number): Found {
	const mark = `\n${turn.waits}`;
	let at = from;
	for (;;) {
		const start = text.indexOf(mark, at);
		if (start === -1) {
			return { from: Math.max(at, text.length - mark.length + 1) };
		}
		if (turn.saying === undefined) {
			const end = start + mark.length;
			return { end, from: end };
		}
		const lineEnd = text.indexOf("\n", start + 1);
		const line = lineEnd === -1 ? text.length : lineEnd;
		const said = text.slice(start, line).indexOf(turn.saying);
		if (said !== -1) {
			const end = start + said + turn.saying.length;
			return { end, from: end };
		}
		if (lineEnd === -1) return { from: start };
		at = lineEnd;
	}
}

/** Where the first of `marks` found in `text` from `from` ends. */
function endOf(text: string, marks: readonly string[], from: number): Found {
	let end: number | undefined;
	let start = Number.POSITIVE_INFINITY;
	for (const mark of marks) {
		const at = text.indexOf(mark, from);
		if (at !== -1 && at < start) {
			start = at;
			end = at + mark.length;
		}
	}
	if (end !== undefined) return { end, from: end };
	const longest = Math.max(...marks.map((mark) => mark.length));
	return { from: Math.max(from, text.length - longest + 1) };
}
