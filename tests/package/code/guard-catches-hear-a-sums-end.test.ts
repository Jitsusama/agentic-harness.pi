/**
 * A catch in the cloud guard hears a sum's end, or is counted.
 *
 * The guard reads a call's words within a sum. A reading that ends it
 * is left out, and `withinBudget` tells a tally so, by which the door
 * refuses a call some reading of which nobody made. A sum's end caught
 * anywhere else leaves a reading out unheard, and what that reading
 * held runs with no yes: the round of 6 December on the granted list
 * found a guess at a brace's words left out that way.
 *
 * So the files that catch a sum's end by its name are these three, and
 * a catch that takes any error, throwing nothing on, is counted for
 * its file: under such a try a sum's end is swallowed with the rest.
 * Each one counted was looked at, and no reading of a call's words
 * runs under it. Only a statement's catch is read, `} catch` at the
 * start of a line as biome lays it out.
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

/** A statement's catch, up to where its block opens. */
const CATCH = /^([ \t]*)\} catch\b[^{]*\{/gm;

/** How long a read of the package's file list may take on a busy machine. */
const WALK = { timeout: 60_000 };

/** How many catches in some source take any error and throw nothing on. */
function takesAny(text: string): number {
	return [...text.matchAll(CATCH)].filter((found) => {
		const from = found.index + found[0].length;
		// Its block closes at its own depth, as biome lays it out.
		const end = text.indexOf(`\n${found[1]}}`, from);
		return !/\bthrow\b/.test(text.slice(from, end < 0 ? undefined : end));
	}).length;
}

/** Each of the guard's files with its source, in order. */
function guardFiles(): [string, string][] {
	return packageFiles(ROOT)
		.filter((file) => FOLDERS.some((folder) => file.startsWith(folder)))
		.filter((file) => file.endsWith(".ts"))
		.sort()
		.map((file) => [file, readFileSync(join(ROOT, file), "utf8")]);
}

describe("the cloud guard's catches", () => {
	it("tell one that takes any error from one that throws the rest on", () => {
		// A matcher that finds nothing passes everything.
		expect(
			takesAny("try {\n\tgo();\n} catch {\n\treturn undefined;\n}\n"),
			"one naming no error is counted",
		).toBe(1);
		expect(
			takesAny(
				"\ttry {\n\t\tgo();\n\t} catch (error) {\n\t\treturn code(error);\n\t} finally {\n\t\tthrow new Error();\n\t}\n",
			),
			"one naming it and throwing nothing is counted, whatever follows it",
		).toBe(1);
		expect(
			takesAny(
				"try {\n\tgo();\n} catch (error) {\n\tif (error instanceof Deep) return;\n\tthrow error;\n}\n",
			),
			"one throwing on what it doesn't know is not",
		).toBe(0);
		expect(
			takesAny(
				"try {\n\tgo();\n} catch (error) {\n\tif (!known(error)) {\n\t\tthrow error;\n\t}\n}\ntry {\n\tgo();\n} catch {\n\treturn;\n}\n",
			),
			"a throw inside a block of its own is seen, and the next catch counted",
		).toBe(1);
	});

	it("catch a sum's end by name only where the tally hears of it", WALK, () => {
		const named = guardFiles()
			.filter(([, text]) => text.includes("instanceof ReadBudgetSpent"))
			.map(([file]) => file);

		// The door's own catch refuses the call whole. The sum's file
		// tells the tally. The last reads a statement too long to tell
		// as grave, and leaves nothing out.
		expect(
			named,
			"a sum's end caught in another file leaves a reading out with nobody told: catch it through withinBudget, or say here why nothing is left out",
		).toEqual([
			"extensions/production-cloud-guardian/door.ts",
			"lib/core/internal/guardian/cloud-read-budget.ts",
			"lib/core/internal/guardian/cloud-request-sql.ts",
		]);
	});

	it(
		"take any error only where no reading of a call's words runs",
		WALK,
		() => {
			const counted = guardFiles()
				.map(([file, text]): [string, number] => [file, takesAny(text)])
				.filter(([, count]) => count > 0);

			expect(
				Object.fromEntries(counted),
				"a catch that throws nothing on swallows a sum's end with the rest: throw on what it doesn't know, or, where no reading of a call's words runs under its try, count it here",
			).toEqual({
				"extensions/production-cloud-guardian/config.ts": 3,
				"extensions/production-cloud-guardian/door-granted.ts": 2,
				"extensions/production-cloud-guardian/door.ts": 3,
				"extensions/production-cloud-guardian/record.ts": 1,
				"extensions/production-cloud-guardian/scripts.ts": 1,
				"lib/core/internal/guardian/cloud-ambient.ts": 1,
				"lib/core/internal/guardian/cloud-request-body.ts": 1,
				"lib/core/internal/guardian/cloud-request-path.ts": 2,
				"lib/core/internal/guardian/commit-file.ts": 1,
				"lib/core/internal/guardian/redirect-gate.ts": 1,
			});
		},
	);
});
