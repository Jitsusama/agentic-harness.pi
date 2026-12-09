/**
 * The log an arrival kept under a second name before the one that
 * came was written over it, where that one wasn't written after all
 * (lib/internal/carry/arrive.ts): it is left as it was found, unless
 * another file has its first name by then, as where another arrival
 * of the same carry placed its copy meanwhile. The copy is staged for
 * real and the log that stands kept, and the step that gives the copy
 * its name is stood in for here, so the file falls where no test
 * could otherwise put it. The same seam reaches the moment the copy
 * is staged and not yet held against the log that stands: that log
 * is held against the staged copy, never against the carried file
 * again, which lies where the quest's commands can write.
 */

import {
	appendFileSync,
	copyFileSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";
import { arrivals, fakeClock, SESSION, scratchOf } from "./support/arriving.ts";
import { folder, removeAll } from "./support/machines.ts";

/**
 * What is done in place of giving a session's staged log its name,
 * and what is done once it is staged and before it is looked at,
 * where a test says.
 */
const write: { instead?: (file: string) => void; staged?: () => void } = {};

vi.mock("../../../../lib/internal/write-whole.ts", async (original) => {
	const real =
		await original<typeof import("../../../../lib/internal/write-whole.ts")>();
	return {
		...real,
		writeWholeBy: (...args: Parameters<typeof real.writeWholeBy>) => {
			const [file, fill, options, filled] = args;
			const { instead, staged: once } = write;
			if (
				(instead === undefined && once === undefined) ||
				!file.endsWith(".jsonl")
			) {
				real.writeWholeBy(...args);
				return;
			}
			real.writeWholeBy(file, fill, options, (staged) => {
				once?.();
				filled?.(staged);
				instead?.(file);
			});
		},
	};
});

const made: string[] = [];
afterEach(() => {
	write.instead = undefined;
	write.staged = undefined;
	removeAll(made);
});

const { carried, arriveAt } = arrivals(made);

describe("the log kept before a carry's copy that then wasn't written", () => {
	/** A session arrived once in a store, its log there then taking a turn. */
	const cameBack = async () => {
		const sent = await carried("checkout/src");
		const home = folder(made, "arriving");
		const store = folder(made, "store");
		const scratch = scratchOf(sent.from);
		const clock = { ...fakeClock(), now: () => 86_400_000 };
		await arriveAt(home, sent.from, clock, [], { sessions: store });
		const placed = join(
			sessionFolderOf(store, scratch),
			`2026-11-07_${SESSION}.jsonl`,
		);
		appendFileSync(
			placed,
			`${JSON.stringify({
				type: "message",
				timestamp: "2026-11-07T09:00:00.000Z",
				message: { role: "user", content: "typed here" },
			})}\n`,
		);
		const again = () =>
			arriveAt(home, sent.from, clock, [], { sessions: store });
		return { placed, scratch, store, again, from: sent.from };
	};

	// A command of the quest can write the carried file once it was
	// copied: made to begin with all the log that stands holds, it would
	// say that log holds nothing more, and the copy, which lacks the
	// person's turns, would be written over it with nothing kept.
	it("is kept by what the staged copy lacks, whatever the carried file says once it was copied", async () => {
		const { placed, again, from } = await cameBack();
		write.staged = () => copyFileSync(placed, join(from, basename(placed)));

		const { whole, said } = await again();

		const lies = `${placed}.aside-19700102T000000000Z`;
		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toMatchObject({ kind: "sessions", before: lies });
		expect(readFileSync(lies, "utf8"), "what it took is there").toContain(
			"typed here",
		);
		expect(readFileSync(placed, "utf8"), "the one that came").not.toContain(
			"typed here",
		);
	});

	it("stands under its own name alone again, and no line names another", async () => {
		const { placed, scratch, store, again } = await cameBack();
		const stood = readFileSync(placed, "utf8");
		write.instead = () => {
			throw new Error("ENOSPC: no space left on device, write");
		};

		const { whole, said } = await again();

		expect(whole, "it placed nothing").toBe(false);
		expect(said.slice(-2)).toEqual([
			{
				kind: "failed",
				why: expect.stringMatching(
					/ couldn't be placed: ENOSPC: no space left on device, write$/u,
				),
			},
			{ kind: "sessions", sessions: [] },
		]);
		expect(
			readdirSync(sessionFolderOf(store, scratch)).filter(
				(name) => name.endsWith(".writing") === false,
			),
			"its second name is gone",
		).toEqual([`2026-11-07_${SESSION}.jsonl`]);
		expect(readFileSync(placed, "utf8"), "it is as it stood").toBe(stood);
	});

	it("keeps the name it was given, which both last lines say, where another file has its own by then", async () => {
		const { placed, scratch, store, again } = await cameBack();
		write.instead = (file) => {
			// As a copy another arrival placed is: renamed over the name.
			rmSync(file);
			writeFileSync(file, "what another arrival placed meanwhile\n");
			throw new Error("ENOSPC: no space left on device, write");
		};

		const { whole, said } = await again();

		const lies = `${placed}.aside-19700102T000000000Z`;
		expect(whole, "it placed nothing").toBe(false);
		expect(said.slice(-2)).toEqual([
			{
				kind: "failed",
				why: expect.stringMatching(
					/ couldn't be placed: ENOSPC: no space left on device, write The log that stood there was kept under another name first and couldn't be left as it was \(another file has its name by now\), so it lies at .*\.aside-19700102T000000000Z\.$/u,
				),
			},
			{ kind: "sessions", sessions: [], before: lies },
		]);
		expect(
			readdirSync(sessionFolderOf(store, scratch))
				.filter((name) => name.endsWith(".writing") === false)
				.sort(),
			"the two stand side by side",
		).toEqual([
			`2026-11-07_${SESSION}.jsonl`,
			`2026-11-07_${SESSION}.jsonl.aside-19700102T000000000Z`,
		]);
		expect(readFileSync(lies, "utf8"), "what it took is there").toContain(
			"typed here",
		);
		expect(readFileSync(placed, "utf8"), "the other file stands").toBe(
			"what another arrival placed meanwhile\n",
		);
	});
});
