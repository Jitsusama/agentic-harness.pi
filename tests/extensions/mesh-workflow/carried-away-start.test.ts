/**
 * A start on a session carried from this machine, with nothing come
 * back, is no peer: it is turned away (carried-away-workflow), and a
 * peer made for it would catch up on what the session's copy on
 * another machine is owed, and answer it with a turn on the old log.
 */

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type CarryHold,
	holdForCarry,
} from "../../../lib/internal/carry/under-way.ts";
import { OPEN_HERE_ENV } from "../../../lib/internal/carry/went.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import {
	letIn,
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import {
	fixture,
	fromElsewhere,
	ownPresence,
	session,
	startSession,
} from "./support/mesh.ts";

const QUEST = "QEST-20261107-CARRY4";

/** Every presence on the test's mesh. */
const present = () =>
	createPresences(join(fixture.paths.mesh, "presence")).all();

/** The environment of a pi on a machine no node has named. */
const here = (): NodeJS.ProcessEnv => ({
	XDG_RUNTIME_DIR: join(fixture.root, "no-node"),
});

/**
 * The environment of a pi on a machine the session was carried from an
 * hour ago, by the done file its carry left in a quest's scratch.
 */
function carriedFromHere(): NodeJS.ProcessEnv {
	const env = here();
	const workspaces = join(fixture.root, "workspaces");
	vi.stubEnv("PI_QUEST_WORKSPACES", workspaces);
	const done = join(
		workspaces,
		QUEST,
		"handover",
		thisMachine(env),
		`${session}.done.json`,
	);
	mkdirSync(join(done, ".."), { recursive: true });
	writeFileSync(
		done,
		JSON.stringify({ session, quest: QUEST, cwd: "~", trees: [] }),
	);
	const left = Date.now() / 1000 - 3600;
	utimesSync(done, left, left);
	return env;
}

/** Holds a test took, let go after it. */
const held: CarryHold[] = [];

afterEach(() => {
	for (const hold of held.splice(0)) hold.release();
	letIn(session);
	vi.unstubAllEnvs();
});

describe("a start on a session carried from this machine", () => {
	it("is no peer once its start was turned away, and hears nothing", async () => {
		turnAway(session, "It runs on penelope.");

		const { sent } = await startSession();
		fromElsewhere({ text: "for everyone" });

		// A real pause: the test is that it hears nothing in it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sent).toEqual([]);
		expect(present()).toEqual([]);
	});

	// Extensions start in no order this one may lean on, so it reads
	// what the carry left rather than wait to be told.
	it("is no peer by what its carry left here, before anything turned it away", async () => {
		const { sent } = await startSession(carriedFromHere());
		fromElsewhere({ text: "for everyone" });

		// A real pause: the test is that it hears nothing in it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sent).toEqual([]);
		expect(present()).toEqual([]);
	});

	// A reload is of a session this pi holds, and the start that turns
	// sessions away passes it by: one a carry from outside it left a done
	// file for (pi-carry, of a session taken as resting) marked nothing in
	// this process, so it stays a peer.
	it("stays a peer through a reload, though a carry from outside it has since left a done file", async () => {
		const { sent, reload } = await startSession(here());
		await vi.waitFor(() => expect(ownPresence()).toBeDefined());
		carriedFromHere();

		await reload();
		fromElsewhere({ text: "for everyone" });

		await vi.waitFor(() =>
			expect(sent.map((one) => one.message.content).join("\n")).toContain(
				"for everyone",
			),
		);
	});

	it("is still no peer through a reload, once its start was turned away", async () => {
		turnAway(session, "It runs on penelope.");
		const { sent, reload } = await startSession();

		await reload();
		fromElsewhere({ text: "for everyone" });

		// A real pause: the test is that it hears nothing in it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sent).toEqual([]);
		expect(present()).toEqual([]);
	});

	// Its own carry marks it as it carries (carrying.ts), and holds a
	// reload off until its hold lapses.
	it("is no peer through a reload once its own carry has carried, its close not landed", async () => {
		const { sent, reload } = await startSession(here());
		await vi.waitFor(() => expect(ownPresence()).toBeDefined());
		turnAway(session, "It was carried to penelope.", "open");

		await reload();
		const after = sent.length;
		fromElsewhere({ text: "for everyone" });

		// A real pause: the test is that it hears nothing in it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sent.slice(after)).toEqual([]);
	});

	// A host's conversation closed part-way through its carry and opened
	// again is the session being carried, as it was a peer before: were
	// it none, a carry that then failed would leave it open and unheard.
	it("is a peer still where its own carry is under way yet", async () => {
		turnAway(session, "It is being carried to penelope.", {
			while: () => true,
		});

		await startSession(here());

		await vi.waitFor(() => expect(ownPresence()).toBeDefined());
	});

	// A host frees a conversation's marks as it closes, so one closed
	// part-way through its carry comes back unmarked.
	it("is marked anew as being carried where a carry holds it as it starts", async () => {
		held.push(holdForCarry(session, "penelope"));

		await startSession(here());

		await vi.waitFor(() => expect(ownPresence()).toBeDefined());
		expect(turnedAway(session)).toMatch(/is being carried to penelope/);
	});

	it("is a peer where the person's variable opens its log here all the same", async () => {
		await startSession({ ...carriedFromHere(), [OPEN_HERE_ENV]: session });

		await vi.waitFor(() => expect(ownPresence()).toBeDefined());
	});
});
