/**
 * Once a spare let an ask past the sessions it would end, what follows
 * in the same run is read beside it: a later call naming a command off
 * the plain list is held until the person speaks or the run ends. A
 * reply is only read, for what the person reads beside a call, and is
 * never withheld.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { sessionEndingInterceptor } from "../../../extensions/session-ending-interceptor/index.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import { setSessionMode } from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import type { NodeSession } from "../../../lib/mesh/node.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";

const SELF = "self-session";
const GUARD = "no-session-ending-ask-while-live";

const ctx = { sessionManager: { getSessionId: () => SELF } };

const me: NodeSession = {
	id: SELF,
	address: "0IM95G",
	machine: "optimus",
	state: "busy",
};

/** A hosted session, idle and parked, which a reboot spares. */
const parked: NodeSession = {
	id: "hosted",
	address: "H00001",
	machine: "optimus",
	state: "idle",
	host: "work-background",
};

/** A command a spare can't stand beside, said after one stood. */
const RESCUE = "Done. If it hangs, run `sudo systemctl isolate rescue.target`.";

let pi: FakePi;

/** Whether the node has stopped answering since the interceptor began. */
let unread = false;

/** The interceptor over a machine where `node` holds these sessions. */
function interceptorOver(
	node: readonly NodeSession[] | { partly: readonly NodeSession[] } = [
		parked,
		me,
	],
): void {
	pi = fakePi();
	sessionEndingInterceptor({
		onMesh: () => true,
		sessions: async () => (unread ? undefined : node),
		machines: async () => undefined,
		here: () => "optimus",
		spares: async () => ({ lingers: false, parked: new Set(["hosted"]) }),
	})(pi);
}

const handler = (event: string) => {
	const [one] = pi.recorded.handlers.get(event) ?? [];
	if (!one) throw new Error(`nothing listens for ${event}`);
	return one;
};

let asks = 0;

/**
 * What the run says later: a reply saying `said`, which goes as it was
 * and is read beside what follows, then an ask saying the same, whose
 * verdict this is.
 */
const reply = async (said: string) => {
	const noted = await handler("message_end")(
		{
			type: "message_end",
			message: {
				role: "assistant",
				content: [{ type: "text", text: said }],
				stopReason: "stop",
			},
		},
		ctx,
	);
	expect(noted, "a reply is never withheld").toBeUndefined();
	asks += 1;
	return askPerson(said, `later${asks}`);
};

/** A call to `toolName` with `input`, as `id`. */
const call = (toolName: string, input: Record<string, unknown>, id: string) =>
	handler("tool_call")(
		{ type: "tool_call", toolName, toolCallId: id, input },
		ctx,
	);

const look = (ask: string, id = "c1", why?: string) =>
	call(
		"show_person",
		{
			kind: "page",
			target: "https://example.org/bios",
			title: "BIOS 1.13.0",
			ask,
			...(why === undefined ? {} : { why }),
		},
		id,
	);

const askPerson = (prompt: string, id: string) =>
	call(
		"ask",
		{
			questions: [
				{
					id: "q",
					prompt,
					options: [
						{ value: "yes", label: "Yes" },
						{ value: "later", label: "Later" },
					],
				},
			],
		},
		id,
	);

/**
 * The result of call `id` to `toolName`, with `details`, said to
 * whatever listens for one; nothing need.
 */
const resultOf = (toolName: string, id: string, details: unknown) =>
	pi.recorded.handlers.get("tool_result")?.[0]?.(
		{
			type: "tool_result",
			toolName,
			toolCallId: id,
			input: {},
			content: [{ type: "text", text: "answered" }],
			isError: false,
			details,
		},
		ctx,
	);

/** A wait on the person, as `id`, with `extra` beside its title. */
const wait = (extra: Record<string, unknown>, id: string) =>
	call(
		"mesh_wait",
		{ title: "Install the BIOS", machine: "optimus", ...extra },
		id,
	);

/** A reply making `calls`, each a tool's name and input, after `said`. */
const replyCalling = (
	said: string,
	calls: readonly [string, Record<string, unknown>][],
) =>
	handler("message_end")(
		{
			type: "message_end",
			message: {
				role: "assistant",
				content: [
					{ type: "text", text: said },
					...calls.map(([name, input], at) => ({
						type: "toolCall",
						id: `m${at}`,
						name,
						arguments: input,
					})),
				],
				stopReason: "toolUse",
			},
		},
		ctx,
	);

/** The person's own input, typed or through the host, then its message. */
const personSays = async (said: string, source: string) => {
	await handler("input")({ type: "input", text: said, source }, ctx);
	return handler("message_end")(
		{
			type: "message_end",
			message: { role: "user", content: [{ type: "text", text: said }] },
		},
		ctx,
	);
};

const traces = () =>
	pi.recorded.entries
		.filter((entry) => entry.customType === "session-ending-spare")
		.map((entry) => entry.data);

beforeEach(() => {
	setSessionMode(GUARD, "block");
	forgetRedirects();
	unread = false;
});

describe("what follows a spare in the same run", () => {
	it("refuses a later ask that shows a command off the plain list", async () => {
		interceptorOver();

		expect(await look("Reboot optimus to install it")).toBeUndefined();
		const refused = await reply(RESCUE);

		expect(refused, "the later ask is refused").toMatchObject({
			block: true,
			reason: expect.stringMatching(
				/let through earlier in this run.*\("sudo systemctl isolate rescue\.target"\)/s,
			),
		});
		expect(traces()).toMatchObject([
			{ outcome: "spared" },
			{
				outcome: "after a spare",
				shown: "sudo systemctl isolate rescue.target",
			},
		]);
	});

	it("refuses a later ask that names a next root in prose", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");

		expect(
			await reply("Copy the tree into /run/nextroot first."),
			"the later ask is refused",
		).toBeDefined();
	});

	it("tells the model nothing of a reply, which goes as it was", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");
		await reply(RESCUE);

		expect(pi.recorded.sent).toEqual([]);
	});

	it.each([
		"Done; the notes are in `notes.md`.",
		"The reboot is queued for when you say.",
		"It runs `sudo reboot` once you say.",
		"The skills are loaded, and the stuck test was killed.",
		"See `~/.pi/skills/README.md`; sshd is up.",
	])("lets a later ask through that names no command: %s", async (said) => {
		interceptorOver();

		await look("Reboot optimus to install it");

		expect(await reply(said)).toBeUndefined();
	});

	it("refuses a later call whose words name a command", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");
		const verdict = await look(
			"Say when the BIOS screen shows",
			"c2",
			"If it hangs, `sudo kexec -e` brings it back.",
		);

		expect(verdict).toMatchObject({
			block: true,
			reason: expect.stringMatching(
				/let through earlier in this run.*\("sudo kexec -e"\)/,
			),
		});
	});

	it("refuses a later wait whose check names a command, which runs as the person", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");
		const verdict = await wait(
			{ why: "To see it came up", readyWhen: { check: "pkill -u joel node" } },
			"w2",
		);

		expect(verdict).toMatchObject({
			block: true,
			reason: expect.stringMatching(
				/let through earlier in this run.*\("pkill -u joel node"\)/,
			),
		});
	});

	it("holds a later check that hides a command in shell quoting", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");

		expect(
			await wait({ readyWhen: { check: "pk''ill -u joel" } }, "w2"),
		).toMatchObject({ block: true });
	});

	it("lets a boot wait that only reads the system follow a spared look", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");

		expect(
			await wait(
				{ doneWhen: { signal: "boot", check: "systemctl is-system-running" } },
				"w2",
			),
		).toBeUndefined();
	});

	it("starts from a spared wait whose check only reads the system", async () => {
		interceptorOver();

		expect(
			await wait(
				{
					why: "The BIOS installs as it starts",
					doneWhen: { signal: "boot", check: "systemctl is-system-running" },
				},
				"w1",
			),
			"the wait is spared",
		).toBeUndefined();
		expect(await reply(RESCUE), "the later ask is refused").toBeDefined();
	});

	it.each(["pkill -u joel node", "systemctl --user stop pi-host"])(
		"spares no wait whose own check runs a command: %s",
		async (check) => {
			interceptorOver();

			expect(
				await wait(
					{ doneWhen: { signal: "boot" }, readyWhen: { check } },
					"w1",
				),
			).toMatchObject({
				block: true,
				reason: expect.stringContaining(`("${check}"), so none was spared`),
			});
		},
	);

	it("spares no look beside a wait made before it in the same reply", async () => {
		interceptorOver();
		const waiting = {
			title: "Watch it",
			readyWhen: { check: "pkill -u joel node" },
		};
		const looking = {
			kind: "page",
			target: "https://example.org/bios",
			title: "BIOS 1.13.0",
			ask: "Reboot optimus to install it",
		};

		await replyCalling("Two things.", [
			["mesh_wait", waiting],
			["show_person", looking],
		]);
		await call("mesh_wait", waiting, "m0");

		expect(await call("show_person", looking, "m1")).toMatchObject({
			block: true,
		});
	});

	it("starts from a spared ask", async () => {
		interceptorOver();

		expect(
			await reply("Please reboot optimus to install the BIOS."),
			"the ask is spared",
		).toBeUndefined();
		expect(await reply(RESCUE), "the later ask is refused").toBeDefined();
	});

	it("lets the same ask through again, under redirect, as an override", async () => {
		setSessionMode(GUARD, "redirect");
		interceptorOver();

		await look("Reboot optimus to install it");
		expect(await reply(RESCUE)).toMatchObject({
			reason: expect.stringContaining("make the same call again"),
		});
		expect(
			await askPerson(RESCUE, "again"),
			"asked again, it goes",
		).toBeUndefined();
	});

	it("carries no other command through an override, under redirect", async () => {
		setSessionMode(GUARD, "redirect");
		interceptorOver();

		await look("Reboot optimus to install it");
		await reply(RESCUE);

		expect(
			await reply(`${RESCUE} Or \`sudo kexec -e\`.`),
			"a command beside the one told of is refused",
		).toBeDefined();
	});

	it("carries no long command through an override for another that starts the same", async () => {
		setSessionMode(GUARD, "redirect");
		interceptorOver();
		const start =
			"sudo systemctl set-property --runtime user.slice CPUQuota=50% MemoryHigh=8G && ";

		await look("Reboot optimus to install it");
		await reply(`Done. \`${start}echo ok\`.`);

		expect(
			await reply(`Done. \`${start}sudo kexec -e\`.`),
			"the second command, past the quote's cut, is refused",
		).toBeDefined();
	});

	it("carries no other line through an override for a word in prose", async () => {
		setSessionMode(GUARD, "redirect");
		interceptorOver();

		await look("Reboot optimus to install it");
		await reply("Next, run sudo apt upgrade.");

		expect(
			await reply("Next, run sudo rm -rf /run/user/1000."),
			"another line with the same word is refused",
		).toBeDefined();
	});

	it("says an ask a spare let through was counted in part where another node couldn't be read", async () => {
		const reported: GuardReport[] = [];
		setGuardReportSink((report) => reported.push(report));
		interceptorOver({ partly: [parked, me] });

		expect(await look("Reboot optimus to install it")).toBeUndefined();

		expect(reported).toMatchObject([{ guard: GUARD, kind: "said" }]);
		expect(reported[0]?.body).toContain("may not all have been counted");
	});

	it("still refuses a later ask naming a command once the node can't be read", async () => {
		interceptorOver();
		await look("Reboot optimus to install it");
		unread = true;

		const refused = await reply(
			"Reboot optimus, then run `sudo systemctl isolate rescue.target`.",
		);

		expect(refused, "an uncounted ask is still held to the list").toMatchObject(
			{
				block: true,
				reason: expect.stringMatching(/let through earlier in this run/),
			},
		);
	});

	it("holds nothing where the ask before was refused, not spared", async () => {
		interceptorOver([{ ...parked, state: "busy" }, me]);

		expect(await look("Reboot optimus to install it")).toMatchObject({
			block: true,
		});
		expect(await reply(RESCUE)).toBeUndefined();
	});

	it("holds nothing where no spare stood", async () => {
		interceptorOver();

		expect(await reply(RESCUE)).toBeUndefined();
	});
});

describe("when what followed a spare is free again", () => {
	it.each(["interactive", "rpc"])(
		"once the person speaks (%s)",
		async (source) => {
			interceptorOver();

			await look("Reboot optimus to install it");
			await personSays("Done, it's back.", source);

			expect(await reply(RESCUE)).toBeUndefined();
		},
	);

	it("not for the launcher's words, which anything running as the person can write", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");
		pi.events.emit(PERSON_TALKED, { intoRun: true });

		expect(await reply(RESCUE), "still refused").toBeDefined();
	});

	it("not for a message an extension sends", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");
		await personSays("Job j7 finished.", "extension");

		expect(await reply(RESCUE), "still refused").toBeDefined();
	});

	it("once the run settles", async () => {
		interceptorOver();

		await look("Reboot optimus to install it");
		await handler("agent_settled")({ type: "agent_settled" }, ctx);

		expect(await reply(RESCUE)).toBeUndefined();
	});

	it("not for their answer to the spared ask, the moment they act on it", async () => {
		interceptorOver();

		expect(
			await askPerson("Reboot optimus now to install the BIOS?", "a1"),
		).toBeUndefined();
		await resultOf("ask", "a1", {
			questions: [],
			answers: [{ id: "q", value: "yes", label: "Yes" }],
			cancelled: false,
		});

		expect(await reply(RESCUE), "still refused").toBeDefined();
	});
});
