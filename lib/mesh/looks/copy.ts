/**
 * Where the whole file of a look lies in a quest's record, for a look
 * that crosses to a machine the file is not on. A look's words go with
 * it only so far (wants.ts), and its path names a file of its
 * session's machine alone, so a long plan reached the person as its
 * start and no more (11 December). A quest's record is carried between
 * the machines that hold the quest, so a file within it is on each of
 * them at the same place under its quests folder: the look says that
 * place as the quest's id and a path within the quest's folder, and
 * the file's hash, never a path on the reader's machine. A reader
 * joins the place onto its own quests folder and opens what it finds
 * there only where the hash is the one said.
 */

/** The whole file of a look, as its place in a quest's record. */
export interface LookCopy {
	/** The id of the quest whose record holds the file. */
	readonly quest: string;
	/** The file's path within that quest's folder, by forward slashes. */
	readonly path: string;
	/** The SHA-256 of the whole file, in lower-case hex. */
	readonly sha256: string;
}

/** The longest a copy's path within its quest may be and still be read. */
const PATH_CHARS = 2000;

/** A quest's id, whole. */
const QUEST = /^QEST-\d{8}-[0-9A-Z]{6}$/;

/** A SHA-256 in lower-case hex. */
const SHA256 = /^[0-9a-f]{64}$/;

/** What no part of a path within a quest may hold. */
const UNSHOWN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\\]/u;

/**
 * Whether `path` stays within the folder it is joined onto: not empty,
 * not absolute, and no part of it empty, `.` or `..`.
 */
export function staysWithin(path: string): boolean {
	if (path === "" || path.length > PATH_CHARS || UNSHOWN.test(path)) {
		return false;
	}
	return path
		.split("/")
		.every((part) => part !== "" && part !== "." && part !== "..");
}

/**
 * A look's copy read from outside, or nothing when it is not one: a
 * quest's id, a path that stays within the quest's folder and a hash,
 * each a string of its own shape.
 */
export function copyFrom(value: unknown): LookCopy | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { quest, path, sha256 } = value as Record<string, unknown>;
	if (typeof quest !== "string" || !QUEST.test(quest)) return undefined;
	if (typeof path !== "string" || !staysWithin(path)) return undefined;
	if (typeof sha256 !== "string" || !SHA256.test(sha256)) return undefined;
	return { quest, path, sha256 };
}
