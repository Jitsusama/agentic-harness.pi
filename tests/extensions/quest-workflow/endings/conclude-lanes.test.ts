/**
 * A quest's conclude, of the lanes its session sprouted: asked of a
 * node stood in for by a socket in the case's folder.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { sproutedLanesAtEnd } from "../../../../extensions/quest-workflow/verbs/lanes.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../../lib/mesh/worker-socket.ts";
import { fakePi } from "../../../support/fake-pi.ts";

let root: string;
let saved: Record<string, string | undefined>;
const servers: Server[] = [];

function fakeCtx(cwd: string) {
	return {
		cwd,
		sessionManager: { getSessionId: () => "sess-1" },
	} as unknown as Parameters<typeof handle>[2];
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "conclude-lanes-"));
	saved = {
		XDG_CACHE_HOME: process.env.XDG_CACHE_HOME,
		XDG_STATE_HOME: process.env.XDG_STATE_HOME,
		[WORKER_SOCKET_VARIABLE]: process.env[WORKER_SOCKET_VARIABLE],
	};
	process.env.XDG_CACHE_HOME = join(root, "cache");
	process.env.XDG_STATE_HOME = join(root, "state");
	delete process.env[WORKER_SOCKET_VARIABLE];
});

afterEach(async () => {
	for (const [name, value] of Object.entries(saved)) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	await Promise.all(
		servers
			.splice(0)
			.map((server) => new Promise((done) => server.close(done))),
	);
	rmSync(root, { recursive: true, force: true });
});

/** A node's worker socket in the case's folder, answering each line it reads. */
async function worker(answer: (asked: unknown) => unknown) {
	const socket = join(root, "worker.sock");
	const asked: unknown[] = [];
	const server = createServer((client) => {
		client.setEncoding("utf8");
		client.on("data", (line: string) => {
			const request: unknown = JSON.parse(line.trim());
			asked.push(request);
			const said = answer(request);
			if (said !== undefined) client.write(`${JSON.stringify(said)}\n`);
		});
	});
	servers.push(server);
	await new Promise<void>((listening) => server.listen(socket, listening));
	return { socket, asked };
}

const sprouted = (lanes: readonly unknown[]) => ({
	Ok: { SproutedOwn: { lanes } },
});

async function loadedQuest() {
	const state = createQuestState({ questsRoot: join(root, "quests") });
	const created = await handle(state, fakePi(), fakeCtx(root), {
		action: "create",
		title: "Lanes At An End",
	});
	if (!created.ok) throw new Error(created.guidance);
	const conclude = () =>
		handle(state, fakePi(), fakeCtx(root), {
			action: "conclude",
			id: state.questId ?? "",
		});
	return { state, conclude };
}

describe("concluding a quest on a room", () => {
	it("asks its node which lanes its session sprouted, and names in its answer one it could not tell of", async () => {
		const { socket, asked } = await worker(() =>
			sprouted([{ machine: "room-two", held: "bbbb2222", address: "LANE02" }]),
		);
		process.env[WORKER_SOCKET_VARIABLE] = socket;
		const { conclude } = await loadedQuest();

		const result = await conclude();

		expect(result).toMatchObject({ ok: true });
		expect(asked).toEqual([{ SproutedOwn: {} }]);
		expect(result.ok ? result.message : "").toContain("LANE02");
	});

	it("says once that none was ended where its node knows no such ask, and concludes all the same", async () => {
		const { socket, asked } = await worker(() => ({
			Err: "not a request: unknown variant",
		}));
		process.env[WORKER_SOCKET_VARIABLE] = socket;
		const { state, conclude } = await loadedQuest();

		const result = await conclude();

		expect(result).toMatchObject({ ok: true });
		expect(state.questStatus).toBe("concluded");
		expect(asked).toEqual([{ SproutedOwn: {} }]);
		expect(result.ok ? result.message : "").toContain(
			"so none was ended; nothing is owed for that here",
		);
	});

	it("asks nothing, and says nothing of lanes, where the machine names no worker socket", async () => {
		const { conclude } = await loadedQuest();

		const result = await conclude();

		expect(result).toMatchObject({ ok: true });
		expect(result.ok ? result.message : "").not.toContain("sprouted");
	});
});

describe("a session's lanes at its quest's end", () => {
	it("leaves a lane whose cell is seen here with no quest loaded, and names it", async () => {
		const lane = { machine: "room-one", held: "aaaa1111", address: "LANE01" };
		const { socket, asked } = await worker(() => sprouted([lane]));

		const said = await sproutedLanesAtEnd(join(root, "quests"), {
			env: { [WORKER_SOCKET_VARIABLE]: socket },
			present: () => [{ addresses: ["LANE01"] }],
		});

		expect(asked).toEqual([{ SproutedOwn: {} }]);
		expect(said).toContain("LANE01");
		expect(said).not.toContain("Ended");
	});

	it("reads a lane's quest among this machine's quests: ended where it is concluded, left where it is open", async () => {
		const done = await loadedQuest();
		await done.conclude();
		const open = await loadedQuest();
		const over = { machine: "room-one", held: "aaaa1111", address: "LANE01" };
		const busy = { machine: "room-one", held: "bbbb2222", address: "LANE02" };
		const { socket, asked } = await worker((request) =>
			JSON.stringify(request) === JSON.stringify({ SproutedOwn: {} })
				? sprouted([over, busy])
				: {
						Ok: {
							Ended: {
								machine: "room-one",
								held: "aaaa1111",
								ending: "gently",
							},
						},
					},
		);

		const said = await sproutedLanesAtEnd(join(root, "quests"), {
			env: { [WORKER_SOCKET_VARIABLE]: socket },
			present: () => [
				{ addresses: ["LANE01"], quest: done.state.questId ?? "" },
				{ addresses: ["LANE02"], quest: open.state.questId ?? "" },
			],
		});

		expect(asked).toEqual([
			{ SproutedOwn: {} },
			{ EndStarted: { held: "aaaa1111" } },
		]);
		expect(said).toContain(open.state.questId ?? "no quest");
	});

	it("asks no end once the call that concludes was stopped", async () => {
		const lane = { machine: "room-one", held: "aaaa1111", address: "LANE01" };
		const done = await loadedQuest();
		await done.conclude();
		const { socket, asked } = await worker(() => sprouted([lane]));
		const stopped = new AbortController();
		stopped.abort();

		const said = await sproutedLanesAtEnd(join(root, "quests"), {
			env: { [WORKER_SOCKET_VARIABLE]: socket },
			present: () => [
				{ addresses: ["LANE01"], quest: done.state.questId ?? "" },
			],
			signal: stopped.signal,
		});

		expect(asked).toEqual([{ SproutedOwn: {} }]);
		expect(said).toContain("LANE01");
	});

	it("leaves a lane whose quest is not among this machine's quests", async () => {
		const lane = { machine: "room-one", held: "aaaa1111", address: "LANE01" };
		const { socket, asked } = await worker(() => sprouted([lane]));

		const said = await sproutedLanesAtEnd(join(root, "quests"), {
			env: { [WORKER_SOCKET_VARIABLE]: socket },
			present: () => [{ addresses: ["LANE01"], quest: "QEST-20260101-ABSENT" }],
		});

		expect(asked).toEqual([{ SproutedOwn: {} }]);
		expect(said).toContain("Left, of the lanes this session sprouted");
		expect(said).toContain("can't be read here");
	});
});
