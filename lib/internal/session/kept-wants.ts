/**
 * The file a session's question and its `Blocked:` are kept in, one a
 * session, under this machine's state: its shape, where it lies, and
 * its reading and writing.
 *
 * Here rather than with the workflow that says them
 * (extensions/away-workflow/kept-wants.ts), since a carry reads the
 * file where the session leaves and writes it where the session lands,
 * and neither end is that workflow: a session's kept wants are its
 * machine's, so one carried to another machine would start there with
 * none, or with what an earlier stay there left.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { scrubSecrets } from "../secrets/secrets.ts";
import { writeWhole } from "../write-whole.ts";
import { oneLine, wholeAsk } from "./wants.ts";

/** The wants kept on disk. */
export type KeptKind = "question" | "blocked";

const KEPT: ReadonlySet<string> = new Set(["question", "blocked"]);

/** Whether `kind` is a want that is kept on disk. */
export function isKept(kind: string): kind is KeptKind {
	return KEPT.has(kind);
}

/** A want as its file holds it while it stands. */
export interface KeptWant {
	readonly kind: KeptKind;
	/** Its one line. */
	readonly said: string;
	/** The whole of what it asks, where that says more. */
	readonly asked?: string;
	/** When it first stood, as an ISO time. */
	readonly since: string;
	/**
	 * It says only that a reply answered the person unseen, so their
	 * looking at it settles it.
	 */
	readonly answered?: true;
}

/** Where sessions' kept wants are, one file a session. */
export function keptWantsDir(): string {
	return join(stateDir("away-workflow"), "wants");
}

/** The file of `session`'s kept wants; its id is a name, never a path. */
function fileOf(dir: string, session: string): string {
	return join(dir, `${session.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
}

/** A kept want read from a file's entry, or nothing when it isn't one. */
function keptFrom(data: unknown): KeptWant | undefined {
	if (!isRecord(data) || typeof data.kind !== "string") return undefined;
	const { kind, said, asked, since, answered } = data;
	if (!isKept(kind)) return undefined;
	if (typeof said !== "string" || typeof since !== "string") return undefined;
	if (Number.isNaN(Date.parse(since))) return undefined;
	return {
		kind,
		said,
		...(typeof asked === "string" ? { asked } : {}),
		since,
		// Only a question is kept as an answer: a block is never only read.
		...(answered === true && kind === "question" ? { answered } : {}),
	};
}

/** The kept wants in a list as a file or a roll's record holds it, one a kind. */
export function keptIn(list: unknown): KeptWant[] {
	if (!Array.isArray(list)) return [];
	const standing = new Map<KeptKind, KeptWant>();
	for (const one of list) {
		const kept = keptFrom(one);
		if (kept) standing.set(kept.kind, kept);
	}
	return [...standing.values()];
}

/**
 * The wants `session`'s file says stand, none where it says none do;
 * nothing where it has no file, or one that can't be read.
 */
export function readKept(
	session: string,
	dir = keptWantsDir(),
): KeptWant[] | undefined {
	let read: unknown;
	try {
		read = JSON.parse(readFileSync(fileOf(dir, session), "utf8"));
	} catch {
		// No file, or one cut short: nothing is known of what stands.
		return undefined;
	}
	return isRecord(read) ? keptIn(read.wants) : undefined;
}

/**
 * What the running session `session` waits on its person for, for its
 * carry to name: what its file says stands, and none where it has no
 * file, since a session writes one the first time it says a want here,
 * so one without has said none on this machine and whatever an earlier
 * stay left where it lands is no longer so.
 */
export function standingWants(
	session: string,
	dir = keptWantsDir(),
): KeptWant[] {
	return readKept(session, dir) ?? [];
}

/** Write what stands for `session`, for its owner alone to read. */
export function writeKept(
	session: string,
	wants: readonly KeptWant[],
	dir = keptWantsDir(),
): void {
	writeWhole(fileOf(dir, session), `${JSON.stringify({ wants })}\n`, {
		mode: 0o600,
	});
}

/**
 * The wants a carry's done file names, as the machine the session lands
 * on keeps them. The file was written on another machine, a cloud room
 * among them, so nothing in it is taken as said: only a question and a
 * block are wants, each line is held to a want's one line and each ask
 * to a whole ask's length, with nothing that redraws a screen and no
 * credential, and a want said to stand from a time yet to come stands
 * from `now`, since a launcher orders what waits by how long it has.
 */
export function carriedWants(list: unknown, now = Date.now()): KeptWant[] {
	return keptIn(list).map((want) => {
		const said = oneLine(scrubSecrets(want.said).text);
		const asked =
			want.asked === undefined
				? undefined
				: wholeAsk(scrubSecrets(want.asked).text, said);
		return {
			kind: want.kind,
			said,
			...(asked === undefined ? {} : { asked }),
			since:
				Date.parse(want.since) > now ? new Date(now).toISOString() : want.since,
			...(want.answered === true ? { answered: want.answered } : {}),
		};
	});
}
