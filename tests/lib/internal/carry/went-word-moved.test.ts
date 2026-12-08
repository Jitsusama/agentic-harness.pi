/**
 * What a session's carries from this machine say where the word of a
 * failed one moved since it was first read: taken back by its node
 * between two looks, answered by a later carry's word home, or by a
 * machine that said a pi started there after the done file was set
 * aside.
 */

import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carriedAway,
	carryFailedHere,
	dropFailedCarries,
	letInHere,
	neverLeft,
	whereItWent,
} from "../../../../lib/internal/carry/went.ts";
import {
	arrived,
	asideIn,
	asked,
	done,
	failed,
	LEFT,
	QUEST,
	saidHome,
} from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

// Its node takes a word back where it finds the session started
// elsewhere, at any moment: also between the look that lets a start in
// and the move of its done file.
describe("letting a session in here on the word that its carry failed", () => {
	it("sets the failed carry's done file aside and answers none left standing", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(letInHere(asked(workspaces))).toEqual({ stood: [] });

		expect(existsSync(file), "its done file stands").toBe(false);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(true);
	});

	it("answers the carry it is away by, and moves nothing, where the word was taken back since", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);
		const before = carriedAway(asked(workspaces));
		rmSync(word);

		expect(before, "while the word stood").toBeUndefined();
		expect(letInHere(asked(workspaces))).toEqual({
			away: { at: LEFT, quests: [QUEST] },
		});

		expect(existsSync(file), "its done file stands").toBe(true);
		expect(existsSync(asideIn(workspaces)), "set aside").toBe(false);
	});

	it("answers what was left standing, with why, where the file couldn't be moved", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		// A folder that holds something, where the file set aside would go.
		mkdirSync(join(asideIn(workspaces), "held"), { recursive: true });

		expect(letInHere(asked(workspaces))).toEqual({
			stood: [{ file, why: expect.stringMatching(/EISDIR|ENOTEMPTY|EEXIST/) }],
		});
	});
});

describe("a failed carry set aside, answered by a word home since", () => {
	// A first carry truly failed and was set aside; the next of the same
	// quest went, and the worker's word home, stamped after both, reads
	// as the first's word having been wrong. The session came back, and
	// a third carry failed: the one set aside is then its newest carry
	// that no word says failed.
	it("isn't away once it came back here, though a later carry's word home answers the one set aside", () => {
		const workspaces = folder(made, "workspaces");
		const first = LEFT - 30 * 60_000;
		done(workspaces, first);
		const word = failed(workspaces, first);
		dropFailedCarries(asked(workspaces));
		rmSync(word);
		done(workspaces, LEFT - 20 * 60_000);
		saidHome(workspaces, LEFT - 19 * 60_000, { whole: true });
		const gone = carriedAway(asked(workspaces));
		arrived(workspaces, LEFT - 10 * 60_000);
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(gone?.at, "while it was away by the second").toBe(
			LEFT - 20 * 60_000,
		);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
		expect(carryFailedHere(asked(workspaces))).toBe("push");
		expect(neverLeft(asked(workspaces))).toBe("push");
	});

	// Its done file stands under no name a word home is weighed against
	// unless the carry is named, so a start turned away for it was told
	// nothing said where it runs.
	it("is said to have arrived on the machine whose word home says it came whole", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { whole: true });
		const away = carriedAway(asked(workspaces));

		expect(away, "the carry it is away by").toEqual({
			at: LEFT,
			quests: [QUEST],
			wrong: true,
		});
		expect(
			whereItWent(away ?? { at: 0, quests: [] }, {
				...asked(workspaces),
				rows: undefined,
			}),
		).toEqual({ kind: "there", to: "kestrel", seen: "arrived" });
	});

	it("is said to be arriving on the machine whose word home says its arrival is under way", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, LEFT);
		failed(workspaces, LEFT);
		dropFailedCarries(asked(workspaces));
		saidHome(workspaces, LEFT + 90_000, { arriving: true });
		const away = carriedAway(asked(workspaces));

		expect(
			whereItWent(away ?? { at: 0, quests: [] }, {
				...asked(workspaces),
				rows: undefined,
			}),
		).toEqual({ kind: "there", to: "kestrel", seen: "arriving" });
	});
});
