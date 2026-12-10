/**
 * Payloads a tool answered with, kept where they can be asked
 * about.
 *
 * A tool result has two audiences with opposite needs. The model
 * needs a few hundred bytes it can reason over; the caller who
 * then asks a precise question needs the whole thing. A store
 * settles the argument: the answer carries a bounded view and an
 * opaque handle, and the payload waits on disk until somebody
 * queries it.
 *
 * The store is its directory, not an object. Every family that
 * answers with a large payload puts it here, and the one tool that
 * queries them reads it back, and those are different consumers in
 * the same process holding different instances. So a handle
 * resolves against the directory rather than against whichever
 * instance happened to write it. An in-memory index would have
 * meant a handle cited by one family was unreadable by the query
 * tool, which is the only thing a handle is for.
 *
 * The quota is what makes this safe to leave on everywhere. A long
 * session answering large questions would otherwise fill a disk
 * one honest payload at a time, so a put evicts the oldest
 * payloads until the directory fits again. It counts what is on
 * disk rather than what this instance remembers writing, for the
 * same reason handles resolve that way: several instances share
 * one directory, and a quota each of them enforced privately would
 * be a quota multiplied by however many there happened to be.
 *
 * Payloads are named after their content, so a page read repeated
 * across several answers costs one file and yields one handle
 * rather than a fresh megabyte each time.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { spillText } from "./spill.ts";

/**
 * Raised when a handle no longer resolves: never issued, evicted
 * under quota, or its file has gone.
 */
export class HandleExpiredError extends Error {
	constructor(handle: string) {
		super(`result handle ${handle} is no longer available`);
		this.name = "HandleExpiredError";
	}
}

/** A payload on disk, and how to ask for it again. */
export interface StoredResult {
	handle: string;
	path: string;
	bytes: number;
}

/** A session's stored payloads, addressed by handle. */
export interface ResultStore {
	/** Keep a payload and return its handle, path and size. */
	put(text: string): StoredResult;
	/** Read a payload back, or throw HandleExpiredError if it is gone. */
	read(handle: string): string;
	/** Whether a handle still resolves. */
	has(handle: string): boolean;
	// There is deliberately no clear(). A store is its directory and
	// the directory is shared by every consumer in the session, so
	// one of them emptying it would delete handles the others had
	// just given out and are about to be asked to read. Tearing the
	// whole session down is cleanupSessionResults, which belongs to
	// the code that owns the directory rather than to any one holder
	// of a name inside it.
}

/**
 * The shape a handle must have to be looked up.
 *
 * A handle arrives from a language model, which means it can be
 * anything at all, including a relative path with enough parent
 * directories in it to leave the store. This is a guard against
 * that, not a description of what minting happens to produce: it
 * allows any name built from letters, digits, dash and underscore,
 * which cannot escape a directory, and refuses everything else.
 *
 * It was briefly the exact minted shape, sixteen hex digits with a
 * prefix, which is a different and worse rule. It rejects a handle
 * from any other minting scheme, and it made a truncated handle
 * indistinguishable from a hostile one when what a caller needed to
 * hear was that their handle had been cut.
 */
const HANDLE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/**
 * What this store minted, as opposed to what it will look up.
 *
 * Published unanchored as well, because one other place has to
 * recognize a handle in running text: the layer that cuts an
 * oversized answer must not cut through one. Written out there by
 * hand it became the word "handle" followed by anything, which is
 * also a sentence about handling errors.
 *
 * Deciding which files to count against the quota and delete is a
 * different question from deciding which names are safe to resolve,
 * and it needs the stricter answer. The directory may hold
 * somebody else's files, and evicting one of those to make room for
 * ours would be a quota enforced with other people's data.
 */
export const MINTED_HANDLE_SHAPE = "result-[0-9a-f]{16}";

const MINTED_PATTERN = new RegExp(`^${MINTED_HANDLE_SHAPE}$`);

/** The extension every stored payload is written under. */
const PAYLOAD_EXTENSION = ".json";

/**
 * Create a store backed by files under a directory.
 *
 * A payload larger than the whole quota is kept anyway, because it
 * is still the current result and the answer citing it must
 * resolve. That is the one case where the store knowingly sits
 * over its limit, and the next put brings it back down.
 */
export function createResultStore(deps: {
	dir: string;
	maxBytes?: number;
}): ResultStore {
	/** Whether a filesystem error means the file simply is not there. */
	function isMissing(err: unknown): boolean {
		return (
			typeof err === "object" &&
			err !== null &&
			"code" in err &&
			(err.code === "ENOENT" || err.code === "ENOTDIR")
		);
	}

	function pathFor(handle: string): string | undefined {
		if (!HANDLE_PATTERN.test(handle)) return undefined;
		return path.join(deps.dir, `${handle}${PAYLOAD_EXTENSION}`);
	}

	// Re-reads the directory on every put rather than keeping a tally.
	// That looks wasteful and was raised as such; measured, it is 0.36
	// ms per put with 50 payloads on disk and 1.37 ms with 500, next
	// to a put that has just written tens of kilobytes and a tool call
	// that took hundreds of milliseconds to produce them. A cached
	// tally would also be wrong rather than slow: the directory is
	// shared with every other consumer in the session, so anything
	// remembered between calls is a guess about what somebody else
	// has written since.
	//
	// By name, never by path: a spill reports the directory's real
	// path, the caller may have given us a symlinked one, and on macOS
	// those differ for anything under the temp directory. Comparing
	// paths there quietly evicted the payload we had just written and
	// were about to cite.
	function evictWhileOver(keepName: string): void {
		if (deps.maxBytes === undefined) return;
		let held = payloadsOnDisk(deps.dir);
		let total = held.reduce((sum, entry) => sum + entry.bytes, 0);
		// Oldest first, so what goes is what has had the longest
		// chance to be queried already.
		held = held.sort((a, b) => a.modifiedMs - b.modifiedMs);
		for (const entry of held) {
			if (total <= deps.maxBytes) break;
			if (path.basename(entry.path) === keepName) continue;
			try {
				fs.rmSync(entry.path, { force: true });
				total -= entry.bytes;
			} catch {
				// A file that will not delete still occupies disk, so its
				// bytes stay counted rather than the store claiming space it
				// did not reclaim.
			}
		}
	}

	return {
		put(text) {
			const written = spillText(text, deps.dir);
			evictWhileOver(path.basename(written.path));
			return {
				handle: handleFor(written.path),
				path: written.path,
				bytes: written.bytes,
			};
		},
		read(handle) {
			const file = pathFor(handle);
			if (!file) throw new HandleExpiredError(handle);
			try {
				const text = fs.readFileSync(file, "utf-8");
				used(file);
				return text;
			} catch (err) {
				// Only a missing file is an expiry. Reporting a permission
				// error or a full disk as "this handle is no longer
				// available" sends the caller off to re-run the work that
				// produced it, which will fail the same way, and hides the
				// one detail that would have explained why.
				if (isMissing(err)) throw new HandleExpiredError(handle);
				throw new Error(
					`Handle ${handle} is on disk but could not be read: ` +
						`${err instanceof Error ? err.message : String(err)}`,
					{ cause: err },
				);
			}
		},
		has(handle) {
			const file = pathFor(handle);
			return file !== undefined && fs.existsSync(file);
		},
	};
}

/**
 * Date a payload by a read of it, as a store of it already does.
 *
 * Its date is how long since anything used it: what the quota takes
 * first is the payload longest unused, and what goes by age is one
 * nothing has stored or asked about in a week. Dated only by its
 * write, a payload queried every day would go while still in use.
 */
function used(file: string): void {
	try {
		const now = new Date();
		// The name itself and never what a link there points at, as
		// the pass that goes by this date reads it.
		fs.lutimesSync(file, now, now);
	} catch {
		// The date orders what goes first. The read has its answer.
	}
}

/** Every payload currently in a store's directory, with its age and size. */
function payloadsOnDisk(
	dir: string,
): { path: string; bytes: number; modifiedMs: number }[] {
	let names: string[];
	try {
		names = fs.readdirSync(dir);
	} catch {
		// No directory yet means no payloads, which is not an error: the
		// first put is what creates it.
		return [];
	}
	const found: { path: string; bytes: number; modifiedMs: number }[] = [];
	for (const name of names) {
		if (!name.endsWith(PAYLOAD_EXTENSION)) continue;
		if (!MINTED_PATTERN.test(name.slice(0, -PAYLOAD_EXTENSION.length)))
			continue;
		const full = path.join(dir, name);
		try {
			const stat = fs.statSync(full);
			if (!stat.isFile()) continue;
			found.push({ path: full, bytes: stat.size, modifiedMs: stat.mtimeMs });
		} catch {
			// It vanished between the listing and the stat, so it is not
			// holding any disk and does not belong in the tally.
		}
	}
	return found;
}

/** Derive a handle from a spilled file's path. */
function handleFor(filePath: string): string {
	const base = filePath.split(/[\\/]/).pop() ?? filePath;
	return base.replace(/\.[^.]+$/, "");
}
