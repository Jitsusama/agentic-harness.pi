/**
 * Which entries of a folder's own .pi hold code pi would run outside
 * the fence: its extensions, MCP servers and packages, and the settings
 * that start a program or name code. Skills, prompts, themes and the
 * system prompt files are words pi reads, and the other settings change
 * how pi behaves, not what runs.
 *
 * One list for two readers. A host pins the code by its contents and
 * loads it only as allowed (host/engine/project-code.ts); a plain pi
 * has no pins, so in a tree an agent cut, which a fenced command or a
 * carry can write, it asks only whether the folder holds any
 * (extensions/work-integration/tree-trust.ts).
 */
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readSync,
} from "node:fs";
import { join } from "node:path";
import { isGone } from "../files/errno.ts";

/** The entries of a folder's .pi that pi runs as code, as pi names them. */
export const CODE_ENTRIES = ["extensions", "mcp.json", "npm", "git"] as const;

/**
 * The settings that start a program outside the sandbox, or say where
 * pi sends its traffic or keeps its conversations. The rest, such as
 * compaction's, change how pi behaves, not what runs, so they stay
 * under pi's own trust alone.
 */
export const CODE_SETTINGS = [
	"packages",
	"extensions",
	"shellPath",
	"shellCommandPrefix",
	"npmCommand",
	"selfUpdateCommand",
	"externalEditor",
	"httpProxy",
	"sessionDir",
] as const;

/** The folder's own settings, of which only CODE_SETTINGS count. */
const SETTINGS = "settings.json";

/** The largest settings read for their keys; larger ones count unread. */
const MOST_SETTINGS = 1024 * 1024;

/**
 * The entries of `cwd`'s own .pi that hold code, each as its place in
 * the folder, the settings with the keys that count; none where it
 * holds none. Only what is there is asked, never what it holds, so a
 * large .pi costs no more than a small one. Settings pi can't read as
 * settings, or that can't be read here, count whole, since what pi
 * would make of them can't be said.
 */
export function codeHeld(cwd: string): string[] {
	const base = join(cwd, ".pi");
	const entries = CODE_ENTRIES.filter((entry) => there(join(base, entry)));
	const settings = settingsCode(join(base, SETTINGS));
	return [
		...entries.map((entry) => `.pi/${entry}`),
		...(settings === undefined ? [] : [settings]),
	];
}

/** Whether anything stands at `path`, a link that leads nowhere included. */
function there(path: string): boolean {
	try {
		return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
	} catch (error) {
		// A .pi that is a file holds nothing. Anything else unreadable
		// counts as there: pi may still load what lies behind it.
		return !isGone(error);
	}
}

/** How the settings at `file` count as code, or nothing where they don't. */
function settingsCode(file: string): string | undefined {
	const whole = `.pi/${SETTINGS}`;
	let parsed: unknown;
	try {
		const read = smallFile(file);
		if (read === undefined) return undefined;
		if (read === "unread") return whole;
		parsed = JSON.parse(read.text);
	} catch {
		// Not settings pi can read, or not readable here.
		return whole;
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return whole;
	}
	const keys = CODE_SETTINGS.filter((key) => key in parsed);
	return keys.length === 0 ? undefined : `${whole} (${keys.join(", ")})`;
}

/**
 * The text of the file at `path`, no further than the size it had when
 * opened; nothing where none is there, and "unread" for one past the
 * size read. Opened without waiting, so a pipe put there can't hold a
 * pi's start up: a pipe, a device or a folder has no text that reads
 * as settings, and counts whole for that.
 */
function smallFile(
	path: string,
): { readonly text: string } | "unread" | undefined {
	let fd: number;
	try {
		fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
	} catch (error) {
		if (isGone(error)) return undefined;
		throw error;
	}
	try {
		const seen = fstatSync(fd);
		if (seen.size > MOST_SETTINGS) return "unread";
		const text = Buffer.alloc(seen.size);
		const got = readSync(fd, text, 0, seen.size, 0);
		return { text: text.subarray(0, got).toString("utf8") };
	} finally {
		closeSync(fd);
	}
}
