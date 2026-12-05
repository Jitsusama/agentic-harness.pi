/**
 * The priority workflow's guard on an `elsewhere run` that would run on
 * the person's own machine: refused every time, naming a room, asked of
 * elsewhere once a kind before it is judged, left alone on any other
 * machine, and waved through when the person turns it off.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it } from "vitest";
import {
	type ElsewhereAsked,
	refuseElsewhereHere,
} from "../../../extensions/priority-workflow/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import { GUARDS } from "../../../lib/internal/guardian/guards.ts";

type Verdict = { block?: boolean; reason?: string } | undefined;
type Handler = (event: unknown, ctx: { cwd: string }) => Promise<Verdict>;

/** A session on `quest`, or on none, with elsewhere placing every kind `far`. */
function asking(far: boolean | "fails", quest: string | null = "QEST-1") {
	const asked: string[] = [];
	const answers: ElsewhereAsked = {
		quest: () => quest ?? undefined,
		placedFar: async (kind, of) => {
			asked.push(`${kind} for ${of}`);
			if (far === "fails") throw new Error("elsewhere gave no answer");
			return far;
		},
	};
	return { asked, answers };
}

function guard(machine: string, answers: ElsewhereAsked): Handler {
	let handler: Handler | undefined;
	const pi = {
		on: (_name: string, fn: Handler) => {
			handler = fn;
		},
	} as unknown as Pick<ExtensionAPI, "on">;
	refuseElsewhereHere(pi, machine, answers);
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
const RUN = bash("elsewhere run harness-check -- pnpm typecheck");

beforeEach(() => restoreSessionModes({}));

describe("an elsewhere run on the person's machine", () => {
	it("is refused every time where elsewhere places it here, naming a room", async () => {
		const { asked, answers } = asking(false);
		const handler = guard("optimus", answers);

		for (const _ of [1, 2]) {
			const verdict = await handler(RUN, HERE);
			expect(verdict).toMatchObject({ block: true });
			expect(verdict?.reason).toContain("bash scripts/lent-check.sh");
		}
		expect(asked, "asked each time, for the session's quest").toEqual([
			"harness-check for QEST-1",
			"harness-check for QEST-1",
		]);
	});

	it("goes ahead where elsewhere places it on another machine", async () => {
		expect(
			await guard("optimus", asking(true).answers)(RUN, HERE),
		).toBeUndefined();
	});

	it("is refused when elsewhere gives no answer, as placed here", async () => {
		const verdict = await guard("optimus", asking("fails").answers)(RUN, HERE);

		expect(verdict).toMatchObject({ block: true });
		expect(verdict?.reason).toContain("mycelium places a harness-check job");
	});

	it("is refused on no quest, asking elsewhere nothing", async () => {
		const { asked, answers } = asking(true, null);

		const verdict = await guard("optimus", answers)(RUN, HERE);

		expect(verdict?.reason).toContain("this session is on no quest");
		expect(asked).toEqual([]);
	});

	it("goes ahead on another machine, asking elsewhere nothing", async () => {
		const { asked, answers } = asking(false);

		expect(
			await guard("v2s-gcp-provider-pur3w9", answers)(
				bash("elsewhere run harness-check --here -- pnpm typecheck"),
				HERE,
			),
		).toBeUndefined();
		expect(asked).toEqual([]);
	});

	it("leaves every other command alone, asking elsewhere nothing", async () => {
		const { asked, answers } = asking(false);

		expect(
			await guard("optimus", answers)(bash("git status"), HERE),
		).toBeUndefined();
		expect(asked).toEqual([]);
	});

	it("goes ahead when the person turns the guard off", async () => {
		setSessionMode(GUARDS.elsewhereHere.name, "off");

		expect(
			await guard("optimus", asking(false).answers)(RUN, HERE),
		).toBeUndefined();
	});
});
