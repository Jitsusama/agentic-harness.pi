/**
 * The mesh's two roads to the person, `mesh_wait` and `show_person`,
 * in a session started with no person: refused before anything is
 * kept, on the mesh or off it.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerTools } from "../../../extensions/mesh-workflow/tools.ts";
import {
	forgetNoPerson,
	learnNoPerson,
	NO_PERSON,
} from "../../../lib/internal/session/no-person.ts";

interface Tool {
	name: string;
	execute: (
		id: string,
		params: unknown,
	) => Promise<{ content: { type: string; text: string }[] }>;
}

/** What a tool of the mesh's answers a call, through a pi off the mesh. */
async function called(name: string, params: unknown): Promise<string> {
	const tools = new Map<string, Tool>();
	const pi = {
		registerTool: (tool: Tool) => tools.set(tool.name, tool),
		on: () => undefined,
		sendMessage: () => undefined,
		events: { on: () => () => {}, emit: () => {} },
	};
	// The fake implements only what registerTools calls.
	registerTools(pi as unknown as ExtensionAPI, () => undefined);
	const result = await tools.get(name)?.execute("t1", params);
	return result?.content[0]?.text ?? "";
}

const WAIT = {
	id: "login",
	title: "Sign in to the registry",
	why: "Only the person has the account",
	minutes: 2,
};

const LOOK = {
	kind: "page",
	target: "https://example.test/page",
	title: "The page",
	happened: "The page was drawn.",
	matters: "It shows what was found.",
	act: "Just See",
};

beforeEach(() => {
	forgetNoPerson();
});

afterEach(() => {
	forgetNoPerson();
});

describe("the mesh's roads to the person where there is none", () => {
	beforeEach(async () => {
		await learnNoPerson(
			{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
			async () => true,
		);
	});

	it("refuses a wait laid on the person", async () => {
		expect(await called("mesh_wait", WAIT)).toContain(NO_PERSON);
	});

	it("refuses a look laid for the person", async () => {
		expect(await called("show_person", LOOK)).toContain(NO_PERSON);
	});

	// What stands from before the word was learnt can still be cleared.
	it("leaves a look's taking back as it was, since it reaches nobody", async () => {
		expect(
			await called("show_person", { ...LOOK, withdraw: true }),
		).not.toContain(NO_PERSON);
	});

	it("leaves a wait's settling as it was, since it reaches nobody", async () => {
		expect(
			await called("mesh_wait", { id: "login", done: true }),
		).not.toContain(NO_PERSON);
	});

	it("leaves a message to a peer as it was", async () => {
		expect(
			await called("mesh_send", { intent: "fyi", text: "hello" }),
		).not.toContain(NO_PERSON);
	});
});

describe("the mesh's roads to the person where one may be", () => {
	it.each([
		["mesh_wait", WAIT],
		["show_person", LOOK],
	])("answer %s as before", async (name, params) => {
		const text = await called(name, params);

		expect(text).not.toContain(NO_PERSON);
		expect(text).toContain("not on the mesh");
	});
});
