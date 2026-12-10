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

/** The largest file the share takes. A stub: what it took before. */
export const SHARE_TAKES = 64 * 1024 * 1024;

/** The size past which a log goes gzipped. */
export const GZIPPED_PAST = 64 * 1024 * 1024;

/**
 * Copies a session's file into the staging folder `stage`, answering its
 * name there: gzipped when it is larger than `largest`, so the share
 * takes it, and gzipped too when it grew past `largest` while copied. A
 * gzip still over `largest` is refused, since the share would refuse it
 * too.
 */
export async function copyBeside(
	file: string,
	stage: string,
	largest = SHARE_TAKES,
	_plain = Math.min(largest, GZIPPED_PAST),
	_unzipsTo = Number.POSITIVE_INFINITY,
): Promise<string> {
	const name = basename(file);
	const size = statSync(file).size;
	if (size <= largest) {
		copyFileSync(file, join(stage, name));
		if (statSync(join(stage, name)).size <= largest) return name;
		// It grew while copied: no copy over what the share takes stays.
		rmSync(join(stage, name), { force: true });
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
