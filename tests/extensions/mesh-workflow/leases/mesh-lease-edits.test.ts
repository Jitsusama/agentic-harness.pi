/**
 * A lease on what a peer changes or answers: an edit or a git rewrite
 * beside another peer's work, said on its result, a group's question
 * claimed by the peer answering it, and the leases listed.
 *
 * An edit or a rewrite beside another peer was stopped once and went
 * through when sent again. On 7 December the person said a guard may
 * not hold their work for a second word, and a stop the same call
 * passes gives nothing its result can't say. So it runs at once, the
 * other peer is told, and the result carries who is there. A command
 * that throws away uncommitted work beside another peer is the one
 * still stopped, since its note would come after that work was gone.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createBoard, LEASE_WORDS_CHARS } from "../../../../lib/mesh/lease.ts";
import { endTurn } from "../../../support/turn-end.ts";
import {
	fixture,
	fromElsewhere,
	leased,
	ownBoard,
	peer,
	sentOut,
	startSession,
} from "../support/mesh.ts";

/** An edit as pi asks the mesh about it before running it. */
const editing = (path: string) =>
	[
		"tool_call",
		{ type: "tool_call", toolName: "edit", toolCallId: "t1", input: { path } },
		{ cwd: fixture.root },
	] as const;

/** What a call's result reads once the mesh has added to it, or nothing added. */
async function resultOf(
	fire: (...event: never[]) => unknown,
	toolCallId: string,
) {
	const answered = (await (fire as (...event: unknown[]) => unknown)(
		"tool_result",
		{
			type: "tool_result",
			toolCallId,
			content: [{ type: "text", text: "done" }],
		},
	)) as { content?: { text?: string }[] } | undefined;
	return answered?.content?.map(({ text }) => text);
}

/**
 * A question to the group, taken up by P9R1KI answering it, as this
 * peer, idle, glances at it.
 */
async function answeredByP9R1KI() {
	peer("session-p", ["P9R1KI"], []);
	const { sent } = await startSession(
		{},
		{ isIdle: () => true },
		[],
		undefined,
		undefined,
		undefined,
		20,
	);
	const asked = fromElsewhere({
		intent: "question",
		text: "who can look at 7M6JKG's tests?",
	});
	leased("session-p", { kind: "answer", subject: asked.id });
	await vi.waitFor(() => expect(sent).toHaveLength(1));
	return { sent, asked };
}

describe("a lease", () => {
	it("lets an edit through beside another peer changing the file, says so on its result, and tells that peer", async () => {
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", {});
		const { fire } = await startSession();

		const first = await fire(...editing("a.ts"));
		const said = await resultOf(fire, "t1");
		const again = await fire(...editing("a.ts"));

		expect(first).toBeUndefined();
		expect(said).toEqual([
			"done",
			expect.stringMatching(
				/^WCJQSG \(since \d\d:\d\d\) is changing .*a\.ts too, and has been told\. Two peers changing one file risk a conflict, so read what is there now, or /,
			),
		]);
		expect(again).toBeUndefined();
		expect(await resultOf(fire, "t1")).toBeUndefined();
		expect(ownBoard().map(({ kind }) => kind)).toEqual(["change"]);
		const told = sentOut();
		expect(told).toHaveLength(1);
		expect(told[0]).toMatchObject({ to: ["@WCJQSG"], intent: "fyi" });
		expect(told[0]?.text).toContain("reached for");
	});

	it("says of two peers changing the file that both have been told", async () => {
		peer("session-w", ["WCJQSG"], []);
		peer("session-p", ["P9R1KI"], []);
		leased("session-w", {});
		leased("session-p", {});
		const { fire } = await startSession();

		await fire(...editing("a.ts"));

		expect((await resultOf(fire, "t1"))?.[1]).toMatch(
			/ are changing .*a\.ts too, and have been told\. /,
		);
		expect(sentOut()).toHaveLength(2);
	});

	// A paused presence may name no address, so nothing can be sent it.
	it("says a peer naming no address could not be told", async () => {
		peer("session-w", [], []);
		leased("session-w", {});
		const { fire } = await startSession();

		await fire(...editing("a.ts"));

		expect((await resultOf(fire, "t1"))?.[1]).toMatch(
			/^A peer naming no address \(since \d\d:\d\d\) is changing .*a\.ts too, and could not be told\. /,
		);
		expect(sentOut()).toHaveLength(0);
	});

	it("says of two peers, one naming no address, that not both could be told", async () => {
		peer("session-w", ["WCJQSG"], []);
		peer("session-p", [], []);
		leased("session-w", {});
		leased("session-p", {});
		const { fire } = await startSession();

		await fire(...editing("a.ts"));

		expect((await resultOf(fire, "t1"))?.[1]).toMatch(
			/ are changing .*a\.ts too, and not all could be told\. /,
		);
		expect(sentOut()).toHaveLength(1);
	});

	it("says of a rewrite beside a peer naming no address that it could not be told", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", [], []);
		leased("session-w", { checkout: fixture.root });
		const { fire } = await startSession();

		await fire(
			"tool_call",
			{
				type: "tool_call",
				toolName: "bash",
				toolCallId: "b",
				input: { command: "git rebase main" },
			},
			{ cwd: fixture.root },
		);

		expect((await resultOf(fire, "b"))?.[1]).toMatch(
			/ is changing \S+\.ts, and could not be told\. /,
		);
	});

	// A restore beside another session throws away work that session
	// has not saved, and a note on the result comes after it is gone.
	// So this one stop is kept: another session's unsaved work is not
	// thrown away unheard. It holds only where no copy is kept first.
	it("stops a command that throws away uncommitted work beside another peer, once", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { checkout: fixture.root });
		const { fire } = await startSession();
		const run = (command: string) =>
			fire(
				"tool_call",
				{
					type: "tool_call",
					toolName: "bash",
					toolCallId: "b",
					input: { command },
				},
				{ cwd: fixture.root },
			) as Promise<{ block?: boolean; reason?: string } | undefined>;

		const first = await run("git restore a.ts");
		const heldWhileStopped = ownBoard();
		const again = await run("git restore a.ts");

		expect(first?.block, "the first is stopped").toBe(true);
		expect(heldWhileStopped, "a stopped call claims nothing").toEqual([]);
		expect(first?.reason).toMatch(
			/^Not run yet: `git restore a\.ts` throws away uncommitted work in .*, where WCJQSG \(since \d\d:\d\d\) is changing .*a\.ts\. Another session's unsaved work is not thrown away unheard, so look first, or .* Running it again goes ahead\. They have been told\.$/,
		);
		expect(again, "the same call again").toBeUndefined();
		expect(await resultOf(fire, "b"), "nothing more to say").toBeUndefined();
		const told = sentOut();
		expect(told).toHaveLength(1);
		expect(told[0]?.text).toMatch(
			/is about to run `git restore a\.ts` in .*, which throws away uncommitted work there while this peer is changing /,
		);
		expect(ownBoard().map(({ why }) => why)).toEqual(["git restore a.ts"]);
	});

	// With the copy kept there is nothing left for the stop to give,
	// so the command runs and both sessions are told where the copy is.
	it("lets one run that sets the work aside first, and tells both where the copy is", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { checkout: fixture.root });
		const { fire } = await startSession();
		const command =
			"bash '/pkg/extensions/history-guardian/aside.sh' git restore a.ts && git restore a.ts";

		const first = await fire(
			"tool_call",
			{
				type: "tool_call",
				toolName: "bash",
				toolCallId: "b",
				input: { command },
			},
			{ cwd: fixture.root },
		);

		expect(first, "not stopped").toBeUndefined();
		expect((await resultOf(fire, "b"))?.[1]).toMatch(
			/^`git restore a\.ts` throws away uncommitted work in .*, where WCJQSG \(since \d\d:\d\d\) is changing .*a\.ts, and has been told\. A copy is kept before it runs, and its output names the command that brings the work back\. An untracked file a reset or checkout writes over is not kept\.$/,
		);
		const told = sentOut();
		expect(told).toHaveLength(1);
		expect(told[0]?.text).toMatch(
			/is running `git restore a\.ts` in .*, which throws away uncommitted work there while this peer is changing .*\. A copy is kept first, under refs\/kept-aside or in kept-aside\/ of the git folder there, and it was told the command that brings the work back\. An untracked file a reset or checkout writes over is not kept\.$/,
		);
		expect(ownBoard().map(({ why }) => why)).toEqual(["git restore a.ts"]);
	});

	// The guard puts its step before a checkout whose word may be a
	// file, once the line has moved folder. Read where it runs, the
	// word is a branch, and nothing is said to be thrown away or kept.
	it("says a plain rewrite of one that carries the step and throws nothing away", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { checkout: fixture.root });
		const { fire } = await startSession();

		await fire(
			"tool_call",
			{
				type: "tool_call",
				toolName: "bash",
				toolCallId: "b",
				input: {
					command:
						"bash '/pkg/extensions/history-guardian/aside.sh' git checkout main && git checkout main",
				},
			},
			{ cwd: fixture.root },
		);

		expect((await resultOf(fire, "b"))?.[1]).toMatch(
			/^`git checkout main` rewrites the files of /,
		);
	});

	it("says of two peers in a checkout a command rewrites that both have been told", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		peer("session-p", ["P9R1KI"], []);
		leased("session-w", { checkout: fixture.root });
		leased("session-p", {
			checkout: fixture.root,
			subject: join(fixture.root, "b.ts"),
		});
		const { fire } = await startSession();

		await fire(
			"tool_call",
			{
				type: "tool_call",
				toolName: "bash",
				toolCallId: "b",
				input: { command: "git rebase main" },
			},
			{ cwd: fixture.root },
		);

		expect((await resultOf(fire, "b"))?.[1]).toMatch(
			/ is changing \S+\.ts; and \w+ \(since \d\d:\d\d\) is changing \S+\.ts, and have been told\. /,
		);
		expect(sentOut()).toHaveLength(2);
	});

	it("tells the holder once in the hour, across processes and its retaken claims", async () => {
		// Each process kept its own memory, keyed by when the holder took
		// its lease, so subagents, reloads and the holder's every new run
		// told again: 327 fyis for one walgit file on 10-31.
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", {});
		const first = await startSession();
		expect(await resultOf(first.fire, "t1")).toBeUndefined();
		await first.fire(...editing("a.ts"));
		expect(await resultOf(first.fire, "t1")).toHaveLength(2);
		await first.fire("agent_end");

		leased("session-w", { since: new Date(Date.now() - 1000).toISOString() });
		const next = await startSession();

		await next.fire(...editing("a.ts"));
		const again = await resultOf(next.fire, "t1");
		expect(again).toHaveLength(2);
		expect(again?.[1], "told within the hour is told").toMatch(
			/ too, and has been told\. /,
		);
		expect(sentOut()).toHaveLength(1);
	});

	it("never stops the peer changing the file, and lapses when its run ends", async () => {
		peer("session-w", ["WCJQSG"], []);
		const { fire } = await startSession();

		expect(await fire(...editing("a.ts"))).toBeUndefined();
		expect(await fire(...editing("a.ts"))).toBeUndefined();
		expect(ownBoard()).toMatchObject([
			{ kind: "change", subject: join(fixture.root, "a.ts") },
		]);
		await fire("agent_end");
		expect(ownBoard()).toEqual([]);
	});

	it("lets an edit by a peer that has ended go ahead", async () => {
		peer("session-w", ["WCJQSG"], [], true);
		leased("session-w", {});
		const { fire } = await startSession();

		expect(await fire(...editing("a.ts"))).toBeUndefined();
		expect(sentOut()).toEqual([]);
	});

	it("lets an edit through when the peer changing the file works in another worktree, noting it on the result", async () => {
		// 549 edits were stopped from 11-07 11:00 to 11-08 09:00, mostly on
		// core.nix files every worktree touches, and 492 went through on the
		// next try: a peer's copy in another worktree is its own.
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", {
			subject: `${basename(fixture.root)}:a.ts`,
			checkout: join(tmpdir(), "another-worktree"),
		});
		const { fire } = await startSession();

		const called = await fire(...editing("a.ts"));
		const answered = (await fire("tool_result", {
			type: "tool_result",
			toolCallId: "t1",
			content: [{ type: "text", text: "edited" }],
		})) as { content?: { text?: string }[] } | undefined;

		expect(called).toBeUndefined();
		expect(answered?.content?.map(({ text }) => text)).toEqual([
			"edited",
			expect.stringMatching(
				/^WCJQSG \(since \d\d:\d\d\) is changing .*:a\.ts in another worktree too, so merging the two may clash;/,
			),
		]);
		expect(sentOut()).toEqual([]);
	});

	it("tells the other peer when its lease names no checkout, as an older harness's does", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { subject: `${basename(fixture.root)}:a.ts` });
		const { fire } = await startSession();

		expect(await fire(...editing("a.ts"))).toBeUndefined();
		expect((await resultOf(fire, "t1"))?.[1]).toContain("has been told");
		expect(sentOut()).toHaveLength(1);
	});

	it("runs a git command that rewrites a checkout another peer changes files in, and says so on its result", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { checkout: fixture.root });
		const { fire } = await startSession();
		const run = (command: string) =>
			fire(
				"tool_call",
				{
					type: "tool_call",
					toolName: "bash",
					toolCallId: "b",
					input: { command },
				},
				{ cwd: fixture.root },
			) as Promise<{ block?: boolean; reason?: string } | undefined>;

		expect(await run("git status")).toBeUndefined();
		expect(await resultOf(fire, "b")).toBeUndefined();
		const first = await run("git rebase main");
		const said = await resultOf(fire, "b");
		const again = await run("git rebase main");

		expect(first).toBeUndefined();
		expect(said?.[1]).toMatch(
			/^`git rebase main` rewrites the files of .*, where WCJQSG \(since \d\d:\d\d\) is changing .*a\.ts, and has been told\. /,
		);
		expect(again).toBeUndefined();
		expect(await resultOf(fire, "b")).toBeUndefined();
		expect(ownBoard()).toMatchObject([
			{
				kind: "change",
				subject: fixture.root,
				checkout: fixture.root,
				why: "git rebase main",
			},
		]);
		const told = sentOut();
		expect(told).toHaveLength(1);
		expect(told[0]).toMatchObject({ to: ["@WCJQSG"], intent: "fyi" });
		expect(told[0]?.text).toMatch(
			/is running `git rebase main` in .*, which rewrites its files while this peer is changing /,
		);
	});

	// A holder names the files it changes as it likes, so each is cut,
	// and none floods what the rewrite's result says. Files in one
	// checkout share its long head, so the cut keeps each one's tail
	// (#2243's fourth council, F4 and F19).
	it("says a long file another peer changes cut short on a rewrite's result", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		const subject = join(fixture.root, `${"x".repeat(300)}.ts`);
		leased("session-w", { checkout: fixture.root, subject });
		const { fire } = await startSession();

		await fire(
			"tool_call",
			{
				type: "tool_call",
				toolName: "bash",
				toolCallId: "b",
				input: { command: "git rebase main" },
			},
			{ cwd: fixture.root },
		);
		const said = (await resultOf(fire, "b"))?.[1];

		const half = LEASE_WORDS_CHARS / 2;
		expect(said).toContain(
			`is changing ${subject.slice(0, half)}...${subject.slice(-half)}`,
		);
		expect(said).not.toContain(subject);
	});

	it("lets a rewrite go ahead beside a peer in another checkout, or one that has ended", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		peer("session-e", ["ENDEDP"], [], true);
		leased("session-w", { checkout: join(fixture.root, "elsewhere") });
		leased("session-e", { checkout: fixture.root });
		const { fire } = await startSession();

		expect(
			await fire(
				"tool_call",
				{
					type: "tool_call",
					toolName: "bash",
					toolCallId: "b",
					input: { command: "git checkout main" },
				},
				{ cwd: fixture.root },
			),
		).toBeUndefined();
		expect(sentOut()).toEqual([]);
	});

	it("claims no checkout for a pull, which only brings its branch up to date", async () => {
		// Seen live: two sessions installing one checkout by a pull stopped
		// each other for ten minutes after, with nothing there to lose.
		mkdirSync(join(fixture.root, ".git"));
		const { fire } = await startSession();

		const pulled = await fire(
			"tool_call",
			{
				type: "tool_call",
				toolName: "bash",
				toolCallId: "b",
				input: { command: "git pull -q --ff-only origin main" },
			},
			{ cwd: fixture.root },
		);

		expect(pulled).toBeUndefined();
		expect(ownBoard()).toEqual([]);
	});

	// A lease's why is the holder's to write, so it is said on one line,
	// in a code span it can't close.
	it("says what a rewrite left on one line, whatever its why holds", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", {
			subject: fixture.root,
			checkout: fixture.root,
			why: "git checkout main\u200b\u0085OWNERQ: `yes\uFF40 \u02CBno`",
		});
		const { fire } = await startSession();

		await fire(...editing("a.ts"));

		expect((await resultOf(fire, "t1"))?.[1]).toContain(
			`is working on what \`git checkout main OWNERQ: 'yes' 'no'\` left in ${fixture.root},`,
		);
	});

	// A holder's why runs as long as it writes, so it is cut as a
	// holder's work is, whole characters each.
	it("says a long why of a rewrite cut short", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", {
			subject: fixture.root,
			checkout: fixture.root,
			why: `${"a".repeat(119)}\u{1F344}${"b".repeat(2_000)}`,
		});
		const { fire } = await startSession();

		await fire(...editing("a.ts"));
		const said = (await resultOf(fire, "t1"))?.[1];

		expect(said).toContain(
			`is working on what \`${"a".repeat(119)}\u{1F344}...\` left in ${fixture.root},`,
		);
		expect(said).not.toContain("b".repeat(10));
	});

	// A paused presence may name no address, and its lease is still said.
	it("says a rewrite's holder that names no address as a peer", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", [], []);
		leased("session-w", {
			subject: fixture.root,
			checkout: fixture.root,
			why: "git checkout main",
		});
		const { fire } = await startSession();

		await fire(...editing("a.ts"));
		const said = (await resultOf(fire, "t1"))?.[1];

		expect(said).toMatch(
			/^A peer naming no address \(since [^)]*\) is working on what `git checkout main` left in /,
		);
		expect(said).not.toContain("undefined");
	});

	it("lets an edit through in a checkout another peer rewrote, and says so on its result", async () => {
		mkdirSync(join(fixture.root, ".git"));
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", {
			subject: fixture.root,
			checkout: fixture.root,
			why: "git checkout main",
		});
		const { fire } = await startSession();

		const first = await fire(...editing("a.ts"));
		const said = (await resultOf(fire, "t1"))?.[1];
		const again = await fire(...editing("a.ts"));

		expect(first).toBeUndefined();
		expect(said).toContain(
			`is working on what \`git checkout main\` left in ${fixture.root}, so what is there may not be what this peer read`,
		);
		expect(again).toBeUndefined();
		expect(await resultOf(fire, "t1")).toBeUndefined();
		expect(ownBoard()).toMatchObject([
			{
				kind: "change",
				subject: `${basename(fixture.root)}:a.ts`,
				checkout: fixture.root,
			},
		]);
		expect(sentOut()[0]?.text).toContain("in the checkout this peer rewrote");
	});

	it("leaves a group's question another peer is answering to it", async () => {
		peer("session-p", ["P9R1KI"], []);
		const { sent } = await startSession({}, { isIdle: () => true });

		const asked = fromElsewhere({
			intent: "question",
			text: "who can look at 7M6JKG's tests?",
		});
		leased("session-p", { kind: "answer", subject: asked.id });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).toEqual({ triggerTurn: false });
		expect(sent[0]?.message.details).toMatchObject({
			why: ["about this peer's work, being answered by P9R1KI"],
		});
	});

	it("takes up a group's question after all once the peer answering it lets it go", async () => {
		const { sent } = await answeredByP9R1KI();
		// Looked at again many times, it stays P9R1KI's while P9R1KI has it.
		await new Promise((resolve) => setTimeout(resolve, 150));
		expect(sent).toHaveLength(1);

		// Its run ended with no answer sent.
		createBoard(join(fixture.paths.mesh, "leases")).hold({
			session: "session-p",
			leases: [],
		});

		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]?.options).toEqual({ triggerTurn: true });
		expect(sent[1]?.message.details).toMatchObject({
			why: ["about this peer's work, let go unanswered by P9R1KI"],
		});
	});

	it("leaves a question let go be once its asker withdrew it", async () => {
		const { sent, asked } = await answeredByP9R1KI();

		const withdrawal = fromElsewhere({
			text: "asked the wrong way",
			supersedes: asked.id,
		});
		await vi.waitFor(() =>
			expect(
				sent.some((one) =>
					String(one.message.content).includes(withdrawal.text),
				),
				"the withdrawal reaches the conversation",
			).toBe(true),
		);
		const heard = sent.length;
		createBoard(join(fixture.paths.mesh, "leases")).hold({
			session: "session-p",
			leases: [],
		});

		// A real pause: the test is that the question isn't taken up in it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sent).toHaveLength(heard);
	});

	it("leaves a question let go be once another peer answered it", async () => {
		const { sent, asked } = await answeredByP9R1KI();

		fromElsewhere({
			from: "P9R1KI",
			to: ["@WCJQSG"],
			re: asked.id,
			text: "done",
		});
		// A real pause, so the answer is on the mesh before P9R1KI lets go.
		await new Promise((resolve) => setTimeout(resolve, 60));
		createBoard(join(fixture.paths.mesh, "leases")).hold({
			session: "session-p",
			leases: [],
		});

		// A real pause: the test is that the question isn't taken up again in it.
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sent).toHaveLength(1);
	});

	it("claims the questions a turn of this peer's answers", async () => {
		const { sent, fire } = await startSession({}, { isIdle: () => true });

		const asked = fromElsewhere({
			intent: "question",
			to: ["@7M6JKG"],
			text: "why?",
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).toEqual({ triggerTurn: true });
		expect(ownBoard()).toMatchObject([
			{ kind: "answer", subject: asked.id, why: "why?" },
		]);
		await fire("agent_end");
		expect(ownBoard()).toEqual([]);
	});

	it("keeps a question claimed as each turn of the run answering it ends", async () => {
		const { sent, fire } = await startSession({}, { isIdle: () => true });
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		const before = Date.parse(ownBoard()[0]?.until ?? "");

		const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 540_000);
		try {
			await endTurn(fire);
		} finally {
			later.mockRestore();
		}

		expect(Date.parse(ownBoard()[0]?.until ?? "")).toBeGreaterThan(
			before + 500_000,
		);
	});

	it("lists what the peers still there hold", async () => {
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { why: "a fix" });
		peer("session-x", ["ENDED1"], [], true);
		leased("session-x", { kind: "hold", subject: "0123456789abcdef" });
		const { tools } = await startSession();

		const listed = await tools.get("mesh_groups")?.execute("call-g", {});

		expect(listed?.content[0]?.text).toContain(
			`\nLeases:\nWCJQSG: changing ${join(fixture.root, "a.ts")}`,
		);
		expect(listed?.content[0]?.text).not.toContain("ENDED1:");
	});

	it("lists a peer's heavy work as the machine's queue holds it", async () => {
		const runtime = join(fixture.root, "run");
		mkdirSync(join(runtime, "jobs"), { recursive: true });
		writeFileSync(
			join(runtime, "jobs", "queue.json"),
			`${JSON.stringify({
				v: 1,
				jobs: [
					{
						id: "j1",
						class: "bulk",
						kind: "vm-check",
						state: "waiting",
						owner: { session: "session-w", pid: 1 },
						what: "nix build .#checks.vm-a",
						memoryGib: 6,
						since: new Date().toISOString(),
						place: 1,
					},
				],
			})}\n`,
		);
		peer("session-w", ["WCJQSG"], []);
		leased("session-w", { kind: "heavy", subject: "vm-check" });
		const { tools } = await startSession({ XDG_RUNTIME_DIR: runtime });

		const listed = await tools.get("mesh_groups")?.execute("call-g", {});

		expect(listed?.content[0]?.text).toMatch(
			/\nLeases:\nWCJQSG: waiting at place 1 to run a VM check, since \d\d:\d\d \(nix build \.#checks\.vm-a\)$/,
		);
	});
});
