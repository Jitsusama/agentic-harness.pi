/**
 * What the carried-away workflow's tests share: a session carried from
 * this machine, as its carry and its arrival leave it on disk, and a
 * stand-in pi the extension loads into, looking where a test says.
 */
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import { carriedAwayWorkflow } from "../../../../extensions/carried-away-workflow/index.ts";
import { OPEN_HERE_ENV } from "../../../../lib/internal/carry/went.ts";
import {
	quitAsker,
	takeBackQuit,
} from "../../../../lib/internal/session/quit-asker.ts";
import { letIn } from "../../../../lib/internal/session/turned-away.ts";
import type { NodeSession } from "../../../../lib/mesh/node.ts";

export const SESSION = "01a19111-fff0-70a1-9301-f505d5634bf6";
export const QUEST = "QEST-20261107-CARRY4";
export const HERE = "desk";
export const LEFT = Date.parse("2026-12-07T07:00:00.000Z");
export const NOW = LEFT + 10 * 60_000;

const dirs: string[] = [];

/** A folder of the test's own, removed after it. */
export function folder(name: string): string {
	const dir = mkdtempSync(join(tmpdir(), `carried-away-${name}-`));
	dirs.push(dir);
	return dir;
}

/** How often a test's pi went quiet, which the real one does to this very process. */
export let quieted = 0;

/** What a test's pi did to end, in order. */
export const steps: string[] = [];

/** How often a test's pi asked the node what it holds. */
export let asked = 0;

/** Each message a test's pi was sent by the extension, and how. */
export const sent: Array<{ message: unknown; how: unknown }> = [];

/** Each entry a test's pi was asked to keep in its session's log. */
export const appended: Array<{ type: unknown; data: unknown }> = [];

export type Handler = (event: unknown, ctx?: unknown) => unknown;

/** A file at `path` last written at `at`. */
function writtenAt(path: string, at: number, text = "{}"): void {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
	utimesSync(path, at / 1000, at / 1000);
}

/** The session's done file in `workspaces`, as its carry from here wrote it. */
export const doneFileIn = (workspaces: string) =>
	join(workspaces, QUEST, "handover", HERE, `${SESSION}.done.json`);

/**
 * Quests' scratch in which the session's carry from here wrote its done
 * file, saying `sent` too: the log it sent and the size of it, say.
 */
export function carried(sent: Record<string, unknown> = {}): string {
	const workspaces = folder("workspaces");
	writtenAt(
		doneFileIn(workspaces),
		LEFT,
		JSON.stringify({
			session: SESSION,
			quest: QUEST,
			cwd: "~",
			trees: [],
			at: new Date(LEFT).toISOString(),
			...sent,
		}),
	);
	return workspaces;
}

/**
 * The word its node left beside that done file, that the carry which
 * wrote it failed at its push before anything started elsewhere.
 */
export function failedCarry(workspaces: string): string {
	writtenAt(
		wordIn(workspaces),
		LEFT + 5_000,
		JSON.stringify({
			session: SESSION,
			to: "kestrel",
			step: "push",
			done: new Date(LEFT).toISOString(),
		}),
	);
	return workspaces;
}

/** What the worker `worker` said home of the session's arrival, in `workspaces`. */
export function saidHome(
	workspaces: string,
	worker: string,
	word: Record<string, unknown>,
): string {
	writtenAt(
		join(workspaces, QUEST, `outbox.from-${worker}`, `${SESSION}.arrival.json`),
		NOW,
		JSON.stringify({
			session: SESSION,
			at: new Date(LEFT + 60_000).toISOString(),
			...word,
		}),
	);
	return workspaces;
}

/** The word its node left in `workspaces` that the session's carry failed. */
export const wordIn = (workspaces: string) =>
	join(workspaces, QUEST, "handover", HERE, `${SESSION}.carry-failed.json`);

/** The session's log here, its last message written at `at`. */
export function logWith(at: number): string {
	const log = join(folder("logs"), `${SESSION}.jsonl`);
	writeFileSync(
		log,
		`${JSON.stringify({ type: "message", timestamp: new Date(at).toISOString() })}\n`,
	);
	return log;
}

/** The node's row of the session on `machine`, in `state`. */
export const on = (
	machine: string,
	state: NodeSession["state"] = "idle",
): NodeSession => ({
	id: SESSION,
	machine,
	state,
	attach: ["ssh", machine],
});

/** The extension loaded into a stand-in pi that looks where a test says. */
export function loaded({
	workspaces = carried(),
	rows = [],
	process: own = { env: {}, pid: 1, args: [] },
	now = NOW,
	records = folder("records"),
	lookMs,
	send = (message: unknown, how: unknown) => {
		sent.push({ message, how });
	},
}: {
	workspaces?: string;
	/** Where the work tool's records lie; a folder holding none unless said. */
	records?: string;
	/** How long a start waits on its look at those records; its own unless said. */
	lookMs?: number;
	/** What the pi does with a message sent to its session. */
	send?: (message: unknown, how: unknown) => void;
	/** The node's rows, or what answers them as it is asked. */
	rows?: readonly NodeSession[] | (() => readonly NodeSession[]) | undefined;
	process?: { env: NodeJS.ProcessEnv; pid: number; args: string[] };
	/** The time it reads, or what reads it each time it looks. */
	now?: number | (() => number);
} = {}) {
	const handlers = new Map<string, Handler>();
	const pi = {
		on: (name: string, handler: Handler) => handlers.set(name, handler),
		sendMessage: send,
		appendEntry: (type: unknown, data: unknown) => {
			appended.push({ type, data });
		},
	};
	carriedAwayWorkflow({
		workspaces,
		records,
		...(lookMs === undefined ? {} : { lookMs }),
		here: HERE,
		now: typeof now === "number" ? () => now : now,
		rows: async () => {
			asked += 1;
			return typeof rows === "function" ? rows() : rows;
		},
		...own,
		quiet: () => {
			quieted += 1;
			steps.push("quiet");
		},
	})(pi as never);
	return handlers;
}

/** A holder's files for a pi it runs itself as `pid`. */
export function holderFor(pid: number) {
	const dir = folder("holder");
	writeFileSync(join(dir, "s.json"), JSON.stringify({ pid }));
	return {
		wake: join(dir, "s.wake"),
		again: join(dir, "s.again"),
		env: {
			MYCELIUM_WAKE: join(dir, "s.wake"),
			MYCELIUM_AGAIN: join(dir, "s.again"),
		},
	};
}

/** A pi's context on the session, with what it was told. */
export function context(
	mode: "tui" | "print",
	log: string | undefined = logWith(LEFT - 1000),
	entries: readonly unknown[] = [],
) {
	const said: Array<{ line: string; kind: string }> = [];
	const ctx = {
		mode,
		hasUI: mode === "tui",
		ui: {
			notify: (line: string, kind: string) => said.push({ line, kind }),
		},
		shutdown: vi.fn(() => {
			steps.push("shutdown");
		}),
		abort: vi.fn(),
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => log,
			getEntries: () => entries,
		},
	};
	return { ctx, said };
}

/** Exit listeners a test added, taken off after it whatever it checked. */
const listening: Array<(code: number) => void> = [];

/** The exit listeners `run` adds, which pi's own end would call. */
export async function exitListenersOf(run: () => Promise<unknown>) {
	const before = process.listeners("exit");
	await run();
	const added = process
		.listeners("exit")
		.filter((one) => !before.includes(one));
	listening.push(...added);
	return added;
}

/** Whether the pi takes a prompt typed into it. */
export const takesInput = (handlers: Map<string, Handler>, ctx: unknown) =>
	handlers.get("input")?.({ text: "hello" }, ctx) === undefined;

/** The session starting in the pi, for `reason`. */
export const start = (
	handlers: Map<string, Handler>,
	ctx: unknown,
	reason = "startup",
) => handlers.get("session_start")?.({ reason }, ctx);

/** What not opening the log keeps, as every refusal says it. */
export const KEEPS =
	"run here beside its copy, each would take lines the other never sees, and the next carry would write one over the other";

/** The way through, as a refusal names it. */
export const THROUGH = `${OPEN_HERE_ENV}=${SESSION} pi --session ${SESSION}`;

/** The join's words on `to`, as a line ends with them. */
export const joinOn = (to: string) =>
	new RegExp(
		`: \\S+ \\S+ \\S+/scripts/carried-join\\.ts --session ${SESSION} --to ${to}$`,
	);

/** Puts back what a test left: its folders, its listeners, the process's marks. */
export function putBack(): void {
	letIn(SESSION);
	takeBackQuit(quitAsker() ?? "");
	quieted = 0;
	asked = 0;
	steps.splice(0);
	sent.splice(0);
	appended.splice(0);
	for (const listener of listening.splice(0)) process.off("exit", listener);
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	vi.restoreAllMocks();
}
