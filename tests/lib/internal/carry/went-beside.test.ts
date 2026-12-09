/**
 * What a carried session's newest carry has lying beside its done
 * file, as whoever turns the session away says it: why a word that
 * the carry failed isn't believed, and, beside such a word alone, the
 * file lying under the name its node keeps what a failed pi-carry
 * said by. An older carry's say nothing of the newest.
 */

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carriedAway } from "../../../../lib/internal/carry/went.ts";
import {
	asked,
	done,
	failed,
	LEFT,
	OTHER,
	QUEST,
} from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** Where a node keeps what a failed pi-carry said, beside `doneFile`. */
const saidBeside = (doneFile: string) =>
	join(dirname(doneFile), "pi-carry.failed.txt");

describe("what lies beside the done file of a carried session's newest carry", () => {
	it("is why its word isn't believed, where one lies there that isn't", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT, "push", "01a19111-other");

		const away = carriedAway(asked(workspaces));

		expect(away?.at, "it is away by that carry").toBe(LEFT);
		expect(away?.doubted).toBe("it names another session");
		expect(away?.failedSaid, "its node kept nothing").toBeUndefined();
	});

	// The file is whichever carry of the quest failed last, under a name
	// a fenced command can write: with no word of this carry beside it,
	// nothing ties it to this carry, and it is named to nobody.
	it("is no file where a plain one lies there and no word of the carry does", () => {
		const workspaces = folder(made, "workspaces");
		const kept = saidBeside(done(workspaces, LEFT));
		writeFileSync(kept, "all it said");

		const away = carriedAway(asked(workspaces));

		expect(away?.at, "it is away by that carry").toBe(LEFT);
		expect(away).not.toHaveProperty("failedSaid");
		expect(away?.doubted, "no word lies there").toBeUndefined();
	});

	it("is the file lying there, beside a word of the carry that isn't believed", () => {
		const workspaces = folder(made, "workspaces");
		const kept = saidBeside(done(workspaces, LEFT));
		writeFileSync(kept, "all it said");
		failed(workspaces, LEFT, "push", "01a19111-other");

		const away = carriedAway(asked(workspaces));

		expect(away?.doubted).toBe("it names another session");
		expect(away?.failedSaid).toBe(kept);
	});

	it("is neither where nothing lies there", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);

		const away = carriedAway(asked(workspaces));

		expect(away?.at).toBe(LEFT);
		expect(away).not.toHaveProperty("doubted");
		expect(away).not.toHaveProperty("failedSaid");
	});

	// An older carry's word answers its own done file: said of the
	// newest, it would send whoever reads the line to the wrong folder.
	it("says nothing of what lies beside an older carry's, under another quest", () => {
		const workspaces = folder(made, "workspaces");
		const older = LEFT - 60 * 60_000;
		writeFileSync(saidBeside(done(workspaces, older)), "all it said");
		failed(workspaces, older, "arrive");
		done(workspaces, LEFT, OTHER);

		const away = carriedAway(asked(workspaces));

		expect(away?.at, "the newest is the other quest's").toBe(LEFT);
		expect(away).not.toHaveProperty("doubted");
		expect(away).not.toHaveProperty("failedSaid");
	});

	it("says the newest's own, with an older carry's beside it", () => {
		const workspaces = folder(made, "workspaces");
		const older = LEFT - 60 * 60_000;
		done(workspaces, older, OTHER);
		const kept = saidBeside(done(workspaces, LEFT, QUEST));
		writeFileSync(kept, "all it said");
		failed(workspaces, LEFT, "arrive");

		const away = carriedAway(asked(workspaces));

		expect(away?.doubted).toBe(
			"it names a step after which something may have started",
		);
		expect(away?.failedSaid).toBe(kept);
	});
});
