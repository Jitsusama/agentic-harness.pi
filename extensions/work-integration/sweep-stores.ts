/**
 * What the hourly sweeper says of the stores it doesn't sweep: what
 * the host engine's folders hold, and what each bounded pass last
 * took.
 *
 * Neither is the sweeper's to remove. The engine's folders are only
 * counted, and the passes run in whichever pi starts next, which has
 * no journal of its own: what each took stood only in its stamp. The
 * sweeper has a journal and runs every hour, so both are said there,
 * read from the disk as it stands.
 */

import { agedResultsStamp } from "../../lib/core/result/aging.ts";
import { RESULT_ROOT } from "../../lib/core/result/location.ts";
import { roundTranscriptsDir } from "../../lib/core/review/ask/transcripts-dir.ts";
import {
	countEngineFolders,
	engineFoldersLine,
} from "../../lib/core/session/engine-folders.ts";
import { agedCompiledStamp } from "../../lib/internal/fence/compile-cache-aging.ts";
import {
	passesLine,
	type StampedPass,
} from "../../lib/internal/files/pass-said.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { runsSweptStamp } from "../../lib/subagent/artifacts.ts";
import { fleetStateDir } from "../../lib/subagent/fleet-reach.ts";

/** Each store a bounded pass ages, and the stamp its pass leaves. */
export function storePasses(): StampedPass[] {
	return [
		{ what: "review rounds", stamp: runsSweptStamp(roundTranscriptsDir()) },
		{ what: "fleet runs", stamp: runsSweptStamp(fleetStateDir()) },
		{ what: "tool results", stamp: agedResultsStamp(RESULT_ROOT) },
		{
			what: "compiled code",
			stamp: agedCompiledStamp(stateDir("node-compile-cache")),
		},
	];
}

/**
 * The lines for the journal: the engine folders' count, read until
 * `until` by the clock, and the passes' stamps. Neither rejects.
 */
export async function storeLines(until: number): Promise<string[]> {
	return [
		engineFoldersLine(await countEngineFolders({ until })),
		await passesLine(storePasses()),
	];
}
