/**
 * A secret's ask in a session started with no person: refused at
 * once, since the ask is a want nobody reads and its wait would run
 * out its whole bound on an answer that can't come.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import secretRunWorkflow from "../../../extensions/secret-run-workflow/index.ts";
import {
	forgetNoPerson,
	learnNoPerson,
	NO_PERSON,
} from "../../../lib/internal/session/no-person.ts";
import { fakePi } from "../../support/fake-pi.ts";

/** What secret_run answers a call, and whether as an error. */
async function asked(): Promise<{ text: string; isError: boolean }> {
	const pi = fakePi();
	secretRunWorkflow(pi);
	const tool = pi.recorded.tools.find((one) => one.name === "secret_run");
	if (!tool) throw new Error("secret_run is not registered");
	// Refused before it reads its context, so none is handed.
	const result = (await tool.execute(
		"t1",
		{ item: "op://vault/item/field", argv: ["true"], why: "to sign in" },
		undefined,
		undefined,
		{} as never,
	)) as { content: { text: string }[]; isError?: boolean };
	return {
		text: result.content[0]?.text ?? "",
		isError: result.isError === true,
	};
}

beforeEach(async () => {
	forgetNoPerson();
	await learnNoPerson(
		{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
		async () => true,
	);
});

afterEach(() => {
	forgetNoPerson();
});

describe("a secret's ask where there is no person", () => {
	it("is refused at once, saying nobody is there and what to do", async () => {
		const answer = await asked();

		expect(answer.text).toContain(NO_PERSON);
		expect(answer.isError, "a refusal").toBe(true);
	});
});
