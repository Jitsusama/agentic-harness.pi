/**
 * A carry a machine's node chose leaves a conversation the person has a
 * window open on where it is: the session refuses it, saying so, and
 * carries once no window views it. A carry the session asked of itself,
 * or an orchestrator ordered, is held by no window.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { orderedHolds } from "../../../extensions/mesh-workflow/peer/ordered-holds.ts";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { createBoard } from "../../../lib/mesh/lease.ts";

const SESSION = "01a19111-viewed";

const ROOM = "room-a";

/** What the hold says, as its node reads it in the refusal. */
const VIEWED =
	"a window is open on it, and a carry its node chose leaves a conversation the person has open where it is";

/** An idle session with nothing typed, no messages waiting and no jobs. */
const ctx = {
	hasUI: false,
	isIdle: () => true,
	hasPendingMessages: () => false,
	sessionManager: { getSessionId: () => SESSION },
} as unknown as ExtensionContext;

/** Who the steer claims carries it, and what its host says of windows. */
interface Asked {
	readonly by: string;
	readonly itself?: true;
	readonly viewed: boolean | undefined;
}

/** What holds an idle session from a carry `asked` so, after its run. */
function holds(asked: Asked): Promise<string | undefined> {
	return orderedHolds(
		{
			ctx,
			events: undefined,
			prompts: 0,
			board: createBoard(mkdtempSync(join(tmpdir(), "ordered-viewed-"))),
			session: SESSION,
			going: {
				to: ROOM,
				by: asked.by,
				...(asked.itself ? { itself: true as const } : {}),
			},
			viewed: () => asked.viewed,
		},
		true,
	);
}

describe("a carry a machine's node chose", () => {
	it("is held while a window views the conversation, saying so", async () => {
		const said = await holds({ by: "node@home", viewed: true });

		expect(said).toBe(VIEWED);
	});

	it("goes where no window views it", async () => {
		const said = await holds({ by: "node@home", viewed: false });

		expect(said).toBeUndefined();
	});

	it("goes where its host can't say whether a window views it", async () => {
		const said = await holds({ by: "node@home", viewed: undefined });

		expect(said).toBeUndefined();
	});

	it("goes where asking its host throws", async () => {
		const said = await orderedHolds(
			{
				ctx,
				events: undefined,
				prompts: 0,
				board: createBoard(mkdtempSync(join(tmpdir(), "ordered-viewed-"))),
				session: SESSION,
				going: { to: ROOM, by: "node@home" },
				viewed: () => {
					throw new Error("the host is gone");
				},
			},
			true,
		);

		expect(said).toBeUndefined();
	});

	it("asks of the session being carried", async () => {
		const seen: string[] = [];

		await orderedHolds(
			{
				ctx,
				events: undefined,
				prompts: 0,
				board: createBoard(mkdtempSync(join(tmpdir(), "ordered-viewed-"))),
				session: SESSION,
				going: { to: ROOM, by: "node@home" },
				viewed: (session) => {
					seen.push(session);
					return true;
				},
			},
			true,
		);

		expect(seen).toEqual([SESSION]);
	});
});

describe("a node's carry, asking the host this process runs in", () => {
	let unhosted: () => void = () => undefined;

	afterEach(() => {
		unhosted();
		unhosted = () => undefined;
	});

	/** What holds the session from a node's carry, the host asked as it stands. */
	const asHosted = () =>
		orderedHolds(
			{
				ctx,
				events: undefined,
				prompts: 0,
				board: createBoard(mkdtempSync(join(tmpdir(), "ordered-viewed-"))),
				session: SESSION,
				going: { to: ROOM, by: "node@home" },
			},
			true,
		);

	/** A host whose only word is which conversations a window views. */
	const hostSaying = (viewed?: (session: string) => boolean) =>
		installHost({
			owner: { pid: process.pid, startedAt: Date.now() },
			...(viewed ? { viewed } : {}),
		} as unknown as Host);

	it("goes on plain pi, where there is no host to ask", async () => {
		expect(await asHosted()).toBeUndefined();
	});

	it("goes where its host says nothing of windows", async () => {
		unhosted = hostSaying();

		expect(await asHosted()).toBeUndefined();
	});

	it("is held where its host says a window views this conversation", async () => {
		unhosted = hostSaying((session) => session === SESSION);

		expect(await asHosted()).toBe(VIEWED);
	});

	it("goes where its host's windows view another conversation alone", async () => {
		unhosted = hostSaying((session) => session !== SESSION);

		expect(await asHosted()).toBeUndefined();
	});
});

describe("a carry no node chose", () => {
	it("is held by no window where the session asked it of itself", async () => {
		const said = await holds({ by: "ABC1234", itself: true, viewed: true });

		expect(said).toBeUndefined();
	});

	it("is held by no window where an orchestrator ordered it", async () => {
		const said = await holds({ by: "ORCH123", viewed: true });

		expect(said).toBeUndefined();
	});

	it("is held by no window where it names a node and lay in its own inbox", async () => {
		const said = await holds({ by: "node@home", itself: true, viewed: true });

		expect(said).toBeUndefined();
	});

	it("is held by no window where nothing says who carries it", async () => {
		const said = await orderedHolds(
			{
				ctx,
				events: undefined,
				prompts: 0,
				board: createBoard(mkdtempSync(join(tmpdir(), "ordered-viewed-"))),
				session: SESSION,
				viewed: () => true,
			},
			true,
		);

		expect(said).toBeUndefined();
	});
});
