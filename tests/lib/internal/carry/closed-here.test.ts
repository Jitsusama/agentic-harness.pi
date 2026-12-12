/**
 * Whether a carry closed a session on this machine
 * (lib/internal/carry/closed-here.ts): so of a carry that stands and
 * of one its node says failed, until a start here or an arrival here
 * says the session runs on this machine again.
 */

import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closedByCarry } from "../../../../lib/internal/carry/closed-here.ts";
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

		expect(closedByCarry(asked(workspaces)), "a carry that stands").toBe(true);
	});

	it("is one whose node says that carry failed", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(closedByCarry(asked(workspaces)), "a carry that failed").toBe(true);
	});
});

describe("a session no carry closed here", () => {
	it("is one never carried from here", () => {
		mkdirSync(join(workspaces, "QEST-20261107-CARRY4"));

		expect(closedByCarry(asked(workspaces)), "no done file").toBe(false);
	});

	it("is one where no quest's scratch can be listed", () => {
		const nowhere = join(workspaces, "gone");

		expect(closedByCarry(asked(nowhere)), "no folder").toBe(false);
	});

	it("is another session than the one a carry closed", () => {
		done(workspaces, LEFT);
		const another = { ...asked(workspaces), session: "01a19111-stayed" };

		expect(closedByCarry(another), "another's carry").toBe(false);
	});

	// A start let in on the word that its carry failed sets the done
	// file aside: from then the session runs here.
	it("is one a start here was let in for since its carry failed", () => {
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		renameSync(file, asideIn(workspaces));

		expect(closedByCarry(asked(workspaces)), "set aside").toBe(false);
	});

	it("is one that arrived here again since it left", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 60_000);

		expect(closedByCarry(asked(workspaces)), "come back").toBe(false);
	});
});
