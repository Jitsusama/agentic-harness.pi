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
import { oneLine as folded } from "../../mesh/one-line.ts";
import { isGone } from "../files/errno.ts";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { scrubSecrets } from "../secrets/secrets.ts";
import { writeWhole } from "../write-whole.ts";
import { ASKED_CHARS, oneLine, wholeAsk } from "./wants.ts";

/** How long a file nothing wrote to is kept: its session is long gone. */
export const KEPT_FOR_MS = 30 * 24 * 60 * 60 * 1000;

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

/**
 * A question its session took back by its own word, kept beside what
 * stands so the same ask said again soon after is known for the one
 * that stood, through a park as through a reload.
 */
export interface TakenAsk {
	/** Its one line, as it was kept. */
	readonly said: string;
	/** When it first stood, as an ISO time. */
	readonly since: string;
	/** When it was taken back, as an ISO time. */
	readonly at: string;
}

/** A taken ask read from a file, or nothing when it isn't one. */
function takenFrom(data: unknown): TakenAsk | undefined {
	if (!isRecord(data)) return undefined;
	const { said, since, at } = data;
	if (typeof said !== "string" || said === "") return undefined;
	if (typeof since !== "string" || typeof at !== "string") return undefined;
	if (Number.isNaN(Date.parse(since)) || Number.isNaN(Date.parse(at))) {
		return undefined;
	}
	return { said, since, at };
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
 * What a session's file says of what stands: its wants, with how
 * many entries its list named, wants or not; or that no file is
 * there, or that one is and nothing of it can be read.
 */
type Kept =
	| {
			readonly wants: KeptWant[];
			readonly named: number;
			readonly taken?: TakenAsk;
	  }
	| "absent"
	| "unread";

/** What `session`'s file says stands, or how it says nothing. */
function keptOf(session: string, dir: string): Kept {
	let text: string;
	try {
		text = readFileSync(fileOf(dir, session), "utf8");
	} catch (error) {
		// Nothing at its path is no file; any other failure hides one.
		return isGone(error) ? "absent" : "unread";
	}
	try {
		const read: unknown = JSON.parse(text);
		if (!isRecord(read)) return "unread";
		const named = Array.isArray(read.wants) ? read.wants.length : 0;
		const taken = takenFrom(read.taken);
		return { wants: keptIn(read.wants), named, ...(taken ? { taken } : {}) };
	} catch {
		// Cut short, or never a kept file: nothing is known of what stands.
		return "unread";
	}
}

/**
 * The wants `session`'s file says stand, none where it says none do;
 * nothing where it has no file, or one that can't be read.
 */
export function readKept(
	session: string,
	dir = keptWantsDir(),
): KeptWant[] | undefined {
	const kept = keptOf(session, dir);
	return typeof kept === "string" ? undefined : kept.wants;
}

/**
 * What the running session `session` waits on its person for, for its
 * carry to name: what its file says stands, and none where it has no
 * file, since a session writes one the first time it says a want here,
 * so one without has kept none on this machine and whatever an earlier
 * stay left where it lands is no longer so. Nothing where a file is
 * there and can't be read, or names a list in which nothing reads as
 * a want: one may stand in it, so its carry says nothing of them and
 * what is kept where it lands stays.
 */
export function standingWants(
	session: string,
	dir = keptWantsDir(),
): KeptWant[] | undefined {
	const kept = keptOf(session, dir);
	if (kept === "absent") return [];
	if (kept === "unread") return undefined;
	return kept.wants.length === 0 && kept.named > 0 ? undefined : kept.wants;
}

/**
 * The question `session`'s file says it took back, or none: where it
 * says none, has no file, or can't be read.
 */
export function readTaken(
	session: string,
	dir = keptWantsDir(),
): TakenAsk | undefined {
	// Not built yet: the tests beside this say what it is to do.
	void keptOf(session, dir);
	return undefined;
}

/**
 * Write what stands for `session`, and the question it took back
 * where it remembers one, for its owner alone to read. Written with
 * no `taken`, the file says it remembers none.
 */
export function writeKept(
	session: string,
	wants: readonly KeptWant[],
	dir = keptWantsDir(),
	taken?: TakenAsk,
): void {
	writeWhole(
		fileOf(dir, session),
		// Not built yet: `taken` is not written.
		`${JSON.stringify({ wants, ...(taken ? {} : {}) })}\n`,
		{ mode: 0o600 },
	);
}

/**
 * The wants a carry's done file names, as the machine the session lands
 * on keeps them. The file was written on another machine, a cloud room
 * among them, so nothing in it is taken as said: only a question and a
 * block are wants, each line and each ask is read no further than a
 * whole ask's length and held to what a kept file holds, with nothing
 * that redraws a screen and no credential, and a want whose line says
 * nothing is none. When it first stood is spelled afresh as a time,
 * no later than `now` and no earlier than a kept file lies, since a
 * launcher orders what waits by how long it has.
 */
export function carriedWants(list: unknown, now = Date.now()): KeptWant[] {
	const carried: KeptWant[] = [];
	for (const want of keptIn(list)) {
		const said = carriedLine(want.said);
		if (said === "") continue;
		const asked =
			want.asked === undefined
				? undefined
				: wholeAsk(scrubSecrets(readable(want.asked)).text, oneLine(said));
		const since = Math.min(
			Math.max(Date.parse(want.since), now - KEPT_FOR_MS),
			now,
		);
		carried.push({
			kind: want.kind,
			said,
			...(asked === undefined ? {} : { asked }),
			since: new Date(since).toISOString(),
			...(want.answered === true ? { answered: want.answered } : {}),
		});
	}
	return carried;
}

/**
 * As much of a carried text as is read: a session says its line at a
 * listing's length and holds its ask to a whole ask's, so more is
 * nothing one kept, and a credential's pattern walks a longer text
 * again from every start.
 */
const readable = (text: string): string =>
	text.length <= ASKED_CHARS ? text : text.slice(0, ASKED_CHARS);

/**
 * A lone half of a surrogate pair, as a crafted text holds one and a
 * cut through a pair leaves one: no character, so a reader that
 * holds what is kept to whole characters may refuse all of it.
 */
const LONE_HALF = /\p{Cs}/gu;

/**
 * A carried want's line as it is kept here: whole where it is one line
 * no longer than a whole ask, scrubbed, as the session's own file
 * keeps it, so the session knows its own ask again; else folded and
 * cut as a listing shows it.
 */
function carriedLine(said: string): string {
	const line = scrubSecrets(readable(said)).text.replace(LONE_HALF, " ");
	// A mark can be longer than what it stands for, so the bound is
	// held again on what the scrub left.
	const whole =
		said.length <= ASKED_CHARS &&
		line.length <= ASKED_CHARS &&
		folded(line) === line;
	return whole ? line : oneLine(line).replace(LONE_HALF, "");
}
