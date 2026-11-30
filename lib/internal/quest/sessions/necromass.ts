/**
 * What a cell left when it ended: its necromass, one JSON line a session
 * that core's necromass sweep writes to the humus, a file a day for each
 * machine, `<humus>/<machine>/<day>.jsonl`. A quest is the hypha a line
 * names, so the next session on a quest reads how the last one ended,
 * what it learnt and what it left undone, rather than rebuilding it from
 * the journal (WCJQSG [dcf4284c], 29 November).
 *
 * The learnt and undone lines are the cell's own words: the sweep takes
 * the last `necromass: {...}` line an assistant wrote, alone on its line,
 * so a session asked to end is asked to write one first. The pattern and
 * the limits here are the sweep's own (core.nix modules/necromass).
 */

import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord } from "../../record.ts";

/** Where a cell's tip was when it ended. */
export interface NecromassTip {
	readonly tree?: string | null;
	readonly branch?: string | null;
	readonly commit?: string | null;
}

/** One ended session's line, as the sweep writes it; only what is read here. */
export interface Necromass {
	readonly session: string;
	readonly ended: string;
	readonly hypha: string;
	readonly cell?: string;
	readonly machine?: string;
	readonly born?: string | null;
	readonly how?: string;
	readonly end_reason?: string | null;
	readonly turns?: number;
	readonly eaten_usd?: number;
	readonly landings?: readonly string[];
	readonly ticked?: readonly string[];
	readonly tip?: NecromassTip;
	readonly learnt?: readonly string[];
	readonly undone?: readonly string[];
	readonly title?: string | null;
}

/** The newest days of the humus read, so a search never walks a year of it. */
export const DAYS_READ = 14;

/** The sweep's own words, alone on a line of an assistant's text. */
export const OWN_WORDS = /^necromass:\s*(\{.*\})\s*$/m;

/** How many learnt and undone lines a necromass keeps, and how long each. */
export const LEARNT_AT_MOST = 5;
export const UNDONE_AT_MOST = 3;
export const LINE_AT_MOST = 300;

/** How long an end waits for a session's own line before going ahead. */
export const OWN_WORDS_WAIT_MS = 120_000;

/** How often the wait looks for the line. */
export const OWN_WORDS_LOOK_MS = 2_000;

/** The humus, where XDG_STATE_HOME or ~/.local/state keeps it. */
export function humusDir(
	env: NodeJS.ProcessEnv = process.env,
	home: string = homedir(),
): string {
	const state = env.XDG_STATE_HOME?.trim() || join(home, ".local", "state");
	return join(state, "humus");
}

/** The names a folder holds, or none when it can't be read. */
function namesIn(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		// No humus yet, or a machine's folder gone: nothing is there to read.
		return [];
	}
}

const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;

function strings(value: unknown): value is readonly string[] {
	return Array.isArray(value) && value.every((one) => typeof one === "string");
}

/** Whether a parsed line is a necromass, as far as it is read here. */
export function isNecromass(value: unknown): value is Necromass {
	return (
		isRecord(value) &&
		typeof value.session === "string" &&
		typeof value.ended === "string" &&
		typeof value.hypha === "string" &&
		(value.learnt === undefined || strings(value.learnt)) &&
		(value.undone === undefined || strings(value.undone))
	);
}

function endedAt(line: Necromass): number {
	const at = Date.parse(line.ended);
	return Number.isNaN(at) ? 0 : at;
}

/**
 * Every necromass of `hypha` in the newest {@link DAYS_READ} days of the
 * humus, across each machine's folder, newest ended first. A session the
 * sweep read again, its log having grown, keeps its newest line alone.
 */
export function necromassOf(
	hypha: string,
	options: { readonly humus?: string; readonly days?: number } = {},
): Necromass[] {
	const humus = options.humus ?? humusDir();
	const files = namesIn(humus).flatMap((machine) =>
		namesIn(join(humus, machine))
			.filter((name) => DAY_FILE.test(name))
			.map((day) => ({ day, path: join(humus, machine, day) })),
	);
	const days = [...new Set(files.map((one) => one.day))]
		.sort()
		.reverse()
		.slice(0, options.days ?? DAYS_READ);
	const bySession = new Map<string, Necromass>();
	for (const { path } of files.filter((one) => days.includes(one.day))) {
		for (const line of linesOf(path)) {
			if (line.hypha !== hypha) continue;
			const kept = bySession.get(line.session);
			if (!kept || endedAt(line) >= endedAt(kept))
				bySession.set(line.session, line);
		}
	}
	return [...bySession.values()].sort((a, b) => endedAt(b) - endedAt(a));
}

function linesOf(path: string): Necromass[] {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		// A day removed while it was listed holds nothing now.
		return [];
	}
	const lines: Necromass[] = [];
	for (const raw of text.split("\n")) {
		if (!raw.trim()) continue;
		try {
			const line: unknown = JSON.parse(raw);
			if (isNecromass(line)) lines.push(line);
		} catch {
			// A line cut short as it was written is skipped; the rest still read.
		}
	}
	return lines;
}

/** A line's time as the person reads it, to the minute. */
function minute(iso: string | null | undefined): string {
	return iso ? iso.replace("T", " ").slice(0, 16) : "an unknown time";
}

/** One necromass in words, for the model to read. */
export function necromassSaid(line: Necromass): string {
	const cell = line.cell ?? line.session.slice(-8).toUpperCase();
	const how = line.how ?? "unknown";
	const why = line.end_reason ? `, ${line.end_reason}` : "";
	const spent = [
		line.turns === undefined ? undefined : `${line.turns} turns`,
		line.eaten_usd === undefined ? undefined : `$${line.eaten_usd}`,
	].filter((one) => one !== undefined);
	const out = [
		`Cell ${cell} (session ${line.session}${line.machine ? ` on ${line.machine}` : ""}) ended ${minute(line.ended)}, ${how}${why}${spent.length > 0 ? `, after ${spent.join(" and ")}` : ""}.`,
	];
	const tip = [
		line.tip?.tree ? `tree ${line.tip.tree}` : undefined,
		line.tip?.branch ? `branch ${line.tip.branch}` : undefined,
		line.tip?.commit ? `commit ${line.tip.commit}` : undefined,
	].filter((one) => one !== undefined);
	if (tip.length > 0) out.push(`Its tip: ${tip.join(", ")}.`);
	if (line.landings && line.landings.length > 0)
		out.push(`It landed ${line.landings.join(", ")}.`);
	if (line.learnt && line.learnt.length > 0)
		out.push("It learnt:", ...line.learnt.map((one) => `- ${one}`));
	if (line.undone && line.undone.length > 0)
		out.push("It left undone:", ...line.undone.map((one) => `- ${one}`));
	if (!line.learnt?.length && !line.undone?.length)
		out.push("It left no words of its own.");
	return out.join("\n");
}

/**
 * What a session that loads a quest reads first: the newest necromass
 * on it, or nothing when no cell on it has ended in the days read.
 */
export function firstRead(
	hypha: string,
	options: { readonly humus?: string } = {},
): string | undefined {
	const newest = necromassOf(hypha, options)[0];
	if (!newest) return undefined;
	return [
		`The last cell on ${hypha} to end left this necromass:`,
		necromassSaid(newest),
		"quest action=necromass lists every one kept.",
	].join("\n");
}

/** A session's own learnt and undone lines, as one text says them. */
export interface OwnWords {
	readonly learnt: readonly string[];
	readonly undone: readonly string[];
}

/** The own words one text holds, as the sweep would take them. */
export function ownWordsIn(text: string): OwnWords | undefined {
	const found = OWN_WORDS.exec(text);
	if (!found?.[1]) return undefined;
	try {
		const own: unknown = JSON.parse(found[1]);
		if (!isRecord(own)) return undefined;
		return {
			learnt: strings(own.learnt) ? own.learnt : [],
			undone: strings(own.undone) ? own.undone : [],
		};
	} catch {
		// Not JSON, as the ask's own example isn't: the sweep skips it too.
		return undefined;
	}
}

/** Whether a log entry is an assistant's message holding own words. */
function entrySaysOwnWords(entry: unknown): boolean {
	if (!isRecord(entry) || entry.type !== "message") return false;
	const message = entry.message;
	if (!isRecord(message) || message.role !== "assistant") return false;
	const content = message.content;
	if (!Array.isArray(content)) return false;
	return content.some(
		(block: unknown) =>
			isRecord(block) &&
			block.type === "text" &&
			typeof block.text === "string" &&
			ownWordsIn(block.text) !== undefined,
	);
}

/** Whether a session's entries hold its own necromass line. */
export function entriesSayOwnWords(entries: readonly unknown[]): boolean {
	return entries.some(entrySaysOwnWords);
}

/**
 * Whether a session's log, from byte `from` on, holds its own line:
 * the log another process writes, read as text.
 */
export function logSaysOwnWords(log: string, from = 0): boolean {
	let text: string;
	try {
		text = readFileSync(log).subarray(from).toString("utf8");
	} catch {
		// A log gone can't say it; the wait ends at its time.
		return false;
	}
	if (!text.includes("necromass:")) return false;
	return text.split("\n").some((raw) => {
		if (!raw.includes("necromass:")) return false;
		try {
			return entrySaysOwnWords(JSON.parse(raw));
		} catch {
			// A line still being written is read at the next look.
			return false;
		}
	});
}

/**
 * The one ask a session is sent as it is ended, saying who ends it. Its
 * example isn't JSON, so a session quoting it leaves no line.
 */
export function ownWordsAsk(endedBy: string): string {
	return [
		`This session is being ended (${endedBy}). Before it ends, leave your necromass for the next cell on this quest: write this alone on one line of your reply's text, as one-line JSON, not in a tool call:`,
		'necromass: {"learnt": [...], "undone": [...]}',
		`At most ${LEARNT_AT_MOST} learnt and ${UNDONE_AT_MOST} undone, each under ${LINE_AT_MOST} characters: what you learnt that the next cell can't read from the code or the journal, and what you leave undone with where it stands. Write that line and stop; the end goes ahead in about ${OWN_WORDS_WAIT_MS / 60_000} minutes whether or not it is written.`,
	].join("\n");
}

/** What waiting for a session's own line needs. */
export interface OwnWordsWait {
	/** Whether the line is written yet. */
	readonly said: () => boolean;
	readonly waitMs?: number;
	readonly lookMs?: number;
}

/**
 * Wait until the line is written or its time passes; answers whether it was written. Never rejects, and its timers
 * never hold a process open.
 */
export function waitForOwnWords(wait: OwnWordsWait): Promise<boolean> {
	const until = Date.now() + (wait.waitMs ?? OWN_WORDS_WAIT_MS);
	const said = (): boolean => {
		try {
			return wait.said();
		} catch {
			// A look that can't be made is no line; the next one may be.
			return false;
		}
	};
	return new Promise((resolve) => {
		const look = (): void => {
			if (said()) resolve(true);
			else if (Date.now() >= until) resolve(false);
			else setTimeout(look, wait.lookMs ?? OWN_WORDS_LOOK_MS).unref?.();
		};
		look();
	});
}
