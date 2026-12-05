/**
 * What a peer sent to this session's own address, where it is still
 * only a glance or would have been one: the heading it rides under,
 * and an answer put to it that a start hands over whole.
 */

import { describe, expect, it, vi } from "vitest";
import { GLANCE } from "../../../extensions/mesh-workflow/delivery.ts";
import { MOST_IN_FULL_FROM_ONE } from "../../../lib/mesh/damping.ts";
import { fromElsewhere, type Sent, startSession } from "./support/mesh.ts";

describe("a glance at what was sent to this peer's address", () => {
	const SENT_HERE =
		"At a glance, sent to you by address (mesh_read has each in full):";

	/** A session with one glance waiting: words its sender said already. */
	const withRepeat = async (idle: boolean) => {
		const started = await startSession({}, { isIdle: () => idle }, [], {
			settleMs: 400,
			spreadMs: 0,
		});
		fromElsewhere({ to: ["@7M6JKG"], text: "rebooting at 01:00" });
		await vi.waitFor(() => expect(started.sent).toHaveLength(1));
		fromElsewhere({ to: ["@7M6JKG"], text: "Rebooting at 01:00" });
		await vi.waitFor(() => expect(started.entries).toHaveLength(1));
		return started;
	};

	it("rides the next note under a heading of its own", async () => {
		const { sent } = await withRepeat(false);

		fromElsewhere({ to: ["@7M6JKG"], from: "P9R1KI", text: "and one more" });

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.message.content).toContain(SENT_HERE);
	});

	it("opens the next run under it, alone or beside what waited to act", async () => {
		const alone = await withRepeat(true);
		const opened = (await alone.fire("before_agent_start")) as
			| { message?: Sent["message"] }
			| undefined;
		expect(opened?.message?.content.split("\n")[0]).toBe(SENT_HERE);
	});

	it("opens the next run under it beside what waited to act", async () => {
		const { fire } = await withRepeat(true);
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });
		// Long enough to be waiting, well short of the turn it waits for.
		await new Promise((resolve) => setTimeout(resolve, 150));

		const opened = (await fire("before_agent_start")) as
			| { message?: Sent["message"] }
			| undefined;

		expect(opened?.message?.content).toContain("your bug");
		expect(opened?.message?.content).toContain(SENT_HERE);
	});
});

describe("an answer put to this peer as it starts", () => {
	it("reads whole, with that first prompt, an answer put to it by a sender whose hour's news is spent", async () => {
		const argv = process.argv;
		process.argv = [argv[0] ?? "node", "pi", "--", "Carry on"];
		const uptime = vi.spyOn(process, "uptime").mockReturnValue(5);
		delete (globalThis as Record<symbol, unknown>)[
			Symbol.for("agentic-harness.pi/first-prompt")
		];
		try {
			const asked = fromElsewhere({
				from: "7M6JKG",
				to: ["@WCJQSG"],
				intent: "question",
				text: "which?",
			});
			for (let n = 0; n < MOST_IN_FULL_FROM_ONE; n += 1) {
				fromElsewhere({ text: `news ${n}` });
			}
			fromElsewhere({ to: ["@7M6JKG"], re: asked.id, text: "the second" });

			const { sent, entries } = await startSession({}, { isIdle: () => true });

			await vi.waitFor(() => expect(sent).toHaveLength(1));
			expect(sent[0]?.message.content).toContain("the second");
			expect(entries.filter((entry) => entry.type === GLANCE)).toEqual([]);
		} finally {
			process.argv = argv;
			uptime.mockRestore();
		}
	});
});
