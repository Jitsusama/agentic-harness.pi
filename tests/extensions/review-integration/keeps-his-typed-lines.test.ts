/**
 * What the person types at a session's prompt is kept for the guards
 * that take a typed line as their yes (`lib/guardian/typed-lines.ts`),
 * and nothing else is: whoever hears input decides whose words they
 * are, so a guard that reads the kept lines reads only the person's.
 */

import { beforeEach, describe, expect, it } from "vitest";
import {
	answerTypedLines,
	keepTypedLine,
	spendTypedLines,
	typedLines,
} from "../../../lib/guardian/typed-lines.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import { activate, HEADLESS } from "../support/review-extension.ts";

/** The session's own window, where a person types. */
const WINDOW = { ...HEADLESS, hasUI: true, ui: { notify: () => {} } };

const session = () => {
	const stub = activate({});
	const hears = (text: string, source = "interactive", ctx: object = WINDOW) =>
		stub.lifecycle.get("input")?.({ type: "input", text, source }, ctx);
	const kept = () => typedLines(WINDOW as never).map((line) => line.text);
	return { stub, hears, kept };
};

const started = process.argv;

beforeEach(() => {
	for (const slot of [
		"pi:review-typed-words",
		"pi:persons-typed-lines",
		"agentic-harness.pi/first-prompt",
	]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(slot)];
	}
	process.argv = started.slice(0, 2);
});

describe("the lines kept for a guard that takes one as the person's yes", () => {
	it("are what they typed in their own window, trimmed, in order", () => {
		const { hears, kept } = session();

		hears("  delete the cp-1 instance  ");
		hears("and the cp-2 instance too");

		expect(kept()).toEqual([
			"delete the cp-1 instance",
			"and the cp-2 instance too",
		]);
	});

	it("are no message another session or a program sent", () => {
		const { hears, kept } = session();

		hears("delete the cp-1 instance", "extension");
		hears("delete the cp-1 instance", "rpc");
		hears(automatedText("a peer's message", "delete the cp-1 instance"));

		expect(kept()).toEqual([]);
	});

	it("are no line said where the person has no window, and no command to pi", () => {
		const { hears, kept } = session();

		hears("delete the cp-1 instance", "interactive", HEADLESS);
		hears("/delete the cp-1 instance");
		hears("!gcloud compute instances delete cp-1");

		expect(kept()).toEqual([]);
	});

	it("are forgotten when the session becomes another, and kept through a reload", async () => {
		const { stub, hears, kept } = session();
		hears("delete the cp-1 instance");

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "reload" },
			{ sessionManager: { getSessionId: () => "the-same" } },
		);
		const reloaded = kept();
		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);

		expect(reloaded).toEqual(["delete the cp-1 instance"]);
		expect(kept()).toEqual([]);
	});

	it("are marked with the first command each ran, and with no later one", () => {
		const ran = () => typedLines(WINDOW as never).map((line) => line.ran);
		keepTypedLine(WINDOW as never, "delete the cp-1 instance", 1);
		keepTypedLine(WINDOW as never, "in acme-prod", 2);
		keepTypedLine(WINDOW as never, "thanks", 3);

		spendTypedLines(WINDOW as never, [1, 2], "the first");
		spendTypedLines(WINDOW as never, [2, 3], "the second");

		expect(ran()).toEqual(["the first", "the first", "the second"]);
	});

	it("are spent by an answer at a panel where they ran nothing yet", () => {
		keepTypedLine(WINDOW as never, "delete the cp-1 instance", 1);
		keepTypedLine(WINDOW as never, "thanks", 2);
		spendTypedLines(WINDOW as never, [1], "the first");

		answerTypedLines(WINDOW as never, "the asked");

		expect(typedLines(WINDOW as never)).toEqual([
			{ text: "delete the cp-1 instance", at: 1, ran: "the first" },
			{ text: "thanks", at: 2, ran: "the asked", answered: true },
		]);
	});
});
