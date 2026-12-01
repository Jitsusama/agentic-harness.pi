/**
 * A session that rolls over goes on answering with the model and
 * thinking level it had, and one left on no model says so. On 31
 * October four sessions rolled over onto no model and sat dead. This
 * drives pi's real runtime and switch, over a model an extension
 * registers by config, as the proxy extension registers every model
 * those sessions ran on; here the extension registers it only once its
 * session starts, which is after pi's switch restores the model.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFauxCore, fauxAssistantMessage } from "@earendil-works/pi-ai";
import {
	type AgentSessionRuntime,
	type CreateAgentSessionRuntimeFactory,
	createAgentSessionFromServices,
	createAgentSessionRuntime,
	createAgentSessionServices,
	type ExtensionAPI,
	type InlineExtension,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import rolloverWorkflow, {
	AUTH_PUT_BACK,
	COMMAND,
	MODEL_NOT_SET_BACK,
} from "../../../extensions/rollover-workflow/index.ts";
import { forgetAuth } from "../../../lib/internal/session/carried-model.ts";
import { SESSION_ON_NO_MODEL } from "../../../lib/internal/session/no-model.ts";

/** The provider and model the session runs on. */
const PROVIDER = "proxied";
const MODEL = "faux-1";

/** The variable a keyed registration reads its key from, as the proxy's does. */
const KEY_VARIABLE = "ROLLOVER_MODEL_TEST_KEY";
/** A key a settle's fault may hold, in its words or as its name. */
const KEY = `sk-ant-${"a1B2".repeat(8)}`;
/** Whether the provider reads its key from `KEY_VARIABLE`. */
let keyed: boolean;
/** Whether the session left takes `KEY_VARIABLE` with it as it shuts down. */
let dropsKey: boolean;

let dir: string;
let agentDir: string;
let faux: ReturnType<typeof createFauxCore>;
let registering: boolean;
let runtime: AgentSessionRuntime | undefined;
let notices: { text: string; kind?: string }[];
/** What was said on pi's bus of a session on no model. */
let heard: unknown[];
const saved = {
	agent: process.env.PI_CODING_AGENT_DIR,
	offline: process.env.PI_OFFLINE,
};

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "rollover-model-"));
	agentDir = mkdtempSync(join(tmpdir(), "rollover-model-agent-"));
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_OFFLINE = "1";
	faux = createFauxCore({
		provider: PROVIDER,
		models: [{ id: MODEL, reasoning: true }],
	});
	registering = true;
	keyed = false;
	dropsKey = false;
	delete process.env[KEY_VARIABLE];
	forgetAuth();
	notices = [];
	heard = [];
});

afterEach(async () => {
	vi.restoreAllMocks();
	await runtime?.dispose();
	runtime = undefined;
	process.env.PI_CODING_AGENT_DIR = saved.agent;
	process.env.PI_OFFLINE = saved.offline;
	delete process.env[KEY_VARIABLE];
	rmSync(dir, { recursive: true, force: true });
	rmSync(agentDir, { recursive: true, force: true });
});

/** The provider, registered once a session starts while `registering`. */
function register(pi: ExtensionAPI): void {
	if (!registering) return;
	pi.registerProvider(PROVIDER, {
		api: faux.api,
		streamSimple: faux.streamSimple,
		baseUrl: "http://proxied.invalid",
		apiKey: keyed ? `$${KEY_VARIABLE}` : "proxied-key",
		models: [
			{
				id: MODEL,
				name: MODEL,
				reasoning: true,
				input: ["text"],
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow: 100_000,
				maxTokens: 1_000,
			},
		],
	});
}

const provider: InlineExtension = {
	name: "rollover-model-provider",
	hidden: true,
	factory: (pi) => {
		pi.on("session_start", () => register(pi));
		pi.on("session_shutdown", () => {
			if (dropsKey) delete process.env[KEY_VARIABLE];
		});
		pi.events.on(SESSION_ON_NO_MODEL, (data) => heard.push(data));
	},
};

const workflow: InlineExtension = {
	name: "rollover-workflow",
	hidden: true,
	factory: rolloverWorkflow,
};

/**
 * pi's runtime over `sessions`, its first session put on the model and
 * thinking level once its extensions are up, as a person choosing them
 * does, and every later one left to restore them.
 */
async function start(sessions: SessionManager): Promise<AgentSessionRuntime> {
	const create: CreateAgentSessionRuntimeFactory = async (options) => {
		const services = await createAgentSessionServices({
			cwd: options.cwd,
			agentDir: options.agentDir,
			resourceLoaderOptions: {
				noExtensions: true,
				extensionFactories: [provider, workflow],
				noSkills: true,
				noContextFiles: true,
				noPromptTemplates: true,
			},
		});
		const created = await createAgentSessionFromServices({
			services,
			sessionManager: options.sessionManager,
			sessionStartEvent: options.sessionStartEvent,
		});
		return { ...created, services, diagnostics: services.diagnostics };
	};
	const host = await createAgentSessionRuntime(create, {
		cwd: dir,
		agentDir,
		sessionManager: sessions,
	});
	const bind = async () => {
		await host.session.bindExtensions({
			uiContext: {
				notify: (text: string, kind?: string) => notices.push({ text, kind }),
			} as never,
			commandContextActions: {
				waitForIdle: () => host.session.waitForIdle(),
				newSession: (options) => host.newSession(options),
				fork: async (entryId, options) => ({
					cancelled: (await host.fork(entryId, options)).cancelled,
				}),
				navigateTree: async () => ({ cancelled: true }),
				switchSession: (path, options) => host.switchSession(path, options),
				reload: () => host.session.reload(),
			},
		});
	};
	host.setRebindSession(bind);
	await bind();
	const model = host.session.modelRuntime.getModel(PROVIDER, MODEL);
	if (!model) throw new Error("the provider's model is not registered");
	await host.session.setModel(model);
	host.session.setThinkingLevel("high");
	return host;
}

/** Ask and wait for the answer. */
async function ask(host: AgentSessionRuntime, text: string): Promise<void> {
	faux.appendResponses([fauxAssistantMessage(`answer to ${text}`)]);
	await host.session.prompt(text);
}

/** The last thing the assistant said, or the error it stopped on. */
function lastAnswer(host: AgentSessionRuntime): string {
	const messages = host.session.messages;
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];
		if (message?.role !== "assistant") continue;
		if (message.stopReason === "error") return `error: ${message.errorMessage}`;
		return message.content
			.map((part) => (part.type === "text" ? part.text : ""))
			.join("");
	}
	return "";
}

/** A runtime over a session that has answered twice and compacted. */
async function compacted(): Promise<AgentSessionRuntime> {
	const sessions = SessionManager.create(dir, dir);
	const host = await start(sessions);
	await ask(host, "first");
	const kept = sessions.getLeafId();
	await ask(host, "kept");
	sessions.appendCompaction("what happened early", kept ?? "", 1000);
	return host;
}

describe("a session that rolls over", () => {
	it("still answers, on the model and thinking level it had", async () => {
		runtime = await compacted();
		const before = runtime.session.sessionFile;

		await runtime.session.prompt(`/${COMMAND}`);

		expect(runtime.session.sessionFile).not.toBe(before);
		expect(runtime.session.model?.provider).toBe(PROVIDER);
		expect(runtime.session.model?.id).toBe(MODEL);
		expect(runtime.session.thinkingLevel).toBe("high");
		await ask(runtime, "after");
		expect(lastAnswer(runtime)).toBe("answer to after");
		expect(notices.filter((notice) => notice.kind === "error")).toEqual([]);
	});

	it("keeps its model when the variable its provider's key is read from is gone after the switch", async () => {
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();
		dropsKey = true;

		await runtime.session.prompt(`/${COMMAND}`);

		expect(runtime.session.model?.provider).toBe(PROVIDER);
		expect(runtime.session.model?.id).toBe(MODEL);
		expect(process.env[KEY_VARIABLE]).toBe("the-proxy-key");
		expect(putBack(runtime)).toEqual([
			{ model: `${PROVIDER}/${MODEL}`, put: [KEY_VARIABLE], after: "set back" },
		]);
		expect(notSetBack(runtime)).toEqual([]);
		await ask(runtime, "after");
		expect(lastAnswer(runtime)).toBe("answer to after");
	});

	it("answers when its provider's key goes missing later, its model still set", async () => {
		// On 6 November a rolled session kept its model, yet its first call,
		// 93 minutes on, failed: "Provider is not configured: anthropic".
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();
		await runtime.session.prompt(`/${COMMAND}`);
		delete process.env[KEY_VARIABLE];

		await ask(runtime, "after");

		expect(lastAnswer(runtime)).toBe("answer to after");
		expect(putBack(runtime)).toEqual([
			{
				when: "before a turn",
				model: `${PROVIDER}/${MODEL}`,
				put: [KEY_VARIABLE],
				after: "set back",
			},
		]);
	});

	it("puts back auth a session that never rolled over had while it worked", async () => {
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();
		delete process.env[KEY_VARIABLE];

		await ask(runtime, "after");

		expect(lastAnswer(runtime)).toBe("answer to after");
		expect(process.env[KEY_VARIABLE]).toBe("the-proxy-key");
	});

	it("puts back nothing when its provider's key was there all along", async () => {
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();

		await runtime.session.prompt(`/${COMMAND}`);

		expect(runtime.session.model?.id).toBe(MODEL);
		expect(putBack(runtime)).toEqual([]);
	});

	it("says so in its window when the model it had can't be found", async () => {
		runtime = await compacted();
		registering = false;

		await runtime.session.prompt(`/${COMMAND}`);

		const errors = notices.filter((notice) => notice.kind === "error");
		expect(errors.map((notice) => notice.text)).toEqual([
			`This session has no model, so it can't answer. It ran on ${PROVIDER}/${MODEL}, which can't be set back: pi has no such model. Choose one with /model.`,
		]);
		expect(notSetBack(runtime)).toEqual([
			{
				when: "start",
				model: `${PROVIDER}/${MODEL}`,
				why: "pi has no such model",
			},
		]);
		expect(heard).toEqual([
			{
				when: "start",
				model: `${PROVIDER}/${MODEL}`,
				why: "pi has no such model",
			},
		]);
	});

	it("answers a message on its log's model when it comes up on none after the switch", async () => {
		runtime = await compacted();
		await runtime.session.prompt(`/${COMMAND}`);
		loseModel(runtime);

		faux.appendResponses([fauxAssistantMessage("answer to the message")]);
		await runtime.session.sendCustomMessage(
			{ customType: "mesh", content: "a finding", display: true },
			{ triggerTurn: true },
		);

		expect(lastAnswer(runtime)).toBe("answer to the message");
		expect(runtime.session.model?.provider).toBe(PROVIDER);
		expect(runtime.session.model?.id).toBe(MODEL);
		expect(runtime.session.thinkingLevel).toBe("high");
	});

	it("answers a typed prompt on its log's model when it comes up on none", async () => {
		runtime = await compacted();
		await runtime.session.prompt(`/${COMMAND}`);
		loseModel(runtime);

		await ask(runtime, "after");

		expect(lastAnswer(runtime)).toBe("answer to after");
		expect(runtime.session.model?.provider).toBe(PROVIDER);
		expect(runtime.session.model?.id).toBe(MODEL);
		expect(runtime.session.thinkingLevel).toBe("high");
	});

	// On 30 November 04TNWT's fresh process took a job, said it had no
	// model, and was answering 16 seconds later.
	it("waits for its provider's auth to settle rather than say it has no model", async () => {
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();
		await staleAuth(runtime);
		loseModel(runtime);

		await ask(runtime, "after");

		expect(lastAnswer(runtime)).toBe("answer to after");
		expect(runtime.session.model?.id).toBe(MODEL);
		expect(notSetBack(runtime)).toEqual([]);
		expect(heard).toEqual([]);
	});

	it("asks again when settling its provider's auth reports another fault", async () => {
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();
		await staleAuth(runtime);
		const models = runtime.session.modelRuntime;
		const refresh = models.refresh.bind(models);
		vi.spyOn(models, "refresh").mockImplementation(async (options) => ({
			...(await refresh(options)),
			errors: new Map([[PROVIDER, new Error("its catalog is unreachable")]]),
		}));
		loseModel(runtime);

		await ask(runtime, "after");

		expect(lastAnswer(runtime)).toBe("answer to after");
		expect(notSetBack(runtime)).toEqual([]);
	});

	it.each([
		["TypeError", new TypeError(`the key's resolver printed ${KEY}`)],
		["URIError", new URIError(`the key's address ${KEY} is malformed`)],
		["an error", `a thrown string holding ${KEY}`],
		[
			"an error",
			Object.assign(new Error(`its name is no string, its words ${KEY}`), {
				name: Symbol("kind"),
			}),
		],
		[
			"an error",
			Object.defineProperty(new Error(`its words ${KEY}`), "name", {
				get: () => {
					throw new Error(`its name throws ${KEY}`);
				},
			}),
		],
	])(
		"says settling its provider's auth threw %s when it still has no model",
		async (said, thrown) => {
			keyed = true;
			process.env[KEY_VARIABLE] = "the-proxy-key";
			runtime = await compacted();
			await staleAuth(runtime);
			vi.spyOn(runtime.session.modelRuntime, "refresh").mockRejectedValue(
				thrown,
			);
			loseModel(runtime);

			const rejected: unknown = await ask(runtime, "after").then(
				() => undefined,
				(error: unknown) => error,
			);

			const told = {
				when: "before a turn",
				model: `${PROVIDER}/${MODEL}`,
				why: `its provider has no auth configured (${JSON.stringify({ configured: true, source: "environment", label: KEY_VARIABLE })}); settling it failed: it threw ${said}`,
			};
			expect(rejected, "the prompt is refused").toBeInstanceOf(Error);
			expect(notSetBack(runtime)).toEqual([told]);
			expect(heard).toEqual([told]);
			const everywhere = JSON.stringify({
				refused: String(rejected),
				notices,
				log: runtime.session.sessionManager.getEntries(),
			});
			expect(
				everywhere,
				"no window, log or refusal holds the key",
			).not.toContain(KEY);
		},
	);

	it.each([
		["its kind", "Error", "Error"],
		["its kind", "RangeError", "RangeError"],
		["an error, its name a key", KEY, "an error"],
		["an error, its name a key ending in Error", `${KEY}Error`, "an error"],
		["an error, its name holding a digit", "Sk9Error", "an error"],
	])(
		"says a fault settling reported as %s, never its words, when it still has no model",
		async (_, name, said) => {
			keyed = true;
			process.env[KEY_VARIABLE] = "the-proxy-key";
			runtime = await compacted();
			delete process.env[KEY_VARIABLE];
			const models = runtime.session.modelRuntime;
			await models.refresh({ providers: [PROVIDER], allowNetwork: false });
			const refresh = models.refresh.bind(models);
			const fault = new Error(`its tool printed ${KEY}\nand more after it`);
			fault.name = name;
			vi.spyOn(models, "refresh").mockImplementation(async (options) => ({
				...(await refresh(options)),
				errors: new Map([[PROVIDER, fault]]),
			}));
			loseModel(runtime);

			await expect(ask(runtime, "after")).rejects.toThrow();

			const told = {
				when: "before a turn",
				model: `${PROVIDER}/${MODEL}`,
				why: `its provider has no auth configured ({"configured":false}); settling it failed: it reported ${said}`,
			};
			expect(notSetBack(runtime)).toEqual([told]);
			expect(heard).toEqual([told]);
		},
	);

	it("says it has no model once its provider's auth has settled with none", async () => {
		keyed = true;
		process.env[KEY_VARIABLE] = "the-proxy-key";
		runtime = await compacted();
		delete process.env[KEY_VARIABLE];
		await runtime.session.modelRuntime.refresh({
			providers: [PROVIDER],
			allowNetwork: false,
		});
		loseModel(runtime);

		await expect(ask(runtime, "after")).rejects.toThrow();

		expect(notSetBack(runtime)).toEqual([
			{
				when: "before a turn",
				model: `${PROVIDER}/${MODEL}`,
				why: 'its provider has no auth configured ({"configured":false})',
			},
		]);
		expect(heard).toHaveLength(1);
	});

	it("says in its log why, when its turn finds no model to set back", async () => {
		runtime = await compacted();
		await runtime.session.prompt(`/${COMMAND}`);
		runtime.session.modelRuntime.unregisterProvider(PROVIDER);
		loseModel(runtime);

		await expect(ask(runtime, "after")).rejects.toThrow();

		expect(notSetBack(runtime)).toEqual([
			{
				when: "before a turn",
				model: `${PROVIDER}/${MODEL}`,
				why: "pi has no such model",
			},
		]);
	});
});

/**
 * Put the session on pi's placeholder, as two rolled-over sessions
 * came up on 2026-11-01 though their logs named their model.
 */
function loseModel(host: AgentSessionRuntime): void {
	host.session.agent.state.model = {
		...host.session.agent.state.model,
		id: "unknown",
		provider: "unknown",
		api: "unknown",
	};
}

/**
 * Leave pi's record of which providers have auth saying the session's
 * has none, as a fresh process's does until its key resolves, though
 * the key is there.
 */
async function staleAuth(host: AgentSessionRuntime): Promise<void> {
	const key = process.env[KEY_VARIABLE];
	delete process.env[KEY_VARIABLE];
	await host.session.modelRuntime.refresh({
		providers: [PROVIDER],
		allowNetwork: false,
	});
	process.env[KEY_VARIABLE] = key;
	expect(
		host.session.modelRuntime.hasConfiguredAuth(PROVIDER),
		"pi's record should say the provider has no auth",
	).toBe(false);
}

/** What the session's log says about auth it had to put back. */
function putBack(host: AgentSessionRuntime): unknown[] {
	return host.session.sessionManager
		.getEntries()
		.flatMap((entry) =>
			entry.type === "custom" && entry.customType === AUTH_PUT_BACK
				? [entry.data]
				: [],
		);
}

/** What the session's log says about models it could not set back. */
function notSetBack(host: AgentSessionRuntime): unknown[] {
	return host.session.sessionManager
		.getEntries()
		.flatMap((entry) =>
			entry.type === "custom" && entry.customType === MODEL_NOT_SET_BACK
				? [entry.data]
				: [],
		);
}
