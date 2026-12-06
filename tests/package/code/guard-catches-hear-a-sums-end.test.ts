/**
 * Every catch in the cloud guard is counted, and so is each that
 * names a sum's end.
 *
 * The guard reads a call's words within a sum. A reading that ends it
 * is left out, and `withinBudget` tells a tally so, by which the door
 * refuses a call some reading of which nobody made. A sum's end caught
 * anywhere else leaves a reading out unheard, and what that reading
 * held runs with no yes: the round of 6 December on the granted list
 * found a guess at a brace's words left out that way.
 *
 * Which errors a catch takes can't be told from its text: one that
 * throws on what it doesn't know may still take a sum's end, by
 * another name or with every `Error`. So each catch is counted for
 * its file, and a new one fails here until it is looked at: it
 * hears a sum's end through `withinBudget`, or no reading of a
 * call's words runs under its try. Each counted was looked at so.
 * A try widened over a reading changes no count and is seen by
 * nothing here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packageFiles } from "./package-files.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");

/** Where the guard's readings of a cloud call live, and its door. */
const FOLDERS = [
	"extensions/production-cloud-guardian/",
	"lib/core/internal/guardian/",
];

/** A statement's catch, or a promise's. */
const CATCH = /\} catch\b|\.catch\(/g;

/** A sum's end told from another error by its name. */
const NAMED = /instanceof ReadBudgetSpent\b/g;

/** How long a read of the package's file list may take on a busy machine. */
const WALK = { timeout: 60_000 };

/** How many times each of the guard's files holds `pattern`, those that do. */
function counted(pattern: RegExp): Record<string, number> {
	const each = packageFiles(ROOT)
		.filter((file) => FOLDERS.some((folder) => file.startsWith(folder)))
		.filter((file) => file.endsWith(".ts"))
		.sort()
		.map((file): [string, number] => [
			file,
			readFileSync(join(ROOT, file), "utf8").match(pattern)?.length ?? 0,
		]);
	return Object.fromEntries(each.filter(([, count]) => count > 0));
}

describe("the cloud guard's catches", () => {
	it("are found whichever way one is written", () => {
		// A matcher that finds nothing passes everything.
		const source =
			"try {\n\tgo();\n} catch {\n\treturn;\n}\ntry {\n\tgo();\n} catch (error) {\n\tif (!(error instanceof ReadBudgetSpent)) throw error;\n}\nawait went.catch(() => undefined);\n// A catch said in a comment is none.\n";

		expect(source.match(CATCH), "two statements and a promise's").toEqual([
			"} catch",
			"} catch",
			".catch(",
		]);
		expect(source.match(NAMED), "the one that names a sum's end").toEqual([
			"instanceof ReadBudgetSpent",
		]);
	});

	it("name a sum's end only where the tally hears of it", WALK, () => {
		// The door's own catch refuses the call whole. The sum's file
		// tells the tally. The last reads a statement too long to tell
		// as grave, and leaves nothing out.
		expect(
			counted(NAMED),
			"a sum's end caught anywhere else leaves a reading out with nobody told: catch it through withinBudget, or say here why nothing is left out",
		).toEqual({
			"extensions/production-cloud-guardian/door.ts": 1,
			"lib/core/internal/guardian/cloud-read-budget.ts": 1,
			"lib/core/internal/guardian/cloud-request-sql.ts": 1,
		});
	});

	it("are each counted for their file", WALK, () => {
		expect(
			counted(CATCH),
			"a catch may swallow a sum's end with what else it takes: hear it through withinBudget, or, where no reading of a call's words runs under its try, count it here",
		).toEqual({
			"extensions/production-cloud-guardian/config.ts": 3,
			"extensions/production-cloud-guardian/door-granted.ts": 2,
			"extensions/production-cloud-guardian/door.ts": 4,
			"extensions/production-cloud-guardian/record.ts": 1,
			"extensions/production-cloud-guardian/scripts.ts": 1,
			"lib/core/internal/guardian/cloud-ambient.ts": 1,
			"lib/core/internal/guardian/cloud-read-budget.ts": 1,
			"lib/core/internal/guardian/cloud-request-body.ts": 1,
			"lib/core/internal/guardian/cloud-request-path.ts": 2,
			"lib/core/internal/guardian/cloud-request-sql.ts": 1,
			"lib/core/internal/guardian/cloud-script-words.ts": 1,
			"lib/core/internal/guardian/commit-file.ts": 1,
			"lib/core/internal/guardian/redirect-gate.ts": 1,
		});
	});
});
