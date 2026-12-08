/**
 * An ask of the person to end a machine's sessions, in an ask, a look
 * or a wait, is refused while the node says others are live there;
 * when it can't say, the ask goes and is said to have gone uncounted.
 * Anything else goes as it was. A reply is never
 * withheld: the rule is said up front, in the resident prompt.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { sessionEndingInterceptor } from "../../../extensions/session-ending-interceptor/index.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import { setSessionMode } from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import type { NodeSession } from "../../../lib/mesh/node.ts";
import {
	clearPromptContributors,
	createFrozenResidentPrompt,
} from "../../../lib/prompt/index.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";

const SELF = "self-session";
const GUARD = "no-session-ending-ask-while-live";

const ctx = { sessionManager: { getSessionId: () => SELF } };

const someoneOn = (machine: string, state: NodeSession["state"] = "idle") => [
	{ id: "other", address: "EWUL44", machine, state },
	{ id: SELF, address: "0IM95G", machine: "optimus", state: "busy" as const },
];

let node: NodeSession[] | { partly: NodeSession[] } | undefined;
let listed: string[] | undefined;
let asked: number;
let onMesh: boolean;
let pi: FakePi;
let reported: GuardReport[];

beforeEach(() => {
	reported = [];
	setGuardReportSink((report) => reported.push(report));
	node = someoneOn("equilibrius");
	listed = undefined;
	asked = 0;
	onMesh = true;
	pi = fakePi();
	clearPromptContributors();
	setSessionMode(GUARD, "block");
	forgetRedirects();
	sessionEndingInterceptor({
		onMesh: () => onMesh,
		sessions: async () => {
			asked++;
			return node;
		},
		machines: async () => listed,
		here: () => "optimus",
	})(pi);
});

const handler = (event: string) => {
	const [one] = pi.recorded.handlers.get(event) ?? [];
	if (!one) throw new Error(`nothing listens for ${event}`);
	return one;
};

const call = (toolName: string, input: unknown, toolCallId = "c1") =>
	handler("tool_call")({ type: "tool_call", toolName, toolCallId, input }, ctx);

/** What the call's result reads as once the interceptor has seen it. */
const resultOf = async (toolName: string, said: string, toolCallId = "c1") => {
	const content = [{ type: "text", text: said }];
	const answered = (await handler("tool_result")(
		{ type: "tool_result", toolName, toolCallId, content },
		ctx,
	)) as { content: { text: string }[] } | undefined;
	return (answered?.content ?? content).map((part) => part.text);
};

const reply = (...content: object[]) =>
	handler("message_end")(
		{
			type: "message_end",
			message: { role: "assistant", content, stopReason: "stop" },
		},
		ctx,
	);

const text = (said: string) => ({ type: "text", text: said });

describe("an ask tool call", () => {
	it("is refused when its prompt asks for a log-out on a machine others are on", async () => {
		const verdict = await call("ask", {
			questions: [
				{
					id: "q",
					prompt: "Could you log out of macOS on equilibrius to pair the card?",
					options: [{ value: "done", label: "Done" }],
				},
			],
		});

		expect(verdict).toMatchObject({ block: true });
		expect(JSON.stringify(verdict)).toContain("EWUL44 (idle)");
	});

	it("is refused when a question's tab label is the act itself", async () => {
		const verdict = await call("ask", {
			questions: [
				{
					id: "q",
					label: "Reboot equilibrius",
					prompt: "When suits you?",
					options: [{ value: "now", label: "Now" }],
				},
			],
		});

		expect(verdict).toMatchObject({ block: true });
	});

	it("is refused when an option is the act itself", async () => {
		const verdict = await call("ask", {
			questions: [
				{
					id: "q",
					prompt: "The new kernel is in. What now?",
					options: [
						{ value: "now", label: "Reboot equilibrius now" },
						{ value: "later", label: "Later" },
					],
				},
			],
		});

		expect(verdict).toMatchObject({ block: true });
	});

	it("goes ahead when only the asker is on the machine", async () => {
		node = [
			{
				id: "other",
				address: "EWUL44",
				machine: "equilibrius",
				state: "ended",
			},
			{ id: SELF, address: "0IM95G", machine: "equilibrius", state: "busy" },
			{ id: "far", address: "FAR001", machine: "optimus", state: "idle" },
		];
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Please reboot equilibrius.", options: [] },
			],
		});

		expect(verdict).toBeUndefined();
	});

	it("goes ahead without asking the node when nothing could be an ask", async () => {
		const verdict = await call("ask", {
			questions: [{ id: "q", prompt: "Which colour?", options: [] }],
		});

		expect(verdict).toBeUndefined();
		expect(asked).toBe(0);
	});

	it("goes ahead for a machine the realm lists that no one is on", async () => {
		listed = ["optimus", "equilibrius", "penelope"];
		const verdict = await call("ask", {
			questions: [{ id: "q", prompt: "Please reboot penelope.", options: [] }],
		});

		expect(verdict).toBeUndefined();
	});

	it("goes ahead, under redirect, when asked again after a session's state moved", async () => {
		setSessionMode(GUARD, "redirect");
		const input = {
			questions: [
				{ id: "q", prompt: "Please reboot equilibrius.", options: [] },
			],
		};
		expect(await call("ask", input)).toMatchObject({ block: true });

		node = someoneOn("equilibrius", "busy");

		expect(await call("ask", input)).toBeUndefined();
	});

	it("goes when the node can't be read, saying its sessions weren't counted", async () => {
		node = undefined;
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot optimus when you can.", options: [] },
			],
		});

		expect(verdict).toBeUndefined();
		expect(reported).toMatchObject([{ guard: GUARD, kind: "said" }]);
		expect(reported[0]?.body).toContain("reboot on optimus");
		expect(reported[0]?.body).toContain("couldn't be read");
		expect(reported[0]?.body).toContain("weren't counted");
		expect(reported[0]?.body, "no work is handed back").not.toMatch(
			/guard off|by hand/,
		);
		const result = await resultOf("ask", "Answered: now.");
		expect(result[0]).toBe("Answered: now.");
		expect(result[1]).toBe(reported[0]?.body);
	});

	it("says it under the one call, and under none that asked for no ending", async () => {
		node = undefined;
		await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot optimus when you can.", options: [] },
			],
		});
		await resultOf("ask", "Answered: now.");

		expect(await resultOf("ask", "Answered: later.")).toEqual([
			"Answered: later.",
		]);
		await call("ask", {
			questions: [{ id: "q", prompt: "Which colour?", options: [] }],
		});
		expect(await resultOf("ask", "Blue.")).toEqual(["Blue."]);
		expect(reported).toHaveLength(1);
	});

	it("says it under the call that asked, of two made in one reply", async () => {
		node = undefined;
		await call(
			"ask",
			{ questions: [{ id: "q", prompt: "Reboot optimus.", options: [] }] },
			"c1",
		);
		await call(
			"ask",
			{ questions: [{ id: "q", prompt: "Which colour?", options: [] }] },
			"c2",
		);

		expect(await resultOf("ask", "Blue.", "c2")).toEqual(["Blue."]);
		expect(await resultOf("ask", "Now.", "c1")).toEqual([
			"Now.",
			reported[0]?.body,
		]);
	});

	it("is still refused where one node couldn't be read and another named a session live there", async () => {
		node = { partly: someoneOn("equilibrius") };
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Please reboot equilibrius.", options: [] },
			],
		});

		expect(verdict).toMatchObject({ block: true });
		expect(JSON.stringify(verdict)).toContain("EWUL44 (idle)");
		expect(reported.map((report) => report.kind)).not.toContain("said");
	});

	it("goes, said to be counted in part, where the nodes that were read name nobody there", async () => {
		node = { partly: someoneOn("equilibrius") };
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot optimus when you can.", options: [] },
			],
		});

		expect(verdict).toBeUndefined();
		expect(reported).toMatchObject([{ guard: GUARD, kind: "said" }]);
		expect(reported[0]?.body).toContain("reboot on optimus");
		expect(reported[0]?.body).toContain("one of the machine's mycelium nodes");
		expect(reported[0]?.body).toContain("may not all have been counted");
	});

	it("reports it and says nothing under the call where the guard is off", async () => {
		node = undefined;
		setSessionMode(GUARD, "off");
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot optimus when you can.", options: [] },
			],
		});

		expect(verdict).toBeUndefined();
		expect(reported).toMatchObject([{ guard: GUARD }]);
		expect(await resultOf("ask", "Answered: now.")).toEqual(["Answered: now."]);
	});

	it("tells the session what to say to the person once it has answered", async () => {
		node = undefined;
		await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot optimus when you can.", options: [] },
			],
		});

		expect(
			reported[0]?.body,
			"the line lands after the ask, so it can't go with it",
		).not.toContain("with the ask");
		expect(reported[0]?.body).toContain("before the act is done");
	});

	it("forgets what it would say under a call that never ran", async () => {
		node = undefined;
		await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot optimus when you can.", options: [] },
			],
		});
		await handler("tool_execution_end")(
			{ type: "tool_execution_end", toolCallId: "c1" },
			ctx,
		);

		expect(await resultOf("ask", "Answered: now.")).toEqual(["Answered: now."]);
	});

	it("is still refused while the node says another is live there", async () => {
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Reboot equilibrius when you can.", options: [] },
			],
		});

		expect(verdict).toMatchObject({ block: true });
		expect(reported.map((report) => report.kind)).not.toContain("said");
	});

	it("still reads an ask of a machine the node named before, once no node can be read", async () => {
		const asking = (prompt: string) =>
			call("ask", { questions: [{ id: "q", prompt, options: [] }] });
		listed = ["optimus", "penelope"];
		await asking("Please restart the shell.");
		node = undefined;
		listed = undefined;

		expect(await asking("Please restart equilibrius.")).toBeUndefined();
		expect(await asking("Please shut down penelope.")).toBeUndefined();

		listed = ["optimus"];
		expect(await asking("Please shut down penelope.")).toBeUndefined();
		expect(reported.map((report) => report.body)).toEqual([
			expect.stringContaining("restart on equilibrius"),
			expect.stringContaining("shut down on penelope"),
			expect.stringContaining("shut down on penelope"),
		]);
	});

	it("goes ahead where no realm is named, so there is no node to ask", async () => {
		onMesh = false;
		const verdict = await call("ask", {
			questions: [
				{ id: "q", prompt: "Please reboot equilibrius.", options: [] },
			],
		});

		expect(verdict).toBeUndefined();
		expect(asked).toBe(0);
	});
});

describe("an ask that says a fact of the work", () => {
	it("goes ahead, the same words being no ask of the person", async () => {
		expect(
			await call("ask", {
				questions: [
					{
						id: "q",
						prompt:
							"Shall I merge it? The deploy restarts equilibrius's services then.",
						options: [
							{ value: "merge", label: "Merge It" },
							{ value: "hold", label: "Hold It" },
						],
					},
				],
			}),
		).toBeUndefined();
	});
});

describe("a mesh_wait call", () => {
	it("is refused when what waits on the person is the act", async () => {
		expect(
			await call("mesh_wait", { id: "w", title: "Reboot equilibrius" }),
		).toMatchObject({ block: true });
	});

	it("is refused when it is done at the next boot", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Take the new kernel on equilibrius",
				doneWhen: { signal: "boot" },
			}),
		).toMatchObject({ block: true });
	});

	it("is refused when a step is the act, on the machine the wait names", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Take the new kernel",
				machine: "equilibrius",
				steps: ["Save your work", "Restart"],
			}),
		).toMatchObject({ block: true });
	});

	it("is refused when the machine it names is one the node doesn't know", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Take the new kernel",
				machine: "equilibrius.local",
				steps: ["Save your work", "Restart"],
			}),
		).toMatchObject({ block: true });
	});

	it("reads the machine it names in any case", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Take the new kernel",
				machine: "Optimus",
				steps: ["Save your work", "Restart"],
			}),
		).toBeUndefined();
	});

	it("goes ahead when a step is the act on a machine with no one else on it", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Take the new kernel",
				machine: "optimus",
				steps: ["Save your work", "Restart"],
			}),
		).toBeUndefined();
	});

	it("is refused when its title names the act as a noun", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Equilibrius log-out to pair the card",
			}),
		).toMatchObject({ block: true });
	});

	it("is refused when a step is a menu path to the act", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Pair the card",
				machine: "equilibrius",
				steps: ["Apple menu \u2192 Log Out", "Pair at the login window"],
			}),
		).toMatchObject({ block: true });
	});

	it("is refused when the check it is done by ends sessions and the node can't be read", async () => {
		node = undefined;
		const verdict = await call("mesh_wait", {
			id: "w",
			title: "Pair the card",
			doneWhen: { check: "loginctl terminate-user $USER" },
		});

		expect(
			verdict,
			"a check runs with nobody asked, so nothing is said beside it",
		).toMatchObject({
			block: true,
			reason: expect.stringContaining("runs with nobody asked"),
		});
		expect(reported.map((report) => report.kind)).not.toContain("said");
	});

	it("is refused when the check it is done by ends sessions", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Pair the card",
				doneWhen: { check: "loginctl terminate-user $USER" },
			}),
		).toMatchObject({ block: true });
	});

	it("goes ahead for a step or a boot on a machine nobody else is on, though others are elsewhere", async () => {
		node = someoneOn("optimus");
		listed = ["optimus", "equilibrius"];
		const wait = {
			id: "w",
			title: "Take the new kernel",
			machine: "equilibrius",
		};

		expect(
			await call("mesh_wait", {
				...wait,
				steps: ["Save your work", "Restart"],
			}),
		).toBeUndefined();
		expect(
			await call("mesh_wait", { ...wait, doneWhen: { signal: "boot" } }),
		).toBeUndefined();
	});

	it("goes ahead when it settles an item, whatever its title", async () => {
		expect(
			await call("mesh_wait", {
				id: "kernel",
				title: "Reboot equilibrius",
				done: true,
			}),
		).toBeUndefined();
	});

	it("goes ahead for a title on a machine that only waits for something else to restart", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Wait for the dev server to restart",
				machine: "equilibrius",
			}),
		).toBeUndefined();
	});

	it.each([
		["a step", { steps: ["Approve the deploy", "Production restarts then"] }],
		["its why", { why: "Equilibrius needs a reboot for the kernel." }],
		["its when", { when: "This deploy ends the sessions on equilibrius." }],
	])(
		"goes ahead when %s says a fact of the work, not an ask",
		async (_where, said) => {
			expect(
				await call("mesh_wait", {
					id: "w",
					title: "Approve the deploy",
					machine: "equilibrius",
					...said,
				}),
			).toBeUndefined();
		},
	);

	it("goes ahead for a wait that ends nothing", async () => {
		expect(
			await call("mesh_wait", {
				id: "w",
				title: "Pick the theme",
				why: "It's a matter of taste.",
			}),
		).toBeUndefined();
	});
});

describe("a show_person call", () => {
	it("is refused when what it asks is a session-ending act", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The pairing steps",
			why: "The card pairs at the login window.",
			ask: "Log out and pair the card, then say how it went",
		});

		expect(verdict).toMatchObject({ block: true });
	});

	it("is refused when its second form asks a session-ending act", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The pairing steps",
			happened: "The card pairs only at the login window.",
			matters: "Until it pairs, the Mac asks for your password.",
			act: "Log Out and Pair",
		});

		expect(verdict, "an act that logs out").toMatchObject({ block: true });
	});

	// The act is a button, read as the ask itself: as prose, a bare
	// "Approve Restart" has no ask's form and went past the guard.
	it("is refused when its act is a button that restarts", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The new kernel",
			happened: "The new kernel is installed.",
			matters: "It takes effect only once the machine starts again.",
			act: "Approve Restart",
		});

		expect(verdict, "an act that restarts").toMatchObject({ block: true });
	});

	it("is refused when what follows a choice is a session-ending act", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The pairing steps",
			happened: "The card pairs only at the login window.",
			matters: "Until it pairs, the Mac asks for your password.",
			act: "Pick a Time",
			choices: ["Now", "Tonight"],
			follows: [
				"Log out and pair the card, then say how it went.",
				"I ask again at nine.",
			],
		});

		expect(verdict, "a follows that logs out").toMatchObject({ block: true });
	});

	it("is refused for a choice that is one", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The kernel",
			ask: "Say when",
			choices: ["Restart the laptop now", "Tomorrow"],
		});

		expect(verdict).toMatchObject({ block: true });
	});

	it("goes ahead when its why only mentions a reboot that happened", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The mic",
			why: "It stopped after the last reboot.",
			ask: "Nothing, just to see",
		});

		expect(verdict).toBeUndefined();
	});

	it("goes ahead when it takes a look back, whatever it named", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "Reboot equilibrius",
			withdraw: true,
		});

		expect(verdict).toBeUndefined();
	});

	it("goes ahead when its title only names a reboot", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "Why the reboot broke the mic",
			ask: "Nothing, just to see",
		});

		expect(verdict).toBeUndefined();
	});

	// What happened and why it matters are prose, read as the why is,
	// so a reboot they only mention asks nothing of him.
	it("goes ahead when its second form only mentions a reboot that happened", async () => {
		const verdict = await call("show_person", {
			kind: "page",
			target: "https://example.com",
			title: "The mic",
			happened: "The mic stopped after the last reboot.",
			matters: "Calls lose your voice until a restart of the sound service.",
			act: "Read the Notes",
		});

		expect(verdict, "prose that only mentions a reboot").toBeUndefined();
	});
});

describe("another tool's call", () => {
	it("goes as it was, whatever it says", async () => {
		expect(
			await call("bash", { command: "echo please reboot" }),
		).toBeUndefined();
		expect(asked).toBe(0);
	});
});

describe("a reply", () => {
	it("goes as it was, though it asks for a log-out others are live for", async () => {
		expect(
			await reply(text("Please log out of macOS on equilibrius now.")),
		).toBeUndefined();
		expect(pi.recorded.sent).toEqual([]);
	});
});

describe("the rule", () => {
	it("is said up front in the resident prompt where a realm is named", async () => {
		const prompt = await createFrozenResidentPrompt().assemble(ctx as never);

		expect(prompt).toContain("## Ending a Machine's Sessions");
		expect(prompt).toContain("Never ask the person");
	});

	it("is left out where no realm is named", async () => {
		onMesh = false;
		const prompt = await createFrozenResidentPrompt().assemble(ctx as never);

		expect(prompt).toBe("");
	});
});
