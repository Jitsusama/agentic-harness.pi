/**
 * The model and thinking level a session ran on, carried across its
 * rollover.
 *
 * pi's switch builds the fresh session and restores its model before
 * the fresh extensions have started. When the model's provider is one
 * an extension registers and pi can't find it then, the fresh session
 * comes up on no model at all: pi's placeholder, whose provider is
 * "unknown", and its next call fails with "Unknown provider: unknown".
 * Four sessions came up that way on 2026-10-31, though opening their
 * logs afresh restored the model, so what kept it from pi then is not
 * known. Whatever it was, the rollover sets the model back itself.
 *
 * The old runtime leaves what it ran on here; the fresh one, once its
 * extensions have started, takes it and sets it back. A switch
 * evaluates every extension again, so nothing in a module survives it;
 * a `Symbol.for` key on `globalThis` does, since the process stays.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { sessionCell, sessionSlot } from "../../core/session/index.ts";

/** A thinking level as pi names it. */
type ThinkingLevel = ReturnType<ExtensionAPI["getThinkingLevel"]>;

/**
 * How the model's provider authenticated in the session left: the auth
 * part of its registration, and the variables that registration reads.
 * Every rollover from 12:00 on 5 November to 6 November came up with
 * that provider showing no auth, 11 of 11, though the same pi rolled
 * over cleanly by hand; the fresh session puts back what it lacks.
 */
export interface CarriedAuth {
	/** The registration's key, address and headers, as registered. */
	readonly config?: {
		readonly apiKey?: string;
		readonly baseUrl?: string;
		readonly headers?: Readonly<Record<string, string>>;
	};
	/** Each variable the key or a header names, with what it held. */
	readonly variables: Readonly<Record<string, string>>;
}

/** What a session ran on, for the log it rolled over into. */
export interface CarriedModel {
	/** The fresh log the session switched to. */
	readonly path: string;
	/** The model's provider, as pi names it. */
	readonly provider: string;
	/** The model's id within its provider. */
	readonly modelId: string;
	/** The thinking level the session ran at. */
	readonly thinkingLevel: ThinkingLevel;
	/** How its provider authenticated, when it was registered by config. */
	readonly auth?: CarriedAuth;
}

/** A `$NAME` or `${NAME}` in a config value; `$$` is a literal dollar. */
const REFERENCE =
	/\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g;

/** The variables a config value names, leaving out a command's. */
function referenced(value: string): string[] {
	if (value.startsWith("!")) return [];
	const names: string[] = [];
	for (const match of value.replaceAll("$$", "").matchAll(REFERENCE)) {
		const name = match[1] ?? match[2];
		if (name) names.push(name);
	}
	return names;
}

/**
 * How a provider registered as `registered` authenticates, with the
 * values `env` holds for the variables it names. Nothing when it was
 * not registered by config.
 */
export function authOf(
	registered:
		| { apiKey?: unknown; baseUrl?: unknown; headers?: unknown }
		| undefined,
	env: NodeJS.ProcessEnv,
): CarriedAuth | undefined {
	if (!registered) return undefined;
	const apiKey =
		typeof registered.apiKey === "string" ? registered.apiKey : undefined;
	const baseUrl =
		typeof registered.baseUrl === "string" ? registered.baseUrl : undefined;
	const headers: Record<string, string> = {};
	if (typeof registered.headers === "object" && registered.headers !== null) {
		for (const [name, value] of Object.entries(registered.headers)) {
			if (typeof value === "string") headers[name] = value;
		}
	}
	const variables: Record<string, string> = {};
	for (const value of [apiKey ?? "", ...Object.values(headers)]) {
		for (const name of referenced(value)) {
			const held = env[name];
			if (held) variables[name] = held;
		}
	}
	return {
		config: {
			...(apiKey !== undefined ? { apiKey } : {}),
			...(baseUrl !== undefined ? { baseUrl } : {}),
			...(Object.keys(headers).length > 0 ? { headers } : {}),
		},
		variables,
	};
}

/** pi's name for the provider of the placeholder model, which has none. */
export const NO_PROVIDER = "unknown";

/** What the conversation carries, on plain pi under the symbol earlier copies used. */
function carry() {
	return sessionCell<CarriedModel>("agentic-harness.rollover.carried-model");
}

/**
 * Whether a session is on no model it could answer with: none, or
 * pi's placeholder.
 */
export function hasNoModel(model: { provider: string } | undefined): boolean {
	return !model || model.provider === NO_PROVIDER;
}

/**
 * Leave what a session runs on for the log it is switching to. A
 * session on no model carries nothing, so the fresh one is left to pi.
 */
export function carryModel(carried: CarriedModel): void {
	if (hasNoModel({ provider: carried.provider })) carry().clear();
	else carry().set(carried);
}

/** The model a log chose last, and the thinking level it set last. */
export interface ChosenModel {
	/** The model's provider, as pi names it. */
	readonly provider: string;
	/** The model's id within its provider. */
	readonly modelId: string;
	/** The thinking level, when the log ever set one. */
	readonly thinkingLevel?: ThinkingLevel;
}

const THINKING_LEVELS: readonly string[] = [
	"off",
	"minimal",
	"low",
	"medium",
	"high",
	"xhigh",
	"max",
];

function isThinkingLevel(value: unknown): value is ThinkingLevel {
	return typeof value === "string" && THINKING_LEVELS.includes(value);
}

/**
 * The model a branch of a log last chose, and the thinking level it
 * last set, read from its `model_change` and `thinking_level_change`
 * entries. The log stays right when a running session loses its model,
 * so it is what a session on no model is set back to. Answers nothing
 * when the branch never chose a model.
 */
export function modelOfBranch(
	branch: readonly object[],
): ChosenModel | undefined {
	let chosen: { provider: string; modelId: string } | undefined;
	let thinkingLevel: ThinkingLevel | undefined;
	for (const entry of branch) {
		if (!("type" in entry)) continue;
		if (
			entry.type === "model_change" &&
			"provider" in entry &&
			"modelId" in entry &&
			typeof entry.provider === "string" &&
			typeof entry.modelId === "string" &&
			!hasNoModel({ provider: entry.provider })
		) {
			chosen = { provider: entry.provider, modelId: entry.modelId };
		}
		if (
			entry.type === "thinking_level_change" &&
			"thinkingLevel" in entry &&
			isThinkingLevel(entry.thinkingLevel)
		) {
			thinkingLevel = entry.thinkingLevel;
		}
	}
	if (!chosen) return undefined;
	return thinkingLevel ? { ...chosen, thinkingLevel } : chosen;
}

/**
 * Keep how a provider authenticated while it works, for the session's
 * life (the process on pi), so auth lost later can be put back. On 6 November a rolled
 * session came up on its model, yet its first call, 93 minutes later,
 * failed with "Provider is not configured".
 */
function knownAuth(): Map<string, CarriedAuth> {
	return sessionSlot(
		"agentic-harness.rollover.known-auth",
		undefined,
		() => new Map(),
	);
}

/** Keep the current conversation's provider auth across reload and rollover. */
export function rememberAuth(provider: string, auth: CarriedAuth): void {
	knownAuth().set(provider, auth);
}

/** How a provider last authenticated while it worked, if it ever did. */
export function rememberedAuth(provider: string): CarriedAuth | undefined {
	return knownAuth().get(provider);
}

/** Forget every provider's auth, for tests. */
export function forgetAuth(): void {
	knownAuth().clear();
}

/**
 * Take what was carried for the log at `path`, leaving nothing behind.
 * Answers nothing when nothing was carried, or it was for another log:
 * a carry the switch never reached is no one's to take.
 */
export function takeCarriedModel(
	path: string | undefined,
): CarriedModel | undefined {
	const cell = carry();
	const carried = cell.get();
	cell.clear();
	if (!carried || !path || carried.path !== path) return undefined;
	return carried;
}
