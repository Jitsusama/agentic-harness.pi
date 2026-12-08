/**
 * What the tests of mesh-workflow inside one host share: a fresh mesh
 * under a temporary folder, conversations started on the extension, and
 * the test process as their host. Importing this sets that up around
 * every test in the file; each file mocks `present.ts` itself, since a
 * mock is hoisted only in a test file.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, vi } from "vitest";
import {
	type MeshPaths,
	meshWorkflow,
} from "../../../../extensions/mesh-workflow/index.ts";
import {
	type Host,
	installHost,
	releaseSession,
	type SessionEnvironment,
	withSession,
} from "../../../../lib/core/session/index.ts";
import { tickedOwnerNow } from "../../../../lib/internal/process-ticks.ts";
import { KEPT_KEY } from "../../../../lib/mesh/kept-holding.ts";

/** The folder each test runs in, and the mesh's records within it. */
export const hosted: { root: string; paths: MeshPaths } = {
	root: "",
	paths: { mesh: "", sessions: "", quests: "" },
};
beforeEach(() => {
	hosted.root = mkdtempSync(join(tmpdir(), "hosted-mesh-"));
	const root = hosted.root;
	hosted.paths = {
		mesh: join(root, "mesh"),
		sessions: join(root, "sessions"),
		quests: join(root, "quests"),
	};
});
/** What shuts each conversation a test started down after it. */
export const stops: (() => Promise<unknown>)[] = [];
let uninstall: (() => void) | undefined;
afterEach(async () => {
	for (const stop of stops.splice(0)) await stop();
	vi.unstubAllEnvs();
	for (const id of ["alpha-AAAAAAAA", "bravo-BBBBBBBB", "alpha-CCCCCCCC"]) {
		releaseSession(id);
	}
	// What an ended conversation kept is the test process's, as a host's.
	(globalThis as { [KEPT_KEY]?: Map<string, unknown> })[KEPT_KEY]?.clear();
	uninstall?.();
	rmSync(hosted.root, { recursive: true, force: true });
});

type Handler = (event: unknown, ctx: unknown) => unknown;
/** A tool as an extension registers it. */
export type Tool = {
	name: string;
	execute: (...args: unknown[]) => Promise<{ content: { text: string }[] }>;
};

/**
 * A conversation `id` on the mesh workflow, started in its own folder;
 * `given` is what its context holds besides, as a screen of its own.
 */
export async function peer(
	id: string,
	branch: readonly unknown[] = [],
	given: Record<string, unknown> = {},
) {
	const handlers = new Map<string, Handler>();
	const tools = new Map<string, Tool>();
	const messages: { content: string }[] = [];
	const bus = new Map<string, ((data: unknown) => void)[]>();
	const pi = {
		on: (name: string, handler: Handler) => handlers.set(name, handler),
		registerTool: (tool: Tool) => tools.set(tool.name, tool),
		registerEntryRenderer() {},
		appendEntry() {},
		sendMessage: (message: { content: string }) => messages.push(message),
		events: {
			on: (name: string, handler: (data: unknown) => void) =>
				bus.set(name, [...(bus.get(name) ?? []), handler]),
			emit: (name: string, data: unknown) => {
				for (const handler of bus.get(name) ?? []) handler(data);
			},
		},
	};
	const cwd = join(hosted.root, id);
	mkdirSync(cwd, { recursive: true });
	const ctx = {
		cwd,
		hasUI: false,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => join(hosted.root, `${id}.jsonl`),
			getBranch: () => branch,
			// The branch it is given, its leaf unset as pi's walk reads a fresh one.
			getLeafId: () => null,
			getEntry: () => undefined,
			getSessionName: () => undefined,
			getCwd: () => cwd,
		},
		...given,
	};
	const fire = (name: string, event: unknown = {}) =>
		withSession(id, () => handlers.get(name)?.(event, ctx));
	withSession(id, () =>
		meshWorkflow(
			hosted.paths,
			// No machine's owners file, and no runtime folder of a node, which
			// on a Mac would otherwise be the account's own: the test reads none.
			{
				PI_OWNERS_FILE: join(hosted.root, "no-owners.txt"),
				XDG_RUNTIME_DIR: join(hosted.root, "no-node"),
			},
			{ settleMs: 1, spreadMs: 0 },
		)(pi as unknown as ExtensionAPI),
	);
	await fire("session_start");
	stops.push(async () => fire("session_shutdown", { reason: "quit" }));
	return {
		messages,
		ctx,
		emit: (name: string, data: unknown) =>
			withSession(id, () => pi.events.emit(name, data)),
		close: (reason = "quit") => fire("session_shutdown", { reason }),
		call: (name: string, params: unknown) =>
			withSession(id, async () => {
				const result = await tools
					.get(name)
					?.execute(
						"call",
						params,
						undefined,
						undefined,
						ctx as unknown as ExtensionContext,
					);
				return result?.content.map((part) => part.text).join("\n") ?? "";
			}),
	};
}

/** The test process as a host holding alpha and bravo, installed until the test ends. */
export async function inHost() {
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("test process has no owner");
	const open = new Set(["alpha-AAAAAAAA", "bravo-BBBBBBBB"]);
	const whys: string[] = [];
	const environments = new Map<string, Record<string, string>>();
	const env = (id: string): SessionEnvironment => {
		const values = environments.get(id) ?? {};
		environments.set(id, values);
		return {
			get: (key) => values[key],
			set: (key, value) => {
				values[key] = value;
			},
			delete: (key) => {
				delete values[key];
			},
			snapshot: () => ({ ...values }),
		};
	};
	const host: Host = {
		kind: "pi-durable",
		key: "test-host",
		owner,
		holds: (id) => (open.has(id) ? "idle" : undefined),
		env,
		hints: () => ({}),
		close: async (id, why) => {
			open.delete(id);
			whys.push(`${id}: ${why}`);
		},
		stamp() {},
	};
	uninstall = installHost(host);
	return { open, host, whys };
}
