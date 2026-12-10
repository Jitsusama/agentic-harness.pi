/**
 * What release says of a tree a carry brought. Its record is what the
 * session's return finds its tree by, so the tool gives no such tree
 * back: not by a provider, which none is for it, and not by setting it
 * aside where git won't run in it, which forgot the record with it.
 */

import {
	existsSync,
	readdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgetTreeBroker } from "../../../extensions/work-integration/broker.ts";
import { GLYPH } from "../../../extensions/work-integration/render.ts";
import { CARRIED, treeRecordDir } from "../../../lib/internal/work-records.ts";
import { displayPath } from "../../../lib/ui/path.ts";
import { HEADLESS } from "../support/review-extension.ts";
import { cut, cutWhereTheToolCuts, scratchDir, work } from "./worked.ts";

/** The tree records there are, each as it reads. */
const records = (): Record<string, unknown>[] =>
	readdirSync(treeRecordDir()).map((name) =>
		JSON.parse(readFileSync(join(treeRecordDir(), name), "utf8")),
	);

/**
 * Have the one record read as a carry's own, naming this session and
 * no process, as an arrival files it, and have the tool read it anew.
 */
function carriedHere(): void {
	const [name, ...more] = readdirSync(treeRecordDir());
	expect(more, "more than one record, so this case tests nothing").toEqual([]);
	const file = join(treeRecordDir(), name ?? "");
	const { owners: _, ...rest } = JSON.parse(readFileSync(file, "utf8"));
	writeFileSync(
		file,
		JSON.stringify({
			...rest,
			providerId: CARRIED,
			sessions: [HEADLESS.sessionManager.getSessionId()],
			arrived: { stood: "a-folder", carries: ["a-carry"] },
		}),
	);
	forgetTreeBroker();
}

/** What release says of the carried tree `key` at `path`. */
const kept = (key: string, path: string): string =>
	`${GLYPH.refused} ${key} came here by a carry, and this tool gives no carried tree back: its record is what the session's return finds the tree by. It is still at ${displayPath(path)} and still listed. Once the session has gone on for good, move the tree out by hand, and its record goes with it.`;

describe("releasing a tree a carry brought", () => {
	it("refuses one git runs in, saying whose it is, and keeps its record", async () => {
		const { key, path } = await cut();
		carriedHere();

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(kept(key, path));
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(records(), "the tree records").toMatchObject([
			{ path, providerId: CARRIED },
		]);
	});

	it("refuses one git won't run in, moving nothing, and keeps its record", async () => {
		cutWhereTheToolCuts();
		const { key, path } = await cut();
		renameSync(join(path, ".git"), join(path, ".git-real"));
		symlinkSync(join(path, ".git-real"), join(path, ".git"));
		carriedHere();

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(kept(key, path));
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(records(), "the tree records").toMatchObject([
			{ path, providerId: CARRIED },
		]);
	});

	// The refusal is the carry's provider's alone.
	it("still gives back a tree the tool cut itself", async () => {
		const { key, path } = await cut();

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(`${GLYPH.named} Released ${key}.`);
		expect(existsSync(path), "the tree still stands").toBe(false);
	});

	// What the refusal says to do: the record of a tree moved out by
	// hand goes when the trees are next listed.
	it("forgets one moved out by hand, as its refusal says", async () => {
		const { path } = await cut();
		carriedHere();
		renameSync(path, join(scratchDir(), "moved-out"));

		const listed = await work({ action: "trees" });

		expect(listed.text).toContain("No trees held.");
		expect(records(), "the tree records").toEqual([]);
	});
});
