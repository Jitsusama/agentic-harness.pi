/**
 * A start on a session carried from this machine, with nothing come
 * back, is no peer: it is turned away (carried-away-workflow), and a
 * peer made for it would catch up on what the session's copy on
 * another machine is owed, and answer it with a turn on the old log.
 */

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OPEN_HERE_ENV } from "../../../lib/internal/carry/went.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { letIn, turnAway } from "../../../lib/internal/session/turned-away.ts";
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

afterEach(() => {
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
	// sessions away passes it by: one opened here before its carry stays
	// a peer until its close lands, and the carry holds it meanwhile.
	it("stays a peer through a reload, though its carry has since left a done file", async () => {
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

	it("is a peer where the person's variable opens its log here all the same", async () => {
		await startSession({ ...carriedFromHere(), [OPEN_HERE_ENV]: session });

		await vi.waitFor(() => expect(ownPresence()).toBeDefined());
	});
});
