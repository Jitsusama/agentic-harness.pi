/**
 * A Pause left for a session that isn't running, as the launcher leaves
 * one on a parked row: a pause wakes nothing, so it waits in the steer
 * inbox, and a session first takes its inbox three seconds after it
 * starts. What the start catches up on meanwhile must not start a run
 * on a session its person paused, so a start reads what waits in the
 * inbox, without taking it, before it hands anything over.
 */

import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NOTED } from "../../../extensions/mesh-workflow/delivery.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { homeOf } from "../../../lib/mesh/group.ts";
import { ENVELOPE, type Message } from "../../../lib/mesh/message.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { writeAtomically } from "../../../lib/mesh/transport.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

/** A question put to the session's home ten minutes before now. */
function asked(text = "are you still on the lock?"): Message {
	const stamp = Date.now() - 10 * 60 * 1000;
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

/** Steers left in the session's inbox before it starts, in this order. */
function left(...steers: Record<string, string>[]): void {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const inbox = inboxOf(steer, sessionAddress(session));
	mkdirSync(inbox, { recursive: true });
	const from = Date.now() - 60 * 1000;
	steers.forEach((body, at) => {
		const name = join(inbox, `${from + at}-0a1${at}.json`);
		const said = { at: new Date(from + at).toISOString(), ...body };
		writeFileSync(`${name}.tmp`, JSON.stringify(said));
		renameSync(`${name}.tmp`, name);
	});
}

/** The session started, idle, and what the mesh handed it since. */
async function started() {
	const { sent } = await startSession({}, { isIdle: () => true });
	return () =>
		sent
			.filter(({ message }) => message.customType === NOTED)
			.map(({ message, options }) => [String(message.content), options]);
}

/** The question handed over, with whether it asked a turn. */
const question = (turn: boolean) => [
	[
		expect.stringContaining("are you still on the lock?"),
		{ triggerTurn: turn },
	],
];

describe("what a start catches up on, while steers wait in its inbox", () => {
	it("starts no run where the person's Pause waits there", async () => {
		left({ act: "pause", from: "joel" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
	});

	it("starts no run where a cell's words came after the person's Pause", async () => {
		left({ act: "pause", from: "joel" }, { text: "carry on", from: "WCJQSG" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
	});

	it("starts no run where a cell's hold waits there", async () => {
		left({ act: "pause", from: "WCJQSG" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(false)));
	});

	it("asks its turn where the person's Resume came after their Pause", async () => {
		left({ act: "pause", from: "joel" }, { act: "resume", from: "joel" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(true)));
	});

	it("asks its turn where another's words came after a cell's hold", async () => {
		left({ act: "pause", from: "WCJQSG" }, { text: "go on", from: "85PKB2" });
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(true)));
	});

	it("asks its turn where nothing waits there", async () => {
		left();
		asked();

		const handed = await started();

		await vi.waitFor(() => expect(handed()).toEqual(question(true)));
	});
});
