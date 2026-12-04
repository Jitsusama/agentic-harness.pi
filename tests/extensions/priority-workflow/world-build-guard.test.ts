/**
 * The priority workflow's guard on a World build on the person's own
 * machine: refused every time, naming where it goes, left alone on any
 * other machine, and waved through when the person turns it off.
 */

import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it } from "vitest";
import { refuseWorldBuildsHere } from "../../../extensions/priority-workflow/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import { GUARDS } from "../../../lib/internal/guardian/guards.ts";

type Verdict = { block?: boolean; reason?: string } | undefined;
type Handler = (event: unknown, ctx: { cwd: string }) => Promise<Verdict>;

function guard(machine: string): Handler {
	let handler: Handler | undefined;
	const pi = {
		on: (_name: string, fn: Handler) => {
			handler = fn;
		},
	} as unknown as Pick<ExtensionAPI, "on">;
	refuseWorldBuildsHere(pi, machine);
	if (!handler) throw new Error("no tool_call handler registered");
	return handler;
}

const bash = (command: string) => ({
	type: "tool_call",
	toolName: "bash",
	toolCallId: "t1",
	input: { command },
});

const HERE = { cwd: "/tmp" };

beforeEach(() => restoreSessionModes({}));

describe("a World build on the person's machine", () => {
	it("is refused every time, naming a room", async () => {
		const handler = guard("optimus");
		const command = bash("tec build //areas/tools/x:y");
		for (const _ of [1, 2]) {
			const verdict = await handler(command, HERE);
			expect(verdict).toMatchObject({ block: true });
			expect(verdict?.reason).toContain("mesh_sprout");
		}
	});

	it("reads a Nix build from where the session stands, under the home it runs in", async () => {
		const handler = guard("optimus");
		const inWorld = { cwd: join(homedir(), "world", "trees", "fix", "src") };
		expect(await handler(bash("nix build .#x"), inWorld)).toMatchObject({
			block: true,
		});
		expect(await handler(bash("nix build .#x"), HERE)).toBeUndefined();
	});

	it("goes ahead on another machine", async () => {
		expect(
			await guard("v2s-gcp-provider-pur3w9")(bash("tec build //a:b"), HERE),
		).toBeUndefined();
	});

	it("goes ahead when the person turns the guard off", async () => {
		setSessionMode(GUARDS.worldBuildHere.name, "off");
		expect(
			await guard("optimus")(bash("tec build //a:b"), HERE),
		).toBeUndefined();
	});
});
