/**
 * Where a round's reviewers leave their transcripts.
 *
 * Beside the ledger rather than inside it: the ledger is a small file
 * read on every listing, and these are megabytes of event stream per
 * reviewer. The round id is the key on both sides, so one points at
 * the other without either having to hold the other's contents.
 *
 * Named here, apart from the review engine, so the hourly sweeper can
 * find the stamp of the pass over them without loading the engine.
 */
import { join } from "node:path";
import { stateDir } from "../../../internal/paths.ts";

/** The folder the rounds' transcripts, and their pass's stamp, lie in. */
export function roundTranscriptsDir(): string {
	return join(stateDir("review"), "transcripts");
}
