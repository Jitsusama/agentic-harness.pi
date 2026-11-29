/**
 * The process's own fetch waits on a slow server as long as it was
 * given, rather than Node's 300 seconds, and is given it once.
 *
 * Node's built-in fetch is what pi's model calls go through, so these
 * cases use it, not undici's own fetch: the patience laid has to reach
 * the fetch nobody passed a dispatcher to. A short wait stands in for
 * the real one, which would take minutes to see run out.
 */

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { EnvHttpProxyAgent, getGlobalDispatcher } from "undici";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	PATIENCE_MS,
	waitOnSlowServers,
} from "../../../lib/internal/patient-fetch.ts";

/** Where undici, Node's fetch among it, keeps the process's dispatcher. */
const DISPATCHER = Symbol.for("undici.globalDispatcher.1");
/** Where patient-fetch keeps whether it has laid its patience. */
const LAID = Symbol.for("patient-fetch");
/** What a case gives the process's fetch to wait, in place of minutes. */
const WAIT_MS = 1000;
/** How long the provider's SDK waits for a call (the Anthropic SDK's). */
const SDK_TIMEOUT_MS = 10 * 60 * 1000;

const place = globalThis as Record<symbol, unknown>;
let before: unknown;
let servers: Server[] = [];

beforeEach(() => {
	before = place[DISPATCHER];
	// Each case lays its own patience as a fresh process would.
	delete place[LAID];
});

afterEach(async () => {
	place[DISPATCHER] = before;
	delete place[LAID];
	await Promise.all(servers.map((s) => new Promise((done) => s.close(done))));
	servers = [];
});

/** A server that sends its headers only after `delayMs`. */
async function slowServer(delayMs: number): Promise<string> {
	const server = createServer((_request, response) => {
		const timer = setTimeout(() => response.end("answered"), delayMs);
		response.on("close", () => clearTimeout(timer));
	});
	servers.push(server);
	await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
	const { port } = server.address() as AddressInfo;
	return `http://127.0.0.1:${port}/`;
}

/** Why a fetch failed, as undici names it, or the answer's text. */
async function fetched(url: string): Promise<string> {
	try {
		return await (await fetch(url)).text();
	} catch (error) {
		const cause = (error as { cause?: { code?: string } }).cause;
		return cause?.code ?? String(error);
	}
}

describe("waitOnSlowServers", () => {
	it("waits on a server past what Node's fetch would, up to the patience given", async () => {
		waitOnSlowServers({}, WAIT_MS);

		expect(await fetched(await slowServer(WAIT_MS / 4))).toBe("answered");
		expect(await fetched(await slowServer(WAIT_MS * 2))).toBe(
			"UND_ERR_HEADERS_TIMEOUT",
		);
	});

	it("leaves the patience first given when asked again, as each extension load asks", async () => {
		waitOnSlowServers({}, WAIT_MS);
		waitOnSlowServers({}, WAIT_MS * 10);

		expect(await fetched(await slowServer(WAIT_MS * 2))).toBe(
			"UND_ERR_HEADERS_TIMEOUT",
		);
	});

	it("sends fetch through the environment's proxy where Node was asked to", () => {
		waitOnSlowServers({ NODE_USE_ENV_PROXY: "1" }, WAIT_MS);

		expect(getGlobalDispatcher()).toBeInstanceOf(EnvHttpProxyAgent);
	});

	it("takes up no proxy variable where Node was not asked to", () => {
		waitOnSlowServers({ NODE_USE_ENV_PROXY: "0" }, WAIT_MS);

		expect(getGlobalDispatcher()).not.toBeInstanceOf(EnvHttpProxyAgent);
	});

	it("waits longer than a provider's SDK does, so the SDK's timeout ends a slow call", () => {
		expect(PATIENCE_MS).toBeGreaterThan(SDK_TIMEOUT_MS);
	});
});
