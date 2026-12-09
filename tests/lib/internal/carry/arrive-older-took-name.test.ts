/**
 * The log an arrival renamed to make way for the one that came, where
 * that one wasn't written after all and another file has the name by
 * then (lib/internal/carry/arrive.ts): a pi that runs the session
 * writes its log by name, so one appended to since stands there. The
 * write is stood in for here, so the file falls where no test could
 * otherwise put it.
 */

import {
	appendFileSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";
import { arrivals, fakeClock, SESSION, scratchOf } from "./support/arriving.ts";
import { folder, removeAll } from "./support/machines.ts";

/** What the write of a session's log does in place of writing, where a test says. */
const write: { instead?: (file: string) => void } = {};

vi.mock("../../../../lib/internal/write-whole.ts", async (original) => {
	const real =
		await original<typeof import("../../../../lib/internal/write-whole.ts")>();
	return {
		...real,
		writeWholeBy: (...args: Parameters<typeof real.writeWholeBy>) => {
			if (write.instead === undefined || !args[0].endsWith(".jsonl")) {
				real.writeWholeBy(...args);
				return;
			}
			write.instead(args[0]);
		},
	};
});

const made: string[] = [];
afterEach(() => {
	write.instead = undefined;
	removeAll(made);
});

const { carried, arriveAt } = arrivals(made);

describe("the log renamed before a carry's copy that then wasn't written", () => {
	it("keeps the name it was given, which both last lines say, where another file has its own by then", async () => {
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
		write.instead = (file) => {
			writeFileSync(file, "what a pi here wrote by name meanwhile\n");
			throw new Error("ENOSPC: no space left on device, write");
		};

		const { whole, said } = await arriveAt(home, sent.from, clock, [], {
			sessions: store,
		});

		const lies = `${placed}.aside-19700102T000000000Z`;
		expect(whole, "it placed nothing").toBe(false);
		expect(said.slice(-2)).toEqual([
			{
				kind: "failed",
				why: expect.stringMatching(
					/ couldn't be placed: ENOSPC: no space left on device, write The log that stood there was renamed first and couldn't be given its name back \(another file has its name by now\), so it lies at .*\.aside-19700102T000000000Z\.$/u,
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
			"what a pi here wrote by name meanwhile\n",
		);
	});
});
