/**
 * What release says of a tree a carry brought. Its record is what the
 * session's return finds its tree by, so the tool gives no such tree
 * back: not by a provider, which none is for it, and not by setting it
 * aside where git won't run in it, which forgot the record with it.
 * A carried tree may be filed twice: asked for the branch it stands
 * on among its own trees, the tool hands it over as already cut and
 * files it under its own key beside the carry's record. Released by
 * that key it is still a carry's.
 */

import {
	existsSync,
	readdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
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

/** What an arrival says of the folder it made, as these cases file it. */
const ARRIVED = { stood: "a-folder", carries: ["a-carry"] };

/** The key an arrival files a carried tree under. */
const CARRY_KEY = `carried-app-${"0".repeat(32)}`;

/** The session these cases run in. */
const session = (): string => HEADLESS.sessionManager.getSessionId();

/**
 * File a carry's own record of the tree at `path` beside the tool's,
 * naming this session and no process, at `filedAt` where that is
 * another spelling of the folder. The tool's record stays as it is,
 * and the tree stays on this session's list.
 */
function carriedBeside(path: string, filedAt: string = path): void {
	const own = readdirSync(treeRecordDir())
		.map((name) =>
			JSON.parse(readFileSync(join(treeRecordDir(), name), "utf8")),
		)
		.find((one) => one.path === path);
	expect(own, "the tool's own record of the tree").toBeDefined();
	const { owners: _, ...rest } = own;
	writeFileSync(
		join(treeRecordDir(), `${CARRY_KEY}.json`),
		JSON.stringify({
			...rest,
			identity: { ...rest.identity, key: CARRY_KEY, shareable: false },
			path: filedAt,
			providerId: CARRIED,
			sessions: [session()],
			arrived: ARRIVED,
		}),
	);
}

/** The keys of the tree records there are, in order. */
const filed = (): string[] =>
	records()
		.map((one) => (one.identity as { key: string }).key)
		.sort();

/**
 * Have the one record read as a carry's own, naming this session and
 * no process, as an arrival files it, and have the tool read it anew.
 * With `marked` false it says no word of its arrival, as one filed
 * before arrivals wrote that word.
 */
function carriedHere(marked = true): void {
	const [name, ...more] = readdirSync(treeRecordDir());
	expect(more, "more than one record, so this case tests nothing").toEqual([]);
	const file = join(treeRecordDir(), name ?? "");
	const { owners: _, ...rest } = JSON.parse(readFileSync(file, "utf8"));
	writeFileSync(
		file,
		JSON.stringify({
			...rest,
			providerId: CARRIED,
			sessions: [session()],
			...(marked ? { arrived: ARRIVED } : {}),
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
		// What the return finds it by: its session and its arrival's word.
		expect(records(), "the tree records").toMatchObject([
			{ path, providerId: CARRIED, sessions: [session()], arrived: ARRIVED },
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
			{ path, providerId: CARRIED, sessions: [session()], arrived: ARRIVED },
		]);
	});

	// An arrival filed under the carry's provider before it wrote the
	// word of its arrival, and such a record is a carry's all the same.
	it("refuses one git won't run in whose record says no word of its arrival", async () => {
		cutWhereTheToolCuts();
		const { key, path } = await cut();
		renameSync(join(path, ".git"), join(path, ".git-real"));
		symlinkSync(join(path, ".git-real"), join(path, ".git"));
		carriedHere(false);

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(kept(key, path));
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(filed(), "the tree records").toEqual([key]);
	});

	// The refusal is the carry's provider's alone.
	it("still gives back a tree the tool cut itself", async () => {
		const { key, path } = await cut();

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(`${GLYPH.named} Released ${key}.`);
		expect(existsSync(path), "the tree still stands").toBe(false);
	});

	it("still gives back a tree the tool cut where a carry's record names another", async () => {
		const other = await cut("other");
		carriedBeside(other.path);
		const { key, path } = await cut();

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(`${GLYPH.named} Released ${key}.`);
		expect(existsSync(path), "the tree still stands").toBe(false);
		expect(filed(), "the tree records").toEqual([CARRY_KEY, other.key].sort());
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

// The session's own list holds the folder under the tool's key, so
// the name it knows the tree by is the tool's, and the carry's record
// is one what is held never shows.
describe("releasing a carried tree the tool filed again under its own key", () => {
	it("refuses one git runs in, by the tool's key, and keeps both records", async () => {
		const { key, path } = await cut();
		carriedBeside(path);

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(kept(key, path));
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(filed(), "the tree records").toEqual([CARRY_KEY, key].sort());
		expect(
			records().find((one) => one.providerId === CARRIED),
			"the carry's record",
		).toMatchObject({ path, sessions: [session()], arrived: ARRIVED });
	});

	it("refuses one git runs in, by its path", async () => {
		const { key, path } = await cut();
		carriedBeside(path);

		const released = await work({ action: "release", tree: path });

		expect(released.text).toContain(
			"came here by a carry, and this tool gives no carried tree back",
		);
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(filed(), "the tree records").toEqual([CARRY_KEY, key].sort());
	});

	it("refuses one git won't run in, moving nothing, and keeps both records", async () => {
		cutWhereTheToolCuts();
		const { key, path } = await cut();
		renameSync(join(path, ".git"), join(path, ".git-real"));
		symlinkSync(join(path, ".git-real"), join(path, ".git"));
		carriedBeside(path);

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(kept(key, path));
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(filed(), "the tree records").toEqual([CARRY_KEY, key].sort());
	});

	// A folder may be filed by two spellings, as through a link: a
	// release would take the folder the carry's record names all the
	// same, and the record with it at the next reading.
	it("refuses one whose carry filed it by another spelling of its folder", async () => {
		const { key, path } = await cut();
		const linked = join(scratchDir(), `link-to-${basename(path)}`);
		symlinkSync(path, linked);
		carriedBeside(path, linked);

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(kept(key, path));
		expect(existsSync(path), "the tree stands at its place").toBe(true);
		expect(filed(), "the tree records").toEqual([CARRY_KEY, key].sort());
	});
});
