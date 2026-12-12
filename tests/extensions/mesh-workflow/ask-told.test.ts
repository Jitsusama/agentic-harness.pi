/**
 * A look and a to-do telling the person's steward: the line each
 * sends with its omni.ask/1 record, what a look or to-do said again
 * withdraws, what taking one back or settling it says, and where
 * nothing is told.
 */

import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	lookLine,
	lookSaid,
} from "../../../extensions/mesh-workflow/tools/ask.ts";
import { askOf } from "../../../lib/mesh/ask.ts";
import { clearLook, looksIn, pointAt } from "../../../lib/mesh/looks/looks.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import {
	agreed,
	dir,
	node,
	sends,
	useStandInNode,
} from "../../support/worker-node.ts";
import { asksKept, kept, MARK, steward, TO_DO } from "./support/asks.ts";
import {
	fixture,
	fromElsewhere,
	noNode,
	onQuest,
	ownPresence,
	peer,
	session,
	startSession,
	stewarded,
} from "./support/mesh.ts";

useStandInNode();

const PAGE = {
	kind: "page",
	target: "https://example.com/status-bar",
	title: "The status bar at narrow widths",
	happened:
		"Your status bar keeps the model, the cost and the branch at 76 columns.",
	matters:
		"It showed only the folder there, so you couldn't see what a session cost",
	act: "Try the Bar",
};

const CHOICES = {
	choices: ["Keep It", "Roll It Back"],
	follows: ["It stays as it is.", "I put the old bar back tonight."],
};

/** A session with somewhere to keep looks and to-dos, and its two tools. */
async function telling(env: NodeJS.ProcessEnv = noNode()) {
	fixture.paths = {
		...fixture.paths,
		looks: join(fixture.root, "looks"),
		waiting: join(fixture.root, "waiting"),
	};
	const { tools } = await startSession(env);
	const call = (tool: string) => async (params: Record<string, unknown>) => {
		const answer = await tools.get(tool)?.execute("call-1", params);
		return answer?.content[0]?.text ?? "";
	};
	return { show: call("show_person"), raise: call("mesh_wait") };
}

describe("a look told to the person's steward", () => {
	it("goes as one line saying it whole, with its record", async () => {
		stewarded();
		const { show } = await telling();

		const answer = await show({ ...PAGE, ...CHOICES });

		const [look] = looksIn(join(fixture.root, "looks"));
		const [message, ...more] = kept();
		expect(more, "one line").toEqual([]);
		expect(message).toMatchObject({
			from: "7M6JKG",
			to: ["@5GV2AH"],
			intent: "fyi",
			text: `${MARK}For the person, a look: The status bar at narrow widths. Your status bar keeps the model, the cost and the branch at 76 columns. It showed only the folder there, so you couldn't see what a session cost. Act: Try the Bar.`,
		});
		expect(message).not.toHaveProperty("re");
		expect(askOf(message as Message)).toMatchObject({
			schema: "omni.ask/1",
			kind: "answer",
			from: { cell: "7M6JKG", hypha: "QEST-20261021-7M6JKG" },
			title: PAGE.title,
			happened: PAGE.happened,
			matters: PAGE.matters,
			act: PAGE.act,
			...CHOICES,
			target: { kind: "page", url: PAGE.target },
			thread: `thread-7M6JKG-${look?.id}`,
			state: "open",
		});
		expect(answer, "the tool's answer says nothing more").not.toContain(
			"steward",
		);
	});

	it("wants a look where it asks him to act, and is a read where it is only to see", async () => {
		stewarded();
		const { show } = await telling();

		await show(PAGE);
		await show({
			...PAGE,
			target: "https://example.com/other",
			act: "Just See",
		});

		expect(kept().map((one) => askOf(one)?.kind)).toEqual(["look", "read"]);
		expect(askOf(kept()[0] as Message)).not.toHaveProperty("choices");
		expect(askOf(kept()[0] as Message)).not.toHaveProperty("follows");
	});

	// FZ9MFJ 135c5d5a: the count of what needs him is drawn at three
	// doors and must be one number, so a reader that folds no thread
	// is told the earlier ask no longer stands.
	// The withdrawal goes first and says the next line takes its place,
	// so a steward reading only text takes nothing for gone.
	it("said again withdraws the earlier ask, naming the new, then opens that on its thread", async () => {
		stewarded();
		const { show } = await telling();
		await show(PAGE);

		await show({ ...PAGE, title: "The status bar, again" });

		const [first, withdrawal, second, ...more] = kept();
		const [earlier, later] = [first, second].map((one) =>
			askOf(one as Message),
		);
		expect(more).toEqual([]);
		expect(later?.title).toBe("The status bar, again");
		expect(later?.id).not.toBe(earlier?.id);
		expect(later?.thread).toBe(earlier?.thread);
		expect(withdrawal).toMatchObject({
			to: ["@5GV2AH"],
			intent: "fyi",
			re: first?.id,
			text: `${MARK}Said again in the line after this one, which takes the place of what was said of it before: The status bar, again`,
			omni: { withdraws: { why: "said again", by: later?.id } },
		});
	});

	it("taken back says so against the ask that stands, once", async () => {
		stewarded();
		const { show } = await telling();
		await show(PAGE);

		const took = await show({
			kind: PAGE.kind,
			target: PAGE.target,
			withdraw: true,
		});
		await show({ kind: PAGE.kind, target: PAGE.target, withdraw: true });
		const keptThen = asksKept();
		await show(PAGE);

		const all = kept();
		expect(all).toHaveLength(3);
		expect(all[1]).toMatchObject({
			re: all[0]?.id,
			text: `${MARK}Withdrawn, since it was taken back: The status bar at narrow widths`,
			omni: { withdraws: { why: "taken back" } },
		});
		expect(all[1]?.omni?.withdraws).not.toHaveProperty("by");
		expect(took).toBe("Taken back: it's off the person's look list.");
		expect(keptThen, "no ask is kept once it is taken back").toEqual([]);
		expect(asksKept(), "the standing look's is").toHaveLength(1);
		expect(
			askOf(all[2] as Message),
			"a look after it opens afresh",
		).toMatchObject({ kind: "look" });
	});

	it("said again with nothing new of it says nothing more, a to-do likewise", async () => {
		stewarded();
		const { show, raise } = await telling();
		await show(PAGE);
		await raise(TO_DO);

		const shown = await show(PAGE);
		await raise(TO_DO);

		expect(kept()).toHaveLength(2);
		expect(shown).not.toContain("steward");
	});

	it("said again while its steward can't be told keeps the ask it opened, to withdraw yet", async () => {
		stewarded();
		const { show } = await telling();
		await show(PAGE);
		steward(true);

		await show({ ...PAGE, title: "The status bar, again" });

		expect(kept(), "only the line that opened it").toHaveLength(1);
		expect(asksKept()).toHaveLength(1);
	});

	// Kept until its closing line went, so the close is still to say.
	it("taken back while its steward can't be told keeps its ask, and says nothing", async () => {
		stewarded();
		const { show } = await telling();
		await show(PAGE);
		steward(true);

		const took = await show({
			kind: PAGE.kind,
			target: PAGE.target,
			withdraw: true,
		});

		expect(took).toBe("Taken back: it's off the person's look list.");
		expect(kept(), "only the line that opened it").toHaveLength(1);
		expect(asksKept()).toHaveLength(1);
	});

	it.skipIf(process.getuid?.() === 0)(
		"taken back with a line that can't be written says so, and keeps its ask",
		async () => {
			stewarded();
			const { show } = await telling();
			await show(PAGE);
			const messages = join(fixture.paths.mesh, "messages");
			chmodSync(messages, 0o500);
			try {
				const took = await show({
					kind: PAGE.kind,
					target: PAGE.target,
					withdraw: true,
				});

				expect(took).toContain(
					"Taken back: it's off the person's look list. Its line to the person's steward wasn't sent:",
				);
				expect(asksKept()).toHaveLength(1);
			} finally {
				chmodSync(messages, 0o700);
			}
		},
	);

	// The asks folder is every session's on the machine: a word `re` a
	// question would answer it, and one `re` a hold would end it.
	it("says no later word against a kept ask whose message is no line of news", async () => {
		stewarded();
		const { show } = await telling();
		await show(PAGE);
		const question = fromElsewhere({
			from: "5GV2AH",
			to: ["@7M6JKG"],
			intent: "question",
			text: "Is it built?",
		});
		const [name] = asksKept();
		const file = join(fixture.paths.mesh, "asks", name ?? "");
		const planted = JSON.parse(readFileSync(file, "utf8"));
		writeFileSync(file, JSON.stringify({ ...planted, message: question.id }));

		await show({ ...PAGE, title: "The status bar, again" });
		await show({ kind: PAGE.kind, target: PAGE.target, withdraw: true });

		expect(kept().filter((one) => one.re === question.id)).toEqual([]);
		const again = kept().find(
			(one) => askOf(one)?.title === "The status bar, again",
		);
		expect(
			kept().flatMap((one) => (one.omni?.withdraws ? [one.re] : [])),
			"said again it opens afresh, and only that is taken back",
		).toEqual([again?.id]);
	});

	it.skipIf(process.getuid?.() === 0)(
		"says in the answer that its ask couldn't be kept, once its line went",
		async () => {
			stewarded();
			const { show } = await telling();
			const asks = join(fixture.paths.mesh, "asks");
			mkdirSync(asks, { recursive: true });
			chmodSync(asks, 0o500);
			try {
				const shown = await show(PAGE);

				expect(shown).toContain(
					"Its line went to the person's steward, but what it opened couldn't be kept, so nothing can withdraw or settle it later:",
				);
				expect(kept().map((one) => askOf(one)?.kind)).toEqual(["look"]);
			} finally {
				chmodSync(asks, 0o700);
			}
		},
	);

	// The ask it left open is withdrawn rather than written over, which
	// would leave it open for good; the new one joins its thread.
	it("pointed at anew once he cleared it, before its ask closed, withdraws that one and opens afresh", async () => {
		stewarded();
		const { show } = await telling();
		await show(PAGE);
		const [look] = looksIn(join(fixture.root, "looks"));
		clearLook(join(fixture.root, "looks"), look?.id ?? "");

		await show(PAGE);

		const [first, withdrawn, second] = kept();
		expect(withdrawn).toMatchObject({
			re: first?.id,
			omni: {
				withdraws: { why: "said again", by: askOf(second as Message)?.id },
			},
		});
		expect(askOf(second as Message)?.thread).toBe(
			askOf(first as Message)?.thread,
		);
		expect(kept()).toHaveLength(3);
	});

	it("goes as its line alone where its record doesn't fit, and the answer says so", async () => {
		stewarded();
		const { show } = await telling();
		const target = `https://example.com/${"a".repeat(9000)}`;

		const shown = await show({ ...PAGE, target });

		const [message, ...more] = kept();
		expect(more).toEqual([]);
		expect(message?.text).toContain("For the person, a look: The status bar");
		expect(message).not.toHaveProperty("omni");
		expect(shown).toMatch(
			/On the person's look list.* Its line went to the person's steward with no record of the ask, since its omni is \d+ bytes, and a node carries at most 8192\.$/,
		);
	});

	it("is said without an act where the look was kept with none", () => {
		const looks = join(fixture.root, "looks");
		const look = pointAt(
			looks,
			{
				kind: "page",
				target: PAGE.target,
				title: " The status\n bar ",
				why: "It is narrower now.",
				ask: "Only to see.",
			},
			{ session: "session-1" },
		);

		expect(lookLine(look)).toBe("For the person, a look: The status bar.");
		expect(lookSaid(look)).toEqual({
			kind: "read",
			title: "The status bar",
			target: { kind: "page", url: PAGE.target },
			thread: look.id,
		});
	});

	it("says the record to a room's node on the send itself", async () => {
		stewarded();
		const held = await node(agreed());
		const { show } = await telling({
			...noNode(),
			MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
		});

		const answer = await show(PAGE);

		await vi.waitFor(() => expect(sends(held), answer).toHaveLength(1));
		expect(askOf(sends(held)[0] as Message)).toMatchObject({
			kind: "look",
			title: PAGE.title,
		});
	});
});

describe("a file's look laid on a room", () => {
	// The copy is made by the raise and kept by the tool's own hand to
	// it: with that hand gone every other case here still passes.
	it("says in its session's presence where the whole file is kept", async () => {
		stewarded();
		await node(agreed());
		const socket = join(dir, "worker.sock");
		fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
		const { tools } = await startSession({
			...noNode(),
			MYCELIUM_WORKER_SOCKET: socket,
		});
		// The conversation whose file tools may read and write there.
		const ctx = {
			cwd: fixture.root,
			sessionManager: {
				getSessionId: () => session,
				getBranch: () => [],
				getEntries: () => [],
			},
		};
		const show = async (params: Record<string, unknown>) =>
			(
				await tools
					.get("show_person")
					?.execute("call-1", params, undefined, undefined, ctx)
			)?.content[0]?.text ?? "";
		const at = join(fixture.root, "note.md");
		writeFileSync(at, "Two lines.\nNo more.\n");
		// Whether looks cross, and where quests lie, are read of the
		// process, as the tool reads them.
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", socket);
		vi.stubEnv("PI_QUESTS_ROOT", fixture.paths.quests);

		try {
			const answer = await show({
				kind: "file",
				target: at,
				title: "The note",
				happened: "The note is written.",
				matters: "It is what the work follows.",
				act: "Just See",
			});

			await vi.waitFor(() =>
				expect(ownPresence()?.looks?.[0], answer).toMatchObject({
					kind: "file",
					copy: { quest: "QEST-20261021-7M6JKG" },
				}),
			);
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe("a file's look laid on a room that can ask its node", () => {
	/**
	 * A session on a room whose `mycelium` is `script`, with a file to
	 * point at: its tools, the context its calls run in and the file.
	 */
	async function onRoomWith(script: string) {
		stewarded();
		await node(agreed());
		const socket = join(dir, "worker.sock");
		fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
		const { tools } = await startSession({
			...noNode(),
			MYCELIUM_WORKER_SOCKET: socket,
		});
		const ctx = {
			cwd: fixture.root,
			sessionManager: {
				getSessionId: () => session,
				getBranch: () => [],
				getEntries: () => [],
			},
		};
		const at = join(fixture.root, "note.md");
		writeFileSync(at, "Two lines.\nNo more.\n");
		const bin = join(fixture.root, "bin");
		mkdirSync(bin);
		writeFileSync(join(bin, "mycelium"), `#!/bin/sh\n${script}\n`);
		chmodSync(join(bin, "mycelium"), 0o755);
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", socket);
		vi.stubEnv("PI_QUESTS_ROOT", fixture.paths.quests);
		vi.stubEnv("PI_QUEST_SHARE", "");
		vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
		return { tools, ctx, at };
	}

	/** What pointing at the file answers, the call stopped by `signal`. */
	async function pointedAt(
		room: Awaited<ReturnType<typeof onRoomWith>>,
		signal?: AbortSignal,
	): Promise<string> {
		const result = await room.tools.get("show_person")?.execute(
			"call-1",
			{
				kind: "file",
				target: room.at,
				title: "The note",
				happened: "The note is written.",
				matters: "It is what the work follows.",
				act: "Just See",
			},
			signal,
			undefined,
			room.ctx,
		);
		return result?.content[0]?.text ?? "";
	}

	// The share is asked by the tool's own hand to the raise: with the
	// plain raise in its place every other case here still passes.
	it("asks the node to share the quest that keeps the file, and says what it answered", async () => {
		// Stands in for mycelium: keeps what it was asked, and answers as
		// a room's node does of a quest the machine that made it holds.
		const asked = join(fixture.root, "asked");
		const room = await onRoomWith(
			`echo "$@" >> "${asked}"\necho '{"Ok":{"Shared":{"quest":"Q","said":"it is shared here already"}}}'`,
		);

		try {
			const answer = await pointedAt(room);

			expect(answer).toContain(
				'Asked now, this room\'s node says that quest is shared with the machine that made the room: "it is shared here already".',
			);
			expect(readFileSync(asked, "utf8")).toContain(
				"share QEST-20261021-7M6JKG",
			);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("stops the ask with its call, so a silent node holds no stopped call", async () => {
		// Stands in for a node that never answers.
		const room = await onRoomWith("exec sleep 30");
		const stopped = new AbortController();
		stopped.abort();

		try {
			const answer = await pointedAt(room, stopped.signal);

			expect(answer).toContain("the ask was stopped.");
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe("a to-do told to the person's steward", () => {
	it("goes as one line saying what he does, with its record as an unblock", async () => {
		stewarded();
		const { raise } = await telling();

		await raise({
			...TO_DO,
			when: "before the next switch",
			machine: "the Mac",
			deadline: "2026-12-07T09:00:00-05:00",
		});

		const [message, ...more] = kept();
		expect(more).toEqual([]);
		expect(message).toMatchObject({
			to: ["@5GV2AH"],
			intent: "fyi",
			text: `${MARK}For the person, to do: Log in to eero (2 min). At the Mac. Only Joel has the account. Steps: 1 Open the app; 2 Sign in.`,
		});
		const record = askOf(message as Message);
		expect(record).toMatchObject({
			kind: "unblock",
			title: "Log in to eero",
			matters: "Only Joel has the account",
			steps: ["Open the app", "Sign in"],
			minutes: 2,
			when: "before the next switch",
			where: "the Mac",
			due: "2026-12-07T09:00:00-05:00",
			thread: "thread-7M6JKG-eero-login",
		});
		expect(record, "nothing is made up for it").not.toHaveProperty("happened");
		expect(record).not.toHaveProperty("act");
	});

	it("is said on one line, with at most twelve steps and how many more there are", async () => {
		stewarded();
		const { raise } = await telling();
		const steps = Array.from(
			{ length: 14 },
			(_, at) => `Press\n key ${at + 1}`,
		);

		await raise({
			...TO_DO,
			title: "Log in\n to eero",
			why: "Only Joel\thas the account.",
			steps,
		});

		const [message] = kept();
		expect(message?.text).toBe(
			`${MARK}For the person, to do: Log in to eero (2 min). Only Joel has the account. Steps: ${steps
				.slice(0, 12)
				.map((_, at) => `${at + 1} Press key ${at + 1}`)
				.join("; ")}; and 2 more.`,
		);
		expect(askOf(message as Message)).toMatchObject({
			title: "Log in to eero",
			matters: "Only Joel has the account.",
			steps: steps.slice(0, 12).map((_, at) => `Press key ${at + 1}`),
		});
	});

	it("said again withdraws the earlier ask, and settled says so against the one that stands", async () => {
		stewarded();
		const { raise } = await telling();
		await raise(TO_DO);

		await raise({ ...TO_DO, minutes: 5 });
		await raise({ id: TO_DO.id, done: true });
		await raise({ id: TO_DO.id, done: true });

		const [first, withdrawal, second, settling, ...more] = kept();
		expect(more, "settled once").toEqual([]);
		expect(askOf(second as Message)).toMatchObject({ minutes: 5 });
		expect(withdrawal).toMatchObject({
			re: first?.id,
			omni: {
				withdraws: { why: "said again", by: askOf(second as Message)?.id },
			},
		});
		expect(settling).toMatchObject({
			to: ["@5GV2AH"],
			intent: "fyi",
			re: second?.id,
			text: `${MARK}Settled: Log in to eero`,
			omni: { settles: true },
		});
	});
});

describe("a line's text", () => {
	// It reaches another session's context whole, so it says no more
	// than the record beside it carries.
	it("says no more of a to-do's why than its record carries", async () => {
		stewarded();
		const { raise } = await telling();

		await raise({ ...TO_DO, why: `Only Joel ${"has ".repeat(600)}it` });

		const [message] = kept();
		const matters = askOf(message as Message)?.matters ?? "";
		expect(Buffer.byteLength(matters)).toBeLessThanOrEqual(1024);
		expect(message?.text).toContain(`(2 min). ${matters}. Steps: 1 Open`);
	});
});

describe("what tells nobody", () => {
	it("is a session with no steward set, whose look and to-do are kept all the same", async () => {
		onQuest();
		const { show, raise } = await telling();

		const shown = await show(PAGE);
		const waited = await raise(TO_DO);
		await show({ kind: PAGE.kind, target: PAGE.target, withdraw: true });
		await raise({ id: TO_DO.id, done: true });

		expect(shown).toContain("On the person's look list");
		expect(shown, "and says nothing of a steward").not.toContain("steward");
		expect(waited).toContain("Kept eero-login");
		expect(waited).not.toContain("steward");
		expect(kept()).toEqual([]);
	});

	// It tells the person in its reply, and `person` names nobody from
	// it. A steward has no steward above it, a second session of its
	// quest included, which signs with its own address.
	it("is a session of the steward's own quest", async () => {
		stewarded();
		peer("session-first", ["7M6JKG"], []);
		writeFileSync(
			join(fixture.paths.quests, "QEST-20261021-7M6JKG", "README.md"),
			"---\nid: QEST-20261021-7M6JKG\nkind: quest\nparent: QEST-20261021-5GV2AH\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\nsteward: true\n---\n# QEST-20261021-7M6JKG\n",
		);
		const { show, raise } = await telling();

		const shown = await show(PAGE);
		await raise(TO_DO);

		expect(shown).toContain("On the person's look list");
		// The mesh's own word that two sessions hold the quest is kept too.
		expect(kept().filter((one) => one.text.includes("For the person"))).toEqual(
			[],
		);
	});

	it("is a session whose steward stopped it, which is the steward's to lift", async () => {
		stewarded();
		steward(true);
		const { show, raise } = await telling();

		const shown = await show(PAGE);
		await raise(TO_DO);

		expect(shown).toContain("On the person's look list");
		expect(kept()).toEqual([]);
	});

	// Told beside what the tool keeps, never in its way.
	it.skipIf(process.getuid?.() === 0)(
		"is a line that can't be written, which the answer says beside a look kept",
		async () => {
			stewarded();
			const { show } = await telling();
			const messages = join(fixture.paths.mesh, "messages");
			chmodSync(messages, 0o500);
			try {
				const shown = await show(PAGE);

				expect(shown).toContain("On the person's look list");
				expect(shown).toContain(
					"Its line to the person's steward wasn't sent:",
				);
				expect(looksIn(join(fixture.root, "looks"))).toHaveLength(1);
			} finally {
				chmodSync(messages, 0o700);
			}
		},
	);
});
