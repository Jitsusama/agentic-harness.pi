/**
 * What release says of a tree git won't run in when setting it aside
 * goes only part of the way: moved but neither parted nor back, moved
 * with its record unforgotten, or its record gone before its turn. Each
 * is reached by standing in for the step that fails, since no disk
 * fails those steps on demand without breaking the record's lock too.
 */

import { mkdirSync, renameSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLYPH } from "../../../extensions/work-integration/render.ts";
import { displayPath } from "../../../lib/ui/path.ts";
import { cut, cutWhereTheToolCuts, scratchDir, work } from "./worked.ts";

/** Which step fails in the next release, if any. */
const failing = vi.hoisted(() => ({
	move: undefined as ((path: string) => string) | undefined,
	forget: false,
	recordGone: false,
}));

vi.mock("../../../lib/core/work/stranded.ts", async (importOriginal) => {
	const real =
		await importOriginal<typeof import("../../../lib/core/work/stranded.ts")>();
	return {
		...real,
		setAsideWhole: (...args: Parameters<typeof real.setAsideWhole>) =>
			failing.move === undefined
				? real.setAsideWhole(...args)
				: failing.move(args[0]),
	};
});

vi.mock("../../../lib/core/work/memory.ts", async (importOriginal) => {
	const real =
		await importOriginal<typeof import("../../../lib/core/work/memory.ts")>();
	return {
		...real,
		createTreeMemory: (...args: Parameters<typeof real.createTreeMemory>) => {
			const memory = real.createTreeMemory(...args);
			const forget = memory.forget.bind(memory);
			const whileHeldAlone = memory.whileHeldAlone.bind(memory);
			memory.forget = (path) => {
				if (failing.forget) throw new Error("the record's disk is full");
				forget(path);
			};
			memory.whileHeldAlone = (path, take, facts) => {
				if (failing.recordGone) throw new real.RecordWent();
				return whileHeldAlone(path, take, facts);
			};
			return memory;
		},
	};
});

const { StuckAside } = await import("../../../lib/core/work/stranded.ts");

afterEach(() => {
	failing.move = undefined;
	failing.forget = false;
	failing.recordGone = false;
});

/** A tree cut where the tool cuts them, whose `.git` git won't follow. */
async function unread(): Promise<{ key: string; path: string }> {
	cutWhereTheToolCuts();
	const tree = await cut();
	renameSync(join(tree.path, ".git"), join(tree.path, ".git-real"));
	symlinkSync(join(tree.path, ".git-real"), join(tree.path, ".git"));
	return tree;
}

describe("releasing a tree git won't run in, part of the way", () => {
	it("says whole where a stuck tree stands, and holds it no longer", async () => {
		const { key, path } = await unread();
		// Deep enough that a cut at 200 characters would lose its end.
		const deep = join(
			scratchDir(),
			"set-aside",
			"a".repeat(120),
			"b".repeat(120),
		);
		mkdirSync(join(deep, ".."), { recursive: true });
		failing.move = (from) => {
			renameSync(from, deep);
			throw new StuckAside(
				deep,
				"still naming git's entry: its .git couldn't be renamed (EACCES)",
			);
		};

		const released = await work({ action: "release", tree: key });

		expect(released.text).toContain(
			`${GLYPH.refused} Git won't run in ${displayPath(path)}, so it was set aside whole, but it is only half done: it is at ${displayPath(deep)}, every file in it,`,
		);
		expect(released.text).toContain("It is no longer held here");
		expect((await work({})).details).toEqual({ ok: true, held: 0 });
	});

	it("says a tree set aside whose record stays is held no longer", async () => {
		const { key } = await unread();
		failing.forget = true;

		const released = await work({ action: "release", tree: key });

		expect(released.text).toMatch(
			new RegExp(
				`^${GLYPH.refused} ${key} was set aside whole at .+, every file in it kept, but its record couldn't be forgotten: the record's disk is full\\. It is no longer held here\\.`,
			),
		);
	});

	it("moves nothing when the record went before its turn", async () => {
		const { key, path } = await unread();
		failing.recordGone = true;

		const released = await work({ action: "release", tree: key });

		expect(released.text).toBe(
			`${GLYPH.refused} Git won't run in ${displayPath(path)}, but its record went while this waited for its lock, so another session gave it back first, and what stands there now may be a new cut's. Nothing moved.`,
		);
	});
});
