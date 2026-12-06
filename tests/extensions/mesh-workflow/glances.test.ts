/**
 * What a session's own entries say its deliveries handed over, so damping
 * carries on across a reload as if none had happened, and what they say
 * still waits where a start reads only what a rollover, or a host's kept
 * view of a log, keeps of them.
 */
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	GLANCE,
	GLANCES,
	NOTED,
} from "../../../extensions/mesh-workflow/delivery.ts";
import { saidIn } from "../../../extensions/mesh-workflow/glances.ts";
import {
	type Entry,
	keptView,
} from "../../../lib/internal/session/rollover.ts";
import { ALL } from "../../../lib/mesh/group.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { endTurn } from "../../support/turn-end.ts";
import {
	fixture,
	fromElsewhere,
	judging,
	notYours,
	startSession,
} from "./support/mesh.ts";

const asked: Message = {
	v: 1,
	id: "1-WCJQSG-7-aaaaaaaa",
	at: "2026-10-22T04:00:00.000Z",
	from: "WCJQSG",
	to: [ALL],
	intent: "question",
	text: "who has qemu?",
	pid: 7,
};

describe("what deliveries handed over", () => {
	it("is each message they handed, by id", () => {
		const said = saidIn([
			{
				type: "custom_message",
				customType: NOTED,
				details: { messages: [asked], glanced: [], at: 5, turn: true },
			},
		]);

		expect(said).toEqual([
			{ at: 5, from: "WCJQSG", text: "who has qemu?", id: asked.id },
		]);
	});
});

/** The entries of a log, each on the one before, as a branch reads them. */
function branchOf(entries: readonly Record<string, unknown>[]): Entry[] {
	return entries.map((entry, at) => ({
		type: String(entry.type),
		...entry,
		id: `e${at}`,
		parentId: at === 0 ? null : `e${at - 1}`,
	}));
}

/** A compaction just written, as pi says it to every extension. */
const COMPACTED = [
	{ compactionEntry: { type: "compaction", id: "c1" } },
	{ sessionManager: { getBranch: () => [] } },
] as const;

/** The entries that record `message` arriving as a glance. */
function arrivals(
	entries: readonly { type: string; data: unknown }[],
	message: Message,
) {
	return entries.filter(
		(entry) =>
			entry.type === GLANCE &&
			(entry.data as { message?: Message }).message?.id === message.id,
	);
}

describe("a glance, where a start reads what is kept of a log", () => {
	// 6 December: an orchestrator's first note after a rollover listed
	// 6,712 glances back to 22 October, and six hosted sessions handed
	// theirs over again whole at a start, 661 of 661 in one. What is kept
	// of a log held every glance's entry from before its last compaction
	// and none of the deliveries that said those were handed.
	it("is handed over only where it still waits, never again for an entry from before the last compaction", async () => {
		const handed = fromElsewhere({ text: "handed weeks ago" });
		const waiting = fromElsewhere({ text: "arrived since" });
		folderTransport(join(fixture.paths.mesh, "messages")).markRead(
			"7M6JKG",
			waiting.id,
		);
		// The mesh says what stays in the parent log as it loads.
		await (await startSession()).fire("session_shutdown");
		const kept = keptView(
			branchOf([
				{ type: "custom", customType: GLANCE, data: { message: handed } },
				{
					type: "custom_message",
					customType: GLANCES,
					details: { messages: [], glanced: [handed.id] },
				},
				{ type: "message", message: { role: "user", content: "carry on" } },
				{ type: "compaction", firstKeptEntryId: "e2" },
				{ type: "custom", customType: GLANCE, data: { message: waiting } },
			]),
		);

		const { sent, fire } = await startSession({}, {}, [
			...(kept?.entries ?? []),
		]);
		await endTurn(fire);

		expect(kept?.dropped, "the view leaves entries out").toBeGreaterThan(0);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.message.content).toContain("arrived since");
		expect(sent[0]?.message.content).not.toContain("handed weeks ago");
	});

	it("is recorded again after a compaction while it waits, and a start on what is kept of that log hands it over once", async () => {
		const first = await startSession({}, judging(notYours));
		const waiting = fromElsewhere({ text: "merging core.nix#330 now" });
		await vi.waitFor(() =>
			expect(arrivals(first.entries, waiting)).toHaveLength(1),
		);

		await first.fire("session_compact", ...COMPACTED);
		const recorded = arrivals(first.entries, waiting).map((entry) => ({
			type: "custom",
			customType: GLANCE,
			data: entry.data,
		}));
		await first.fire("session_shutdown");
		// The log as it stands: the arrival from before the first kept
		// entry, the compaction, and what was recorded after it.
		const kept = keptView(
			branchOf([
				...recorded.slice(0, 1),
				{ type: "message", message: { role: "user", content: "carry on" } },
				{ type: "compaction", firstKeptEntryId: "e1" },
				...recorded.slice(1),
			]),
		);
		const { sent, fire } = await startSession({}, {}, [
			...(kept?.entries ?? []),
		]);
		await endTurn(fire);

		expect(recorded, "its arrival, and that again").toHaveLength(2);
		expect(first.sent, "nothing was handed over before").toEqual([]);
		expect(kept?.dropped, "the view leaves the first arrival out").toBe(1);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.message.details).toMatchObject({ glanced: [waiting.id] });
	});

	it("is recorded once more by no compaction after it was handed over", async () => {
		const { entries, fire, sent } = await startSession({}, judging(notYours));
		const glanced = fromElsewhere({ text: "merging core.nix#330 now" });
		await vi.waitFor(() => expect(arrivals(entries, glanced)).toHaveLength(1));
		await endTurn(fire);
		expect(sent).toHaveLength(1);

		await fire("session_compact", ...COMPACTED);

		expect(arrivals(entries, glanced)).toHaveLength(1);
	});

	it("is handed over once, however often its arrival was recorded", async () => {
		const waiting = fromElsewhere({ text: "recorded twice" });
		folderTransport(join(fixture.paths.mesh, "messages")).markRead(
			"7M6JKG",
			waiting.id,
		);
		const arrived = {
			type: "custom",
			customType: GLANCE,
			data: { message: waiting },
		};

		const { sent, fire } = await startSession({}, {}, [arrived, arrived]);
		await endTurn(fire);

		expect(sent).toHaveLength(1);
		expect(sent[0]?.message.content.split("recorded twice")).toHaveLength(2);
		expect(sent[0]?.message.details).toMatchObject({ glanced: [waiting.id] });
	});
});
