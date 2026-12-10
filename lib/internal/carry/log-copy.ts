/**
 * Copying a session's log into a carry's staging folder, gzipped where
 * it is large, and held to what the share takes.
 */

import {
	copyFileSync,
	createReadStream,
	createWriteStream,
	rmSync,
	statSync,
} from "node:fs";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { constants, createGzip } from "node:zlib";

/** What a gzipped session file's name ends in. */
export const ZIPPED = ".gz";

/**
 * The largest file mycelium's share takes from a folder named for
 * sharing: its `LARGEST_FILE` (src/share/exchange.rs), `512 << 20`,
 * raised from 64 MiB on 23 November, since a session that has run for
 * days writes a log of hundreds of megabytes and its quest can't move
 * without it. A copy of that number, so a carry refuses here, in its
 * own words, what the share would refuse: where mycelium's moves, this
 * moves with it. Every file a carry puts in its handover is held to
 * it but the done file, which handover.ts holds to less.
 */
export const SHARE_TAKES = 512 * 1024 * 1024;

/**
 * The size past which a session's log goes gzipped: what the share
 * took before, so less crosses for a long log, and one that went as
 * it is still does, to a machine whose harness can't unzip.
 */
export const GZIPPED_PAST = 64 * 1024 * 1024;

/**
 * The most a gzipped session file is unzipped to on arrival: 2 GiB.
 * Logs gzip about four to one, so the largest the share takes, 512 MiB
 * gzipped, unzips to about that. A gzip can unzip to a thousand times
 * its size, which would fill the scratch's disk, so unzipping stops
 * there (place-session.ts), and a log longer than it is refused where
 * it leaves, since no arrival could place it.
 */
export const LARGEST_UNZIPPED = 2 * 1024 * 1024 * 1024;

/**
 * Copies a session's file into the staging folder `stage`, answering its
 * name there: as it is up to `plain` bytes, and gzipped past that, or
 * where it grew past it while copied. A gzip over `largest` is refused,
 * since the share would refuse it too, and so, before it is gzipped,
 * is a log longer than `unzipsTo`, which no arrival unzips whole.
 */
export async function copyBeside(
	file: string,
	stage: string,
	largest = SHARE_TAKES,
	plain = Math.min(largest, GZIPPED_PAST),
	unzipsTo = LARGEST_UNZIPPED,
): Promise<string> {
	const name = basename(file);
	const size = statSync(file).size;
	if (size <= plain) {
		copyFileSync(file, join(stage, name));
		if (statSync(join(stage, name)).size <= plain) return name;
		// It grew while copied: no copy past what goes as it is stays.
		rmSync(join(stage, name), { force: true });
	}
	if (size > unzipsTo) {
		throw new Error(
			`its file ${name} is ${mib(size)} MiB, over the ${mib(unzipsTo)} MiB an arrival unzips a log to, so it stays here until an arrival unzips longer ones`,
		);
	}
	const zipped = `${name}${ZIPPED}`;
	await pipeline(
		createReadStream(file),
		createGzip({ level: constants.Z_BEST_COMPRESSION }),
		createWriteStream(join(stage, zipped)),
	);
	const gzipped = statSync(join(stage, zipped)).size;
	if (gzipped > largest) {
		throw new Error(
			`its file ${name} is ${mib(size)} MiB, and ${mib(gzipped)} MiB gzipped, still over the ${mib(largest)} MiB the share carries, so it stays here until the share takes larger files`,
		);
	}
	return zipped;
}

/** `bytes` in MiB, to one place. */
function mib(bytes: number): string {
	return (bytes / (1024 * 1024)).toFixed(1);
}

/** `bytes` in MiB, or in bytes when under one. */
export function sized(bytes: number): string {
	return bytes < 1024 * 1024 ? `${bytes} bytes` : `${mib(bytes)} MiB`;
}
