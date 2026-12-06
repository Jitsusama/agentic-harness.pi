/**
 * A session that starts paused with no read marker: it parked paused
 * for longer than the mesh keeps a marker, and since no message wakes a
 * peer that parked paused, what was put to it meanwhile is read only by
 * the catch-up of the start that follows. So that catch-up reaches back
 * as far as the mesh keeps a message, where a session new to the mesh
 * reaches back an hour.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NOTED } from "../../../extensions/mesh-workflow/delivery.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { homeOf } from "../../../lib/mesh/group.ts";
import { ENVELOPE, type Message } from "../../../lib/mesh/message.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { writeAtomically } from "../../../lib/mesh/transport.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

/** A day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** A question put to the session's home `ago` milliseconds before now. */
function askedAgo(ago: number, text = "are you still on the lock?"): Message {
	const stamp = Date.now() - ago;
	const pid = process.pid + 1;
	const message: Message = {
		v: ENVELOPE,
		id: `${stamp}-85PKB2-${pid}-0a1b2c3d`,
		at: new Date(stamp).toISOString(),
		from: "85PKB2",
		to: [homeOf(sessionAddress(session))],
		intent: "question",
		text,
		pid,
	};
	writeAtomically(
		join(fixture.paths.mesh, "messages"),
		`${message.id}.json`,
		JSON.stringify(message),
	);
	return message;
}

/** The session's presence as it stood before this start, paused. */
function leftPaused(): void {
	createPresences(join(fixture.paths.mesh, "presence")).publish({
		session,
		addresses: [sessionAddress(session)],
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		state: "paused",
		at: new Date().toISOString(),
	});
}

/** What the mesh handed the session, each with whether it asked a turn. */
const handed = (sent: Awaited<ReturnType<typeof startSession>>["sent"]) =>
	sent
		.filter(({ message }) => message.customType === NOTED)
		.map(({ message, options }) => [String(message.content), options]);

describe("a session that starts with no read marker", () => {
	it("reads what was put to it days ago where it starts paused, with no turn", async () => {
		leftPaused();
		askedAgo(3 * DAY_MS);

		const { sent } = await startSession();

		await vi.waitFor(() =>
			expect(handed(sent)).toEqual([
				[
					expect.stringContaining("are you still on the lock?"),
					{ triggerTurn: false },
				],
			]),
		);
	});

	it("reads back an hour where it is new to the mesh, and no further", async () => {
		askedAgo(3 * DAY_MS);
		askedAgo(10 * 60 * 1000, "did the gate pass?");

		const { sent } = await startSession();

		await vi.waitFor(() => expect(handed(sent)).toHaveLength(1));
		expect(handed(sent)[0]?.[0]).toContain("did the gate pass?");
		expect(handed(sent)[0]?.[0]).not.toContain("are you still on the lock?");
	});
});
