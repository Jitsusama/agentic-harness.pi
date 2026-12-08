/**
 * The priority workflow's guard on a World build on the person's own
 * machine: a plain Nix build of one attribute is sent to a lent
 * builder in its place, any other is refused every time, naming where
 * it goes, left alone on any other machine, and waved through when the
 * person turns it off.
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
type Said = { content: { type: string; text: string }[] } | undefined;

/** The guard's handlers on `machine`, by the event each hears. */
function handlers(machine: string): Map<string, Handler> {
	const heard = new Map<string, Handler>();
	const pi = {
		on: (name: string, fn: Handler) => {
			heard.set(name, fn);
		},
	} as unknown as Pick<ExtensionAPI, "on">;
	refuseWorldBuildsHere(pi, machine);
	return heard;
}

function guard(machine: string): Handler {
	const handler = handlers(machine).get("tool_call");
	if (!handler) throw new Error("no tool_call handler registered");
	return handler;
}

const IN_WORLD = { cwd: join(homedir(), "world", "trees", "fix", "src") };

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
		expect(await handler(bash("nix flake check"), IN_WORLD)).toMatchObject({
			block: true,
		});
		expect(await handler(bash("nix flake check"), HERE)).toBeUndefined();
	});

	it("sends a plain Nix build of one attribute to a lent builder, and says so on its result", async () => {
		const heard = handlers("optimus");
		const call = bash("nix build .#x");

		const verdict = await heard.get("tool_call")?.(call, IN_WORLD);
		const said = (await heard.get("tool_result")?.(
			{ toolCallId: "t1", content: [{ type: "text", text: "built" }] },
			IN_WORLD,
		)) as Said;

		expect(verdict, "not refused").toBeUndefined();
		expect(call.input.command).toBe(
			'drv=$(nix eval --raw .#x.drvPath) && nix-offload there "$drv^*"',
		);
		expect(said?.content.map(({ text }) => text)).toEqual([
			"built",
			"Run as a build on a lent builder, in place of `nix build .#x`, which would have built World on optimus, the person's own machine: the attribute's derivation is evaluated here and handed to `nix-offload there`. Nothing is built here and no ./result link is made; `--print-out-paths` brings what was built into this machine's store and prints where.",
		]);
	});

	it("leaves a build it sends nowhere as written, and says nothing on its result", async () => {
		const heard = handlers("optimus");
		const call = bash("nix build .#x");

		await heard.get("tool_call")?.(call, HERE);

		expect(call.input.command).toBe("nix build .#x");
		expect(
			await heard.get("tool_result")?.({ toolCallId: "t1", content: [] }, HERE),
		).toBeUndefined();
	});

	it("refuses one it can't send every time, ending with what the refusal gives", async () => {
		const handler = guard("optimus");
		for (const _ of [1, 2]) {
			const verdict = await handler(bash("nix build .#x .#y"), IN_WORLD);
			expect(verdict?.reason).toMatch(
				/\nWhat this gives: the person's own machine keeps its cores and its home line for their programs\. A plain `nix build FLAKE#ATTRIBUTE` of one attribute is sent to a lent builder for you\.$/,
			);
		}
	});

	it("refuses every Nix build where the guard is set to block, naming the way past", async () => {
		setSessionMode(GUARDS.worldBuildHere.name, "block");
		const call = bash("nix build .#x");

		const verdict = await guard("optimus")(call, IN_WORLD);

		expect(verdict?.reason).toMatch(
			/nix-offload there[\s\S]*\nThe guard is set to block, so nothing is sent for you\. The person can set it with `\/guards world-build-here redirect`, or turn it off\.$/,
		);
		expect(call.input.command).toBe("nix build .#x");
	});

	it("runs a Nix build as written when the person turns the guard off", async () => {
		setSessionMode(GUARDS.worldBuildHere.name, "off");
		const call = bash("nix build .#x");

		expect(await guard("optimus")(call, IN_WORLD)).toBeUndefined();
		expect(call.input.command).toBe("nix build .#x");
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
