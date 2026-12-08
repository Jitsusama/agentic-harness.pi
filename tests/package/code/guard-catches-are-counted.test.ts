/**
 * Every catch in the cloud guard is counted, with those that throw
 * nothing on, and so is each that names a sum's end.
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
 * its file, and with it each whose block throws nothing on, which
 * takes a sum's end with the rest. A new catch fails here until it
 * is looked at, and so does one that stops throwing on: it hears a
 * sum's end through `withinBudget`, or no reading of a call's words
 * runs under its try. Each counted was looked at so.
 *
 * What nothing here sees: a try widened over a reading, a catch
 * taken out of a file where another is put in, and an error taken
 * some way that is no catch. The source is read as text, so a catch
 * written in a comment or a string is counted with the rest, and
 * a block with the word `throw` anywhere in it, a comment's too,
 * reads as one that throws on.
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

/** A statement's catch, up to where its block opens. */
const BLOCK = /^([ \t]*)\} catch\b[^{]*\{/gm;

/** A sum's end told from another error by its name. */
const NAMED = /instanceof ReadBudgetSpent\b/g;

/** How long a read of the package's file list may take on a busy machine. */
const WALK = { timeout: 60_000 };

/** How many times some source holds `pattern`. */
const times = (text: string, pattern: RegExp) =>
	text.match(pattern)?.length ?? 0;

/** A source's catches, and how many of its statements' throw nothing on. */
function caught(text: string): string {
	const quiet = [...text.matchAll(BLOCK)].filter((found) => {
		const from = found.index + found[0].length;
		// Its block closes at its own depth, as biome lays it out.
		const end = text.indexOf(`\n${found[1]}}`, from);
		return !/\bthrow\b/.test(text.slice(from, end < 0 ? undefined : end));
	}).length;
	return `${times(text, CATCH)}, ${quiet} throwing nothing on`;
}

/** What `read` makes of each of the guard's files, those `none` isn't said of. */
function counted<T>(read: (text: string) => T, none: T): Record<string, T> {
	const each = packageFiles(ROOT)
		.filter((file) => FOLDERS.some((folder) => file.startsWith(folder)))
		.filter((file) => file.endsWith(".ts"))
		.sort()
		.map((file): [string, T] => [
			file,
			read(readFileSync(join(ROOT, file), "utf8")),
		]);
	return Object.fromEntries(each.filter(([, count]) => count !== none));
}

describe("the cloud guard's catches", () => {
	// A matcher that finds nothing passes everything.
	it("are counted, a statement's and a promise's, with those that throw nothing on", () => {
		expect(
			caught("try {\n\tgo();\n} catch {\n\treturn undefined;\n}\n"),
			"one naming no error",
		).toBe("1, 1 throwing nothing on");
		expect(
			caught(
				"\ttry {\n\t\tgo();\n\t} catch (error) {\n\t\treturn code(error);\n\t} finally {\n\t\tthrow new Error();\n\t}\n",
			),
			"one naming it and throwing nothing, whatever follows it",
		).toBe("1, 1 throwing nothing on");
		expect(
			caught(
				"try {\n\tgo();\n} catch (error) {\n\tif (!known(error)) {\n\t\tthrow error;\n\t}\n}\ntry {\n\tgo();\n} catch {\n\treturn;\n}\n",
			),
			"a throw inside a block of its own, and the next catch",
		).toBe("2, 1 throwing nothing on");
		expect(
			caught("await went.catch(() => undefined);\n// } catch\n"),
			"a promise's, and one written in a comment, whose blocks aren't read",
		).toBe("2, 0 throwing nothing on");
		expect(caught("go();\n"), "none").toBe("0, 0 throwing nothing on");
	});

	it("name a sum's end in three places, each looked at", WALK, () => {
		expect(
			times("if (!(error instanceof ReadBudgetSpent)) throw error;", NAMED),
			"a sum's end told by its name",
		).toBe(1);
		// The door's own catch refuses the call whole. The sum's file
		// tells the tally. The last reads a statement too long to tell
		// as grave, and leaves nothing out.
		expect(
			counted((text) => times(text, NAMED), 0),
			"a sum's end caught anywhere else leaves a reading out with nobody told: catch it through withinBudget, or say here why nothing is left out",
		).toEqual({
			"extensions/production-cloud-guardian/door.ts": 1,
			"lib/core/internal/guardian/cloud-read-budget.ts": 1,
			"lib/core/internal/guardian/cloud-request-sql.ts": 1,
		});
	});

	it("are each counted for their file", WALK, () => {
		expect(
			counted(caught, caught("")),
			"a catch may swallow a sum's end with what else it takes: hear it through withinBudget, or, where no reading of a call's words runs under its try, count it here",
		).toEqual({
			"extensions/production-cloud-guardian/config.ts":
				"3, 3 throwing nothing on",
			"extensions/production-cloud-guardian/door-granted.ts":
				"2, 2 throwing nothing on",
			"extensions/production-cloud-guardian/door.ts":
				"4, 3 throwing nothing on",
			"extensions/production-cloud-guardian/record.ts":
				"1, 1 throwing nothing on",
			// Around the report of files unread alone, whose words are
			// made of paths and read no call; a change found is thrown on.
			"extensions/production-cloud-guardian/review.ts":
				"1, 0 throwing nothing on",
			"extensions/production-cloud-guardian/scripts.ts":
				"1, 1 throwing nothing on",
			"lib/core/internal/guardian/cloud-ambient.ts": "1, 1 throwing nothing on",
			"lib/core/internal/guardian/cloud-read-budget.ts":
				"1, 0 throwing nothing on",
			"lib/core/internal/guardian/cloud-request-body.ts":
				"1, 1 throwing nothing on",
			"lib/core/internal/guardian/cloud-request-path.ts":
				"2, 2 throwing nothing on",
			"lib/core/internal/guardian/cloud-request-sql.ts":
				"1, 0 throwing nothing on",
			"lib/core/internal/guardian/cloud-script-words.ts":
				"1, 0 throwing nothing on",
			"lib/core/internal/guardian/commit-file.ts": "1, 1 throwing nothing on",
			"lib/core/internal/guardian/redirect-gate.ts": "1, 1 throwing nothing on",
		});
	});
});
