import { beforeEach, describe, expect, it } from "vitest";
import type {
	CommandGuardian,
	GuardianResult,
} from "../../../lib/guardian/index.ts";
import { registerGuardian } from "../../../lib/guardian/index.ts";
import {
	restoreSessionModes,
	setConfiguredModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { clear, list } from "../../../lib/internal/guardian/registry.ts";

// Derive the pi and result types from registerGuardian's own signature
// so the test never imports the pi package directly (which does not
// resolve cleanly for test files under this tsconfig).
type Pi = Parameters<typeof registerGuardian>[0];
type BashEvent = { input: { command: string } };
type Ctx = { hasUI: boolean };
type Handler = (
	event: BashEvent,
	ctx: Ctx,
) => Promise<{ block?: boolean; reason?: string } | undefined>;

/** A fake pi that captures the tool_call handler registerGuardian installs. */
function captureHandler(): { pi: Pi; handler: () => Handler } {
	let captured: Handler | undefined;
	const pi = {
		on: (event: string, h: Handler) => {
			if (event === "tool_call") captured = h;
		},
	} as unknown as Pi;
	return {
		pi,
		handler: () => {
			if (!captured) throw new Error("no tool_call handler registered");
			return captured;
		},
	};
}

function bashEvent(command: string): BashEvent {
	return {
		type: "tool_call",
		toolCallId: "t1",
		toolName: "bash",
		input: { command },
	} as unknown as BashEvent;
}

function ctx(hasUI: boolean): Ctx {
	return { hasUI };
}

/** A guardian whose three steps are fixed per test. */
function guardian(
	over: Partial<CommandGuardian<string>>,
): CommandGuardian<string> {
	return {
		detect: () => true,
		parse: (c) => c,
		review: async (): Promise<GuardianResult> => undefined,
		...over,
	};
}

beforeEach(() => {
	clear();
	restoreSessionModes({});
	setConfiguredModes({});
	setGuardReportSink(undefined);
});

const declared = {
	name: "t-reg",
	class: "approval" as const,
	description: "",
	defaultMode: "redirect" as const,
};

describe("registerGuardian under the policy", () => {
	it("still reviews a guard that is off, telling it so, so it can report", async () => {
		// Off was silent once, so a person who switched a guard off never
		// saw what it would have said. Now it only steps out of the way.
		const { pi, handler } = captureHandler();
		const modes: unknown[] = [];
		registerGuardian(
			pi,
			guardian({
				review: async (_p, _c, mode) => {
					modes.push(mode);
					return undefined;
				},
			}),
			{ declaration: declared },
		);
		setSessionMode("t-reg", "off");

		const result = await handler()(bashEvent("git commit -m x"), ctx(true));

		expect(result).toBeUndefined();
		expect(modes).toEqual(["off"]);
	});

	it("skips a bypassed guard without detecting", async () => {
		const { pi, handler } = captureHandler();
		let detected = false;
		registerGuardian(
			pi,
			guardian({
				detect: () => {
					detected = true;
					return true;
				},
			}),
			{ declaration: declared, bypass: () => true },
		);

		const result = await handler()(bashEvent("git commit -m x"), ctx(true));

		expect(result).toBeUndefined();
		expect(detected, "a bypassed guard never runs detect").toBe(false);
	});

	it("hands review the guard's mode", async () => {
		const { pi, handler } = captureHandler();
		const modes: unknown[] = [];
		registerGuardian(
			pi,
			guardian({
				review: async (_p, _c, mode) => {
					modes.push(mode);
					return undefined;
				},
			}),
			{ declaration: declared },
		);

		await handler()(bashEvent("git commit -m x"), ctx(true));
		setSessionMode("t-reg", "block");
		await handler()(bashEvent("git commit -m x"), ctx(true));

		expect(modes).toEqual(["redirect", "block"]);
	});

	it("lets an unreadable shape through with a report outside block", async () => {
		const { pi, handler } = captureHandler();
		const seen: GuardReport[] = [];
		setGuardReportSink((r) => seen.push(r));
		registerGuardian(pi, guardian({}), { declaration: declared });

		const result = await handler()(
			bashEvent("x=$(git commit -m y)"),
			ctx(true),
		);

		expect(result).toBeUndefined();
		expect(seen.map((r) => [r.guard, r.kind])).toEqual([["t-reg", "waved"]]);
	});

	it("refuses an unreadable shape when blocking", async () => {
		const { pi, handler } = captureHandler();
		registerGuardian(pi, guardian({}), { declaration: declared });
		setConfiguredModes({ approval: "block" });

		const result = await handler()(
			bashEvent("x=$(git commit -m y)"),
			ctx(true),
		);

		expect(result).toMatchObject({ block: true });
	});

	it("reviews an unreadable shape when the guardian reads shells itself", async () => {
		const { pi, handler } = captureHandler();
		let parsed = false;
		registerGuardian(
			pi,
			guardian({
				parse: () => {
					parsed = true;
					return "x";
				},
			}),
			{ declaration: declared, readsShell: true },
		);
		setConfiguredModes({ approval: "block" });

		const result = await handler()(
			bashEvent("x=$(git commit -m y)"),
			ctx(true),
		);

		expect(result).toBeUndefined();
		expect(parsed, "the guardian parsed the command").toBe(true);
	});
});

describe("registerGuardian pipeline", () => {
	it("applies a rewrite by mutating the command and allowing", async () => {
		const { pi, handler } = captureHandler();
		registerGuardian(
			pi,
			guardian({ review: async () => ({ rewrite: "git commit -m safe" }) }),
		);

		const event = bashEvent("git commit -m raw");
		const result = await handler()(event, ctx(true));

		expect(result).toBeUndefined();
		expect(event.input.command).toBe("git commit -m safe");
	});

	it("returns a block verbatim and never reaches parse on unsupported shape", async () => {
		const { pi, handler } = captureHandler();
		let parsed = false;
		registerGuardian(
			pi,
			guardian({
				parse: () => {
					parsed = true;
					return "x";
				},
			}),
		);

		// Command substitution is a shape blockIfUnsupported rejects, so
		// the fail-closed block fires before the guardian parses.
		const result = await handler()(
			bashEvent("x=$(git commit -m y)"),
			ctx(true),
		);

		expect(result).toMatchObject({ block: true });
		expect(parsed, "an unsupported shape is blocked before parse runs").toBe(
			false,
		);
	});

	it("runs an unsupported shape the guardian says holds none of its own", async () => {
		const { pi, handler } = captureHandler();
		let parsed = false;
		const asked: string[][] = [];
		registerGuardian(
			pi,
			guardian({
				unreadGoes: (detectable, command) => {
					asked.push([detectable, command]);
					return true;
				},
				parse: () => {
					parsed = true;
					return "x";
				},
			}),
			{ name: "commit" },
		);

		const result = await handler()(
			bashEvent("x=$(git log -1 --format='%s')"),
			ctx(true),
		);

		expect(result).toBeUndefined();
		expect(parsed, "a line let run unread is never parsed").toBe(false);
		expect(asked).toEqual([
			["x=$(git log -1 --format='')", "x=$(git log -1 --format='%s')"],
		]);
		expect(list()[0]?.lastOutcome).toEqual({
			kind: "skipped",
			why: "detect-miss",
		});
	});

	it("blocks an unsupported shape the guardian won't vouch for", async () => {
		const { pi, handler } = captureHandler();
		registerGuardian(pi, guardian({ unreadGoes: () => false }));

		const result = await handler()(
			bashEvent("x=$(git commit -m y)"),
			ctx(true),
		);

		expect(result).toMatchObject({ block: true });
	});

	it("skips without a UI unless enforceWithoutUI is set", async () => {
		const { pi, handler } = captureHandler();
		let reviewed = false;
		registerGuardian(
			pi,
			guardian({
				review: async () => {
					reviewed = true;
					return undefined;
				},
			}),
			{ name: "commit" },
		);

		const result = await handler()(bashEvent("git commit -m x"), ctx(false));

		expect(result).toBeUndefined();
		expect(reviewed, "without a UI the guard never runs review").toBe(false);
		expect(list()[0]?.lastOutcome).toEqual({ kind: "skipped", why: "no-ui" });
	});

	it("skips when the bypass returns true, before detect", async () => {
		const { pi, handler } = captureHandler();
		let detected = false;
		registerGuardian(
			pi,
			guardian({
				detect: () => {
					detected = true;
					return true;
				},
			}),
			{ bypass: () => true },
		);

		const result = await handler()(bashEvent("git commit -m x"), ctx(true));

		expect(result).toBeUndefined();
		expect(detected, "a bypass that returns true skips detect").toBe(false);
	});

	/** The handlers a guardian installs, by the event each hears. */
	function handlers(over: Partial<CommandGuardian<string>>) {
		const heard = new Map<string, (event: unknown, ctx: Ctx) => unknown>();
		const pi = {
			on: (event: string, h: (event: unknown, ctx: Ctx) => unknown) => {
				heard.set(event, h);
			},
		} as unknown as Pi;
		registerGuardian(pi, guardian(over));
		const fire = async (event: string, payload: object) =>
			(await heard.get(event)?.(
				{ toolCallId: "t1", toolName: "bash", ...payload },
				ctx(true),
			)) as { content?: unknown[]; block?: boolean } | undefined;
		return {
			call: (toolCallId = "t1", command = "git commit -m x") =>
				fire("tool_call", { ...bashEvent(command), toolCallId }),
			result: (toolCallId = "t1") =>
				fire("tool_result", {
					content: [{ type: "text", text: "done" }],
					toolCallId,
				}),
			ended: () => fire("tool_execution_end", {}),
		};
	}

	it("puts what a guardian says of a call it let run on that call's result, once", async () => {
		// A guard whose worth is what it tells the session was heard only
		// by refusing the call, which held the person's work for a second
		// word. Its words now ride the result of the call it let run.
		const asked: string[] = [];
		const { call, result } = handlers({
			said: (parsed) => {
				asked.push(parsed);
				return "The tree had errors.";
			},
		});

		const verdict = await call();
		const first = await result();
		const again = await result();

		expect(verdict).toBeUndefined();
		expect(asked, "asked once, of what was parsed").toEqual([
			"git commit -m x",
		]);
		expect(first?.content).toEqual([
			{ type: "text", text: "done" },
			{ type: "text", text: "The tree had errors." },
		]);
		expect(again, "said once").toBeUndefined();
	});

	it("puts each line on the result of the call that drew it, whichever ends first", async () => {
		const { call, result } = handlers({
			said: (parsed) => `said of ${parsed}`,
		});

		await call("a", "git commit -m one");
		await call("b", "git commit -m two");
		const second = await result("b");
		const first = await result("a");

		expect(second?.content).toEqual([
			{ type: "text", text: "done" },
			{ type: "text", text: "said of git commit -m two" },
		]);
		expect(first?.content).toEqual([
			{ type: "text", text: "done" },
			{ type: "text", text: "said of git commit -m one" },
		]);
	});

	it("asks a guardian for nothing to say of a call it blocked", async () => {
		const asked: string[] = [];
		const { call, result } = handlers({
			review: async () => ({ block: true, reason: "no" }),
			said: (parsed) => {
				asked.push(parsed);
				return "never said";
			},
		});

		const verdict = await call();

		expect(verdict?.block, "blocked").toBe(true);
		expect(asked).toEqual([]);
		expect(await result()).toBeUndefined();
	});

	it("says it of a call it rewrote too, which also runs", async () => {
		const { call, result } = handlers({
			review: async () => ({ rewrite: "git commit -m safe" }),
			said: () => "The tree had errors.",
		});

		await call();

		expect((await result())?.content).toEqual([
			{ type: "text", text: "done" },
			{ type: "text", text: "The tree had errors." },
		]);
	});

	it("forgets what it would say of a call another guard blocked", async () => {
		const { call, result, ended } = handlers({ said: () => "kept too long" });

		await call();
		await ended();

		expect(await result(), "a later call's result").toBeUndefined();
	});

	it("leaves a result alone when the guardian has nothing to say", async () => {
		const { call, result } = handlers({ said: () => undefined });

		await call();

		expect(await result()).toBeUndefined();
	});

	it("passes the command through when the guardian allows", async () => {
		const { pi, handler } = captureHandler();
		registerGuardian(pi, guardian({ review: async () => undefined }));

		const event = bashEvent("git commit -m x");
		const result = await handler()(event, ctx(true));

		expect(result).toBeUndefined();
		expect(event.input.command).toBe("git commit -m x");
	});
});
