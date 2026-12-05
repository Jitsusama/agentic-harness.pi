/**
 * The copy of the queue's record a machine asks for.
 *
 * Where the machine names a file in `PI_QUEUE_RECORD_COPY`, by its
 * whole path, the part of each queue.json written that a reader outside
 * the harness takes is written there too, whole, for any account to
 * read: a machine whose node runs as another account, as a room made in
 * the cloud, reads the record there, which it can't in the runtime
 * directory. It is written through a `.writing` folder beside it, so
 * the keeper's account must be able to write the file's folder, and
 * nothing less trusted than the queue should be, since whatever writes
 * there decides what the node reads. The jobs stay behind: they name
 * commands, sessions and quests, and no reader outside takes them.
 */

import { chmodSync, statSync } from "node:fs";
import { dirname, isAbsolute } from "node:path";

import { clearWriting, writeWhole } from "../write-whole.ts";
import { outsidePart, type QueueRecord } from "./queue-record.ts";

/** The variable naming where a copy of queue.json is written, if anywhere. */
export const RECORD_COPY_VARIABLE = "PI_QUEUE_RECORD_COPY";

/**
 * Where the machine says a copy of queue.json is written, as it names
 * it; none unless it names one. Read where a session keeps its
 * machine's queue and nowhere else, so a test's queue never writes
 * over the copy of the machine it runs on.
 */
export function recordCopy(): string | undefined {
	return process.env[RECORD_COPY_VARIABLE] || undefined;
}

/** The mode of the copy: any account may read it, whatever the keeper's umask. */
const COPY_MODE = 0o644;

/** Why a queue's record can't be copied where the machine names. */
export interface CopyFault {
	/** The file the machine names. */
	readonly file: string;
	/** What stopped it, in words. */
	readonly why: string;
}

/** The copy one queue keeps of its record, where the machine names one. */
export interface RecordCopy {
	/**
	 * Writes the outside part of `record`, as queue.json holds it, where
	 * `written` says queue.json was just written, or where the copy is
	 * older than the queue.json at `queueFile` or gone: a write failed,
	 * the copy was taken away, or a session that copies nowhere wrote
	 * the record last.
	 */
	keep(record: QueueRecord, written: boolean, queueFile: string): void;
	/**
	 * Why the copy can't be written where the machine names, while it
	 * can't; nothing once one lands or where none is named.
	 */
	fault(): CopyFault | undefined;
	/** Clears what a keeper killed mid-copy left beside it before `before`. */
	sweep(before: number): void;
}

/** The copy kept at `copy`, where it is a whole path; none kept otherwise. */
export function recordCopyAt(copy: string | undefined): RecordCopy {
	const to = copy !== undefined && isAbsolute(copy) ? copy : undefined;
	// A name that is no whole path would be written wherever each
	// session happens to stand, so no reader would find one copy.
	let fault: CopyFault | undefined =
		copy !== undefined && to === undefined
			? { file: copy, why: "it is no whole path" }
			: undefined;
	return {
		keep(record, written, queueFile) {
			if (to === undefined || !(written || behind(to, queueFile))) return;
			const why = copied(to, record);
			fault = why === undefined ? undefined : { file: to, why };
		},
		fault: () => fault,
		sweep(before) {
			if (to !== undefined) clearWriting(dirname(to), before);
		},
	};
}

/**
 * Writes the outside part of `record` whole to its copy, for any
 * account to read; why it couldn't be, where it couldn't. One that
 * can't be written is left as it was, to be written again at the next
 * keep: an error there never stops the queue's own turns, and its
 * reader takes a record gone stale as nobody keeping the queue. It is
 * written on the keeper's thread, so the folder named should be on the
 * machine's own disk or memory, never a mount that can stall.
 */
function copied(file: string, record: QueueRecord): string | undefined {
	try {
		writeWhole(file, `${JSON.stringify(outsidePart(record))}\n`, {
			mode: COPY_MODE,
		});
		// The mode asked for is cut by the keeper's umask.
		chmodSync(file, COPY_MODE);
		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

/** Whether the copy is older than the record it is of, or gone. */
function behind(copy: string, record: string): boolean {
	try {
		return statSync(copy).mtimeMs < statSync(record).mtimeMs;
	} catch {
		return true;
	}
}
