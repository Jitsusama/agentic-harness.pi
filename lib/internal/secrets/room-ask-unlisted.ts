/**
 * The programs other machines asked to run with a secret and were
 * refused for being on no list (room-ask-programs.ts), counted here at
 * home by name, so the list grows from what rooms asked for and not
 * from what anyone guessed they would.
 *
 * One small file in this machine's state holds each name with how
 * often it was asked for, when last and by which machine. A refusal
 * costs the asking machine nothing and none waits on Joel, so a room
 * may ask as often as it likes: the file holds a bounded number of
 * names, the one asked for longest ago going first, and a name is
 * kept only where it is written as a program's is.
 *
 * Counting fails nothing. The ask was refused whether or not it was
 * counted.
 */

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { withFileLock } from "../../core/internal/file-lock.ts";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { writeWhole } from "../write-whole.ts";

/** The most names the count holds. */
export const UNLISTED_NAMED_MOST = 200;

/** What the count holds of one program. */
export interface Unlisted {
	/** How many asks named it. */
	readonly asked: number;
	/** When the last did, as an ISO time. */
	readonly last: string;
	/** The machine the last came from. */
	readonly from: string;
}

/** Where this machine keeps the count. */
export function unlistedPath(): string {
	return join(stateDir("secret-run"), "room-asks-unlisted.json");
}

/** The count `path` holds, or none where it holds nothing that reads as one. */
export function unlistedAsked(path: string): Record<string, Unlisted> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch {
		// No file yet, or one half-written: the count begins anew.
		return {};
	}
	if (!isRecord(parsed)) return {};
	const held: Record<string, Unlisted> = {};
	for (const [name, value] of Object.entries(parsed)) {
		if (
			isRecord(value) &&
			typeof value.asked === "number" &&
			typeof value.last === "string" &&
			typeof value.from === "string"
		) {
			held[name] = { asked: value.asked, last: value.last, from: value.from };
		}
	}
	return held;
}

/**
 * Counts one ask from `machine` for `program`, a name on no list, in
 * the file at `path`, answering whether it was written. The names past
 * `UNLISTED_NAMED_MOST` go, those asked for longest ago first.
 */
export async function countUnlisted(opts: {
	readonly path: string;
	readonly program: string;
	readonly machine: string;
	readonly now?: () => Date;
}): Promise<boolean> {
	try {
		mkdirSync(dirname(opts.path), { recursive: true });
		await withFileLock(opts.path, async () => {
			const held = unlistedAsked(opts.path);
			const before = held[opts.program]?.asked ?? 0;
			held[opts.program] = {
				asked: before + 1,
				last: (opts.now?.() ?? new Date()).toISOString(),
				from: opts.machine,
			};
			const kept = Object.entries(held)
				.sort(([, one], [, other]) => other.last.localeCompare(one.last))
				.slice(0, UNLISTED_NAMED_MOST);
			writeWhole(
				opts.path,
				`${JSON.stringify(Object.fromEntries(kept), null, "\t")}\n`,
			);
		});
		return true;
	} catch {
		// A count that can't be kept changes nothing of the refusal.
		return false;
	}
}
