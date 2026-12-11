/**
 * A session that starts on a quest on a cloud room asks the room's node
 * to share it: which quests are asked for, what the session's log keeps
 * so a later start asks nothing, what is said where the node refuses,
 * and that a start reaches it by itself.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BudgetKeeper } from "../../../../extensions/quest-workflow/budget.ts";
import { SESSION_KEY } from "../../../../extensions/quest-workflow/lifecycle.ts";
import { stopHeartbeat } from "../../../../extensions/quest-workflow/session-registry.ts";
import {
	heardShared,
	SHARE_HEARD,
	shareAtStart,
} from "../../../../extensions/quest-workflow/sessions/shared-at-start.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { followSessionLife } from "../../../../extensions/quest-workflow/wiring/session.ts";
import type { Exec, ExecResult } from "../../../../lib/core/exec/index.ts";
import {
	type Host,
	installHost,
	releaseSession,
	withSession,
} from "../../../../lib/core/session/index.ts";
import { thisMachine } from "../../../../lib/internal/machine/machine.ts";
import { tickedOwnerNow } from "../../../../lib/internal/process-ticks.ts";
import { type FakePi, fakePi } from "../../../support/fake-pi.ts";
import { until } from "../../../support/until.ts";
import { succeeded } from "../_helpers.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" };
/** The room the cases' session is on, and one it could be carried to. */
const HERE = "room-a";
const THERE = "room-b";
const SESSION = "a";
/** Another conversation of the host's, which makes the quests. */
const MAKER = "b";

let root: string;
let uninstall: (() => void) | undefined;
let stderrWrites: ReturnType<typeof vi.spyOn>;
const path = process.env.PATH ?? "";

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "shared-at-start-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	stderrWrites = vi
		.spyOn(process.stderr, "write")
		.mockImplementation(() => true);
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("test process has no identity");
	const host: Host = {
		kind: "pi-durable",
		key: "shared-at-start-host",
		owner,
		holds: (id) => (id === SESSION ? "idle" : undefined),
		env: () => {
			throw new Error("no environment needed");
		},
		hints: () => ({}),
		close: () => undefined,
		stamp: vi.fn(),
	};
	uninstall = installHost(host);
});

afterEach(() => {
	withSession(SESSION, stopHeartbeat);
	releaseSession(SESSION);
	releaseSession(MAKER);
	uninstall?.();
	process.env.PATH = path;
	process.env.PI_QUEST_SHARE = "off";
	delete process.env.MYCELIUM_WORKER_SOCKET;
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

const questsRoot = () => join(root, "quests");

/** What the host's log was told, whole. */
const stderrSaid = () =>
	stderrWrites.mock.calls.map((call: unknown[]) => String(call[0])).join("");

/** A quest under another in the test's store, shared by no create. */
async function made(): Promise<{ above: string; id: string }> {
	const unrecorded = {
		cwd: root,
		sessionManager: {
			getSessionId: () => undefined,
			isPersisted: () => false,
			getEntries: () => [],
		},
	} as unknown as Parameters<typeof handle>[2];
	const create = async (params: Record<string, unknown>): Promise<string> => {
		const state = createQuestState({ questsRoot: questsRoot() });
		succeeded(
			await withSession(MAKER, () =>
				handle(state, fakePi(), unrecorded, {
					action: "create",
					...params,
				} as Parameters<typeof handle>[3]),
			),
		);
		if (!state.questId) throw new Error("no quest was made");
		return state.questId;
	};
	const above = await create({ title: "The quest above" });
	const id = await create({
		kind: "subquest",
		title: "Begun on a room",
		parent: above,
	});
	return { above, id };
}

/** The line a share prints when the node took it. */
function shared(quest: string): ExecResult {
	return {
		code: 0,
		stdout: `${JSON.stringify({ Ok: { Shared: { quest, said: `${quest} is shared here` } } })}\n`,
		stderr: "",
	};
}

/** Stands in for mycelium: answers by quest, and keeps what was asked. */
function node(answer: (quest: string) => ExecResult | Error): {
	asked: string[];
	asking: Exec;
} {
	const asked: string[] = [];
	const asking: Exec = async (_command, args) => {
		asked.push(args.join(" "));
		const said = answer(args[1] ?? "");
		if (said instanceof Error) throw said;
		return said;
	};
	return { asked, asking };
}

/** A session's log that keeps what is written to it. */
function logOf(session: string, entries: unknown[] = []) {
	return {
		session,
		entries,
		write: (customType: string, data: unknown) => {
			entries.push({ type: "custom", customType, data });
		},
	};
}

const heard = (session: string, quest: string, room = HERE) => ({
	type: "custom",
	customType: SHARE_HEARD,
	data: { session, quest, room },
});

describe("what a session's log says of its quest's share", () => {
	const QUEST = "QEST-20260103-CCCCCC";

	it("says heard where this session wrote that it heard this quest shared", () => {
		expect(
			heardShared([heard("a", QUEST)], "a", QUEST, HERE),
			"its own word",
		).toBe(true);
	});

	it("says nothing heard in an empty log", () => {
		expect(heardShared([], "a", QUEST, HERE), "an empty log").toBe(false);
	});

	// A fork carries its parent's log and is another session.
	it("takes no other session's word, nor a word of another quest", () => {
		expect(
			heardShared([heard("b", QUEST)], "a", QUEST, HERE),
			"another session's word",
		).toBe(false);
		expect(
			heardShared([heard("a", "QEST-20260101-AAAAAA")], "a", QUEST, HERE),
			"a word of another quest",
		).toBe(false);
	});

	it("reads an entry out of shape as nothing heard", () => {
		const bent = [
			{ type: "custom", customType: SHARE_HEARD, data: "shared" },
			{ type: "custom", customType: SHARE_HEARD },
			{
				type: "message",
				customType: SHARE_HEARD,
				data: heard("a", QUEST).data,
			},
			null,
		];
		expect(heardShared(bent, "a", QUEST, HERE), "entries out of shape").toBe(
			false,
		);
	});

	// A session carried to another room keeps its id and its log, and
	// that room's node has been asked nothing.
	it("takes no word heard on another room, nor one that names no room", () => {
		expect(
			heardShared([heard("a", QUEST, THERE)], "a", QUEST, HERE),
			"a word heard on another room",
		).toBe(false);
		const roomless = {
			type: "custom",
			customType: SHARE_HEARD,
			data: { session: "a", quest: QUEST },
		};
		expect(
			heardShared([roomless], "a", QUEST, HERE),
			"a word that names no room",
		).toBe(false);
	});

	it("takes no session without an id as having heard", () => {
		expect(
			heardShared([heard("", QUEST)], "", QUEST, HERE),
			"a session with no id",
		).toBe(false);
	});
});

describe("a quest a session starts on, on a cloud room", () => {
	it("is asked for after the quests above it, and the log keeps that it was heard shared", async () => {
		const { above, id } = await made();
		const { asked, asking } = node(shared);
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([`share ${above}`, `share ${id}`]);
		expect(log.entries).toEqual([heard("a", id)]);
		expect(stderrSaid(), "a share heard is no line in the host's log").toBe("");
	});

	it("is asked for by no later start of the session that heard it shared", async () => {
		const { id } = await made();
		const { asked, asking } = node(shared);
		const log = logOf("a");
		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});
		asked.length = 0;

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([]);
		expect(log.entries).toEqual([heard("a", id)]);
	});

	it("is asked for by a fork, which carries its parent's word and is another session", async () => {
		const { above, id } = await made();
		const { asked, asking } = node(shared);
		const log = logOf("fork", [heard("a", id)]);

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([`share ${above}`, `share ${id}`]);
		expect(log.entries).toEqual([heard("a", id), heard("fork", id)]);
	});

	// A room laid before its node took a seat's ask answers so at every
	// start until it is laid again, and a line each time would say nothing.
	it("is asked for again at the next start where the room's mycelium is from before a session could ask, with nothing said", async () => {
		const { above, id } = await made();
		const { asked, asking } = node(() => ({
			code: 1,
			stdout: "",
			stderr:
				"the node here was started before it took a seat's share of a quest through its worker socket, so nothing is shared",
		}));
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});
		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([`share ${above}`, `share ${above}`]);
		expect(log.entries).toEqual([]);
		expect(stderrSaid()).toBe("");
	});

	it("says a refusal in the host's log, in marks, and keeps nothing", async () => {
		const { id } = await made();
		const { asking } = node((quest) =>
			quest === id
				? { code: 1, stdout: "", stderr: "this node holds no such quest" }
				: shared(quest),
		);
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(log.entries).toEqual([]);
		expect(stderrSaid()).toBe(
			`[quest-workflow] a session started on ${id} asked for it to be shared from this room: Not shared from this room; \`mycelium share ${id}\` asks again. What came back: "this node holds no such quest"\n`,
		);
	});

	it("is asked for again on a room the session was carried to", async () => {
		const { above, id } = await made();
		const { asked, asking } = node(shared);
		const log = logOf("a", [heard("a", id, THERE)]);

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([`share ${above}`, `share ${id}`]);
		expect(log.entries).toEqual([heard("a", id, THERE), heard("a", id)]);
	});

	// The quest itself answers shared while the one above it was
	// refused: kept as heard, that one would never be asked for again.
	it("keeps nothing where a quest above it was refused, and says which", async () => {
		const { above, id } = await made();
		const { asked, asking } = node((quest) =>
			quest === above
				? { code: 1, stdout: "", stderr: "it is no plain file" }
				: shared(quest),
		);
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([`share ${above}`, `share ${id}`]);
		expect(log.entries).toEqual([]);
		expect(stderrSaid()).toContain(
			`${above}, above it, was not shared; what came back: "it is no plain file"`,
		);
	});

	it("keeps nothing where the node's answer did not read, and says so once", async () => {
		const { id } = await made();
		const { asking } = node((quest) =>
			quest === id
				? { code: 0, stdout: "shared\n", stderr: "" }
				: shared(quest),
		);
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(log.entries).toEqual([]);
		expect(stderrSaid().split("\n").filter(Boolean)).toHaveLength(1);
		expect(stderrSaid()).toContain("whether it is shared is not known");
	});

	// A screen draws over standard error; a host's is its journal.
	it("says a refusal through what it is handed, where one is, and not to standard error", async () => {
		const { id } = await made();
		const { asking } = node((quest) =>
			quest === id
				? { code: 1, stdout: "", stderr: "this node holds no such quest" }
				: shared(quest),
		);
		const said: string[] = [];

		await shareAtStart(questsRoot(), id, logOf("a"), {
			asking,
			env: ROOM,
			room: HERE,
			say: (line) => said.push(line),
		});

		expect(said).toHaveLength(1);
		expect(said[0]).toContain("this node holds no such quest");
		expect(stderrSaid()).toBe("");
	});

	it("keeps nothing and says nothing where its session ended while it asked", async () => {
		const { id } = await made();
		const ending = new AbortController();
		const { asking } = node((quest) => {
			if (quest === id) ending.abort();
			return shared(quest);
		});
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
			signal: ending.signal,
		});

		expect(log.entries).toEqual([]);
		expect(stderrSaid()).toBe("");
	});

	it("is asked for nowhere off a room, and nothing is kept", async () => {
		const { id } = await made();
		const { asked, asking } = node(shared);
		const log = logOf("a");

		await shareAtStart(questsRoot(), id, log, { asking, env: {} });

		expect(asked).toEqual([]);
		expect(log.entries).toEqual([]);
	});

	it("asks for a session with no id of its own, and keeps nothing for it", async () => {
		const { above, id } = await made();
		const { asked, asking } = node(shared);
		const log = logOf("");

		await shareAtStart(questsRoot(), id, log, {
			asking,
			env: ROOM,
			room: HERE,
		});

		expect(asked).toEqual([`share ${above}`, `share ${id}`]);
		expect(log.entries).toEqual([]);
	});

	it("ends well where the log refuses the write, said in the host's log", async () => {
		const { id } = await made();
		const { asking } = node(shared);
		const log = {
			session: "a",
			entries: [],
			write: () => {
				throw new Error("the log is closed");
			},
		};

		await expect(
			shareAtStart(questsRoot(), id, log, { asking, env: ROOM, room: HERE }),
		).resolves.toBeUndefined();

		expect(stderrSaid()).toBe(
			`[quest-workflow] a session started on ${id} heard it shared from this room and could not keep that in its log, so its next start asks again: the log is closed\n`,
		);
	});

	it("ends well where the asking throws, said in the host's log", async () => {
		const { id } = await made();
		const log = logOf("a");

		await expect(
			shareAtStart(questsRoot(), "QEST-20260103-CCCCCC", log, {
				asking: async () => {
					throw new Error("no such program");
				},
				env: ROOM,
			}),
		).resolves.toBeUndefined();

		expect(log.entries).toEqual([]);
		expect(stderrSaid()).toContain(
			'asked for it to be shared from this room: Not shared from this room; `mycelium share QEST-20260103-CCCCCC` asks again. What came back: "no such program"',
		);
		expect(id).toMatch(/^QEST-/u);
	});
});

describe("a session's start, on a cloud room", () => {
	/** A stand-in mycelium on PATH that keeps what it was asked. */
	function mycelium(
		answers = `printf '{"Ok":{"Shared":{"quest":"%s","said":"%s is shared here"}}}\\n' "$2" "$2"`,
	): string {
		const bin = join(root, "bin");
		mkdirSync(bin, { recursive: true });
		const asked = join(root, "asked");
		writeFileSync(
			join(bin, "mycelium"),
			`#!/bin/sh\necho "$@" >> "${asked}"\n${answers}\n`,
		);
		chmodSync(join(bin, "mycelium"), 0o755);
		process.env.PATH = `${bin}:${path}`;
		process.env.MYCELIUM_WORKER_SOCKET = ROOM.MYCELIUM_WORKER_SOCKET;
		delete process.env.PI_QUEST_SHARE;
		return asked;
	}

	/** Start the session on a log holding `entries`; answers its pi. */
	async function started(
		entries: unknown[],
		more: Record<string, unknown> = {},
	): Promise<FakePi> {
		const pi: FakePi = fakePi();
		const state = createQuestState({
			questsRoot: questsRoot(),
			autoloadFromCwd: false,
		});
		const budgets = { keep: async () => undefined, forget: () => undefined };
		followSessionLife(pi, state, budgets as unknown as BudgetKeeper, undefined);
		const [start] = pi.recorded.handlers.get("session_start") ?? [];
		if (!start) throw new Error("quest-workflow follows no session start");
		await withSession(SESSION, async () => {
			await start({ type: "session_start", reason: "startup" }, {
				cwd: root,
				hasUI: false,
				isIdle: () => true,
				ui: new Proxy({}, { get: () => () => undefined }),
				sessionManager: {
					getSessionId: () => SESSION,
					getSessionFile: () => undefined,
					isPersisted: () => true,
					getEntries: () => entries,
					getBranch: () => entries,
				},
				...more,
			} as unknown as Parameters<typeof handle>[2]);
		});
		return pi;
	}

	it("asks for the quest its log puts it on, by itself, and keeps what it heard", async () => {
		const { above, id } = await made();
		const asked = mycelium();

		const pi = await started([
			{ type: "custom", customType: SESSION_KEY, data: { questId: id } },
		]);

		await until("the quest is asked for", () => {
			const said = existsSync(asked) ? readFileSync(asked, "utf8") : "";
			return said === `share ${above}\nshare ${id}\n`;
		});
		await until("the log keeps that it was heard", () =>
			pi.recorded.entries.some(
				(entry) =>
					entry.customType === SHARE_HEARD &&
					JSON.stringify(entry.data) ===
						JSON.stringify({
							session: SESSION,
							quest: id,
							room: thisMachine(),
						}),
			),
		);
	});

	// Through the start's own reading of its log, not the cases' stand-in.
	it("asks for nothing at a later start of a session whose log holds what it heard", async () => {
		const { id } = await made();
		const asked = mycelium();

		await started([
			{ type: "custom", customType: SESSION_KEY, data: { questId: id } },
			heard(SESSION, id, thisMachine()),
		]);
		// any time: long enough for a start's ask, which runs off its path.
		await new Promise((done) => setTimeout(done, 300));

		expect(existsSync(asked), "the command was never run").toBe(false);
	});

	// A run that reads and ends is nobody's to want back, and there
	// are many: none of them asks a node anything.
	it("asks for nothing in a run with no screen and no host", async () => {
		const { id } = await made();
		const asked = mycelium();
		uninstall?.();
		uninstall = undefined;

		await started([
			{ type: "custom", customType: SESSION_KEY, data: { questId: id } },
		]);
		// any time: long enough for a start's ask, which runs off its path.
		await new Promise((done) => setTimeout(done, 300));

		expect(existsSync(asked), "the command was never run").toBe(false);
	});

	it("asks on a screen with no host, and says a refusal there, not on standard error", async () => {
		const { id } = await made();
		const asked = mycelium("echo 'this node holds no such quest' >&2; exit 1");
		uninstall?.();
		uninstall = undefined;
		const notes: string[] = [];

		await started(
			[{ type: "custom", customType: SESSION_KEY, data: { questId: id } }],
			{
				hasUI: true,
				ui: new Proxy(
					{},
					{
						get: (_, name) =>
							name === "notify"
								? (text: string) => notes.push(text)
								: () => undefined,
					},
				),
			},
		);

		await until("the refusal is said on the screen", () => notes.length > 0);
		expect(existsSync(asked), "the command was run").toBe(true);
		expect(notes.join("\n")).toContain("this node holds no such quest");
		expect(stderrSaid()).not.toContain("asked for it to be shared");
	});

	it("asks for nothing where the start puts the session on no quest", async () => {
		await made();
		const asked = mycelium();

		await started([]);
		// any time: long enough for a start's ask, which runs off its path.
		await new Promise((done) => setTimeout(done, 300));

		expect(existsSync(asked), "the command was never run").toBe(false);
	});
});
