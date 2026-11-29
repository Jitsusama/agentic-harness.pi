/**
 * How long this process's own fetch waits on a server, so a model call
 * waits as long as its provider's SDK says rather than as long as Node's
 * fetch does.
 *
 * pi's model calls go through Node's built-in fetch, whose dispatcher
 * gives up on a server that has sent no headers after 300 seconds, and
 * on a stream gone quiet for as long. The Anthropic SDK waits 10 minutes.
 * A call to a busy model that took longer than five minutes to start
 * answering was cut by the client, not refused by anyone: on 29
 * November, 371 of optimus's lends to rooms ended that way in under an
 * hour, every one at about 300 seconds with nothing read (KP0L6A).
 * Measured on Node 24.22.3: a fetch to a server that never answers fails
 * at 301.5 s with UND_ERR_HEADERS_TIMEOUT.
 *
 * Laid once a process, for every fetch in it, so a hosted conversation, a
 * subagent and a plain pi wait alike. Where Node was asked to send fetch
 * through the environment's proxy (`NODE_USE_ENV_PROXY`), the dispatcher
 * laid does the same, so a proxy that was used still is; where not, a
 * proxy variable is not taken up.
 */
import { Agent, EnvHttpProxyAgent, setGlobalDispatcher } from "undici";
import { processGlobal } from "./process/process-global.ts";

/**
 * How long a fetch waits for a server's headers, and between two pieces
 * of its answer: past the 10 minutes a provider's SDK waits for a call,
 * so the SDK's own timeout is the one that ends a slow call, and says so.
 */
export const PATIENCE_MS = 15 * 60 * 1000;

/**
 * Give this process's fetch `wait` (by default {@link PATIENCE_MS}) to
 * wait on a server, once: a later call, as each extension load makes,
 * leaves it as it is.
 */
export function waitOnSlowServers(
	env: NodeJS.ProcessEnv = process.env,
	wait: number = PATIENCE_MS,
): void {
	// Kept for the process, not the module: each extension load is a
	// module of its own.
	const laid = processGlobal("patient-fetch", () => ({ done: false }));
	if (laid.done) return;
	laid.done = true;
	const patience = { headersTimeout: wait, bodyTimeout: wait };
	setGlobalDispatcher(
		viaProxy(env) ? new EnvHttpProxyAgent(patience) : new Agent(patience),
	);
}

/** Whether Node was asked to send fetch through the environment's proxy. */
function viaProxy(env: NodeJS.ProcessEnv): boolean {
	const asked = env.NODE_USE_ENV_PROXY;
	return asked !== undefined && asked !== "" && asked !== "0";
}
