/** Where the rounds' transcripts lie: under review, in the state folder. */

import { join } from "node:path";
import { expect, it } from "vitest";
import { roundTranscriptsDir } from "../../../../lib/core/review/ask/transcripts-dir.ts";
import { stateDir } from "../../../../lib/internal/paths.ts";

it("is the transcripts folder in review's state", () => {
	expect(roundTranscriptsDir()).toBe(join(stateDir("review"), "transcripts"));
});
