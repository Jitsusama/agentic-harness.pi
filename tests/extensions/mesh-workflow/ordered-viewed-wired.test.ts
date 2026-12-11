/**
 * A carry a machine's node chose, through a whole session: who the
 * steer claims carries it reaches what holds the carry only through
 * the look the session's state hands its ordering (peer/state.ts), and
 * the window only through the host installed in the process. With
 * either dropped there, every part still passes on its own.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { refusedFileOf } from "../../../lib/internal/carry/ordered.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import { letIn } from "../../../lib/internal/session/turned-away.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { until } from "../../support/until.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

const QUEST = "QEST-20261211-V1EWED";

/** How often the session looks at its inboxes again, here. */
const LOOK_MS = 200;

const loaded = () => join(sessionRegistryDir(), `${session}.json`);

/** The folder a carry of the session from here leaves its word in. */
const handover = () =>
	join(questWorkspacesRoot(), QUEST, "handover", thisMachine());

/** Why the session refused its carry, once it has; nothing before. */
function refusedFor(): string | undefined {
	const file = refusedFileOf(handover(), session);
	if (!existsSync(file)) return undefined;
	return JSON.parse(readFileSync(file, "utf8")).why;
}

let unhosted: () => void = () => undefined;

afterEach(() => {
	unhosted();
	unhosted = () => undefined;
	closeLanded(session);
	letIn(session);
	rmSync(loaded(), { force: true });
	rmSync(join(questWorkspacesRoot(), QUEST), { recursive: true, force: true });
});

/**
 * The session started idle with a quest loaded, then a host whose one
 * word is that a window views this conversation, and what steers a
 * carry into its inbox as `by` would.
 */
async function viewedAndSeated() {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		loaded(),
		JSON.stringify({
			sessionId: session,
			instanceId: "i-1",
			cwd: fixture.root,
			quest: QUEST,
			openedAt: "2026-12-11T07:00:00.000Z",
		}),
	);
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const told: string[] = [];
	// Every other call a screen takes is answered with nothing.
	const ui = new Proxy(
		{},
		{
			get: (_, key) =>
				key === "notify" ? (text: string) => told.push(text) : () => undefined,
		},
	);
	await startSession(
		{},
		{
			hasUI: true,
			ui,
			isIdle: () => true,
			hasPendingMessages: () => false,
			abort: () => undefined,
			shutdown: () => {},
		},
		undefined,
		undefined,
		undefined,
		undefined,
		LOOK_MS,
	);
	// Installed once the session stands, as it reads its host at each
	// look: one there as it starts would be asked for its sessions too.
	unhosted = installHost({
		owner: { pid: process.pid, startedAt: Date.now() },
		// Of this conversation alone, so the id its state hands is held.
		viewed: (id: string) => id === session,
	} as unknown as Host);
	const inbox = inboxOf(steer, "7M6JKG");
	mkdirSync(inbox, { recursive: true });
	const steered = (by: string) => {
		const name = join(inbox, `${Date.now()}-0a1b.json`);
		writeFileSync(
			`${name}.tmp`,
			JSON.stringify({
				act: "ordered-carry",
				to: "penelope",
				why: "this machine has stalled",
				by,
				from: by,
			}),
		);
		renameSync(`${name}.tmp`, name);
	};
	return { told, steered };
}

// Given 30 s, so one that hangs says so soon: a session first looks at
// its inbox three seconds after it starts, as it does for a person.
describe("an ordered carry of a session a window views", () => {
	it("is refused for the window where this machine's node chose it", async () => {
		const one = await viewedAndSeated();

		one.steered(`node@${thisMachine()}`);

		await until(
			"its carry to be refused",
			() => refusedFor() !== undefined,
			10_000,
		);
		expect(refusedFor()).toContain(
			"a window is open on it, and a carry its node chose leaves a conversation the person has open where it is",
		);
	}, 30_000);

	it("is held by no window where an orchestrator ordered it", async () => {
		const one = await viewedAndSeated();

		one.steered("Z9Y8X7");

		// Its screen is told of a refusal before the refusal is written,
		// so the file is waited for, and both are read.
		await until(
			"its carry to go or its refusal to be written",
			() =>
				one.told.some((text) => text.includes("Carried to")) ||
				refusedFor() !== undefined,
			10_000,
		);
		expect(refusedFor() ?? "").not.toContain("a window is open on it");
		expect(one.told.join("\n")).not.toContain("a window is open on it");
	}, 30_000);
});
