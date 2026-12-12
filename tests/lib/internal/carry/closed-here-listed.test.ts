/**
 * How asking what a carry's records say of a session reads the
 * scratch root (lib/internal/carry/closed-here.ts): it is listed
 * once, whatever the records then say, and a listing that fails for
 * any reason but the root not being there fails the asking, since it
 * says nothing either way. A standing carry's done file is looked
 * at once too.
 */

import {
	accessSync,
	constants,
	lstatSync,
	mkdtempSync,
	readdirSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endingHere } from "../../../../lib/internal/carry/closed-here.ts";
import { arrived, asked, done, LEFT } from "./support/failed-carry.ts";

// Counted, and made to fail once, so a case sees how the root is read.
vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	return {
		...real,
		accessSync: vi.fn(real.accessSync),
		lstatSync: vi.fn(real.lstatSync),
		readdirSync: vi.fn(real.readdirSync),
	};
});

let workspaces: string;
beforeEach(() => {
	workspaces = mkdtempSync(join(tmpdir(), "closed-here-listed-"));
	vi.mocked(readdirSync).mockClear();
	vi.mocked(lstatSync).mockClear();
	vi.mocked(accessSync).mockClear();
});
afterEach(() => rmSync(workspaces, { recursive: true, force: true }));

/** How many times the scratch root has been listed so far. */
function listings(): number {
	return vi
		.mocked(readdirSync)
		.mock.calls.filter(([path]) => String(path) === workspaces).length;
}

/**
 * How many times the done file at `path` has been looked at so far.
 * Each look that finds one reads it whole (went.ts's `handed`).
 */
function looks(path: string): number {
	return vi
		.mocked(lstatSync)
		.mock.calls.filter(([file]) => String(file) === path).length;
}

/** The next listing of anything fails as a disk that can't be read does. */
function failsOnce(): void {
	vi.mocked(readdirSync).mockImplementationOnce(() => {
		throw Object.assign(new Error("EIO: i/o error, scandir"), { code: "EIO" });
	});
}

describe("the scratch root, asked of a session heard to end here", () => {
	it("is listed once for a session never carried from here", () => {
		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("ended");
		expect(listings()).toBe(1);
	});

	it("is listed once for a session a carry closes still", () => {
		done(workspaces, LEFT);

		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("carried");
		expect(listings()).toBe(1);
	});

	it("is listed once for a session that came back", () => {
		done(workspaces, LEFT);
		arrived(workspaces, LEFT + 30_000);

		expect(endingHere(asked(workspaces), LEFT + 20_000)).toBe("back");
		expect(listings()).toBe(1);
	});
});

describe("the done file of a carry that stands", () => {
	// A handover takes files from fenced commands, and a done file may
	// be as large as a share takes.
	it("is read once for a session a carry closes still", () => {
		const file = done(workspaces, LEFT);

		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("carried");
		expect(looks(file)).toBe(1);
	});

	it("is read once for a session that came back", () => {
		const file = done(workspaces, LEFT);
		arrived(workspaces, LEFT + 30_000);

		expect(endingHere(asked(workspaces), LEFT + 40_000)).toBe("ended");
		expect(looks(file)).toBe(1);
	});
});

describe("a listing of the scratch root that fails", () => {
	// Read as no carry, a session its carry closes would read as ended
	// here, and every look of it would go.
	it("fails the asking, of a session a carry closes still", () => {
		done(workspaces, LEFT);
		failsOnce();

		expect(() => endingHere(asked(workspaces), LEFT + 60_000)).toThrow("EIO");
	});

	it("fails that asking alone: the next reads the records", () => {
		done(workspaces, LEFT);
		failsOnce();

		expect(() => endingHere(asked(workspaces), LEFT + 60_000)).toThrow("EIO");
		expect(endingHere(asked(workspaces), LEFT + 60_000)).toBe("carried");
	});

	// A root that lists and can't be searched would read every quest
	// in it as holding no carry.
	it("is asked for only of a root that can be read and searched", () => {
		done(workspaces, LEFT);

		endingHere(asked(workspaces), LEFT + 60_000);

		expect(vi.mocked(accessSync).mock.calls).toContainEqual([
			workspaces,
			constants.R_OK | constants.X_OK,
		]);
	});

	it("is none where the root isn't there: nothing was carried from here", () => {
		const gone = join(workspaces, "gone");

		expect(endingHere(asked(gone), LEFT + 60_000)).toBe("ended");
	});
});
