/**
 * Rollover in a multi-session host: a conversation's auth is put back
 * into its own environment rather than the process's, and rolling over
 * is the host's to do, so it never happens from inside a conversation.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	AUTH_PUT_BACK,
	HOSTED_ROLLOVER,
	MODEL_NOT_SET_BACK,
	restoreModelBeforeTurn,
	rollOverNow,
	rollsOver,
} from "../../../extensions/rollover-workflow/index.ts";
import { installConversationEnv } from "../../../host/engine/process-env.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import { scrubbedMark } from "../../../lib/internal/secrets/words.ts";
import {
	forgetAuth,
	rememberAuth,
} from "../../../lib/internal/session/carried-model.ts";
import { installTestHost } from "../../support/session-host.ts";

/** The variable the provider's key names, never set by anything else. */
const KEY = "ROLLOVER_HOSTED_TEST_KEY";
/** A variable a provider's key names, called nothing a secret is called. */
const PLAIN = "ROLLOVER_HOSTED_TEST_WORD";
const PROVIDER = "proxied";
/**
 * A key shaped as a credential's but as no kind's, so it is known only
 * where something says it holds one.
 */
const SHAPELESS = "q7Z2x9LmP4vR8tK1wB6nY3cJ5hD0sF";
/** One that parts, as base64 can, into a piece too short to be one. */
const SHAPELESS_PARTS = "q7Z2x9Lm/P4vR8tK1+wB6nY3cJ5hD0sF=";

/** A conversation on a model whose provider pi can no longer find auth for. */
function conversation(id: string) {
	const entries: { type: string; data: unknown }[] = [];
	const pi = {
		setModel: async () => true,
		getThinkingLevel: () => "high" as const,
		setThinkingLevel: () => {},
		appendEntry: (type: string, data: unknown) => {
			entries.push({ type, data });
		},
		events: createEventBus(),
		registerProvider: () => {},
	};
	const ctx = {
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => `/sessions/${id}.jsonl`,
			getBranch: () => [],
		},
		model: { provider: PROVIDER, id: "faux-1" },
		modelRegistry: {
			getProviderAuth: async () => undefined,
			getRegisteredProviderConfig: () => undefined,
			getProviderAuthStatus: () => ({}),
		},
		hasUI: true,
		ui: { notify: () => {} },
	};
	// Only what setting a model back reads of pi and the context.
	return {
		pi: pi as unknown as Parameters<typeof restoreModelBeforeTurn>[0],
		ctx: ctx as unknown as Parameters<typeof restoreModelBeforeTurn>[1] &
			Parameters<typeof rollOverNow>[1],
		entries,
	};
}

/**
 * A conversation on no model whose log chose one pi keeps refusing,
 * and whose provider's auth fails to settle with `fault`. Answers why
 * its tell says it could not set the model back.
 */
async function refusedWhy(
	id: string,
	fault: string,
	registered?: { apiKey?: string; headers?: Record<string, string> },
): Promise<unknown> {
	const entries: { type: string; data: unknown }[] = [];
	const pi = {
		setModel: async () => false,
		getThinkingLevel: () => "high" as const,
		setThinkingLevel: () => {},
		appendEntry: (type: string, data: unknown) => {
			entries.push({ type, data });
		},
		events: createEventBus(),
		registerProvider: () => {},
	};
	const ctx = {
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => `/sessions/${id}.jsonl`,
			getBranch: () => [
				{ type: "model_change", provider: PROVIDER, modelId: "faux-1" },
			],
		},
		model: undefined,
		modelRegistry: {
			find: () => ({ provider: PROVIDER, id: "faux-1" }),
			refresh: () => Promise.reject(new Error(fault)),
			getProviderAuthStatus: () => ({ configured: false }),
			getRegisteredProviderConfig: () => registered,
		},
		hasUI: false,
		ui: { notify: () => {} },
	};
	await withSession(id, () =>
		restoreModelBeforeTurn(
			pi as unknown as Parameters<typeof restoreModelBeforeTurn>[0],
			ctx as unknown as Parameters<typeof restoreModelBeforeTurn>[1],
		),
	);
	const told = entries.find((entry) => entry.type === MODEL_NOT_SET_BACK);
	const data = told?.data;
	return typeof data === "object" && data !== null && "why" in data
		? data.why
		: undefined;
}

/** Why a tell says pi refused, ahead of why settling failed. */
const REFUSED =
	'its provider has no auth configured ({"configured":false}); settling it failed: ';

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	forgetAuth();
	delete process.env[KEY];
	delete process.env[PLAIN];
});

describe("rollover in a host", () => {
	it("puts a conversation's auth back in its own environment only", async () => {
		const test = installTestHost();
		dispose = test.dispose;
		const a = conversation("a");
		await withSession("a", async () => {
			rememberAuth(PROVIDER, { variables: { [KEY]: "secret-a" } });
			await restoreModelBeforeTurn(a.pi, a.ctx);
		});
		expect(test.host.env("a").get(KEY), "A's key is back in A").toBe(
			"secret-a",
		);
		expect(test.host.env("b").get(KEY), "B is given nothing of A's").toBe(
			undefined,
		);
		expect(process.env[KEY], "the process is given nothing").toBe(undefined);
		expect(
			a.entries.find((entry) => entry.type === AUTH_PUT_BACK)?.data,
		).toMatchObject({ put: [KEY] });
	});

	it("scrubs the conversation's own key from why settling its auth failed", async () => {
		const test = installTestHost();
		dispose = test.dispose;
		test.host.env("a").set(KEY, SHAPELESS);

		const why = await refusedWhy("a", `its tool printed ${SHAPELESS}`);

		expect(why).toBe(`${REFUSED}its tool printed ${scrubbedMark(KEY)}`);
	});

	it("scrubs it through the host's own view of process.env", async () => {
		const test = installTestHost();
		dispose = test.dispose;
		test.host.env("a").set(KEY, SHAPELESS);
		const restore = installConversationEnv(test.host);

		const why = await refusedWhy("a", `its tool printed ${SHAPELESS}`).finally(
			restore,
		);

		expect(why).toBe(`${REFUSED}its tool printed ${scrubbedMark(KEY)}`);
	});

	it("scrubs the host's key when the conversation holds another under its name", async () => {
		const test = installTestHost();
		dispose = test.dispose;
		// A key the host's view reads from the host's own environment even
		// inside a conversation, which holds another of its own under it.
		const name = "PI_PROXY_API_KEY";
		const before = process.env[name];
		let restore = () => {};
		let why: unknown;
		try {
			process.env[name] = SHAPELESS;
			test.host.env("a").set(name, "n4Wq8Rt2Yp6Lk0Jh3Gf5Ds9Az1Xc7V");
			restore = installConversationEnv(test.host);
			why = await refusedWhy("a", `its tool printed ${SHAPELESS}`);
		} finally {
			// The host's real proxy key goes back whatever threw, so no later
			// test in this worker runs with the made-up one.
			restore();
			if (before === undefined) delete process.env[name];
			else process.env[name] = before;
		}

		expect(why).toBe(`${REFUSED}its tool printed ${scrubbedMark(name)}`);
	});

	it("never rolls over, by itself or when asked", async () => {
		const test = installTestHost();
		dispose = test.dispose;
		const a = conversation("a");
		expect(rollsOver(a.ctx, { PI_ROLLOVER: "on" })).toBe("off");
		const said = await withSession("a", () =>
			rollOverNow(a.pi as Parameters<typeof rollOverNow>[0], a.ctx),
		);
		expect(said).toBe(HOSTED_ROLLOVER);
	});
});

describe("why settling auth failed, on plain pi", () => {
	it("scrubs a key before cutting the reason, so no part of it is said", async () => {
		const lead = "x".repeat(150);
		const fault = `${lead} sk-ant-${"a1B2".repeat(8)}`;

		const why = await refusedWhy("a", fault);

		expect(why).toBe(
			`${REFUSED}${`${lead} ${scrubbedMark("Anthropic key")}`.slice(0, 160)}`,
		);
	});

	it("scrubs a key its provider's key names, whatever its variable is called", async () => {
		process.env[PLAIN] = SHAPELESS;

		const why = await refusedWhy("a", `its tool printed ${SHAPELESS}`, {
			apiKey: `$${PLAIN}`,
		});

		expect(why).toBe(`${REFUSED}its tool printed ${scrubbedMark(PLAIN)}`);
	});

	it.each([
		["a literal key", { apiKey: SHAPELESS }],
		["a bearer header", { headers: { authorization: `Bearer ${SHAPELESS}` } }],
		["a cookie", { headers: { cookie: `session=${SHAPELESS_PARTS}; Path=/` } }],
		["an address", { headers: { via: `https://u:${SHAPELESS_PARTS}@proxy` } }],
		["a key with a slash and an equals", { apiKey: SHAPELESS_PARTS }],
	])(
		"scrubs a key written into its provider's config as %s, whole",
		async (_, registered) => {
			const written = JSON.stringify(registered);
			const key = written.includes(SHAPELESS_PARTS)
				? SHAPELESS_PARTS
				: SHAPELESS;
			const why = await refusedWhy("a", `its tool printed ${key}`, registered);

			// Base64's padding is no part of a key, and a word ends at an equals.
			expect(String(why)).toContain(
				`${REFUSED}its tool printed ${scrubbedMark("credential")}`,
			);
			expect(String(why), "no part of the key is said").not.toMatch(
				/q7Z2|hD0sF/,
			);
		},
	);

	it.each([
		["after a name's equals", `session=${SHAPELESS_PARTS};`, "session="],
		["as an address's user", `https://u:${SHAPELESS_PARTS}@proxy`, ""],
	])("scrubs a key printed %s whole", async (_, printed, kept) => {
		const why = await refusedWhy("a", `its tool printed ${printed}`);

		expect(String(why)).toContain(`its tool printed ${kept}`);
		expect(String(why), "no part of the key is said").not.toMatch(/q7Z2|hD0sF/);
	});

	it("says a command its provider's config names when the command fails", async () => {
		const command = "!op read op://Private/Anthropic/credential";
		const fault = "op: could not read op://Private/Anthropic/credential";

		const why = await refusedWhy("a", fault, { apiKey: command });

		expect(why).toBe(`${REFUSED}${fault}`);
	});

	it.each([
		["a slash and an equals", SHAPELESS_PARTS],
		["pieces each too short to be one", "abcd1234/efgh5678:ij"],
	])("scrubs a remembered key whole that holds %s", async (_, key) => {
		rememberAuth(PROVIDER, { variables: { [PLAIN]: key } });

		const why = await refusedWhy("a", `its tool printed ${key}`);

		expect(why).toBe(`${REFUSED}its tool printed ${scrubbedMark(PLAIN)}`);
	});

	it("scrubs a remembered key printed apart from its scheme", async () => {
		rememberAuth(PROVIDER, { variables: { [PLAIN]: `Bearer ${SHAPELESS}` } });

		const why = await refusedWhy("a", `its tool printed ${SHAPELESS}`);

		expect(why).toBe(`${REFUSED}its tool printed ${scrubbedMark(PLAIN)}`);
	});

	it("leaves a short value its provider's headers name in the reason", async () => {
		process.env[PLAIN] = "1";

		const why = await refusedWhy("a", "its gateway answered 401", {
			headers: { "x-version": `$${PLAIN}` },
		});

		expect(why).toBe(`${REFUSED}its gateway answered 401`);
	});

	it("says the first line with words on it", async () => {
		const why = await refusedWhy("a", "\n  \nthe key's tool went away\nmore");

		expect(why).toBe(`${REFUSED}the key's tool went away`);
	});
});

describe("rollover on plain pi", () => {
	it("puts auth back in the process's environment, as before", async () => {
		const a = conversation("a");
		rememberAuth(PROVIDER, { variables: { [KEY]: "secret" } });
		await restoreModelBeforeTurn(a.pi, a.ctx);
		expect(process.env[KEY], "the key is back in the process").toBe("secret");
	});
});
