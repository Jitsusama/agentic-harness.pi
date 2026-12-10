/**
 * The stores the hourly sweeper speaks of: each pass's stamp is read
 * where its pass writes it, by the name the pass gives it.
 */

import { join } from "node:path";
import { expect, it } from "vitest";
import { storePasses } from "../../../extensions/work-integration/sweep-stores.ts";
import { stateDir } from "../../../lib/internal/paths.ts";

it("names the four stores a bounded pass ages, each by its own stamp", () => {
	expect(storePasses()).toEqual([
		{
			what: "review rounds",
			stamp: join(stateDir("review"), "transcripts", ".runs-swept.json"),
		},
		{
			what: "fleet runs",
			stamp: join(stateDir("subagent-workflow"), ".runs-swept.json"),
		},
		{
			what: "tool results",
			stamp: join(stateDir("tool-results"), ".aged.json"),
		},
		{
			what: "compiled code",
			stamp: join(stateDir("node-compile-cache"), ".aged.json"),
		},
	]);
});
