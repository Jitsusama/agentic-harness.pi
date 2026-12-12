/**
 * A launcher's settings variable as one hosted conversation's launch
 * says it.
 *
 * A launcher may write one variable once per pi it starts, saying how
 * that pi was launched, which its own tools copy into each request's
 * context as harness_settings. The host holds no name for it: its
 * settings name the variable (service/settings.ts), and a host told
 * none writes none.
 *
 * A shared host is launched once but opens many conversations, each
 * attended or in the background, fresh or resumed, some naming their
 * model. So the
 * engine builds each conversation's value from the host's own, saying
 * what differs for that conversation and keeping what the host's launch
 * checked (the router opt-out, the saved reasoning, what config was
 * read), which holds for every conversation it runs.
 *
 * The engine passes the version of the pi it loaded: the host runs pi
 * from its own pinned install, and the harness's production install
 * carries none, so nothing here may import pi.
 */

import { isRecord } from "../../lib/internal/record.ts";

/** What the host knows of a conversation, whatever opened it. */
export interface HarnessTraits {
	readonly attended: boolean;
}

/** What the engine knows of the pi it runs conversations on. */
export interface HarnessEngine {
	readonly version: string;
}

/** The request that brought a conversation into the host, as far as this reads it. */
export type HarnessRequest =
	| {
			readonly op: "open";
			readonly model?: unknown;
			readonly thinkingLevel?: string;
	  }
	| { readonly op: "adopt" };

/**
 * What a conversation starts with under the launcher's settings
 * `variable`: its own launch said there, built on the value the host's
 * environment holds under it. Nothing where the host was told no
 * variable.
 */
export function launchSettings(
	variable: string | undefined,
	env: Readonly<Record<string, string | undefined>>,
	traits: HarnessTraits,
	request: HarnessRequest | undefined,
	engine: HarnessEngine,
): Readonly<Record<string, string>> {
	if (variable === undefined) return {};
	return {
		[variable]: harnessSettings(env[variable], traits, request, engine),
	};
}

/**
 * The conversation's launch settings, from the host's value
 * (if any), its traits, the request that brought it in and the pi the
 * engine runs it on. With no request the host is carrying it on from
 * before a restart, so the model and reasoning sources stay as the
 * host's value says them.
 */
export function harnessSettings(
	base: string | undefined,
	traits: HarnessTraits,
	request: HarnessRequest | undefined,
	engine: HarnessEngine,
): string {
	const host = parsed(base);
	const settings: Record<string, unknown> = {
		...host,
		v: "1",
		harness: "pi",
		// The pi the host runs the conversation on, whatever launched the host.
		harness_version: engine.version,
		surface: traits.attended ? "interactive" : "background",
		launch_mode: launchMode(request),
	};
	if (request?.op === "open") {
		settings.model_source = request.model === undefined ? "default" : "cli";
		settings.reasoning_source =
			request.thinkingLevel === undefined ? "default" : "cli";
	}
	return JSON.stringify(sorted(settings));
}

function launchMode(request: HarnessRequest | undefined): string {
	if (request === undefined) return "restore";
	return request.op === "open" ? "fresh" : "resume";
}

/** The host's value as an object, or nothing when it is missing or not one. */
function parsed(base: string | undefined): Record<string, unknown> {
	if (!base) return {};
	try {
		const value: unknown = JSON.parse(base);
		return isRecord(value) ? value : {};
	} catch {
		// A value the launcher didn't write is no base; the conversation's
		// own traits still say how it was launched.
		return {};
	}
}

/** Keys in order, as the launcher writes them, so equal settings read alike. */
function sorted(settings: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(settings).sort(([a], [b]) => a.localeCompare(b, "en")),
	);
}
