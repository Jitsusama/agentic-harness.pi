/**
 * What a carry's records say of a session this machine heard end
 * (lib/internal/carry/closed-here.ts): that a carry closed it, of one
 * that stands and of one its node says failed, until a start here or
 * an arrival here says the session runs on this machine again; and
 * that it arrived here since, of an ending said before that arrival.
 */

import {
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { endingHere } from "../../../../lib/internal/carry/closed-here.ts";
import {
	arrived,
	asideIn,
	asked,
	done,
	failed,
	LEFT,
} from "./support/failed-carry.ts";

let workspaces: string;
beforeEach(() => {
	workspaces = mkdtempSync(join(tmpdir(), "closed-here-"));
});
afterEach(() => rmSync(workspaces, { recursive: true, force: true }));

describe("a session a carry closed here", () => {
	it("is one whose carry from here stands", () => {
		done(workspaces, LEFT);

		expect(endingHere(asked(workspaces))).toBe("carried");
	});

	it("is one whose node says that carry failed", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(endingHere(asked(workspaces))).toBe("carried");
	});
});

describe("a session no carry closed here", () => {
	it("is one never carried from here", () => {
		mkdirSync(join(workspaces, "QEST-20261107-CARRY4"));

		expect(endingHere(asked(workspaces))).toBe("ended");
	});

	it("is one where no quest has any scratch", () => {
		const nowhere = join(workspaces, "gone");

		expect(endingHere(asked(nowhere))).toBe("ended");
	});

	it("is another session than the one a carry closed", () => {
		done(workspaces, LEFT);
		const another = { ...asked(workspaces), session: "01a19111-stayed" };

		expect(endingHere(another)).toBe("ended");
	});

	// A start let in on the word that its carry failed sets the done
	// file aside: from then the session runs here.
	it("is one a start here was let in for since its carry failed", () => {
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		renameSync(file, asideIn(workspaces));

		expect(endingHere(asked(workspaces))).toBe("ended");
	});

	it("is one that arrived here again since it left", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 60_000);

		expect(endingHere(asked(workspaces))).toBe("ended");
	});
});

describe("a session that arrived here again since it left by a carry", () => {
	it("arrived since an ending said before that arrival", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 60_000);

		expect(endingHere(asked(workspaces), LEFT + 30_000)).toBe("arrived");
		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("arrived");
	});

	it("ended, of an ending said after it", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 60_000);

		expect(endingHere(asked(workspaces), LEFT + 60_001)).toBe("ended");
	});

	it("arrived in whichever quest's scratch its record lies", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 60_000, "QEST-20261107-OTHER1");

		expect(endingHere(asked(workspaces), LEFT + 30_000)).toBe("arrived");
	});

	it("is never one a carry still closes, whenever the ending was said", () => {
		done(workspaces, LEFT);

		expect(endingHere(asked(workspaces), LEFT - 60_000)).toBe("carried");
	});
});

describe("records that can't be read", () => {
	// A link to itself can't be followed, by any user.
	it("fail the asking, saying nothing either way", () => {
		const loop = join(workspaces, "loop");
		symlinkSync(loop, loop);

		expect(() => endingHere(asked(loop))).toThrow(/ELOOP/);
	});
});
