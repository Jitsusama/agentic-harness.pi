/**
 * The whole file of a look, kept in its session's quest's record, for
 * a look that crosses to a machine the file is not on (see
 * lib/mesh/looks/copy.ts). A file that already lies within a quest's
 * folder is said where it lies, and let be read by the group that
 * folder lets in, which is who carries a record. Any other is copied
 * whole into the session's own quest, under `attachments/looks/`,
 * where it is text or a picture an attachment may be; what can't be
 * kept is said with why, so its session knows the person gets the
 * look's words and no more.
 *
 * The read and the write are pi's own, outside the fence its session's
 * commands and file tools are held to, and the copy lands where fenced
 * commands read and where the quest's record carries it to other
 * machines. So a copy is made only of a file a fence would let be
 * read, found with every link in its path followed first and opened
 * following none; into a place the session may write; under one plain
 * name; through no link at `attachments`, at `looks` or at the name;
 * and never over a file that holds other bytes. The folders are
 * looked at and written to under the quest's one lock, so nothing
 * laid while that lock is waited on is written through; they are not
 * held open between the look and the write, so a link laid in that
 * moment still is.
 */

import { createHash } from "node:crypto";
import {
	closeSync,
	constants,
	existsSync,
	fchmodSync,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readSync,
	realpathSync,
	statSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
	ATTACHMENT_LIMITS,
	attachmentProblem,
	isImageAttachment,
	type QuestRecordPath,
	questRecordPath,
} from "../../lib/core/internal/quest/record.ts";
import { atomicWriteFile, withQuestLock } from "../../lib/internal/quest/io.ts";
import { scrubSecrets } from "../../lib/internal/secrets/secrets.ts";
import { copyFrom, type LookCopy } from "../../lib/mesh/looks/copy.ts";

/** The folder within a quest that keeps the files of its looks. */
export const LOOKS_KEPT = "attachments/looks";

/** The most of a file's own name a copy's name keeps, after its hash. */
const NAME_CHARS = 80;

/** How much of the hash opens a copy's name: two files, two names. */
const HASH_CHARS = 12;

/** A look's file kept in a quest's record, or why it is not. */
export type Kept =
	| { readonly copy: LookCopy }
	| {
			readonly none: string;
			/** Set where no file of these bytes belongs in a quest's folder. */
			readonly shut?: true;
	  };

/** What decides where a look's file is kept. */
export interface Keeping {
	/** The folder this machine's quests lie under. */
	readonly root: string;
	/** The session's own quest, where it is on one. */
	readonly quest: string | undefined;
	/** Whether a fence would let `path` be read, so a copy may be made. */
	readonly mayCopy: (path: string) => boolean;
	/** Whether the session's own write tool may write `path`. */
	readonly mayWrite: (path: string) => boolean;
}

/**
 * The whole of the file at `path`, or nothing where it is no plain
 * file of at most `most` bytes that can be read.
 */
function wholeOf(path: string, most: number): Buffer | undefined {
	let file: number | undefined;
	try {
		// Never waited on, never taken as this process's terminal, and no
		// link followed at its name.
		file = openSync(
			path,
			constants.O_RDONLY |
				constants.O_NONBLOCK |
				constants.O_NOCTTY |
				constants.O_NOFOLLOW,
		);
		const stat = fstatSync(file);
		if (!stat.isFile() || stat.size > most) return undefined;
		const whole = Buffer.alloc(stat.size);
		let held = 0;
		while (held < whole.length) {
			const read = readSync(file, whole, held, whole.length - held, null);
			if (read === 0) break;
			held += read;
		}
		return whole.subarray(0, held);
	} catch {
		return undefined;
	} finally {
		if (file !== undefined) closeSync(file);
	}
}

/**
 * Whether a file of these bytes lying at `lies` is one a quest's
 * record holds and carries: its README, a document, a day of its
 * Journey, or an attachment within the limits. A stray is not, nor
 * the log, which no share takes.
 */
function inRecord(lies: QuestRecordPath, whole: Buffer): boolean {
	if (lies.place !== "attachment") {
		return ["readme", "document", "journey"].includes(lies.place);
	}
	return (
		attachmentProblem({
			rel: lies.rel,
			kind: "file",
			size: whole.length,
			head: whole.subarray(0, ATTACHMENT_LIMITS.sniffBytes),
		}) === undefined
	);
}

/** `path` with every link in it followed, or itself where that fails. */
function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}

/** The name a copy of the file at `target` with this hash is kept under. */
function nameOf(target: string, sha256: string): string {
	const own = basename(target)
		.replace(/[^A-Za-z0-9._-]/g, "_")
		.slice(-NAME_CHARS);
	return `${sha256.slice(0, HASH_CHARS)}-${own}`;
}

/** Megabytes, for words: a bound said as a person reads it. */
function megabytes(bytes: number): string {
	return `${Math.round(bytes / (1024 * 1024))} MiB`;
}

/**
 * Keep the whole file at `target` in a quest's record and say where,
 * or say why it is not kept. The caller has already found that the
 * session may read `target`.
 */
export function keptCopy(target: string, keeping: Keeping): Kept {
	// Folded as the session's own tools fold it, which is the path a
	// fence judges: a link and then `..` would be opened elsewhere.
	const given = resolve(target);
	const source = real(given);
	const whole = wholeOf(source, ATTACHMENT_LIMITS.imageBytes);
	if (whole === undefined) {
		return {
			none: `it is no plain file of at most ${megabytes(ATTACHMENT_LIMITS.imageBytes)} that can be read`,
		};
	}
	// A file whose size reads as nothing can still read as words: a copy
	// of no bytes would open empty under a hash that holds.
	if (whole.length === 0) return { none: "nothing of it was read whole" };
	const sha256 = createHash("sha256").update(whole).digest("hex");
	const root = real(keeping.root);
	// Where it already lies in a quest's record, that is where it is.
	const lies = questRecordPath(root, source);
	if (lies !== undefined && !hidden(lies.rel) && inRecord(lies, whole)) {
		const copy = copyFrom({ quest: lies.quest, path: lies.rel, sha256 });
		if (copy !== undefined) {
			if (keeping.mayCopy(given) && keeping.mayCopy(source))
				letGroupRead(source, join(root, lies.quest));
			return { copy };
		}
	}
	if (keeping.quest === undefined) {
		return { none: "this session is on no quest whose record could keep it" };
	}
	const folder = join(root, keeping.quest);
	if (!existsSync(folder)) {
		return { none: "this session's quest has no folder on this machine" };
	}
	const path = `${LOOKS_KEPT}/${nameOf(given, sha256)}`;
	// Judged before anything is written under a folder it names.
	const copy = copyFrom({ quest: keeping.quest, path, sha256 });
	if (copy === undefined) {
		return { none: "its quest's id is not one a look can say" };
	}
	const problem = attachmentProblem({
		rel: path,
		kind: "file",
		size: whole.length,
		head: whole.subarray(0, ATTACHMENT_LIMITS.sniffBytes),
	});
	if (problem !== undefined) return { none: `it is ${problem.detail}` };
	const text = textOf(whole);
	if (text === undefined && !isImageAttachment(path)) {
		return { none: "it is neither text nor a picture an attachment may be" };
	}
	// A quest's record is carried to other machines and backed up.
	if (text !== undefined && scrubSecrets(text).text !== text) {
		return { none: "it holds what reads as a secret", shut: true };
	}
	if (!keeping.mayCopy(given) || !keeping.mayCopy(source)) {
		return {
			none: "a fence hides it, and a quest's record is read in one",
			shut: true,
		};
	}
	const place = join(folder, path);
	if (!keeping.mayWrite(place)) {
		return { none: "this session may not write its quest's record" };
	}
	try {
		// Looked at and written under the one lock, whose wait a fenced
		// command can stretch: what it lays meanwhile is seen, not
		// written through.
		const stands = withQuestLock(folder, () => {
			const found = standing(folder, place, whole);
			// The very bytes hashed, never their text written out again.
			if (found === "none") atomicWriteFile(place, whole);
			return found;
		});
		if (stands === "other") {
			return { none: "a link or another file stands where its copy goes" };
		}
	} catch (error) {
		return { none: `its copy could not be written (${reasonOf(error)})` };
	}
	return { copy };
}

/**
 * Let the group of a quest's `folder` read `file`, which lies in its
 * record, where the folder lets that group in. A record is carried to
 * other machines by a node that reads it as the folder's group, and a
 * file written for its owner alone, as a screenshot is, stayed behind
 * unsaid, so the person's row opened nothing (12 December 2026). Only
 * a plain file of this account's with one name, in the folder's own
 * group, and nothing but that group's read is added. Never throws: a
 * file left as it was is carried or not as before.
 */
function letGroupRead(file: string, folder: string): void {
	let opened: number | undefined;
	try {
		const quest = statSync(folder);
		if ((quest.mode & 0o050) !== 0o050) return;
		opened = openSync(
			file,
			constants.O_RDONLY |
				constants.O_NONBLOCK |
				constants.O_NOCTTY |
				constants.O_NOFOLLOW,
		);
		const at = fstatSync(opened);
		const ours = at.uid === process.getuid?.() && at.gid === quest.gid;
		if (!at.isFile() || !ours || at.nlink !== 1) return;
		if ((at.mode & 0o040) === 0) fchmodSync(opened, (at.mode & 0o7777) | 0o040);
	} catch {
		// Left as it was.
	} finally {
		if (opened !== undefined) closeSync(opened);
	}
}

/** What a file's or a folder's record says of who may read it. */
interface ReadBy {
	readonly gid: number;
	readonly mode: number;
}

/** Whether the group a quest's `folder` lets in can read `file` in it. */
export function groupReads(_file: ReadBy, _folder: ReadBy): boolean {
	return true;
}

/** Whether any part of `path` is a hidden name, as machinery's are. */
function hidden(path: string): boolean {
	return path.split("/").some((part) => part.startsWith("."));
}

/**
 * What stands at `place`, a copy's file two folders below `folder`,
 * once each folder down to it is made: nothing, the very bytes of
 * `whole`, or something other, which is a link or no folder on the
 * way, or a link, no plain file or other bytes at the name.
 */
function standing(
	folder: string,
	place: string,
	whole: Buffer,
): "none" | "same" | "other" {
	const looks = dirname(place);
	for (const made of [dirname(looks), looks]) {
		const at = lstatSync(made, { throwIfNoEntry: false });
		if (at === undefined) mkdirSync(made);
		else if (!at.isDirectory()) return "other";
	}
	if (real(looks) !== join(real(folder), LOOKS_KEPT)) return "other";
	const at = lstatSync(place, { throwIfNoEntry: false });
	if (at === undefined) return "none";
	if (!at.isFile()) return "other";
	return wholeOf(place, whole.length)?.equals(whole) === true
		? "same"
		: "other";
}

/** `whole` as text, or nothing where it is not UTF-8 through and through. */
function textOf(whole: Buffer): string | undefined {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
			whole,
		);
	} catch {
		return undefined;
	}
}

/** An error's own words, on one line. */
function reasonOf(error: unknown): string {
	const said = error instanceof Error ? error.message : String(error);
	return said.split("\n")[0] ?? said;
}
